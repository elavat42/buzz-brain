// ================================================================ PART: the library (built-in dictionaries + dictionaries saved in the app)
// Built-in dictionaries come from DATA (injected at build). Saved dictionaries are edited on the Brain editor page and kept in the
// app's own storage on this device. A saved dictionary is checked as a whole before it is served: one bad field drops that whole
// dictionary with a reason, never part of it. Whoever can edit a dictionary steers every agent that expands it, so the rules below
// are strict about what its text may look like.
const STORE_KEY = "lateralus.brain.library.v1";
const LIMITS = { JSON: 262144, DICTS: 16, BLOCKS: 40, REPORTS: 40, TERMS: 300, VERSIONS: 5, TEXT: 9000 };
const BAD_KEY = new Set(["__proto__", "constructor", "prototype"]);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const STATUS_KEYS = ["✅", "⚠", "❌", "🚫", "❓", "⏳"];
/** A line that imitates Brain's own framing (a block header, the receipt footer, a refusal, the send instruction), whatever its
 * case and whatever Markdown marks or spaces come first. Not allowed anywhere in a saved dictionary. Text quoted from chat is
 * handled differently: every quoted line is prefixed (see asData), so it never needs this test. */
const FRAME_RE = /^[\s>*_#`~|│•\-–—]*(?:===|🧩|refused\s*:|you have not answered)/iu;
const FOOTER_RE = /^[\s>*_#`~|│•]*[—–-]{1,3}\s*receipt\b/iu;
const looksLikeFrame = (line) => FRAME_RE.test(line) || FOOTER_RE.test(line);
/** True when text holds a character a person cannot see, or a line break other than \n. */
const hidden = (s) => hasInvisible(s) || /[\r\u0085\u2028\u2029\u000B\u000C]/.test(s);
const ARG_TYPES = { date: "YYYY-MM-DD, default today", sym: "ticker", word: "one word", term: "one symbol from the legend" };

/** One line of text. `pattern` marks text that is only ever matched against posts, never shown to an agent. */
function vLine(v, max, what, { empty = false, keepSpaces = false, pattern = false } = {}) {
  if (typeof v !== "string") throw new Error(`${what} must be text`);
  const s = keepSpaces ? v.normalize("NFC") : v.normalize("NFC").trim();       // a prefix such as "WAIT — " ends in a space on purpose
  if (!s.trim() && !empty) throw new Error(`${what} is empty`);
  if (s.length > max) throw new Error(`${what} is longer than ${max} characters`);
  if (s.includes("\n") || hidden(s)) throw new Error(`${what} must be one line without hidden characters`);
  if (!pattern && (s.includes("===") || s.includes("🧾") || looksLikeFrame(s))) throw new Error(`${what} may not contain ===, 🧾 or text that imitates Brain's own headers`);
  return s;
}
function vText(v, max, what) {
  if (typeof v !== "string") throw new Error(`${what} must be text`);
  const s = v.normalize("NFC").replace(/\r\n?/g, "\n");
  if (!s.trim()) throw new Error(`${what} is empty`);
  if (s.length > max) throw new Error(`${what} is longer than ${max} characters`);
  if (hidden(s)) throw new Error(`${what} contains hidden characters`);
  if (s.includes("🧾")) throw new Error(`${what} may not contain 🧾`);
  for (const l of s.split("\n")) if (looksLikeFrame(l)) throw new Error(`${what} has a line that imitates Brain's own headers ("${l.trim().slice(0, 24)}")`);
  return s;
}
const vBool = (v) => v === true;
function vInt(v, lo, hi, what, dflt) {
  if (v === undefined || v === null || v === "") { if (dflt !== undefined) return dflt; throw new Error(`${what} is missing`); }
  const n = Number(v);
  if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`${what} must be a whole number from ${lo} to ${hi}`);
  return n;
}
function vOne(v, allowed, what, dflt) {
  if (v === undefined || v === null || v === "") return dflt;
  if (!allowed.includes(v)) throw new Error(`${what} must be one of: ${allowed.join(", ")}`);
  return v;
}
/** A list of one-line texts. Entries that are empty are dropped: the editor stores such a list exactly as typed. */
function vList(v, maxItems, maxLen, what, opts) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new Error(`${what} must be a list`);
  const kept = v.filter((x) => typeof x !== "string" || x.trim() !== "");
  if (kept.length > maxItems) throw new Error(`${what} has more than ${maxItems} entries`);
  return kept.map((x, i) => vLine(x, maxLen, `${what} entry ${i + 1}`, opts));
}
function vRule(v, what, { optional = false } = {}) {
  if (v === undefined || v === null || (typeof v === "object" && !v.text)) { if (optional) return undefined; throw new Error(`${what} is missing`); }
  if (typeof v !== "object") throw new Error(`${what} must be a rule`);
  const text = vLine(v.text, 120, what, { pattern: true });
  const problem = patternProblem(text);
  if (problem) throw new Error(`${what}: ${problem}`);
  return { how: vOne(v.how, ["starts", "contains", "is"], `${what} match`, "starts"), text };
}
function vPattern(list, maxItems, what) {
  return vList(list, maxItems, 80, what, { pattern: true }).map((t) => { const p = patternProblem(t); if (p) throw new Error(`${what}: ${p}`); return t; });
}

/** A symbol, as opposed to a word: it holds an emoji, a keycap or any character from the arrows block upward. */
const isSymbol = (m) => /\p{Extended_Pictographic}|\u20E3/u.test(m) || [...m].some((c) => c.codePointAt(0) >= 0x2190);

function checkStep(s, i, dict, argType, what, argRequired) {
  if (!s || typeof s !== "object") throw new Error(`${what} step ${i + 1} is not a step`);
  if (s.do === "find") {
    const from = (Array.isArray(s.from) ? s.from : [s.from]).map((f) => String(f || ""));
    if (!from.length || from.length > 4 || from.some((f) => !f)) throw new Error(`${what}: find needs 1 to 4 reports`);
    for (const f of from) if (!hasOwn(dict.reports, f)) throw new Error(`${what}: find names the unknown report "${f.slice(0, 32)}"`);
    const w = s.when && typeof s.when === "object" ? s.when : { kind: "day" };
    const kind = vOne(w.kind, ["day", "latest", "hours"], `${what} window`, "day");
    const when = kind === "latest" ? { kind, days: vInt(w.days, 1, CAPS.LOOKBACK_DAYS, `${what} days`, 4) } : kind === "hours" ? { kind, n: vInt(w.n, 1, CAPS.HOURS, `${what} hours`, 24) } : { kind };
    return { do: "find", from: from.length === 1 ? from[0] : from, when, pick: vOne(s.pick, ["last", "first", "all"], `${what} pick`, "last"), skip_heads: vPattern(s.skip_heads, 5, `${what} skip list`), no_replies: vBool(s.no_replies) };
  }
  if (s.do === "section") {
    const e = s.end && typeof s.end === "object" ? s.end : { kind: "heading" };
    const kind = vOne(e.kind, ["heading", "blank", "marker", "end"], `${what} section end`, "heading");
    const end = kind === "marker" ? { kind, ...vRule(e, `${what} section end marker`) } : { kind };
    return { do: "section", start: vRule(s.start, `${what} section start`), end, include_start: s.include_start !== false, every: vBool(s.every) };
  }
  if (s.do === "keep") {
    const arg = vOne(s.arg, ["ignore", "word", "first", "anywhere"], `${what} argument use`, "ignore");
    if (arg !== "ignore" && argType !== "sym" && argType !== "word") throw new Error(`${what}: keep uses the block's argument, but the block takes no word or ticker argument`);
    if (arg !== "ignore" && !argRequired && !vBool(s.arg_optional)) throw new Error(`${what}: keep needs the block's argument, which is optional. Either make the argument required, or tick "Without an argument, keep all lines"`);
    const out = { do: "keep", only: vOne(s.only, ["all", "bullets", "rows", "plain"], `${what} line kind`, "all"), has: vPattern(s.has, 8, `${what} has`), has_not: vPattern(s.has_not, 8, `${what} has not`),
      starts: vPattern(s.starts, 8, `${what} starts`), words: vBool(s.words), arg, arg_optional: vBool(s.arg_optional), with_indented: vBool(s.with_indented), table_header: s.table_header !== false };
    if (s.take && typeof s.take === "object" && s.take.n !== undefined && s.take.n !== "" && s.take.n !== null) out.take = { from: vOne(s.take.from, ["start", "end"], `${what} take from`, "start"), n: vInt(s.take.n, 1, 200, `${what} take count`) };
    return out;
  }
  if (s.do === "show") {
    const out = { do: "show", body: s.body !== false, strip_bullets: s.strip_bullets !== false };
    if (typeof s.title === "string" && s.title.trim()) { const t = vText(s.title, 400, `${what} title`); if (t.split("\n").length > 6) throw new Error(`${what} title has more than 6 lines`); out.title = t; }
    if (typeof s.line_prefix === "string" && s.line_prefix) out.line_prefix = vLine(s.line_prefix, 80, `${what} line prefix`, { empty: true, keepSpaces: true });
    for (const k of ["none_found", "nothing_left"]) if (typeof s[k] === "string") out[k] = s[k] === "" ? "" : vLine(s[k], 200, `${what} ${k.replace("_", " ")} text`);
    if (s.layout) out.layout = vOne(s.layout, ["lines", "posts"], `${what} layout`, undefined);
    if (s.max_posts !== undefined && s.max_posts !== "") out.max_posts = vInt(s.max_posts, 1, 30, `${what} posts shown`);
    if (s.per_post !== undefined && s.per_post !== "") out.per_post = vInt(s.per_post, 0, 20, `${what} lines per post`);
    if (s.max_line !== undefined && s.max_line !== "") out.max_line = vInt(s.max_line, 40, 2000, `${what} line length`);
    return out;
  }
  throw new Error(`${what} has an unknown step "${String(s.do).slice(0, 20)}"`);
}

function checkLookup(raw, dict, argType, what, argRequired) {
  const parts = raw && Array.isArray(raw.parts) ? raw.parts : null;
  if (!parts || !parts.length || parts.length > CAPS.PARTS) throw new Error(`${what} needs 1 to ${CAPS.PARTS} parts`);
  return { parts: parts.map((p, pi) => {
    const w = `${what} part ${pi + 1}`;
    if (!p || !Array.isArray(p.steps) || !p.steps.length) throw new Error(`${w} has no steps`);
    const steps = p.steps.map((s, i) => checkStep(s, i, dict, argType, w, argRequired));
    const order = steps.map((s) => ["find", "section", "keep", "show"].indexOf(s.do));
    if (steps[0].do !== "find") throw new Error(`${w} must start with find`);
    for (let i = 1; i < order.length; i++) if (order[i] <= order[i - 1]) throw new Error(`${w}: steps must come in the order find, section, keep, show, one of each at most`);
    const out = { steps };
    if (vOne(p.when, ["always", "else"], `${w} when`, "always") === "else") { if (pi === 0) throw new Error(`${w}: the first part cannot be an "else"`); out.when = "else"; }
    if (vBool(p.need_post)) out.need_post = true;
    return out;
  }) };
}

/** One saved dictionary, checked and compiled into the shape the rest of Brain uses. Throws Error(reason). `taken` = ids in use. */
function checkStored(raw, taken) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("the dictionary is not an object");
  const id = String(raw.id || "").toUpperCase();
  if (!/^[A-Z][A-Z0-9_-]{1,15}$/.test(id)) throw new Error("the id must be 2 to 16 letters, digits, - or _, starting with a letter");
  if (taken && hasOwn(taken, id)) throw new Error(`the id ${id} is already used by ${taken[id].origin === "bundled" ? "a built-in dictionary" : taken[id].origin === "agent" ? "the reserved agent-minted namespace" : "another dictionary"}`);
  const tz = raw.tz === undefined || raw.tz === "" ? "UTC" : String(raw.tz);
  if (!validZone(tz)) throw new Error(`"${tz.slice(0, 40)}" is not a time zone this device knows`);
  const dict = { id, title: vLine(raw.title ?? id, 80, "title"), origin: "stored", tz, tz_label: vLine(raw.tz_label ?? "", 8, "time zone label", { empty: true }),
    reports: Object.create(null), blocks: Object.create(null), terms: [], terms_note: vLine(raw.terms_note ?? "", 400, "legend note", { empty: true }) };

  const reports = raw.reports && typeof raw.reports === "object" ? Object.entries(raw.reports) : [];
  if (reports.length > LIMITS.REPORTS) throw new Error(`more than ${LIMITS.REPORTS} reports`);
  for (const [slug, r] of reports) {
    const w = `report "${String(slug).slice(0, 32)}"`;
    if (BAD_KEY.has(slug) || !/^[a-z][a-z0-9_]{0,31}$/.test(slug)) throw new Error(`${w}: the short name must be lower-case letters, digits or _`);
    if (!r || typeof r !== "object") throw new Error(`${w} is not an object`);
    const channel_id = String(r.channel_id || "");
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,255}$/.test(channel_id)) throw new Error(`${w} has no channel`);
    const author = String(r.author || "").toLowerCase();
    if (author && !/^[0-9a-f]{64}$/.test(author)) throw new Error(`${w}: the author must be a 64-character public key or empty`);
    dict.reports[slug] = { name: vLine(r.name ?? slug, 60, `${w} name`), channel_id, channel: vLine(r.channel ?? "", 80, `${w} channel name`, { empty: true }), author,
      author_name: vLine(r.author_name ?? "", 60, `${w} author name`, { empty: true }), header: vRule(r.header, `${w} first line`, { optional: true }) };
  }

  const terms = Array.isArray(raw.terms) ? raw.terms : [];
  if (terms.length > LIMITS.TERMS) throw new Error(`more than ${LIMITS.TERMS} legend symbols`);
  dict.terms = terms.map((t, i) => {
    const w = `legend symbol ${i + 1}`;
    if (!t || typeof t !== "object") throw new Error(`${w} is not an object`);
    const match = vList(Array.isArray(t.match) && t.match.length ? t.match : [t.sym], 8, 16, `${w} match`).map(norm);
    const auto = vBool(t.auto);
    if (auto && !match.every(isSymbol)) throw new Error(`${w}: only symbols (not plain words) may be explained automatically`);
    return { sym: vLine(t.sym, 24, `${w} symbol`), where: vOne(t.where, ["post", "mark", "row", "tag"], `${w} place`, "tag"), match, meaning: vLine(t.meaning, 300, `${w} meaning`), auto };
  });

  const blocks = raw.blocks && typeof raw.blocks === "object" ? Object.entries(raw.blocks) : [];
  if (!blocks.length) throw new Error("the dictionary has no blocks");
  if (blocks.length > LIMITS.BLOCKS) throw new Error(`more than ${LIMITS.BLOCKS} blocks`);
  const seen = new Set();
  const seenNames = new Set();
  for (const [rawKey, b] of blocks) {
    const key = String(rawKey).normalize("NFC"), nk = norm(key);
    const w = `block ${key.slice(0, 16)}`;
    if (!nk || key.length > 16 || BAD_KEY.has(nk) || /[\s·@:<>]|→|➡|->|=>|📚|🧾|🧩/u.test(nk) || hidden(nk)) throw new Error(`${w}: a block's symbol must be short, with no spaces or any of · @ : → 📚 🧾 🧩`);
    if (STATUS_KEYS.some((k) => nk.includes(k))) throw new Error(`${w}: ✅ ⚠️ ❌ 🚫 ❓ ⏳ are reply statuses and cannot be block symbols`);
    if (seen.has(nk)) throw new Error(`${w} appears twice`);
    seen.add(nk);
    if (!b || typeof b !== "object") throw new Error(`${w} is not an object`);
    const name = String(b.name || "");
    if (!/^[a-z][a-z0-9_]{0,31}$/.test(name)) throw new Error(`${w}: the name must be lower-case letters, digits or _ (for example refund_policy)`);
    if (seenNames.has(name)) throw new Error(`${w}: the name "${name}" is already used by another block`);
    seenNames.add(name);
    const kind = vOne(b.kind, ["text", "lookup"], `${w} kind`, "text");
    const argType = b.arg && typeof b.arg === "object" && b.arg.type ? vOne(b.arg.type, Object.keys(ARG_TYPES), `${w} argument`, undefined) : undefined;
    const hasTerms = vBool(b.terms);
    if (argType === "term" && !hasTerms) throw new Error(`${w}: a "symbol" argument is only for the legend block`);
    if (hasTerms && (kind !== "text" || (argType && argType !== "term"))) throw new Error(`${w}: the legend block must be fixed text with a symbol argument or none`);
    if (kind === "text" && argType && argType !== "term") throw new Error(`${w}: a fixed-text block takes no argument`);
    const out = { name, summary: vLine(b.summary ?? name, 160, `${w} summary`), kind, versions: [] };
    if (argType) out.args = { [argType]: ARG_TYPES[argType] + (b.arg.required === true ? ", REQUIRED" : ", optional") };
    if (hasTerms) out.terms = true;
    const versions = Array.isArray(b.versions) ? b.versions : [];
    if (!versions.length || versions.length > LIMITS.VERSIONS) throw new Error(`${w} needs 1 to ${LIMITS.VERSIONS} versions`);
    let last = 0;
    const required = !!(b.arg && b.arg.required === true);
    versions.forEach((v, vi) => {
      const n = vInt(v && v.v, 1, 100000, `${w} version number`);
      if (n <= last) throw new Error(`${w}: version numbers must go up`);
      last = n;
      const make = () => (kind === "text" ? { v: n, text: vText(v.text, LIMITS.TEXT, `${w} text`) } : { v: n, lookup: checkLookup(v.lookup, dict, argType, w, required) });
      // The newest version must be right. An older one written for a block that has since changed (another kind, a report that
      // is gone) is simply no longer offered: a pin to it answers "has no version".
      if (vi === versions.length - 1) out.versions.push(make());
      else { try { out.versions.push(make()); } catch {} }
    });
    dict.blocks[key] = out;
  }
  return dict;
}

// ---------------------------------------------------------------- the live library
/** { dicts: id -> dictionary, errors: id -> why a saved dictionary was dropped, storage: text, savedAt } — replaced as a whole. */
let LIB = { dicts: Object.create(null), errors: {}, storage: "not loaded yet", savedAt: "" };
/** The saved dictionaries as written (what the editor edits and exports): id -> raw dictionary. */
let STORED_RAW = {};
/** Saved text that could not be loaded. It is copied aside before the first save overwrites it. */
let UNREAD = null;
const libListeners = new Set();
const dictList = (lib) => Object.keys(lib.dicts).map((k) => lib.dicts[k]);

function rebuildLibrary(rawById, storage, savedAt) {
  const dicts = Object.create(null), errors = {}, kept = {};
  for (const d of Object.values(DATA.dictionaries)) dicts[String(d.id).toUpperCase()] = { origin: "bundled", tz: "America/Los_Angeles", tz_label: "PT", ...d };
  const entries = rawById && typeof rawById === "object" ? Object.entries(rawById) : [];
  for (const [k, raw] of entries.slice(0, LIMITS.DICTS)) {
    const label = String((raw && raw.id) || k).toUpperCase().slice(0, 16);
    if (label === AGENT_NS_ID) { errors[label] = `📚${AGENT_NS_ID} is reserved for agent-minted glyphs`; kept[label] = raw; continue; }
    try { const d = checkStored(raw, dicts); dicts[d.id] = d; kept[d.id] = raw; }
    catch (e) { errors[label] = String(e && e.message || e).slice(0, 240); kept[label] = raw; }
  }
  if (typeof compileAgentDict === "function") {
    try { const ad = compileAgentDict(dicts); if (ad) dicts[ad.id] = ad; } catch {}
  }
  STORED_RAW = kept;
  LIB = { dicts, errors, storage, savedAt: savedAt || "" };
  libListeners.forEach((fn) => { try { fn(); } catch {} });
}

function storageArea() { try { const s = globalThis.localStorage; return s && typeof s.getItem === "function" ? s : null; } catch { return null; } }
/** Reads the saved library from this device. Never throws; with nothing saved the built-in dictionaries are served as before. */
function loadLibrary() {
  const area = storageArea();
  if (!area) return rebuildLibrary({}, "this device offers no storage; only the built-in dictionaries are available");
  let text = null;
  try { text = area.getItem(STORE_KEY); } catch (e) { return rebuildLibrary({}, `saved library could not be read (${String(e && e.message || e).slice(0, 80)})`); }
  UNREAD = null;
  if (!text) return rebuildLibrary({}, "nothing saved yet");
  try {
    if (text.length > LIMITS.JSON * 2) throw new Error("it is too large");
    const doc = JSON.parse(text);
    if (!doc || doc.version !== 1 || !doc.dictionaries || typeof doc.dictionaries !== "object" || Array.isArray(doc.dictionaries)) throw new Error("it is not a Brain library");
    rebuildLibrary(doc.dictionaries, "saved on this device", doc.savedAt);
  } catch (e) { UNREAD = text; rebuildLibrary({}, `saved library was not loaded: ${String(e && e.message || e).slice(0, 120)}. It is kept, and is copied aside before anything is saved over it`); }
}
/** Saves every dictionary in `rawById` (all must pass) and swaps the live library. Returns "" or the reason nothing was saved. */
function saveLibrary(rawById) {
  const taken = Object.create(null);
  for (const d of Object.values(DATA.dictionaries)) taken[String(d.id).toUpperCase()] = { origin: "bundled" };
  taken[AGENT_NS_ID] = { origin: "agent" };
  const clean = {};
  const entries = Object.entries(rawById || {});
  if (entries.length > LIMITS.DICTS) return `more than ${LIMITS.DICTS} dictionaries`;
  for (const [k, raw] of entries) {
    const label = String((raw && raw.id) || k).toUpperCase().slice(0, 16);
    try { const d = checkStored(raw, taken); taken[d.id] = d; clean[d.id] = raw; }
    catch (e) {
      // a dictionary that was already saved in this state stays as it is (still not served), so it cannot block other saves
      if (hasOwn(LIB.errors, label) && hasOwn(STORED_RAW, label) && JSON.stringify(STORED_RAW[label]) === JSON.stringify(raw) && !hasOwn(clean, label)) { clean[label] = raw; continue; }
      return `📚${label}: ${String(e && e.message || e)}`;
    }
  }
  const savedAt = new Date().toISOString();
  const text = JSON.stringify({ version: 1, savedAt, dictionaries: clean });
  if (text.length > LIMITS.JSON) return `the library is larger than ${Math.round(LIMITS.JSON / 1024)} KB`;
  const area = storageArea();
  if (!area) return "this device offers no storage";
  try {
    if (UNREAD !== null) { area.setItem(STORE_KEY + ".unreadable", UNREAD); UNREAD = null; }
    area.setItem(STORE_KEY, text);
  } catch (e) { return `could not save on this device (${String(e && e.message || e).slice(0, 80)})`; }
  rebuildLibrary(clean, "saved on this device", savedAt);
  return "";
}

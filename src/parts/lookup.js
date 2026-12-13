// ================================================================ PART: generic lookups (reports + find / section / keep / show)
// A stored dictionary describes a REPORT once (channel + first line + author) and builds live blocks from four step types.
// Everything here only READS: it is handed a query function, never the agent's client. No regular expression is built from raw
// library text: patterns are escaped literals with three wildcards (<n> digits, <word> no spaces, <any> anything).
const VS16 = "️";
const norm = (s) => String(s).split(VS16).join("");
const CAPS = { BLOCK: 9000, LINE: 300, LINES_PER_PART: 200, POSTS: 8, PER_POST: 3, PAGE: 500, PAGES: 3, WILDCARDS: 4, ANYS: 1, MATCH_LEN: 2000, MATCH_LEN_ANY: 500, LOOKBACK_DAYS: 14, HOURS: 168, PARTS: 6, READS: 24, POST: 100000 };
const SPLIT_RE = /^\((\d+)\/(\d+)\)\s*/;

// ---------------------------------------------------------------- time in a dictionary's zone
function zone(tz) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const parts = (ms) => { const o = {}; for (const p of fmt.formatToParts(new Date(ms))) o[p.type] = p.value; return o; };
  const day = (ms) => { const p = parts(ms); return `${p.year}-${p.month}-${p.day}`; };
  /** UTC seconds of the local midnight that starts day `d` (YYYY-MM-DD). A guess is corrected with the zone's own wall clock, so it
   * is right on daylight-saving change days and for zones far from UTC. */
  const start = (d) => {
    const [y, m, dd] = d.split("-").map(Number);
    const want = Date.UTC(y, m - 1, dd) / 1000;
    let t = want;
    for (let i = 0; i < 4; i++) {
      const p = parts(t * 1000);
      const wall = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute)) / 1000;
      if (wall === want) break;
      t -= wall - want;
    }
    // where clocks jump forward AT midnight there is no 00:00: take the first moment that belongs to the day
    for (let i = 0; i < 12 && day(t * 1000) < d; i++) t += 900;
    return t;
  };
  const shift = (d, n) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
  const bounds = (d) => [start(d), start(shift(d, 1)) - 1];                   // inclusive at both ends: the relay's `until` is inclusive
  const stamp = (sec, label) => { const p = parts(sec * 1000); return `${p.month}-${p.day} ${p.hour}:${p.minute} ${label}`; };
  return { parts, day, start, shift, bounds, stamp };
}
const validZone = (tz) => { try { new Intl.DateTimeFormat("en-CA", { timeZone: tz }); return true; } catch { return false; } };

// ---------------------------------------------------------------- text
/** Characters a person cannot see: controls, soft hyphen, zero-width and direction marks, Unicode tags. The emoji joiner
 * (U+200D) and selector (U+FE0F) stay. */
const INVISIBLE_RE = /[\u0000-\u0008\u000E-\u001F\u007F-\u009F\u00AD\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]|[\u{E0000}-\u{E0FFF}]/gu;
const hasInvisible = (s) => { INVISIBLE_RE.lastIndex = 0; return INVISIBLE_RE.test(s); };
/** Every kind of line break becomes \n and hidden characters are removed, so "a line" means what a person sees as a line. */
const tidy = (s) => String(s).replace(/\r\n?|[\u0085\u2028\u2029\u000B\u000C]/g, "\n").replace(INVISIBLE_RE, "");
/** Markdown links and bare link parentheses carry no meaning for an agent and cost context. Every quantifier is bounded, so a
 * post made of brackets cannot slow this down. */
function clean(text) {
  return tidy(String(text).slice(0, CAPS.POST))
    .replace(/!\[[^\]\n]{0,200}\]\([^)\n]{0,1000}\)/g, "")
    .replace(/\[([^\]\n]{1,300})\]\((?:https?|buzz):[^)\n]{0,1000}\)/g, "$1")
    .replace(/ ?\(https?:\/\/[^)\s]{0,1000}\)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
const squash = (s) => norm(s).replace(/\*\*|__/g, "").replace(/\s+/g, " ").trim();
/** A post's first line as a person sees it: no "(n/m)", no leading Markdown marks, no wrapping bold. */
const headOf = (text) => text.split("\n", 1)[0].replace(SPLIT_RE, "").replace(/^[#>\s]+/, "").replace(/\*\*|__/g, "").replace(/\s+/g, " ").trim();
const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const WILD_RE = /(<n>|<word>|<any>)/;
/** Why a pattern is not allowed, or "". The rules keep every wildcard unambiguous, so no line can make matching slow:
 * wildcards are separated by literal text, at most one <any>, and <n> is not followed by a digit. */
function patternProblem(text) {
  const toks = squash(String(text)).split(WILD_RE).filter((t) => t !== "");
  const wild = toks.filter((t) => WILD_RE.test(t));
  if (wild.length > CAPS.WILDCARDS) return `more than ${CAPS.WILDCARDS} wildcards`;
  if (wild.filter((t) => t === "<any>").length > CAPS.ANYS) return "more than one <any>";
  for (let i = 1; i < toks.length; i++) if (WILD_RE.test(toks[i]) && WILD_RE.test(toks[i - 1])) return "two wildcards next to each other";
  for (let i = 0; i + 1 < toks.length; i++) if (toks[i] === "<n>" && /^\d/.test(toks[i + 1])) return "<n> followed by a digit";
  return "";
}
/** A match rule { how: starts|contains|is, text } with the wildcards <n>, <word>, <any>. Never a raw regular expression.
 * <word> stops at a space and at the first character of the text that follows it, so it can never swallow its own separator. */
function matcher(rule) {
  if (!rule || !rule.text) return () => true;
  const problem = patternProblem(rule.text);
  if (problem) throw new Error(`pattern "${String(rule.text).slice(0, 40)}": ${problem} (dictionary error)`);
  const toks = squash(rule.text).split(WILD_RE).filter((t) => t !== "");
  const body = toks.map((t, i) => {
    if (t === "<n>") return "\\d+";
    if (t === "<any>") return ".*?";
    if (t !== "<word>") return escRe(t);
    const next = toks[i + 1] ? [...toks[i + 1]][0] : "";
    return next && !/\s/.test(next) ? `[^\\s${escRe(next)}]+` : "\\S+";
  }).join("");
  const how = rule.how || "starts";
  const re = new RegExp((how === "contains" ? "" : "^") + body + (how === "is" ? "$" : ""), rule.case ? "u" : "iu");
  const len = toks.includes("<any>") ? CAPS.MATCH_LEN_ANY : CAPS.MATCH_LEN;
  return (s) => re.test(squash(s).slice(0, len));
}
const anyOf = (list, how) => { const ms = (list || []).filter(Boolean).map((t) => matcher({ how, text: t, case: true })); return ms.length ? (s) => ms.some((m) => m(s)) : null; };

const BULLET_RE = /^(?:[•\-*–]|\d+[.)])\s+/;
function mkLines(text) {
  const out = []; let blank = false, fence = false;
  for (const raw of text.split("\n")) {
    const t = raw.trim();
    if (t.startsWith("```")) { fence = !fence; continue; }
    if (!t) { blank = true; continue; }
    out.push({ isHead: out.length === 0 && !blank, t, raw: fence ? raw.replace(/\s+$/, "") : t, ind: raw.length - raw.trimStart().length, bullet: BULLET_RE.test(t), table: t.startsWith("|"), rule: /^\|[\s:|-]+\|$/.test(t), blankBefore: blank, fence });
    blank = false;
  }
  return out;
}

// ---------------------------------------------------------------- reading (one query per channel+author per expansion)
/** Raw events -> posts, oldest first. A chunk or repost of a bigger post is dropped; "(n/m)" parts are joined when no whole post
 * exists. `report.dropped` (optional) receives the dropped posts. */
function assemble(events, report) {
  const posts = [...events].filter((e) => e && e.kind === 9 && typeof e.content === "string").sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : 1))
    .map((e) => { const text = clean(e.content); const m = SPLIT_RE.exec(e.content); return { id: e.id, at: e.created_at, by: e.pubkey, text, head: headOf(text), part: m ? [Number(m[1]), Number(m[2])] : null, reply: Array.isArray(e.tags) && e.tags.some((t) => t[0] === "e") }; });
  const near = (a, b, s) => a.by === b.by && Math.abs(a.at - b.at) <= s;
  const drop = new Set();
  const lineSets = new Map();
  const linesOf = (w) => { let s = lineSets.get(w.id); if (!s) { s = new Set(w.text.split("\n").map((l) => l.trim()).filter(Boolean)); lineSets.set(w.id, s); } return s; };
  for (const p of posts) {
    let ls = p.text.replace(SPLIT_RE, "").split("\n").map((l) => l.trim()).filter(Boolean);
    if (ls.length >= 3) ls = ls.slice(1, -1);              // a chunk's first and last lines may be cut mid-line
    const long = ls.filter((l) => l.length >= 40);
    for (const w of posts) {
      // an un-numbered chunk must be much smaller than the post it repeats; a numbered "(n/m)" part only has to be smaller
      if (w === p || w.part || drop.has(w.id) || !near(p, w, 180) || (p.part ? w.text.length <= p.text.length : w.text.length < 2 * p.text.length)) continue;
      const set = linesOf(w);
      const hit = ls.filter((l) => set.has(l)).length;
      const partOfW = p.part && ls.some((l) => l.length >= 20 && set.has(l));
      if ((long.length && long.some((l) => set.has(l)) && hit >= 0.6 * ls.length) || partOfW) { drop.add(p.id); break; }
    }
  }
  if (report) report.dropped = posts.filter((p) => drop.has(p.id));
  const left = posts.filter((p) => !drop.has(p.id));
  const out = [];
  for (const p of left) {
    if (!p.part) { out.push(p); continue; }
    if (p.joinedInto) continue;
    // parts of one split are sent together: same author, same count, seconds apart, each number once
    const got = new Set();
    const set = left.filter((q) => q.part && !q.joinedInto && q.part[1] === p.part[1] && near(p, q, 20) && !got.has(q.part[0]) && got.add(q.part[0])).sort((a, b) => a.part[0] - b.part[0]);
    set.forEach((q) => { q.joinedInto = true; });
    const have = new Set(set.map((q) => q.part[0]));
    const text = set.map((q) => q.text.replace(SPLIT_RE, "")).join("\n");
    out.push({ ...set[0], text, head: have.has(1) ? headOf(text) : `(part ${set[0].part[0]} of ${p.part[1]}, start missing)`, part: null, joined: true, complete: have.size === p.part[1] });
  }
  return out;
}

/** query(filters) -> events. Returns read(src, since, until) -> { posts, partial, raw } with one relay read per channel+author.
 * One reader serves a whole tool call; `budget.left` caps the relay reads that call may make. */
function reader(query, signal, budget) {
  const cache = new Map();
  return async function read(src, since, until) {
    const key = `${src.channel_id}|${src.author || ""}`;
    let c = cache.get(key);
    if (!c || c.since > since || c.until < until) {
      const lo = Math.min(since, c ? c.since : since), hi = Math.max(until, c ? c.until : until);
      const events = new Map(); let cursor = {}, partial = false;
      for (let page = 0; ; page++) {
        if (signal && typeof signal.throwIfAborted === "function") signal.throwIfAborted();
        if (budget && budget.left-- <= 0) throw new Error(`this call reached its limit of ${CAPS.READS} channel reads; ask for fewer blocks at once`);
        const f = { kinds: [9], "#h": [src.channel_id], since: Math.floor(lo), until: Math.floor(hi), limit: CAPS.PAGE, ...cursor };
        if (src.author) f.authors = [src.author];
        const got = [...(await query([f]))];
        for (const e of got) if (e && e.id) events.set(e.id, e);
        if (got.length < CAPS.PAGE) break;
        if (page + 1 >= CAPS.PAGES) { partial = true; break; }
        const last = got.sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : 1))[0];
        cursor = { until: last.created_at, before_id: last.id };
      }
      c = { since: lo, until: hi, posts: assemble([...events.values()]), partial, raw: events.size };
      cache.set(key, c);
    }
    return { posts: c.posts.filter((p) => p.at >= since && p.at <= until), partial: c.partial, raw: c.raw };
  };
}

// ---------------------------------------------------------------- the four steps
function reportOf(dict, from) {
  const r = dict.reports && Object.prototype.hasOwnProperty.call(dict.reports, from) ? dict.reports[from] : null;
  if (!r) throw new Error(`unknown report "${String(from).slice(0, 40)}" (dictionary error)`);
  if (!r.channel_id) throw new Error(`report "${r.name || from}" names no channel (dictionary error)`);
  return r;
}

async function stepFind(cfg, cx) {
  const z = cx.z, nowS = cx.now / 1000, today = z.day(cx.now);
  const srcs = (Array.isArray(cfg.from) ? cfg.from : [cfg.from]).map((f) => reportOf(cx.dict, f));
  const when = cfg.when || { kind: "day" };
  let since, until, label;
  cx.day = cx.date || today;
  if (when.kind === "day") { const d = cx.date || today; [since, until] = z.bounds(d); label = d; }
  else if (when.kind === "hours") { const h = Math.min(Math.max(Number(when.n) || 24, 1), CAPS.HOURS); since = nowS - h * 3600; until = nowS; label = `the last ${h} h`; }
  else if (when.kind === "latest") { const n = Math.min(Math.max(Number(when.days) || 4, 1), CAPS.LOOKBACK_DAYS); const d = cx.date || today; since = z.start(z.shift(d, -(n - 1))); until = z.bounds(d)[1]; label = `the ${n} days to ${d}`; }
  else throw new Error(`unknown window "${String(when.kind).slice(0, 20)}" (dictionary error)`);
  const skip = anyOf(cfg.skip_heads, "starts");
  let hits = [];
  for (const src of srcs) {
    const { posts, partial, raw } = await cx.read(src, since, until);
    cx.read_count += raw; if (partial) cx.partial = true;
    const m = matcher(src.header);
    for (const p of posts) if (m(p.head) && !(skip && skip(p.head)) && !(cfg.no_replies && p.reply)) hits.push({ ...p, channel: src.channel || src.channel_id, report: src.name });
  }
  hits.sort((a, b) => a.at - b.at);
  // a split repost with parts missing must not win over the whole post it repeats
  if (hits.some((p) => !p.joined || p.complete)) hits = hits.filter((p) => !p.joined || p.complete);
  const pick = cfg.pick || "last";
  cx.several = pick === "all";
  if (pick === "last") hits = hits.slice(-1); else if (pick === "first") hits = hits.slice(0, 1); else hits.reverse();   // all: newest first
  cx.where = { label, names: srcs.map((s) => s.name || `#${s.channel}`).join(" / "), channels: [...new Set(srcs.map((s) => "#" + (s.channel || s.channel_id)))].join(", ") };
  return hits.map((p) => ({ post: p, lines: mkLines(p.text), whole: true, matched: 0 }));
}

function stepSection(cfg, docs) {
  const start = matcher(cfg.start), end = cfg.end && cfg.end.kind === "marker" ? matcher(cfg.end) : null;
  const kind = (cfg.end && cfg.end.kind) || "heading";
  return docs.map((d) => {
    const L = d.lines, out = [];
    for (let i = 0; i < L.length; i++) {
      if (!start(L[i].t)) continue;
      if (cfg.include_start !== false) out.push(L[i]);
      let j = i + 1;
      for (; j < L.length; j++) {
        const x = L[j];
        if (kind === "marker" ? end(x.t) : kind === "blank" ? x.blankBefore && j > i + 1 : kind === "heading" ? !x.bullet && !x.table && !x.fence && x.ind === 0 : false) break;
        out.push(x);
      }
      if (!cfg.every) break;
      i = j - 1;
    }
    return { ...d, lines: out, whole: false };
  });
}

/** Whole-word test: the neighbour on each side must not be of the same class (letter / digit) as the text's own edge character. */
function wordRe(text, flags = "u") {
  const cls = (ch) => (/\p{L}/u.test(ch) ? "\\p{L}" : /\p{N}/u.test(ch) ? "\\p{N}" : null);
  const a = cls(text[0]), b = cls(text[text.length - 1]);
  return new RegExp((a ? `(?<!${a})` : "") + escRe(text) + (b ? `(?!${b})` : ""), flags);
}
/** Does a line name the argument? word = a whole word anywhere; first = the line's first word (after a bullet or bracket). */
function argTest(mode, arg) {
  if (!arg || !mode || mode === "ignore") return null;
  if (mode === "first") { const re = new RegExp(`^(?:[•\\-*–]\\s+)?[\\[{(]?${escRe(arg)}[\\]})]?(?![\\p{L}\\p{N}.])`, "u"); return (s) => re.test(s); }
  if (mode === "word") { const re = wordRe(arg); return (s) => re.test(s); }
  return (s) => s.includes(arg);
}
const textTests = (list, words) => { const ms = (list || []).filter(Boolean).map((t) => (words ? ((re) => (s) => re.test(norm(s)))(wordRe(norm(t), "iu")) : matcher({ how: "contains", text: t }))); return ms.length ? (s) => ms.some((m) => m(s)) : null; };

function stepKeep(cfg, docs, cx) {
  const has = textTests(cfg.has, cfg.words), hasNot = textTests(cfg.has_not, cfg.words), starts = anyOf(cfg.starts, "starts");
  const arg = argTest(cfg.arg, cx.arg);
  if (cfg.arg && cfg.arg !== "ignore" && !cx.arg && !cfg.arg_optional) throw new Error("a keep step needs the block's argument (dictionary error)");
  return docs.map((d) => {
    const ok = (x) => !x.rule
      && (cfg.only === "bullets" ? x.bullet : cfg.only === "rows" ? x.table : cfg.only === "plain" ? !x.bullet && !x.table : true)
      && (!has || has(x.t)) && (!hasNot || !hasNot(x.t)) && (!starts || starts(x.t) || starts(x.t.replace(BULLET_RE, ""))) && (!arg || arg(x.t));
    const keep = d.lines.map(ok);
    if (cfg.with_indented) for (let i = 1; i < d.lines.length; i++) if (!keep[i] && keep[i - 1] && d.lines[i].ind > 0 && !d.lines[i].blankBefore) keep[i] = true;
    let lines = d.lines.filter((_, i) => keep[i]);
    const matched = lines.length;
    if (cfg.take && Number(cfg.take.n) > 0) lines = cfg.take.from === "end" ? lines.slice(-Number(cfg.take.n)) : lines.slice(0, Number(cfg.take.n));
    const tableHead = cfg.table_header !== false && lines.length && lines[0].table ? d.lines.find((x) => x.table && !x.rule) : null;
    return { ...d, lines, matched, whole: false, tableHead: tableHead && !lines.includes(tableHead) ? tableHead : null };
  });
}

const cutTo = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
function fill(tpl, v) {
  return String(tpl ?? "").replace(/\{count "([^"]{1,40})"\}/g, (_, t) => { const re = wordRe(t, "iu"); return String(v.lines.filter((l) => re.test(l)).length); })
    .replace(/\{(\w{1,12})(?::(\d{1,4}))?\}/g, (m, k, n) => (Object.prototype.hasOwnProperty.call(v.vars, k) ? (n ? cutTo(String(v.vars[k]), Number(n)) : String(v.vars[k])) : m));
}

function stepShow(cfg, docs, cx) {
  cfg = cfg || {};
  const z = cx.z, w = cx.where || { label: "", names: "", channels: "" }, tzl = cx.dict.tz_label || cx.dict.tz || "";
  const base = { arg: cx.arg || "", day: cx.day || z.day(cx.now), when: w.label, report: w.names, channel: w.channels };
  if (!docs.length) return { text: fill(cfg.none_found ?? `not found: no ${w.names} post in ${w.channels} for ${w.label}`, { lines: [], vars: base }), found: false, src: null };
  const maxLine = Math.min(Math.max(Number(cfg.max_line) || CAPS.LINE, 40), 2000);
  const strip = (x) => (x.fence ? "" : " ".repeat(Math.min(x.ind, 4))) + cutTo(cfg.strip_bullets === false ? x.raw : x.raw.replace(BULLET_RE, ""), maxLine);
  const layout = cfg.layout || (docs.length > 1 || cx.several ? "posts" : "lines");
  const out = [];
  if (layout === "posts") {
    const shown = docs.filter((d) => d.whole || d.lines.length).slice(0, Math.min(Math.max(Number(cfg.max_posts) || CAPS.POSTS, 1), 30));
    const per = Math.min(Math.max(Number(cfg.per_post ?? CAPS.PER_POST), 0), 20);
    const rows = shown.map((d) => {
      const lines = d.lines.filter((x) => !x.isHead).slice(0, per);
      return `• ${z.stamp(d.post.at, tzl)} · ${cutTo(d.post.head, lines.length ? 70 : 160)}` + (d.tableHead ? `\n    ${strip(d.tableHead).trim()}` : "") + lines.map((x) => `\n    ${strip(x).trim()}`).join("");
    });
    const vars = { ...base, posts: rows.length, count: rows.length };
    const src = `${w.channels}, ${cx.read_count} posts read`;
    if (!rows.length) return { text: fill(cfg.nothing_left ?? `not found: nothing matching in ${w.channels} for ${w.label}`, { lines: [], vars }), found: false, src };
    if (cfg.title) out.push(fill(cfg.title, { lines: [], vars }));
    out.push(...rows);
    return { text: out.join("\n"), found: true, src };
  }
  const d = docs[0], p = d.post;
  const body = cfg.title && /\{head/.test(cfg.title) ? d.lines.filter((x) => !x.isHead) : d.lines;
  const texts = d.whole ? null : [...(d.tableHead ? [d.tableHead] : []), ...body].map(strip);
  const vars = { ...base, head: p.head, time: z.stamp(p.at, tzl), count: texts ? texts.length : d.lines.length, matched: d.matched };
  const src = `#${p.channel} ${z.stamp(p.at, tzl)}` + (p.joined ? (p.complete ? " (joined from split parts, may have gaps)" : " (INCOMPLETE: split parts missing)") : "");
  if (texts && !texts.length) return { text: fill(cfg.nothing_left ?? `not found: the ${w.names} post of ${vars.time} has no matching lines`, { lines: [], vars }), found: false, src };
  if (cfg.title) out.push(fill(cfg.title, { lines: texts || [], vars }));
  if (cfg.body === false) { /* title only */ }
  else if (d.whole) out.push(p.text);
  else out.push(...texts.slice(0, CAPS.LINES_PER_PART).map((t) => (cfg.line_prefix ? fill(cfg.line_prefix, { lines: [], vars }) : "") + t));
  if (texts && texts.length > CAPS.LINES_PER_PART) out.push(`… [${texts.length - CAPS.LINES_PER_PART} more lines not shown]`);
  return { text: out.join("\n"), found: true, src };
}

/** Keeps a block's parts under the size cap by shortening the LONGEST part from its end, so later parts (a held-names line,
 * a second list) are not the ones that disappear. */
function fitParts(texts, cap) {
  const total = () => texts.reduce((n, t) => n + t.length + 1, 0);
  for (let guard = 0; guard < 400 && total() > cap; guard++) {
    let k = 0; for (let i = 1; i < texts.length; i++) if (texts[i].length > texts[k].length) k = i;
    const lines = texts[k].split("\n");
    const marked = /^… \[(\d+) more lines not shown\]$/.exec(lines[lines.length - 1]);
    const body = marked ? lines.slice(0, -1) : lines;
    if (body.length <= 3) break;
    const drop = Math.max(1, Math.ceil(body.length / 20));
    texts[k] = [...body.slice(0, body.length - drop), `… [${(marked ? Number(marked[1]) : 0) + drop} more lines not shown]`].join("\n");
  }
  return texts;
}

/** A block's lookup. cx0 = { dict, query, signal, arg, date, now, read? }. Returns [text, source label or null, quoted]:
 * `quoted` is true whenever a post was matched, so its text (even inside a "nothing left" wording) is treated as data. */
async function runLookup(lookup, cx0) {
  const dict = cx0.dict, z = zone(dict.tz || "UTC");
  const read = cx0.read || reader(cx0.query, cx0.signal, { left: CAPS.READS });
  const out = []; let src = null, anyFound = false, groupFound = false, partial = false, quoted = false, totalRead = 0;
  for (const part of (lookup && lookup.parts) || []) {
    const when = part.when || "always";
    if (when === "always") groupFound = false;
    if (when === "else" && groupFound) continue;
    const cx = { dict, z, read, now: cx0.now, arg: cx0.arg, date: cx0.date, read_count: 0 };
    let docs = [];
    for (const s of part.steps || []) {
      if (s.do === "find") docs = await stepFind(s, cx);
      else if (s.do === "section") docs = stepSection(s, docs);
      else if (s.do === "keep") docs = stepKeep(s, docs, cx);
      else if (s.do !== "show") throw new Error(`unknown step "${String(s.do).slice(0, 20)}" (dictionary error)`);
    }
    totalRead += cx.read_count;
    if (docs.length) quoted = true;
    const res = stepShow((part.steps || []).find((s) => s.do === "show"), docs, cx);
    if (cx.partial) partial = true;
    if (res.found) { groupFound = true; anyFound = true; }
    if (res.text) out.push(res.text);
    if (res.src && !src) src = res.src;
    if (res.src === null && part.need_post) break;
  }
  let text = fitParts(out, CAPS.BLOCK - 300).join("\n");
  if (partial) text += `\n[only the newest ${CAPS.PAGE * CAPS.PAGES} posts of the window were read]`;
  return [text, anyFound ? src : null, quoted, totalRead];
}

// ---------------------------------------------------------------- channel study (shared by editor + brain_study tool)
/** Groups a channel's recent posts by first line, so a person or agent can pick recurring report headers. */
function suggestHeads(events) {
  const groups = new Map();
  for (const p of assemble(events)) {
    let key = p.head.replace(/\d+/g, "<n>");
    const at = [" · ", " — ", ": "].map((x) => key.indexOf(x)).filter((i) => i > 0).sort((a, b) => a - b)[0];
    if (at !== undefined) key = key.slice(0, at);
    key = key.slice(0, 80).trim();
    if (!key || patternProblem(key)) continue;
    const g = groups.get(key) || { text: key, count: 0, authors: new Map(), last: 0 };
    g.count++; g.authors.set(p.by, (g.authors.get(p.by) || 0) + 1); g.last = Math.max(g.last, p.at);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 15)
    .map((g) => ({ text: g.text, count: g.count, author: [...g.authors.entries()].sort((a, b) => b[1] - a[1])[0][0], authors: g.authors.size, last: g.last }));
}

const STUDY_SYM_IGNORE = new Set(["•", "·", "—", "–", "…", "│", "→", "≈", "≥", "≤", "−", "×", "‘", "’", "“", "”"]);
const STUDY_SYM_RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*|[✓✗▲▼►◄]/gu;

/** Summarizes a channel's recent posts into recurring report headers, authors, line structures and recurring symbols. */
function studyChannel(events) {
  const posts = assemble(events);
  const byAuthor = new Map();
  const groups = new Map();
  const symCounts = new Map();
  for (const p of posts) {
    byAuthor.set(p.by, (byAuthor.get(p.by) || 0) + 1);
    const lines = mkLines(p.text);
    const hasBullets = lines.some((x) => x.bullet);
    const hasTables = lines.some((x) => x.table);
    let key = p.head.replace(/\d+/g, "<n>");
    const at = [" · ", " — ", ": "].map((x) => key.indexOf(x)).filter((i) => i > 0).sort((a, b) => a - b)[0];
    if (at !== undefined) key = key.slice(0, at);
    key = key.slice(0, 80).trim();
    if (key && !patternProblem(key)) {
      let g = groups.get(key);
      if (!g) {
        g = { text: key, count: 0, authors: new Map(), last: 0, bullets: 0, tables: 0, linesSum: 0, sampleHead: "", sampleBody: "" };
        groups.set(key, g);
      }
      g.count += 1;
      g.authors.set(p.by, (g.authors.get(p.by) || 0) + 1);
      if (hasBullets) g.bullets += 1;
      if (hasTables) g.tables += 1;
      g.linesSum += lines.length;
      if (p.at >= g.last) {
        g.last = p.at;
        g.sampleHead = cutTo(p.head, 100);
        const bodyLine = lines.find((x) => !x.isHead && !x.rule);
        g.sampleBody = bodyLine ? cutTo(bodyLine.t, 110) : "";
      }
    }
    STUDY_SYM_RE.lastIndex = 0;
    const seenInPost = new Set();
    let m;
    while ((m = STUDY_SYM_RE.exec(p.text)) !== null) {
      const s = norm(m[0]);
      if (!s || STUDY_SYM_IGNORE.has(s) || seenInPost.has(s)) continue;
      seenInPost.add(s);
      symCounts.set(s, (symCounts.get(s) || 0) + 1);
    }
  }
  const authors = [...byAuthor.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([pubkey, count]) => ({ pubkey, count }));
  const headers = [...groups.values()].sort((a, b) => b.count - a.count || b.last - a.last).slice(0, 12).map((g) => ({
    pattern: g.text,
    count: g.count,
    author: [...g.authors.entries()].sort((a, b) => b[1] - a[1])[0][0],
    authors: g.authors.size,
    bullets: g.bullets,
    tables: g.tables,
    avgLines: Math.round(g.linesSum / g.count),
    sampleHead: g.sampleHead,
    sampleBody: g.sampleBody,
  }));
  const symbols = [...symCounts.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([sym, postsWith]) => ({ sym, postsWith }));
  return { rawCount: Array.isArray(events) ? events.length : 0, postCount: posts.length, authors, headers, symbols };
}

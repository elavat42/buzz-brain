// ================================================================ PART: agent proposals queue (drafts only; owner approves)
// Agents can propose new dictionaries or additions (reports, blocks, legend terms) through brain_propose.
// Every proposal is validated by checkStored() against a simulated post-merge dictionary BEFORE being queued, and stored in a
// separate bounded queue (PROPOSALS_KEY). Nothing here ever modifies LIB or STORED_RAW: only the owner approving on the Brain
// editor page can make a proposal live.
const PROPOSALS_KEY = "lateralus.brain.proposals.v1";
const MAX_PROPOSALS = 20;
const PROPOSALS_JSON_CAP = 131072;
const PROP_ACTIONS = ["new_dict", "upsert_report", "upsert_block", "upsert_term"];
const PROPOSE_SCHEMA_HINT = [
  "brain_propose schema (reports and blocks MUST be JSON objects keyed by slug/emoji, not arrays):",
  "{",
  '  "id": "OPS", "title": "Ops desk", "tz": "America/Los_Angeles", "tz_label": "PT",',
  '  "reports": { "<slug>": { "name": "Job health", "channel_id": "<id>", "author": "<64-hex or empty>", "header": { "how": "starts", "text": "🩺 job health" } } },',
  '  "blocks": {',
  '    "🩺": { "name": "health", "summary": "Latest job health", "kind": "lookup", "arg": { "type": "date", "required": false },',
  '      "versions": [{ "v": 1, "lookup": { "parts": [{ "steps": [',
  '        { "do": "find", "from": "<slug>", "when": { "kind": "latest", "days": 4 }, "pick": "last" },',
  '        { "do": "keep", "only": "all", "take": { "from": "start", "n": 30 } },',
  '        { "do": "show", "title": "{head}" }',
  "      ] }] } }] },",
  '    "📌": { "name": "sop", "summary": "Fixed text", "kind": "text", "versions": [{ "v": 1, "text": "..." }] }',
  "  },",
  '  "terms": [{ "sym": "🟢", "where": "tag", "meaning": "healthy", "auto": true }]',
  "}",
  'For upsert_block on an existing dict: { "symbol": "🧭", "block": { ... }, "reports": { "<slug>": { ... } } } — optional "reports" lets you add a new report and its block in one proposal.',
  "Rules: reports only take {name, channel_id, author, header} (section slicing and ticker filtering go in block steps). Step order: find -> section -> keep -> show (find required; keep supports arg:'word', arg_optional:true). when.kind: day | latest (days:1..14) | hours (n:1..168). pick: last | first | all. arg.type: date | sym | word (omit arg if none). term.where: post | mark | row | tag.",
].join("\n");

let PROPOSALS = [];
const propListeners = new Set();
const notifyProposals = () => propListeners.forEach((fn) => { try { fn(); } catch {} });

function propClone(x) { return JSON.parse(JSON.stringify(x)); }
function isPlainObj(x) { return !!x && typeof x === "object" && !Array.isArray(x); }

/** Deep copy of a dictionary with safe container shapes and untrusted channel/author display names cleared. */
function cleanDraftDict(raw) {
  const out = isPlainObj(raw) ? propClone(raw) : {};
  out.blocks = isPlainObj(out.blocks) ? Object.fromEntries(Object.entries(out.blocks).filter(([, b]) => isPlainObj(b))) : {};
  out.reports = isPlainObj(out.reports) ? Object.fromEntries(Object.entries(out.reports).filter(([, r]) => isPlainObj(r))) : {};
  out.terms = Array.isArray(out.terms) ? out.terms.filter(isPlainObj) : [];
  for (const r of Object.values(out.reports)) { r.channel = ""; r.author_name = ""; }
  for (const b of Object.values(out.blocks)) if (!Array.isArray(b.versions)) b.versions = [];
  return out;
}

function loadProposals() {
  try {
    const area = storageArea();
    const raw = area && area.getItem(PROPOSALS_KEY);
    if (!raw) { PROPOSALS = []; notifyProposals(); return; }
    if (raw.length > PROPOSALS_JSON_CAP * 2) { PROPOSALS = []; notifyProposals(); return; }
    const doc = JSON.parse(raw);
    const list = doc && doc.version === 1 && Array.isArray(doc.items) ? doc.items : [];
    PROPOSALS = list.filter((p) => isPlainObj(p) && typeof p.id === "string" && PROP_ACTIONS.includes(p.action) && typeof p.dictId === "string" && isPlainObj(p.payload)).slice(0, MAX_PROPOSALS);
  } catch { PROPOSALS = []; }
  notifyProposals();
}

function saveProposals() {
  const area = storageArea();
  if (!area) return "";
  const text = JSON.stringify({ version: 1, items: PROPOSALS.slice(0, MAX_PROPOSALS) });
  if (text.length > PROPOSALS_JSON_CAP) return "the pending proposals queue is full (over 128 KB); wait for the owner to review existing proposals";
  try { area.setItem(PROPOSALS_KEY, text); return ""; }
  catch (e) { return `could not store the proposal (${String((e && e.message) || e).slice(0, 80)})`; }
}

/** Applies a proposal against the current saved library in memory and validates the resulting dictionary with checkStored().
 * Throws Error(reason) on any rule violation. Returns { dictId, action, targetKey, summary, merged, warnings }. */
function simulateProposal(action, dictIdRaw, payload, lib, storedRaw) {
  if (!PROP_ACTIONS.includes(action)) throw new Error(`action must be one of: ${PROP_ACTIONS.join(", ")}`);
  if (!isPlainObj(payload)) throw new Error("payload must be a JSON object");
  const today = new Date().toISOString().slice(0, 10);
  const dictId = String(dictIdRaw || (action === "new_dict" ? payload.id : "") || "").trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_-]{1,15}$/.test(dictId)) throw new Error("dictionary_id must be 2 to 16 letters, digits, - or _, starting with a letter");
  if (dictId === AGENT_NS_ID) throw new Error(`📚${AGENT_NS_ID} is managed via brain_mint, not brain_propose`);
  if (hasOwn(lib.dicts, dictId) && lib.dicts[dictId].origin === "bundled") throw new Error(`📚${dictId} is a built-in dictionary and cannot be changed by proposals`);

  let merged, targetKey, summary;
  let touchedReports = [];
  const taken = Object.create(null);
  for (const [k, d] of Object.entries(lib.dicts)) {
    if (action !== "new_dict" && k === dictId) continue;
    taken[k] = d;
  }

  if (action === "new_dict") {
    if (hasOwn(storedRaw, dictId)) throw new Error(`📚${dictId} already exists; use upsert_report, upsert_block or upsert_term to extend it`);
    if (Array.isArray(payload.blocks)) throw new Error('payload.blocks must be an object keyed by emoji symbol (e.g. {"🩺": {name, summary, kind, versions}}), not an array');
    if (Array.isArray(payload.reports)) throw new Error('payload.reports must be an object keyed by report slug (e.g. {"job_health": {name, channel_id, ...}}), not an array');
    merged = cleanDraftDict(payload);
    merged.id = dictId;
    if (!merged.tz) merged.tz = "UTC";
    for (const b of Object.values(merged.blocks)) {
      if (Array.isArray(b.versions) && b.versions.length) {
        b.versions = b.versions.filter(isPlainObj).map((v, i) => ({ v: Number.isInteger(v.v) ? v.v : i + 1, since: v.since || today, ...v }));
      }
    }
    touchedReports = Object.keys(merged.reports);
    targetKey = "*";
    summary = `New dictionary 📚${dictId} (${Object.keys(merged.reports).length} reports, ${Object.keys(merged.blocks).length} blocks, ${merged.terms.length} terms)`;
  } else {
    if (!hasOwn(storedRaw, dictId)) throw new Error(`📚${dictId} is not a saved dictionary yet; use action "new_dict" first`);
    merged = cleanDraftDict(storedRaw[dictId]);
    merged.id = dictId;
    if (action === "upsert_report") {
      const slug = String(payload.slug || "").trim();
      if (!slug || BAD_KEY.has(slug)) throw new Error("payload.slug is missing");
      if (!isPlainObj(payload.report)) throw new Error("payload.report must be an object");
      const r = propClone(payload.report);
      r.channel = ""; r.author_name = "";
      const existed = hasOwn(merged.reports, slug);
      merged.reports[slug] = r;
      touchedReports = [slug];
      targetKey = "report:" + slug;
      summary = `${existed ? "Update" : "Add"} report "${slug}" in 📚${dictId}`;
    } else if (action === "upsert_block") {
      const sym = String(payload.symbol || "").normalize("NFC").trim();
      if (!sym || BAD_KEY.has(norm(sym))) throw new Error("payload.symbol is missing");
      if (!isPlainObj(payload.block)) throw new Error("payload.block must be an object");
      if (payload.reports !== undefined) {
        if (!isPlainObj(payload.reports)) throw new Error('payload.reports must be an object keyed by report slug (e.g. {"job_health": {name, channel_id, ...}}), not an array');
        for (const [slug, rep] of Object.entries(payload.reports)) {
          if (!slug || BAD_KEY.has(slug)) throw new Error("payload.reports contains an invalid slug");
          if (!isPlainObj(rep)) throw new Error(`payload.reports["${slug}"] must be an object`);
          const r = propClone(rep);
          r.channel = ""; r.author_name = "";
          merged.reports[slug] = r;
          touchedReports.push(slug);
        }
      }
      const nb = propClone(payload.block);
      const existingKey = Object.keys(merged.blocks).find((k) => norm(k) === norm(sym));
      const old = existingKey ? merged.blocks[existingKey] : null;
      const incoming = Array.isArray(nb.versions) ? nb.versions.filter(isPlainObj) : [];
      if (!incoming.length) throw new Error("payload.block.versions needs at least one version");
      const latest = incoming[incoming.length - 1];
      const withRep = touchedReports.length === 1 ? ` + report "${touchedReports[0]}"`
        : touchedReports.length > 1 ? ` + ${touchedReports.length} reports` : "";
      if (old && Array.isArray(old.versions) && old.versions.length) {
        const oldLast = old.versions[old.versions.length - 1];
        const sameKind = (old.kind || "text") === (nb.kind || "text");
        nb.versions = [...(sameKind ? propClone(old.versions) : []), { ...latest, v: (Number(oldLast.v) || 1) + 1, since: today }].slice(-LIMITS.VERSIONS);
        merged.blocks[existingKey] = nb;
        targetKey = "block:" + norm(existingKey);
        summary = `Update block ${existingKey} (${nb.name || ""})${withRep} in 📚${dictId} to v${nb.versions[nb.versions.length - 1].v}`;
      } else {
        nb.versions = incoming.map((v, i) => ({ since: today, ...v, v: Number.isInteger(v.v) ? v.v : i + 1 })).slice(-LIMITS.VERSIONS);
        merged.blocks[sym] = nb;
        targetKey = "block:" + norm(sym);
        summary = `Add block ${sym} (${nb.name || ""})${withRep} to 📚${dictId}`;
      }
    } else if (action === "upsert_term") {
      if (!isPlainObj(payload.term)) throw new Error("payload.term must be an object");
      const t = propClone(payload.term);
      const tSym = norm(String(t.sym || ""));
      const tWhere = String(t.where || "tag");
      const idx = merged.terms.findIndex((x) => norm(String(x.sym || "")) === tSym && String(x.where || "tag") === tWhere);
      if (idx >= 0) merged.terms[idx] = t; else merged.terms.push(t);
      targetKey = `term:${tSym}:${tWhere}`;
      summary = `${idx >= 0 ? "Update" : "Add"} legend term ${t.sym || "?"} in 📚${dictId}`;
    }
  }

  // Full schema, wildcard, frame-imitation, hidden-char, duplicate-name & reference validation
  const compiled = checkStored(merged, taken);
  const warnings = [];
  for (const slug of touchedReports) {
    const r = compiled.reports[slug];
    if (r && !r.author) warnings.push(`Report "${slug}" has no author filter (anyone who posts in that channel can be quoted).`);
  }
  return { dictId: compiled.id, action, targetKey, summary, merged, warnings, touchedReports };
}

function enqueueProposal({ who, action, dictionary_id, payload, rationale }) {
  const whyText = rationale === undefined || rationale === null ? "" : vLine(String(rationale), 300, "rationale", { empty: true });
  const sim = simulateProposal(action, dictionary_id, payload, LIB, STORED_RAW);
  const byKey = String((who && who.key) || "");
  const byName = String((who && who.name) || "an agent").slice(0, 40);
  const dupIdx = PROPOSALS.findIndex((p) => p.byKey === byKey && p.dictId === sim.dictId && p.action === sim.action && p.targetKey === sim.targetKey);
  if (dupIdx < 0 && PROPOSALS.length >= MAX_PROPOSALS) {
    throw new Error(`the pending proposals queue already has ${MAX_PROPOSALS} items; wait for the owner to review them on the Brain editor page`);
  }
  let pid;
  try { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); pid = "p_" + (a[0] % 1679616).toString(36).padStart(4, "0"); }
  catch { pid = "p_" + ((Date.now() + PROPOSALS.length) % 1679616).toString(36).padStart(4, "0"); }
  const cleanPayload = action === "new_dict" ? sim.merged : propClone(payload);
  if (action === "upsert_report" && isPlainObj(cleanPayload.report)) { cleanPayload.report.channel = ""; cleanPayload.report.author_name = ""; }
  if (action === "upsert_block" && isPlainObj(cleanPayload.reports)) {
    for (const r of Object.values(cleanPayload.reports)) if (isPlainObj(r)) { r.channel = ""; r.author_name = ""; }
  }
  const rec = { id: dupIdx >= 0 ? PROPOSALS[dupIdx].id : pid, at: Date.now(), byKey, byName, action: sim.action, dictId: sim.dictId,
    targetKey: sim.targetKey, summary: sim.summary, rationale: whyText, warnings: sim.warnings, payload: cleanPayload };
  const next = PROPOSALS.slice();
  if (dupIdx >= 0) next[dupIdx] = rec; else next.unshift(rec);
  const prev = PROPOSALS;
  PROPOSALS = next;
  const err = saveProposals();
  if (err) { PROPOSALS = prev; throw new Error(err); }
  notifyProposals();
  return rec;
}

function removeProposal(id) {
  const before = PROPOSALS.length;
  PROPOSALS = PROPOSALS.filter((p) => p.id !== id);
  if (PROPOSALS.length !== before) { saveProposals(); notifyProposals(); }
}

function clearProposals() {
  PROPOSALS = [];
  saveProposals();
  notifyProposals();
}

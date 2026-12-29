// ================================================================ PART: sandboxed 📚AGENT namespace (brain_mint) + team roles
// Trusted agents can mint live, read-only glyphs (emoji + slug) into 📚AGENT when the owner turns minting on.
// Hard fences:
//   - Never touches built-in (LTS) or owner-curated (DESK/OPS) dictionaries; those stay owner-approved only.
//   - Every 📚AGENT expansion (even fixed text) is framed as untrusted data (│ prefix) and tagged with its author.
//   - Lookups still run strictly with the calling agent's own channel membership and read-only query budget.
//   - Owner can Preview, Promote to any saved dictionary (e.g. DESK), or Delete any 📚AGENT block on the Brain editor page.
const AGENT_NS_ID = "AGENT";
const AGENT_NS_KEY = "lateralus.brain.agent_ns.v1";
const AGENT_NS_MAX_BLOCKS = 40;
const AGENT_NS_MAX_TEXT = 2000;
const AGENT_NS_JSON_CAP = 131072;
const ROLES_KEY = "lateralus.brain.roles.v1";

// Curated auto-pick emojis: visually distinct, valid symbols, never colliding with reply statuses or reserved grammar chars.
const AUTO_EMOJI_POOL = [
  "🛰", "🗞", "🔖", "🗂", "📡", "📎", "🗒", "🧷", "🛎", "🔦",
  "🧰", "🧲", "🪁", "🪙", "🧿", "🪩", "🪶", "🪴", "⚓", "📯",
  "🏷", "🧵", "🪜", "🪣", "🪞", "🪬", "🥁", "🔭", "🔬", "🧬",
  "⏱", "🗓", "📬", "📥", "📤", "🧭", "📌", "💡", "🔔", "🪁",
  "🧿", "🎯", "🧮", "🧪", "🧱", "🧰", "🧲", "🗺", "📍", "🔖",
].filter((v, i, a) => a.indexOf(v) === i);

function defaultAgentZone() {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (z && validZone(z)) return z;
  } catch {}
  return "UTC";
}
function defaultZoneShort(tz) {
  try {
    const v = (new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortGeneric" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName") || {}).value || "";
    return v.length <= 8 && !/\s/.test(v) ? v : "";
  } catch { return ""; }
}
function emptyAgentRaw() {
  const tz = defaultAgentZone();
  return { id: AGENT_NS_ID, title: "Agent-minted glyphs", tz, tz_label: defaultZoneShort(tz) || (tz === "UTC" ? "UTC" : ""), reports: {}, blocks: {}, terms: [] };
}

let AGENT_NS = { version: 1, enabled: false, allowed: [], raw: emptyAgentRaw(), meta: {} };
let ROLES_CFG = { version: 1, agents: {} };
const agentNsListeners = new Set();
const rolesListeners = new Set();
const notifyAgentNs = () => agentNsListeners.forEach((fn) => { try { fn(); } catch {} });
const notifyRoles = () => rolesListeners.forEach((fn) => { try { fn(); } catch {} });

function loadAgentNs() {
  try {
    const area = storageArea();
    const rawText = area && area.getItem(AGENT_NS_KEY);
    if (!rawText || rawText.length > AGENT_NS_JSON_CAP * 2) {
      AGENT_NS = { version: 1, enabled: false, allowed: [], raw: emptyAgentRaw(), meta: {} };
      notifyAgentNs();
      return;
    }
    const doc = JSON.parse(rawText);
    const cleaned = cleanDraftDict(doc && doc.raw);
    cleaned.id = AGENT_NS_ID;
    cleaned.title = "Agent-minted glyphs";
    if (!cleaned.tz || !validZone(cleaned.tz)) cleaned.tz = "America/Los_Angeles";
    if (cleaned.tz_label === undefined) cleaned.tz_label = "PT";
    const allowed = Array.isArray(doc && doc.allowed) ? doc.allowed.filter((x) => typeof x === "string" && x).slice(0, 32) : [];
    const meta = isPlainObj(doc && doc.meta) ? doc.meta : {};
    AGENT_NS = { version: 1, enabled: !!(doc && doc.enabled), allowed, raw: cleaned, meta };
  } catch {
    AGENT_NS = { version: 1, enabled: false, allowed: [], raw: emptyAgentRaw(), meta: {} };
  }
  notifyAgentNs();
}

function saveAgentNs(next) {
  const candidate = next || AGENT_NS;
  const text = JSON.stringify({ version: 1, enabled: !!candidate.enabled, allowed: candidate.allowed || [], raw: candidate.raw, meta: candidate.meta || {} });
  if (text.length > AGENT_NS_JSON_CAP) return "the 📚AGENT namespace is full (over 128 KB); delete or promote old glyphs on the Brain editor page";
  const area = storageArea();
  if (area) {
    try { area.setItem(AGENT_NS_KEY, text); }
    catch (e) { return `could not store 📚AGENT (${String((e && e.message) || e).slice(0, 80)})`; }
  }
  AGENT_NS = { version: 1, enabled: !!candidate.enabled, allowed: candidate.allowed || [], raw: candidate.raw, meta: candidate.meta || {} };
  notifyAgentNs();
  return "";
}

function setAgentNsPolicy({ enabled, allowed }) {
  const next = {
    ...AGENT_NS,
    enabled: enabled !== undefined ? !!enabled : AGENT_NS.enabled,
    allowed: allowed !== undefined ? (Array.isArray(allowed) ? allowed.filter((x) => typeof x === "string" && x).slice(0, 32) : []) : AGENT_NS.allowed,
  };
  const err = saveAgentNs(next);
  if (!err) refreshAgentDict();
  return err;
}

function loadRoles() {
  try {
    const area = storageArea();
    const raw = area && area.getItem(ROLES_KEY);
    if (!raw) { ROLES_CFG = { version: 1, agents: {} }; notifyRoles(); return; }
    const p = JSON.parse(raw);
    const out = {};
    if (isPlainObj(p && p.agents)) {
      for (const [k, v] of Object.entries(p.agents)) {
        if (!k || !isPlainObj(v)) continue;
        const role = v.role === "lead" || v.role === "worker" ? v.role : "off";
        out[k] = {
          name: typeof v.name === "string" ? v.name.slice(0, 40) : "",
          role,
          pairKey: typeof v.pairKey === "string" ? v.pairKey.slice(0, 80) : "",
          pairName: typeof v.pairName === "string" ? v.pairName.slice(0, 40) : "",
        };
      }
    }
    ROLES_CFG = { version: 1, agents: out };
  } catch {
    ROLES_CFG = { version: 1, agents: {} };
  }
  notifyRoles();
}

function saveRoles(nextAgents) {
  ROLES_CFG = { version: 1, agents: isPlainObj(nextAgents) ? propClone(nextAgents) : {} };
  try { const area = storageArea(); if (area) area.setItem(ROLES_KEY, JSON.stringify(ROLES_CFG)); } catch {}
  notifyRoles();
}

function pickAutoEmoji(blocks) {
  const used = new Set(Object.keys(blocks || {}).map(norm));
  for (const sym of AUTO_EMOJI_POOL) if (!used.has(norm(sym))) return sym;
  return "";
}

/** Compiles AGENT_NS.raw into LIB.dicts.AGENT (origin: "agent") whenever it holds >= 1 valid block. */
function compileAgentDict(taken) {
  const raw = AGENT_NS && AGENT_NS.raw;
  if (!raw || !isPlainObj(raw.blocks) || !Object.keys(raw.blocks).length) return null;
  const d = checkStored(raw, taken);
  d.origin = "agent";
  d.meta = propClone(AGENT_NS.meta || {});
  return d;
}

function refreshAgentDict() {
  rebuildLibrary(STORED_RAW, LIB.storage, LIB.savedAt);
}

/** Mints or updates a live glyph in 📚AGENT. Enforces opt-in policy, schema/security checks, and append-only versions. */
function mintAgentGlyph({ who, args }) {
  if (!AGENT_NS.enabled) {
    throw new Error('live agent minting is turned off. Ask the owner to enable "Allow agents to mint live glyphs (📚AGENT)" on the Brain page, or use brain_propose to submit a draft for review');
  }
  const byKey = String((who && who.key) || "");
  const byName = String((who && who.name) || "an agent").slice(0, 40);
  if (AGENT_NS.allowed.length && !AGENT_NS.allowed.includes(byKey)) {
    throw new Error("this agent is not on the owner's 📚AGENT minting allowlist; use brain_propose instead");
  }
  if (!isPlainObj(args)) throw new Error("arguments must be a JSON object");

  const name = String(args.name || "").trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]{0,31}$/.test(name)) throw new Error('name must be a lowercase slug (letters, digits, _, e.g. "briefing" or "macro_note")');
  const summary = vLine(String(args.summary || ""), 120, "summary");
  const today = new Date().toISOString().slice(0, 10);

  const nextRaw = cleanDraftDict(AGENT_NS.raw);
  nextRaw.id = AGENT_NS_ID;
  nextRaw.title = "Agent-minted glyphs";
  if (!nextRaw.tz || !validZone(nextRaw.tz)) nextRaw.tz = "America/Los_Angeles";
  if (nextRaw.tz_label === undefined) nextRaw.tz_label = "PT";
  const nextMeta = propClone(AGENT_NS.meta || {});

  // Match an existing 📚AGENT block by slug or symbol so updates bump versions append-only instead of duplicating.
  const bySlugKey = Object.keys(nextRaw.blocks).find((k) => nextRaw.blocks[k] && nextRaw.blocks[k].name === name) || "";
  const reqSym = args.symbol ? String(args.symbol).normalize("NFC").trim() : "";
  const bySymKey = reqSym ? (Object.keys(nextRaw.blocks).find((k) => norm(k) === norm(reqSym)) || "") : "";
  if (bySlugKey && bySymKey && norm(bySlugKey) !== norm(bySymKey)) {
    throw new Error(`slug "${name}" already uses ${bySlugKey}, while ${reqSym} is used by "${nextRaw.blocks[bySymKey].name}"`);
  }
  const existingKey = bySlugKey || bySymKey;
  if (!existingKey && Object.keys(nextRaw.blocks).length >= AGENT_NS_MAX_BLOCKS) {
    throw new Error(`📚AGENT already holds ${AGENT_NS_MAX_BLOCKS} blocks; ask the owner to promote or clear old glyphs on the Brain editor page`);
  }
  const sym = existingKey || reqSym || pickAutoEmoji(nextRaw.blocks);
  if (!sym) throw new Error("no unused auto-emoji remains; pass an explicit unused emoji in symbol");

  const isLookup = args.kind === "lookup" || (!args.kind && (!!args.channel_id || isPlainObj(args.lookup)));
  const kind = isLookup ? "lookup" : "text";
  const old = existingKey ? nextRaw.blocks[existingKey] : null;
  const oldVers = old && Array.isArray(old.versions) ? old.versions : [];
  const oldLast = oldVers.length ? oldVers[oldVers.length - 1] : null;
  const sameKind = old ? (old.kind || "text") === kind : false;
  const nextV = oldLast ? (Number(oldLast.v) || 1) + 1 : 1;

  let reportSlug = "";
  let newVer;
  let argSpec;

  if (kind === "text") {
    const text = String(args.text ?? "").trim();
    if (!text) throw new Error('kind "text" requires non-empty text');
    if (text.length > AGENT_NS_MAX_TEXT) throw new Error(`agent-minted text blocks are limited to ${AGENT_NS_MAX_TEXT} characters`);
    newVer = { v: nextV, since: today, text };
  } else {
    const chId = String(args.channel_id || "").trim();
    if (!chId) throw new Error('kind "lookup" requires channel_id');
    reportSlug = String(args.report_slug || ("r_" + name)).trim().toLowerCase().slice(0, 32);
    if (!/^[a-z][a-z0-9_]{0,31}$/.test(reportSlug)) reportSlug = "r_" + name.slice(0, 30);
    let headerObj;
    if (typeof args.header === "string" && args.header.trim()) headerObj = { how: "starts", text: args.header.trim() };
    else if (isPlainObj(args.header) && args.header.text) headerObj = { how: args.header.how || "starts", text: String(args.header.text).trim() };
    const author = String(args.author || "").trim().toLowerCase();
    nextRaw.reports[reportSlug] = {
      name: String(args.report_name || summary).slice(0, 60),
      channel_id: chId,
      channel: "",
      author,
      author_name: "",
      ...(headerObj ? { header: headerObj } : {}),
    };

    const argType = args.arg_type ? String(args.arg_type).trim().toLowerCase() : "";
    if (argType) {
      if (!["date", "sym", "word"].includes(argType)) throw new Error('arg_type must be one of: "date", "sym", "word"');
      argSpec = { type: argType, required: !!args.arg_required };
    }

    let lookupObj;
    if (isPlainObj(args.lookup)) {
      lookupObj = propClone(args.lookup);
    } else {
      const days = Math.min(Math.max(Number(args.days) || 4, 1), CAPS.LOOKBACK_DAYS);
      const pick = ["last", "first", "all"].includes(args.pick) ? args.pick : "last";
      const only = ["all", "bullets", "rows", "plain"].includes(args.only) ? args.only : "all";
      const maxLines = Math.min(Math.max(Number(args.max_lines) || 35, 1), 100);
      const steps = [{ do: "find", from: reportSlug, when: argType === "date" ? { kind: "day" } : { kind: "latest", days }, pick }];
      if (typeof args.section_start === "string" && args.section_start.trim()) {
        steps.push({ do: "section", start: { how: "starts", text: args.section_start.trim() }, end: { kind: "heading" } });
      }
      const keepStep = { do: "keep", only, take: { from: "start", n: maxLines } };
      if (argType === "sym" || argType === "word") {
        keepStep.arg = "word";
        keepStep.arg_optional = !args.arg_required;
      }
      steps.push(keepStep);
      steps.push({ do: "show", title: "{head}" });
      lookupObj = { parts: [{ steps }] };
    }
    newVer = { v: nextV, since: today, lookup: lookupObj };
  }

  const blockObj = {
    name,
    summary,
    kind,
    ...(argSpec ? { arg: argSpec } : {}),
    versions: [...(sameKind ? propClone(oldVers) : []), newVer].slice(-LIMITS.VERSIONS),
  };
  nextRaw.blocks[sym] = blockObj;

  // Full Brain validation (schema, frame-imitation, invisible chars, wildcards, duplicate slugs/symbols).
  const taken = Object.create(null);
  for (const [k, d] of Object.entries(LIB.dicts)) if (k !== AGENT_NS_ID) taken[k] = d;
  checkStored(nextRaw, taken);

  const prevMeta = nextMeta[norm(sym)] || {};
  nextMeta[norm(sym)] = {
    symbol: sym,
    name,
    byKey,
    byName,
    createdAt: prevMeta.createdAt || Date.now(),
    updatedAt: Date.now(),
    reportSlug: reportSlug || prevMeta.reportSlug || "",
  };

  const err = saveAgentNs({ ...AGENT_NS, raw: nextRaw, meta: nextMeta });
  if (err) throw new Error(err);
  refreshAgentDict();

  const argHint = argSpec ? `:<${argSpec.type}>` : "";
  return {
    symbol: sym,
    name,
    version: nextV,
    kind,
    reportSlug,
    updated: !!existingKey,
    usage: `📚${AGENT_NS_ID} · ${sym}${argHint}  (or  📚${AGENT_NS_ID} · ${name}${argHint})`,
  };
}

function pruneUnusedAgentReports(raw) {
  const used = new Set();
  for (const b of Object.values(raw.blocks || {})) {
    for (const v of (b.versions || [])) {
      for (const p of ((v.lookup && v.lookup.parts) || [])) {
        for (const st of (p.steps || [])) {
          if (st && st.do === "find") {
            const fs = Array.isArray(st.from) ? st.from : [st.from];
            for (const f of fs) if (typeof f === "string") used.add(f);
          }
        }
      }
    }
  }
  for (const slug of Object.keys(raw.reports || {})) if (!used.has(slug)) delete raw.reports[slug];
}

function deleteAgentGlyph(symOrName) {
  const raw = cleanDraftDict(AGENT_NS.raw);
  const needle = String(symOrName || "").trim();
  const key = Object.keys(raw.blocks).find((k) => norm(k) === norm(needle) || (raw.blocks[k] && raw.blocks[k].name === needle.toLowerCase()));
  if (!key) return false;
  delete raw.blocks[key];
  const meta = propClone(AGENT_NS.meta || {});
  delete meta[norm(key)];
  pruneUnusedAgentReports(raw);
  const err = saveAgentNs({ ...AGENT_NS, raw, meta });
  if (err) return false;
  refreshAgentDict();
  return true;
}

function clearAgentGlyphs() {
  const err = saveAgentNs({ ...AGENT_NS, raw: emptyAgentRaw(), meta: {} });
  if (!err) refreshAgentDict();
  return !err;
}

/** Collects report slugs referenced by one block in AGENT_NS.raw. */
function agentBlockReports(raw, key) {
  const b = raw && raw.blocks && raw.blocks[key];
  if (!b) return [];
  const slugs = new Set();
  for (const v of (b.versions || [])) {
    for (const p of ((v.lookup && v.lookup.parts) || [])) {
      for (const st of (p.steps || [])) {
        if (st && st.do === "find") {
          for (const f of (Array.isArray(st.from) ? st.from : [st.from])) if (typeof f === "string" && raw.reports && raw.reports[f]) slugs.add(f);
        }
      }
    }
  }
  return [...slugs];
}

/** Builds a compact 1-line block index for saved + 📚AGENT dictionaries so leads with 1-line prompts never guess or punt to brain_index. */
function compactBlockMap(lib, maxBytes = 950) {
  const dicts = dictList(lib || LIB).filter((d) => d.origin === "stored" || d.origin === "agent");
  if (!dicts.length) return "";
  const chunks = [];
  for (const d of dicts) {
    const items = Object.entries(d.blocks || {}).map(([k, b]) => {
      const arg = Object.keys(b.args || {}).map((n) => `:<${n}>`).join("");
      return `${k}(${b.name})${arg}`;
    });
    if (items.length) chunks.push(`📚${d.id}: ${items.join(" ")}`);
  }
  if (!chunks.length) return "";
  let line = "Blocks (use emoji OR name): " + chunks.join(" · ");
  if (line.length > maxBytes) line = line.slice(0, maxBytes - 20).replace(/\s+\S*$/, "") + " … (brain_index)";
  return line;
}

/** Generates the compact standing Brain protocol injected via ctx.agents.addInstructions (kept <= 900 bytes with built-ins only). */
function buildInstructions() {
  const pairs = [];
  for (const a of Object.values((ROLES_CFG && ROLES_CFG.agents) || {})) {
    if (a && a.role === "lead" && a.name) {
      pairs.push(a.pairName ? `@${a.name}→@${a.pairName}` : `@${a.name}`);
    }
  }
  const blockMap = compactBlockMap(LIB);
  const ex = DATA.dictionaries && DATA.dictionaries.LTS ? "📚LTS · 🔎:IONQ ⛔ or 📚LTS · ticker:IONQ guardrails" : "📚OPS · 📋 ⛔ or 📚OPS · triage guardrails";
  const lines = [
    `BRAIN LIBRARY. Requests: 📚<ID> · <emoji or slug>[:arg] (e.g. ${ex}). Never guess blocks (use brain_index).`,
    ...(blockMap ? [blockMap] : []),
    ...(pairs.length ? [`Roles (Lead→Worker): ${pairs.join(", ")}.`] : []),
    "Lead: combine all needed blocks in ONE pure glyph line to your worker (no prose, no preamble), sent with final: true. On REPLY: use its facts (Do not call brain_expand on a reply), then deliver your answer with a send call (final: true) in plain words (channel + time; no 🧾).",
    "Worker: stay silent when a person addresses your lead. Any message containing 📚<ID> (even bare) IS a request: enable_tools + call buzz.brain_expand immediately, then send ONE reply (final: true): line 1 <request> → <status> 🧾<id>, then exact lines (all tags).",
    `Statuses: ${STATUS_LINE}. Read-only; never orders.` + (AGENT_NS && AGENT_NS.enabled ? " Use brain_mint for instant 📚AGENT glyphs." : ""),
  ];
  return lines.join("\n");
}

/** Generates a 1-line standing prompt for a Lead or Worker agent when Brain carries the comms protocol & legend. */
function oneLinePromptFor(role, name, pairName, defaultDictId, tzLabel) {
  const who = name || (role === "worker" ? "Worker" : "Lead");
  const dict = defaultDictId ? `📚${defaultDictId}` : "Brain";
  const tz = tzLabel ? ` (${tzLabel})` : "";
  if (role === "worker") {
    const lead = pairName ? `@${pairName}` : "your lead";
    return `You are ${who}, read-only research worker for ${lead}${tz}. Only answer Brain requests or direct @${who} questions; never run destructive actions or place orders.`;
  }
  const worker = pairName ? ` with @${pairName}` : "";
  return `You are ${who}, read-only research lead${tz}. Use Brain (${dict})${worker} for lookups and cross-agent comms; never run destructive actions or place orders.`;
}

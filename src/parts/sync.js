// ================================================================ PART: opt-in NIP-AR relay sync (kind 45010)
// Stores the approved Brain library as a single NIP-AR artifact (kind 45010) in an owner-selected channel so it survives
// webview resets and syncs across devices. Strictly opt-in: Brain publishes nothing until the owner picks a channel and enables
// sync. Only artifacts signed by the owner's own pubkey (session.viewer) are accepted. localStorage stays the fast local cache.
const SYNC_KEY = "lateralus.brain.sync.v1";
const SYNC_KIND = 45010;
// Deterministic UUIDv5(DNS, "lateralus.brain.library.v1") — Buzz NIP-AR requires `d` to be a canonical UUID.
const SYNC_ARTIFACT_D = "f89cf563-e43e-5353-8fcd-7af6ba5eb42f";
const SYNC_ARTIFACT_TYPE = "brain.library";
const SYNC_MAX_BYTES = 240000;

let SYNC_CFG = { enabled: false, channelId: "", channelName: "", lastHeadId: "", lastSyncedAt: "", lastLocalSavedAt: "" };
const SYNC_STATE = { busy: false, dirty: false, status: "Local only", lastError: "", conflict: null };
const syncListeners = new Set();
const notifySync = () => syncListeners.forEach((fn) => { try { fn(); } catch {} });

function syncTag(ev, name) {
  const t = (Array.isArray(ev && ev.tags) ? ev.tags : []).find((x) => Array.isArray(x) && x[0] === name);
  return t && typeof t[1] === "string" ? t[1] : "";
}

function loadSyncConfig() {
  try {
    const area = storageArea();
    const raw = area && area.getItem(SYNC_KEY);
    if (!raw) {
      SYNC_CFG = { enabled: false, channelId: "", channelName: "", lastHeadId: "", lastSyncedAt: "", lastLocalSavedAt: "" };
      SYNC_STATE.status = "Local only";
      return;
    }
    const p = JSON.parse(raw);
    const chId = typeof (p && p.channelId) === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,255}$/.test(p.channelId) ? p.channelId : "";
    SYNC_CFG = {
      enabled: !!(p && p.enabled && chId),
      channelId: chId,
      channelName: typeof (p && p.channelName) === "string" ? p.channelName.slice(0, 80) : "",
      lastHeadId: typeof (p && p.lastHeadId) === "string" ? p.lastHeadId.slice(0, 64) : "",
      lastSyncedAt: typeof (p && p.lastSyncedAt) === "string" ? p.lastSyncedAt.slice(0, 40) : "",
      lastLocalSavedAt: typeof (p && p.lastLocalSavedAt) === "string" ? p.lastLocalSavedAt.slice(0, 40) : "",
    };
    SYNC_STATE.status = SYNC_CFG.enabled ? `Synced to #${SYNC_CFG.channelName || SYNC_CFG.channelId.slice(0, 8)}` : "Local only";
  } catch {
    SYNC_CFG = { enabled: false, channelId: "", channelName: "", lastHeadId: "", lastSyncedAt: "", lastLocalSavedAt: "" };
    SYNC_STATE.status = "Local only";
  }
}

function saveSyncConfig(next) {
  SYNC_CFG = { ...SYNC_CFG, ...next };
  if (!SYNC_CFG.channelId) SYNC_CFG.enabled = false;
  try { const area = storageArea(); if (area) area.setItem(SYNC_KEY, JSON.stringify(SYNC_CFG)); } catch {}
  if (!SYNC_CFG.enabled) { SYNC_STATE.dirty = false; SYNC_STATE.conflict = null; SYNC_STATE.status = "Local only"; }
  notifySync();
}

/** Checks whether the connected Buzz session exposes the NIP-AR writer and read APIs and that the owner is in `channelId`. */
function syncCapability(snap, channelId) {
  if (!snap || snap.status !== "ready" || !snap.session) return { ok: false, why: `owner connection ${snap ? snap.status : "unavailable"}` };
  const session = snap.session;
  const viewer = String(snap.viewer || session.viewer || "");
  if (!/^[0-9a-f]{64}$/.test(viewer)) return { ok: false, why: "could not read your signing identity" };
  const hasRead = typeof session.snapshotRead === "function" || typeof session.read === "function";
  const writer = session.configArtifactWriter;
  const hasWrite = !!(writer && typeof writer.sign === "function" && typeof writer.publish === "function");
  let channel = null;
  if (channelId) {
    const list = session.channels && typeof session.channels.list === "function" ? session.channels.list() : null;
    if (!list) return { ok: false, why: "channel list unavailable" };
    if (list.status !== undefined && list.status !== "ready") return { ok: false, why: "your channel list is still loading" };
    channel = (list.channels || []).find((c) => c && c.id === channelId && !c.archived) || null;
    if (!channel) return { ok: false, why: "you are not a member of that sync channel" };
  }
  return { ok: true, session, viewer, hasRead, hasWrite, writer, channel };
}

/** Reads the latest owner-signed NIP-AR Brain library artifact from `channelId`. Resolves heads by `prev` chain. */
async function readRemoteLibrary(snap, channelId) {
  const cap = syncCapability(snap, channelId);
  if (!cap.ok) throw new Error(cap.why);
  if (!cap.hasRead) throw new Error("this Buzz build cannot read artifacts from the relay");
  const { session, viewer } = cap;
  let evs = null;
  let route = "read";
  if (typeof session.snapshotRead === "function") {
    try {
      const got = await session.snapshotRead([{ artifact: "current", kinds: [SYNC_KIND], "#h": [channelId], "#d": [SYNC_ARTIFACT_D] }]);
      if (Array.isArray(got)) { evs = got; route = "snapshotRead"; }
    } catch { evs = null; }
  }
  if (!evs && typeof session.read === "function") {
    const got = await session.read([{ kinds: [SYNC_KIND], "#h": [channelId], limit: 500 }]);
    evs = Array.isArray(got) ? got : [];
    route = "read";
  }
  const mine = (evs || []).filter((e) => e && e.kind === SYNC_KIND && e.pubkey === viewer
    && syncTag(e, "d") === SYNC_ARTIFACT_D && syncTag(e, "type") === SYNC_ARTIFACT_TYPE
    && syncTag(e, "h") === channelId && typeof e.content === "string" && e.delivery !== "failed");
  if (!mine.length) return null;
  const superseded = new Set(mine.map((e) => syncTag(e, "prev")).filter(Boolean));
  const heads = mine.filter((e) => !superseded.has(e.id)).sort((a, b) => (b.created_at - a.created_at) || (a.id < b.id ? 1 : -1));
  if (!heads.length) return null;
  const head = heads[0];
  if (syncTag(head, "op") === "delete") return null;
  if (head.content.length > SYNC_MAX_BYTES * 2) throw new Error("remote library artifact is too large");
  let doc;
  try { doc = JSON.parse(head.content); } catch { throw new Error("remote library artifact is not valid JSON"); }
  if (!doc || doc.version !== 1 || !doc.dictionaries || typeof doc.dictionaries !== "object" || Array.isArray(doc.dictionaries)) {
    throw new Error("remote artifact does not hold a Brain library");
  }
  return {
    headId: head.id,
    createdAt: head.created_at,
    savedAt: typeof doc.savedAt === "string" ? doc.savedAt : new Date(head.created_at * 1000).toISOString(),
    dictionaries: doc.dictionaries,
    forked: heads.length > 1,
    route,
  };
}

/** Publishes `rawById` as a NIP-AR kind-45010 artifact in `channelId`. Checks for remote divergence unless `force` is true. */
async function pushLibraryToRelay(snap, channelId, rawById, savedAt, { force = false } = {}) {
  const cap = syncCapability(snap, channelId);
  if (!cap.ok) throw new Error(cap.why);
  if (!cap.hasWrite) throw new Error("this Buzz build or relay does not expose configArtifactWriter (NIP-AR); library stays local only");
  const content = JSON.stringify({ version: 1, savedAt: savedAt || new Date().toISOString(), dictionaries: rawById || {} });
  if (content.length > SYNC_MAX_BYTES) throw new Error(`library is ${Math.round(content.length / 1024)} KB, over the ${Math.round(SYNC_MAX_BYTES / 1024)} KB relay sync limit`);

  const remote = await readRemoteLibrary(snap, channelId);
  if (remote && !force) {
    const diverged = (SYNC_CFG.lastHeadId && remote.headId !== SYNC_CFG.lastHeadId)
      || (!SYNC_CFG.lastHeadId && JSON.stringify(remote.dictionaries) !== JSON.stringify(rawById || {}));
    if (diverged) {
      SYNC_STATE.conflict = { remote, reason: "The relay holds a different library revision than this device last synced." };
      SYNC_STATE.dirty = true;
      SYNC_STATE.status = "Conflict — review on Sync tab";
      notifySync();
      return { conflict: true, remote };
    }
  }
  const prevId = remote ? remote.headId : "";
  const tags = [
    ["ar", "1"],
    ["d", SYNC_ARTIFACT_D],
    ["h", channelId],
    ["type", SYNC_ARTIFACT_TYPE],
    ["title", "Brain library"],
    ["op", prevId ? "update" : "create"],
    ...(prevId ? [["prev", prevId]] : []),
  ];
  const signed = await cap.writer.sign({ kind: SYNC_KIND, created_at: Math.floor(Date.now() / 1000), tags, content });
  try {
    await cap.writer.publish(signed);
  } catch (err) {
    // Ambiguous publish error: if isNotSent(err) is not true, check whether the signed head actually landed before reporting failure.
    const definitelyNotSent = typeof cap.writer.isNotSent === "function" && cap.writer.isNotSent(err) === true;
    if (!definitelyNotSent) {
      try {
        const verify = await readRemoteLibrary(snap, channelId);
        if (verify && verify.headId === signed.id) {
          saveSyncConfig({ enabled: true, channelId, channelName: cap.channel ? cap.channel.name : SYNC_CFG.channelName,
            lastHeadId: signed.id, lastSyncedAt: new Date().toISOString(), lastLocalSavedAt: savedAt || LIB.savedAt });
          SYNC_STATE.dirty = false; SYNC_STATE.conflict = null; SYNC_STATE.lastError = "";
          SYNC_STATE.status = `Synced to #${SYNC_CFG.channelName || channelId.slice(0, 8)}`;
          notifySync();
          return { conflict: false, headId: signed.id };
        }
      } catch {}
    }
    throw err;
  }
  saveSyncConfig({
    enabled: true,
    channelId,
    channelName: cap.channel ? cap.channel.name : SYNC_CFG.channelName,
    lastHeadId: signed.id,
    lastSyncedAt: new Date().toISOString(),
    lastLocalSavedAt: savedAt || LIB.savedAt,
  });
  SYNC_STATE.dirty = false;
  SYNC_STATE.conflict = null;
  SYNC_STATE.lastError = "";
  SYNC_STATE.status = `Synced to #${SYNC_CFG.channelName || channelId.slice(0, 8)}`;
  notifySync();
  return { conflict: false, headId: signed.id };
}

/** Pulls the owner-signed library from `channelId`. Never silently overwrites unsynced local edits unless `force` is true. */
async function pullLibraryFromRelay(snap, channelId, { force = false } = {}) {
  const cap = syncCapability(snap, channelId);
  if (!cap.ok) throw new Error(cap.why);
  const remote = await readRemoteLibrary(snap, channelId);
  if (!remote) {
    SYNC_STATE.lastError = "";
    SYNC_STATE.status = `No synced library in #${cap.channel ? cap.channel.name : channelId.slice(0, 8)} yet`;
    notifySync();
    return { status: "empty" };
  }
  if (!force && SYNC_CFG.lastHeadId && remote.headId === SYNC_CFG.lastHeadId) {
    SYNC_STATE.lastError = "";
    SYNC_STATE.status = `Synced to #${cap.channel ? cap.channel.name : channelId.slice(0, 8)}`;
    notifySync();
    return { status: "unchanged", remote };
  }
  const hasLocal = Object.keys(STORED_RAW).length > 0;
  const localChanged = hasLocal && (
    (SYNC_CFG.lastLocalSavedAt && LIB.savedAt && LIB.savedAt !== SYNC_CFG.lastLocalSavedAt)
    || (!SYNC_CFG.lastHeadId && JSON.stringify(STORED_RAW) !== JSON.stringify(remote.dictionaries))
  );
  if (!force && (localChanged || remote.forked)) {
    SYNC_STATE.conflict = {
      remote,
      reason: remote.forked
        ? "Two devices saved conflicting revisions to the relay. Choose whether to load the newest remote copy or overwrite it with this device."
        : "Both this device and the relay have different libraries since the last sync.",
    };
    SYNC_STATE.status = "Conflict — review on Sync tab";
    notifySync();
    return { status: "conflict", remote };
  }
  const why = saveLibrary(remote.dictionaries);
  if (why) throw new Error(`remote library failed validation: ${why}`);
  saveSyncConfig({
    enabled: true,
    channelId,
    channelName: cap.channel ? cap.channel.name : SYNC_CFG.channelName,
    lastHeadId: remote.headId,
    lastSyncedAt: new Date().toISOString(),
    lastLocalSavedAt: LIB.savedAt,
  });
  SYNC_STATE.dirty = false;
  SYNC_STATE.conflict = null;
  SYNC_STATE.lastError = "";
  SYNC_STATE.status = `Synced to #${SYNC_CFG.channelName || channelId.slice(0, 8)}`;
  notifySync();
  return { status: "pulled", remote };
}

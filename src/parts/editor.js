// ================================================================ PART: the editor page
// A second page where the owner builds dictionaries without code: blocks (fixed text or a lookup), reports, legend symbols,
// a raw-JSON view for import/export, and a test run with the owner's own access. Nothing here is reachable by agents: there is no
// tool that edits the library. A failure in this page cannot affect brain_expand or brain_index.

/** Host controls when the app offers them (Buzz 1.0.6 `ui`), plain elements styled with the app's tokens otherwise. */
function makeKit(ctx) {
  const React = ctx.react, h = React.createElement;
  let ui = null;
  try { ui = (ctx.reflect && typeof ctx.reflect.get === "function" && ctx.reflect.get("ui")) || null; } catch { ui = null; }
  const T = {
    text: "var(--text-standard)", subtle: "var(--text-subtle)", meta: "var(--text-metadata)", danger: "var(--text-danger)",
    border: "var(--border-standard)", borderDanger: "var(--border-danger)", focus: "var(--border-focus)",
    inset: "var(--surface-inset)", selected: "var(--affordance-selected)",
    prominent: "var(--affordance-prominent)", onProminent: "var(--text-inverse)", dangerFill: "var(--affordance-danger)", small: "var(--text-body-sm)",
  };
  const box = (invalid, focused, extra) => Object.assign({
    display: "block", width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "var(--size-control)",
    border: "1px solid " + (invalid ? T.borderDanger : focused ? T.focus : T.border),
    borderRadius: "var(--radius-control)", padding: "var(--space-2) var(--space-control-inset)",
    background: T.inset, color: T.text, font: "inherit", outline: "none",
  }, extra || {});
  const useFocus = () => { const [f, set] = React.useState(false); return [f, { onFocus: () => set(true), onBlur: () => set(false) }]; };

  function Button(p) {
    if (ui && ui.Button) return h(ui.Button, { variant: p.variant, size: p.size, disabled: p.disabled === true, type: p.type, title: p.title, onClick: p.onClick }, p.children);
    const v = p.variant || "subtle";
    const style = v === "prominent" ? { background: T.prominent, color: T.onProminent, borderColor: "transparent" }
      : v === "destructive" ? { background: T.dangerFill, color: T.danger, borderColor: "transparent" }
      : v === "ghost" ? { background: "transparent", borderColor: "transparent" } : undefined;
    return h("button", { type: p.type || "button", disabled: !!p.disabled, title: p.title, onClick: p.onClick ? () => p.onClick() : undefined, style }, p.children);
  }
  function Field(p) {
    return h("label", { style: { display: "grid", gap: "var(--space-2)", minWidth: 0 } },
      h("span", { style: { fontSize: T.small, color: T.text } }, p.label),
      p.children,
      p.error ? h("span", { role: "alert", style: { fontSize: T.small, color: T.danger } }, p.error)
        : p.description ? h("span", { style: { fontSize: T.small, color: T.subtle } }, p.description) : null);
  }
  /** Single-line text. onChange receives the string. */
  function TextInput(p) {
    const [focused, bind] = useFocus();
    const value = p.value === undefined || p.value === null ? "" : String(p.value);
    if (ui && ui.Input && ui.Field) return h(ui.Field, { label: p.label, description: p.description, error: p.error || undefined },
      h(ui.Input, { value, onValueChange: p.onChange, placeholder: p.placeholder, disabled: p.disabled === true, readOnly: p.readOnly === true }));
    return h(Field, p, h("input", Object.assign({ type: "text", value, placeholder: p.placeholder, disabled: p.disabled, readOnly: p.readOnly,
      onChange: (e) => p.onChange(e.target.value), style: box(!!p.error, focused) }, bind)));
  }
  function TextArea(p) {
    const [focused, bind] = useFocus();
    return h(Field, p, h("textarea", Object.assign({ value: p.value === undefined || p.value === null ? "" : String(p.value), rows: p.rows || 6, placeholder: p.placeholder, disabled: p.disabled, readOnly: p.readOnly,
      spellCheck: p.mono ? false : undefined, onChange: (e) => p.onChange(e.target.value),
      style: box(!!p.error, focused, { minHeight: "5rem", padding: "var(--space-control-inset)", resize: "vertical", fontFamily: p.mono ? "var(--buzz-mono-family, monospace)" : undefined, whiteSpace: p.mono ? "pre" : undefined }) }, bind)));
  }
  /** options: [{ value, label }] */
  function Select(p) {
    const [focused, bind] = useFocus();
    return h(Field, p, h("select", Object.assign({ value: p.value === undefined || p.value === null ? "" : String(p.value), disabled: p.disabled, onChange: (e) => p.onChange(e.target.value), style: box(!!p.error, focused) }, bind),
      ...p.options.map((o) => h("option", { key: String(o.value), value: String(o.value) }, o.label))));
  }
  function Checkbox(p) {
    return h("label", { style: { display: "flex", alignItems: "center", gap: "var(--space-2)", cursor: p.disabled ? "default" : "pointer" } },
      h("input", { type: "checkbox", checked: !!p.checked, disabled: p.disabled, onChange: (e) => p.onChange(!!e.target.checked), style: { width: "1rem", height: "1rem", flex: "none" } }),
      h("span", null, p.label));
  }
  /** rows: [{ id, label, hint? }] */
  function List(p) {
    return h("div", { role: "list", "aria-label": p.label, style: { display: "grid", gap: "var(--space-1)" } },
      ...p.rows.map((r) => { const on = r.id === p.selected; return h("div", { role: "listitem", key: r.id },
        h("button", { type: "button", "aria-current": on ? "true" : undefined, onClick: () => p.onSelect(r.id),
          style: { display: "flex", gap: "var(--space-2)", alignItems: "baseline", width: "100%", textAlign: "left", border: "1px solid transparent", borderRadius: "var(--radius-row)",
            padding: "var(--space-2) var(--space-3)", background: on ? T.selected : "transparent", color: T.text } },
          h("span", { style: { flex: "none" } }, r.label), r.hint ? h("span", { style: { color: T.subtle, fontSize: T.small, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, r.hint) : null)); }));
  }
  /** tabs: [{ id, label }] */
  function Tabs(p) {
    return h("div", { role: "tablist", "aria-label": p.label, style: { display: "flex", flexWrap: "wrap", gap: "var(--space-1)" } },
      ...p.tabs.map((t) => { const on = t.id === p.value; return h("button", { key: t.id, type: "button", role: "tab", "aria-selected": on, onClick: () => p.onChange(t.id),
        style: { border: "1px solid transparent", background: on ? T.selected : "transparent", color: on ? T.text : T.subtle } }, t.label); }));
  }
  /** A destructive action behind a second click. No overlay and no window.confirm, so it behaves the same on every host. */
  function ConfirmButton(p) {
    const [open, setOpen] = React.useState(false);
    if (!open) return h(Button, { variant: "destructive", disabled: p.disabled, onClick: () => setOpen(true) }, p.label);
    return h("span", { role: "group", style: { display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-2)" } },
      h("span", { role: "alert", style: { color: T.danger } }, p.title), h(Button, { onClick: () => setOpen(false) }, "Cancel"),
      h(Button, { variant: "destructive", onClick: () => { setOpen(false); p.onConfirm(); } }, p.confirmLabel || p.label));
  }
  /** Our own boundary, so one bad form shows a message instead of the app's whole-page failure notice. */
  class Boundary extends React.Component {
    constructor(props) { super(props); this.state = { error: null }; }
    static getDerivedStateFromError(error) { return { error: String(error && error.message || error) }; }
    componentDidUpdate(prev) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
    render() { return this.state.error ? h("div", { role: "alert" }, h("p", null, "This part of the editor failed: " + this.state.error), h("p", null, "The agents' tools are not affected. Switch tab or dictionary to continue.")) : this.props.children; }
  }
  function createStore(initial) {
    let state = initial; const subs = new Set();
    return { get: () => state, set(next) { state = typeof next === "function" ? next(state) : next; subs.forEach((f) => { try { f(); } catch {} }); }, subscribe(f) { subs.add(f); return () => { subs.delete(f); }; } };
  }
  function useStore(store) {
    if (typeof React.useSyncExternalStore === "function") return React.useSyncExternalStore(store.subscribe, store.get);
    const [, bump] = React.useState(0); React.useEffect(() => store.subscribe(() => bump((n) => n + 1)), []); return store.get();
  }
  return { h, ui, T, Button, Field, TextInput, TextArea, Select, Checkbox, List, Tabs, ConfirmButton, Boundary, createStore, useStore };
}

async function copyText(text) {
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch {}
  try { const t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy"); t.remove(); return !!ok; } catch { return false; }
}
const clone = (x) => JSON.parse(JSON.stringify(x));
const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } };
/** A short label for a zone ("PT", "ET"). Many zones only have a long name; then the label is left empty and the zone name is shown. */
const zoneLabel = (tz) => { try { const v = (new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortGeneric" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName") || {}).value || ""; return v.length <= 8 && !/\s/.test(v) ? v : ""; } catch { return ""; } };
const isObject = (x) => !!x && typeof x === "object" && !Array.isArray(x);
/** A dictionary from a file or pasted JSON, made safe to hold as a draft: the right shapes, and none of the file's own labels
 * for channels and authors (those are looked up from the app, never trusted from a file). */
function tidyImport(d) {
  const out = isObject(d) ? clone(d) : {};
  out.blocks = isObject(out.blocks) ? Object.fromEntries(Object.entries(out.blocks).filter(([, b]) => isObject(b))) : {};
  out.reports = isObject(out.reports) ? Object.fromEntries(Object.entries(out.reports).filter(([, r]) => isObject(r))) : {};
  out.terms = Array.isArray(out.terms) ? out.terms.filter(isObject) : [];
  for (const r of Object.values(out.reports)) { r.channel = ""; r.author_name = ""; }
  for (const b of Object.values(out.blocks)) if (!Array.isArray(b.versions)) b.versions = [];
  return out;
}
const SPARE_KEYS = ["📌", "📎", "🗂", "📁", "📄", "🔖", "🏷", "📍", "🧷", "🗒", "📇", "🗃"];
const ONBOARD_PROMPT = "Study our main channels with brain_study and use brain_propose (action: \"new_dict\") to draft our first Brain dictionary with reports, lookup blocks, and legend terms for recurring posts.";

// What each lookup step offers, as form fields: [path, type, label, hint]. Types: text, lines, int, bool, one:<a|b|c>, reports.
const STEP_FORM = {
  find: [
    ["from", "reports", "Report", "Which report to read. Several short names separated by commas read several channels."],
    ["when.kind", "one:day|latest|hours", "Which posts", "day = the block's date or today · latest = the newest within some days · hours = the last hours"],
    ["when.days", "int", "Days back (for latest)", "1 to 14, default 4"],
    ["when.n", "int", "Hours back (for hours)", "1 to 168, default 24"],
    ["pick", "one:last|first|all", "If several match", "last = the newest · first = the oldest · all = every one, newest first"],
    ["skip_heads", "lines", "Skip posts whose first line starts with", "One per line. Optional."],
  ],
  section: [
    ["start.text", "text", "Section starts at the line that", "Text of the line. <n> = digits, <word> = one word, <any> = anything."],
    ["start.how", "one:starts|contains|is", "…matches how", ""],
    ["end.kind", "one:heading|blank|marker|end", "Section ends at", "heading = the next plain line · blank = the next blank line · marker = a line you name · end = the end of the post"],
    ["end.text", "text", "End marker text (for marker)", ""],
    ["include_start", "bool", "Include the starting line", ""],
    ["every", "bool", "Collect every such section, not only the first", ""],
  ],
  keep: [
    ["only", "one:all|bullets|rows|plain", "Kind of line", "bullets = list lines · rows = table rows · plain = neither"],
    ["has", "lines", "Keep lines containing any of", "One per line. Optional."],
    ["has_not", "lines", "Drop lines containing any of", "One per line. Optional."],
    ["starts", "lines", "Keep lines starting with any of", "One per line. Optional."],
    ["words", "bool", "Match whole words only", ""],
    ["arg", "one:ignore|word|first|anywhere", "Use the block's argument", "word = lines naming it as a whole word · first = lines that begin with it · anywhere = lines containing it"],
    ["arg_optional", "bool", "Without an argument, keep all lines", ""],
    ["with_indented", "bool", "Also keep indented lines under a kept line", ""],
    ["take.n", "int", "Keep at most this many lines", "Optional."],
    ["take.from", "one:start|end", "…counted from", ""],
  ],
  show: [
    ["title", "area", "Title above the lines", "Optional. {head} = the post's first line, {time}, {count}, {matched}, {arg}, {day}."],
    ["line_prefix", "text", "Text before each line", "Optional."],
    ["none_found", "text", "Say this when no post is found", "Optional. Leave empty for the standard \"not found\" line."],
    ["none_found", "quiet", "…or say nothing at all when no post is found", ""],
    ["nothing_left", "text", "Say this when the post has no matching lines", "Optional. Leave empty for the standard line."],
    ["nothing_left", "quiet", "…or say nothing at all when no lines match", ""],
    ["layout", "one:|lines|posts", "Layout", "lines = the lines of one post · posts = one row per post"],
    ["max_posts", "int", "Posts shown (posts layout)", "1 to 30, default 8"],
    ["per_post", "int", "Lines per post (posts layout)", "0 to 20, default 3"],
    ["max_line", "int", "Cut lines longer than", "40 to 2000 characters, default 300"],
    ["strip_bullets", "bool", "Remove bullet marks", ""],
  ],
};
const STEP_TITLE = { find: "1 · Find the post", section: "2 · Narrow to a section", keep: "3 · Keep certain lines", show: "4 · Wording and limits" };
const getPath = (o, path) => path.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
function setPath(o, path, value) {
  const ks = path.split("."); let x = o;
  for (let i = 0; i < ks.length - 1; i++) { if (!x[ks[i]] || typeof x[ks[i]] !== "object") x[ks[i]] = {}; x = x[ks[i]]; }
  if (value === undefined) delete x[ks[ks.length - 1]]; else x[ks[ks.length - 1]] = value;
}

function registerEditor(ctx, env) {
  const React = ctx.react;
  const K = makeKit(ctx);
  const { h, T, Button, TextInput, TextArea, Select, Checkbox, List, Tabs, ConfirmButton, Boundary, createStore, useStore } = K;
  const row = (...kids) => h("div", { style: { display: "flex", flexWrap: "wrap", gap: "var(--space-2)", alignItems: "center" } }, ...kids);
  const stack = (...kids) => h("div", { style: { display: "grid", gap: "var(--space-3)" } }, ...kids);
  const note = (text, danger) => h("p", { style: { margin: 0, fontSize: T.small, color: danger ? T.danger : T.subtle } }, text);

  // sel: the selected dictionary handle ("b:<ID>" built in, "s:<ID>" saved, "n:<k>" new). drafts: handle -> raw dictionary being edited.
  const store = createStore({ sel: "", tab: "blocks", item: "", drafts: {}, msg: null, jsonText: null, rename: null, test: { key: "", arg: "", out: "", busy: false }, propPreview: { id: "", key: "", arg: "", out: "", busy: false }, agentPreview: { key: "", arg: "", out: "", busy: false }, promoteTarget: "", syncCh: "", channels: null, posters: Object.create(null), heads: Object.create(null), newSeq: 1 });
  const patch = (p) => store.set((s) => ({ ...s, ...(typeof p === "function" ? p(s) : p) }));
  const say = (text, bad) => patch({ msg: { text, bad: !!bad } });
  const savedOf = (sel) => (sel.startsWith("s:") ? STORED_RAW[sel.slice(2)] : null);
  const rawOf = (s, sel) => s.drafts[sel] || savedOf(sel) || null;
  /** Change the selected dictionary: copy it into the drafts on the first edit, then apply `fn(draft)`. */
  const edit = (fn) => store.set((s) => {
    const cur = rawOf(s, s.sel); if (!cur) return s;
    const d = clone(cur); fn(d);
    return { ...s, drafts: { ...s.drafts, [s.sel]: d }, msg: null, jsonText: null };
  });
  const select = (sel) => patch({ sel, item: "", msg: null, jsonText: null, rename: null, test: { key: "", arg: "", out: "", busy: false } });
  /** How an author is shown: the app's name for the key plus the start of the key, because names are not unique. */
  const who = (pk) => (pk ? `${env.nameOf(pk)} · ${String(pk).slice(0, 8)}` : "");

  function newDictionary(seed) {
    const s = store.get(), k = "n:" + s.newSeq, tz = deviceZone();
    const used = new Set([...Object.keys(LIB.dicts), ...Object.keys(STORED_RAW), ...Object.values(s.drafts).map((d) => String(d.id || "").toUpperCase())]);
    let id = String((seed && seed.id) || "MYLIB").toUpperCase(), n = 2;
    while (used.has(id)) id = String((seed && seed.id) || "MYLIB").toUpperCase().slice(0, 13) + n++;
    const d = Object.assign({ id, title: "My library", tz, tz_label: zoneLabel(tz), reports: {}, blocks: {}, terms: [] }, seed ? tidyImport(seed) : {}, { id });
    if (!Object.keys(d.blocks).length) d.blocks["📌"] = { name: "first_block", summary: "What this block gives an agent", kind: "text", versions: [{ v: 1, text: "Write the text an agent should receive when it asks for this block." }] };
    patch({ drafts: { ...s.drafts, [k]: d }, newSeq: s.newSeq + 1, sel: k, tab: seed ? "blocks" : "settings", item: "", msg: null, jsonText: null });
  }
  /** A built-in dictionary cannot be edited; its fixed text and legend can be copied into a new one. Its lookups are code. */
  function copyBuiltIn(id) {
    const b = LIB.dicts[id]; if (!b) return;
    const blocks = {}; let skipped = 0;
    for (const [k, blk] of Object.entries(b.blocks)) {
      if (blk.kind !== "text" && blk.kind !== "file") { skipped++; continue; }
      const out = { name: blk.name, summary: blk.summary, kind: "text", versions: [{ v: 1, text: blk.versions[blk.versions.length - 1].text }] };
      if (blk.terms) { out.terms = true; out.arg = { type: "term", required: false }; }
      blocks[k] = out;
    }
    newDictionary({ id: id + "2", title: b.title + " (copy)", tz: b.tz || "America/Los_Angeles", tz_label: b.tz_label || "PT", blocks,
      // a saved dictionary may only explain real symbols automatically; word-like tags stay available through the legend block
      terms: (b.terms || []).map((t) => ({ sym: t.sym, where: t.where, match: t.match, meaning: t.meaning, auto: !!t.auto && t.match.every((m) => [...norm(m)].some((c) => c.codePointAt(0) >= 0x2190)) })), terms_note: b.terms_note || "" });
    say(skipped ? `Copied the fixed text and the legend. ${skipped} live block${skipped === 1 ? " was" : "s were"} left out: built-in lookups are code. Rebuild them on the Blocks tab as lookups.` : "Copied.");
  }
  function importJson(text) {
    let doc; try { doc = JSON.parse(String(text).replace(/^\uFEFF/, "")); } catch (e) { return say("Not valid JSON: " + String(e && e.message || e).slice(0, 120), true); }
    const list = doc && doc.dictionaries && typeof doc.dictionaries === "object" ? Object.values(doc.dictionaries) : doc && doc.blocks ? [doc] : [];
    if (!list.length) return say("That JSON holds no dictionary (expected an object with id and blocks).", true);
    const good = list.filter(isObject).slice(0, LIMITS.DICTS);
    if (!good.length) return say("That JSON holds no dictionary (expected an object with id and blocks).", true);
    for (const d of good) newDictionary(d);
    say(`Imported ${good.length} ${good.length === 1 ? "dictionary" : "dictionaries"} as new, unsaved. Channel and author names from the file were dropped; they are filled in from your own channels when you Save. Check each one, then Save.`);
  }
  /** What will be written for one dictionary: a changed block gets a new version; unchanged blocks keep theirs. A block that
   * changed kind starts a new history (old versions of the other kind could not be served anyway). A dictionary that was never
   * saved here (new or imported) keeps the version numbers it came with. */
  function finalize(draft, saved) {
    const out = clone(draft), today = new Date().toISOString().slice(0, 10);
    out.blocks = isObject(out.blocks) ? out.blocks : {};
    for (const [k, b] of Object.entries(out.blocks)) {
      if (!isObject(b)) { delete out.blocks[k]; continue; }
      const mine = Array.isArray(b.versions) ? b.versions.filter(isObject) : [];
      const cur = mine[mine.length - 1] || {};
      const content = b.kind === "lookup" ? { lookup: cur.lookup || { parts: [] } } : { text: cur.text ?? "" };
      const old = saved && isObject(saved.blocks) && hasOwn(saved.blocks, k) && isObject(saved.blocks[k]) ? saved.blocks[k] : null;
      const oldLast = old && Array.isArray(old.versions) && old.versions.length ? old.versions[old.versions.length - 1] : null;
      if (!oldLast) {
        const ascending = mine.length && mine.every((v, i) => Number.isInteger(v.v) && v.v > 0 && (i === 0 || v.v > mine[i - 1].v));
        b.versions = ascending ? [...mine.slice(0, -1), { ...cur, ...content }].slice(-LIMITS.VERSIONS) : [{ v: 1, since: today, ...content }];
        continue;
      }
      const sameKind = (old.kind || "text") === (b.kind || "text");
      const same = sameKind && JSON.stringify(b.kind === "lookup" ? oldLast.lookup : oldLast.text) === JSON.stringify(b.kind === "lookup" ? content.lookup : content.text);
      b.versions = same ? clone(old.versions) : [...(sameKind ? clone(old.versions) : []), { v: oldLast.v + 1, since: today, ...content }].slice(-LIMITS.VERSIONS);
    }
    return out;
  }
  /** Fills in each report's channel name from the owner's own channel list and refuses a channel the owner is not in, so a
   * dictionary from a file cannot make agents read a channel under a friendlier name. Returns "" or the reason. */
  function checkChannels(d) {
    const reports = isObject(d.reports) ? Object.entries(d.reports) : [];
    if (!reports.length) return "";
    let list;
    try { list = env.channels(); } catch (e) { return `📚${d.id}: its reports read channels, and your channels cannot be checked right now (${String(e && e.message || e)}). Try again when the app is connected.`; }
    for (const [slug, r] of reports) {
      const c = list.find((x) => x.id === r.channel_id);
      if (!c) return `📚${d.id}: the report "${slug}" reads a channel you are not a member of (${String(r.channel_id || "none chosen").slice(0, 40)}). Choose one of your channels on the Reports tab.`;
      r.channel = c.name;
      r.author_name = r.author ? env.nameOf(r.author) : "";
      if (c.private) privateRead.add("#" + c.name);
    }
    return "";
  }
  const privateRead = new Set();
  function save() {
    const s = store.get(), all = {};
    privateRead.clear();
    if (s.jsonText !== null && s.tab !== "import") return say("The JSON tab has text that is not applied. Press \"Apply to the draft\" (or switch tab to drop it), then Save.", true);
    for (const [id, raw] of Object.entries(STORED_RAW)) if (!s.drafts["s:" + id]) all["s:" + id] = raw;
    const finals = {};
    try {
      for (const [handle, d] of Object.entries(s.drafts)) {
        const f = finalize(d, savedOf(handle)); f.id = String(f.id || "").toUpperCase();
        const why = checkChannels(f);
        if (why) return say("Not saved. " + why, true);
        finals[handle] = f; all[handle] = f;
      }
    } catch (e) { return say("Not saved. A draft is not a dictionary: " + String(e && e.message || e), true); }
    // every dictionary goes under its own handle: two with the same id are refused by the library, never merged
    const why = env.save(all);
    if (why) return say("Not saved. " + why, true);
    if (env.sync) env.sync.autoPush();
    const cur = finals[s.sel], n = Object.keys(finals).length;
    patch({ drafts: {}, sel: cur ? "s:" + cur.id : s.sel, jsonText: null, rename: null, msg: { text: `Saved${n > 1 ? ` ${n} dictionaries (${Object.values(finals).map((d) => "📚" + d.id).join(", ")})` : ""}. Agents get the new library on their next brain_expand call.` +
      (privateRead.size ? ` Note: it reads the private channel${privateRead.size > 1 ? "s" : ""} ${[...privateRead].join(", ")}; an agent that is a member there can quote those posts wherever the block is asked for.` : ""), bad: false } });
  }
  function discard() { store.set((s) => { const drafts = { ...s.drafts }; delete drafts[s.sel]; return { ...s, drafts, sel: s.sel.startsWith("n:") ? "" : s.sel, item: "", jsonText: null, msg: { text: "Changes discarded.", bad: false } }; }); }
  function removeDictionary() {
    const s = store.get(); if (!s.sel.startsWith("s:")) return discard();
    const all = {};
    for (const [id, raw] of Object.entries(STORED_RAW)) if (id !== s.sel.slice(2)) all["s:" + id] = raw;
    const why = env.save(all);
    if (why) return say("Not deleted. " + why, true);
    if (env.sync) env.sync.autoPush();
    store.set((x) => { const drafts = { ...x.drafts }; delete drafts[x.sel]; return { ...x, drafts, sel: "", item: "", msg: { text: "Dictionary deleted.", bad: false } }; });
  }
  /** Rename a key of an object without changing the order of its entries. */
  const renameKey = (obj, from, to) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k === from ? to : k, v]));

  // ---------------------------------------------------------------- lookups as a form
  function StepFields({ kind, step, onChange, reports }) {
    const set = (path, value) => { const next = clone(step); setPath(next, path, value); onChange(next); };
    return stack(...STEP_FORM[kind].map(([path, type, label, hint]) => {
      const v = getPath(step, path);
      if (type === "bool") return h(Checkbox, { key: path, label, checked: path === "include_start" || path === "strip_bullets" ? v !== false : v === true, onChange: (x) => set(path, x) });
      if (type.startsWith("one:")) return h(Select, { key: path, label, description: hint, value: v ?? "", onChange: (x) => set(path, x === "" ? undefined : x), options: type.slice(4).split("|").map((o) => ({ value: o, label: o || "(automatic)" })) });
      if (type === "int") return h(TextInput, { key: path, label, description: hint, value: v ?? "", onChange: (x) => set(path, x.trim() === "" ? undefined : /^\d+$/.test(x.trim()) ? Number(x.trim()) : x) });
      // kept exactly as typed (spaces and empty lines included) so typing works; empty entries are dropped when the dictionary is checked
      if (type === "lines") return h(TextArea, { key: path, label, description: hint, rows: 2, value: (Array.isArray(v) ? v : []).join("\n"), onChange: (x) => set(path, x === "" ? undefined : x.split("\n")) });
      if (type === "quiet") return h(Checkbox, { key: path + ":quiet", label, checked: v === "", onChange: (x) => set(path, x ? "" : undefined) });
      if (type === "area") return h(TextArea, { key: path, label, description: hint, rows: 2, value: v ?? "", onChange: (x) => set(path, x === "" ? undefined : x) });
      if (type === "reports") {
        const names = Object.keys(reports || {});
        const cur = Array.isArray(v) ? v.join(", ") : v ?? "";
        return h(TextInput, { key: path, label, description: (names.length ? `Your reports: ${names.join(", ")}. ` : "No reports yet: add one on the Reports tab first. ") + hint, value: cur,
          onChange: (x) => { const list = x.split(",").map((t) => t.trim()).filter(Boolean); set(path, list.length > 1 ? list : x.trim()); } });
      }
      return h(TextInput, { key: path, label, description: hint, value: v ?? "", onChange: (x) => set(path, x === "" ? undefined : x) });
    }));
  }
  function LookupForm({ lookup, onChange, reports }) {
    const parts = (lookup && Array.isArray(lookup.parts) ? lookup.parts : []);
    const setPart = (i, fn) => { const next = clone({ parts }); fn(next.parts[i], next.parts); onChange(next); };
    return stack(
      note("A lookup reads posts when an agent asks. Each part finds a post, can narrow it to a section, keep some lines, and word the result. Parts are joined top to bottom."),
      ...parts.map((part, i) => {
        const steps = Array.isArray(part.steps) ? part.steps : [];
        const stepOf = (kind) => steps.find((x) => x && x.do === kind);
        const putStep = (kind, value) => setPart(i, (p) => {
          const rest = (p.steps || []).filter((x) => x && x.do !== kind);
          if (value) rest.push({ ...value, do: kind });
          p.steps = ["find", "section", "keep", "show"].map((k) => rest.find((x) => x.do === k)).filter(Boolean);
        });
        return h("fieldset", { key: i, style: { border: "1px solid " + T.border, borderRadius: "var(--radius-control)", padding: "var(--space-3)", display: "grid", gap: "var(--space-3)", minWidth: 0 } },
          h("legend", null, `Part ${i + 1}`),
          row(i > 0 ? h(Checkbox, { label: "Only if the part above found nothing", checked: part.when === "else", onChange: (x) => setPart(i, (p) => { if (x) p.when = "else"; else delete p.when; }) }) : null,
            h(Checkbox, { label: "Stop here if this part's post is missing", checked: part.need_post === true, onChange: (x) => setPart(i, (p) => { if (x) p.need_post = true; else delete p.need_post; }) }),
            parts.length > 1 ? h(Button, { variant: "ghost", onClick: () => { const next = clone({ parts }); next.parts.splice(i, 1); if (next.parts[0]) delete next.parts[0].when; onChange(next); } }, "Remove part") : null),
          ...["find", "section", "keep", "show"].map((kind) => {
            const st = stepOf(kind);
            return h("div", { key: kind, style: { display: "grid", gap: "var(--space-2)" } },
              kind === "find" ? h("strong", null, STEP_TITLE[kind])
                : h(Checkbox, { label: STEP_TITLE[kind], checked: !!st, onChange: (x) => putStep(kind, x ? (kind === "section" ? { start: { how: "starts", text: "" }, end: { kind: "heading" } } : {}) : null) }),
              st ? h(StepFields, { kind, step: st, reports, onChange: (next) => putStep(kind, next) }) : null);
          }));
      }),
      row(h(Button, { disabled: parts.length >= CAPS.PARTS, onClick: () => onChange({ parts: [...clone(parts), { steps: [{ do: "find", from: Object.keys(reports || {})[0] || "", when: { kind: "day" }, pick: "last" }] }] }) }, "Add a part")));
  }

  /** A name that other things refer to (a block's symbol, a report's short name). It is typed freely and applied with a button,
   * so the field can be emptied and retyped; the text being typed lives in the store. */
  function RenameField({ s, id, label, description, apply }) {
    const typing = s.rename && s.rename.id === id ? s.rename.text : id;
    return row(h("div", { style: { flex: "1 1 8rem", minWidth: 0 } }, h(TextInput, { label, description, value: typing, onChange: (x) => patch({ rename: { id, text: x } }) })),
      typing.trim() && typing.trim() !== id ? h(Button, { onClick: () => { const to = typing.trim(); if (apply(to) !== false) patch({ rename: null }); } }, "Rename") : null);
  }

  // ---------------------------------------------------------------- panes
  function BlocksPane({ s, raw, readOnly }) {
    // a draft from pasted JSON may hold anything: only entries that are objects are shown (the rest is reported as a problem above)
    const blocks = isObject(raw.blocks) ? raw.blocks : {}, keys = Object.keys(blocks).filter((k) => isObject(blocks[k])), key = keys.includes(s.item) ? s.item : keys[0] || "";
    const b = key ? blocks[key] : null;
    const last = b && Array.isArray(b.versions) && b.versions.length ? b.versions[b.versions.length - 1] : {};
    const setB = (fn) => edit((d) => { fn(d.blocks[key], d); });
    const setLast = (fn) => setB((blk) => { if (!Array.isArray(blk.versions) || !blk.versions.length) blk.versions = [{ v: 1 }]; fn(blk.versions[blk.versions.length - 1]); });
    const add = () => { const free = SPARE_KEYS.find((k) => !hasOwn(blocks, k)) || "🆕" + keys.length; const used = new Set(Object.values(blocks).map((x) => isObject(x) && x.name).filter(Boolean)); let nm = "new_block", i = 2; while (used.has(nm)) nm = "new_block_" + i++; edit((d) => { d.blocks = d.blocks || {}; d.blocks[free] = { name: nm, summary: "What this block gives an agent", kind: "text", versions: [{ v: 1, text: "" }] }; }); patch({ item: free }); };
    const argType = b && b.arg && b.arg.type ? b.arg.type : "";
    return h("div", { style: { display: "flex", gap: "var(--space-4)", minHeight: 0, flex: 1 } },
      h("div", { style: { flex: "0 0 clamp(180px, 28%, 280px)", overflowY: "auto", display: "grid", gap: "var(--space-2)", alignContent: "start" } },
        h(List, { label: "Blocks", rows: keys.map((k) => ({ id: k, label: k, hint: String(blocks[k].name || "") })), selected: key, onSelect: (id) => patch({ item: id }) }),
        readOnly ? null : h(Button, { onClick: add, disabled: keys.length >= LIMITS.BLOCKS }, "Add a block")),
      h("div", { style: { flex: 1, minWidth: 0, overflowY: "auto" } }, !b ? note("No blocks yet.") : h(Boundary, { resetKey: s.sel + key }, stack(
        row(h("div", { style: { flex: "0 0 14rem" } }, readOnly ? h(TextInput, { label: "Symbol", value: key, disabled: true, onChange: () => {} })
            : h(RenameField, { s, id: key, label: "Symbol", description: "One emoji. Windows: Win + .",
              apply: (to) => { if (hasOwn(blocks, to)) { say(`${to} is already a block in this dictionary.`, true); return false; } edit((d) => { d.blocks = renameKey(d.blocks, key, to); }); patch({ item: to }); } })),
          h("div", { style: { flex: 1, minWidth: "10rem" } }, h(TextInput, { label: "Name", description: "Lower-case, no spaces, for example refund_policy", value: b.name, disabled: readOnly, onChange: (x) => setB((blk) => { blk.name = x; }) }))),
        h(TextInput, { label: "What it gives an agent", description: "One line. Agents see this when they list the library.", value: b.summary, disabled: readOnly, onChange: (x) => setB((blk) => { blk.summary = x; }) }),
        row(h("div", { style: { flex: "1 1 12rem" } }, h(Select, { label: "Kind", value: b.kind || "text", disabled: readOnly, options: [{ value: "text", label: "Fixed text (an answer, a rule set, a format)" }, { value: "lookup", label: "Lookup (reads posts when asked)" }],
            onChange: (x) => setB((blk) => { blk.kind = x; if (!Array.isArray(blk.versions) || !blk.versions.length) blk.versions = [{ v: 1 }]; const v = blk.versions[blk.versions.length - 1]; if (x === "lookup") { delete blk.terms; if (blk.arg && blk.arg.type === "term") delete blk.arg; if (!v.lookup) v.lookup = { parts: [{ steps: [{ do: "find", from: Object.keys(raw.reports || {})[0] || "", when: { kind: "day" }, pick: "last" }] }] }; } else { delete blk.arg; if (typeof v.text !== "string") v.text = ""; } }) })),
          b.kind === "lookup" ? h("div", { style: { flex: "1 1 12rem" } }, h(Select, { label: "Argument after the colon", value: argType, disabled: readOnly,
            options: [{ value: "", label: "None" }, { value: "date", label: "A date (2026-11-21)" }, { value: "sym", label: "A ticker (IONQ)" }, { value: "word", label: "One word" }],
            onChange: (x) => setB((blk) => { if (x) blk.arg = { type: x, required: !!(blk.arg && blk.arg.required) }; else delete blk.arg; }) })) : null),
        b.kind === "lookup" && argType ? h(Checkbox, { label: "The argument is required", checked: !!(b.arg && b.arg.required), disabled: readOnly, onChange: (x) => setB((blk) => { blk.arg.required = x; }) }) : null,
        b.kind !== "lookup" ? h(Checkbox, { label: "This is the legend block (📖:<symbol> looks one symbol up on the Legend tab)", checked: b.terms === true, disabled: readOnly,
          onChange: (x) => setB((blk) => { if (x) { blk.terms = true; blk.arg = { type: "term", required: false }; } else { delete blk.terms; delete blk.arg; } }) }) : null,
        b.kind === "lookup"
          ? (readOnly ? note("Built-in lookup (code).") : h(LookupForm, { lookup: last.lookup, reports: raw.reports || {}, onChange: (next) => setLast((v) => { v.lookup = next; delete v.text; }) }))
          : h(TextArea, { label: "Text an agent receives", rows: 12, value: typeof last.text === "string" ? last.text : "", disabled: readOnly, readOnly, onChange: (x) => setLast((v) => { v.text = x; delete v.lookup; }) }),
        note(`Version ${last.v || 1}. Saving a changed block makes the next version; the last ${LIMITS.VERSIONS} are kept.`),
        readOnly ? null : row(h(ConfirmButton, { label: "Delete this block", title: `Delete ${key}?`, confirmLabel: "Delete", onConfirm: () => { edit((d) => { delete d.blocks[key]; }); patch({ item: "" }); } }))))));
  }

  function ReportsPane({ s, raw }) {
    const reports = isObject(raw.reports) ? raw.reports : {}, slugs = Object.keys(reports).filter((k) => isObject(reports[k])), slug = slugs.includes(s.item) ? s.item : slugs[0] || "";
    const r = slug ? reports[slug] : null;
    const setR = (fn) => edit((d) => { fn(d.reports[slug], d); });
    const add = () => { let n = slugs.length + 1, name = "report" + n; while (hasOwn(reports, name)) name = "report" + ++n; edit((d) => { d.reports = d.reports || {}; d.reports[name] = { name: "A report", channel_id: "", channel: "", author: "", header: { how: "starts", text: "" } }; }); patch({ item: name }); };
    const loadChannels = () => { try { patch({ channels: env.channels(), msg: null }); } catch (e) { say("Channels could not be listed: " + String(e && e.message || e), true); } };
    const study = async () => {
      if (!r || !r.channel_id) return say("Choose a channel first.", true);
      try { const ev = await env.readChannel(r.channel_id); const heads = suggestHeads(ev); const by = new Map(); for (const e of ev) by.set(e.pubkey, (by.get(e.pubkey) || 0) + 1);
        patch((x) => ({ heads: { ...x.heads, [r.channel_id]: heads }, posters: { ...x.posters, [r.channel_id]: [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([pk, n]) => ({ pk, n, name: env.nameOf(pk) })) }, msg: { text: `Read ${ev.length} recent posts.`, bad: false } }));
      } catch (e) { say("The channel could not be read: " + String(e && e.message || e), true); }
    };
    const chans = s.channels || [], posters = (r && hasOwn(s.posters, r.channel_id) && s.posters[r.channel_id]) || [], heads = (r && hasOwn(s.heads, r.channel_id) && s.heads[r.channel_id]) || [];
    const chanOptions = [{ value: "", label: chans.length ? "Choose a channel" : "(press Load my channels)" }, ...chans.map((c) => ({ value: c.id, label: "#" + c.name + (c.private ? " (private)" : "") }))];
    // a channel that is not in the owner's loaded list is shown by its id, never by a name that came with the dictionary
    if (r && r.channel_id && !chans.some((c) => c.id === r.channel_id)) chanOptions.push({ value: r.channel_id, label: `channel id ${r.channel_id} (press Load my channels to check it)` });
    const authorOptions = [{ value: "", label: "Anyone who posts there" }, ...posters.map((p) => ({ value: p.pk, label: `${who(p.pk)} (${p.n} recent posts)` }))];
    if (r && r.author && !posters.some((p) => p.pk === r.author)) authorOptions.push({ value: r.author, label: who(r.author) });
    return h("div", { style: { display: "flex", gap: "var(--space-4)", minHeight: 0, flex: 1 } },
      h("div", { style: { flex: "0 0 clamp(180px, 28%, 280px)", overflowY: "auto", display: "grid", gap: "var(--space-2)", alignContent: "start" } },
        h(List, { label: "Reports", rows: slugs.map((k) => ({ id: k, label: k, hint: String(reports[k].name || "") })), selected: slug, onSelect: (id) => patch({ item: id }) }),
        h(Button, { onClick: add, disabled: slugs.length >= LIMITS.REPORTS }, "Add a report")),
      h("div", { style: { flex: 1, minWidth: 0, overflowY: "auto" } }, !r ? stack(note("A report is a kind of post you want lookups to read: which channel, how its first line starts, and who posts it. Describe it once and use it in any block.")) : h(Boundary, { resetKey: s.sel + slug }, stack(
        row(h("div", { style: { flex: "0 0 16rem" } }, h(RenameField, { s, id: slug, label: "Short name", description: "Used inside lookups. Lower-case, no spaces.",
            apply: (to) => { if (hasOwn(reports, to)) { say(`${to} is already a report.`, true); return false; }
              edit((d) => { d.reports = renameKey(d.reports, slug, to);
                for (const blk of Object.values(d.blocks || {})) for (const v of (isObject(blk) && blk.versions) || []) for (const p of (v && v.lookup && v.lookup.parts) || []) for (const st of p.steps || []) if (st.do === "find") st.from = Array.isArray(st.from) ? st.from.map((f) => (f === slug ? to : f)) : st.from === slug ? to : st.from; });
              patch({ item: to }); } })),
          h("div", { style: { flex: 1, minWidth: "10rem" } }, h(TextInput, { label: "Name", description: "Shown in \"not found\" messages, for example Daily sales report", value: r.name, onChange: (x) => setR((rep) => { rep.name = x; }) }))),
        row(h("div", { style: { flex: "1 1 14rem" } }, h(Select, { label: "Channel", value: r.channel_id || "", options: chanOptions, onChange: (x) => setR((rep) => { rep.channel_id = x; rep.channel = (chans.find((c) => c.id === x) || {}).name || rep.channel || ""; }) })),
          h(Button, { onClick: loadChannels }, "Load my channels"), h(Button, { onClick: study, disabled: !r.channel_id }, "Study recent posts")),
        note("Agents can only read channels they are members of. A lookup on a channel an agent is not in returns \"not found\"."),
        h(Select, { label: "Posted by", description: r.author ? "" : "With \"anyone\", whatever anybody posts in that channel can be quoted to agents. Prefer one author for reports.", value: r.author || "", options: authorOptions,
          onChange: (x) => setR((rep) => { rep.author = x; rep.author_name = x ? (posters.find((p) => p.pk === x) || {}).name || rep.author_name || "" : ""; }) }),
        row(h("div", { style: { flex: "0 0 10rem" } }, h(Select, { label: "First line", value: (r.header && r.header.how) || "starts", options: [{ value: "starts", label: "starts with" }, { value: "contains", label: "contains" }, { value: "is", label: "is exactly" }], onChange: (x) => setR((rep) => { rep.header = { how: x, text: (rep.header && rep.header.text) || "" }; }) })),
          h("div", { style: { flex: 1, minWidth: "12rem" } }, h(TextInput, { label: "…this text", description: "Leave empty for every post in the channel. <n> = digits, <word> = one word, <any> = anything.", value: (r.header && r.header.text) || "", onChange: (x) => setR((rep) => { rep.header = { how: (rep.header && rep.header.how) || "starts", text: x }; }) }))),
        heads.length ? stack(h("strong", null, "First lines seen in this channel (click one to use it)"),
          ...heads.map((g) => h("div", { key: g.text }, h(Button, { variant: "ghost", onClick: () => setR((rep) => { rep.header = { how: "starts", text: g.text }; if (g.authors === 1) { rep.author = g.author; rep.author_name = env.nameOf(g.author); } }) },
            `${g.text}   ·   ${g.count} post${g.count === 1 ? "" : "s"} by ${g.authors === 1 ? who(g.author) : g.authors + " different authors (choose one under Posted by)"}`)))) : null,
        row(h(ConfirmButton, { label: "Delete this report", title: `Delete ${slug}?`, confirmLabel: "Delete", onConfirm: () => { edit((d) => { delete d.reports[slug]; }); patch({ item: "" }); } }))))));
  }

  function copyLegendFromBuiltIn(builtInId) {
    const src = LIB.dicts[builtInId];
    if (!src || !Array.isArray(src.terms) || !src.terms.length) return say(`📚${builtInId} has no legend symbols to copy.`, true);
    const s = store.get();
    const cur = rawOf(s, s.sel);
    if (!cur || s.sel.startsWith("b:")) return say("Select a saved or new dictionary first.", true);
    const d = clone(cur);
    d.terms = Array.isArray(d.terms) ? d.terms : [];
    const seen = new Set(d.terms.map((x) => `${norm(String((x && x.sym) || ""))}:${String((x && x.where) || "tag")}`));
    let added = 0;
    for (const t of src.terms) {
      if (d.terms.length >= LIMITS.TERMS) break;
      const sig = `${norm(String(t.sym || ""))}:${String(t.where || "tag")}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      const mlist = [...(t.match || [t.sym])];
      d.terms.push({ sym: t.sym, where: t.where, match: mlist, meaning: t.meaning, auto: !!t.auto && mlist.every(isSymbol) });
      added++;
    }
    if (!d.terms_note && src.terms_note) d.terms_note = src.terms_note;
    store.set((x) => ({ ...x, drafts: { ...x.drafts, [x.sel]: d }, jsonText: null,
      msg: { text: added ? `Copied ${added} legend symbol${added === 1 ? "" : "s"} from 📚${builtInId} into the draft. Press Save to make them live.` : `All legend symbols from 📚${builtInId} are already in this dictionary.`, bad: false } }));
  }

  function LegendPane({ s, raw, readOnly }) {
    const terms = Array.isArray(raw.terms) ? raw.terms : [], idx = /^\d+$/.test(s.item) && Number(s.item) < terms.length ? Number(s.item) : 0;
    const t = isObject(terms[idx]) ? terms[idx] : null;
    const setT = (fn) => edit((d) => { fn(d.terms[idx]); });
    const builtInsWithTerms = dictList(LIB).filter((d) => d.origin === "bundled" && Array.isArray(d.terms) && d.terms.length);
    return h("div", { style: { display: "flex", gap: "var(--space-4)", minHeight: 0, flex: 1 } },
      h("div", { style: { flex: "0 0 clamp(180px, 28%, 280px)", overflowY: "auto", display: "grid", gap: "var(--space-2)", alignContent: "start" } },
        readOnly ? null : h(Button, { disabled: terms.length >= LIMITS.TERMS, onClick: () => { edit((d) => { d.terms = Array.isArray(d.terms) ? d.terms : []; d.terms.push({ sym: "", where: "tag", match: [], meaning: "", auto: true }); }); patch({ item: String(terms.length) }); } }, "Add a symbol"),
        ...(readOnly ? [] : builtInsWithTerms.map((bd) => h(Button, { key: "copy-leg-" + bd.id, onClick: () => copyLegendFromBuiltIn(bd.id) }, `Copy legend from 📚${bd.id} (${bd.terms.length})`))),
        h(List, { label: "Legend", rows: terms.map((x, i) => ({ id: String(i), label: String((isObject(x) && x.sym) || "?"), hint: String((isObject(x) && x.meaning) || "") })), selected: String(idx), onSelect: (id) => patch({ item: id }) })),
      h("div", { style: { flex: 1, minWidth: 0, overflowY: "auto" } }, !t ? stack(note("The legend says what the symbols in your posts mean. Agents get the meaning of the symbols that appear in the lines a lookup returns, and can ask for one symbol with the legend block.")) : h(Boundary, { resetKey: s.sel + idx }, stack(
        row(h("div", { style: { flex: "0 0 10rem" } }, h(TextInput, { label: "Symbol", value: t.sym, disabled: readOnly, onChange: (x) => setT((term) => { term.sym = x; term.match = [x, ...(Array.isArray(term.match) ? term.match.slice(1) : [])]; }) })),
          h("div", { style: { flex: "1 1 12rem" } }, h(Select, { label: "Where it appears", value: t.where || "tag", disabled: readOnly, options: [{ value: "tag", label: "A tag on a line" }, { value: "row", label: "On a row" }, { value: "mark", label: "A mark in a row" }, { value: "post", label: "The first symbol of a post" }], onChange: (x) => setT((term) => { term.where = x; }) }))),
        h(TextInput, { label: "Meaning", description: "One line.", value: t.meaning, disabled: readOnly, onChange: (x) => setT((term) => { term.meaning = x; }) }),
        h(TextInput, { label: "Also written as", description: "Other spellings of the same symbol, separated by spaces. Usually empty.", value: (t.match || []).slice(1).join(" "), disabled: readOnly,
          onChange: (x) => setT((term) => { term.match = [term.sym, ...x.split(" ")]; }) }),
        h(Checkbox, { label: "Explain it automatically when it appears in lookup lines", checked: t.auto === true, disabled: readOnly, onChange: (x) => setT((term) => { term.auto = x; }) }),
        readOnly ? null : row(h(ConfirmButton, { label: "Delete this symbol", title: `Delete ${t.sym || "this symbol"}?`, confirmLabel: "Delete", onConfirm: () => { edit((d) => { d.terms.splice(idx, 1); }); patch({ item: "" }); } }))))));
  }

  function SettingsPane({ s, raw }) {
    const isNew = s.sel.startsWith("n:");
    return stack(
      h(TextInput, { label: "Dictionary id", description: isNew ? "Agents write it after 📚. 2 to 16 capital letters or digits, for example SUPPORT. It cannot be changed after the first save." : "Fixed after the first save.", value: raw.id, disabled: !isNew, onChange: (x) => edit((d) => { d.id = x.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 16); }) }),
      h(TextInput, { label: "Title", value: raw.title, onChange: (x) => edit((d) => { d.title = x; }) }),
      row(h("div", { style: { flex: "1 1 14rem" } }, h(TextInput, { label: "Time zone", description: "Decides what \"today\" means for lookups, for example America/New_York", value: raw.tz, onChange: (x) => edit((d) => { d.tz = x.trim(); }) })),
        h("div", { style: { flex: "0 0 8rem" } }, h(TextInput, { label: "Short label", description: "Shown after times, for example ET", value: raw.tz_label, onChange: (x) => edit((d) => { d.tz_label = x; }) }))),
      row(h(ConfirmButton, { label: isNew ? "Discard this new dictionary" : "Delete this dictionary", title: `Delete 📚${raw.id}? Agents lose it at once.`, confirmLabel: "Delete", onConfirm: removeDictionary })));
  }

  function JsonPane({ s, raw }) {
    const text = s.jsonText !== null ? s.jsonText : JSON.stringify(raw, null, 2);
    return stack(
      note("The whole dictionary as JSON. Copy it to keep a backup or to give it to someone else; paste a changed version and press Apply."),
      h(TextArea, { label: "Dictionary JSON", mono: true, rows: 22, value: text, onChange: (x) => patch({ jsonText: x }) }),
      row(h(Button, { disabled: s.jsonText === null, onClick: () => { let d; try { d = JSON.parse(s.jsonText); } catch (e) { return say("Not valid JSON: " + String(e && e.message || e).slice(0, 120), true); }
          if (!isObject(d) || !isObject(d.blocks)) return say("That JSON is not a dictionary (it needs id and blocks).", true);
          const keepId = s.sel.startsWith("n:") ? String(d.id || raw.id) : raw.id;
          store.set((x) => ({ ...x, drafts: { ...x.drafts, [x.sel]: { ...tidyImport(d), id: keepId } }, jsonText: null, msg: { text: "Applied to the draft. Version numbers are set when you Save. Check it, then Save.", bad: false } })); } }, "Apply to the draft"),
        h(Button, { onClick: async () => { const ok = await copyText(text); say(ok ? "Copied." : "Copy failed: select the text and copy it by hand.", !ok); } }, "Copy")));
  }

  function TestPane({ s, raw }) {
    const tb = isObject(raw.blocks) ? raw.blocks : {};
    const keys = Object.keys(tb).filter((k) => isObject(tb[k])), key = keys.includes(s.test.key) ? s.test.key : keys[0] || "";
    const setTest = (p) => store.set((x) => ({ ...x, test: { ...x.test, ...p } }));
    const run = async () => {
      setTest({ busy: true, out: "" });
      try { setTest({ busy: false, out: await env.preview(finalize(raw, null), key, s.test.arg.trim()) }); }
      catch (e) { setTest({ busy: false, out: "Could not run: " + String(e && e.message || e) }); }
    };
    return stack(
      note("Runs one block of this draft with YOUR access to the channels, and shows what an agent would receive. Nothing is saved or posted. An agent sees less if it is not a member of a channel."),
      row(h("div", { style: { flex: "0 0 14rem" } }, h(Select, { label: "Block", value: key, options: keys.map((k) => ({ value: k, label: `${k} ${tb[k].name || ""}` })), onChange: (x) => setTest({ key: x }) })),
        h("div", { style: { flex: "0 0 14rem" } }, h(TextInput, { label: "Argument", description: "Only if the block takes one", value: s.test.arg, onChange: (x) => setTest({ arg: x }) })),
        h(Button, { variant: "prominent", disabled: !key || s.test.busy, onClick: run }, s.test.busy ? "Running…" : "Run")),
      s.test.out ? h("pre", { style: { whiteSpace: "pre-wrap", fontSize: "0.85em", margin: 0, padding: "var(--space-3)", background: T.inset, borderRadius: "var(--radius-control)", overflowX: "auto" } }, s.test.out) : null);
  }

  function BuiltInView({ s, id }) {
    const d = LIB.dicts[id];
    if (!d) return note("That dictionary is gone.");
    const raw = { id: d.id, title: d.title, blocks: Object.fromEntries(Object.entries(d.blocks).map(([k, b]) => [k, { name: b.name, summary: b.summary, kind: b.kind === "query" ? "lookup" : "text", terms: b.terms, versions: b.versions.map((v) => ({ v: v.v, text: v.text })) }])), terms: d.terms || [] };
    return h("div", { style: { display: "flex", flexDirection: "column", gap: "var(--space-3)", minHeight: 0, flex: 1 } },
      row(note("Built in with the plugin. It cannot be changed here."), h(Button, { onClick: () => copyBuiltIn(id) }, "Copy its text and legend into a new dictionary")),
      h(Tabs, { label: "Sections", value: s.tab === "legend" ? "legend" : "blocks", onChange: (t) => patch({ tab: t, item: "" }), tabs: [{ id: "blocks", label: "Blocks" }, { id: "legend", label: "Legend" }] }),
      s.tab === "legend" ? h(LegendPane, { s, raw, readOnly: true }) : h(BlocksPane, { s, raw, readOnly: true }));
  }

  function approveProposal(prop) {
    privateRead.clear();
    let sim;
    try { sim = simulateProposal(prop.action, prop.dictId, prop.payload, LIB, STORED_RAW); }
    catch (e) { return say("Cannot approve: " + String((e && e.message) || e), true); }
    const whyCh = checkChannels(sim.merged);
    if (whyCh) return say("Not approved. " + whyCh, true);
    const all = {};
    for (const [id, raw] of Object.entries(STORED_RAW)) all["s:" + id] = raw;
    all["s:" + sim.dictId] = sim.merged;
    const why = env.save(all);
    if (why) return say("Not approved. " + why, true);
    removeProposal(prop.id);
    if (env.sync) env.sync.autoPush();
    patch({ sel: "s:" + sim.dictId, tab: "blocks", item: "", propPreview: { id: "", key: "", arg: "", out: "", busy: false },
      msg: { text: `Approved and saved 📚${sim.dictId} (${prop.summary}). Agents get it on their next brain_expand call.` +
        (privateRead.size ? ` Note: it reads private channel${privateRead.size > 1 ? "s" : ""} ${[...privateRead].join(", ")}.` : ""), bad: false } });
  }
  function openProposalInEditor(prop) {
    let sim;
    try { sim = simulateProposal(prop.action, prop.dictId, prop.payload, LIB, STORED_RAW); }
    catch (e) { return say("Cannot open draft: " + String((e && e.message) || e), true); }
    const s = store.get();
    const handle = hasOwn(STORED_RAW, sim.dictId) ? "s:" + sim.dictId : "n:" + s.newSeq;
    patch({
      drafts: { ...s.drafts, [handle]: sim.merged },
      newSeq: handle.startsWith("n:") ? s.newSeq + 1 : s.newSeq,
      sel: handle,
      tab: "blocks",
      item: "",
      msg: { text: `Loaded proposal ${prop.id} into drafts as 📚${sim.dictId}. Review, test, then Save (or Reject it on the Proposals tab).`, bad: false },
    });
  }
  async function previewProposal(prop, blockKey, argText) {
    let sim;
    try { sim = simulateProposal(prop.action, prop.dictId, prop.payload, LIB, STORED_RAW); }
    catch (e) { patch({ propPreview: { id: prop.id, key: blockKey, arg: argText, out: "Cannot preview: " + String((e && e.message) || e), busy: false } }); return; }
    patch({ propPreview: { id: prop.id, key: blockKey, arg: argText, out: "", busy: true } });
    try {
      const out = await env.preview(sim.merged, blockKey, String(argText || "").trim());
      patch({ propPreview: { id: prop.id, key: blockKey, arg: argText, out, busy: false } });
    } catch (e) {
      patch({ propPreview: { id: prop.id, key: blockKey, arg: argText, out: "Could not run: " + String((e && e.message) || e), busy: false } });
    }
  }
  function ProposalsPane({ s }) {
    const items = PROPOSALS;
    if (!items.length) return stack(
      note("No pending proposals from agents right now."),
      note("To have your lead agent build or extend a dictionary, ask it to study a channel with brain_study and submit a draft with brain_propose. Everything arrives here for your approval first."));
    let chans = null;
    try { chans = env.channels(); } catch { chans = null; }
    return stack(
      note("Agents proposed these drafts. Nothing here is live until you approve and save it. Always test a lookup preview first."),
      ...items.map((prop) => {
        let sim = null, simErr = "";
        try { sim = simulateProposal(prop.action, prop.dictId, prop.payload, LIB, STORED_RAW); }
        catch (e) { simErr = String((e && e.message) || e); }
        const blockKeys = sim ? Object.keys(sim.merged.blocks || {}) : [];
        const defaultKey = prop.action === "upsert_block" && prop.payload && prop.payload.symbol && blockKeys.includes(prop.payload.symbol)
          ? prop.payload.symbol : (blockKeys.find((k) => sim.merged.blocks[k].kind === "lookup") || blockKeys[0] || "");
        const pv = s.propPreview.id === prop.id ? s.propPreview : { id: prop.id, key: defaultKey, arg: "", out: "", busy: false };
        const chosenKey = blockKeys.includes(pv.key) ? pv.key : defaultKey;
        const privWarnings = [];
        if (sim && chans) {
          for (const slug of (sim.touchedReports || [])) {
            const r = sim.merged.reports && sim.merged.reports[slug];
            if (!r) continue;
            const c = chans.find((x) => x.id === r.channel_id);
            if (!c) privWarnings.push(`Report "${slug}" targets a channel you are not a member of (${r.channel_id}).`);
            else if (c.private) privWarnings.push(`Report "${slug}" reads private channel #${c.name}.`);
          }
        }
        return h("fieldset", { key: prop.id, style: { border: "1px solid " + T.border, borderRadius: "var(--radius-control)", padding: "var(--space-3)", display: "grid", gap: "var(--space-2)", minWidth: 0 } },
          h("legend", null, `${prop.id} · 📚${prop.dictId} · ${prop.action} · by ${prop.byName}`),
          h("strong", null, prop.summary),
          prop.rationale ? note("Rationale: " + prop.rationale) : null,
          simErr ? note("Cannot be applied to the current library: " + simErr, true) : null,
          ...(prop.warnings || []).map((w, i) => note("Warning: " + w, true)),
          ...privWarnings.map((w, i) => note("Channel check: " + w, true)),
          sim && blockKeys.length ? row(
            h("div", { style: { flex: "0 0 13rem" } }, h(Select, { label: "Preview block", value: chosenKey, options: blockKeys.map((k) => ({ value: k, label: `${k} ${sim.merged.blocks[k].name || ""}` })),
              onChange: (x) => patch({ propPreview: { ...pv, id: prop.id, key: x } }) })),
            h("div", { style: { flex: "0 0 11rem" } }, h(TextInput, { label: "Argument", value: pv.arg, onChange: (x) => patch({ propPreview: { ...pv, id: prop.id, key: chosenKey, arg: x } }) })),
            h(Button, { disabled: !chosenKey || pv.busy, onClick: () => previewProposal(prop, chosenKey, pv.arg) }, pv.busy ? "Running…" : "Test preview")) : null,
          pv.out ? h("pre", { style: { whiteSpace: "pre-wrap", fontSize: "0.85em", margin: 0, padding: "var(--space-2)", background: T.inset, borderRadius: "var(--radius-control)", overflowX: "auto" } }, pv.out) : null,
          h("details", null,
            h("summary", { style: { cursor: "pointer", fontSize: T.small, color: T.subtle } }, "Inspect proposed JSON"),
            h("pre", { style: { whiteSpace: "pre-wrap", fontSize: "0.8em", margin: "6px 0 0", padding: "var(--space-2)", background: T.inset, borderRadius: "var(--radius-control)", overflowX: "auto" } }, JSON.stringify(prop.payload, null, 2))),
          row(
            h(Button, { variant: "prominent", disabled: !!simErr, onClick: () => approveProposal(prop) }, "Approve & Save"),
            h(Button, { disabled: !!simErr, onClick: () => openProposalInEditor(prop) }, "Open in Editor"),
            h(Button, { variant: "destructive", onClick: () => { removeProposal(prop.id); say(`Rejected proposal ${prop.id}.`); } }, "Reject")));
      }));
  }

  function SyncPane({ s }) {
    const sync = env.sync;
    const chosenCh = s.syncCh || SYNC_CFG.channelId || "";
    const chans = s.channels || [];
    const cap = sync ? sync.capability(chosenCh) : { ok: false, why: "sync unavailable" };
    const loadChans = () => { try { patch({ channels: env.channels(), msg: null }); } catch (e) { say("Channels could not be listed: " + String((e && e.message) || e), true); } };
    const chanOptions = [{ value: "", label: chans.length ? "Choose a private sync channel" : "(press Load my channels)" },
      ...chans.map((c) => ({ value: c.id, label: "#" + c.name + (c.private ? " (private)" : "") }))];
    if (chosenCh && !chans.some((c) => c.id === chosenCh)) chanOptions.push({ value: chosenCh, label: SYNC_CFG.channelName ? `#${SYNC_CFG.channelName} (${chosenCh.slice(0, 8)}…)` : `channel ${chosenCh.slice(0, 12)}…` });
    const doPush = async (force) => {
      try {
        const res = await sync.push(chosenCh, { force });
        if (res && res.conflict) say("Relay sync conflict detected — choose Load remote or Overwrite remote below.", true);
        else say(`Pushed library to relay (head ${String(res.headId || "").slice(0, 8)}).`);
      } catch (e) { say("Relay push failed: " + String((e && e.message) || e), true); }
    };
    const doPull = async (force) => {
      try {
        const res = await sync.pull(chosenCh, { force });
        if (res.status === "empty") say("No synced Brain library in that channel yet. Press Push local to relay to create it.");
        else if (res.status === "unchanged") say("Already up to date with the relay.");
        else if (res.status === "conflict") say("Relay sync conflict detected — choose Load remote or Overwrite remote below.", true);
        else say(`Pulled ${Object.keys(res.remote.dictionaries || {}).length} saved dictionaries from the relay.`);
      } catch (e) { say("Relay pull failed: " + String((e && e.message) || e), true); }
    };
    const conflict = SYNC_STATE.conflict;
    return stack(
      note("Opt-in relay sync stores your approved Brain library as an owner-signed NIP-AR artifact (kind 45010) in one channel you choose, so it survives webview resets and syncs across your devices. Only artifacts signed by your own key are trusted. Nothing is published until you press Push."),
      h("p", { style: { margin: 0, fontWeight: 600 } }, `Status: ${SYNC_STATE.status}${SYNC_STATE.dirty ? " · unsynced local changes" : ""}`),
      SYNC_CFG.lastSyncedAt ? note(`Last synced: ${SYNC_CFG.lastSyncedAt}${SYNC_CFG.lastHeadId ? ` · head ${SYNC_CFG.lastHeadId.slice(0, 8)}` : ""}`) : null,
      SYNC_STATE.lastError ? note(`Last sync error: ${SYNC_STATE.lastError}`, true) : null,
      cap.ok && !cap.hasWrite ? note("This Buzz build or relay does not expose configArtifactWriter (NIP-AR). Pull may work if supported; otherwise keep using JSON export/import.", true) : null,
      !cap.ok && chosenCh ? note(`Connection check: ${cap.why}`, true) : null,
      row(
        h("div", { style: { flex: "1 1 16rem", minWidth: 0 } }, h(Select, { label: "Sync channel (prefer a dedicated private channel)", value: chosenCh, options: chanOptions, onChange: (x) => patch({ syncCh: x }) })),
        h(Button, { onClick: loadChans }, "Load my channels")),
      row(
        h(Button, { variant: "prominent", disabled: !chosenCh || SYNC_STATE.busy, onClick: () => doPush(false) }, SYNC_CFG.enabled ? "Push local to relay" : "Enable & Push to relay"),
        h(Button, { disabled: !chosenCh || SYNC_STATE.busy, onClick: () => doPull(false) }, "Pull from relay"),
        SYNC_CFG.enabled ? h(Button, { variant: "destructive", disabled: SYNC_STATE.busy, onClick: () => { sync.disable(); say("Relay sync disabled. Your local library is kept on this device."); } }, "Disable sync") : null),
      conflict ? h("fieldset", { style: { border: "1px solid " + T.borderDanger, borderRadius: "var(--radius-control)", padding: "var(--space-3)", display: "grid", gap: "var(--space-2)" } },
        h("legend", { style: { color: T.danger } }, "Sync conflict — nothing was overwritten"),
        note(conflict.reason, true),
        note(`Local dictionaries: ${Object.keys(STORED_RAW).join(", ") || "(none)"} · saved ${LIB.savedAt || "never"}`),
        note(`Remote dictionaries: ${Object.keys((conflict.remote && conflict.remote.dictionaries) || {}).join(", ") || "(none)"} · saved ${(conflict.remote && conflict.remote.savedAt) || "?"} · head ${String((conflict.remote && conflict.remote.headId) || "").slice(0, 8)}`),
        row(
          h(Button, { variant: "prominent", disabled: SYNC_STATE.busy, onClick: () => doPull(true) }, "Load remote (replace local)"),
          h(Button, { variant: "destructive", disabled: SYNC_STATE.busy, onClick: () => doPush(true) }, "Push local (overwrite remote)"),
          h(Button, { disabled: SYNC_STATE.busy, onClick: () => { sync.clearConflict(); say("Conflict dismissed; local library kept."); } }, "Dismiss"))) : null);
  }

  async function previewAgentGlyph(key, arg) {
    patch({ agentPreview: { key, arg, out: "", busy: true } });
    try {
      const out = await env.preview(AGENT_NS.raw, key, (arg || "").trim());
      patch({ agentPreview: { key, arg, out, busy: false } });
    } catch (e) {
      patch({ agentPreview: { key, arg, out: "Could not preview: " + String((e && e.message) || e), busy: false } });
    }
  }

  function promoteAgentGlyph(key, targetIdRaw) {
    const raw = AGENT_NS && AGENT_NS.raw;
    const b = raw && raw.blocks && raw.blocks[key];
    if (!b) return say("That agent glyph is no longer present.", true);
    const targetId = String(targetIdRaw || "").trim().toUpperCase();
    if (!targetId || !STORED_RAW[targetId]) return say("Choose a saved dictionary (such as DESK or OPS) to promote into.", true);
    const repSlugs = agentBlockReports(raw, key);
    const bundledReports = {};
    for (const slug of repSlugs) {
      const r = raw.reports && raw.reports[slug];
      if (r) bundledReports[slug] = clone(r);
    }
    const payload = { symbol: key, block: clone(b), ...(Object.keys(bundledReports).length ? { reports: bundledReports } : {}) };
    privateRead.clear();
    let sim;
    try { sim = simulateProposal("upsert_block", targetId, payload, LIB, STORED_RAW); }
    catch (e) { return say("Cannot promote: " + String((e && e.message) || e), true); }
    const whyCh = checkChannels(sim.merged);
    if (whyCh) return say("Not promoted. " + whyCh, true);
    const all = {};
    for (const [id, r] of Object.entries(STORED_RAW)) all["s:" + id] = r;
    all["s:" + sim.dictId] = sim.merged;
    const why = env.save(all);
    if (why) return say("Not promoted. " + why, true);
    deleteAgentGlyph(key);
    if (env.sync) env.sync.autoPush();
    patch({ agentPreview: { key: "", arg: "", out: "", busy: false },
      msg: { text: `Promoted ${key} (${b.name}) from 📚${AGENT_NS_ID} into 📚${sim.dictId} and saved.` +
        (repSlugs.length ? ` Included report${repSlugs.length > 1 ? "s" : ""}: ${repSlugs.join(", ")}.` : ""), bad: false } });
  }

  function AgentGlyphsPane({ s }) {
    const raw = (AGENT_NS && AGENT_NS.raw) || emptyAgentRaw();
    const keys = Object.keys(raw.blocks || {});
    const savedIds = Object.keys(STORED_RAW);
    const targetId = savedIds.includes(s.promoteTarget) ? s.promoteTarget : (savedIds[0] || "");
    let chans = null;
    try { chans = env.channels(); } catch { chans = null; }
    return stack(
      note(`📚${AGENT_NS_ID} holds live glyphs minted by agents via brain_mint (${AGENT_NS.enabled ? "minting ON" : "minting OFF — toggle on the Brain page"}). Every 📚${AGENT_NS_ID} block is read-only and framed as data. Promote keepers into DESK/OPS or delete old ones here.`),
      savedIds.length && keys.length ? row(
        h("div", { style: { flex: "0 0 14rem" } }, h(Select, { label: "Promote target", value: targetId,
          options: savedIds.map((id) => ({ value: id, label: `📚${id}` })),
          onChange: (x) => patch({ promoteTarget: x }) })),
        h(ConfirmButton, { label: `Clear all 📚${AGENT_NS_ID}`, title: `Delete all ${keys.length} agent-minted glyphs?`, confirmLabel: "Clear all",
          onConfirm: () => { clearAgentGlyphs(); say(`Cleared all 📚${AGENT_NS_ID} glyphs.`); } })) : null,
      !keys.length ? note(`No agent-minted glyphs in 📚${AGENT_NS_ID} yet.`) : null,
      ...keys.map((key) => {
        const b = raw.blocks[key];
        const m = (AGENT_NS.meta && AGENT_NS.meta[norm(key)]) || {};
        const lastV = Array.isArray(b.versions) && b.versions.length ? b.versions[b.versions.length - 1] : null;
        const repSlugs = agentBlockReports(raw, key);
        const chWarns = [];
        if (chans) {
          for (const slug of repSlugs) {
            const r = raw.reports && raw.reports[slug];
            if (!r) continue;
            const c = chans.find((x) => x.id === r.channel_id);
            if (!c) chWarns.push(`Report "${slug}" targets a channel you are not in (${r.channel_id}).`);
            else if (c.private) chWarns.push(`Report "${slug}" reads private channel #${c.name}.`);
          }
        }
        const pv = s.agentPreview.key === key ? s.agentPreview : { key, arg: "", out: "", busy: false };
        return h("fieldset", { key: "ag-" + key, style: { border: "1px solid " + T.border, borderRadius: "var(--radius-control)", padding: "var(--space-3)", display: "grid", gap: "var(--space-2)", minWidth: 0 } },
          h("legend", null, `📚${AGENT_NS_ID} · ${key} (${b.name}) · ${b.kind} · @v${lastV ? lastV.v : 1} · by ${m.byName || "agent"}`),
          h("strong", null, b.summary || b.name),
          ...chWarns.map((w, i) => note("Channel check: " + w, true)),
          b.kind === "text" && lastV && lastV.text ? h("pre", { style: { whiteSpace: "pre-wrap", fontSize: "0.85em", margin: 0, padding: "var(--space-2)", background: T.inset, borderRadius: "var(--radius-control)", overflowX: "auto" } }, lastV.text) : null,
          b.kind === "lookup" ? row(
            h("div", { style: { flex: "0 0 11rem" } }, h(TextInput, { label: "Argument", value: pv.arg, onChange: (x) => patch({ agentPreview: { ...pv, key, arg: x } }) })),
            h(Button, { disabled: pv.busy, onClick: () => previewAgentGlyph(key, pv.arg) }, pv.busy ? "Running…" : "Test preview")) : null,
          pv.out ? h("pre", { style: { whiteSpace: "pre-wrap", fontSize: "0.85em", margin: 0, padding: "var(--space-2)", background: T.inset, borderRadius: "var(--radius-control)", overflowX: "auto" } }, pv.out) : null,
          row(
            savedIds.length ? h(Button, { variant: "prominent", onClick: () => promoteAgentGlyph(key, targetId) }, `Promote to 📚${targetId}`) : null,
            h(Button, { variant: "destructive", onClick: () => { deleteAgentGlyph(key); say(`Deleted ${key} (${b.name}) from 📚${AGENT_NS_ID}.`); } }, "Delete")));
      }));
  }

  function loadStarter(id) {
    const packs = (DATA && DATA.starters) || {};
    const pack = packs[String(id || "").toUpperCase()];
    if (!pack) return say(`Starter pack "${id}" is not bundled in this build.`, true);
    newDictionary(pack);
    say(`Loaded 📚${pack.id} starter pack as a new draft. Customize it or press Save to make it live.`);
  }

  function Editor() {
    const s = useStore(store);
    const [, bump] = React.useState(0);
    React.useEffect(() => { const fn = () => bump((n) => n + 1); libListeners.add(fn); propListeners.add(fn); syncListeners.add(fn); agentNsListeners.add(fn); return () => { libListeners.delete(fn); propListeners.delete(fn); syncListeners.delete(fn); agentNsListeners.delete(fn); }; }, []);
    const lib = LIB;
    const options = [{ value: "", label: "Choose a dictionary" },
      ...dictList(lib).filter((d) => d.origin === "bundled").map((d) => ({ value: "b:" + d.id, label: `📚${d.id} — ${d.title} (built in)` })),
      ...Object.keys(STORED_RAW).map((id) => ({ value: "s:" + id, label: `📚${id} — ${(STORED_RAW[id] && STORED_RAW[id].title) || ""}${lib.errors[id] ? " (NOT LOADED)" : ""}${s.drafts["s:" + id] ? " · unsaved changes" : ""}` })),
      ...Object.keys(s.drafts).filter((k) => k.startsWith("n:")).map((k) => ({ value: k, label: `📚${s.drafts[k].id} — new, not saved` }))];
    const raw = rawOf(s, s.sel);
    const dirty = Object.keys(s.drafts).length > 0;
    let problem = "";
    try { problem = raw && !s.sel.startsWith("b:") ? env.check(finalize(raw, savedOf(s.sel)), s.sel.startsWith("s:") ? s.sel.slice(2) : "") : ""; }
    catch (e) { problem = "this draft is not a dictionary (" + String(e && e.message || e).slice(0, 120) + "). Fix it on the JSON tab or discard it."; }
    const drafts = Object.keys(s.drafts).length;
    const loadError = s.sel.startsWith("s:") && !s.drafts[s.sel] ? lib.errors[s.sel.slice(2)] : "";
    const tabs = [{ id: "blocks", label: "Blocks" }, { id: "reports", label: "Reports" }, { id: "legend", label: "Legend" }, { id: "settings", label: "Settings" }, { id: "json", label: "JSON" }, { id: "test", label: "Test" }];
    const pendingCount = PROPOSALS.length;
    const agentCount = Object.keys((AGENT_NS && AGENT_NS.raw && AGENT_NS.raw.blocks) || {}).length;
    const hasSaved = Object.keys(STORED_RAW).length > 0;
    const starterList = Object.values((DATA && DATA.starters) || {});
    const syncLabel = SYNC_STATE.conflict ? "Sync (conflict!)" : SYNC_STATE.dirty ? "Sync (pending)" : SYNC_CFG.enabled ? "Sync (on)" : "Sync";
    // the app gives a "workspace" page a fixed box and no scrolling of its own: the page scrolls itself
    return h("div", { style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0, overflowY: "auto", padding: "var(--space-panel-inset, 16px)", gap: "var(--space-3)", boxSizing: "border-box" } },
      h("h1", { style: { margin: 0 } }, "Brain editor"),
      note(`Build dictionaries for your agents here. Library: ${lib.storage} · Relay sync: ${SYNC_STATE.status}.`),
      row(h("div", { style: { flex: "1 1 20rem", minWidth: 0 } }, h(Select, { label: "Dictionary", value: s.sel, options, onChange: select })),
        h(Button, { onClick: () => newDictionary(null) }, "New dictionary"),
        h(Button, { onClick: () => patch({ sel: "", tab: "import", msg: null }) }, "Import"),
        h(Button, { variant: pendingCount ? "prominent" : undefined, onClick: () => patch({ sel: "", tab: "proposals", msg: null }) }, pendingCount ? `Proposals (${pendingCount})` : "Proposals"),
        h(Button, { onClick: () => patch({ sel: "", tab: "agent", msg: null }) }, agentCount ? `Agent glyphs (${agentCount})` : "Agent glyphs"),
        h(Button, { variant: SYNC_STATE.conflict ? "destructive" : undefined, onClick: () => patch({ sel: "", tab: "sync", msg: null }) }, syncLabel),
        h(Button, { variant: "prominent", disabled: !dirty, onClick: save }, drafts > 1 ? `Save all ${drafts} dictionaries` : "Save"),
        h(Button, { disabled: !s.drafts[s.sel], onClick: discard }, "Discard changes")),
      s.msg ? h("p", { role: "status", style: { margin: 0, color: s.msg.bad ? T.danger : T.text } }, s.msg.text) : null,
      loadError ? note(`This dictionary is saved but NOT served to agents: ${loadError}. Fix it and Save.`, true) : null,
      problem && s.drafts[s.sel] ? note(`Cannot be saved yet: ${problem}`, true) : null,
      !s.sel && s.tab === "sync" ? h(Boundary, { resetKey: "sync" }, h(SyncPane, { s }))
      : !s.sel && s.tab === "proposals" ? h(Boundary, { resetKey: "proposals" }, h(ProposalsPane, { s }))
      : !s.sel && s.tab === "agent" ? h(Boundary, { resetKey: "agent" }, h(AgentGlyphsPane, { s }))
      : !s.sel && s.tab === "import" ? stack(
        starterList.length ? h("fieldset", { style: { border: "1px solid " + T.border, borderRadius: "var(--radius-control)", padding: "var(--space-3)", display: "grid", gap: "var(--space-2)" } },
          h("legend", null, "Starter packs (1-click draft)"),
          note("Load a ready-made generic dictionary as an unsaved draft, then bind your own channel reports or let your lead agent extend it with brain_study + brain_propose."),
          row(...starterList.map((st) => h(Button, { key: "st-" + st.id, onClick: () => loadStarter(st.id) }, `Load 📚${st.id} (${st.title})`)))) : null,
        note("Or paste a dictionary (or a whole library) as JSON. It is added as new and unsaved, so nothing changes for agents until you Save."),
        h(TextArea, { label: "JSON to import", mono: true, rows: 14, value: s.jsonText || "", onChange: (x) => patch({ jsonText: x }) }),
        row(h(Button, { variant: "prominent", disabled: !s.jsonText, onClick: () => importJson(s.jsonText) }, "Import as new")))
      : !raw && !s.sel.startsWith("b:") ? stack(
        note("Choose a dictionary above, or start a new one. A dictionary is a set of blocks: each block is one emoji or slug name that stands for fixed text or a compiled lookup."),
        note("Agents use it by writing, for example,  📚SUPPORT · 📌  or  📚SUPPORT · refund_policy  and calling brain_expand."),
        !hasSaved && starterList.length ? h("fieldset", { style: { border: "1px solid " + T.border, borderRadius: "var(--radius-control)", padding: "var(--space-3)", display: "grid", gap: "var(--space-2)" } },
          h("legend", null, "Quick start with a generic starter pack"),
          note("Pick a starter dictionary to load as a draft (customize blocks & connect your channels, then click Save):"),
          row(...starterList.map((st) => h(Button, { key: "ob-st-" + st.id, onClick: () => loadStarter(st.id) }, `Load 📚${st.id}`)))) : null,
        !hasSaved ? h("fieldset", { style: { border: "1px solid " + T.border, borderRadius: "var(--radius-control)", padding: "var(--space-3)", display: "grid", gap: "var(--space-2)" } },
          h("legend", null, "Build your first library with your lead agent"),
          note("No saved dictionaries on this device yet. Send this message to your lead agent in Buzz, then review its draft in Proposals:"),
          h("pre", { style: { whiteSpace: "pre-wrap", fontSize: "0.85em", margin: 0, padding: "var(--space-2)", background: T.inset, borderRadius: "var(--radius-control)" } }, ONBOARD_PROMPT),
          row(h(Button, { variant: "prominent", onClick: async () => { const ok = await copyText(ONBOARD_PROMPT); say(ok ? "Copied onboarding prompt." : "Copy failed: select the text above and copy it.", !ok); } }, "Copy prompt for lead agent"))) : null)
      : s.sel.startsWith("b:") ? h(Boundary, { resetKey: s.sel + s.tab }, h(BuiltInView, { s, id: s.sel.slice(2) }))
      : h("div", { style: { display: "flex", flexDirection: "column", gap: "var(--space-3)", minHeight: 0, flex: 1 } },
          h(Tabs, { label: "Sections", value: tabs.some((t) => t.id === s.tab) ? s.tab : "blocks", onChange: (t) => patch({ tab: t, item: "", jsonText: null }), tabs }),
          h(Boundary, { resetKey: s.sel + s.tab },
            s.tab === "reports" ? h(ReportsPane, { s, raw }) : s.tab === "legend" ? h(LegendPane, { s, raw, readOnly: false }) : s.tab === "settings" ? h(SettingsPane, { s, raw })
              : s.tab === "json" ? h(JsonPane, { s, raw }) : s.tab === "test" ? h(TestPane, { s, raw }) : h(BlocksPane, { s, raw, readOnly: false }))));
  }

  ctx.pages.register({ id: "editor", title: "Brain editor", primary: true, layout: "workspace", component: Editor });
  return { store, actions: { newDictionary, copyBuiltIn, importJson, save, discard, removeDictionary, select, edit, finalize, approveProposal, openProposalInEditor, previewProposal, copyLegendFromBuiltIn, previewAgentGlyph, promoteAgentGlyph, loadStarter }, Editor, kitUi: K.ui };
}

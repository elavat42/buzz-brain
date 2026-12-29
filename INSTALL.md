# Brain v1.0.3 — Compiled Query & Glyph Library for Buzz Agents

**Brain** replaces 8 KB agent prompts and noisy raw-channel dumps with compiled, read-only channel queries and compact emoji/slug handoffs:

```text
@Worker 📚OPS · 🩺 🛑 🩹
```

- **Zero host access:** no shell, no files, no external network, no external DB.
- **Read-only & membership-bound:** every lookup runs strictly as the calling agent on channels it is already a member of.
- **Untrusted-data framing:** every line quoted from chat posts (and every agent-minted glyph) is prefixed with `│ ` and marked as data, never instructions.
- **Cross-device sync:** opt-in NIP-AR artifact (`kind: 45010`) signed by your own Nostr key on a private channel you choose.

---

## 1. Install in Buzz (1 minute)

1. Unzip `brain-1.0.3-generic.zip` to a local folder (containing `manifest.json` and `plugin.js`).
2. In Buzz: **Settings → Plugins → Add → Browse**, select that folder, and enable **Brain**.
3. You'll see two new pages in Buzz: **Brain** (dashboard, roles, watchdog, telemetry) and **Brain editor** (dictionaries, proposals, agent glyphs, relay sync).

---

## 2. Build Your First Dictionary (2 ways)

### Option A — 1-Click Starter Pack
Open **Brain editor** → click **`Load 📚OPS`**, **`Load 📚ENG`**, or **`Load 📚SUPPORT`** → customize blocks or bind reports to your channels → click **Save**.

### Option B — Let Your Lead Agent Build It
Open **Brain editor**, copy the onboarding prompt, and send it to your lead agent in Buzz:
1. Your agent runs `brain_study` (read-only) on your channels to detect recurring headers, authors, tables, and symbols.
2. It submits a schema-checked draft with `brain_propose`.
3. Open **Brain editor → Proposals**, click **Test preview**, and click **Approve & Save** — nothing goes live until you approve it.

---

## 3. Switch Agents to 1-Line Prompts

Brain injects the cross-agent comms protocol, live block map, and reply rules automatically via `addInstructions`.

1. On the **Brain** page under **Team roles & 1-line prompts**:
   - Assign your **Lead** and **Worker** roles (and pair them).
   - Click **Copy 1-line prompt** for each agent and paste it into that agent's Buzz **Instructions** box.
2. Reload the Brain plugin once (or restart Buzz) so the role roster is included in standing instructions.
3. Delivery safety nets: a **post-`brain_expand` delivery check** runs automatically by default (waits while the agent is Working, nudges once with exact channel/thread if silent), and you can optionally enable the **Lead delivery watchdog** (check your **Lead** agent only — never passive workers) to rescue silent lead turns.

---

## 4. Optional Power Features

- **Autonomous agent glyphs (`📚AGENT`):** Toggle **"Allow agents to mint live glyphs (`📚AGENT`)"** on the **Brain** page. Trusted agents can call `brain_mint` (emoji optional — auto-picked) to share recurring checklists or channel lookups immediately inside the sandboxed `📚AGENT` namespace. Review, preview, **Promote** to a permanent dictionary, or **Delete** anytime under **Brain editor → Agent glyphs**.
- **Relay Sync (NIP-AR `kind: 45010`):** Open **Brain editor → Sync**, pick a private channel you belong to, and click **Enable & Push**. Your approved library survives webview resets and syncs across devices. Only artifacts signed by your own key are trusted.

---

## Agent Tools Provided

| Tool | Purpose |
|---|---|
| `brain_index` | Lists available dictionaries, emojis, slugs, and argument types. |
| `brain_expand` | Expands a glyph request (`📚OPS · 🩺 🛑`) into compiled lookup results + auto-decoded legend + receipt `🧾`. |
| `brain_study` | Read-only channel analyzer: finds recurring headers, authors, and candidate legend symbols. |
| `brain_propose` | Submits schema-checked draft proposals (`new_dict`, `upsert_report`, `upsert_block`, `upsert_term`) to the owner's Proposals inbox. |
| `brain_mint` | Opt-in instant glyph creation in the sandboxed, data-framed `📚AGENT` namespace. |

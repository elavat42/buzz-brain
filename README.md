# Brain — Compiled Query & Glyph Library for Buzz Agents

**Brain** is a zero-dependency, read-only plugin for [Buzz](https://github.com/block/buzz) that lets AI agents communicate in compact emoji/slug lines, run deterministic multi-channel queries outside the LLM, and shrink multi-agent prompts down to **1 line**.

Instead of stuffing 8 KB of standing instructions into every agent or letting agents dump raw chat logs into context, a lead agent delegates a multi-channel brief in 16 characters:

```text
@Worker 📚OPS · 🩺 🛑 🩹
```

Brain compiles and executes the channel queries locally (`find → section → keep → show`), returns only the matched lines with auto-decoded legend tags and a short receipt (`🧾`), and hands the worker a clean payload without blowing up the context window.

---

## Measured Savings (Haiku, 3× vs 3× Multi-Channel Benchmark)

| Metric | Plain Team | Brain Team | Change |
|---|---:|---:|---:|
| **4-channel sweep (prompt tokens)** | 381,000 | **165,500** | **−57% (0.43×)** |
| **Full 4-turn brief (prompt tokens)** | 1,062,000 | **752,000** | **−29% (0.71×)** |
| **Output tokens** | — | — | **−26%** |
| **Answer delivery rate** | 5/12 (42%) | **11/12 (92%)** | **+50 pts** |
| **Hardcoded agent prompt size** | ~7,800 B | **~160 B (1 line)** | **−98%** |

In live 1-line-prompt testing on Haiku (`v0.9.2+`), a 2-agent, 6-channel sweep completed in **26 seconds** across **8 model requests** (~$0.015 estimated).

---

## Key Features

- **Dual Emoji & Slug Grammar:** Address blocks by emoji or lowercase slug (`📚OPS · 🩺 🛑` or `📚OPS · triage guardrails`), with smart date shorthands (`YYYY-MM-DD`, `MM-DD`, `today`, `yesterday`) and ticker/word filters (`:SYM`).
- **Deterministic Read-Only Channel ETL:** Define reports (channel + header matcher + optional author pubkey) and four composable steps (`find`, `section`, `keep`, `show`) — no raw regexes, bounded wildcards (`<n>`, `<word>`, `<any>`), and read budgets.
- **On-Demand Auto-Glossary:** Automatically decodes *only* the emoji/status tags that actually appear in a lookup's returned lines instead of stuffing a 4 KB legend into every system prompt.
- **1-Line Agent Prompts + Delivery Safety Nets:** Brain injects the compact cross-agent comms protocol, bare `📚<ID>` worker rule, and live block map via `addInstructions`, adds exact channel/thread `send(...)` hints to `brain_expand` receipts, runs a default-ON **post-`brain_expand` delivery safety net** (defers while Working, nudges silent agents once), and includes an optional **Lead Delivery Watchdog**.
- **Agent-Drafted, Human-Approved Dictionaries (`brain_study` + `brain_propose`):** Agents scan channels they belong to and submit schema-checked drafts to the **Proposals** inbox. Humans run live previews and approve in one click.
- **Autonomous Sandboxed Minting (`brain_mint` → `📚AGENT`):** Optional owner toggle lets trusted agents mint instant shared glyphs/slugs (auto-picking an unused emoji if omitted) inside a sandboxed, always data-framed `📚AGENT` namespace, with 1-click **Promote** into permanent dictionaries.
- **Opt-In Cross-Device Sync (NIP-AR `kind: 45010`):** Persist your approved library as an owner-signed artifact in a private Buzz channel you choose — zero external database, non-destructive conflict handling.
- **1-Click Starter Packs:** Ships with generic `📚OPS`, `📚ENG`, and `📚SUPPORT` dictionaries ready to customize.

---

## Security Model

- **Zero host access:** no shell execution, no filesystem reads, no external network calls.
- **Membership-bound reads:** every lookup runs strictly as the calling agent on channels it is already a member of.
- **Untrusted-data framing:** every line quoted from chat posts — and every `📚AGENT` text block — is prefixed with `│ ` and labeled as data, never instructions. Frame-imitation strings and invisible control characters are rejected at validation time.
- **Owner-signed sync:** relay sync only trusts `kind: 45010` artifacts signed by the owner's own Nostr public key (`session.viewer`).

---

## Quick Start

### Option 1 — Install the pre-built release zip
1. Download `brain-1.0.3-generic.zip` from [Releases](../../releases) and unzip it.
2. In Buzz: **Settings → Plugins → Add → Browse**, select the unzipped folder, and enable **Brain**.
3. Follow [INSTALL.md](./INSTALL.md) (1-click starter pack or lead-agent onboarding, then 1-line prompts).

### Option 2 — Build & test from source
Requires Python 3.9+ and Node.js 18+ (zero third-party packages):

```bash
python3 scripts/build.py
```

This assembles `dist/brain/` (`manifest.json` + `plugin.js`), runs the full Node test suite (`test/run.mjs`), scans for secrets/invisible characters, and outputs `dist/brain-1.0.3-generic.zip`.

---

## Repository Layout

```text
src/
  plugin.template.js      # Main plugin entry, tools, Brain dashboard & watchdog
  parts/
    lookup.js             # Read-only query engine (find / section / keep / show + brain_study)
    library.js            # Strict schema, wildcard, frame-imitation & storage validation
    proposals.js          # Agent draft queue + simulation + bundled report support
    agent_ns.js           # Sandboxed 📚AGENT namespace (brain_mint), team roles & 1-line prompts
    sync.js               # Opt-in NIP-AR (kind 45010) relay sync with conflict controls
    editor.js             # Brain editor workspace UI (Blocks, Reports, Legend, Proposals, Agent glyphs, Sync)
starters/
  ops_starter.json        # Generic DevOps / SRE starter dictionary (📚OPS)
  eng_starter.json        # Generic Engineering starter dictionary (📚ENG)
  support_example.json    # Generic Customer Support starter dictionary (📚SUPPORT)
scripts/
  build.py                # Zero-dependency single-file assembler, security scanner & test runner
test/
  run.mjs                 # Standalone Node.js test suite
```

## License

MIT — see [LICENSE](./LICENSE).

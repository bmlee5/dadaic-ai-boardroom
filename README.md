# DADAIC AI Boardroom

A local-only, **multi-domain AI Boardroom** for running structured multi-model discussions, debates, and reviews—then exporting clean Markdown transcripts or implementation-ready briefs straight to **Antigravity**.

- **Local & private:** Binds strictly to `127.0.0.1:3456`. API keys stay only in `.env` on your machine and are never returned to the browser.
- **Session-scoped teams:** Every session has its own independent roster of models, roles, colors, and personas—automatically reusing your saved provider API keys.

## Quick Start

1. Double-click **`start-boardroom.bat`** (or run `npm start` inside this folder).
2. Open **`http://127.0.0.1:3456`**.
3. Click **Settings & Keys → API Keys**, paste your **Gemini** and **Claude** keys (and optionally **Muse** / **ChatGPT**), and click **Save API Keys**.
4. Click **`+ New Session`** to launch the New Session Wizard!

## Built-in Domain Playbooks

- **Online Business & Startup** — Growth Strategist + Critical CFO (outputs a Business Plan)
- **Financial Education Tutorial Builder** — Curriculum Architect (`gemini-4-neon`) + Investment Educator (`claude-opus-5-6`) + Learner UX Editor (`claude-sonnet-5-6`) for auditing DADAIC Site kids/teens tutorials and designing adult curricula (outputs a Tutorial Blueprint)
- **Stock Market & Investing Analysis** — Macro & Quant Analyst + Fundamental Value Investor + Contrarian Bear (outputs an Investment Memo)
- **Software Dev & Architecture** — System Architect (`gemini-4-carbon`) + Security Reviewer (`claude-opus-5-6`) + Pragmatic MVP Shipper (outputs a Tech Spec / ADR)
- **Content & Brand Strategy** — Editorial Strategist + Brand Voice Copy Editor (outputs a Content Brief)
- **Custom / Blank Boardroom** — Starts from your global default seats

Plus:
- **AI Auto-Build Team:** Inside `+ New Session`, enter any topic and click **AI Recommend Team** to auto-generate contrasting roles and model assignments.
- **Save Team as Preset:** Save any customized session team as a reusable custom preset under **Settings → This Session's Team → Save Team as Preset**.

## Discussion Modes

| Mode | How it works | Pros / Trade-offs | Best for |
|---|---|---|---|
| **Orchestrator (Chair)** *(default)* | Specialists write concise internal briefs in parallel; the **Orchestrator** resolves minor trade-offs and delivers **ONE clean Executive Report**. Raw specialist notes stay neatly collapsed underneath. | Cuts reading burden by ~80–90% while keeping multi-model rigor; only escalates 0–2 strategic choices. | Everyday decisions, tutorial/code reviews, and getting crisp Antigravity/Claude Code handoffs. |
| **Sequential Round-Table** | AIs respond one after another; each sees the previous AI's reply from the same turn immediately. | Fast back-and-forth with less repetition, though later AIs can anchor on the first speaker's framing. | Refining a chosen direction, building on prior feedback, and finalizing outlines or specs. |
| **Parallel First Takes** | All active AIs answer simultaneously without seeing each other's replies in that turn. | Faster and eliminates anchoring bias (truly independent viewpoints), though points may occasionally overlap. | Opening prompts, blind critiques, and brainstorming diverse options. |

- **`@Mentions`:** In any mode, type `@Name` (e.g., `@CurriculumArchitect`, `@ClaudeCFO`) or click the quick **Address** chips above the input box to ask a specific advisor directly. (In Orchestrator mode, `@mention` replies directly from that advisor.)

## Live Web Facts

On their own, the AIs answer from memory, so prices, figures, and dates can be wrong or old. Tick **Live Web Facts** (next to the mode buttons, Orchestrator mode only) to add two steps, both done by Claude with web search:

1. **Web Research** looks up the current facts first (up to 4 searches), so every specialist works from the same sourced figures.
2. **Web Fact-Check** then checks the claims the specialists added from memory (up to 3 searches), before the Chair writes.

- **On by default for Stock Market & Investing sessions**, off for others. Each session remembers its own setting.
- **Needs a Claude API key** and adds up to 7 web searches (about $0.07 in total) plus tokens per message. If a message needs no outside facts, it does not search.
- **Source links are exact.** The AIs only write a source number such as [1]; the app adds the address. Any other web address they make up is removed.
- **If a search fails**, the report still arrives and says its figures are unverified. The steps cover facts, not opinions or forecasts, so confirm important numbers at the linked source.

## Global Boardroom Skill & History Compression

- **Boardroom Skill (Rules):** Under **Settings & Keys → Boardroom Skill (Rules)**, toggle or edit the global operating charter injected into every AI (concise delta-only replies, autonomous micro-decisions, minimal escalation, and design-here / build-in-IDE discipline).
- **Compress History:** Click **Compress History** in the top bar during long sessions to fold older messages into a tight rolling summary while keeping the last 2 messages verbatim—slashing input token costs.
- **DADAIC Site Guardrails:** A reusable `g:\Finance\DADAIC Site\DADAIC-GUARDRAILS.md` file captures DADAIC investing accuracy and learner UX rules so you can attach it in one click (`Attach Context`).

## AI-to-AI Debate Bar

Use the **AI-to-AI Debate** bar below the message box to have the active AIs directly address, critique, and challenge each other—without writing a new prompt yourself. (Requires at least one message in the session.)

- **Optional focus** — Leave blank to use the session's built-in domain guidance (e.g., pedagogy & clarity for *Tutorial Builder*, Bull vs. Bear & valuation for *Investing*), or type a narrow focus (e.g., *"challenge pricing"* or *"check if tone is too dry for adult beginners"*).
- **Scorecard (1–10)** — When checked, each AI ends its debate reply with a structured summary line:
  `**Boardroom Scorecard** — Verdict: <1-line stance> | Conviction: <1-10>/10 | Key Condition / Biggest Risk: <1 line>`
- **1–3 rounds dropdown** — One round lets every enabled AI speak once in sequence. Start with **1 round** to keep token usage lean and steer the discussion; use **2–3 rounds** for deeper critique → rebuttal → synthesis loops. Click **Stop** anytime; whatever was already written is kept and marked *Stopped*.
- **Run Debate Round** — Launches the debate immediately with the selected options.

## Recommended Workflow

1. **First prompt → `Parallel First Takes`:** Get unbiased, independent opening analyses from every active model.
2. **Cross-critique → `Run Debate Round` (`1 round` + `Scorecard (1–10)`):** Let each AI poke holes in the others' assumptions and compare verdicts & conviction scores at a glance.
3. **Refinement → `Sequential Round-Table`:** Pick the direction you prefer and let the team build on each other's replies to flesh out details.
4. **Handoff → Save Brief / Blueprint:** Synthesize the discussion into Markdown in `g:\Finance\DADAIC Projects\Plans\` and copy the Antigravity prompt to execute.

## Context Attachments & Exports

- **Attach Context:** Attach safe workspace files from `g:\Finance` (e.g., `DADAIC Site\tutorials.html`, `DADAIC Investment Firm\CLAUDE.md`, saved plans), upload local files, or paste notes so every model discusses the exact same material. Secret files (`.env*`, `API-key.txt`, keys/certs) are strictly blocked.
- **Auto-mirrored transcripts:** Every session is automatically mirrored as clean Markdown in `g:\Finance\DADAIC Projects\Transcripts\`, and saved briefs go to `g:\Finance\DADAIC Projects\Plans\`.
- **Copy .md / Download .md:** One-click buttons in the top header for pasting or uploading into Claude Desktop or Antigravity.

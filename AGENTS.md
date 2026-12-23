# DADAIC AI Boardroom — Agent Rules

Local-only multi-model discussion, debate, and handoff app (`DADAIC Projects/AI Boardroom/`).

## 1. Architecture
- **Backend:** Node.js (`>=20`, `"type": "module"`) + Express 5 + Server-Sent Events (SSE) in `server.js` and `lib/{config,domains,providers,sources,storage,webfacts,workspace}.js`.
- **Frontend:** Zero-build vanilla ESM in `public/{index.html,app.js,markdown.js,styles.css}`. Vendor bundles (`marked`, `DOMPurify`) are served from `/vendor/*` directly out of `node_modules/`.
- **Session-scoped teams:** Each session carries its own seat roster (`seats`), reusing provider API keys from `.env`.

## 2. Security & Privacy Invariants (Mandatory)
- **Loopback only:** Bind strictly to `127.0.0.1` (port 3456, or `PORT`) — never `0.0.0.0`. Keep the `isOwnRequest` Host/Origin check in `server.js` ahead of every route.
- **API keys stay server-side:** `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `META_API_KEY`, and `OPENAI_API_KEY` live only in `.env`. Never read, print, log, or commit `.env` or `../API-key.txt`, and never return raw keys from any `/api/*` endpoint (`getKeyStatus` returns masked/boolean status only).
- **Workspace context guardrails:** Never weaken `lib/workspace.js` path-traversal checks, `DENIED_FILENAME_PATTERNS`, or `DENIED_RELATIVE_PREFIXES` (`dadaic projects/ai boardroom/data`).
- **Web fact honesty:** Source addresses may come only from the search API's citations (`lib/webfacts.js`). AIs read and write source numbers; `lib/sources.js` adds the links. A search without sources counts as failed. Never show unverified figures as verified.
- **XSS protection:** All AI-generated Markdown rendered in the browser MUST pass through `DOMPurify` (`public/markdown.js`). Never inject raw unsanitized HTML.

## 3. State & External Mirrors
- Runtime configuration and session JSON files live in gitignored `data/`.
- Transcripts auto-mirror to `../Transcripts/` and saved briefs/blueprints write to `../Plans/`.
- **Never save a session copy loaded before an `await`:** it overwrites changes made meanwhile. Add replies with `appendSessionMessages` and other fields with `updateSession`; both reload from disk first.
- Do not modify or delete existing user sessions, transcripts, or plans during development or testing.
- **Side effects to know:** starting the server re-syncs every transcript in `../Transcripts/`, renaming a session replaces its transcript file, and deleting a session also deletes its transcript.

## 4. Verification Commands
Run from `DADAIC Projects/AI Boardroom/`:
- **Syntax-check edited JS files:**
  ```powershell
  node --check server.js; node --check lib/<file>.js; node --check public/<file>.js
  ```
- **Run the tests:** `npm test` (a few seconds). They run the app in temporary copies with a fake AI provider, so they cost nothing and never touch user files. Add a test with every behavior change.
- **Test in an isolated copy, not the real folder:** Copy only `server.js`, `package.json`, `lib/`, `public/` and `node_modules/` (never `.env` or `data/`) into a temporary folder named `<temp>/AI Boardroom/`, then run `node server.js` there with `PORT=3457`. Data, transcript and plan paths follow the app folder, so the user's files stay untouched. Stop that server when done.
- **The user's own app** runs with `npm start` or `start-boardroom.bat` on port 3456 and is often open. Do not stop it. Changes to `server.js` or `lib/` need a restart by the user; changes in `public/` only need a page refresh.
- **Live AI calls cost money:** Chat, web search, debate, compress, synthesize and team-recommend requests use the user's paid API keys. Ask before running them.

## 5. Git
- Solo project: small changes may be committed straight to `main`. Commit and push only when asked.

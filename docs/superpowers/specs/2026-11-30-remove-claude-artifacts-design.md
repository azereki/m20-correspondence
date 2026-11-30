# Remove Claude artifact support

Status: draft for approval · 2026-11-30 · lands before [Table sync](2026-11-30-roll20-table-sync-design.md)

## Intent

The only character sheet is a locally saved `.json` character opened in the sheet app, which talks to Roll20 through the extension. Sheets published as Claude artifacts are no longer supported, and every mention of them goes from the extension, the sheet, the docs and the tests. This narrows the extension's reach to Roll20 and the sheet app, and it simplifies Table sync, where the GM's view lives in the sheet app.

## Goals

- **Extension:**
  - remove `https://*.claudeusercontent.com/*` from `host_permissions` and from the bridge content script `matches` in `manifest.json`;
  - remove artifact mentions from `src/bridge.js`, `web-ext-config.cjs` and `popup.*`.
- **Sheet app and engine:**
  - remove the **For Claude** export;
  - remove the "add this character to the sheet app" offer shown on published artifacts;
  - remove artifact-specific messages, such as the downloads-permission hint.
- **Kept:** `node sheet/build.mjs` and `sheet/dist/sample-ada-wren.html`. They're a standalone, offline sheet. Their docs no longer mention publishing as an artifact. A standalone sheet does not connect to the extension, because it isn't on an allowed host.
- **Docs:** remove artifact mentions from `README.md`, `AGENTS.md`, `sheet/ai-prompt.md`, `site/index.html`, `docs/chrome-web-store.md`, the issue templates and the pull request template.
- **Tests:** `tests/e2e/run.js` and `tests/e2e/server.js` drive sheets inside a mock Claude frame. They're rewritten to drive the sheet app, or folded into `tests/e2e/app.js`, so that roll coverage is kept.

## Non-goals

- Rewriting released `CHANGELOG.md` entries. They describe what shipped. The new version's entry records the removal.
- Removing "Claude Code" as a named coding agent in `AGENTS.md` and `CLAUDE.md`. That's about agents working on the repo, not artifacts.

## Approaches

There's one sensible way: a straight removal in its own pull request. A deprecation period was considered and dropped, because you asked for full removal.

## Versioning

0.7.0 (minor: it's a user-visible removal and a permission change). The changelog gets a `Removed` line: "Remove support for sheets published as Claude artifacts; use the sheet app."

## Left to the builder

- Whether the e2e roll checks move into `app.js` or stay in a renamed `run.js` against the sheet app.
- Grep the whole repo for `claude`, `artifact` and `claudeusercontent` before finishing. Only changelog history and agent references may remain.

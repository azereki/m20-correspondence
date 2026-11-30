# Remove Claude Artifact Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the sheet app the only sheet the extension talks to, and remove every mention of Claude artifacts.

**Architecture:** Remove the `*.claudeusercontent.com` host from the extension, remove the artifact-only code paths in the engine and the sheet app, and repoint the e2e roll test from a mocked Claude frame to the mocked GitHub Pages host. Keep the standalone sheet builder (`sheet/build.mjs`).

**Tech Stack:** Manifest V3 extension (plain JS), single-file HTML sheet engine, Node test runner, puppeteer-core e2e.

**Spec:** `docs/superpowers/specs/2026-11-30-remove-claude-artifacts-design.md`

## Global Constraints

- Branch from up-to-date `main` as `claude/remove-claude-artifacts`. One pull request, closing an `agent-ready` issue (file it first with `node scripts/issue-check.mjs` passing).
- Version `0.7.0` in `manifest.json`. Add a `CHANGELOG.md` entry `## [0.7.0] - <date>` with `### Removed`, containing exactly: `- Remove support for sheets published as Claude artifacts; use the sheet app`.
- Don't edit earlier `CHANGELOG.md` entries.
- Keep "Claude" where it means a chat AI or a coding agent: the "Make one with any AI" text, the app's AI prompt section, `AGENTS.md` line 3, and the `claude/` branch prefix. Keep `actions/upload-pages-artifact` and `web-ext-artifacts`, which are unrelated.
- No new dependencies. Commit `sheet/dist/sample-ada-wren.html` rebuilt.

## Review Focus

- **An existing user's sheet-app characters and per-viewer state still load and roll after the update.** Nothing keyed by host changes; the `app.js` e2e run proves it.
- **A standalone `sheet/dist/*.html` opened from disk still renders and still offers "Add to the sheet app".** It just never says "Connected". This is covered by Task 2 Step 3.
- **The downloads button in a standalone sheet falls back to a plain browser download.** This is the path left after the `window.claude` saver is removed, and Task 2 covers it.
- **The Firefox lint passes with the reduced `host_permissions`.** Task 1 Step 3 covers it.
- **The e2e roll checks keep their coverage once they leave the frame** (sandboxed frame, cross-origin). Task 3 keeps every check except the frame check, which changes from "loaded in a sandboxed cross-origin frame" to "loaded on the sheet-app host".

---

### Task 1: Extension and store listing

**Files:**
- Modify: `manifest.json:3,16,28` (version, `host_permissions`, the bridge's `matches`)
- Modify: `src/bridge.js:1-4` (header comment: the sheet app only)
- Modify: `docs/chrome-web-store.md:55` (delete the `*.claudeusercontent.com` permission justification)
- Modify: `CHANGELOG.md` (new 0.7.0 entry at the top)

- [ ] **Step 1:** In `manifest.json`, set `"version": "0.7.0"`, set `host_permissions` to `["https://app.roll20.net/*", "https://azereki.github.io/m20-correspondence/*"]`, and set the second content script's `matches` to `["https://azereki.github.io/m20-correspondence/*"]`.
- [ ] **Step 2:** Update the `src/bridge.js` header comment, delete the store-listing paragraph, and add the changelog entry.
- [ ] **Step 3:** Run `node scripts/changelog.mjs check` and `npx --yes web-ext@8 lint --self-hosted`. Expected: both pass with 0 errors.
- [ ] **Step 4:** Commit: `Stop running on Claude artifact hosts`.

### Task 2: Engine and sheet app

**Files:**
- Modify: `sheet/engine.html:6` (remove `<meta name="claude:viewport-fit-sides">`)
- Modify: `sheet/engine.html:1469-1470` (comment: drop "inside an artifact")
- Modify: `sheet/engine.html:1829-1843`: remove the `saver` / `window.claude.use('downloads')` path. `dataDown` always uses the anchor download, with its existing error text.
- Modify: `sheet/app/index.html:124` (help bullet), `:171` (the `data-act="html"` **For Claude** button), `:239-247` (`exportHtml`), and the click handler branch for `html`
- Modify: `tests/e2e/app.js:261-275`
- Modify: `sheet/dist/sample-ada-wren.html` (rebuilt)

- [ ] **Step 1: Change the e2e test first.** In `tests/e2e/app.js`, replace the "Export for Claude" block with:

```js
check('no For Claude export', !(await lib.$('.card[data-id="sample-ada-wren"] [data-act="html"]')));
```

The standalone-sheet check now opens the committed build instead of a downloaded export:

```js
await solo.goto('file://' + path.resolve(__dirname, '../../sheet/dist/sample-ada-wren.html'), { waitUntil: 'load' });
```

Keep the `standalone sheet offers Add to the sheet app` assertion unchanged.
- [ ] **Step 2:** Make the engine and app edits listed above, then run `node sheet/build.mjs` and `node scripts/make-site.mjs`.
- [ ] **Step 3:** Run the app e2e test (see the README's e2e section: server, then `node tests/e2e/app.js`). Expected: all checks pass, including `no For Claude export` and `standalone sheet offers Add to the sheet app`.
- [ ] **Step 4:** Commit: `Remove the For Claude export and artifact downloads`.

### Task 3: Roll e2e test on the sheet-app host

**Files:**
- Modify: `tests/e2e/server.js:1-2,47,53-54`: drop the `wrap` page and the `claude.ai` / `claudeusercontent.com` hosts. When a `SHEET` argument is given, serve it at `https://azereki.github.io/m20-correspondence/e2e/sheet.html`, matched before the `site-dist` lookup.
- Modify: `tests/e2e/run.js:1-4,19,35-40,180`. Remove the `claude.ai` and `*.frame.claudeusercontent.com` host mappings and go straight to `https://azereki.github.io/m20-correspondence/e2e/sheet.html`. Replace `frame` with `page` throughout. Rename the check to `sheet loaded on the sheet-app host`. At line 180, the narrow-render check navigates to the same URL.

- [ ] **Step 1:** Make the edits.
- [ ] **Step 2:** Run `node sheet/build.mjs && node tests/e2e/server.js sheet/dist/<character>.html & node tests/e2e/run.js`. Expected: every check passes, and the total is the same as before the change.
- [ ] **Step 3:** Commit: `Run the roll e2e test against the sheet-app host`.

### Task 4: Docs, templates and the final sweep

**Files:**
- Modify: `README.md:7,29,30,35,87,128,167`
- Modify: `AGENTS.md:12,29,67,85`
- Modify: `.github/ISSUE_TEMPLATE/{1-bug,2-security,3-feature,4-improvement,5-suggestion}.yml:45/52` and `.github/pull_request_template.md:19`: "(real Roll20, a real Claude artifact, Firefox or Chrome)" becomes "(real Roll20, the sheet app, Firefox or Chrome)"
- Modify: `site/index.html:61`, `sheet/build.mjs:3`, `sheet/ai-prompt.md` (if it mentions artifacts)

- [ ] **Step 1: Wording rules.**
  - The sheet lives in the sheet app.
  - `node sheet/build.mjs` makes "a standalone page that opens in a browser on its own (it doesn't connect to Roll20)".
  - The README's "Known limits" says the extension works with sheets in the sheet app only.
  - The README's e2e paragraph names only the `app.roll20.net` and `azereki.github.io` mock hosts.
  - AGENTS.md step 4 drops "can be published as a Claude artifact".
- [ ] **Step 2: Run the sweep.** Command:

```sh
git grep -nIiE "claudeusercontent|claude artifact|For Claude|window\.claude|claude\.ai" -- . ':!CHANGELOG.md' ':!docs/superpowers'
```

Expected: no output. Also run `git grep -nIi artifact -- . ':!CHANGELOG.md' ':!docs/superpowers'`. Expected: only `upload-pages-artifact`, `web-ext-artifacts`, `--artifacts-dir`, and the engine's Wonder-type hint "Artifact".
- [ ] **Step 3: Run the CI set.** Expected: all pass.

```sh
node scripts/changelog.mjs check
node --test tests/m20.test.js tests/issue-check.test.mjs
npx --yes ajv-cli@5 validate -s sheet/character.schema.json -d sheet/characters/sample.json --strict=false
node sheet/build.mjs
node scripts/make-site.mjs
npx --yes web-ext@8 lint --self-hosted
```

- [ ] **Step 4:** Commit: `Drop Claude artifact mentions from docs and templates`. Then open the pull request from the template. Under manual checks, list: install the unpacked build in Firefox and Chrome; the sheet app connects to a real Roll20 game.

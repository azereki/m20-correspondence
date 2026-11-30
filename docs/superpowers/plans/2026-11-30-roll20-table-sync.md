# Table Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every open sheet-app sheet syncs its character to the connected Roll20 game through a Correspondence Mod script, and the game's GMs see a live, view-only Table of them.

**Architecture:**
- A shared protocol module (`src/sync.js`) builds and parses every `!corr1` line and every Mod reply. It's used by the extension and by the tests.
- A standalone Mod (`mod/correspondence.js`) stores sheets in `state`, authenticates senders with Roll20's `playerid` and `playerIsGM`, and pushes updates to subscribed GMs.
- The Roll20 content script posts lines and hides and forwards replies. The background script holds per-sheet and per-GM data in `storage.session`. The sheet app adds a Table page and a view-only sheet mode.

**Tech Stack:** Manifest V3 (Firefox 140+, Chrome), plain JS, `CompressionStream('deflate-raw')`, Roll20 Mod API, Node 22 `node:test`, puppeteer-core e2e.

**Spec:** `docs/superpowers/specs/2026-11-30-roll20-table-sync-design.md`

## Global Constraints

- **Depends on** the artifact-removal pull request having merged. Branch from up-to-date `main` as `claude/table-sync`, closing an `agent-ready` issue.
- **Version:** `0.7.0`. Add to the 0.7.0 `CHANGELOG.md` entry if it's unreleased, otherwise use `0.8.0`, under `### Added`:
  - `- Sync open sheets to the Roll20 game and show them to the GM on a live Table (needs the Correspondence Mod)`
- **No dependencies or build steps.** `mod/correspondence.js` is one self-contained file. It can't import `src/sync.js`, so the two share format fixtures in tests instead.
- **Protocol version token:** `corr1`.
  - Player and GM commands start with `!corr1 `.
  - Mod replies are whispers whose text starts with `corr1 <secret> `.
- **Line contents:** after the prefix, lines may contain only `[A-Za-z0-9._~%\-\/ ]`.
  - The `isSafeLine` check enforces this. It's the narrow exception to `src/m20.js`'s "strip leading `!`" rule.
  - Page text is never posted as is.
- **Encoding:**
  - Free text and small JSON are `encodeURIComponent`'d.
  - Sheets are `deflate-raw`, then base64url.
  - Images (`portrait`, `token`) are removed before sending.
- **Limits:**
  - **Pieces:** 1000 base64url characters per piece, no more than 64 pieces, and a sheet blob of no more than 64000 characters.
  - **Mod caps:** no more than 8 characters per player, any line over 1200 characters is dropped, and each player gets no more than 30 commands per 10 s.
- **Timings:**
  - **State:** coalesced to at most 1 line/s per character.
  - **Sheet:** resent 3 s after the last edit.
  - **GM subscription:** `keep` every 30 s, expiring after 75 s.
  - **Acknowledgement:** "Mod not installed" after 15 s with no `ack`.
- **Untrusted data:** every received value goes through `esc()` before it reaches HTML. On the GM side, a synced sheet is untrusted.
- **Storage:** player and GM sync data live in `storage.session` (survives service-worker restarts, cleared with the browser session). They never go in `storage.local` or `storage.sync`.

## Review Focus

- **A Mod whisper arrives while the GM's Table isn't open, or after its secret expired.** It must not be hidden or used. Task 1 (`parseReply ignores lines with unknown secret`) and Task 4 (`ignores lines with unknown secret`) cover it.
- **A roll is waiting on a background Roll20 tab while state lines pile up.** Only the newest state per character may be posted once the queue frees, and it must never interleave with the roll's read-back. Task 4 has `coalesces state behind a pending roll`.
- **A received sheet is malformed, oversized, or carries `<script>` in its name or notes.** It's dropped, or rendered escaped. Task 1 has `validateSheet rejects oversized and malformed sheets`, and Task 7 has the `escapes synced names` e2e check.
- **A player display name contains `"`, which would break `/w "name"`.** Task 2 has `whisper target strips quotes`.
- **A sheet is opened in two tabs for the same character.** It must sync as one character and must not flap between "open" and "closed". Task 3 has `two frames, one character`.

---

### Task 1: Protocol module `src/sync.js`

**Files:**
- Create: `src/sync.js` (same UMD wrapper as `src/m20.js`, global `CorrSync`)
- Test: `tests/sync.test.js`

**Interfaces (Produces):**

```js
CorrSync.VERSION = 'corr1'; CorrSync.PIECE = 1000; CorrSync.MAX_PIECES = 64; CorrSync.MAX_BLOB = 64000;
isSafeLine(line: string) -> boolean            // /^!?corr1 [A-Za-z0-9._~%\-\/ ]+$/ and length <= 1200
newSecret() -> string                          // 16 chars [a-z0-9] from crypto.getRandomValues
stripImages(char: object) -> object            // deep copy without portrait/token
packSheet(char: object) -> Promise<string>     // JSON -> deflate-raw -> base64url
unpackSheet(blob: string) -> Promise<object>   // inverse; throws on bad input or > MAX_BLOB
split(blob: string) -> string[]                // pieces of PIECE chars; throws if > MAX_PIECES
encState(st: {health:number[7], wp, q, px, name}) -> string   // encodeURIComponent(JSON)
decState(s: string) -> object|null             // validates shape: health 7 ints 0..3, wp/q/px ints 0..20, name string <= 80
// Player -> Mod
playerLines.sheet(secret, charId, name, pieces) -> string[]   // "!corr1 p <secret> sheet <charId> <i>/<n> <piece>", plus first line "!corr1 p <secret> meta <charId> <enc name>"
playerLines.state(secret, charId, st) -> string
playerLines.bye(secret, charId) -> string
// GM -> Mod
gmLine(secret, verb: 'list'|'keep'|'bye'|'get'|'resend'|'remove', playerId?, charId?) -> string
// Mod -> client (whisper text, after Roll20's "(From …): " prefix is stripped)
parseReply(text: string, secrets: string[]) -> null | { secret, kind: 'hi'|'denied'|'ack'|'resend'|'row'|'gone'|'sheet', playerId?, charId?, i?, n?, piece?, row? }
validateSheet(obj) -> boolean                  // shape of sheet/character.schema.json: id /^[a-z0-9-]{1,64}$/, name string <= 80, known top-level keys only, string lengths <= 20000, arrays <= 200
```

`charId` is the character `id` (already `[a-z0-9-]`). `playerId` is Roll20's player id: escape it with `encodeURIComponent`, because Roll20 ids contain `-` and `_`.

- [ ] **Step 1: Write the failing tests** in `tests/sync.test.js`:
  - `round-trips sample.json through pack/split/join/unpack` (images removed first; the result deep-equals the stripped sample)
  - `every built line passes isSafeLine` (sheet, state, bye, all GM verbs, with a name containing `[[1d10]] {{x}} @{y} %{z} ?{q} #m "quote"`)
  - `isSafeLine rejects markup and overlong lines`
  - `sample packs to at most 4 pieces` (the spec measured about 3)
  - `split throws over 64 pieces`, `unpackSheet throws over MAX_BLOB`
  - `decState rejects out-of-range values`
  - `parseReply ignores lines with unknown secret` and `parses each reply kind`
  - `validateSheet rejects oversized and malformed sheets`
- [ ] **Step 2:** Run `node --test tests/sync.test.js`. Expected: FAIL (`Cannot find module '../src/sync.js'`).
- [ ] **Step 3:** Implement `src/sync.js` to the interfaces above.
- [ ] **Step 4:** Run `node --test tests/sync.test.js`. Expected: PASS.
- [ ] **Step 5:** Add `tests/sync.test.js` to the unit-test line in `.github/workflows/ci.yml`, in `AGENTS.md`'s "Before you open a pull request" list and in the README's Development block. Commit: `Add the table sync protocol module`.

### Task 2: The Mod script `mod/correspondence.js`

**Files:**
- Create: `mod/correspondence.js`
- Test: `tests/mod.test.js` (loads the file with `vm.runInNewContext` and fakes `on`, `sendChat`, `playerIsGM`, `getObj('player', id) -> {get('_displayname')}`, `state` and `log`)

**Interfaces:**
- **Consumes:** the line formats from Task 1. They're re-implemented inside the Mod: parse by splitting on spaces, then `decodeURIComponent`. The Mod does no base64 and no compression.
- **Produces:** whispers `sendChat('Correspondence', '/w "<name>" corr1 <secret> <kind> …', null, {noarchive: true})`.
  - `hi <modVersion>`: the answer to GM `list`, followed by one `row` per stored character.
  - `denied`: GM `list` from a non-GM.
  - `row <playerId> <charId> <enc JSON {name, player, st, updated, open}>`
  - `gone <playerId> <charId>`
  - `sheet <playerId> <charId> <i>/<n> <piece>`: the answer to `get`.
  - `ack <charId>` (to a player): after a complete sheet.
  - `resend <charId>` (to a player): after GM `resend`.
- **Stored data:** `state.Correspondence = { v: 1, chars: { [playerId]: { [charId]: { name, player, st, blob, updated, open } } } }`. Pieces build up in a non-persisted `pending` map. A `meta` line starts a new upload, and the blob is committed when all `n` pieces have arrived.
- **Subscribers:** `subs: { [gmPlayerId]: { secret, until } }` (in memory only). A player's latest secret is kept as `secrets: { [playerId]: secret }`.

- [ ] **Step 1: Write the failing tests:**
  - `stores a sheet sent in pieces and acks the player`
  - `pushes row and state to subscribed GMs only`
  - `non-GM list gets denied, other gm verbs are ignored`
  - `get replies with the stored pieces`
  - `remove deletes and sends gone; next state recreates the row`
  - `bye marks open false`
  - `drops lines over 1200 chars and players over 8 characters`
  - `rate limit: 31st command in 10 s ignored`
  - `subscription expires after 75 s without keep`
  - `whisper target strips quotes`
  - `state survives a reload of the script` (re-run the file against the same `state` object)

  Plus a fixture test: lines built by `src/sync.js` (sheet, state, bye, GM verbs) are accepted by the Mod, and the Mod's replies are parsed by `CorrSync.parseReply`.
- [ ] **Step 2:** Run `node --test tests/mod.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement `mod/correspondence.js`:
  - `on('ready')` initializes `state.Correspondence`;
  - `on('chat:message')` handles only `msg.type === 'api'` with content starting `!corr1 `;
  - a `MOD_VERSION = '1.0.0'` constant;
  - a header comment with install steps (Game Settings → Mod Scripts → New Script → paste → Save).
- [ ] **Step 4:** Run `node --test tests/mod.test.js tests/sync.test.js`. Expected: PASS.
- [ ] **Step 5:** Add `tests/mod.test.js` to CI, AGENTS and README next to `sync.test.js`. Commit: `Add the Correspondence Mod script`.

### Task 3: Message routing in the bridge and background

**Files:**
- Modify: `src/bridge.js:16` (`ALLOWED` gains `syncSheet, syncState, syncBye, syncStatus, tableOpen, tableKeep, tablePoll, tableGet, tableResend, tableRemove, tableClose`)
- Modify: `src/background.js` (new section "Table sync"; the `onMessage` dispatch gains these types plus `syncIncoming` from the Roll20 tab)
- Modify: `manifest.json` (Roll20 content scripts become `["src/m20.js", "src/sync.js", "src/roll20.js"]`; the background loads `src/sync.js` through `importScripts` in Chrome and through `"scripts": ["src/sync.js", "src/background.js"]` in Firefox)

**Interfaces (Produces, as bridge requests and responses):**

```
syncSheet {char, st}        -> {ok}            // background: stripImages, pack, store under sender tabId:frameId, post lines
syncState {charId, st}      -> {ok}            // coalesced 1/s per charId
syncBye   {charId}          -> {ok}
syncStatus {charId}         -> {ok, state: 'off'|'no-roll20'|'waiting'|'synced'|'no-mod'}
tableOpen {}                -> {ok}            // new GM secret, posts gm list, starts 30 s keep timer
tablePoll {}                -> {ok, mod: 'unknown'|'ok'|'missing'|'denied', rows: [{playerId, charId, name, player, st, updated, open}]}
tableGet {playerId, charId} -> {ok, state: 'pending'|'done', sheet?}   // posts gm get once, then reassembles + unpackSheet + validateSheet
tableResend / tableRemove {playerId, charId} -> {ok}
tableClose {}               -> {ok}            // posts gm bye, clears GM data
```

Background-to-Roll20 tab messages: `{target:'roll20', type:'syncPost', lines:string[], key:string}` (the `key` is used for coalescing) and `{target:'roll20', type:'syncSecrets', secrets:string[]}`. The Roll20 tab sends `{target:'background', type:'syncIncoming', reply}`, where `reply` is the `parseReply` result.

- `storage.session` keys:
  - `sync:sheets` = `{ "<tabId>:<frameId>": {charId, name, blob, st} }`
  - `sync:player` = `{secret}`
  - `sync:gm` = `{secret, mod, rows, pieces}`
- Drop a frame's copy on `syncBye` and on `tabs.onRemoved`.
- Two frames with the same `charId` count as one character: send `bye` only when the last frame for that `charId` goes.
- On a `resend` reply, re-post the stored sheet for that `charId`.
- On `ack`, mark it synced.

- [ ] **Step 1:** Add a `tests/background.test.js` that loads `src/sync.js` and `src/background.js` in a `vm` context with a fake `chrome` (`runtime.onMessage`, `tabs.query`/`sendMessage`/`onRemoved`, `storage.session` in memory, `runtime.getManifest`). Write these tests:
  - `syncSheet posts meta and pieces to the Roll20 tab`
  - `syncState coalesces to one post per second`
  - `two frames, one character`
  - `resend reply re-posts the stored sheet`
  - `syncStatus goes waiting -> synced on ack, -> no-mod after 15 s`
  - `tableGet reassembles and validates`
  - `tablePoll reports denied`
- [ ] **Step 2:** Run `node --test tests/background.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement the routing.
- [ ] **Step 4:** Run `node --test tests/*.test.js tests/*.test.mjs`. Expected: PASS. Then run `npx --yes web-ext@8 lint --self-hosted`. Expected: 0 errors.
- [ ] **Step 5:** Add `tests/background.test.js` to CI, AGENTS and README. Commit: `Route table sync messages through the extension`.

### Task 4: Roll20 content script, posting and reading

**Files:**
- Modify: `src/roll20.js` (new section "Table sync")
- Modify: `tests/e2e/server.js` (the mock Roll20 grows a Mod; see Task 7)

**Interfaces:**
- **Consumes:** `syncPost` and `syncSecrets` from Task 3, plus `CorrSync.isSafeLine` and `CorrSync.parseReply`.
- **Produces:** `syncIncoming` messages to the background script.

**Behaviour:**
- **Posting:**
  - `syncPost` posts each line through `postToChat`, inside `enqueue`, so lines never interleave with a roll.
  - Before posting, any line that fails `isSafeLine` is rejected with `ok:false`.
  - While lines for a `key` are still waiting in the queue, a newer `syncPost` with the same `key` replaces them, so only the newest state is posted.
- **Reading:**
  - A `MutationObserver` on the chat log, separate from `waitForRoll`, checks each new `.message`.
  - From its text it strips the leading `(From …):` and finds `corr1 <secret>`.
  - If the secret is one of the current `syncSecrets`, it hides the message (`style.display='none'` plus `data-corr="1"`) and forwards the parsed reply. Anything else is left alone.
  - At startup it scans the existing chat messages once, so replies Roll20 replays are hidden too.

- [ ] **Step 1:** Add `tests/roll20-sync.test.js`, which loads `src/m20.js`, `src/sync.js` and `src/roll20.js` into a `vm` context with a minimal DOM (from Node's built-in tooling, or a hand-rolled fake with `querySelector`, `MutationObserver` and `dispatchEvent`). Write these tests:
  - `posts safe lines only`
  - `coalesces state behind a pending roll` (start a roll that never resolves, queue three state posts with the same key, resolve the roll, and only the last line is posted)
  - `hides and forwards known-secret replies`
  - `ignores lines with unknown secret`

  If a fake DOM turns out to be too costly, move these four checks into the Task 7 e2e and say so in the commit.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5:** Commit: `Post and read table sync lines in Roll20 chat`.

### Task 5: Sheet engine, syncing and view-only mode

**Files:**
- Modify: `sheet/engine.html`. The connection block (around `:1455-1500`) gains `sync`. The "Per-viewer state" block (around `:789`) and `saveChar` (around `:1585`) call the sync hooks. Add a view-only boot path next to the `APP` boot (around `:668-676`).
- Modify: `sheet/dist/sample-ada-wren.html` (rebuilt)

**Behaviour:**
- **Sync hooks:**
  - When `APP` is set, the sheet isn't view-only, and the extension is at least `0.7.0`, call `syncSheet {char: fileData(), st}` once connected. `st` is `{health: P.health, wp: P.wp, q: P.q, px: P.px, name: C.name}`.
  - After each `save()`, call `syncState`, debounced 1 s.
  - After each `saveChar()`, call `syncSheet`, debounced 3 s.
  - On `pagehide`, call `syncBye`.
- **Status pill:** `poll()` also calls `syncStatus` and adds a suffix:
  - `synced`: " · Synced to GM"
  - `no-mod`: " · Correspondence Mod not installed in this game"
  - otherwise nothing.
- **View-only mode:**
  - It boots from `sheet.html?view=<encodeURIComponent(playerId)>.<charId>`, read from `sessionStorage['correspondence:view:' + key]`, which the Table writes.
  - When `VIEW` is set:
    - `C` comes from that copy, and `P` from its `st`. `save()` and `saveChar()` do nothing, and `localStorage` is never read or written for `P`.
    - `#editBtn`, the roll tray, Load and Attack buttons and the combat console stay hidden or disabled. A banner reads "Viewing <name> (<player>) · read-only · updated <time>".
    - Every 2 s it calls `tablePoll`. When the row's `st` changes, it re-renders the tracks. When `updated` changes, it calls `tableGet` and re-renders everything.

- [ ] **Step 1:** Extend `tests/e2e/app.js` (the sync-specific e2e is Task 7) with checks:
  - `sheet reports Mod not installed` (the extension is connected and the mock Mod is off)
  - `view mode hides edit and roll` (seed `sessionStorage` and open `sheet.html?view=…`)
  - `view mode does not touch local state` (the `localStorage` key `correspondence:<id>` is unchanged after viewing)
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement, then run `node sheet/build.mjs && node scripts/make-site.mjs`.
- [ ] **Step 4:** Run them. Expected: PASS, and the existing `app.js` and `run.js` checks still pass.
- [ ] **Step 5:** Commit: `Sync open sheets and add a view-only mode`.

### Task 6: The Table page

**Files:**
- Create: `sheet/app/table.html` (self-contained, styled like `sheet/app/index.html`, reads the shared theme key `correspondence:theme`)
- Modify: `sheet/app/index.html` (a **Table** link in the header)
- Modify: `scripts/make-site.mjs:104` (copy `table.html` to `sheets/table.html`)

**Behaviour:**
- **Opening:** on load it calls `tableOpen`, then `tablePoll` every 1 s. It calls `tableKeep` every 30 s and `tableClose` on `pagehide`.
- **States** (the copy is fixed):
  - "Correspondence not detected"
  - "No Roll20 game open"
  - while `mod` is `unknown`: "Waiting for the Correspondence Mod…"
  - `missing`, after 15 s with no `hi`: "The Correspondence Mod isn't installed in this game. See Installing the Mod."
  - `denied`: "Only the game's GMs can see the Table."
  - no rows: "No synced characters yet."
- **Rows** (sorted by name, every value through `esc()`):
  - character name and player name;
  - health as 7 boxes, Willpower `wp/max`, Quintessence, Paradox;
  - "updated Ns ago";
  - "sheet open" or "sheet closed";
  - buttons **View**, **Ask to resend** and **Remove**. Remove asks to confirm inline, like the delete control in `index.html`.
- **View:** calls `tableGet` until it returns `done`, writes the result to `sessionStorage['correspondence:view:' + key]`, then opens `sheet.html?view=<key>` in a new tab.
- **Refresh:** re-sends `tableOpen`.

- [ ] **Step 1:** Add `app.js` checks: `table shows Mod missing state` and `table link in header`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run them. Expected: PASS.
- [ ] **Step 5:** Commit: `Add the GM Table page`.

### Task 7: End-to-end sync and docs

**Files:**
- Modify: `tests/e2e/server.js`:
  - Run `mod/correspondence.js` in a `vm` with a fake Roll20 API.
  - The mock editor accepts `?player=<id>&gm=0|1`.
  - On Send, lines starting with `!` go to `POST /api` (and aren't rendered).
  - The page long-polls `GET /inbox?player=<id>` and renders whispers as `<div class="message whisper"><span class="by">(From Correspondence):</span> …</div>`.
  - `?mod=0` disables the Mod for the "not installed" checks.
- Create: `tests/e2e/sync.js` (two Chrome instances, each with the extension: a player on `?player=p1&gm=0` and a GM on `?player=g1&gm=1`)
- Modify: `README.md`:
  - new "Table sync" and "Installing the Mod" sections;
  - "How it works" diagram adds the Mod;
  - "Known limits": needs Pro on the game's creator; Roll20 classic chat selectors; message length to confirm.
- Modify: `site/privacy.html` (open sheets are sent through Roll20 to the game's Correspondence Mod and its GMs, nowhere else), `site/index.html` (one "Play" bullet), `CHANGELOG.md`, `AGENTS.md` (the e2e list names `sync.js`)

- [ ] **Step 1:** Write `tests/e2e/sync.js` with these checks:
  - `player sheet says Synced to GM`
  - `GM table lists the player's character`
  - `damage on player sheet shows on GM table within 3 s`
  - `edit on player sheet shows in GM view within 6 s`
  - `no corr line visible in either chat`
  - `player opening Table sees GMs-only message`
  - `closing player sheet marks sheet closed`
  - `late GM sees stored character`
  - `escapes synced names` (character name `<img src=x onerror=alert(1)>`, rendered as text in the Table and the view)
  - `remove then next state brings the row back`
- [ ] **Step 2:** Run `node scripts/make-site.mjs && node tests/e2e/server.js & node tests/e2e/sync.js`. Expected: all pass.
- [ ] **Step 3:** Write the docs. Then run the full CI set from `AGENTS.md`, plus `node tests/e2e/run.js` and `node tests/e2e/app.js`. Expected: all pass.
- [ ] **Step 4:** Commit: `Test table sync end to end and document it`. Open the pull request. Under manual checks, list:
  - In a real Roll20 game whose creator has Pro, install the Mod and confirm the practical `!` message length with a 1000-character piece.
  - Sync two players, then arrive late as GM.
  - Confirm no `corr1` lines show in either chat or the archive.
  - Do all of this in Firefox and in Chrome.

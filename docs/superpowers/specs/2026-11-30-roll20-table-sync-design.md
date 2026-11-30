# Table sync: open sheets synced to the Roll20 game, visible to the GM

Status: draft for approval · 2026-11-30
Depends on: [Remove Claude artifact support](2026-11-30-remove-claude-artifacts-design.md), which lands first.

## Intent

During play, the GM needs to see every player's character in real time, including its current state (health, Willpower, Quintessence, Paradox), without asking players to read numbers out. Today each character lives only in its player's browser.

Syncing is **on by default with no extra step**. A character syncs to the Roll20 game whenever all three hold:

- the player is viewing its sheet in the sheet app,
- the extension is active (the popup's existing on/off switch),
- a live Roll20 game tab is connected.

A small **Correspondence Mod script**, installed once in the game, receives the sheets, stores them, and serves them only to the game's GMs. The GM sees a live Table of every synced character and can open each one as a full, view-only sheet.

## Goals

- There's no attach, detach or opt-in control. Opening a sheet while connected starts syncing, and closing it stops. The popup's switch is the only off switch.
- On connect (the sheet opens, or the Roll20 tab becomes connected), the sheet sends its full character. After that, changes reach the GM within a couple of seconds. That covers per-viewer state (health, current Willpower, Quintessence, Paradox) and edits (traits, XP spends, notes).
- Several open sheets, for example a GM running two NPCs, each sync their own character.
- The GM's sheet app has a **Table**. It has one row per synced character in the current game:
  - character name and Roll20 player name;
  - health, Willpower, Quintessence and Paradox;
  - time of the last update;
  - "sheet open" or "sheet closed".

  Clicking a row opens the full sheet, view-only.
- Because the Mod stores the latest copy of every character, the GM sees everyone at once, including a GM who arrives late, characters whose sheet is closed, and the game between sessions (whenever the GM has the Roll20 game open).
- GM toolbox, read-only:
  - **Refresh:** re-read everything the Mod holds.
  - **Ask player to resend:** per row. The Mod asks that player's extension to send the full sheet again.
  - **Remove from table:** per row. Deletes the Mod's stored copy.

## Non-goals (this version)

- GM-triggered rolls. Rolls are already public in chat.
- GM changes to a player's character or state.
- Token bars, Roll20 character journal entries, or any Roll20 object besides the Mod's own `state`.
- Players seeing each other's sheets.
- Portraits and tokens. Images are stripped before sending.
- Games without the Mod (no Pro). The sheets work as they do today. They just don't sync, and the sheet says why.

## Anti-goals

- **No server, accounts or analytics.** Data moves only through Roll20, between people in the same game.
- **Nothing visible in chat.** Players send `!` commands, which Roll20 never shows to anyone. Mod replies to the GM are hidden by the GM's extension and sent with `noarchive`.
- **The extension still never forwards page text into chat.** It builds every `!corr` line itself from structured data, and the payload is encoded so it can't carry Roll20 markup.
- **A player can't read anyone else's data or pose as the GM.** The Mod checks `playerIsGM(msg.playerid)` on every GM command. Players can only write entries keyed to their own `playerid`.

## Facts this rests on (Roll20 Mod docs)

- Chat messages starting with `!` have type `api` and are "not shown to anyone". Mod scripts receive them via `on('chat:message')` with the sender's `playerid` ([Mod:Chat](https://wiki.roll20.net/Mod:Chat)).
- `playerIsGM(playerid)` reports GM status ([Mod:Utility Functions](https://wiki.roll20.net/Mod:Utility_Functions)).
- `state` persists between sandbox runs, takes JSON only and isn't sent to players ([Mod:Objects](https://wiki.roll20.net/Mod:Objects)).
- `sendChat(as, text, null, {noarchive: true})` keeps a message out of the archive.
- Mods need Pro from the game's creator only. The creator or a GM installs them on the game's Mod Scripts page ([Mod:Use Guide](https://wiki.roll20.net/Mod:Use_Guide)). The sandbox runs only while someone is in the game.

## Constraints from the project

- Manifest V3 (Firefox 140+ and Chrome), plain files, no dependencies or build steps.
- `src/roll20.js` drives Roll20's chat box (`postToChat`) and watches the chat log. Its selectors are at the top of the file.
- `src/m20.js` strips a leading `/` or `!` from all page text. The new `!corr` builder is a separate, narrow path: the extension builds the command itself, and page text never becomes the command.
- `src/bridge.js` forwards an allow-list of message types (`ALLOWED`). New types go there and in `src/background.js`.
- Character files come from other people. Everything received is validated and escaped (`esc()`) before it reaches HTML. On the GM side, a synced character is untrusted input.
- Per-viewer state is `correspondence:<id>` in `localStorage`, and sheet-app characters are `correspondence:char:<id>` (`sheet/engine.html`, "Per-viewer state").
- `sheet/engine.html` stays a single self-contained file. It already has an edit mode (`E.on`).

## Approaches considered

1. **Mod script (chosen).** Messages are hidden from chat, senders are authenticated, GM status is checked by Roll20, and the Mod's storage gives late-arriving GMs and between-session viewing for free. Cost: the game's creator needs Pro, someone installs the script once, and the repo now ships a Mod script.
2. **Extension-to-extension whispers** (`/w gm` and `/w <player>`). Works without Pro, but whispers stay in the archive, "from the GM" can be forged so requests had to stay read-only, and a late GM depends on chat history. This was the previous draft. Dropped in favour of 1.
3. **Hosted relay** (for example Cloudflare). Rejected: it needs a server, breaks the privacy promise and needs sign-in.
4. **Writing to Roll20's Journal through undocumented page internals.** Rejected: it's fragile, and the Mod gets the same persistence through a documented API.

## Design

### Protocol

All lines are built by the extension or the Mod. There's one marker (`corr`) and a version (`1`).

- **Player to Mod:** `!corr1 <kind> <charId> <seq>/<total> <base64url piece>`
  - `sheet`: the full character and state. It's compressed (deflate-raw via the browser's built-in `CompressionStream`), base64url-encoded and split into numbered pieces.
  - `state`: per-viewer state only, a single line.
  - `bye`: the sheet closed.
- **GM to Mod:** `!corr1 gm list`, `!corr1 gm get <playerId> <charId>`, `!corr1 gm resend <playerId> <charId>`, `!corr1 gm remove <playerId> <charId>`. The Mod ignores every `gm` command whose sender isn't a GM.
- **Mod to GM:** a whisper to each GM sent with `noarchive`, carrying a fixed marker and encoded payload. The GM's extension hides these lines in its chat log and reassembles them.
  - The Mod pushes each `state` and each completed `sheet` to every subscribed GM (see the review decisions below) as it arrives, so the Table is live.
- **Mod to player (resend):** a whisper to that player sent with `noarchive`. The player's extension hides it and answers by sending its open sheet again.
- **Sizes**, measured on `sample.json` without images: 3.9 KB JSON → about 2.6 KB encoded, which is about 3 pieces of 1,000 characters. A long real character is about 6–8 pieces. A state line is about 90 characters.
- **Rates:**
  - `state` is coalesced to at most one line per second per character.
  - The full `sheet` is resent a few seconds after the last edit.
  - The Mod rate-limits each player and caps stored size per character and per player.

### Player side

- In the sheet app, once the extension's `hello` reports a sync-capable version, the open sheet sends its character (with images removed) and state to the extension through a new bridge message type. After that it sends each change.
- The background script keeps the latest copy from each open sheet frame in memory and forwards it to the Roll20 tab that `findRoll20Tab()` picks. That copy is what it uses to answer a Mod resend request. Copies are dropped when the frame goes away, and a `bye` is sent then.
- The sheet's status pill reports one of:
  - "Synced to GM";
  - "Roll20 open, but the Correspondence Mod isn't installed in this game" (no acknowledgement from the Mod within a timeout);
  - the existing connection messages.
- `!corr` lines are queued behind rolls, so they never interleave with a roll being read back.

### Mod script (`mod/correspondence.js`)

- Stores `state.Correspondence = { v: 1, chars: { [playerId]: { [charId]: { name, player, sheet, st, updated, open } } } }`. Pieces are reassembled in memory and committed to `state` only when a sheet is complete and valid JSON.
- On a player `sheet` or `state` message, it acknowledges the sender with a short hidden whisper sent with `noarchive` (the sheet uses this acknowledgement to say "Synced to GM"). Then it pushes the update to the GMs.
- Answers GM commands after checking `playerIsGM`.
- Plain Roll20 Mod JavaScript in one file, with a version constant and a short install note at the top.

### GM side

- The GM's Roll20 content script recognizes Mod lines, hides them, reassembles pieces, validates them against the shape of `sheet/character.schema.json` (types and lengths), and hands results to the background script. The background script keeps them in memory (or `storage.session`) for the Table to poll, the same way rolls are polled with `rollResult`.
- The sheet app's **Table** view sends `gm list` when it opens, then shows updates as they arrive. It also covers the empty states: "No Roll20 game open", "Mod not installed", "No synced characters yet". Rows have the per-row **Ask to resend** and **Remove** actions.
- A row opens the engine with that character in **view-only** mode:
  - edit can't be switched on;
  - Roll, Load and the combat console are unavailable;
  - the tracks show the synced state;
  - the GM's local per-viewer state is never read or written for a viewed character.
- The GM's own open sheets sync like anyone else's and appear in the Table.

### Decisions from the design review (author's calls)

- **Pushes go only to subscribed GMs.** A GM subscribes by opening the Table, which sends `gm list`. The subscription lasts while the Table keeps sending a keep-alive (about every 30 s) and ends on `gm bye` or on expiry. A GM without the extension, or with the Table closed, never receives sync whispers. Acknowledgements and resend requests to players carry the same marker, and only a player whose extension sent `!corr` gets them.
- **Mod lines are authenticated with a GM secret.** The Table generates a random secret per session and sends it in `!corr1 gm list <secret>`. Roll20 never shows `!` messages to anyone, so players can't read it. The Mod stamps every whisper to that GM with it. The GM's extension accepts and hides only lines that carry its secret, and ignores everything else (forged lines then just show as ordinary chat). Player-side acknowledgements work the same way: the sheet sends a per-session secret with its first `sheet`.
- **The Mod doesn't decompress.** A `sheet` message carries plain metadata (character name and id) with the compressed blob. The Mod checks that pieces are complete, well-formed base64url and within size caps, then stores the blob as is. The GM's extension does the full decode and schema-shape validation, and drops anything invalid.
- **Non-GMs get a clear answer.** The Table entry is always present in the sheet app. When a non-GM sends `gm list`, the Mod answers with a hidden, secret-stamped "not a GM" reply, and the Table says "Only the game's GMs can see the Table." Silence still means "Mod not installed".
- **"Remove from table" clears the stored copy until that character's next update.** It's meant for stale or abandoned characters. An open sheet that's still syncing will reappear. The Mod keeps no removal records.

## Versioning and docs

- Minor version (0.7.0, shared with the artifact removal if both land before a release), with a `CHANGELOG.md` entry.
- README gets three new sections:
  - **Table sync:** what syncs, when, and the Pro and Mod requirement;
  - **Installing the Mod:** paste `mod/correspondence.js` into the game's Mod Scripts page;
  - **Known limits.**
- The privacy page says that open sheets are sent through Roll20 to the game's Mod and GMs, and nowhere else.
- Sheets keep working with older extensions: sync starts only when the extension reports 0.7.0 or newer.

## Left to the builder

- Exact command spelling, piece size (confirm the practical `!` message length in a real game), debounce timings and Mod caps.
- How the view-only sheet is hosted: a query flag on the existing sheet page or an in-page render.
- Tests:
  - unit tests for encoding, splitting, reassembly and validation (`tests/` with `node --test`);
  - Mod logic tested in Node against a small fake of `on`, `sendChat`, `playerIsGM` and `state`;
  - e2e: a mock Roll20 that routes `!corr` lines to the fake Mod and Mod whispers to a second "GM" tab.
- Manual check in a real Pro game: install the Mod, sync from two players, and watch the Table live; then close a sheet; then arrive as GM late.

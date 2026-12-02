# Correspondence

*The Sphere of links between distant places — here, between your character sheet and the table.*

Correspondence is a browser extension for **Mage: The Ascension 20th Anniversary (M20)** players on **Roll20**. Click traits on your character sheet, press Roll, and the dice are rolled in your Roll20 game's chat. Each die is its own Roll20 roll, so everyone at the table sees real Roll20 dice. The successes, botches and damage come back to your sheet.

It comes with an **interactive character sheet** in the house style of the M20 sheets (parchment, gold and jewel tones), with four tabs: Traits, Magick, Combat and Story. Keep your characters in the **sheet app** at **https://azereki.github.io/m20-correspondence/sheets/**.

## Install

**Zen and Firefox (140+):** open the install page at **https://azereki.github.io/m20-correspondence/** and click Install. Updates arrive automatically.

**Chrome and Edge:** Correspondence is submitted to the Chrome Web Store as an unlisted extension and is in Google's review; the install page will link to it once it's approved. Until then, download `correspondence-chrome-<version>.zip` from the [latest release](https://github.com/azereki/m20-correspondence/releases/latest), unzip it, open `chrome://extensions` (or `edge://extensions`), turn on Developer mode, and choose **Load unpacked**.

Then reload your Roll20 game tab and your sheet. The sheet's status pill should say **Connected to Roll20**; the extension's popup has a **Send a test line** button and shows the version you have.

**Updating:** Zen and Firefox update on their own within a day (or `about:addons` → gear → **Check for Updates**). Chrome Web Store installs update after Google approves each release. Unpacked installs need the new package. Sheets show an **Update** notice when a newer version is out, and the [install page](https://azereki.github.io/m20-correspondence/#update) has the details.

## The character sheet

A character is one JSON file. The format is [`sheet/character.schema.json`](sheet/character.schema.json); [`sheet/characters/sample.json`](sheet/characters/sample.json) is a complete sample (Ada Wren, a Verbena).

**The sheet app** (https://azereki.github.io/m20-correspondence/sheets/)

- **Add a character:** start from the sample, open or drop a `.json` file, paste one, or add one from a link (a GitHub Gist's Raw link works). A link like `…/sheets/?import=<url>` offers that character to whoever opens it.
- **Make one with any AI:** **Copy the prompt** gives you instructions plus the sample. Paste them into Claude, ChatGPT, Grok or Gemini with your existing sheet, PDF or a photo of your paper sheet, then paste the JSON it returns back into the app. Coding agents can follow [`AGENTS.md`](AGENTS.md) in this repository.
- **Edit:** click dots to set ratings and text to change it. Rotes, Wonders, weapons, maneuvers, dice pools, merits, flaws, specialties, Backgrounds and extra Abilities each get edit (✎), remove (✕) and **+ Add** buttons with a small form; dice pools are checked against the sheet's trait names. Lists such as Practices and gear are edited one item per line. **Edit data…** opens the whole character as JSON.
- **Experience:** with **Spend XP** on, raising a trait charges the M20 chart and logs the purchase: new Ability 3, new Sphere 10, Knowledges ×1, Talents and Skills ×2, Attributes ×4, the Tradition specialty (affinity) Sphere ×7, other Spheres ×8, Arete ×8, Willpower ×1 (all × the current rating). Backgrounds aren't on the chart, so they change without XP. Lowering a trait right after a purchase refunds it. A character file can override the costs with `xpCosts` for house rules.
- **On every sheet:** **⤓ JSON** shows the character file to copy or download, and **Characters** switches between the characters in this browser.
- **Export:** **Download** saves the character file (keep a backup: characters live in this browser only).

**Building a sheet by hand**

1. Copy `sheet/characters/sample.json` and fill in your character. Every section is optional except `id` and `name`.
2. Build it: `node sheet/build.mjs path/to/your-character.json` → `sheet/dist/<id>.html`. The result is a standalone page that opens in a browser on its own (it doesn't connect to Roll20).

Characters you keep in `sheet/characters/private/` stay out of git.

**What's on it**

- **Traits:** Attributes, Abilities with named specialties, Other Traits, saved dice pools, Merits & Flaws.
- **Magick:** Spheres with affinity, Arete, Willpower and Quintessence/Paradox tracks, Backgrounds, Resonance, Focus (Paradigm, Practices, Instruments), Rotes and Wonders.
- **Combat:** Health with wound penalties, initiative and soak, weapons (attack and damage), armor, maneuvers.
- **Story:** portrait and tabletop token, description, Awakening, Goals, Seekings and Quiets, expanded Backgrounds, possessions, chantry, experience log.

Health, current Willpower, Quintessence and Paradox are kept per viewer in the browser. In the sheet app, uploaded portraits and tokens are saved with the character; on a shared sheet they are kept per viewer. To put a portrait or token on the shared sheet, set `portrait` / `token` in the JSON to an image URL or a `data:` URI. The token maker crops the portrait into a round, gold-ringed 280 px token you can right-click and save for Roll20.

**Temporary buffs**

Open **Characters → Temporary buffs** to set an increase and optional source on an Attribute, Ability, or custom Ability. Enter the total increase agreed with your Storyteller. The Traits tab lists active buffs and has a **Manage buffs** button. Solid circles are permanent dots and dashed squares are temporary dots. Effective ratings stop at 10. Edit mode shows permanent dots for XP purchases. Buffs add dice. The permanent Ability rating determines the untrained Skill difficulty and Knowledge warning.

Buffs are saved per character ID, viewer, browser profile and site. They survive refreshes, browser restarts and switching characters. The sheet app and standalone sheets use the same rule. JSON, HTML and library exports carry permanent character data. Importing the same ID on the same site keeps that viewer's local buffs. A new ID, browser profile or site starts with none. A sandbox that blocks storage can keep changes only until the sheet closes. Removing a buff restores the permanent contribution. Roll20 chat records the dice and temporary contribution used when rolling. In a combat plan, suggested pools update while declared allocations and submitted rolls keep their values.

**Themes**

Four looks are built in. **20th Anniversary** (navy and gold on parchment) and **35th Anniversary** (near-white page in a black-and-gold frame on purple silk, with purple panels) follow the design system. **Modern Tarot** (bone-white card in a thin black frame, violet and gold, Marcellus and Jost) and **Awakened** (frameless rounded cards on slate, Fraunces and Atkinson Hyperlegible) are easier to read, especially in a narrow window next to Roll20: larger labels, no italics, and text contrast of at least 4.5:1. Each has a day and a night version. Anyone viewing a sheet picks from the **Theme** button in the masthead; the choice is saved in their browser and applies to every Correspondence sheet and to the character library. **Auto** follows the viewer's system setting.

To set the default a character's sheet opens with, add `"theme": { "edition": "35th", "mode": "auto" }` to the JSON (`edition` is `20th`, `35th`, `tarot` or `awakened`; `mode` is `auto`, `light` or `dark`). A viewer's own choice still wins.

**Rolling**

Click an Attribute and an Ability (or **Load** a pool, weapon, maneuver or rote, or click **Arete**). On the Combat tab, **Combat actions** opens a maneuver and weapon reference; Load selects the action’s traits and fixed modifiers. Actions requiring a missing trait are disabled. Multiple Shots and Two Weapons must be resolved manually. The roll tray at the bottom shows the pool and lets you set difficulty, Specialty, Willpower, Quintessence and whether the roll goes to the GM only.

If Roll20 is in a background tab, the browser may hold the roll back until you look at that tab. The sheet says so and waits (up to 10 minutes), and the result arrives when you switch to Roll20. Keeping Roll20 in its own window avoids the wait. If a roll does fail, the sheet offers the same roll as a chat command to paste by hand; check the Roll20 chat first, since the roll may already be there.

### Spending Quintessence and Willpower

On a magick roll, use the **Quintessence** stepper to select up to three available points. The preview shows difficulty before and after the spend, including the ±3 net modifier cap and the 3–10 difficulty bounds. The separate difficulty modifier costs nothing. For a pool or magick roll, select **Willpower +1** to spend one current point for an uncancellable success. Combat attacks and defenses offer the same choice per action.

The sheet reserves the selected points when you submit. A confirmed result, including a failure or botch, deducts the submitted cost and shows a receipt. You can still edit the tracks. If you correct a reserved resource, review the cost after the result and choose whether to deduct from the corrected balance or keep your correction. Keeping a correction still pays any unedited resource in that roll.

Balances, the latest receipt and one outstanding spend are kept together per character, site and browser profile. Existing viewer balances initialize the record. These values stay outside character exports. On returning to a character the sheet can collect a saved tray ticket from the original Roll20 tab. Combat tickets use **Check result** in the combat console. If a result cannot be retrieved, check chat, then record or dismiss the spend. Copying a fallback command costs nothing. The sheet never resends the roll. A sandbox that blocks browser storage keeps this bookkeeping only while the page is open.

## Magic console

On the Magick tab, **Magic** opens an opt-in Mage 2e console for preparing and rolling Effects, extended casting and rituals. Choose the actual Sphere ranks, classification, foci and modifiers; review the calculation and resource costs before rolling. **Countermagick** opens a Storyteller-configured setup for its five methods. Released Effects can be recorded and used to open the temporary-buff editor.

The console preserves each roll, resource spending and raw dice, and asks for rulings where the table’s 2e rules are unresolved. Paradox is recorded only after confirmation. Active casting state and history are local to this browser and site, not character exports. The Magic console requires an extension that advertises its 2e capability; with an older extension, use the manual command and reconcile the result after checking chat. Ordinary tray rolls continue to use M20. See [Magic console notes](docs/magic-console.md) for rulings, recovery and track overflow.

## Combat console

On the Combat tab, **Combat** opens commands for attacks, defenses, reloads, weapons, initiative and other actions. **Prepare single action** uses the full pool after wounds; **Add to plan** lets you allocate a shared budget. The lowest ordinary action pool, minus wounds once, suggests the budget. Over-budget allocations warn but remain rollable. Separate allowances use their full pool after wounds with an optional adjustment.

Review each action’s actual dice, difficulty, timing and ammunition cost before rolling. Specialties are opt-in. The console suggests weapon difficulty plus the maneuver’s difficulty modifier, and lets you edit the final value. Accuracy modifiers remain advisory; allocations are not changed automatically. Legacy custom maneuver difficulties remain absolute values, clearly labeled; new custom maneuvers can use an explicit relative modifier. **Reference** retains the original picker behavior. Damage and soak are separate from the shared budget; initiative does not update Roll20’s tracker in this version.

**Weapons** edits saved defaults and optional ammunition. Missing ammunition is untracked. Planning spends nothing; firing spends rounds even on a miss, and **Complete reload** transfers available reserve rounds up to capacity. Set the ammunition cost explicitly for each tracked attack. If delivery is uncertain, check Roll20 chat and confirm whether it happened; never automatically reroll.

Plans and results stay in this browser, separate from character exports. Only one same-site view can control combat for a character at a time. In shared sheets, weapon changes are local to that viewer; use **Export current ammunition** to carry them into a character file. A browser that blocks storage uses session-only state with a warning. Other browsers and origins do not synchronize. The console requires extension 0.6.0 or newer; existing sheet rolls remain available with older extensions.

See [combat console notes](docs/combat-console.md) for state handling and test commands.

## Table sync

While you play, the GM can see every player's character, live, on the **Table** in the sheet app (**https://azereki.github.io/m20-correspondence/sheets/table.html**, or **Table** at the top of the library).

There's nothing to switch on. A character syncs to your Roll20 game whenever its sheet is open in the sheet app, Correspondence is switched on, and the game is open in another tab. The sheet's status pill then says **Synced to GM**. Close the sheet and it stops; the popup's on/off switch turns syncing off along with everything else. Portraits and tokens stay in your browser.

The Table shows one row per synced character: its name and player, health, Willpower, Quintessence and Paradox, when it last changed, and whether its sheet is open. Changes to the tracks show within a couple of seconds, and edits (traits, experience, notes) a few seconds after the player stops typing. **View** opens the full sheet, read-only, and keeps it up to date. **Ask to resend** asks the player's sheet to send itself again, and **Remove** clears the stored copy (an open sheet comes back with its next change).

The game keeps the latest copy of each character, so a GM who opens the Table late, or between sessions, still sees everyone, including sheets that are closed. Only the game's GMs can see the Table; a player who opens it is told so. With Correspondence installed, sync lines stay out of the game's chat. A co-GM without the extension, or with an older version that lacks Table sync, sees the Mod's encoded `/w gm` lines in chat while another GM has the Table open.

Table sync needs the **Correspondence Mod** in the game. Without it, sheets work as before and the pill says **Correspondence Mod not installed in this game**.

## Installing the Mod

Mods need a Roll20 **Pro** subscription on the account that created the game (players and other GMs don't need one). The game's creator does this once per game:

1. Open [`mod/correspondence.js`](mod/correspondence.js) and copy the whole file.
2. In Roll20, open the game's page, then **Settings → Mod (API) Scripts**.
3. Choose **New Script**, name it `Correspondence`, paste the file, and click **Save Script**.

That's all; there's nothing to configure. When a new version of the Mod comes out, paste it over the old one the same way.

## Dice rules

| Roll | Rules |
|---|---|
| Pool and magick | Each die at or above difficulty succeeds; each 1 cancels one; no successes plus a 1 is a botch (1s cancelling successes is a plain failure). Specialty: 10s count twice. Willpower: +1 success that 1s cannot cancel, so no botch. Wound penalties apply. |
| Magick difficulty | Highest Sphere +3 (coincidental) or +4 (vulgar). Modifiers and Quintessence (−1 per point, up to −3) net to ±3; difficulty stays within 3–10. |
| Damage and soak | 1s do not cancel and the roll cannot botch. Damage can add extra dice from attack successes. Soak is Stamina + armor. |
| Initiative | Dexterity + Wits (minus wound penalties) plus one die. |
| Untrained | A zero Skill adds +1 difficulty; a zero Knowledge is flagged. |

These are paraphrases of M20 from memory. If your book or table says otherwise, the logic is in `src/m20.js`.

## How it works

```
sheet (the sheet app)                                Roll20 game tab
  window.postMessage ──► src/bridge.js ──► src/background.js ──► src/roll20.js
                                                                   types into chat, sends,
                                                                   reads the dice back
                                                                        │  !corr1 lines   ▲ whispers
                                                                        ▼                 │
                                                              Correspondence Mod (mod/correspondence.js)
                                                              in the Roll20 game: stores synced sheets
```

Table sync uses the same path. The sheet hands its character to the extension, which posts it as `!corr1` command lines; Roll20 shows `!` commands to nobody and passes them to the Mod. The Mod answers with whispers that start with `corr1` and a secret only that browser knows (to the GMs with `/w gm`, kept out of the chat archive). The extension hides those whispers and hands them to the Table or the sheet.

The extension never forwards chat text from a page. It builds every Roll20 command itself from a structured request and strips Roll20 markup (`[[ ]]`, `{{ }}`, `@{}`, `%{}`, `#macro`, `?{}`, leading `/` or `!`), so a page cannot run API commands or macros through it. Each roll carries a short random tag in its tooltip, so the extension never confuses it with older rolls Roll20 redraws.

**Using it from your own sheet**

```js
window.postMessage({ source: 'correspondence:sheet', type: 'hello' }, '*');
window.postMessage({ source: 'correspondence:sheet', id: 'q1', type: 'roll', request: {
  type: 'pool',            // pool | magick | damage | soak | initiative
  character: 'Ada Wren', label: 'Intelligence + Medicine',
  pool: 7, difficulty: 6, specialty: true, willpower: false, whisper: false, note: '',
  rating: 0                // initiative only
}}, '*');
window.addEventListener('message', (ev) => {
  const d = ev.data;
  if (d && d.source === 'correspondence:ext' && d.type === 'response' && d.id === 'q1') {
    // d.ok, d.error, d.result = { dice, successes, botch, outcome, text, total, meta }
  }
});
```

Other request types: `status` and `emote` (`{ text, whisper }`). The `hello` answer carries the extension's `version` and its `features` (a list such as `sync`), and `status` answers with `connected`, `hidden` (the Roll20 tab is in the background), `version`, `latest` and `updateAvailable`.

From 0.4.0, a sheet can instead send `rollStart` (same request as `roll`), which answers at once with `{ rollId, tab, hidden }`, then poll `rollResult` with `{ rollId, tab }` until it answers `state: 'done'` (with `result`) or an error. A roll can then wait for a background Roll20 tab without a message held open. The bundled sheet does this whenever the extension is 0.4.0 or newer.

## Development

```
node --test tests/m20.test.js          # dice rules, parsing, sanitizer
node --test tests/sync.test.js         # table sync protocol (src/sync.js)
node --test tests/mod.test.js          # Roll20 Mod script (mod/correspondence.js)
node --test tests/background.test.js   # table sync routing in the service worker (src/background.js)
node --test tests/roll20-sync.test.js  # table sync in the Roll20 content script (src/roll20.js)
node --test tests/issue-check.test.mjs  # issue standard checker (scripts/issue-check.mjs)
node --test tests/changelog.test.mjs   # changelog fragments and release assembly
node --test tests/tracks.test.mjs      # which files are the extension and which the site
node scripts/changelog.mjs check       # Common Changelog format, version entry and changes/ fragments
node sheet/build.mjs                   # build every sheet in sheet/characters
node scripts/make-site.mjs             # build the Pages site and sheet app into site-dist/
npx web-ext lint --self-hosted         # Firefox checks
```

`tests/e2e/` loads the unpacked extension into headless Chrome, maps `app.roll20.net` and `azereki.github.io` to a mock server, and clicks real rolls on a built sheet served from the mocked sheet-app host (`run.js`; its numeric checks expect the maintainer's private test character). `app.js` does the same for the sheet app, with `azereki.github.io` served from `site-dist/` (library, import and `#add=` links, rolling, a Roll20 tab held in the background, editing with experience costs, the list forms, JSON export, update notices, the combat action picker, escaping). `sync.js` runs Table sync in two Chrome instances, a player and a GM, against a mock game that runs the real Mod in a `vm` (live tracks and edits, viewing, removing, closing, a late GM, escaping, and no sync lines left in chat). `themes.js` opens a built sheet straight from disk (no server or extension) and checks the theme menu, that 20th and 35th Anniversary still match `origin/main` pixel for pixel, and the fonts, label sizes, lack of italics and text contrast of Modern Tarot and Awakened in every light mode, on the sheet and on the character library (pass the library baseline as a third argument). They need `npm i puppeteer-core`, Chrome for Testing (`CHROME=/path/to/chrome`) and a self-signed cert:

```
openssl req -x509 -newkey rsa:2048 -nodes -keyout tests/e2e/key.pem -out tests/e2e/cert.pem -days 2 -subj "/CN=test"
node scripts/make-site.mjs
node tests/e2e/server.js sheet/dist/<character>.html &
node tests/e2e/run.js
node tests/e2e/app.js
node tests/e2e/sync.js
git show origin/main:sheet/dist/sample-ada-wren.html > "$TMP/baseline.html"
git show origin/main:sheet/app/index.html > "$TMP/baseline-library.html"
node tests/e2e/themes.js sheet/dist/sample-ada-wren.html "$TMP/baseline.html" "$TMP/baseline-library.html"
```

To load your working copy: Zen/Firefox → `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → `manifest.json`; Chrome → **Load unpacked**.

## Two tracks: extension and site

Every change is in one of two tracks, or in neither. [`scripts/tracks.mjs`](scripts/tracks.mjs) holds the split, and the **Pull request tracks** workflow labels each pull request `extension`, `site`, both or neither.

| | Extension | Site |
|---|---|---|
| Files | `manifest.json`, `src/` (Roll20 dice rules, bridge, background), `popup.*`, `icons/`, `web-ext-config.cjs` | `site/`, `sheet/` (sheet app, sheet engine, characters), `scripts/make-site.mjs` |
| Reaches players | In the next release: Prepare release, then Release, which signs with Mozilla and submits to the Chrome Web Store | As soon as it merges: **Deploy site** rebuilds GitHub Pages |
| Fragment | `changes/<branch-name>.md`, folded into `CHANGELOG.md` by the release | `changes/site/<branch-name>.md`, shown on the changelog page once it merges |
| Version | Raises `manifest.json`'s version (maintainer only, when releasing) | None |

Tests, docs, CI and release tooling are in neither track and need no fragment. A pull request that touches both tracks needs both fragments; its site part goes live on merge and its extension part waits for the release.

## Versioning and changelog

Versions follow [Semantic Versioning](https://semver.org/). While the project is 0.x:

- **Patch** (0.1.0 → 0.1.1): the default for every release, including fixes, tweaks and small features.
- **Minor** (0.1.x → 0.2.0): only when the maintainer decides a release is significant, such as a protocol change or a major new part of the sheet.

The version is the extension's. Only the maintainer picks it, when cutting a release. Pull requests never change it.

[`CHANGELOG.md`](CHANGELOG.md) follows [Common Changelog](https://common-changelog.org/): newest release first, headings `## [X.Y.Z] - YYYY-MM-DD`, change groups `Changed`, `Added`, `Removed`, `Fixed` in that order, one imperative line per change, and a link to the GitHub release at the bottom of each release. There is no "Unreleased" section.

Nobody writes entries by hand. Each pull request adds a fragment for each track it touches, with its lines and no version ([`changes/README.md`](changes/README.md)). Fragments never conflict, however many pull requests are open. The **Changelog entry** check fails a pull request that changes the version or edits `CHANGELOG.md`, and one that touches a track without its fragment unless it is labelled `no-changelog`. Cutting a release folds every extension fragment into one entry; site fragments stay in `changes/site/`.

`CHANGELOG.md` is the only source of the extension's release notes: the GitHub release text, the install page's "What's new" and the Extension half of the site's [changelog page](https://azereki.github.io/m20-correspondence/changelog.html). The page's Site and sheets half comes from `changes/site/`, dated by when each fragment merged. The **Deploy site** workflow redeploys the site whenever either changes on `main`, so the page never falls behind.

`node scripts/changelog.mjs check` enforces the format, lints the fragments, and requires the version in `manifest.json` to be the newest entry. CI runs it on every push and pull request, and the release workflow refuses to publish without an entry.

## Releasing

1. Run the [Prepare release workflow](.github/workflows/prepare-release.yml) (Actions → Prepare release → Run workflow). It folds `changes/` into a new `CHANGELOG.md` entry, raises `version` in `manifest.json` by the bump you pick (patch by default), and opens a "Release X.Y.Z" pull request. Locally, `node scripts/changelog.mjs release --bump patch` does the same; add `--dry-run` to preview the entry.
2. Merge that pull request (`main` only takes changes through pull requests whose **check** passes).
3. Use **Run workflow** on the [Release workflow](.github/workflows/release.yml), or push a tag such as `v0.4.1`.

For Prepare release to open the pull request itself, allow it in Settings → Actions → General → "Allow GitHub Actions to create and approve pull requests". Otherwise it pushes the branch and links to open the pull request by hand.

The workflow runs the checks, signs the build privately with Mozilla, publishes a GitHub release with the Firefox `.xpi` and the Chrome zip, and then has Deploy site update the install page, the [changelog page](https://azereki.github.io/m20-correspondence/changelog.html), `version.json` and `updates.json` on GitHub Pages. The release notes and the install page's "What's new" cover this version plus any earlier versions that never got a release of their own.

Site and sheet changes don't need a release: the **Deploy site** workflow ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)) runs when they land on `main`, and you can also run it by hand. It builds the site and sheets from `main` around the latest GitHub release of the add-on, so it never waits on an extension version that hasn't been released yet, and it leaves that version's changelog entry off the site until it is.

The Release workflow needs two repository secrets, `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`, from addons.mozilla.org → Developer Hub → Manage API Keys, and GitHub Pages set to deploy from **GitHub Actions**. Once the Chrome Web Store secrets are added ([docs/chrome-web-store.md](docs/chrome-web-store.md)), it also uploads the Chrome package and submits it for review.

## Known limits

- Built against Roll20's classic chat (`#textchat-input`, `.inlinerollresult` tooltips) and confirmed in a live game in Zen. If Roll20 changes its chat markup, update the selectors at the top of `src/roll20.js`.
- Works with sheets in the sheet app (`azereki.github.io/m20-correspondence`) only.
- One roll at a time. Browsers hold back background tabs, so a Roll20 tab in the background can delay a roll until you look at it.
- The sheet app keeps characters in one browser's storage. Download them to back them up or to move them.
- Table sync needs the Correspondence Mod in the game, and Mods need Roll20 Pro on the game creator's account.
- Table sync reads the Mod's whispers from Roll20's classic chat, with the same selectors as rolling.
- Sheets are sent in pieces of up to 1,000 characters. How long a `!` command Roll20 accepts in a real game is still to be confirmed.
- The Mod answers a player by Roll20 display name. A display name containing a double quote, or one that matches a character's name, can stop the **Synced to GM** confirmation from arriving; the sheet still syncs.
- Sync starts a few seconds after the Roll20 tab loads, once Roll20 has finished replaying earlier chat.
- Experience costs and dice rules follow the M20 core book as summarised here; house rules can change experience costs with `xpCosts`.

## Credits

Unofficial fan tool. *Mage: The Ascension* is a trademark of Paradox Interactive; Roll20 is a trademark of Roll20, Inc. Neither is affiliated with this project. The sheet uses its own CSS recreation of the M20 look with Google Fonts (Cinzel, EB Garamond, Grenze Gotisch) and ships no official artwork, logos or fonts. MIT licensed.

# Correspondence

*The Sphere of links between distant places — here, between your character sheet and the table.*

Correspondence is a browser extension for **Mage: The Ascension 20th Anniversary (M20)** players on **Roll20**. Click traits on your character sheet, press Roll, and the dice are rolled in your Roll20 game's chat. Each die is its own Roll20 roll, so everyone at the table sees real Roll20 dice. The successes, botches and damage come back to your sheet.

It comes with an **interactive character sheet** in the house style of the M20 sheets (parchment, gold and jewel tones), with four tabs: Traits, Magick, Combat and Story. Keep your characters in the **sheet app** at **https://azereki.github.io/m20-correspondence/sheets/**, or publish a sheet as a Claude artifact to share it.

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
- **On every sheet:** **⤓ JSON** shows the character file to copy or download, and **Characters** switches between the characters in this browser. On a sheet published as a Claude artifact, **Characters** offers to add that character to the sheet app in one click.
- **Export:** **Download** saves the character file (keep a backup: characters live in this browser only). **For Claude** saves a single-page sheet you can publish as a Claude artifact and share with your Storyteller. On a published artifact, **⤓ JSON → Download .json** needs the artifact's downloads permission; ask Claude to turn it on when you publish, or use **Copy**.

**Building a sheet by hand**

1. Copy `sheet/characters/sample.json` and fill in your character. Every section is optional except `id` and `name`.
2. Build it: `node sheet/build.mjs path/to/your-character.json` → `sheet/dist/<id>.html`. The page works on its own and can be published as a Claude artifact.

Characters you keep in `sheet/characters/private/` stay out of git.

**What's on it**

- **Traits:** Attributes, Abilities with named specialties, Other Traits, saved dice pools, Merits & Flaws.
- **Magick:** Spheres with affinity, Arete, Willpower and Quintessence/Paradox tracks, Backgrounds, Resonance, Focus (Paradigm, Practices, Instruments), Rotes and Wonders.
- **Combat:** Health with wound penalties, initiative and soak, weapons (attack and damage), armor, maneuvers.
- **Story:** portrait and tabletop token, description, Awakening, Goals, Seekings and Quiets, expanded Backgrounds, possessions, chantry, experience log.

Health, current Willpower, Quintessence and Paradox are kept per viewer in the browser. In the sheet app, uploaded portraits and tokens are saved with the character; on a shared sheet they are kept per viewer. To put a portrait or token on the shared sheet, set `portrait` / `token` in the JSON to an image file published alongside the page, or a `data:` URI. The token maker crops the portrait into a round, gold-ringed 280 px token you can right-click and save for Roll20.

**Themes**

Open **Characters → Temporary buffs** to set an increase and optional source on an Attribute, Ability, or custom Ability. Enter the total increase agreed with your Storyteller. The Traits tab lists active buffs and has a **Manage buffs** button. Solid circles are permanent dots and dashed squares are temporary dots. Effective ratings stop at 10. Edit mode shows permanent dots for XP purchases.

Buffs are saved per character ID, viewer, browser profile and site. They survive refreshes, browser restarts and switching characters. The sheet app and standalone sheets use the same rule. JSON, HTML and library exports carry permanent character data. Importing the same ID on the same site keeps that viewer's local buffs. A new ID, browser profile or site starts with none. A sandbox that blocks storage can keep changes only until the sheet closes. Removing a buff restores the permanent contribution. Roll20 chat records the dice and temporary contribution used when rolling. In a combat plan, suggested pools update while declared allocations and submitted rolls keep their values.

Four looks are built in. **20th Anniversary** (navy and gold on parchment) and **35th Anniversary** (near-white page in a black-and-gold frame on purple silk, with purple panels) follow the design system. **Modern Tarot** (bone-white card in a thin black frame, violet and gold, Marcellus and Jost) and **Awakened** (frameless rounded cards on slate, Fraunces and Atkinson Hyperlegible) are easier to read, especially in a narrow window next to Roll20: larger labels, no italics, and text contrast of at least 4.5:1. Each has a day and a night version. Anyone viewing a sheet picks from the **Theme** button in the masthead; the choice is saved in their browser and applies to every Correspondence sheet and to the character library. **Auto** follows the viewer's system setting.

To set the default a character's sheet opens with, add `"theme": { "edition": "35th", "mode": "auto" }` to the JSON (`edition` is `20th`, `35th`, `tarot` or `awakened`; `mode` is `auto`, `light` or `dark`). A viewer's own choice still wins.

**Rolling**

Click an Attribute and an Ability (or **Load** a pool, weapon, maneuver or rote, or click **Arete**). On the Combat tab, **Combat actions** opens a maneuver and weapon reference; Load selects the action’s traits and fixed modifiers. Actions requiring a missing trait are disabled. Multiple Shots and Two Weapons must be resolved manually. The roll tray at the bottom shows the pool and lets you set difficulty, Specialty, Willpower, Quintessence and whether the roll goes to the GM only.

If Roll20 is in a background tab, the browser may hold the roll back until you look at that tab. The sheet says so and waits (up to 10 minutes), and the result arrives when you switch to Roll20. Keeping Roll20 in its own window avoids the wait. If a roll does fail, the sheet offers the same roll as a chat command to paste by hand; check the Roll20 chat first, since the roll may already be there.

### Spending Quintessence and Willpower

On a magick roll, use the **Quintessence** stepper to select up to three available points. The preview shows difficulty before and after the spend, including the ±3 net modifier cap and the 3–10 difficulty bounds. The separate difficulty modifier costs nothing. For a pool or magick roll, select **Willpower +1** to spend one current point for an uncancellable success. Combat attacks and defenses offer the same choice per action.

The sheet reserves the selected points when you submit. A confirmed result, including a failure or botch, deducts the submitted cost and shows a receipt. You can still edit the tracks. If you correct a reserved resource, review the cost after the result and choose whether to deduct from the corrected balance or keep your correction. Keeping a correction still pays any unedited resource in that roll.

Balances, the latest receipt and one outstanding spend are kept together per character, site and browser profile. Existing viewer balances initialize the record. These values stay outside character exports. On returning to a character the sheet can collect a saved tray ticket from the original Roll20 tab. Combat tickets use **Check result** in the combat console. If a result cannot be retrieved, check chat, then record or dismiss the spend. Copying a fallback command costs nothing. The sheet never resends the roll. A sandbox that blocks browser storage keeps this bookkeeping only while the page is open.

## Combat console

On the Combat tab, **Combat** opens commands for attacks, defenses, reloads, weapons, initiative and other actions. **Prepare single action** uses the full pool after wounds; **Add to plan** lets you allocate a shared budget. The lowest ordinary action pool, minus wounds once, suggests the budget. Over-budget allocations warn but remain rollable. Separate allowances use their full pool after wounds with an optional adjustment.

Review each action’s actual dice, difficulty, timing and ammunition cost before rolling. Specialties are opt-in. The console suggests weapon difficulty plus the maneuver’s difficulty modifier, and lets you edit the final value. Accuracy modifiers remain advisory; allocations are not changed automatically. Legacy custom maneuver difficulties remain absolute values, clearly labeled; new custom maneuvers can use an explicit relative modifier. **Reference** retains the original picker behavior. Damage and soak are separate from the shared budget; initiative does not update Roll20’s tracker in this version.

**Weapons** edits saved defaults and optional ammunition. Missing ammunition is untracked. Planning spends nothing; firing spends rounds even on a miss, and **Complete reload** transfers available reserve rounds up to capacity. Set the ammunition cost explicitly for each tracked attack. If delivery is uncertain, check Roll20 chat and confirm whether it happened; never automatically reroll.

Plans and results stay in this browser, separate from character exports. Only one same-site view can control combat for a character at a time. In shared sheets, weapon changes are local to that viewer; use **Export current ammunition** to carry them into a character file. A sandbox that blocks storage uses session-only state with a warning. Other browsers and origins do not synchronize. The console requires extension 0.6.0 or newer; existing sheet rolls remain available with older extensions.

See [combat console notes](docs/combat-console.md) for state handling and test commands.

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
sheet (sheet app, or a Claude artifact frame)       Roll20 game tab
  window.postMessage ──► src/bridge.js ──► src/background.js ──► src/roll20.js
                                                                   types into chat, sends,
                                                                   reads the dice back
```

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

Other request types: `status` and `emote` (`{ text, whisper }`). The `hello` answer carries the extension's `version`, and `status` answers with `connected`, `hidden` (the Roll20 tab is in the background), `version`, `latest` and `updateAvailable`.

From 0.4.0, a sheet can instead send `rollStart` (same request as `roll`), which answers at once with `{ rollId, tab, hidden }`, then poll `rollResult` with `{ rollId, tab }` until it answers `state: 'done'` (with `result`) or an error. A roll can then wait for a background Roll20 tab without a message held open. The bundled sheet does this whenever the extension is 0.4.0 or newer.

## Development

```
node --test tests/m20.test.js          # dice rules, parsing, sanitizer
node --test tests/issue-check.test.mjs  # issue standard checker (scripts/issue-check.mjs)
node --test tests/changelog.test.mjs   # changelog fragments and release assembly
node scripts/changelog.mjs check       # Common Changelog format, version entry and changes/ fragments
node sheet/build.mjs                   # build every sheet in sheet/characters
node scripts/make-site.mjs             # build the Pages site and sheet app into site-dist/
npx web-ext lint --self-hosted         # Firefox checks
```

`tests/e2e/` loads the unpacked extension into headless Chrome, maps `app.roll20.net`, `claude.ai` and `*.frame.claudeusercontent.com` to a mock server, and clicks real rolls through a sandboxed frame (`run.js`, 33 checks). `app.js` does the same for the sheet app, with `azereki.github.io` served from `site-dist/` (68 checks: library, import and `#add=` links, rolling, a Roll20 tab held in the background, editing with experience costs, the list forms, JSON export, update notices, the combat action picker, escaping). `themes.js` opens a built sheet straight from disk (no server or extension) and checks the theme menu, that 20th and 35th Anniversary still match `origin/main` pixel for pixel, and the fonts, label sizes, lack of italics and text contrast of Modern Tarot and Awakened in every light mode, on the sheet and on the character library (pass the library baseline as a third argument). They need `npm i puppeteer-core`, Chrome for Testing (`CHROME=/path/to/chrome`) and a self-signed cert:

```
openssl req -x509 -newkey rsa:2048 -nodes -keyout tests/e2e/key.pem -out tests/e2e/cert.pem -days 2 -subj "/CN=test"
node scripts/make-site.mjs
node tests/e2e/server.js sheet/dist/<character>.html &
node tests/e2e/run.js
node tests/e2e/app.js
git show origin/main:sheet/dist/sample-ada-wren.html > "$TMP/baseline.html"
git show origin/main:sheet/app/index.html > "$TMP/baseline-library.html"
node tests/e2e/themes.js sheet/dist/sample-ada-wren.html "$TMP/baseline.html" "$TMP/baseline-library.html"
```

To load your working copy: Zen/Firefox → `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → `manifest.json`; Chrome → **Load unpacked**.

## Versioning and changelog

Versions follow [Semantic Versioning](https://semver.org/). While the project is 0.x:

- **Patch** (0.1.0 → 0.1.1): the default for every release, including fixes, tweaks and small features.
- **Minor** (0.1.x → 0.2.0): only when the maintainer decides a release is significant, such as a protocol change or a major new part of the sheet.

Only the maintainer picks the version, when cutting a release. Pull requests never change it.

[`CHANGELOG.md`](CHANGELOG.md) follows [Common Changelog](https://common-changelog.org/): newest release first, headings `## [X.Y.Z] - YYYY-MM-DD`, change groups `Changed`, `Added`, `Removed`, `Fixed` in that order, one imperative line per change, and a link to the GitHub release at the bottom of each release. There is no "Unreleased" section.

Nobody writes entries by hand. Each pull request adds a fragment, `changes/<branch-name>.md`, with its lines and no version ([`changes/README.md`](changes/README.md)). Fragments never conflict, however many pull requests are open. The **Changelog entry** check fails a pull request that changes the version or edits `CHANGELOG.md`, and one that adds no fragment unless it is labelled `no-changelog`. Cutting a release folds every fragment into one entry.

`CHANGELOG.md` is the only source of the release notes: the GitHub release text, the install page's "What's new" and the site's [changelog page](https://azereki.github.io/m20-correspondence/changelog.html) are all generated from it. The **Deploy site** workflow redeploys the site whenever `CHANGELOG.md`, `site/` or `sheet/` changes on `main`, so the page never falls behind.

`node scripts/changelog.mjs check` enforces the format, lints the fragments, and requires the version in `manifest.json` to be the newest entry. CI runs it on every push and pull request, and the release workflow refuses to publish without an entry.

## Releasing

1. Run the [Prepare release workflow](.github/workflows/prepare-release.yml) (Actions → Prepare release → Run workflow). It folds `changes/` into a new `CHANGELOG.md` entry, raises `version` in `manifest.json` by the bump you pick (patch by default), and opens a "Release X.Y.Z" pull request. Locally, `node scripts/changelog.mjs release --bump patch` does the same; add `--dry-run` to preview the entry.
2. Merge that pull request (`main` only takes changes through pull requests whose **check** passes).
3. Use **Run workflow** on the [Release workflow](.github/workflows/release.yml), or push a tag such as `v0.4.1`.

For Prepare release to open the pull request itself, allow it in Settings → Actions → General → "Allow GitHub Actions to create and approve pull requests". Otherwise it pushes the branch and links to open the pull request by hand.

The workflow runs the checks, signs the build privately with Mozilla, publishes a GitHub release with the Firefox `.xpi` and the Chrome zip, and then has Deploy site update the install page, the [changelog page](https://azereki.github.io/m20-correspondence/changelog.html), `version.json`, `updates.json` and the sheet app on GitHub Pages. The release notes and the install page's "What's new" cover this version plus any earlier versions that never got a release of their own.

Site, sheet-app and changelog changes go live without a new version: the **Deploy site** workflow ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)) runs when they land on `main`, and you can also run it by hand. It rebuilds the site from `main` around the latest released add-on, so it skips while `main`'s version is not released yet; the Release workflow starts it once that version is published.

The Release workflow needs two repository secrets, `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`, from addons.mozilla.org → Developer Hub → Manage API Keys, and GitHub Pages set to deploy from **GitHub Actions**. Once the Chrome Web Store secrets are added ([docs/chrome-web-store.md](docs/chrome-web-store.md)), it also uploads the Chrome package and submits it for review.

## Known limits

- Built against Roll20's classic chat (`#textchat-input`, `.inlinerollresult` tooltips) and confirmed in a live game in Zen. If Roll20 changes its chat markup, update the selectors at the top of `src/roll20.js`.
- Works for sheets in the sheet app (`azereki.github.io/m20-correspondence`) and sheets published as Claude artifacts (`*.claudeusercontent.com`).
- One roll at a time. Browsers hold back background tabs, so a Roll20 tab in the background can delay a roll until you look at it.
- The sheet app keeps characters in one browser's storage. Download them to back them up or to move them.
- Experience costs and dice rules follow the M20 core book as summarised here; house rules can change experience costs with `xpCosts`.

## Credits

Unofficial fan tool. *Mage: The Ascension* is a trademark of Paradox Interactive; Roll20 is a trademark of Roll20, Inc. Neither is affiliated with this project. The sheet uses its own CSS recreation of the M20 look with Google Fonts (Cinzel, EB Garamond, Grenze Gotisch) and ships no official artwork, logos or fonts. MIT licensed.

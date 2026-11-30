# Correspondence

*The Sphere of links between distant places — here, between your character sheet and the table.*

Correspondence is a browser extension for **Mage: The Ascension 20th Anniversary (M20)** players on **Roll20**. Click traits on a character sheet built as a Claude artifact, press Roll, and the dice are rolled in your Roll20 game's chat. Each die is its own Roll20 roll, so everyone at the table sees real Roll20 dice. The successes, botches and damage come back to your sheet.

It ships with a **character sheet template** in the house style of the M20 sheets (parchment, gold and jewel tones), with four tabs: Traits, Magick, Combat and Story.

## Install

**Zen and Firefox (140+):** open the install page at **https://azereki.github.io/m20-correspondence/** and click Install. Updates arrive automatically.

**Chrome and Edge:** a Chrome Web Store listing is on the way (see [docs/chrome-web-store.md](docs/chrome-web-store.md)). Until then, download `correspondence-chrome-<version>.zip` from the [latest release](https://github.com/azereki/m20-correspondence/releases/latest), unzip it, open `chrome://extensions`, turn on Developer mode, and choose **Load unpacked**.

Then reload your Roll20 game tab and your sheet. The sheet's status pill should say **Connected to Roll20**; the extension's popup has a **Send a test line** button.

## The character sheet

`sheet/engine.html` is the sheet; a character is one JSON file. `sheet/characters/sample.json` is a complete sample (Ada Wren, a Verbena); `sheet/dist/sample-ada-wren.html` is it built.

**Make a sheet for your character**

1. Copy `sheet/characters/sample.json` and fill in your character. Every section is optional except `id` and `name`.
2. Build it: `node sheet/build.mjs path/to/your-character.json` → `sheet/dist/<id>.html`.
3. Publish that HTML as a Claude artifact (or ask Claude to: "publish this sheet as an artifact").

Asking Claude to fill the JSON from your existing sheet or PDF works well. Characters you keep in `sheet/characters/private/` stay out of git.

**What's on it**

- **Traits:** Attributes, Abilities with named specialties, Other Traits, saved dice pools, Merits & Flaws.
- **Magick:** Spheres with affinity, Arete, Willpower and Quintessence/Paradox tracks, Backgrounds, Resonance, Focus (Paradigm, Practices, Instruments), Rotes and Wonders.
- **Combat:** Health with wound penalties, initiative and soak, weapons (attack and damage), armor, maneuvers.
- **Story:** portrait and tabletop token, description, Awakening, Goals, Seekings and Quiets, expanded Backgrounds, possessions, chantry, experience log.

Health, current Willpower, Quintessence, Paradox and uploaded images are kept per viewer in the browser. To put a portrait or token on the shared sheet, set `portrait` / `token` in the JSON to an image file published alongside the page, or a `data:` URI. The token maker crops the portrait into a round, gold-ringed 280 px token you can right-click and save for Roll20.

**Themes**

Both looks from the design system are built in: **20th Anniversary** (navy and gold on parchment) and **35th Anniversary** (near-white page in a black-and-gold frame on purple silk, with purple panels). Each has a day and a night version. Anyone viewing a sheet picks from the **Theme** button in the masthead; the choice is saved in their browser and applies to every Correspondence sheet. **Auto** follows the viewer's system setting.

To set the default a character's sheet opens with, add `"theme": { "edition": "35th", "mode": "auto" }` to the JSON (`edition` is `20th` or `35th`; `mode` is `auto`, `light` or `dark`). A viewer's own choice still wins.

**Rolling**

Click an Attribute and an Ability (or **Load** a pool, weapon, maneuver or rote, or click **Arete**). On the Combat tab, **Combat actions** opens a maneuver and weapon reference; Load selects the action’s traits and fixed modifiers. Actions requiring a trait missing from the character file are disabled. Special effects, off-hand difficulty and weapon damage are resolved separately. The roll tray at the bottom shows the pool and lets you set difficulty, Specialty, Willpower, Quintessence and whether the roll goes to the GM only.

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
sheet (Claude artifact, sandboxed frame)            Roll20 game tab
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

Other request types: `status` and `emote` (`{ text, whisper }`).

## Development

```
node --test tests/m20.test.js          # dice rules, parsing, sanitizer
node scripts/changelog.mjs check       # Common Changelog format and version entry
node sheet/build.mjs                   # build every sheet in sheet/characters
npx web-ext lint --self-hosted         # Firefox checks
```

`tests/e2e/` loads the unpacked extension into headless Chrome, maps `app.roll20.net`, `claude.ai` and `*.frame.claudeusercontent.com` to a mock server, and clicks real rolls through a sandboxed frame (33 checks). It needs `npm i puppeteer-core`, Chrome for Testing (`CHROME=/path/to/chrome`) and a self-signed cert:

```
openssl req -x509 -newkey rsa:2048 -nodes -keyout tests/e2e/key.pem -out tests/e2e/cert.pem -days 2 -subj "/CN=test"
node tests/e2e/server.js sheet/dist/<character>.html &
node tests/e2e/run.js
```

To load your working copy: Zen/Firefox → `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → `manifest.json`; Chrome → **Load unpacked**.

## Versioning and changelog

Versions follow [Semantic Versioning](https://semver.org/). While the project is 0.x:

- **Patch** (0.1.0 → 0.1.1): fixes, small tweaks, new sample data.
- **Minor** (0.1.x → 0.2.0): significant updates, such as a new roll type, a sheet feature, or a protocol change.

[`CHANGELOG.md`](CHANGELOG.md) follows [Common Changelog](https://common-changelog.org/): newest release first, headings `## [X.Y.Z] - YYYY-MM-DD`, change groups `Changed`, `Added`, `Removed`, `Fixed` in that order, one imperative line per change with its commit or issue reference, and a link to the GitHub release at the bottom of each release. There is no "Unreleased" section; write the entry when you cut the release.

`node scripts/changelog.mjs check` enforces this, and requires the version in `manifest.json` to be the newest entry. CI runs it on every push and pull request, and the release workflow refuses to publish without an entry. The entry becomes the GitHub release text.

## Releasing

1. Raise `version` in `manifest.json`.
2. Add its entry at the top of `CHANGELOG.md` and run `node scripts/changelog.mjs check`.
3. Commit and push, then either push a tag (`git tag v0.1.1 && git push origin v0.1.1`) or use **Run workflow** on the [Release workflow](.github/workflows/release.yml).

The workflow runs the checks, signs the build privately with Mozilla, publishes a GitHub release with the Firefox `.xpi` and the Chrome zip, and updates the install page and `updates.json` on GitHub Pages. It needs two repository secrets, `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`, from addons.mozilla.org → Developer Hub → Manage API Keys, and GitHub Pages set to deploy from **GitHub Actions**. Once the Chrome Web Store secrets are added ([docs/chrome-web-store.md](docs/chrome-web-store.md)), it also uploads the Chrome package and submits it for review.

## Known limits

- Built against Roll20's classic chat (`#textchat-input`, `.inlinerollresult` tooltips) and confirmed in a live game in Zen. If Roll20 changes its chat markup, update the selectors at the top of `src/roll20.js`.
- Works for sheets published as Claude artifacts (`*.claudeusercontent.com`).
- One roll at a time.

## Credits

Unofficial fan tool. *Mage: The Ascension* is a trademark of Paradox Interactive; Roll20 is a trademark of Roll20, Inc. Neither is affiliated with this project. The sheet uses its own CSS recreation of the M20 look with Google Fonts (Cinzel, EB Garamond, Grenze Gotisch) and ships no official artwork, logos or fonts. MIT licensed.

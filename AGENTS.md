# Working in this repository

Correspondence is a browser extension plus an interactive character sheet for **Mage: The Ascension 20th Anniversary (M20)** on Roll20. Read `README.md` for the full picture. This file is for AI coding agents (Codex, Antigravity, Claude Code and others).

## Making or updating a character

A character is one JSON file. The format is `sheet/character.schema.json`; `sheet/characters/sample.json` is a complete example.

1. Copy `sheet/characters/sample.json` to `sheet/characters/private/<id>.json`. That folder is git-ignored, so real characters stay out of the repository.
2. Fill it in from what the user gives you (their sheet, a PDF, a description). Keep every standard trait, including those at 0. Leave anything the user didn't give you empty; don't invent stats or history.
3. Check it: `npx --yes ajv-cli@5 validate -s sheet/character.schema.json -d sheet/characters/private/<id>.json --strict=false`
4. Build a standalone sheet: `node sheet/build.mjs sheet/characters/private/<id>.json` writes `sheet/dist/<id>.html`. It opens in a browser as is, and it can be published as a Claude artifact.

The user can also add the JSON file to the sheet app at https://azereki.github.io/m20-correspondence/sheets/ (Open a file, or drop it on the page). There they can edit it and spend experience, and export it again.

Rules that trip people up:

- `id` is lowercase letters, digits and hyphens, and never changes once a sheet exists. Per-viewer state (health, Willpower spent) is keyed by it.
- Dice pools, weapon attacks and damage are trait names joined with `+`, spelled exactly as on the sheet: `"Dexterity + Firearms"`, `"Strength + 1"`.
- A rote's `highest` is the highest Sphere rank it uses; `type` is `coincidental` or `vulgar`.
- Experience log entries are `["Forces 1 → 2", 8]`. The sheet app writes them in that form and refunds a purchase only when it is the last matching entry.
- M20 experience costs: new Ability 3, new Sphere 10; then × current rating: Willpower 1, Knowledges 1, Talents and Skills 2, Attributes 4, affinity Sphere 7, other Spheres 8, Arete 8. Backgrounds aren't on the chart. `xpCosts` overrides these.

## Changing the code

- `src/` is the extension (Manifest V3, Firefox and Chrome). `src/m20.js` holds the dice rules and the Roll20 command builder; `tests/m20.test.js` covers it (`node --test tests/m20.test.js`).
- `sheet/engine.html` is the whole sheet in one file. It runs as a built standalone sheet (character embedded) or inside the sheet app (`sheet/app/index.html`, character loaded from the browser's storage). Keep it a single self-contained file.
- Escape everything from a character file before it reaches HTML (`esc()` in the engine and the library). Character files come from other people.
- End-to-end tests drive real Chrome with the extension against mock Roll20, claude.ai and GitHub Pages hosts; see the comments at the top of `tests/e2e/run.js` and `tests/e2e/app.js`.
- Versions follow semver; small fixes are patch releases. Every version needs a `CHANGELOG.md` entry in [Common Changelog](https://common-changelog.org/) format; `node scripts/changelog.mjs check` enforces it, and CI runs it.
- Never commit real characters, the M20 rulebook or any official art, fonts or logos.

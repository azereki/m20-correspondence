# Working in this repository

Correspondence is a browser extension plus an interactive character sheet for **Mage: The Ascension 20th Anniversary (M20)** on Roll20. Read `README.md` for the full picture. This file is for AI coding agents (Codex, Antigravity, Claude Code and others).

## Making or updating a character

A character is one JSON file. The format is `sheet/character.schema.json`; `sheet/characters/sample.json` is a complete example.

1. Copy `sheet/characters/sample.json` to `sheet/characters/private/<id>.json`. That folder is git-ignored, so real characters stay out of the repository.
2. Fill it in from what the user gives you (their sheet, a PDF, a description). Keep every standard trait, including those at 0. Leave anything the user didn't give you empty; don't invent stats or history.
3. Check it: `npx --yes ajv-cli@5 validate -s sheet/character.schema.json -d sheet/characters/private/<id>.json --strict=false`
4. Build a standalone sheet: `node sheet/build.mjs sheet/characters/private/<id>.json` writes `sheet/dist/<id>.html`. It opens in a browser as is, and it doesn't connect to Roll20.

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
- End-to-end tests drive real Chrome with the extension against mock Roll20 and GitHub Pages hosts; see the comments at the top of `tests/e2e/run.js`, `tests/e2e/app.js` and `tests/e2e/sync.js` (Table sync, with the real Mod running in the mock Roll20 game in `tests/e2e/server.js`).
- Never change `version` in `manifest.json`; only the maintainer picks it, when releasing, and it is a patch release unless they say otherwise. Every version needs a `CHANGELOG.md` entry in [Common Changelog](https://common-changelog.org/) format, written at release time from the `changes/` fragments that extension pull requests add; site pull requests add `changes/site/` fragments instead (see Versions and the changelog). `node scripts/changelog.mjs check` lints them all, and CI runs it.
- Never commit real characters, the M20 rulebook or any official art, fonts or logos.

## Contributing

Follow these rules for every change, whichever agent you are.

### Issues

Write every issue so that whoever picks it up can work from the issue alone, without asking the person who filed it.

Start the title with one of these types, then a colon and a short, specific description in sentence case:

- `Bug:` something that is broken or behaves wrongly
- `Security:` a vulnerability or a risk to users' data (for a vulnerability that others could exploit, contact the maintainer privately instead of filing a public issue)
- `Feature:` new behaviour that doesn't exist yet
- `Improvement:` a change to something that already works
- `Suggestion:` an idea that needs discussion before anyone builds it

For example: `Bug: Rolls from background Roll20 tabs never arrive`.

Give the description these sections, in this order, as `##` headings:

```markdown
## Summary
What this is about, in two or three sentences. For a bug: what happens, what should happen, and how to reproduce it (steps, browser, extension version).

## Goal
Why it matters: the outcome for players or maintainers once it's done.

## Scope
What's in and what's out. Name the files, screens or commands involved, if known.

## Acceptance criteria
- [ ] Checkable statements that are all true when the work is done.

## Testing
How to prove it: which automated tests to add or run, and what someone must check by hand (real Roll20, the sheet app, Firefox or Chrome).
```

Keep every heading, even if you have little to put under it. Scope may say `Unknown`. Summary, Goal and Testing need real text, and Acceptance criteria needs at least one `- [ ]` item. A `Suggestion:` may leave Acceptance criteria and Testing as `To be decided` until it is agreed.

How the standard is enforced:

- On GitHub the issue forms ask for these sections; blank issues are turned off. When you file with `gh issue create` or the API the forms don't apply, so check your draft first: `node scripts/issue-check.mjs --title "<title>" --body-file <file>`. To check an existing issue, run `node scripts/issue-check.mjs --issue <number>`.
- The Issue standards workflow runs the same check whenever an issue is opened or edited. It adds the type label, then labels the issue `agent-ready`, or `needs-info` with a comment listing what's missing.
- **Only start work on an issue labelled `agent-ready`.** If it is labelled `needs-info`, first edit it to meet the standard: fill the gaps from the code and the discussion, and mark anything you had to guess. If the scope or acceptance criteria are still unclear, ask in the issue and wait.
- A pull request doesn't need an issue. If it does fix one, close it in the description (`Closes #12`) and tick off each of the issue's acceptance criteria in the pull request template.

### Branches and pull requests

- Never push to `main`. Branch from an up-to-date `main` and open a pull request.
- Keep one topic per branch and per pull request. Name the branch after the change in kebab case (`combat-action-picker`). An agent prefix such as `codex/` or `claude/` is fine.
- Head branches are deleted automatically when a pull request merges. Don't push to a merged branch or reuse its name. Start a fresh branch from `main` for follow-up work.
- Bring a branch up to date by rebasing on `main` or merging `main` into it. Never force-push a branch someone else is working on, and never force-push `main`.
- In the pull request description, say what changed and why, how you checked it, and anything a reviewer must test by hand (for example in real Roll20 or the sheet app).
- Leave merging to the maintainer unless they ask you to merge.

### Commits

- Write the subject in the imperative, in sentence case, with no type prefix and no trailing period, and keep it under about 72 characters: `Wait for background Roll20 tabs`. Use the body to explain why.
- Keep each commit to one logical change that builds and passes tests on its own.
- Don't commit build output (`site-dist/`, `web-ext-artifacts/`, `.zip`, `.xpi`), secrets, local paths, or session links. The one exception is `sheet/dist/sample-ada-wren.html`: commit it rebuilt when the engine or the sample changes.

### Before you open a pull request

Run what CI runs and fix anything that fails:

```sh
node scripts/changelog.mjs check
node --test tests/m20.test.js tests/sync.test.js tests/mod.test.js tests/background.test.js tests/roll20-sync.test.js tests/issue-check.test.mjs tests/changelog.test.mjs tests/tracks.test.mjs tests/magic.test.js
npx --yes ajv-cli@5 validate -s sheet/character.schema.json -d sheet/characters/sample.json --strict=false
node sheet/build.mjs
node scripts/make-site.mjs
npx --yes web-ext@8 lint --self-hosted
```

If you changed the extension's messaging, the sheet engine or the sheet app, also run the end-to-end tests in `tests/e2e/`.

### Versions and the changelog

- Every change is in the **extension** track (`manifest.json`, `src/` including the Roll20 dice rules, `popup.*`, `icons/`; it reaches players only through a release to Mozilla and the Chrome Web Store), the **site** track (`site/`, `sheet/`, `scripts/make-site.mjs`; it goes live when it merges), both, or neither (tests, docs, CI, release tooling). `scripts/tracks.mjs` holds the split, and pull requests are labelled `extension` and `site` to match.
- Don't edit `CHANGELOG.md`, and never change `version` in `manifest.json`, not even for a feature. Add a fragment for each track you touch: `changes/<branch-name>.md` for the extension, `changes/site/<branch-name>.md` for the site. List its lines in the groups `Changed`, `Added`, `Removed` and `Fixed`: one imperative line per change, written for players rather than developers. A fragment has no version or bump. `changes/README.md` has the format.
- The Changelog entry check fails a pull request that changes the version, edits `CHANGELOG.md`, or touches a track without its fragment. The maintainer can label it `no-changelog` to waive the fragment; the version rule has no waiver.
- The maintainer's Prepare release workflow folds the extension fragments into one `CHANGELOG.md` entry and raises the version: patch (0.6.0 → 0.6.1) by default, minor only when the maintainer decides the release is significant. The GitHub release text, the install page and the Extension half of the changelog page are built from `CHANGELOG.md`; the Site and sheets half is built from `changes/site/`. The site redeploys by itself when either changes.
- Don't create release tags. A `v*` tag publishes a signed release, so the maintainer pushes it.

### Scope and safety

- Don't change files outside your task. If you notice something else that needs fixing, mention it in the pull request instead of fixing it there.
- Don't add dependencies or build steps. The extension and the sheet ship as plain files.
- Don't edit `.github/workflows/`, repository settings or secrets unless the task is about them.

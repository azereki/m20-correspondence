# Changelog

## [0.6.1] - 2026-12-07

### Changed

- Preview Quintessence and Willpower costs and reconcile the points spent on each roll

### Added

- Report Mage 2e casting dice and Storyteller-adjudicated countermagick through Roll20
- Sync open sheets to the Roll20 game and show them to the GM on a live Table (needs the Correspondence Mod)

### Removed

- Remove support for sheets published as Claude artifacts; use the sheet app

### Fixed

- Fix rolls after the first one in a game tab never reaching the Roll20 chat

[0.6.1]: https://github.com/azereki/m20-correspondence/releases/tag/v0.6.1

## [0.6.0] - 2026-11-30

### Added

- Add a combat console with quick actions, advisory split-pool planning, reserved defenses and separate damage rolls
- Track weapon ammunition, complete reloads explicitly and reconcile uncertain rolls without automatically firing again
- Preserve turn plans and results locally and prevent simultaneous combat edits from multiple views

[0.6.0]: https://github.com/azereki/m20-correspondence/releases/tag/v0.6.0

## [0.5.0] - 2026-11-30

### Changed

- Reorganize the install page into install, sheet and play steps, with this release's notes

### Added

- Add a combat action picker and melee weapon reference to the sheet

[0.5.0]: https://github.com/azereki/m20-correspondence/releases/tag/v0.5.0

## [0.4.0] - 2026-11-30

### Changed

- Wait for a Roll20 tab in the background instead of giving up after 25 seconds, and tell the player why the roll is waiting
- Collect roll results by polling, so a long wait doesn't depend on the browser keeping a message open
- Prefer a visible, connected Roll20 tab when several game tabs are open
- Charge experience by the M20 chart: Knowledges ×1, Talents and Skills ×2, and no XP for Backgrounds
- Word the manual fallback so a roll that did go through isn't pasted a second time

### Added

- Add forms to add, edit and remove rotes, Wonders, weapons, maneuvers, dice pools, merits, flaws, specialties, Backgrounds and extra Abilities in edit mode
- Add one-per-line editing for Practices, Instruments, gear and equipment, and editable notes for every Background
- Add a JSON button to every sheet to view, copy or download the character file
- Add a Characters menu to every sheet: switch characters in the sheet app, or add a shared sheet's character to the app
- Add update notices: the popup shows the installed version, and the popup and sheets say when a newer release is out
- Add update instructions to the install page

[0.4.0]: https://github.com/azereki/m20-correspondence/releases/tag/v0.4.0

## [0.3.0] - 2026-11-30

_Your browser may ask once to allow access to azereki.github.io, where the new sheet app lives._

### Changed

- Let the extension work with sheets in the Correspondence sheet app as well as Claude artifacts
- Package Chrome builds without Firefox-only manifest keys

### Added

- Add the sheet app on GitHub Pages: keep characters in the browser, add them from the sample, a file, pasted JSON or a link, and export them as JSON or as a standalone sheet for Claude
- Add an edit mode to sheets in the app: click dots to set ratings and text to change it, spend experience at M20 costs with a purchase log and refunds, and edit the full character data
- Add a published character format (`character.schema.json`), an AI prompt for turning an existing sheet into a character file, and `AGENTS.md` for coding agents
- Add a privacy page and Chrome Web Store listing material, and upload releases to the store once its secrets are set

[0.3.0]: https://github.com/azereki/m20-correspondence/releases/tag/v0.3.0

## [0.2.0] - 2026-11-30

### Added

- Add selectable sheet themes: 20th and 35th Anniversary editions, each with day and night modes
- Add an optional `theme` default to the character JSON

[0.2.0]: https://github.com/azereki/m20-correspondence/releases/tag/v0.2.0

## [0.1.0] - 2026-11-30

_Initial release._

[0.1.0]: https://github.com/azereki/m20-correspondence/releases/tag/v0.1.0

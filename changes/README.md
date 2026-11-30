# Changelog fragments

Don't edit `CHANGELOG.md` or the version in `manifest.json` in a pull request. Add one file here instead, named after your branch: `changes/<branch-name>.md`.

```markdown
---
bump: minor
---

### Added

- Add a combat console to the sheet

### Fixed

- Fix health boxes that reset when the sheet reloads
```

- `bump` is `patch` for fixes and small tweaks, `minor` for significant features, `major` for breaking changes. A release takes the largest bump among its fragments.
- Groups are `Changed`, `Added`, `Removed` and `Fixed`. Write one line per change, starting with an imperative verb, for players rather than developers.
- `node scripts/changelog.mjs check` lints every fragment. CI fails a pull request that adds no fragment, unless it is labelled `no-changelog` (for changes players won't notice, such as tests, CI or contributor docs).

When the maintainer runs the **Prepare release** workflow (or `node scripts/changelog.mjs release`), every fragment is folded into one new `CHANGELOG.md` entry, `manifest.json` gets the new version, and the fragments are deleted. `CHANGELOG.md` then feeds the GitHub release text, the install page and the changelog page on the site.

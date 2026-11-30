# Changelog fragments

Don't edit `CHANGELOG.md`, and never change `version` in `manifest.json`. Add one file here instead, named after your branch: `changes/<branch-name>.md`.

```markdown
### Added

- Add a combat console to the sheet

### Fixed

- Fix health boxes that reset when the sheet reloads
```

- Groups are `Changed`, `Added`, `Removed` and `Fixed`. Write one line per change, starting with an imperative verb, for players rather than developers.
- A fragment has no version and no bump. Only the maintainer picks the version, when cutting a release, and it is a patch release (0.6.0 → 0.6.1) unless they choose otherwise. A fragment that tries to set one fails the check.
- `node scripts/changelog.mjs check` lints every fragment. CI fails a pull request that adds no fragment, or that edits `CHANGELOG.md` or the version itself, unless it is labelled `no-changelog` (for changes players won't notice, such as tests, CI or contributor docs).

When the maintainer runs the **Prepare release** workflow (or `node scripts/changelog.mjs release --bump patch`), every fragment is folded into one new `CHANGELOG.md` entry, `manifest.json` gets the new version, and the fragments are deleted. `CHANGELOG.md` then feeds the GitHub release text, the install page and the changelog page on the site.

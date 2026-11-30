# Changelog fragments

Don't edit `CHANGELOG.md`, and never change `version` in `manifest.json`. Add a fragment instead, named after your branch, for each track your change touches ([`scripts/tracks.mjs`](../scripts/tracks.mjs) has the split):

- **Extension** (`manifest.json`, `src/`, `popup.*`, `icons/`): `changes/<branch-name>.md`. It waits here until the next release folds it into `CHANGELOG.md`.
- **Site** (`site/`, `sheet/`, `scripts/make-site.mjs`): `changes/site/<branch-name>.md`. It stays there for good and appears on the site's changelog page as soon as it merges, dated by the merge.

Tests, docs, CI and release tooling are in neither track and need no fragment. Both kinds use the same format:

```markdown
### Added

- Add a combat console to the sheet

### Fixed

- Fix health boxes that reset when the sheet reloads
```

- Groups are `Changed`, `Added`, `Removed` and `Fixed`. Write one line per change, starting with an imperative verb, for players rather than developers.
- A fragment has no version and no bump. Only the maintainer picks the version, when cutting a release, and it is a patch release (0.6.0 → 0.6.1) unless they choose otherwise. A fragment that tries to set one fails the check.
- `node scripts/changelog.mjs check` lints every fragment. CI fails a pull request that touches a track without its fragment, or that edits `CHANGELOG.md` or the version itself. The maintainer can label it `no-changelog` to waive the fragment for a change players won't notice; the version rule has no waiver.

When the maintainer runs the **Prepare release** workflow (or `node scripts/changelog.mjs release --bump patch`), every extension fragment is folded into one new `CHANGELOG.md` entry, `manifest.json` gets the new version, and those fragments are deleted. `CHANGELOG.md` then feeds the GitHub release text, the install page and the Extension half of the changelog page. Site fragments are never folded.

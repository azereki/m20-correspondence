# Readable sheet themes

## Intent

Players find some sheet text hard to read: Cinzel-based labels, italic text, small sizes and weak contrast against the background. Most of them read the sheet in a desktop browser window about 450–750px wide, placed next to Roll20. This change adds two more modern editions with easier-to-read fonts that still feel right for Mage.

## Goals

- Add two editions to the Theme menu: **Modern Tarot** (`tarot`) and **Awakened** (`awakened`). Each gets Day and Night through the existing Auto / Day / Night switch.
- Make the sheet comfortable to read in a 450–750px window, treated as the main case rather than a fallback.

## Non-goals

- No change to the 20th and 35th Anniversary looks.
- No compact one-page layout. That is a separate project, to follow this one.

## Anti-goals

- A generic app look with no Mage feel.
- Readability gains that break the existing themes, or sheets that already store a theme.

## Approaches considered

1. **New editions alongside 20th and 35th (chosen).** Each new edition sets its own colours, fonts and a few type rules. The existing looks stay as they are.
2. Fix the existing themes and also add new ones. This would change looks players already use, and means more to review.
3. A separate "readable text" switch that combines with any edition. This doubles the combinations to design and test.

## Design

### Modern Tarot (`tarot`)

An art-deco occult look, like a contemporary tarot deck.

- **Fonts:** Marcellus for the name and headings. Jost for labels, buttons and Sphere names (uppercase, 12.5px or larger, about .1em letter spacing). Source Serif 4 for body text.
- **Day:** bone-white page (#faf8f4) with a thin black frame, ink #121016 / #24202a, violet accent #5a338a, black panels with a gold accent (#d8b85c). Keeps the corner marks.
- **Night:** near-black violet page (#15121b) with a gold frame, light ink #f7f3fa / #e9e4ee, lavender accent #c6a3f0, panels #241b33.

### Awakened (`awakened`)

The most modern look.

- **Fonts:** Fraunces for the name and headings. Atkinson Hyperlegible for everything else (labels uppercase, 13px or larger, about .06em letter spacing).
- **Day:** off-white page (#f7f7f4) on a slate backdrop (#1b1f2e), indigo accent #3a3f9a, indigo panels #23284a with a gold accent #f0c766, rounded cards (about 10px radius).
- **Night:** page #181b27, light ink #f5f6fa / #e4e6ee, periwinkle accent #9ea4ff, panels #262c4d.
- No frame, no corner marks and no ✦ ornament.

The approved mockups are in the brainstorm session (Modern Tarot is option B, Awakened is option C). The colours above come from them and may be tuned to pass the contrast rule below.

### Shared readability rules (both new editions only)

- Labels, table headers, tags and buttons are at least 12.5px, with moderate letter spacing.
- No italics. Subtitles, specialties, notes, empty states, roll-tray chips and history are upright, set apart by colour or a "·" separator.
- Body and label text meets WCAG AA (4.5:1) against its background in Day and Night, including the dark panels and the roll tray. No text gets its colour from transparency (for example `rgba(…, .6)`) unless the result still passes.
- Below 760px wide, the frame is slimmer and the page has less padding.

### Wiring

- The new values `tarot` and `awakened` work wherever an edition is read or stored:
  - the engine's theme menu and `applyTheme`
  - the sheet app's check in `sheet/app/index.html`
  - `theme.edition` in `sheet/character.schema.json`
  - the README
- Add the new font families to the single Google Fonts link in `sheet/engine.html`. Browsers download only the fonts a page actually renders, so the extra families cost little when the new themes aren't in use.
- Font choices go through the theme's variables. Hard-coded font families (such as the inline style on the Arete row) and hard-coded colours that would clash with the new themes are moved onto variables, in a way that leaves the 20th and 35th looks unchanged.

### Housekeeping

- Fix `.fields .hint`, which uses the undefined `--font-body`.
- Bump the version to 0.6.0 (0.5.0 is already released) and add a CHANGELOG entry and README lines.
- Rebuild `sheet/dist/sample-ada-wren.html`.
- Run the CI checks and the e2e tests, since the engine and the sheet app change.

## Left to the builder

- Exact colour values, as long as they meet the contrast rule and stay close to the mockups.
- How to organise the CSS for the new editions, as long as `engine.html` remains one self-contained file.
- The swatches next to the new names in the Theme menu.

# Readable Themes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two sheet editions, Modern Tarot (`tarot`) and Awakened (`awakened`), each with Day and Night, designed to be easy to read in a 450–750px browser window beside Roll20.

**Architecture:** Each edition is a set of CSS custom properties on `:root[data-edition=…]` in `sheet/engine.html`, with night variants that follow the existing auto/dark selector pattern. First, the engine's remaining hard-coded fonts, italics and translucent colours move onto variables whose defaults reproduce today's look pixel for pixel. Then each new edition overrides those variables, plus a shared block of readability rules scoped to the two new editions.

**Tech Stack:** Plain HTML/CSS/JS in a single file; Google Fonts; a puppeteer-core e2e script, like the existing ones in `tests/e2e/`.

**Spec:** `docs/superpowers/specs/2026-11-29-readable-themes-design.md`

## Global Constraints

- `sheet/engine.html` stays one self-contained file. No new dependencies or build steps.
- 20th and 35th Anniversary must render pixel-identically to `origin/main` in Day and Night.
- Edition values are exactly `tarot` and `awakened`. Menu labels are exactly "Modern Tarot" and "Awakened".
- Fonts: Tarot uses Marcellus (name and headings), Jost (labels, buttons, Sphere names) and Source Serif 4 (body). Awakened uses Fraunces (name and headings) and Atkinson Hyperlegible (everything else). All load from the one existing Google Fonts `<link>`.
- In both new editions:
  - Labels, table headers, tags and buttons are at least 12.5px.
  - No visible text is italic.
  - All visible text meets 4.5:1 contrast against its background in Day and Night, roll tray included.
  - Below 760px, the frame is slimmer and the page has less padding.
- Version 0.5.1, a patch bump (the maintainer prefers patch bumps over minor ones). Add a CHANGELOG entry in Common Changelog form under `### Added`, written for players.
- Commit subjects are imperative and sentence case, with no prefix, ending with the `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` trailer.

## Review Focus

1. **A viewer who saved `tarot` or `awakened`, then opens a sheet built from an older engine** must fall back to 20th, not to an unstyled page. The existing `EDITIONS` guard handles this. Task 1 tests that unknown editions fall back.
2. **Auto mode inside a Claude artifact** (`data-theme="dark"` set by the host, system theme light) must show Night for the new editions. Covered by a Task 1 check, implemented in Tasks 3 and 4.
3. **The roll tray and its dynamic content** (chips, verdicts, dice faces, error text) appear only after interaction, so a static contrast check misses them. The Task 1 harness makes a pick and a mocked roll result before measuring.
4. **Zero-rated traits and disabled buttons:** `.tr.zero .n` is the dimmest text on the sheet and must still pass. Disabled buttons (`:disabled`, opacity .45) are exempt under WCAG and are skipped by the check.
5. **The sheet app library page** (`sheet/app/index.html`) reads the saved edition through its own regex. Without the new values it silently shows 20th in the library while sheets show Tarot. Task 1 updates the regex, and a manual step checks it.

---

### Task 1: Wire the new editions and add the theme test harness

**Files:**
- Create: `tests/e2e/themes.js`
- Modify: `sheet/engine.html` (theme menu markup around line 399; `EDITIONS` at line 735; swatch CSS at lines 193–195)
- Modify: `sheet/app/index.html:139` (regex `^(20th|35th)$` becomes `^(20th|35th|tarot|awakened)$`)
- Modify: `sheet/character.schema.json:622-625` (add `"tarot"`, `"awakened"` to the enum)

**Interfaces:**
- Produces: `node tests/e2e/themes.js [sheet.html] [baseline.html]`. The defaults are `sheet/dist/sample-ada-wren.html` and `$TMP/baseline.html`. It prints one `PASS`/`FAIL` line per check and exits 1 if any check fails. It needs `CHROME=/path/to/chrome` and `puppeteer-core`, like the other e2e scripts, but no server and no extension: it loads the files with `file://`.
- Produces: the menu buttons `<button data-v="tarot"><b class="sw swtarot"></b>Modern Tarot</button>` and `<button data-v="awakened"><b class="sw swawk"></b>Awakened</button>` inside `.seg[data-set="edition"]`.

- [ ] **Step 1: Write `tests/e2e/themes.js`**

  Use the `check` helper and the `PASS`/`FAIL` output style of `app.js`. Viewport 560×1000. For each check, set the theme by clicking `#themes .seg[data-set=edition] [data-v=…]` and `[data-set=mode] [data-v=…]`, then `await document.fonts.ready`. Checks:

  - `menu offers Modern Tarot and Awakened`: both buttons exist, and clicking each sets `documentElement.dataset.edition` to `tarot` / `awakened` and persists it in `localStorage['correspondence:theme']`.
  - `unknown edition falls back to 20th`: put `{"edition":"nope"}` in storage, reload, and expect `dataset.edition === '20th'`.
  - `20th and 35th unchanged`: for each of the 2 editions × `light`/`dark`, a full-page `page.screenshot()` of the candidate equals (Buffer `equals`) the same screenshot of the baseline file. Skip with a printed note if the baseline file is missing.
  - For each of `tarot`, `awakened` × `light`, `dark`, `auto`+`prefers-color-scheme: dark` (via `page.emulateMediaFeatures`), and `auto` + `documentElement.dataset.theme = 'dark'` with the system set to light:
    - `<ed> <mode> fonts`: computed `font-family` of `h1` starts with `"Marcellus"` (tarot) or `"Fraunces"` (awakened). `.cap`, `th` and `.ink .tr .n` start with `Jost` / `"Atkinson Hyperlegible"`. `body` starts with `"Source Serif 4"` / `"Atkinson Hyperlegible"`.
    - `<ed> <mode> no italics`: no visible element under `.sheet` or `.tray` with its own text has computed `font-style: italic`.
    - `<ed> <mode> label sizes`: every visible element matching `.cap, .label, th, h3, .tag, .btn, .pillbtn, .themes summary, .tab, .fields label` is at least 12.5px computed.
    - `<ed> <mode> contrast`: every visible element under `.sheet` and `.tray` with a non-whitespace direct text node, excluding `:disabled` and its descendants, has a contrast ratio of at least 4.5. Background: walk up the ancestors to the first non-transparent `background-color`. If an ancestor before that has a `background-image`, use the worst of the colour stops parsed from it. Blend translucent text and backgrounds over what's behind them. On failure, print the selector path, the colours and the ratio.
    - `<ed> night is night`: the dark-host (`data-theme`) and system-dark `auto` runs give the same `.sheet` computed `background-image` as explicit `dark`.
  - Before the contrast check in each run, open the Traits tab, click the first `button.tr.pick` so the tray shows chips, and inject one mocked result with `#result.innerHTML = '<span class="verdict success">2 successes</span><span class="faces"><b class="s">8</b><b>3</b><b class="o">1</b></span>'`, so the tray's dynamic text is measured too.

- [ ] **Step 2: Build the baseline and run the test to see it fail**

  Run: `git show origin/main:sheet/dist/sample-ada-wren.html > "$TMP/baseline.html" && node sheet/build.mjs && node tests/e2e/themes.js`
  Expected: `20th and 35th unchanged` passes. `menu offers…` fails, and every tarot/awakened check fails, because the editions don't exist yet.

- [ ] **Step 3: Wire the editions**

  - Add `'tarot', 'awakened'` to `EDITIONS`.
  - Add the two menu buttons.
  - Add `.swtarot`: a diagonal split of `#faf8f4` and `#17131d` with a 2px `#d8b85c` inset ring.
  - Add `.swawk`: a split of `#f7f7f4` and `#23284a`, with `border-radius: 50%`.
  - Update the app regex and the schema enum.

- [ ] **Step 4: Run the checks again**

  Run: `node sheet/build.mjs && node tests/e2e/themes.js; npx --yes ajv-cli@5 validate -s sheet/character.schema.json -d sheet/characters/sample.json --strict=false`
  Expected: `menu offers…`, `unknown edition…` and `20th and 35th unchanged` pass, and the schema validates. Tarot and awakened checks still fail (fonts, contrast).

- [ ] **Step 5: Commit** with the subject `Add Modern Tarot and Awakened to the theme menu`, covering the four files.

### Task 2: Move hard-coded fonts, italics and colours onto theme variables

**Files:**
- Modify: `sheet/engine.html` (`:root` at lines 17–49, and the rules listed below)

**Interfaces:**
- Produces these new `:root` variables. Their defaults reproduce today's look exactly; Tasks 3 and 4 override them.
  - `--font-name: var(--font-display)` for `h1`
  - `--font-label: var(--font-display)` for `.cap, .label, th, h3, .tag, .btn, .pillbtn, .themes summary, .tab, .fields label, .editbar b, .portrait .ph, .frame .ph, .ic.armed`
  - `--font-num: var(--font-display)` for `.pool .num, .step span, .eq, .verdict, .faces b`
  - `--font-dark-trait: var(--font-gothic)` for `.ink .tr .n`, `.kicker`, and the Arete row (replaces its inline `font-family`)
  - `--italic: italic` for `.sub, .fl .v, .note, .empty, .chip, .hist, .menupop .sub, .fields .hint, .tr .n em`
  - `--on-dark-dim: rgba(244,236,216,.6)` for `.chip, .hist, .verdict.failure, .faces b`
  - `--on-dark-label: rgba(244,236,216,.7)` for `.tray .lbl`
  - `--dark-btn-bg: rgba(20,17,39,.5)` for `.tray .btn, .tray .step` (the `.45` variants in `.editbar .btn, .ink .btn, .ink .ic` get `--dark-btn-bg-soft: rgba(20,17,39,.45)`)
  - `--gold-line-dim: rgba(212,175,55,.35)` for `.ink .tr .lead, .faces b`
  - `--danger-on-dark: #ff8a80` for `.verdict.botch, .faces b.o`

- [ ] **Step 1: Make the substitutions** listed above. Swap only the property value; leave selectors and other properties unchanged. Also replace `var(--font-body)` (undefined) in `.fields input, .fields select, .fields textarea` and `.fields .hint` with `var(--font-serif)`.
- [ ] **Step 2: Run the regression check**

  Run: `node sheet/build.mjs && node tests/e2e/themes.js`
  Expected: `20th and 35th unchanged` still passes. That check is the whole proof for this task.
- [ ] **Step 3: Commit** with the subject `Route sheet fonts and tray colours through theme variables` and a body noting the `--font-body` fix.

### Task 3: Modern Tarot edition

**Files:**
- Modify: `sheet/engine.html` (Google Fonts link at line 9; new CSS blocks after the 35th night blocks at line 90)

**Interfaces:**
- Consumes: Task 2's variables, and the existing tokens `--gold-*`, `--indigo-*`, `--ink-*`, `--parchment-*`, `--surface-card`, `--page-bg`, `--backdrop`, `--frame-*`, `--panel-ring`, `--jewel`, `--rule`, `--tab-on-*`, `--dot-*`, `--tip-bg`, `--grad-gold*`, `--on-dark*`, `--sel`, `--ring-focus`, `--border-soft`.
- Produces: the shared block `:root:is([data-edition="tarot"],[data-edition="awakened"])`, which Task 4 relies on.

- [ ] **Step 1: Add the fonts to the Google Fonts URL:** `Marcellus`, `Jost:wght@400;500;600`, `Source+Serif+4:opsz,wght@8..60,400;8..60,600`, `Fraunces:opsz,wght@9..144,600;9..144,700` and `Atkinson+Hyperlegible:wght@400;700` (Awakened's fonts are added here too, so the link changes once).
- [ ] **Step 2: Add the shared readability block** for both new editions:
  - `--italic: normal`.
  - `em` normal.
  - Label set (`--font-label` selectors): sizes `.cap/.label/th/.fields label` 12.5px, `h3` 13px, `.tag` 12.5px, `.btn` 13px, `.btn.sm` 12.5px, `.pillbtn/.themes summary` 12.5px, `.tab` 13.5px. Letter spacing `.08em`.
  - `.tr .n em` (specialties) stays bracketed; it loses italics through `--italic` and gets colour `var(--ink-500)`.
  - `@media (max-width: 760px)`: `.sheet { padding: 18px 14px 24px }` and `.sheet::before { inset: 6px }`.
- [ ] **Step 3: Add the Tarot day block** `:root[data-edition="tarot"]`, using the spec's day values:
  - Page: `--page-bg` and `--surface-card` #faf8f4.
  - Ink: `--ink-900` #121016, `--ink-700` #24202a, `--ink-500` #4f4858; set `--ink-300` to #5f5868 so it passes contrast.
  - Accent: `--gold-700/600` → #5a338a (the label accent).
  - Panels: `--jewel` #17131d; `--gold-300/400/500` → #d8b85c on dark.
  - Frame: `--frame-line` #17131d, `--frame-w` 2px.
  - Backdrop: `linear-gradient(135deg,#3a1d5c,#170b26)`.
  - Fonts: `--font-name/--font-display` Marcellus, `--font-label/--font-num/--font-dark-trait` Jost, `--font-serif` "Source Serif 4".
  - Tray: `--on-dark-dim` and `--on-dark-label` solid #c9c2d2.
  - `h1` weight 400.
- [ ] **Step 4: Add the Tarot night blocks**, using the 35th night pattern: an explicit `[data-mode="dark"]` and `[data-mode="auto"][data-theme="dark"]` selector list, plus a `prefers-color-scheme` copy. Night values:
  - Page #15121b.
  - Gold frame (#d8b85c).
  - Ink #f7f3fa / #e9e4ee / #bdb4c9.
  - Accent #c6a3f0.
  - Panels #241b33.
- [ ] **Step 5: Run the checks**

  Run: `node sheet/build.mjs && node tests/e2e/themes.js`
  Expected: every `tarot …` check passes and `20th and 35th unchanged` still passes. If a contrast check fails, adjust that token and keep it as close to the spec's colour as you can.
- [ ] **Step 6: Look at it.** Take a screenshot at 560px and at 1000px in Day and Night and compare against mockup B. Watch for gold-on-white text, which is the most likely leftover. Then commit with the subject `Add the Modern Tarot sheet theme`.

### Task 4: Awakened edition

**Files:**
- Modify: `sheet/engine.html` (new blocks after Tarot's)

**Interfaces:**
- Consumes: Task 3's shared block and fonts.

- [ ] **Step 1: Add the Awakened day block**, using the spec's day values:
  - Page #f7f7f4; backdrop #1b1f2e.
  - Accent `--gold-700/600` → #3a3f9a.
  - Panels `--jewel` #23284a with gold #f0c766.
  - Ink #12141a / #23262e / #4c5160, plus a passing `--ink-300`.
  - Fonts: `--font-name/--font-display` Fraunces, everything else "Atkinson Hyperlegible".
  - Uppercase labels at `.06em` letter spacing.
  - No frame: `--frame-w: 0`, `--frame-inner`/`--frame-gap` transparent.
  - Hide `.corner` and `.ornament`.
  - Drop the `h2` ✦ (`h2 span::before, h2 span::after { content: none }`).
  - Rounded corners (`border-radius: 10px`) on `.sheet`, `.panel`, `dialog`; 8px on `.btn`.
- [ ] **Step 2: Add the Awakened night blocks**, using the same selector pattern as Task 3 Step 4:
  - Page #181b27.
  - Ink #f5f6fa / #e4e6ee / #b0b5c6.
  - Accent #9ea4ff.
  - Panels #262c4d.
- [ ] **Step 3: Run the checks**

  Run: `node sheet/build.mjs && node tests/e2e/themes.js`
  Expected: all checks pass.
- [ ] **Step 4: Look at it**, as in Task 3 Step 6, against mockup C. Commit with the subject `Add the Awakened sheet theme`.

### Task 5: Docs, version and full verification

**Files:**
- Modify: `manifest.json` (`"version": "0.5.1"`), `CHANGELOG.md`, `README.md` (Themes section around lines 48–52; e2e paragraph around line 115), `sheet/dist/sample-ada-wren.html` (rebuilt)

- [ ] **Step 1: Write the docs.**
  - CHANGELOG: add `## [0.5.1] - 2026-11-29` with `### Added` and the line `- Add two easier-to-read sheet themes, Modern Tarot and Awakened, each with day and night modes`, plus the link reference `[0.5.1]: https://github.com/azereki/m20-correspondence/releases/tag/v0.5.1`.
  - README Themes: describe all four editions in one paragraph, and list `edition` as `20th`, `35th`, `tarot` or `awakened`.
  - README e2e: add `themes.js` (runs on `file://`, needs no server, compares 20th/35th against `origin/main`) without hard-coding a check count.
- [ ] **Step 2: Run CI's checks**

  Run each in turn: `node scripts/changelog.mjs check`, `node --test tests/m20.test.js`, `npx --yes ajv-cli@5 validate -s sheet/character.schema.json -d sheet/characters/sample.json --strict=false`, `node sheet/build.mjs`, `node scripts/make-site.mjs` and `npx --yes web-ext@8 lint --self-hosted`.
  Expected: every command exits 0.
- [ ] **Step 3: Run all the e2e tests**

  Run: `node tests/e2e/themes.js`, then with the server running, `node tests/e2e/app.js` (and `run.js` if a private test character is available; otherwise say it was skipped).
  Expected: all PASS.
- [ ] **Step 4: Manual check of the sheet app.** Open `site-dist/sheets/` locally, pick Modern Tarot on a sheet, return to the library, and confirm the library uses the same edition attribute.
- [ ] **Step 5: Commit** with the subject `Release notes and docs for the readable themes`, including the rebuilt sample.

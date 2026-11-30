// Theme checks for the sheet engine: the edition menu, that 20th and 35th Anniversary still render
// exactly as on main, and that the readable editions (Modern Tarot, Awakened) use their fonts, no
// italics, labels of 12.5px or more and text contrast of at least 4.5:1 in every light mode.
// Runs on file:// (no server, no extension). Needs puppeteer-core and Chrome (CHROME=/path/to/chrome).
// Run: git show origin/main:sheet/dist/sample-ada-wren.html > "$TMP/baseline.html"
//      node sheet/build.mjs && node tests/e2e/themes.js [sheet.html] [baseline.html]
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const ROOT = path.resolve(__dirname, '../..');
const SHEET = path.resolve(process.argv[2] || path.join(ROOT, 'sheet/dist/sample-ada-wren.html'));
const BASELINE = path.resolve(process.argv[3] || path.join(os.tmpdir(), 'baseline.html'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => { results.push((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  ' + extra : '')); };

const READABLE = {
  tarot: { name: 'Marcellus', label: 'Jost', body: 'Source Serif 4' },
  awakened: { name: 'Fraunces', label: 'Atkinson Hyperlegible', body: 'Atkinson Hyperlegible' }
};
const LABELS = '.cap, .label, th, h3, .tag, .btn, .pillbtn, .themes summary, .tab, .fields label, .portrait .ph, .frame .ph, .fine';
const TABS = ['traits', 'magick', 'combat', 'story'];

async function open(page, file) {
  await page.goto(pathToFileURL(file).href, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  await sleep(6500); // let the extension probe give up, so the masthead text is settled
}

async function setTheme(page, edition, mode, { system = 'light', host = null } = {}) {
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: system }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluate((edition, mode, host) => {
    document.querySelector('#themes .seg[data-set="edition"] [data-v="' + edition + '"]')?.click();
    document.querySelector('#themes .seg[data-set="mode"] [data-v="' + mode + '"]').click();
    if (host) document.documentElement.dataset.theme = host; else delete document.documentElement.dataset.theme;
  }, edition, mode, host);
  await page.evaluate(() => document.fonts.ready);
  await sleep(150);
}

// Measures, in the page, everything about the current view that the readable editions promise.
function audit() {
  const parse = (s) => [...String(s).matchAll(/rgba?\(([^)]+)\)/g)].map((m) => {
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  });
  const over = (top, under) => {
    const a = top[3];
    return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1);
  };
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const backgrounds = (el) => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      const img = cs.backgroundImage !== 'none' ? parse(cs.backgroundImage) : [];
      if (img.length) layers.push(img);
      const bg = parse(cs.backgroundColor)[0];
      if (bg && bg[3] > 0) { layers.push([bg]); if (bg[3] === 1 && !img.length) break; }
    }
    let cands = [[255, 255, 255, 1]];
    for (let i = layers.length - 1; i >= 0; i--) cands = cands.flatMap((c) => layers[i].map((s) => over(s, c)));
    return cands;
  };
  const opacity = (el) => { let o = 1; for (let n = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
  const where = (el) => {
    const bits = [];
    for (let n = el; n && n !== document.body && bits.length < 4; n = n.parentElement) bits.unshift(n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (n.classList.length ? '.' + [...n.classList].join('.') : ''));
    return bits.join(' > ');
  };
  const out = { italic: [], contrast: [] };
  document.querySelectorAll('.sheet *, .tray *').forEach((el) => {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
    if (el.closest(':disabled') || el.closest('.sq i.cap')) return;
    const cs = getComputedStyle(el);
    const text = el.textContent.trim().slice(0, 30);
    if (cs.fontStyle === 'italic') out.italic.push(where(el) + ' "' + text + '"');
    const fg = parse(cs.color)[0]; if (!fg) return;
    const a = fg[3] * opacity(el);
    const worst = Math.min(...backgrounds(el).map((bg) => ratio(over([fg[0], fg[1], fg[2], a], bg), bg)));
    if (worst < 4.5) out.contrast.push(where(el) + ' "' + text + '" ' + cs.color + ' ' + worst.toFixed(2));
  });
  // Empty rating dots are the only sign of an unspent dot: hold them to the 3:1 non-text minimum.
  out.dots = [];
  document.querySelectorAll('.sheet .dots i:not(.on)').forEach((el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
    const fg = parse(getComputedStyle(el).borderTopColor)[0]; if (!fg) return;
    const worst = Math.min(...backgrounds(el.parentElement).map((bg) => ratio(over(fg, bg), bg)));
    if (worst < 3) out.dots.push(where(el) + ' ' + getComputedStyle(el).borderTopColor + ' ' + worst.toFixed(2));
  });
  return out;
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--allow-file-access-from-files']
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 560, height: 1000 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    // Menu and fallback.
    await open(page, SHEET);
    const menu = await page.evaluate(() => [...document.querySelectorAll('#themes .seg[data-set="edition"] button')].map((b) => b.dataset.v + '|' + b.textContent.trim()));
    let picked = true;
    for (const ed of ['tarot', 'awakened']) {
      await setTheme(page, ed, 'light');
      const st = await page.evaluate(() => ({ ed: document.documentElement.dataset.edition, saved: JSON.parse(localStorage.getItem('correspondence:theme') || '{}').edition }));
      picked = picked && st.ed === ed && st.saved === ed;
    }
    check('menu offers Modern Tarot and Awakened', menu.includes('tarot|Modern Tarot') && menu.includes('awakened|Awakened') && picked, JSON.stringify(menu));
    await page.evaluate(() => localStorage.setItem('correspondence:theme', JSON.stringify({ edition: 'nope', mode: 'light' })));
    await page.reload({ waitUntil: 'networkidle0' });
    check('unknown edition falls back to 20th', (await page.evaluate(() => document.documentElement.dataset.edition)) === '20th');

    // 20th and 35th unchanged against main.
    if (fs.existsSync(BASELINE)) {
      const shots = async (file) => {
        await open(page, file);
        const out = {};
        for (const ed of ['20th', '35th']) for (const mode of ['light', 'dark']) {
          await setTheme(page, ed, mode);
          // Wait until the page stops changing (a late web font can still be painting).
          let shot = await page.screenshot({ fullPage: true });
          for (let i = 0; i < 8; i++) {
            await sleep(400);
            const again = await page.screenshot({ fullPage: true });
            if (Buffer.from(again).equals(Buffer.from(shot))) break;
            shot = again;
          }
          out[ed + ' ' + mode] = shot;
        }
        return out;
      };
      const want = await shots(BASELINE), got = await shots(SHEET);
      // Rasterising isn't perfectly repeatable: allow a few pixels to be off by a few levels.
      const cmp = await browser.newPage();
      const differ = [];
      for (const k of Object.keys(want)) {
        const d = await cmp.evaluate(async (a, b) => {
          const load = (s) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + s; });
          const px = (i) => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data; };
          const [ia, ib] = await Promise.all([load(a), load(b)]);
          if (ia.width !== ib.width || ia.height !== ib.height) return { n: Infinity, max: 255 };
          const da = px(ia), db = px(ib); let n = 0, max = 0;
          for (let i = 0; i < da.length; i++) { const v = Math.abs(da[i] - db[i]); if (v) { n++; if (v > max) max = v; } }
          return { n, max };
        }, Buffer.from(want[k]).toString('base64'), Buffer.from(got[k]).toString('base64'));
        if (d.n > 40 || d.max > 4) differ.push(k + ' (' + d.n + ' channels, up to ' + d.max + ')');
      }
      await cmp.close();
      check('20th and 35th unchanged', differ.length === 0, 'differ: ' + differ.join(', '));
    } else {
      console.log('NOTE baseline ' + BASELINE + ' missing; skipped "20th and 35th unchanged"');
    }

    // Readable editions.
    await open(page, SHEET);
    await page.evaluate(() => {
      document.querySelector('.tab[data-tab="traits"]').click();
      document.querySelector('button.tr.pick').click();
      document.getElementById('result').innerHTML = '<span class="verdict success">2 successes</span><span class="faces"><b class="s">8</b><b>3</b><b class="o">1</b></span>';
      // Mark bashing, lethal and aggravated damage so every health mark is measured.
      [1, 2, 3].forEach((n, i) => { for (let k = 0; k < n; k++) document.querySelectorAll('#health .box')[i].click(); });
    });
    const modes = [
      ['light', 'light', {}],
      ['dark', 'dark', {}],
      ['auto (system dark)', 'auto', { system: 'dark' }],
      ['auto (host dark)', 'auto', { system: 'light', host: 'dark' }]
    ];
    for (const ed of Object.keys(READABLE)) {
      const want = READABLE[ed];
      let nightBg = null;
      for (const [label, mode, opts] of modes) {
        await setTheme(page, ed, mode, opts);
        const fonts = await page.evaluate(() => {
          const f = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).fontFamily.replace(/["']/g, '') : '(none)'; };
          return { name: f('h1'), cap: f('.cap'), th: f('th'), trait: f('.ink .tr .n'), body: f('body') };
        });
        check(`${ed} ${label} fonts`, fonts.name.startsWith(want.name) && fonts.body.startsWith(want.body) && [fonts.cap, fonts.th, fonts.trait].every((x) => x.startsWith(want.label)), JSON.stringify(fonts));
        const small = await page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12.5).map((el) => el.tagName.toLowerCase() + '.' + [...el.classList].join('.') + ' ' + getComputedStyle(el).fontSize), LABELS);
        check(`${ed} ${label} label sizes`, small.length === 0, [...new Set(small)].slice(0, 8).join('; '));
        const faux = await page.evaluate(() => ['h1', 'h2', 'h3', '.btn', '.tab', '.cap', '.tr .n'].flatMap((sel) => {
          const el = document.querySelector(sel); if (!el) return [];
          const cs = getComputedStyle(el), fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), w = Number(cs.fontWeight);
          const ok = [...document.fonts].some((f) => f.status === 'loaded' && f.family.replace(/["']/g, '') === fam && (() => { const [lo, hi = lo] = f.weight.split(' ').map(Number); return w >= lo && w <= hi; })());
          return ok ? [] : [sel + ' ' + fam + ' ' + w];
        }));
        check(`${ed} ${label} no synthetic bold`, faux.length === 0, faux.join('; '));
        const italic = [], contrast = [], dots = [];
        for (const tab of TABS) {
          await page.evaluate((t) => document.querySelector('.tab[data-tab="' + t + '"]').click(), tab);
          const r = await page.evaluate(audit);
          italic.push(...r.italic); contrast.push(...r.contrast); dots.push(...r.dots);
        }
        await page.evaluate(() => document.querySelector('.tab[data-tab="traits"]').click());
        check(`${ed} ${label} no italics`, italic.length === 0, [...new Set(italic)].slice(0, 6).join('; '));
        check(`${ed} ${label} contrast`, contrast.length === 0, '\n      ' + [...new Set(contrast)].slice(0, 12).join('\n      '));
        check(`${ed} ${label} empty dots visible`, dots.length === 0, '\n      ' + [...new Set(dots)].slice(0, 6).join('\n      '));
        const bg = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.sheet')); return s.backgroundColor + ' ' + s.backgroundImage + ' ' + getComputedStyle(document.body).color; });
        if (mode === 'dark') nightBg = bg;
        else if (mode === 'auto') check(`${ed} ${label} is night`, bg === nightBg, bg + ' vs ' + nightBg);
      }
    }
    check('no page errors', errors.length === 0, errors.join(' | '));
  } finally {
    await browser.close();
  }
  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

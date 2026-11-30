// Mock HTTPS host for the e2e test: a fake Roll20 editor, a fake claude.ai wrapper, and the sheet.
const https = require('https');
const fs = require('fs');
const path = require('path');
const SHEET = process.argv[2];

const roll20 = `<!doctype html><html><head><title>Mock Roll20 Game</title></head><body>
<div id="textchat"><div class="content"></div></div>
<div id="textchat-input"><textarea></textarea><button class="btn">Send</button></div>
<script>
window.__posted = []; window.__forced = null;
document.querySelector('#textchat-input .btn').addEventListener('click', () => {
  const ta = document.querySelector('#textchat-input textarea'); const v = ta.value; ta.value = '';
  if (!v.trim()) return; __posted.push(v); if (window.__noRender) return;
  if (window.__archiveFirst) {
    const old = document.createElement('div'); old.className = 'message general';
    old.innerHTML = '<div class="sheet-rolltemplate-default">old card <span class="inlinerollresult showtip" title="Rolling 1d10 = (4)">4</span></div>';
    document.querySelector('#textchat .content').appendChild(old);
  }
  setTimeout(() => {
    const m = document.createElement('div'); m.className = 'message general';
    const parts = v.split(/(\\[\\[\\d+d10(?:>\\d+)?(?:f1)?(?:\\[[^\\]]*\\])?\\]\\])/);
    if (parts.length > 1) {
      m.innerHTML = '<div class="sheet-rolltemplate-default"></div>';
      const box = m.firstChild;
      for (const p of parts) {
        const r = /^\\[\\[(\\d+)d10(?:>(\\d+))?(f1)?(\\[[^\\]]*\\])?\\]\\]$/.exec(p);
        if (!r) { box.appendChild(document.createTextNode(p)); continue; }
        const n = +r[1];
        const dice = Array.from({ length: n }, () => (window.__forced && window.__forced.length ? window.__forced.shift() : 1 + Math.floor(Math.random() * 10)));
        const total = r[2] ? dice.filter((x) => x >= +r[2]).length - (r[3] ? dice.filter((x) => x === 1).length : 0) : dice.reduce((a, b) => a + b, 0);
        const title = 'Rolling ' + r[0].slice(2, -2) + ' = (' + dice.map((x) => '<span class="basicdiceroll' + (x === 10 ? ' critsuccess' : '') + (x === 1 ? ' critfail' : '') + '">' + x + '</span>').join('+') + ')';
        const s = document.createElement('span'); s.className = 'inlinerollresult showtip';
        if (window.__lateTitle) setTimeout(() => s.setAttribute('title', title), 1200); else s.setAttribute('title', title);
        s.textContent = total; box.appendChild(s);
      }
    } else m.textContent = v;
    document.querySelector('#textchat .content').appendChild(m);
  }, window.__archiveFirst ? 2000 : 200);
});
</script></body></html>`;

const wrap = `<!doctype html><html><body style="margin:0"><iframe id="f" sandbox="allow-scripts" style="width:1100px;height:1400px;border:0" src="https://abc123.frame.claudeusercontent.com/sheet"></iframe></body></html>`;

https.createServer({ key: fs.readFileSync(path.join(__dirname, 'key.pem')), cert: fs.readFileSync(path.join(__dirname, 'cert.pem')) }, (req, res) => {
  const host = (req.headers.host || '').split(':')[0];
  res.setHeader('content-type', 'text/html; charset=utf-8');
  if (host === 'app.roll20.net') return res.end(roll20);
  if (host === 'claude.ai') return res.end(wrap);
  if (host.endsWith('claudeusercontent.com')) return res.end(fs.readFileSync(SHEET));
  res.statusCode = 404; res.end('nope');
}).listen(8443, () => console.log('listening'));

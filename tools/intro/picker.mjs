// Pictures of the Skirmish screen with its map cards, at the three screen sizes it is checked at (1280x720, 1600x900, 1920x1080).
// Run: npm run build && node tools/intro/picker.mjs [out folder]   (picker-<w>x<h>.jpg). One browser at a time.
//   DUMMY=2   add that many stand-in cards (copies with other names) to see the screen laid out for more maps (picker-<w>x<h>-<n>.jpg)
//   SIZES=1280x720,1920x1080   only these sizes
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = resolve(new URL('../..', import.meta.url).pathname), dist = resolve(process.env.DIST || join(root, 'dist')), OUT = resolve(process.argv[2] || 'intro-shots'); mkdirSync(OUT, { recursive: true });
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', webp: 'image/webp', wasm: 'application/wasm', json: 'application/json' };
const srv = createServer((req, res) => { const p = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'play.html', f = join(dist, p); if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'application/octet-stream' }); res.end(readFileSync(f)); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/play.html?art=all`;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
try {
  const DUMMY = +(process.env.DUMMY || 0), SZ = (process.env.SIZES || '1280x720,1600x900,1920x1080').split(',').map(x => x.split('x').map(Number));
  for (const [w, h] of SZ) {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.setDefaultTimeout(600000); p.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
    await p.goto(url); await p.waitForFunction('window.__ore && __ore.game && __ore.picker');
    await p.evaluate(() => { try { localStorage.clear(); } catch { /* none */ } }); await p.reload(); await p.waitForFunction('window.__ore && __ore.game && __ore.picker');
    await p.evaluate(() => (document.querySelector('#fHome .plate[data-to="skirm"]'))?.click());
    await p.evaluate(() => __ore.picker.pictures()); await p.waitForTimeout(2500);
    if (DUMMY) await p.evaluate(n => { const s = document.getElementById('mpStrip'), src = [...s.querySelectorAll('.mpc')]; for (let i = 0; i < n; i++) { const c = src[i % src.length].cloneNode(true); c.classList.remove('on'); c.dataset.b = String(90 + i); c.style.filter = 'hue-rotate(' + (70 + i * 90) + 'deg)'; const pl = c.querySelector('.pl'); if (pl) pl.textContent = ['Stand-in map one', 'Stand-in map two', 'Stand-in map three'][i % 3]; s.appendChild(c); } }, DUMMY);
    const r = await p.evaluate(() => { const s = document.getElementById('mpStrip'), c = [...s.querySelectorAll('.mpc')].map(e => e.getBoundingClientRect()); return { cards: c.map(x => `${Math.round(x.width)}x${Math.round(x.height)}@${Math.round(x.left)},${Math.round(x.top)}`), pic: [...s.querySelectorAll('.mpc')].map(e => !!e.style.backgroundImage) }; });
    const f = join(OUT, `picker-${w}x${h}${DUMMY ? '-' + (r.cards.length) : ''}.jpg`); await p.screenshot({ path: f, type: 'jpeg', quality: 88 }); console.log(f, JSON.stringify(r)); await p.close();
  }
} finally { await b.close(); srv.close(); }

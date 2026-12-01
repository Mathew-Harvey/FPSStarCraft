// The pictures on the Skirmish screen's map cards: each map's landmark from a low three-quarter angle, in the map's own light and weather
// (Needle's Eye at golden hour, Switchback in the storm with its lamps lit, Glass Flats at noon), drawn by the game and saved as
// assets/menu/map-<base>.webp. The build puts every assets/menu/*.webp in the page's CSS (--map0, --map1, ...), and src/mappicker.ts
// shows that picture on the card; a map with no file gets a picture taken in the browser instead.
// Run: npm run build && node tools/intro/heroes.mjs [maps, e.g. 0,2: default every skirmish map] [out=assets/menu]   (then build again to put them in the page)
// One browser at a time. 1280x800 (16:10, the card's shape), quality High.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const [maps0 = '', out = 'assets/menu'] = process.argv.slice(2);
const dist = resolve(process.env.DIST || 'dist'); mkdirSync(out, { recursive: true });
// The light of each map's picture: the hour (0-24), the weather and how hard it blows.
const LOOK = { 0: { hour: 18.15, wx: 'clear', w: 0 }, 1: { hour: 19.1, wx: 'storm', w: .8 }, 2: { hour: 12.1, wx: 'glare', w: 1 }, 8: { hour: 23.4, wx: 'mist', w: .75 }, 9: { hour: 19.1, wx: 'haze', w: .55 } };
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', webp: 'image/webp', wasm: 'application/wasm', json: 'application/json' };
const srv = createServer((req, res) => { const p = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'play.html', f = join(dist, p); if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'application/octet-stream' }); res.end(readFileSync(f)); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/play.html?art=all`;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
try {
  // Every map with a card on the Skirmish screen, unless some are named.
  let list = maps0 ? maps0.split(',').map(Number) : null;
  if (!list) { const p = await b.newPage(); await p.goto(url); await p.waitForFunction('window.__ore && __ore.picker', null, { timeout: 600000 }); list = await p.evaluate(() => [...document.querySelectorAll('#mpStrip .mpc')].map(e => +e.dataset.b)); await p.close(); }
  for (const m of list) {
    // A page of its own for each map: a second match started on the same page does not come up clean.
    const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }); p.setDefaultTimeout(600000);
    p.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)));
    await p.addInitScript(() => { try { localStorage.setItem('ore-else', JSON.stringify({ q: 3 })); } catch { /* none */ } });
    await p.goto(url); await p.waitForFunction('window.__ore && __ore.game', null, { timeout: 600000 });
    // A fresh skirmish on this map with nothing drawing on its own and nothing over the picture.
    await p.evaluate(m => { const o = __ore; o.setFree(true); o.pickSide(0, 0); o.pickMap(m); o.start(); o.hold(true); for (const id of ['menu', 'hud', 'cards', 'feed', 'mpCard', 'fly']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; } }, m);
    await p.waitForTimeout(800);
    const r = await p.evaluate(({ L }) => {
      const g = __ore.game, pipe = __ore.pipe, cam = g.cam; g.phase = 'paused'; g.noRender = true; pipe.flash = 0; g.hourFix = L.hour; g.wxFix = L.wx === 'clear' ? undefined : L.wx;
      for (const u of g.units) u.obj.visible = false; if (g.me) g.me.obj.visible = false; for (const k in g.vm) g.vm[k].visible = false;
      const v = __ore.fly.heroShot(g); cam.fov = v.fov; cam.aspect = pipe.w / pipe.h; cam.position.copy(v.pos); cam.lookAt(v.look); cam.near = .06; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      const draw = () => { pipe.time += 1 / 30; pipe.setSky(L.hour, L.wx, L.w); for (const f of g.anim) f(pipe.time); g.lamps(cam.position); pipe.draw(g.scene, cam, v.look, 160, true); };
      for (let i = 0; i < 4; i++) draw();
      // On the storm map, wait for a flash to pass rather than catch one: the picture is the storm, not the bolt.
      for (let i = 0; i < 400 && (pipe.flashK || 0) > .02; i++) { pipe.time += .05; draw(); }
      draw(); return { png: document.getElementById('c').toDataURL('image/png'), flash: pipe.flashK || 0, name: __ore.MAP().name };
    }, { L: LOOK[m] || { hour: 12, wx: 'clear', w: 0 } });
    const png = join(out, `map-${m}.png`), webp = join(out, `map-${m}.webp`); writeFileSync(png, Buffer.from(r.png.split(',')[1], 'base64'));
    execFileSync('python3', ['-c', 'import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert("RGB")\nim.save(sys.argv[2],"WEBP",quality=80,method=6)\nimport os\nos.remove(sys.argv[1])', png, webp]);
    console.log(`${webp}: ${r.name}, ${(LOOK[m] || { hour: 12 }).hour} h, ${(LOOK[m] || { wx: 'clear' }).wx}, flash ${r.flash.toFixed(2)}, ${statSync(webp).size} bytes`);
    await p.close();
  }
} finally { await b.close(); srv.close(); }

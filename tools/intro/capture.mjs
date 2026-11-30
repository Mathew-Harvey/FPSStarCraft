// Pictures of each skirmish map's opening flight (src/flyover.ts), stepped by hand at the intro's own fixed step so every run gives
// the same frames: one 1600x900 frame for every second (<map>-<ss>.jpg), a contact sheet per map, an mp4 per map made from frames at
// FPS frames a second (when ffmpeg is there), the Maps screen and the map card at the end.
// Run with: npm run build && node tools/intro/capture.mjs [out folder]
//   DIST=folder   serve a copy of dist/ instead (so the game can be rebuilt while a capture runs)
//   MAPS=0,1      only these map bases     FPS=15   frames a second for the videos (0: no video)     VIDEO=1024x576   the videos' size     PAIR=you,foe   the sides (#sides, #foes button numbers)
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, rmSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = resolve(new URL('../..', import.meta.url).pathname), dist = resolve(process.env.DIST || join(root, 'dist'));
const OUT = resolve(process.argv[2] || 'intro-shots'), FPS = +(process.env.FPS ?? 15), [VW, VH] = (process.env.VIDEO || '1024x576').split('x').map(Number), PAIR = (process.env.PAIR || '0,0').split(',').map(Number);
mkdirSync(OUT, { recursive: true });
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', webp: 'image/webp', wasm: 'application/wasm', json: 'application/json' };
const srv = createServer((req, res) => { const path = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'play.html', file = join(dist, path);
  if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPE[path.split('.').pop()] || 'application/octet-stream' }); res.end(readFileSync(file)); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/play.html?art=all`;
const ffmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
const slug = n => n.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
try {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); p.setDefaultTimeout(0);
  p.on('pageerror', e => log('[pageerror]', e.message.slice(0, 400)));
  await p.goto(url); await p.waitForFunction('window.__ore && __ore.game && __ore.picker');
  // Picture quality High: left on Auto, the game lowers its render scale and drops anti-aliasing on a slow (software) renderer, and the
  // pictures come out stair-stepped. The film itself never changes the render scale.
  await p.evaluate(() => { try { localStorage.clear(); localStorage.setItem('ore-else', JSON.stringify({ q: 3 })); } catch { /* none */ } }); await p.reload(); await p.waitForFunction('window.__ore && __ore.game && __ore.picker');
  // The floating words animate with CSS: still pictures want them where they land.
  await p.addStyleTag({ content: '#feed div{animation:none!important} #fly *{transition:none!important}' });
  const bases = await p.evaluate(() => __ore.picker.strip.querySelectorAll('.mpc').length ? [...__ore.picker.strip.querySelectorAll('.mpc')].map(e => +e.dataset.b) : []);
  const want = process.env.MAPS ? process.env.MAPS.split(',').map(Number) : bases;
  // The Maps screen, with each card's picture taken from the game.
  await p.evaluate(([you, foe]) => { __ore.hold(true); document.querySelectorAll('#sides button')[you].click(); document.querySelectorAll('#foes button')[foe].click(); }, PAIR);
  await p.evaluate(() => (document.querySelector('#fHome .plate[data-to="skirm"]'))?.click());
  log('pictures taken in the browser (maps with no assets/menu picture):', await p.evaluate(() => __ore.picker.pictures()));
  await p.evaluate(() => { __ore.hold(false); }); await p.waitForTimeout(1500); await p.evaluate(() => { const s = document.getElementById('mpStrip'); s?.scrollIntoView({ block: 'center' }); });
  await p.waitForTimeout(800); await p.screenshot({ path: join(OUT, 'picker.jpg'), type: 'jpeg', quality: 88 }); log('picker.jpg');
  const settle = () => p.evaluate(() => { __ore.hold(false); return new Promise(r => { let n = 12; const f = () => --n ? requestAnimationFrame(f) : r(); requestAnimationFrame(f); }); }).then(() => p.waitForTimeout(500));
  const begin = m => p.evaluate(m => { __ore.hold(true); __ore.picker.clearSeen(); __ore.picker.choose(m); __ore.fly.held = true; return __ore.MAP().name; }, m);
  for (const m of want) {
    const s = slug(await begin(m));
    // The first pictures of a new world can come out black while the page settles: let it draw a few before the first one is kept.
    await settle();
    // One still a second at full size. A frame drawn inside a call is not always the one the screenshot gets (now and then it came
    // out black), so the page's own loop draws it: the intro is held, so the loop only draws and does not move anything.
    for (let t = 0; t < 40; t++) {
      await p.evaluate(t => { __ore.fly.to(t, false); __ore.hold(false); }, t);
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
      const f = join(OUT, `${s}-${String(t).padStart(2, '0')}.jpg`); await p.screenshot({ path: f, type: 'jpeg', quality: 88 }); log(f);
      await p.evaluate(() => __ore.hold(true));
    }
    await p.evaluate(() => { __ore.fly.to(40, false); __ore.hold(false); }); await p.waitForTimeout(1500); await p.screenshot({ path: join(OUT, `${s}-card.jpg`), type: 'jpeg', quality: 88 });
    const st = await p.evaluate(() => __ore.fly.state()); log(s, JSON.stringify(st)); log(s, 'drawn at', await p.evaluate(() => `${__ore.pipe.w}x${__ore.pipe.h} for a ${innerWidth}x${innerHeight} page`));
    try { execFileSync('python3', [join(root, 'tools/intro/sheet.py'), OUT, s]); log(`${s}-sheet.jpg`); } catch (e) { log('no contact sheet:', e.message.slice(0, 200)); }
    // The video: the same intro again (it plays the same every time), FPS frames a second at a smaller size, each drawn in the call that
    // steps to it (the loop's way costs three draws a frame). A frame that comes out black is replaced by the one before it.
    if (FPS > 0 && ffmpeg) {
      const frames = join(OUT, `.frames-${s}`); rmSync(frames, { recursive: true, force: true }); mkdirSync(frames, { recursive: true });
      await p.setViewportSize({ width: VW, height: VH }); await begin(m); await settle(); await p.evaluate(() => __ore.hold(true));
      const flashes = [];
      for (let i = 0; i <= 40 * FPS; i++) { flashes.push(await p.evaluate(t => { __ore.fly.to(t, true); const q = __ore.pipe; return +Math.max(q.flashK || 0, q.flash || 0).toFixed(3); }, i / FPS)); await p.screenshot({ path: join(frames, `f${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 86 }); if (i % 75 === 0) log(s, 'video', i); }
      // How bright the lightning or the white flash of a cut was in each frame, so the patch count can leave those frames' white out.
      writeFileSync(join(frames, 'flash.json'), JSON.stringify(flashes));
      log(s, execFileSync('python3', [join(root, 'tools/intro/unblack.py'), frames]).toString().trim());
      log(s, execFileSync('python3', [join(root, 'tools/intro/blobs.py'), frames]).toString().trim());
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, 'f%04d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-movflags', '+faststart', join(OUT, `${s}.mp4`)]);
      rmSync(frames, { recursive: true, force: true }); log(`${s}.mp4`); await p.setViewportSize({ width: 1600, height: 900 });
    }
  }
  // The map card with Play, for the last map, after a skip straight to the last shot.
  await p.evaluate(() => { __ore.fly.held = false; __ore.hold(false); }); await p.waitForTimeout(2500); await p.screenshot({ path: join(OUT, 'map-card.jpg'), type: 'jpeg', quality: 88 }); log('map-card.jpg');
  log('done:', readdirSync(OUT).filter(f => !f.startsWith('.')).length, 'files in', OUT);
} finally { await b.close(); srv.close(); }

// Pictures of the three skirmish maps for judging their looks: for each map, first person on the road looking at the landmark, first person in
// the home yard, the command view over the middle, the full map, a close look at the landmark, and the road shot again at a second hour (night,
// or a lightning flash on a storm map). It also measures the world's triangles and how long a frame takes on this bench.
// Run: npm run build && node tools/themes/shots.mjs <out dir> <before|after> [maps=0,1,2] [shots=road,yard,command,map,mark,second]
// DIST=<folder> shoots another build (a copy of dist from before a change). Pictures are 1600x900 at deviceScaleFactor 1, quality High.
// One browser at a time: software drawing takes a few seconds a frame and two pages starve each other.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const [out = 'shots', tag = 'after', maps0 = '0,1,2', shots0 = 'road,yard,command,map,mark,second'] = process.argv.slice(2);
const dist = resolve(process.env.DIST || 'dist'), NAMES = ['needles-eye', 'switchback', 'glass-flats'];
mkdirSync(out, { recursive: true });
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', webp: 'image/webp', wasm: 'application/wasm', json: 'application/json' };
const srv = createServer((req, res) => { const p = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'play.html', f = join(dist, p); if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPE[p.split('.').pop()] || 'application/octet-stream' }); res.end(readFileSync(f)); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/play.html?art=all`;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
const report = [];
try {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 }); p.setDefaultTimeout(600000);
  p.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300))); p.on('console', e => { const t = e.text(); if (/shader|error|ERROR/i.test(t)) console.log('[console]', t.slice(0, 600)); });
  await p.addInitScript(() => { try { localStorage.setItem('ore-else', JSON.stringify({ q: 3 })); } catch { /* none */ } });
  await p.goto(url); await p.waitForFunction('window.__ore && __ore.game', null, { timeout: 600000 });
  for (const m of maps0.split(',').map(Number)) {
    // A fresh skirmish on this map, Ironhold at the yard against the Veyl, with nothing drawing on its own.
    await p.evaluate(m => { const o = __ore; o.setFree(true); o.pickSide(0, 0); o.pickMap(m); o.start(); o.hold(true); for (const id of ['menu', 'hud', 'cards', 'feed']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; } }, m);
    await p.waitForTimeout(800);
    // The landmark: the map says where it is once it has a look of its own; before that the same spot is worked out the same way.
    const info = await p.evaluate(m => { const g = __ore.game, M = __ore.MAP(); g.phase = 'paused'; g.introT = 0; g.drawT = 0;
      const R = { x: M.roads[0][0], z: M.roads[0][1] }, E = { x: M.roads[0][2], z: M.roads[0][3] }, L = Math.hypot(E.x - R.x, E.z - R.z), dx = (E.x - R.x) / L, dz = (E.z - R.z) / L;
      const along = (s, off = 0) => [R.x + dx * (s + 25) - dz * off, R.z + dz * (s + 25) + dx * off];   // the painted road starts 25 m behind the yard end
      const mark = M.mark || (M.arch ? along(M.arch) : along((L - 66) * .5, 0));
      return { mark, dx, dz, name: M.name, theme: M.theme || '-', hour0: 12 + M.dusk * 10, along: [R.x, R.z] }; }, m);
    console.log(`map ${m} ${info.name} theme ${info.theme} mark ${info.mark.map(v => v.toFixed(1))}`);
    const HOUR = { before: [12 + [0.3, .55, .1][m] * 10, 12 + [0.3, .55, .1][m] * 10, 12 + [0.3, .55, .1][m] * 10], after: [16.9, 18.1, 12.6] }[tag]?.[m] ?? info.hour0;
    const WX = tag === 'after' ? ['haze', 'storm', 'glare'][m] : 'clear', WXK = tag === 'after' ? [.8, 1, 1][m] : 0;
    const [mx, mz] = info.mark, { dx, dz } = info;
    // the road shot stands on the road 34 m short of the landmark, whether the landmark is on the road or beside it
    const sm = (mx - info.along[0]) * dx + (mz - info.along[1]) * dz, rx = info.along[0] + dx * (sm - 34) + dz * 1.2, rz = info.along[1] + dz * (sm - 34) - dx * 1.2;
    const views = {
      road: { pos: [rx, 1.7, rz], look: [mx, 5, mz], fov: 68 },
      yard: { pos: [-15, 1.7, 21], look: [4, 3.2, -1], fov: 68 },
      mark: tag === 'after' && m === 2 ? { pos: [mx - dx * 52 + dz * 30, 5, mz - dz * 52 - dx * 30], look: [mx, 7, mz], fov: 62 } : tag === 'after' && m === 1 ? { pos: [mx - dx * 15 - dz * 15, 9, mz - dz * 15 + dx * 15], look: [mx, 1, mz], fov: 60 } : { pos: [mx - dx * 14 + dz * 2.2, 2.0, mz - dz * 14 - dx * 2.2], look: [mx, 8.5, mz], fov: 64 },
      second: { pos: [rx, 1.7, rz], look: [mx, 5, mz], fov: 68 },
    };
    for (const s of shots0.split(',')) {
      const file = `${out}/${NAMES[m]}-${tag}-${s}.jpg`;
      const r = await p.evaluate(async ({ s, v, mark, HOUR, WX, WXK, m, tag }) => {
        const g = __ore.game, pipe = __ore.pipe, cam = g.cam; g.phase = 'paused'; g.noRender = true; pipe.flash = 0;
        const second = s === 'second', night = second && m !== 1;
        g.hourFix = night ? 23.2 : HOUR; g.wxFix = second && m === 1 ? (tag === 'after' ? 'storm' : 'dust') : WXK > 0 ? WX : undefined;
        const tris = () => { let n = 0; g.scene.traverse(o => { if (o.isMesh && o.visible && o.geometry) { const gg = o.geometry, c = gg.index ? gg.index.count : gg.attributes.position.count; n += c / 3 * (o.isInstancedMesh ? o.count : 1); } }); return Math.round(n); };
        let drawn = 0; const info = pipe.renderer.info; info.autoReset = false; const gl = pipe.renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (s === 'command' || s === 'map') {
          // The game's own view from above, looking at the middle of the map, with nothing hidden by the fog of what the crew has seen.
          const C = g.cmd; C.caster = true; C.z = C.zt = s === 'map' ? 1 : .55; C.focus.set((mark[0] + 0) * .5 + mark[0] * .5, 0, mark[1]); if (s === 'map') C.focus.set(__ore.MAP().mid[0], 0, __ore.MAP().mid[1]);
          for (let i = 0; i < 3; i++) { pipe.time += 1 / 30; g.render(1 / 30); }
          info.reset(); const t0 = performance.now(); pipe.time += 1 / 30; g.render(1 / 30); sync(); const ms = performance.now() - t0; drawn = info.render.triangles; C.z = C.zt = 0; C.caster = false;
          return { ms, drawn, world: tris(), jpg: document.getElementById('c').toDataURL('image/jpeg', .9) };
        }
        cam.fov = v.fov; cam.aspect = pipe.w / pipe.h; cam.position.set(v.pos[0], v.pos[1], v.pos[2]); cam.lookAt(v.look[0], v.look[1], v.look[2]); cam.near = .06; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        if (g.me) g.me.obj.visible = false;
        for (const k in g.vm) g.vm[k].visible = false;
        const sky = () => { const fix = g.hourFix; pipe.setSky(fix, g.wxFix || 'clear', g.wxFix ? (second && m === 1 ? 1 : WXK) : 0); };
        // A lightning flash: step the clock without drawing until the sky is at its brightest.
        if (second && m === 1) { for (let i = 0; i < 4000; i++) { pipe.time += .02; sky(); if (pipe.flashK > .95) break; } }
        const draw = () => { sky(); if (second && m === 1 && pipe.skyx) { const f = cam.getWorldDirection(cam.position.clone()); pipe.skyx.flashA = Math.atan2(-f.x, -f.z) + .3; } for (const f of g.anim) f(pipe.time); g.lamps(cam.position); pipe.draw(g.scene, cam, cam.position.clone().set(v.look[0], 0, v.look[2]), 120, true); };
        draw(); draw(); const T = []; for (let i = 0; i < (s === 'road' ? 4 : 1); i++) { info.reset(); const t0 = performance.now(); draw(); sync(); T.push(performance.now() - t0); drawn = info.render.triangles; }
        T.sort((a, b) => a - b); return { ms: T[T.length >> 1], drawn, world: tris(), flash: pipe.flashK, jpg: document.getElementById('c').toDataURL('image/jpeg', .9) };
      }, { s, v: views[s] || views.road, mark: info.mark, HOUR, WX, WXK, m, tag });
      writeFileSync(file, Buffer.from(r.jpg.split(',')[1], 'base64')); delete r.jpg;
      report.push({ map: m, shot: s, ...r }); console.log(`${file}: frame ${r.ms.toFixed(0)} ms, ${r.drawn} triangles drawn, ${r.world} in the scene${r.flash !== undefined ? `, flash ${r.flash.toFixed(2)}` : ''}`);
    }
  }
} finally { await b.close(); srv.close(); }
writeFileSync(`${out}/measure-${tag}.json`, JSON.stringify(report, null, 1));

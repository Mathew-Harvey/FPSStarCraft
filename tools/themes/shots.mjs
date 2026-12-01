// Pictures of the three skirmish maps for judging their looks: for each map, first person on the road looking at the landmark, first person in
// the home yard, the command view over the middle, the full map, a close look at the landmark, and the road shot again at a second hour (night,
// or a lightning flash on a storm map). Extra shots: squads (a squad of each faction by the road, in the command view), ash and spore (the
// air full of that kind of speck, first person in the yard; saved as specks-<kind>.jpg). It also measures the world's triangles and how long a frame takes on this bench.
// Run: npm run build && node tools/themes/shots.mjs <out dir> <before|after> [maps=0,1,2] [shots=road,yard,command,map,mark,second]
// DIST=<folder> shoots another build (a copy of dist from before a change). Pictures are 1600x900 at deviceScaleFactor 1, quality High.
// One browser at a time: software drawing takes a few seconds a frame and two pages starve each other.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const [out = 'shots', tag = 'after', maps0 = '0,1,2', shots0 = 'road,yard,command,map,mark,second'] = process.argv.slice(2);
const dist = resolve(process.env.DIST || 'dist'), NAMES = ['needles-eye', 'switchback', 'glass-flats', , , , 'crossing', 'wheel', 'capwood', 'slagworks'];
// Stage two's maps (8 and 9) keep the same shots under their own names (<map>-<shot>.jpg, any tag), at their fixed hour and weather, and their
// second shot is a second place rather than a second hour: down the north lane in Capwood, at a bridge over the lava in the Slagworks.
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
    // The team maps (6 and 7) borrow a look each, at their own hour: shot at the hour a match starts, in clear air, named <map>-<shot>.jpg.
    const NEW = m >= 8, TEAM = m === 6 || m === 7, HOUR0 = NEW ? [23.4, 19.1][m - 8] : TEAM ? [8.1, 19.4][m - 6] : 0;
    const HOUR = NEW || TEAM ? HOUR0 : { before: [12 + [0.3, .55, .1][m] * 10, 12 + [0.3, .55, .1][m] * 10, 12 + [0.3, .55, .1][m] * 10], after: [16.9, 18.1, 12.6] }[tag]?.[m] ?? info.hour0;
    const WX = NEW ? ['mist', 'haze'][m - 8] : TEAM ? 'clear' : tag === 'after' ? ['haze', 'storm', 'glare'][m] : 'clear', WXK = NEW ? [.75, .55][m - 8] : TEAM ? 0 : tag === 'after' ? [.8, 1, 1][m] : 0;
    const [mx, mz] = info.mark, { dx, dz } = info;
    // the road shot stands on the road 34 m short of the landmark, whether the landmark is on the road or beside it
    const sm = (mx - info.along[0]) * dx + (mz - info.along[1]) * dz, rx = info.along[0] + dx * (sm - 34) + dz * 1.2, rz = info.along[1] + dz * (sm - 34) - dx * 1.2;
    // the new maps' own places: across the road from the landmark, down the north lane, at the bridge nearest the middle of the road
    const extra = NEW ? await p.evaluate(m => { const M = __ore.MAP(), T = __ore.ter(), R = { x: M.roads[0][0], z: M.roads[0][1] }, E = { x: M.roads[0][2], z: M.roads[0][3] }, L = Math.hypot(E.x - R.x, E.z - R.z), dx = (E.x - R.x) / L, dz = (E.z - R.z) / L;
      const fl = M.flank, a = fl[Math.max(0, Math.floor(fl.length / 2) - 1)], b = fl[Math.min(fl.length - 1, Math.floor(fl.length / 2))];
      let br = null; const by = {}; for (const B of T.bars) (by[B.line] = by[B.line] || []).push(B);
      const mid = [R.x + dx * L / 2, R.z + dz * L / 2];
      for (const k in by) { const bs = by[k]; for (let j = 0; j + 1 < bs.length; j++) { const B = bs[j], N = bs[j + 1]; if (N.i - B.i < 2) continue; const gl = Math.hypot(N.ax - B.bx, N.az - B.bz); if (gl > 24) continue; const x = (B.bx + N.ax) / 2, z = (B.bz + N.az) / 2, d = Math.hypot(x - mid[0], z - mid[1]); if (!br || d < br.d) br = { x, z, d, ux: (N.ax - B.bx) / gl, uz: (N.az - B.bz) / gl }; } }
      return { lane: [a, b], br }; }, m) : null;
    const views = {
      road: { pos: [rx, 1.7, rz], look: [mx, 5, mz], fov: 68 },
      yard: { pos: [-15, 1.7, 21], look: [4, 3.2, -1], fov: 68 },
      // the canyon's landmark after: from the far side of the arch, looking into a low sun, so the light comes through it in shafts
      mark: tag === 'after' && m === 0 ? { pos: [mx, 2, mz], look: [mx, 6, mz], fov: 66, sun: 1, dx, dz } : tag === 'after' && m === 2 ? { pos: [mx - dx * 52 + dz * 30, 5, mz - dz * 52 - dx * 30], look: [mx, 7, mz], fov: 62 } : tag === 'after' && m === 1 ? { pos: [mx - dx * 15 - dz * 15, 9, mz - dz * 15 + dx * 15], look: [mx, 1, mz], fov: 60 } : { pos: [mx - dx * 14 + dz * 2.2, 2.0, mz - dz * 14 - dx * 2.2], look: [mx, 8.5, mz], fov: 64 },
      // the glass night looks at the ring of pillars with the planet over them, so its reflection lies in the plates in front
      second: tag === 'after' && m === 2 ? { pos: [mx - .447 * 60 - .894 * 14, 1.7, mz + .894 * 60 - .447 * 14], look: [mx - .894 * 14, 8, mz - .447 * 14], fov: 68 } : { pos: [rx, 1.7, rz], look: [mx, 5, mz], fov: 68 },
      // the team maps' landmark stands over the middle where the roads meet: from beside the road in, looking up at it
      ...(TEAM ? { mark: { pos: [mx - dx * 30 + dz * 9, 2, mz - dz * 30 - dx * 9], look: [mx, 12, mz], fov: 66 }, road: { pos: [rx, 1.7, rz], look: [mx, 9, mz], fov: 68 } } : {}),
      ...(NEW ? { road: { pos: [rx, 1.7, rz], look: [mx, m === 9 ? 12 : 8, mz], fov: 68 } } : {}),
      ...(m === 8 ? { mark: { pos: [mx - dx * 18 + dz * 8, 1.8, mz - dz * 18 - dx * 8], look: [mx - dz * 18, 9, mz + dx * 18], fov: 70 }, second: { pos: [extra.lane[0][0], 1.7, extra.lane[0][1]], look: [extra.lane[1][0], 4, extra.lane[1][1]], fov: 68 } } : {}),
      ...(m === 9 ? { mark: { pos: [mx + (info.along[0] + dx * sm - mx) * 1.5 + dx * 14, 2.2, mz + (info.along[1] + dz * sm - mz) * 1.5 + dz * 14], look: [mx, 13, mz], fov: 66 },
        second: extra.br ? { pos: [extra.br.x - extra.br.uz * 20 + extra.br.ux * 3, 2.2, extra.br.z + extra.br.ux * 20 + extra.br.uz * 3], look: [extra.br.x, 2.5, extra.br.z], fov: 66 } : { pos: [rx, 1.7, rz], look: [mx, 12, mz], fov: 68 } } : {}),
      ash: { pos: [-15, 1.7, 21], look: [4, 4.5, -1], fov: 68 },
      spore: { pos: [-15, 1.7, 21], look: [4, 4.5, -1], fov: 68 },
    };
    for (const s of shots0.split(',')) {
      const file = s === 'ash' || s === 'spore' ? `${out}/specks-${s}.jpg` : NEW || TEAM ? `${out}/${NAMES[m]}-${s}.jpg` : `${out}/${NAMES[m]}-${tag}-${s}.jpg`;
      const r = await p.evaluate(async ({ s, v, mark, HOUR, WX, WXK, m, tag }) => {
        const g = __ore.game, pipe = __ore.pipe, cam = g.cam; g.phase = 'paused'; g.noRender = true; pipe.flash = 0;
        const second = s === 'second' && m < 8, night = second && m !== 1;
        g.hourFix = night ? 23.2 : HOUR; g.wxFix = second && m === 1 ? (tag === 'after' ? 'storm' : 'dust') : WXK > 0 ? WX : undefined;
        const tris = () => { let n = 0; g.scene.traverse(o => { if (o.isMesh && o.visible && o.geometry) { const gg = o.geometry, c = gg.index ? gg.index.count : gg.attributes.position.count; n += c / 3 * (o.isInstancedMesh ? o.count : 1); } }); return Math.round(n); };
        let drawn = 0; const info = pipe.renderer.info; info.autoReset = false; const gl = pipe.renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (s === 'squads') {
          // A squad of each faction standing on the road short of the landmark, five of each, spread a little: how they read on this ground.
          const U = __ore.reg.UNIT, M = __ore.MAP(), R = { x: M.roads[0][0], z: M.roads[0][1] }, E = { x: M.roads[0][2], z: M.roads[0][3] }, L = Math.hypot(E.x - R.x, E.z - R.z), dx = (E.x - R.x) / L, dz = (E.z - R.z) / L;
          const sm = (mark[0] - R.x) * dx + (mark[1] - R.z) * dz;
          for (let f = 0; f < 3; f++) { const kinds = Object.keys(U).filter(k => U[k].team === f && !U[k].air).slice(0, 5), s0 = sm - 46 + f * 11;
            kinds.forEach((k, i) => { const off = (i - 2) * 2.4, a = s0 + (i % 2) * 2.5; try { g.spawn(k, f === 0 ? 0 : 1, R.x + dx * a - dz * off, R.z + dz * a + dx * off); } catch (e) { console.log('spawn ' + k + ' ' + e.message); } }); }
          const C = g.cmd; C.caster = true; C.z = C.zt = .3; C.focus.set(R.x + dx * (sm - 35), 0, R.z + dz * (sm - 35));
          for (let i = 0; i < 3; i++) { pipe.time += 1 / 30; g.render(1 / 30); }
          info.reset(); pipe.time += 1 / 30; g.render(1 / 30); sync(); drawn = info.render.triangles; C.z = C.zt = 0; C.caster = false;
          return { ms: 0, drawn, world: tris(), jpg: document.getElementById('c').toDataURL('image/jpeg', .9) };
        }
        if (s === 'ash' || s === 'spore') { pipe.look.specks = s; pipe.look.speckN = 5; pipe.look.size = 2; pipe.look.speckCol = s === 'ash' ? [.34, .33, .34] : [.7, .95, .6]; g.hourFix = s === 'ash' ? 19.3 : 20.4; }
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
        // stand on the road on the far side of the arch from the sun and look through it, turned part way toward the sun so its shafts come in
        // the arch into a low sun, in clear air: find the hour (on this map, early morning) when a low sun stands most nearly over the road's line, then stand on the road on the
        // far side of the arch and look through its opening, so the light comes through it in shafts
        if (v.sun) { g.wxFix = undefined; let best = null; for (let hh = 5.6; hh <= 19.2; hh += .05) { g.hourFix = hh; sky(); const d = pipe.sunDir, l = Math.hypot(d.x, d.y, d.z) || 1, e = d.y / l, a = Math.abs(d.x * v.dx + d.z * v.dz) / (Math.hypot(d.x, d.z) || 1);
            if (e < .12 || e > .36) continue; const sc = a - Math.abs(e - .3) * .5; if (!best || sc > best.sc) best = { sc, hh }; }
          if (best) g.hourFix = best.hh; sky(); const d = pipe.sunDir, sg = d.x * v.dx + d.z * v.dz >= 0 ? 1 : -1, rx = v.dx * sg, rz = v.dz * sg;
          cam.position.set(mark[0] - rx * 17 + rz * 1.5, 1.7, mark[1] - rz * 17 - rx * 1.5); cam.lookAt(mark[0], 7.5, mark[1]); cam.updateMatrixWorld(); v = { ...v, look: [mark[0], 0, mark[1]] }; console.log('sun hour ' + (best ? best.hh.toFixed(2) : 'none')); }
        // A lightning flash: step the clock without drawing until the sky is at its brightest.
        if (second && m === 1) { for (let i = 0; i < 4000; i++) { pipe.time += .02; sky(); if (pipe.flashK > .95) break; } }
        const draw = () => { sky(); if (second && m === 1 && pipe.skyx) { const f = cam.getWorldDirection(cam.position.clone()); pipe.skyx.flashA = Math.atan2(-f.x, -f.z) + .3; } for (const f of g.anim) f(pipe.time); g.lamps(cam.position); pipe.draw(g.scene, cam, cam.position.clone().set(v.look[0], 0, v.look[2]), 120, true); };
        draw(); draw(); const T = []; for (let i = 0; i < (s === 'road' ? 4 : 1); i++) { info.reset(); const t0 = performance.now(); draw(); sync(); T.push(performance.now() - t0); drawn = info.render.triangles; }
        T.sort((a, b) => a - b); return { ms: T[T.length >> 1], drawn, world: tris(), flash: pipe.flashK, jpg: document.getElementById('c').toDataURL('image/jpeg', .9) };
      }, { s, v: views[s] || views.road, mark: info.mark, HOUR, WX, WXK, m: m >= 8 ? 8 : m, tag });
      writeFileSync(file, Buffer.from(r.jpg.split(',')[1], 'base64')); delete r.jpg;
      report.push({ map: m, shot: s, ...r }); console.log(`${file}: frame ${r.ms.toFixed(0)} ms, ${r.drawn} triangles drawn, ${r.world} in the scene${r.flash !== undefined ? `, flash ${r.flash.toFixed(2)}` : ''}`);
    }
  }
} finally { await b.close(); srv.close(); }
writeFileSync(`${out}/measure-${tag}.json`, JSON.stringify(report, null, 1));

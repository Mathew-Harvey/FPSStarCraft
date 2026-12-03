// Frame time bench: one browser page at 1280x720, three fixed scenes for each side's home, 300 frames each, and for each scene the median
// and 95th percentile frame time, draw calls and triangles (three.js renderer.info, summed over every pass of a frame).
//   quiet  : a driven worker at its own headquarters looking across the base, nobody fighting
//   fight  : a driven fighter looking at 40 bodies (20 a side) fighting 25 m in front of it
//   command: the command view lifted over the player's own base
// A frame here is one step of the match (1/60 s of match time) with its drawing, closed by reading one pixel back so the drawing has really
// finished before the clock is read. The page's own animation loop is held off while the bench runs, so nothing else is drawn in between.
// This machine draws in software (no real GPU): absolute times are slow, compare runs by ratio.
// Run: npm run build && node tools/perfbench.mjs [sides, e.g. 0,1,2] [frames] [quality 0-3, default 1 = Low: High draws a frame in about ten seconds here]
//   OUT=file.md also writes the table as Markdown. SHOTS=dir saves one picture of each scene. AB=n adds n pairs of blocks timing the
//   shadow map at 2048 against 1024 texels in the same page (SCENES=quiet runs only that scene).
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const SIDES = (process.argv[2] || '0,1,2').split(',').map(Number), N = +(process.argv[3] || 300), Q = +(process.argv[4] ?? 1), SHOTS = process.env.SHOTS || '', OUT = process.env.OUT || '';
const NAMES = ['Ironhold', 'Veyl', 'Gloam'], AB_BLOCKS = +(process.env.AB || 0) * 2;
/** The built game to serve: dist/ unless DIST names another copy (a saved build from before a change, to compare against). */
const DIST = resolve(process.env.DIST || join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')), TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', webp: 'image/webp', wasm: 'application/wasm', json: 'application/json' };
const srv = createServer((req, res) => { const path = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'play.html', file = join(DIST, path);
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPE[path.split('.').pop()] || 'application/octet-stream' }); res.end(readFileSync(file)); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); srv.unref(); const base = `http://127.0.0.1:${srv.address().port}/`;
const b = await chromium.launch({ args: ['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const rows = [];
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(900000);
  p.on('pageerror', e => console.log('FAIL page error: ' + e.message.slice(0, 300)));
  await p.goto(base + 'play.html'); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(q => localStorage.setItem('ore-else', JSON.stringify({ q, hn: 3 })), Q); await p.reload(); await p.waitForFunction('window.__ore && __ore.game');
  for (const F of SIDES) {
    await p.evaluate(F => { __ore.setFree(true); __ore.pickSide(F, 0); __ore.pickMap(0); __ore.start(); }, F);
    console.log(`(${NAMES[F]}: starting the match)`);
    await p.waitForFunction(() => !document.getElementById('artLoad') && __ore.game.me && (!__ore.split() || __ore.split().host), null, { timeout: 900000 });
    await p.evaluate(() => __ore.flushIcons());   // the map's small pictures are drawn now, not a few each frame during the timing
    // The page's own loop steps the match only while `benchRun` is set; the bench steps it itself.
    await p.evaluate(() => {
      const g = __ore.game, S = __ore.split(); window.benchRun = true;
      if (!g.benchWrap) { g.benchWrap = true; const up0 = g.update.bind(g); g.update = dt => { if (window.benchRun) up0(dt); }; g.up0 = up0; }
      if (S && !S.benchWrap) { S.benchWrap = true; const f0 = S.frame.bind(S); S.frame = dt => { if (window.benchRun) f0(dt); }; S.f0 = f0; }
      g.introT = 0; g.hourFix = 15; g.wxFix = 'clear'; g.truce = true;
      window.stepB = (n, draw) => { const g = __ore.game, S = __ore.split(); for (let i = 0; i < n; i++) { if (g.phase === 'card') g.phase = 'play'; S?.f0(1 / 60); g.noRender = !draw; g.up0(1 / 60); } g.noRender = false; };
      window.benchRun = false;
    });
    const scenes = (process.env.SCENES || 'quiet,fight,command').split(',');
    for (const sc of scenes) {
      console.log(`(${NAMES[F]} ${sc}: staging)`);
      await p.evaluate(([sc, F]) => {
        const g = __ore.game, H = __ore.split()?.host || g, T = g.myTeam, hq = g.buildings.find(b => b.team === T && b.alive), eh = g.buildings.find(b => b.team !== T && b.alive);
        let dx = eh.pos.x - hq.pos.x, dz = eh.pos.z - hq.pos.z; const L = Math.hypot(dx, dz); dx /= L; dz /= L;
        const drive = kind => { const u0 = H.spawn(kind, T, hq.pos.x + dx * 26, hq.pos.z + dz * 26); stepB(4, false); const me = g.uById?.get(u0.id) || u0; g.possess(me, true); g.phase = 'play'; stepB(4, false); return me; };
        if (g.cmd.on) { g.pressed.add(__ore.keys.ck('fp')); stepB(40, false); }
        const WORK = ['rigger', 'tender', 'grazer'], FIGHT = [['linesman', 'breacher', 'longshot'], ['cantor', 'lancer', 'tuner'], ['snapper', 'quillback', 'keeper']];
        if (sc === 'quiet') { drive(WORK[F]); g.yaw = Math.atan2(hq.pos.x - g.me.pos.x, hq.pos.z - g.me.pos.z); g.pitch = -.08; }
        if (sc === 'fight') {
          drive(FIGHT[F][0]); const foeT = eh.team, fo = F === 0 ? 1 : F;   // the match's foe is the same side as the home, except for Ironhold (the Veyl)
          window.benchFoes = [];
          for (let i = 0; i < 20; i++) { const s = (i % 5 - 2) * 3, row = Math.floor(i / 5);
            const a = H.spawn(FIGHT[F][i % 3], T, g.me.pos.x + dx * (18 + row * 2) - dz * s, g.me.pos.z + dz * (18 + row * 2) + dx * s);
            const e = H.spawn(FIGHT[fo][i % 3], foeT, g.me.pos.x + dx * (32 + row * 2) - dz * s, g.me.pos.z + dz * (32 + row * 2) + dx * s);
            for (const u of [a, e]) { u.maxHp = u.hp = 1e6; benchFoes.push(u); } }
          g.yaw = Math.atan2(dx, dz); g.pitch = -.04; stepB(30, false);
        }
        if (sc === 'command') { drive(WORK[F]); g.pressed.add('KeyN'); stepB(60, false); g.cmd.focus?.set(hq.pos.x, 0, hq.pos.z); }
        stepB(20, false);
      }, [sc, F]);
      // 300 frames, one to a call (the browser holds every picture drawn inside one call until the call ends), each one timed to the pixel read that ends it.
      console.log(`(${NAMES[F]} ${sc}: timing)`); const times = [], calls = [], tris = [];
      for (let k = 0; k < N; k++) {
        const r = await p.evaluate(n => { const g = __ore.game, R = __ore.pipe.renderer, gl = R.getContext(), px = new Uint8Array(4), out = [];
          R.info.autoReset = false;
          for (let i = 0; i < n; i++) { R.info.reset(); const t0 = performance.now(); stepB(1, true); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); out.push([performance.now() - t0, R.info.render.calls, R.info.render.triangles]); }
          R.info.autoReset = true; return out; }, 1);
        for (const [t, c, tr] of r) { times.push(t); calls.push(c); tris.push(tr); }
      }
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/${NAMES[F].toLowerCase()}-${sc}.jpg`, type: 'jpeg', quality: 80 });
      // AB=1: the same scene again with the shadow map at 2048 and at 1024 texels in turn, blocks of 6 frames, so a busy machine slows
      // both alike; the frames that draw the shadow map are counted on their own (Low draws it every third frame).
      if (process.env.AB) { const ab = { 2048: [], 1024: [] };
        const nab = { off: [], on: [] }, NF = +(process.env.NORMFAR || 60);
        for (let blk = 0; blk < AB_BLOCKS; blk++) { const S = blk % 2 ? 1024 : 2048, nf = blk % 2 ? NF : 0; await p.evaluate(([S, nf]) => { __ore.pipe.setShadowSize(S); __ore.pipe.normFar = nf; }, [S, nf]);
          for (let i = 0; i < 6; i++) { const r = await p.evaluate(() => { const P = __ore.pipe, gl = P.renderer.getContext(), px = new Uint8Array(4), sh = P.frameN % P.shadowEvery === 0; const t0 = performance.now(); stepB(1, true); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [performance.now() - t0, sh]; }); if (r[1]) ab[S].push(r[0]); else nab[nf ? 'on' : 'off'].push(r[0]); } }
        await p.evaluate(() => { __ore.pipe.setShadowSize(1024); __ore.pipe.normFar = 0; });
        const m = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] ?? 0; };
        console.log(`${NAMES[F].padEnd(8)} ${sc.padEnd(8)} shadow frames: 2048 median ${m(ab[2048]).toFixed(1)} ms (${ab[2048].length}), 1024 median ${m(ab[1024]).toFixed(1)} ms (${ab[1024].length}), ratio ${(m(ab[1024]) / m(ab[2048])).toFixed(2)}; other frames: normal pass to the far end ${m(nab.off).toFixed(1)} ms, to ${NF} m ${m(nab.on).toFixed(1)} ms, ratio ${(m(nab.on) / m(nab.off)).toFixed(2)}`); }
      const q = (a, f) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };
      const row = { side: NAMES[F], scene: sc, med: q(times, .5), p95: q(times, .95), calls: Math.round(q(calls, .5)), tris: Math.round(q(tris, .5)) };
      rows.push(row); console.log(`${row.side.padEnd(8)} ${row.scene.padEnd(8)} median ${row.med.toFixed(1).padStart(6)} ms  p95 ${row.p95.toFixed(1).padStart(6)} ms  calls ${String(row.calls).padStart(5)}  triangles ${row.tris}`);
    }
    await p.evaluate(() => { window.benchRun = true; __ore.quit(); });
  }
} finally { await b.close(); }
if (OUT) writeFileSync(OUT, `| Side | Scene | Median ms | p95 ms | Draw calls | Triangles |\n|---|---|---|---|---|---|\n${rows.map(r => `| ${r.side} | ${r.scene} | ${r.med.toFixed(1)} | ${r.p95.toFixed(1)} | ${r.calls} | ${r.tris} |`).join('\n')}\n`);
console.log(`perfbench: ${rows.length} scenes, quality ${Q}, ${N} frames each`);

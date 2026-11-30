// The effect kit (src/fx/kit.ts), the far-zoom rules (src/meshes.ts levels and side marks), and the show side of shooting (src/shotfx.ts, src/hud.ts hit marks and numbers). Run after npm run build: node test/fx.mjs
// Puts one of each effect in front of the player, draws first person and the view from high up, and checks each shows, keeps its
// size on screen from high up, and is gone when its time is up. SHOTS=<dir> saves the pictures.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { testPage, oneDrawPerTurn } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const page = await testPage(), SHOTS = process.env.SHOTS || '';
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
try {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.setDefaultTimeout(300000);
  p.on('pageerror', e => { console.log('[pageerror]', e.message.slice(0, 400)); fail.push('page error'); });
  await p.goto(page); await p.waitForFunction('window.__ore && __ore.game'); await oneDrawPerTurn(p);
  await p.evaluate(() => {
    __ore.setFree(true); __ore.pickMap(0); document.querySelectorAll('#diff button')[0].click(); __ore.setRaid(true); __ore.start(); __ore.hold(true);
    const g = __ore.game; g.introT = 0; g.hourFix = 13; g.wxFix = 'clear'; g.truce = true; g.dir.raidIn = 9999; g.dir.auto = false;
    window.step = n => { const g = __ore.game; for (let i = 0; i < n; i++) { if (g.phase === 'card') g.phase = 'play'; g.noRender = i < n - 1; __ore.pipe.must = i === n - 1; g.update(1 / 30); if (window.kit) kit.update(1 / 30); } g.noRender = false; __ore.pipe.flash = 0; };
    window.grab = () => { const c = document.getElementById('c'); const x = document.createElement('canvas'); x.width = 240; x.height = 135; const t = x.getContext('2d'); t.drawImage(c, 0, 0, 240, 135); return t.getImageData(0, 0, 240, 135).data; };
    window.diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) n++; return n; };
    step(30);
  });
  const shot = async n => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.jpg`, type: 'jpeg', quality: 88 }); };

  // ---- one of each, in front of the player
  const r = await p.evaluate(() => {
    const g = __ore.game, F = window.__oreFx, me = g.me, V = me.pos.constructor, fwd = new V(Math.sin(me.yaw), 0, Math.cos(me.yaw));
    const at = (d, s = 0) => new V(me.pos.x + fwd.x * d + fwd.z * s, 0, me.pos.z + fwd.z * d - fwd.x * s);
    g.update(0); const a0 = (step(2), grab());
    window.kit = new F.FxKit(g.scene);
    const T = 30, p1 = at(14, -5), p2 = at(14, 5), p3 = at(22, 0), p4 = at(10, 0);
    const made = {
      tell: kit.add(F.tell({ x: p1.x, z: p1.z, r: 3, time: 2, color: '#ff4f9a' })),
      beam: kit.add(F.beam({ a: p4.clone().setY(1.2), b: p3.clone().setY(1.5), width: .12, color: '#7ff0e4', time: T })),
      orb: kit.add(F.orb({ at: p2.clone().setY(1.6), r: .35, color: '#f2c14a', time: T, pulse: 1 })),
      cloud: kit.add(F.cloud({ x: p3.x + 6, z: p3.z, r: 4, color: '#9fd06a', time: T })),
      pane: kit.add(F.pane({ x0: p2.x - 3, z0: p2.z + 4, x1: p2.x + 3, z1: p2.z + 4, h: 3, color: '#6a55e6', time: T })),
      ring: kit.add(F.ring({ x: p4.x, z: p4.z, r: 6, time: 3, color: '#ffffff' })),
    };
    step(12); const a1 = grab();
    return { n: kit.list.length, changed: diff(a0, a1), kinds: Object.keys(made) };
  });
  check(r.n === 6, `six effects running (${r.kinds.join(', ')})`);
  check(r.changed > 600, `they show in first person (${r.changed} of 32400 sample pixels changed)`);
  await shot('fx-first-person');

  // ---- from high up: sizes held on screen
  const far = await p.evaluate(() => {
    const g = __ore.game, C = g.cmd, kit = window.kit; if (!C) return null;
    C.zt = C.z = .85; C.focus.set(g.me.pos.x, 0, g.me.pos.z); step(3);
    const H = __ore.pipe.h, beam = kit.list.find(f => f.obj.isMesh && f.obj.material.uniforms?.uLen), b = beam.obj, cam = g.cam || null;
    const t = kit.list.find(f => f.obj.isMesh && f.obj.material.uniforms?.uRim);
    return { ink: __ore.pipe.postMat ? __ore.pipe.postMat.uniforms.uFarInk.value : -1, beamW: b.scale.y, rim: t ? t.obj.material.uniforms.uRim.value : 0, lod: __oreLOD.counts.slice(), H };
  });
  if (far) {
    check(far.ink > .5, `the view from high up turns the far-zoom rules on (${far.ink.toFixed(2)})`);
    check(far.beamW > .3, `a beam ${'0.12'} m wide is drawn at least three pixels wide from high up (${far.beamW.toFixed(2)} m)`);
    check(far.rim > .05, `a ground warning's rim keeps three pixels from high up (rim ${far.rim.toFixed(2)} of its radius)`);
    check(far.lod[0] === 0 && far.lod[2] > 0, `bodies seen from high up draw their far model (near ${far.lod[0]}, middle ${far.lod[1]}, far ${far.lod[2]})`);
    await shot('fx-high-up');
    await p.evaluate(() => { const C = __ore.game.cmd; C.zt = C.z = 0; step(20); });
  } else console.log('(no command view in this build: far-zoom checks skipped)');

  // ---- timers
  const end = await p.evaluate(() => { step(100); const a = kit.list.length; for (const f of kit.list) f.update(99); kit.update(0); return { a, b: kit.list.length, left: window.kit.scene.children.filter(o => o.layers && o.renderOrder === 3).length }; });
  check(end.a === 4, `the ground warning and the ring are gone when their time is up (${end.a} left of 6)`);
  check(end.b === 0, 'every effect leaves the scene when finished');

  // ---- veil and borrow on a body
  const vb = await p.evaluate(() => { const g = __ore.game, F = window.__oreFx, u = g.units.find(x => x.alive && x !== g.me); const mats0 = []; u.obj.traverse(o => { if (o.isMesh) mats0.push(o.material); });
    const vis0 = []; u.obj.traverse(o => { if (o.isMesh) vis0.push(o.visible); });
    const off = F.veil(u.obj), off2 = F.veil(u.obj); let shim = 0; u.obj.traverse(o => { if (o.isMesh && o.material.blending === 2) shim++; });
    off(); let still = 0; u.obj.traverse(o => { if (o.isMesh && o.material.blending === 2) still++; }); off2();
    let back = 0, i = 0, vis = 0; u.obj.traverse(o => { if (o.isMesh) { if (o.material === mats0[i]) back++; if (o.visible === vis0[i]) vis++; i++; } }); window.vbStill = still === shim; window.vbVis = vis === mats0.length;
    const bo = F.borrow(u.obj, '#ff4fd0'); bo.update(1); let tinted = 0; u.obj.traverse(o => { if (o.isMesh && o.material.uniforms?.uColor && o.material.uniforms.uColor.value.r > .9 && o.material.uniforms.uColor.value.g < .8) tinted++; }); bo.off();
    return { shim, back, n: mats0.length, tinted, still: window.vbStill, vis: window.vbVis }; });
  check(vb.shim > 0 && vb.back === vb.n && vb.vis, `a hidden body shimmers and gets its own paint and detail levels back after (${vb.shim} parts)`);
  check(vb.still, 'two hiders on one body: it stays hidden until both let go');
  check(vb.tinted > 0, `a taken-over body wears the other side's colour (${vb.tinted} parts)`);

  // ---- a flier gets a shadow on the ground and a height line, and loses them when it lands
  const air = await p.evaluate(() => { const g = __ore.game, F = window.__oreFx, u = g.units.find(x => x.alive && x !== g.me && !x.air);
    u.air = true; u.alt = 7; step(20); const up = F.airShadows(g.scene), y = u.obj.position.y;
    const sh = g.scene.children.find(o => o.isGroup && o.children.length === 2 && o.children[1].geometry?.type === 'CylinderGeometry');
    const line = sh ? sh.children[1].scale.y : 0; window.__flier = u; return { up, y, line }; });
  await shot('flier');
  air.down = await p.evaluate(() => { const u = window.__flier; u.air = false; u.alt = 0; step(30); return window.__oreFx.airShadows(__ore.game.scene); });
  check(air.up === 1 && air.line > 3, `a body in the air has a ground shadow and a line down to it (${air.up} shadow, line ${air.line.toFixed(1)} m, body at ${air.y.toFixed(1)} m)`);
  check(air.down === 0, 'the shadow goes when the body lands');

  // ---- shots (src/shotfx.ts): the streak pool holds under heavy fire, bullet holes cap at their pool, a round past the head cracks
  const sh = await p.evaluate(() => {
    const g = __ore.game, S = g.fx.shot, me = g.me, V = me.pos.constructor; g.noRender = false; for (const k in g.vm) { const d = g.vm[k].userData; if (d.flash) d.flash.visible = false; if (d.flashL) d.flashL.visible = false; }
    // 200 tracers a second for three seconds, from bot-like spots 20 to 60 m off
    let most = 0, least = 1e9; const a = new V(), b = new V();
    for (let i = 0; i < 90; i++) { for (let j = 0; j < 7; j++) { a.set(me.pos.x + 20 + j * 5, 1.5, me.pos.z + 30); b.set(me.pos.x - 20 + j, 1, me.pos.z + 40 + j * 3); g.tracer(a, b); } S.update(1 / 30); most = Math.max(most, S.live); least = Math.min(least, S.live); }
    // 400 bullets into the ground ahead
    for (let i = 0; i < 400; i++) g.fx.surface(new V(me.pos.x + Math.sin(i) * 8, 0, me.pos.z + 6 + (i % 20)), new V(0, -1, 0), 'dirt');
    const marks = S.markCount;
    // a round going past the camera at 1 m, and one 6 m off
    const c = g.cam.position, f = new V(Math.sin(g.yaw), 0, Math.cos(g.yaw)), r = new V(-Math.cos(g.yaw), 0, Math.sin(g.yaw)), w0 = S.whizzes;
    g.time += 1; g.tracer(c.clone().addScaledVector(f, 40).addScaledVector(r, 6), c.clone().addScaledVector(f, -30).addScaledVector(r, 6)); const farW = S.whizzes - w0;
    g.time += 1; g.tracer(c.clone().addScaledVector(f, 40).addScaledVector(r, 1), c.clone().addScaledVector(f, -30).addScaledVector(r, 1)); const nearW = S.whizzes - w0 - farW;
    return { most, least, cap: S.cap, marks, pool: S.marks.length, farW, nearW };
  });
  check(sh.most <= sh.cap && sh.most > 10, `the streak pool never goes past its cap under 210 tracers a second (most ${sh.most} in the air, cap ${sh.cap})`);
  check(sh.marks === sh.pool && sh.pool === 160, `bullet holes stop at their pool and reuse the oldest (${sh.marks} after 400 shots, pool ${sh.pool})`);
  check(sh.nearW === 1 && sh.farW === 0, `a round 1 m past the head cracks by and one 6 m off does not (near ${sh.nearW}, far ${sh.farW})`);

  // ---- hit marks and damage numbers (src/hud.ts)
  const hm = await p.evaluate(async () => {
    const g = __ore.game, h = g.hud, el = () => document.getElementById('hitm').className, wait = ms => new Promise(r => setTimeout(r, ms)), me = g.me, V = me.pos.constructor;
    h.hitmark(false); const hit = el(); await wait(120);
    h.hitmark(true); const crit = el(); await wait(120);
    h.hitmark(false, true, 'Snapper', 23.4); const kill = el(), line = document.getElementById('killline')?.textContent || ''; await wait(400);
    h.hitmark(true, true, 'Snapper', 41); const weak = el(), line2 = document.getElementById('killline')?.textContent || '';
    // rapid hits on one body add up into one number; a hit somewhere else is its own; after a pause a new number starts
    const nums = () => h.floats.filter(f => f.sum !== undefined), at = new V(me.pos.x + 5, 2, me.pos.z + 5), n0 = nums().length;
    for (let i = 0; i < 5; i++) h.damage(at, '7', ''); h.damage(at, 'CRIT 15', 'crit');
    const one = nums().length - n0, top = nums()[nums().length - 1], text = top.el.textContent, cls = top.el.className;
    h.damage(new V(at.x + 10, 2, at.z), '7', ''); const two = nums().length - n0;
    await wait(700); h.damage(at, '7', ''); const three = nums().length - n0;
    return { hit, crit, kill, weak, line, line2, one, text, cls, two, three };
  });
  check(/\bhitm\b/.test(hm.hit) && !/crit|kill/.test(hm.hit), `a hit gets the plain mark (${hm.hit})`);
  check(/\bcrit\b/.test(hm.crit) && !/kill/.test(hm.crit), `a weak-point hit gets the ringed mark (${hm.crit})`);
  check(/\bkill\b/.test(hm.kill) && !/crit/.test(hm.kill) && /SNAPPER/.test(hm.line) && /23 m/.test(hm.line) && !/WEAK/.test(hm.line), `a kill gets the wide mark and a kill line (${hm.kill}; "${hm.line}")`);
  check(/\bkill\b/.test(hm.weak) && /\bcrit\b/.test(hm.weak) && /WEAK POINT/.test(hm.line2), `a weak-point kill says so (${hm.weak}; "${hm.line2}")`);
  check(hm.one === 1 && hm.text === '50' && /crit/.test(hm.cls), `six quick hits on one body read as one number that grew to 50 and went gold (${hm.one} number, "${hm.text}", ${hm.cls})`);
  check(hm.two === 2 && hm.three === 3, `a hit on another body, and a hit after a pause, start numbers of their own (${hm.two}, ${hm.three})`);
} finally { await b.close(); }
console.log(fail.length ? `${fail.length} failed` : 'all passed'); process.exit(fail.length ? 1 : 0);

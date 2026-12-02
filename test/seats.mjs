// Stage 9b in the browser (src/seats.ts, src/sides/show.ts, src/game.ts camera block): the view model's share of the screen at rest for
// every Gloam body and the Breacher (none of it in the centre box, the middle third of the width and height; under 10% of the screen for a
// Gloam body and under 14% for the Breacher), a staged blade hit and miss, and a flier's view pitching with its climb and dive.
// With FRAMES=1 (and SHOTS) it also saves each vehicle's and flier's seat (idle and turning), each close-fighting family's hit and miss,
// and one arc guide a side (FRAMES=gloam,veyl: only those sides).
// Run with: npm run build && node test/seats.mjs   (SHOTS=dir saves pictures; ONLY=kind,kind measures only those)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { serveDist } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const page = (await serveDist()) + 'play.html', SHOTS = process.env.SHOTS || '', ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now(), fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what + (process.env.TIMES ? ` [${((Date.now() - T0) / 1000).toFixed(0)} s]` : '')); if (!ok) fail.push(what); };
const T = { gloam: 10, breacher: 14 };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });

/** A page in a skirmish on `side`, with a stepping helper and a way to drive any body 30 m out from home toward the enemy. */
async function open(side) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(600000);
  p.on('pageerror', e => { console.log('[pageerror]', e.message.slice(0, 400)); fail.push('page error'); });
  await p.goto(page); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(() => localStorage.setItem('ore-else', JSON.stringify({ q: 1, hn: 3 }))); await p.reload(); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(s => { __ore.setFree(true); __ore.pickSide(s, 1); __ore.pickMap(0); __ore.start(); }, side);
  await p.waitForFunction(() => !document.getElementById('artLoad') && __ore.game.me, null, { timeout: 900000 });
  await p.evaluate(() => {
    const g = __ore.game; g.introT = 0; g.hourFix = 15; g.wxFix = 'clear'; g.truce = true;
    window.step = (n, drawn = 1) => { const g = __ore.game; for (let i = 0; i < n; i++) { if (g.phase === 'card') g.phase = 'play'; __ore.split()?.frame(1 / 30); g.noRender = i < n - drawn; g.update(1 / 30); } g.noRender = true; };
    // the page's own frame loop keeps running the match, but draws nothing between the test's steps (each step draws its last `drawn` frames,
    // and the view model's own motion runs only in drawn frames): three
    // pages drawing all the time on the software renderer made this test run far past its time
    step(30);
    window.drive = (kind, out = 30) => {
      const g = __ore.game, me0 = g.me, hq = g.buildings.find(b => b.team === me0.team), eh = g.buildings.find(b => b.team !== me0.team && b.alive);
      let dx = eh.pos.x - hq.pos.x, dz = eh.pos.z - hq.pos.z; const L = Math.hypot(dx, dz); dx /= L; dz /= L; window.dx = dx; window.dz = dz;
      const H = __ore.split()?.host || g, u0 = H.spawn(kind, me0.team, hq.pos.x + dx * out, hq.pos.z + dz * out); step(10); const me = g.uById?.get(u0.id) || g.units.find(u => u.id === u0.id) || u0; g.jumpCd = 0; g.possess(me, true); g.phase = 'play'; step(4);
      face(); for (let i = 0; i < 6; i++) { step(30, 0); face(); } return g.me && g.me.kind;
    };
    window.face = () => { const g = __ore.game; g.yaw = Math.atan2(window.dx, window.dz); g.pitch = -.05; g.lmb = g.rmb = false; g.mdx = g.mdy = 0; };
  });
  // BEFORE=1: the view as it was before stage 9b's fit (no view-model fit, no raised camera, no wider view), to measure the shares it had
  if (process.env.BEFORE) await p.evaluate(() => { const S = __seats; for (const k in S.VM_FIT) delete S.VM_FIT[k]; S.BODY_CAM.eye = 0; S.BODY_CAM.fov = 0; });
  await p.mouse.move(640, 360);
  return p;
}
/** The view model alone (layer 2) drawn on magenta: its share of the screen and of the centre box (the middle third across and up). */
// GROW=0.03 measures against a box 3% of the screen larger on every side: used to find a view model that sits too near the box's edge
const GROW = +(process.env.GROW || 0);
const measure = (p, frame = false) => p.evaluate(([frame, G]) => {
  const g = __ore.game, rd = __ore.pipe.renderer, cam = g.cam, gl = rd.getContext(), was = cam.layers.mask;
  // a seat's frame piece (src/seats.ts) is measured on its own (measureFrame), not as part of the view model
  const seat = frame ? [] : cam.children.filter(c => c.userData.style && c.visible); for (const c of seat) c.visible = false;
  cam.layers.set(2); rd.setRenderTarget(null); rd.setClearColor(0xff00ff, 1); rd.clear(); rd.render(g.scene, cam); cam.layers.mask = was; for (const c of seat) c.visible = true;
  const bw = gl.drawingBufferWidth, bh = gl.drawingBufferHeight, px = new Uint8Array(bw * bh * 4); gl.readPixels(0, 0, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, px);
  // what is in the box, when something is: every drawn piece on the view model layer whose middle lands in it, by its name and its parents' names
  const who = () => { const out = []; g.scene.traverse(o => { if (!o.isMesh || !(o.layers.mask & 4)) return; let v = true; for (let q = o; q; q = q.parent) if (!q.visible) v = false; if (!v) return;
    o.geometry.boundingBox || o.geometry.computeBoundingBox(); const c = o.geometry.boundingBox.getCenter(cam.position.clone()).applyMatrix4(o.matrixWorld).project(cam); if (Math.abs(c.x) < 1 / 3 + 2 * G && Math.abs(c.y) < 1 / 3 + 2 * G && c.z < 1) { let n = []; for (let q = o; q && q !== g.scene; q = q.parent) n.push(q.name || q.type); out.push(n.slice(0, 4).join('<')); } }); return out.slice(0, 6).join(' ; '); };
  let vm = 0, mid = 0; const box = [1e9, -1, 1e9, -1]; for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = (y * bw + x) * 4; if (px[i] > 245 && px[i + 1] < 10 && px[i + 2] > 245) continue; vm++; if (x > bw * (1 / 3 - G) && x < bw * (2 / 3 + G) && y > bh * (1 / 3 - G) && y < bh * (2 / 3 + G)) { mid++; box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], bh - 1 - y); box[3] = Math.max(box[3], bh - 1 - y); } }
  return { kind: g.me.kind, vm: +(vm / (bw * bh) * 100).toFixed(2), mid: +(mid / (bw * bh / 9) * 100).toFixed(2), fov: +cam.fov.toFixed(1), camY: +(cam.position.y - (g.me.pos.y || 0) - (g.me.alt || 0)).toFixed(2), seen: Object.keys(g.vm).filter(k => g.vm[k].visible), box: mid ? box : null, who: mid ? who() : '' };
}, [frame, GROW]);
/** The seat's frame piece alone: everything else on the camera (the view model, its pieces, the height mark) hidden for one measure. */
const measureFrame = async p => {
  await p.evaluate(() => { const g = __ore.game; window.__hid = []; const hide = o => { if (o.visible) { o.visible = false; __hid.push(o); } };
    for (const k in g.vm) hide(g.vm[k]); for (const c of g.cam.children) if (!c.userData.style) { if (c === g.vmBox) { for (const d of c.children) if (!d.userData.style) hide(d); } else hide(c); } });
  const r = await measure(p, true); await p.evaluate(() => { for (const o of __hid) o.visible = true; }); return r;
};
const settle = async (p, n = 20) => { await p.evaluate(n => { step(n, Math.min(n, 16)); face(); step(2, 2); }, n); };
const want = k => !ONLY.length || ONLY.includes(k);
/** FRAMES=1 (or all) pictures every side; FRAMES=gloam,ironhold pictures only those sides. */
const FR = (process.env.FRAMES || '').split(','), FRAMES = !!process.env.FRAMES && !!SHOTS, framesOf = side => FRAMES && (FR.includes('1') || FR.includes('all') || FR.includes(side));
const shot = (p, name) => SHOTS ? p.screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 80 }) : null;
/** Each seat of this page's side: idle, then turning (the mouse swung right for half a second) and climbing for a flier. */
async function seats(p, kinds) {
  if (process.env.ARCONLY) return;   // ARCONLY=1: only the arc pictures
  for (const k of kinds) { const got = await p.evaluate(k => drive(k), k); if (got !== k) { console.log(`(no seat picture for ${k}: got ${got})`); continue; }
    await settle(p, 20); await shot(p, `seat-${k}-idle`);
    const fr = await measureFrame(p); check(fr.vm > 0 && fr.vm < 8, `${k}'s seat frame covers ${fr.vm}% of the screen (above 0, under 8%) and ${fr.mid}% of the centre box`);
    await p.evaluate(() => { const g = __ore.game; g.keys.add('KeyW'); for (let i = 0; i < 14; i++) { g.mdx = 26; step(1); } g.keys.delete('KeyW'); });
    await shot(p, `seat-${k}-turning`); await p.evaluate(() => { __ore.game.mdx = 0; step(20); face(); }); }
}
/** A close-fighting family's hit (a body 2.5 m ahead in the crosshair) and its miss (nothing there), pictured just after the stroke lands. */
async function strokes(p, kind) {
  const r = { kind };
  if (await p.evaluate(k => drive(k), kind) !== kind) return { kind, no: true };
  r.hit = await p.evaluate(() => { const g = __ore.game, H = __ore.split()?.host || g, me = g.me, f = H.spawn(me.team === 0 ? 'snapper' : 'linesman', g.buildings.find(b => b.team !== me.team && b.alive).team, me.pos.x + window.dx * 2.6, me.pos.z + window.dz * 2.6);
    f.hp = f.maxHp = 1e6; f.cd = 99; f.pilot = 99; window.__dummy = f.id; g.truce = false; if (H !== g) H.truce = false; step(6); face();
    const S = __sideShow.sideState(g), p0 = S.pulls; S.gap = 0; S.last = 'use'; g.pressed.add('Mouse0'); g.lmb = true; let landed = -1;
    for (let i = 0; i < 12 && landed < 0; i++) { step(1); g.lmb = false; if (S.last === 'chain' || S.last === 'true' || S.last === 'miss') landed = i; }
    return { last: S.last, pulls: S.pulls - p0, marks: __sideShow.strokeMarks(g), held: g.fx.holding?.() ?? null }; });
  await shot(p, `stroke-${kind}-hit`);
  r.miss = await p.evaluate(() => { const g = __ore.game, H = __ore.split()?.host || g; for (const u of [...H.units, ...g.units]) if (u.id === window.__dummy) { u.alive = false; u.hp = 0; } step(30); face(); g.yaw += 1.3; g.pitch = .25;   /* turned away from the fallen dummy: nothing in front */
    const S = __sideShow.sideState(g); S.gap = 0; S.step = 0; S.last = 'use'; g.pressed.add('Mouse0'); g.lmb = true; let landed = -1; for (let i = 0; i < 12 && landed < 0; i++) { step(1); g.lmb = false; if (S.last === 'miss' || S.last === 'chain') landed = i; }
    step(2); return { last: S.last }; });
  await shot(p, `stroke-${kind}-miss`); await p.evaluate(() => { const g = __ore.game; g.truce = true; const H = __ore.split()?.host; if (H) H.truce = true; step(20); face(); });
  return r;
}

// ---------------------------------------------------------------- the arc guide while fire is held (stage 14)
/** Drives `kind`, holds its throw (`how`: 'lmb', 'rmb' or 'c') looking a little up, and measures the guide alone: its pixels drawn on a
 *  black screen (everything else hidden), and how far its dots bend away from the straight line between their two ends on the screen (a
 *  guide seen end-on from the eye is a straight up-and-down line). For a Gloam thrower it then lets the shot go and finds where it lands
 *  against the ring. Saves arc-<kind>-held.jpg with SHOTS. */
async function guideProbe(p, kind, how, pitch = .1) {
  if (await p.evaluate(k => drive(k), kind) !== kind) return { kind, no: true };
  const r = await p.evaluate(([how, pitch]) => {
    const g = __ore.game, S = __sideShow.sideState(g); step(10); face(); g.pitch = pitch; g.nadeCd = 0; g.salvoCd = 0; S.gland = 1; S.rest = 0; S.dry = false; S.gap = 0;
    const hold = () => { if (how === 'lmb') g.lmb = true; else if (how === 'rmb') g.rmb = true; else g.keys.add('KeyC'); };
    // held but not let go: the thrower's gap is kept up so nothing leaves while it is measured
    const thrower = ['quill', 'spit', 'lob'].includes(__sideShow.styleOf(g.me.kind)); for (let i = 0; i < 6; i++) { hold(); if (thrower) S.gap = 1; g.nadeCd = 0; g.salvoCd = 0; step(1, 1); }
    const ring = __sideShow.guideShown(g)[0] || null, parts = __sideShow.guideParts(g).filter(o => o.visible);
    const rd = __ore.pipe.renderer, cam = g.cam, gl = rd.getContext(), hid = [];
    for (const c of g.scene.children) if (c.visible && !parts.includes(c)) { c.visible = false; hid.push(c); }
    rd.setRenderTarget(null); rd.setClearColor(0x000000, 1); rd.clear(); rd.render(g.scene, cam); for (const c of hid) c.visible = true;
    const bw = gl.drawingBufferWidth, bh = gl.drawingBufferHeight, px = new Uint8Array(bw * bh * 4); gl.readPixels(0, 0, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let lit = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 120) lit++;
    // the dots on the screen: the bend is the largest distance of a dot from the line through the first and last dot on the screen (px)
    const pts = parts.find(o => o.isPoints), P = pts ? pts.geometry.attributes.position : null, sc = []; if (P) for (let i = 0; i < P.count; i++) { const v = cam.position.clone().set(P.getX(i), P.getY(i), P.getZ(i)).project(cam); if (v.z < 1) sc.push([(v.x * .5 + .5) * bw, (.5 - v.y * .5) * bh]); }
    let bend = 0; if (sc.length > 2) { const [a, b] = [sc[0], sc[sc.length - 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; for (const q of sc) bend = Math.max(bend, Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / L); }
    return { kind: g.me.kind, lit: +(lit / (bw * bh) * 100).toFixed(2), bend: Math.round(bend), ring: ring && [ring.x, ring.y, ring.z], at: [g.me.pos.x, g.me.pos.z] };
  }, [how, pitch]);
  await shot(p, `arc-${kind}-guide-alone`); await p.evaluate(h => { const g = __ore.game; if (h === 'lmb') g.lmb = true; else if (h === 'rmb') g.rmb = true; const S = __sideShow.sideState(g); if (['quill', 'spit', 'lob'].includes(__sideShow.styleOf(g.me.kind))) S.gap = 1; g.nadeCd = 0; g.salvoCd = 0; step(1, 1); }, how); await shot(p, `arc-${kind}-held`);
  if (how === 'lmb' && r.ring && ['lobber', 'bloater', 'keeper', 'shellback', 'quillback'].includes(kind)) for (let tries = 0; tries < 3; tries++) { /* a body of the match can walk into the shot's path and stop it short: throw again, up to three times, before judging */ r.land = await p.evaluate(() => {
    const g = __ore.game, S = __sideShow.sideState(g), x0 = g.me.pos.x, z0 = g.me.pos.z; g.lmb = true; S.gap = 1; step(1, 1); const ring = __sideShow.guideShown(g)[0]; S.gap = 0; const dg = { y0: g.yaw, p0: g.pitch, hp0: g.me.hp, n0: S.shots.length, cy0: g.cam.rotation.y, cx0: g.cam.rotation.x };   /* the ring again from where it is thrown (the body can be pushed a little between) */ S.spat = g.time + 1 / 30 - 1.6 * __sideShow.statsNow(g).every;   /* on the beat: no spread, which no guide can show */ let last = null, n0 = S.shots.length;
    g.lmb = true; for (let i = 0; i < 150; i++) { g.me.pos.x = x0; g.me.pos.z = z0; step(1, 0); g.lmb = false; if (S.shots.length > n0 || last) { if (S.shots.length) { if (dg.y1 === undefined) { dg.y1 = g.yaw; dg.p1 = g.pitch; dg.hp1 = g.me.hp; dg.n1 = S.shots.length; dg.cy1 = g.cam.rotation.y; dg.cx1 = g.cam.rotation.x; dg.i = i; window.__dg = dg; } const q = S.shots[S.shots.length - 1]; last = q.p.clone().addScaledVector(q.v, 1 / 30); } else if (last) break; } }
    return last && ring && [last.x, last.y, last.z, ring.x, ring.y, ring.z, JSON.stringify(dg, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v)]; }); if (r.land && Math.hypot(r.land[0] - r.land[3], r.land[2] - r.land[5]) <= 1) break; await p.evaluate(() => { __ore.game.lmb = false; step(45); face(); }); }   /* the last place seen, carried on one step: the step it came down in */
  await p.evaluate(() => { const g = __ore.game; g.lmb = g.rmb = false; g.keys.delete('KeyC'); step(20); face(); });
  return r;
}
const guideCheck = r => { if (r.no) { check(false, `${r.kind}: driven`); return; } const d = r.land ? Math.hypot(r.land[0] - r.land[3], r.land[2] - r.land[5]) : null;
  const bendMin = r.kind === 'quillback' ? 0 : 12;   /* a quill flies nearly flat: its guide is a straight line from the hand */
  check(r.lit > .05 && r.bend >= bendMin && !!r.ring && (r.land === undefined || (d !== null && d <= 1)), `${r.kind}: while fire is held the arc guide draws ${r.lit}% of the screen (over 0.05%), bends ${r.bend} px off a straight line on the screen (${bendMin} or more), shows its ring${r.land !== undefined ? ` and the shot comes down ${d === null ? '(never)' : d.toFixed(2) + ' m'} from the ring (1 m or less)${d !== null && d > 1 ? ' | ' + r.land[6] : ''}` : ''}`); };

try {
  // every Gloam body a person can drive
  // the three sides' pages load at once (in one browser): loading the art and starting a match is most of this test's time
  const needI = want('breacher'), needV = want('cantor') || want('swift');
  const [gp, ipP, vpP] = await Promise.all([open(2), needI ? open(0) : null, needV ? open(1) : null]);
  const kinds = await gp.evaluate(() => Object.keys(__ore.reg.UNIT).filter(k => __ore.reg.UNIT[k].team === 2))
    || ['grazer', 'snapper', 'quillback', 'blister', 'mulcher', 'keeper', 'shellback', 'lobber', 'needler', 'smother', 'seeder', 'husk', 'gnatwing', 'bloater', 'sower', 'pup', 'hooksail', 'drifter', 'lookoutsac'];
  for (const kind of kinds) {
    if (!want(kind) || kind === 'stingerwalk' || kind === 'puffwalk') continue;
    const got = await gp.evaluate(k => drive(k), kind); if (got !== kind) { check(false, `${kind}: driven (got ${got})`); continue; }
    await settle(gp, 40);
    if (SHOTS) await gp.screenshot({ path: `${SHOTS}/rest-${kind}.jpg`, type: 'jpeg', quality: 80 });
    const r = await measure(gp);
    check(r.vm < T.gloam && r.mid === 0, `${kind} at rest: the view model covers ${r.vm}% of the screen (under ${T.gloam}%) and ${r.mid}% of the centre box (0) | fov ${r.fov}, eye ${r.camY} m, ${r.seen.join(' ')}${r.box ? ` (in the centre box: x ${r.box[0]}-${r.box[1]}, y ${r.box[2]}-${r.box[3]} from the top; pieces there: ${r.who || 'none by its middle'})` : ''}`);
  }
  if (framesOf('gloam')) { await seats(gp, ['gnatwing', 'bloater', 'sower', 'hooksail', 'drifter', 'lookoutsac']); for (const k of ['snapper', 'mulcher']) console.log(JSON.stringify(await strokes(gp, k)));
    await gp.evaluate(() => { drive('lobber'); const g = __ore.game; step(10); g.pitch = .12; g.lmb = true; step(1); }); const rings = await gp.evaluate(() => __sideShow.guideShown(__ore.game).length); await shot(gp, 'arc-gloam-lobber'); await gp.evaluate(() => { __ore.game.lmb = false; });
    check(rings === 1, `the arc guide shows one landing ring while a Lobber holds fire (${rings})`); }
  if (want('lobber')) for (const [k, how] of [['lobber', 'lmb'], ['bloater', 'lmb'], ['keeper', 'lmb'], ['shellback', 'lmb'], ['quillback', 'rmb']]   /* a quill's guide shows only when braced (the right button) */) guideCheck(await guideProbe(gp, k, how, k === 'quillback' ? -.07 : .1));
  await gp.close();
  if (want('breacher')) {
    const ip = ipP; await ip.evaluate(() => drive('breacher')); await settle(ip, 40);
    if (SHOTS) await ip.screenshot({ path: `${SHOTS}/rest-breacher.jpg`, type: 'jpeg', quality: 80 });
    const r = await measure(ip);
    check(r.vm < T.breacher && r.mid === 0, `breacher at rest: the shield covers ${r.vm}% of the screen (under ${T.breacher}%) and ${r.mid}% of the centre box (0) | fov ${r.fov}`);
    if (framesOf('ironhold')) { await seats(ip, ['dustbike', 'piledriver', 'gantry', 'gantryflak', 'flakwalker', 'hauldrone', 'hopper', 'flakkite', 'gadfly', 'surveyor', 'claimbarge']);
      await ip.evaluate(() => { drive('linesman'); const g = __ore.game; step(10); g.nadeCd = 0; g.pitch = .15; g.keys.add('KeyC'); for (let i = 0; i < 6; i++) { g.nadeCd = 0; step(1); }   /* the grenade key held with a grenade ready: the grenade's arc shows (letting go throws it) */ });
      const rings = await ip.evaluate(() => { const g = __ore.game, n = __sideShow.guideShown(g).length; return n; }); await shot(ip, 'arc-ironhold-grenade'); await ip.evaluate(() => { const g = __ore.game; g.keys.delete('KeyC'); g.lmb = false; });
      check(rings === 1, `the arc guide shows the grenade's landing ring while the Linesman holds the grenade key with a grenade ready (${rings})`);
      // the rifle's own trigger and sights never show the grenade's guide (third review)
      const stray = await ip.evaluate(() => { const g = __ore.game; step(3); g.nadeCd = 0; g.lmb = true; g.rmb = true; for (let i = 0; i < 6; i++) { g.nadeCd = 0; step(1); } const n = __sideShow.guideShown(g).length; g.lmb = g.rmb = false; step(2); return n; });
      check(stray === 0, `no arc guide while the Linesman fires or aims the rifle (${stray} rings)`);
      const strayG = await ip.evaluate(() => { drive('gantry'); const g = __ore.game; step(10); g.salvoCd = 0; g.lmb = true; for (let i = 0; i < 6; i++) { g.salvoCd = 0; step(1); } const n = __sideShow.guideShown(g).length; g.lmb = false; step(2); return n; });
      check(strayG === 0, `no arc guide while the Gantry fires its autocannon (${strayG} rings)`); }
    for (const [k, how] of [['linesman', 'c'], ['gantry', 'rmb']]) guideCheck(await guideProbe(ip, k, how, .1));
    await ip.close();
  }
  // the Veyl: a staged blade hit and miss, a flier's view pitching with its climb and dive
  if (want('cantor') || want('swift')) {
    const vp = vpP;
    const r = await strokes(vp, 'cantor');
    check(!r.no && r.hit.last !== 'miss' && r.hit.marks > 0 && r.hit.pulls === 1, `a Cantor's blade swing at a body 2.6 m ahead lands (${r.hit?.last}), steps in (${r.hit?.pulls} pull) and leaves its stroke mark (${r.hit?.marks})${r.hit?.held === null ? '' : `, the view held: ${r.hit?.held}`}`);
    check(!r.no && r.miss.last === 'miss', `the same swing at nothing is a miss (${r.miss?.last})`);
    // the page's match runs behind its own local server (src/split.ts), stepped in the same frames: the flier reports its height and the
    // server's snapshot keeps it (src/netgame.ts), so the frames run straight through on the match's own clock
    const fl = await vp.evaluate(() => { if (drive('swift') !== 'swift') return null; const g = __ore.game; step(10); face();
      const run = (key, pick) => { g.keys.add(key); let m = 0; for (let i = 0; i < 24; i++) { step(1); m = pick(m, __seats.seatTilt(g).climb); } g.keys.delete(key); return m; };
      const a0 = g.me.alt, up = run('Space', Math.max), a1 = g.me.alt; step(20); const down = run('ControlLeft', Math.min), a2 = g.me.alt; step(20); const a3 = g.me.alt;
      return { up: +up.toFixed(3), down: +down.toFixed(3), alt: [a0, a1, a2, a3].map(a => +a.toFixed(1)) }; });
    check(!!fl && fl.up > .01 && fl.down < -.01 && Math.abs(fl.alt[3] - fl.alt[2]) < 1, `a Swift's view pitches up as it climbs (${fl?.up} rad) and down as it dives (${fl?.down} rad), its height ${fl?.alt?.join(' to ')} m (the last after the server's snapshots)`);
    if (framesOf('veyl')) { await seats(vp, ['listener', 'ferry', 'swift', 'prism', 'omen', 'lyre', 'shard', 'cantus']); console.log(JSON.stringify(await strokes(vp, 'warden')));
      await vp.evaluate(() => { drive('reedwalker'); const g = __ore.game; step(10); g.pitch = -.2; g.lmb = true; for (let i = 0; i < 8; i++) step(1); });
      const rings = await vp.evaluate(() => __sideShow.guideShown(__ore.game).length); await shot(vp, 'arc-veyl-reedwalker'); await vp.evaluate(() => { __ore.game.lmb = false; step(20); });
      check(rings === 1, `the slam guide shows where a Reedwalker's slam lands while it winds up (${rings})`); }
    guideCheck(await guideProbe(vp, 'reedwalker', 'lmb', -.1));
    await vp.close();
  }
} finally { await b.close(); }
console.log(fail.length ? `${fail.length} FAILED` : 'all passed'); process.exit(fail.length ? 1 : 0);

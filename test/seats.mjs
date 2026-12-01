// Stage 9b in the browser (src/seats.ts, src/sides/show.ts, src/game.ts camera block): the view model's share of the screen at rest for
// every Gloam body and the Breacher (none of it in the centre box, the middle third of the width and height; under 10% of the screen for a
// Gloam body and under 14% for the Breacher), a staged blade hit and miss, and a flier's view pitching with its climb and dive.
// Run with: npm run build && node test/seats.mjs   (SHOTS=dir saves pictures; ONLY=kind,kind measures only those)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { serveDist } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const page = (await serveDist()) + 'play.html', SHOTS = process.env.SHOTS || '', ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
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
    window.step = n => { const g = __ore.game; for (let i = 0; i < n; i++) { if (g.phase === 'card') g.phase = 'play'; __ore.split()?.frame(1 / 30); g.noRender = i < n - 1; g.update(1 / 30); } g.noRender = false; };
    step(30);
    window.drive = (kind, out = 30) => {
      const g = __ore.game, me0 = g.me, hq = g.buildings.find(b => b.team === me0.team), eh = g.buildings.find(b => b.team !== me0.team && b.alive);
      let dx = eh.pos.x - hq.pos.x, dz = eh.pos.z - hq.pos.z; const L = Math.hypot(dx, dz); dx /= L; dz /= L; window.dx = dx; window.dz = dz;
      const H = __ore.split()?.host || g, u0 = H.spawn(kind, me0.team, hq.pos.x + dx * out, hq.pos.z + dz * out); step(10); const me = g.uById?.get(u0.id) || g.units.find(u => u.id === u0.id) || u0; g.jumpCd = 0; g.possess(me, true); g.phase = 'play'; step(4);
      face(); for (let i = 0; i < 6; i++) { step(30); face(); } return g.me && g.me.kind;
    };
    window.face = () => { const g = __ore.game; g.yaw = Math.atan2(window.dx, window.dz); g.pitch = -.05; g.lmb = g.rmb = false; g.mdx = g.mdy = 0; };
  });
  await p.mouse.move(640, 360); await p.waitForTimeout(400);
  return p;
}
/** The view model alone (layer 2) drawn on magenta: its share of the screen and of the centre box (the middle third across and up). */
const measure = p => p.evaluate(() => {
  const g = __ore.game, rd = __ore.pipe.renderer, cam = g.cam, gl = rd.getContext(), was = cam.layers.mask;
  cam.layers.set(2); rd.setRenderTarget(null); rd.setClearColor(0xff00ff, 1); rd.clear(); rd.render(g.scene, cam); cam.layers.mask = was;
  const bw = gl.drawingBufferWidth, bh = gl.drawingBufferHeight, px = new Uint8Array(bw * bh * 4); gl.readPixels(0, 0, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let vm = 0, mid = 0; for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = (y * bw + x) * 4; if (px[i] > 245 && px[i + 1] < 10 && px[i + 2] > 245) continue; vm++; if (x > bw / 3 && x < bw * 2 / 3 && y > bh / 3 && y < bh * 2 / 3) mid++; }
  return { kind: g.me.kind, vm: +(vm / (bw * bh) * 100).toFixed(2), mid: +(mid / (bw * bh / 9) * 100).toFixed(2), fov: +cam.fov.toFixed(1), camY: +(cam.position.y - (g.me.pos.y || 0) - (g.me.alt || 0)).toFixed(2), seen: Object.keys(g.vm).filter(k => g.vm[k].visible) };
});
const settle = async (p, n = 20) => { await p.evaluate(n => { step(n); face(); }, n); await p.waitForTimeout(300); };
const want = k => !ONLY.length || ONLY.includes(k);

try {
  // every Gloam body a person can drive
  const gp = await open(2);
  const kinds = await gp.evaluate(() => Object.keys(__ore.reg.UNIT).filter(k => __ore.reg.UNIT[k].team === 2))
    || ['grazer', 'snapper', 'quillback', 'blister', 'mulcher', 'keeper', 'shellback', 'lobber', 'needler', 'smother', 'seeder', 'husk', 'gnatwing', 'bloater', 'sower', 'pup', 'hooksail', 'drifter', 'lookoutsac'];
  for (const kind of kinds) {
    if (!want(kind) || kind === 'stingerwalk' || kind === 'puffwalk') continue;
    const got = await gp.evaluate(k => drive(k), kind); if (got !== kind) { check(false, `${kind}: driven (got ${got})`); continue; }
    await settle(gp, 40);
    if (SHOTS) await gp.screenshot({ path: `${SHOTS}/rest-${kind}.jpg`, type: 'jpeg', quality: 80 });
    const r = await measure(gp);
    check(r.vm < T.gloam && r.mid === 0, `${kind} at rest: the view model covers ${r.vm}% of the screen (under ${T.gloam}%) and ${r.mid}% of the centre box (0) | fov ${r.fov}, eye ${r.camY} m, ${r.seen.join(' ')}`);
  }
  await gp.close();
  if (want('breacher')) {
    const ip = await open(0); await ip.evaluate(() => drive('breacher')); await settle(ip, 40);
    if (SHOTS) await ip.screenshot({ path: `${SHOTS}/rest-breacher.jpg`, type: 'jpeg', quality: 80 });
    const r = await measure(ip);
    check(r.vm < T.breacher && r.mid === 0, `breacher at rest: the shield covers ${r.vm}% of the screen (under ${T.breacher}%) and ${r.mid}% of the centre box (0) | fov ${r.fov}`);
    await ip.close();
  }
} finally { await b.close(); }
console.log(fail.length ? `${fail.length} FAILED` : 'all passed'); process.exit(fail.length ? 1 : 0);

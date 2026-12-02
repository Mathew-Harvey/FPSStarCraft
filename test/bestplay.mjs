// Stage 14 in the browser: the best moment replay plays back what happened. For a skirmish on each side, the player drives the side's Line
// body (Linesman, Lancer, Quillback), fires at three foes in front until they fall (the gun fires for real; the hits are landed by the test
// from the player's body), and the match ends. The replay then shows: the bodies as
// the match draws them (the same figure, posed walking and firing), the shots' streaks and gun flashes, hits and deaths, and the view model,
// from the player's eye. Checked: the record holds shots, hits and deaths and the view model; the replay's frame at a shot differs a lot from
// the same frame drawn bare (no shots, hits, deaths or view model, as the replay was before), over the whole screen; and B on a controller skips the replay.
// Waits are on the match clock or on the page's state, never on a set time.
// Run with: npm run build && node test/bestplay.mjs   (SIDES=0,2 runs only those sides; SHOTS=dir saves three replay frames per side and the bare frame beside the full one)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { testPage, oneDrawPerTurn } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const url = await testPage(), SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const NAMES = ['Ironhold', 'Veyl', 'Gloam'], LINE = ['linesman', 'lancer', 'quillback'];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
let p = null;
const until = (fn, arg, ms = 120000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then(() => true, e => { console.log('  (wait ended: ' + String(e.message || e).split('\n')[0].slice(0, 200) + ')'); return false; });
const clock = async s => { const t0 = await p.evaluate(() => __ore.game.time); return until(t => __ore.game.time >= t, t0 + s, 300000); };
/** A fresh drawn frame, as JPEG bytes. */
// A software-drawn page sometimes hands the screenshot a canvas caught between draws (all black, a small JPEG); such a picture is taken
// again after a further frame, up to three times. A replay that really draws black stays black and fails the checks.
const frame = async () => { let f = null; for (let i = 0; i < 4; i++) { const n = await p.evaluate(() => __ore.pipe.frameN); await until(n => __ore.pipe.frameN >= n + 2, n, 60000); f = await p.screenshot({ type: 'jpeg', quality: 90 }); if (f.length > 60000) break; console.log('  (a black picture, taken again)'); } return f; };
/** Mean difference (0 to 255) of two pictures, over the whole screen and over its middle third. */
const diff = (a, c) => p.evaluate(async ([a, c]) => {
  const load = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/jpeg;base64,' + s; });
  const [A, C] = await Promise.all([load(a), load(c)]), w = A.width, h = A.height, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d');
  x.drawImage(A, 0, 0); const da = x.getImageData(0, 0, w, h).data; x.clearRect(0, 0, w, h); x.drawImage(C, 0, 0); const dc = x.getImageData(0, 0, w, h).data;
  let all = 0, mid = 0, nm = 0; for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const k = (y * w + i) * 4, d = (Math.abs(da[k] - dc[k]) + Math.abs(da[k + 1] - dc[k + 1]) + Math.abs(da[k + 2] - dc[k + 2])) / 3; all += d; if (i > w / 3 && i < w * 2 / 3 && y > h / 3 && y < h * 2 / 3) { mid += d; nm++; } }
  return { all: all / (w * h), mid: mid / nm };
}, [a.toString('base64'), c.toString('base64')]);

try {
  p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(600000);
  p.on('pageerror', async e => { console.log('FAIL page error: ' + (e.stack || e.message).slice(0, 600)); fail.push('page error'); });
  p.on('console', m => { if (/best moment replay frame not drawn/.test(m.text())) { console.log('FAIL ' + m.text().slice(0, 400)); fail.push('replay frame'); } });
  await p.goto(url); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(() => localStorage.setItem('ore-else', JSON.stringify({ q: 1, hn: 3 }))); await p.reload(); await p.waitForFunction('window.__ore && __ore.game'); await oneDrawPerTurn(p);
  for (const side of (process.env.SIDES || '0,1,2').split(',').map(Number)) {   // SIDES=2 runs one side
    await p.evaluate(s => { __ore.setFree(true); __ore.pickSide(s, 1); __ore.pickMap(0); __ore.start(); }, side);
    check(await until(s => !document.getElementById('artLoad') && __ore.game.me && __ore.game.phase === 'play' && __ore.game.me.team % 3 === s, side, 300000), `${NAMES[side]}: a skirmish starts`);
    await p.evaluate(() => { __ore.setFree(false); const g = __ore.game; g.introT = 0; g.hourFix = 15; g.wxFix = 'clear'; });
    await clock(4.5);   // past the 3-2-1
    // the side's Line body on open ground, three foes 14 m in front of it, standing still. A Veyl or Gloam skirmish runs its rules on a
    // local host that this screen is a seat of, so the bodies are made there (W) and this screen takes the new one over
    const ids = await p.evaluate(([side, kind]) => { const g = __ore.game, W = (g.net && __ore.split()?.host) || g;
      // a clear lane: nothing standing within a few metres of the 16 m from the player to the foes, and no building near
      const clear = (x, z) => { for (let k = -2; k <= 18; k += 2) for (const j of [-4, 0, 4]) { const px = x + j, pz = z + k; if (W.props.some(q => q.alive && Math.hypot(q.x - px, q.z - pz) < q.r + 3) || W.buildings.some(b => b.alive && Math.hypot(b.pos.x - px, b.pos.z - pz) < 25)) return false; } return true; };
      let x = 0, z = 0; find: for (let r = 20; r < 400; r += 8) for (let a = 0; a < 6.28; a += .4) { const cx = Math.sin(a) * r, cz = Math.cos(a) * r; if (clear(cx, cz)) { x = cx; z = cz; break find; } }
      const me = W.spawn(kind, g.myTeam, x, z); me.hp = me.maxHp = 99999; window.ME = me; if (W === g) g.possess(me, true);
      const foe = W.buildings.find(b => b.team !== g.myTeam && b.alive).team; window.FOES = [];
      for (let i = 0; i < 3; i++) { const f = W.spawn(W.units.find(u => u.alive && u.team === foe).kind, foe, x + (i - 1) * 2.5, z + 14); f.hp = 6; f.shield = 0; f.order = { type: 'guard', x: f.pos.x, z: f.pos.z }; f.think = 1e9; f.cd = 1e9; f.home = f.pos.clone(); FOES.push(f); }
      // they stand where they were put (a body with nothing to do still wanders off), pinned each drawn frame
      const pin = () => { for (const u of FOES) if (u.alive) u.pos.copy(u.home); if (FOES.some(u => u.alive)) requestAnimationFrame(pin); }; pin();
      W.truce = g.truce = true; window.SPOT = [x, z]; return { me: me.id, split: W !== g }; }, [side, LINE[side]]);
    if (ids.split) await until(id => { const g = __ore.game, u = g.uById.get(id); if (u && u.alive && g.me !== u) g.possess(u, true); return g.me === u; }, ids.me, 120000);
    await p.evaluate(() => __ore.flow.faceAt(__ore.game, SPOT[0], 1.2, SPOT[1] + 14));
    // fire at each foe in turn until all three fall: the driven gun really fires (its streaks, flashes and view model are what the record
    // keeps), and each 0.7 s of match time the test lands one of its hits on the foe aimed at, from the player's body, so a slow
    // software-drawn frame cannot make the aim miss
    await clock(5);   // the replay's window is the last few seconds: the fight, not the body the match started in
    await p.evaluate(() => { window.HITT = __ore.game.time; });
    const killed = await until(() => { const g = __ore.game, W = (g.net && __ore.split()?.host) || g, f = FOES.find(u => u.alive); if (!f) { g.lmb = false; return true; } ME.hp = ME.maxHp;
      __ore.flow.faceAt(g, f.pos.x, f.pos.y + .8, f.pos.z); g.lmb = true; g.pressed.add('Mouse0'); if (g.time - HITT > .7) { HITT = g.time; W.damage(f, 2, ME); } return false; }, null, 900000);
    check(killed, `${NAMES[side]}: the ${LINE[side]} fires and the three foes fall to it (${await p.evaluate(() => FOES.filter(u => !u.alive).length)} down)`);
    await clock(2.2);
    await p.evaluate(() => { const g = __ore.game; g.lmb = false; g.truce = true; g.end(true); });
    check(await until(() => !!document.getElementById('bestPlay'), null, 60000), `${NAMES[side]}: the match ends and the best moment replay starts`);
    const rec = await p.evaluate(() => { const B = __ore.flow.bestOf(__ore.game); const sh = B.shown, F = B.frames; return { s: sh.filter(e => e.k === 's').length, h: sh.filter(e => e.k === 'h').length, d: sh.filter(e => e.k === 'd').length, vm: F.filter(f => f.vm.length).length, n: F.length, t0: F[0].t,
      shotAt: (() => { const s = sh.filter(e => e.k === 's'); return s.length ? s[Math.floor(s.length / 2)].t - F[0].t : -1; })(), moving: F.some(f => f.b.some(q => q[8])) }; });
    check(rec.s >= 3 && rec.h >= 3 && rec.d >= 3, `${NAMES[side]}: the record holds the shots (${rec.s}), the hits (${rec.h}) and the deaths (${rec.d})`);
    check(rec.vm >= rec.n * .8, `${NAMES[side]}: the record holds the view model in ${rec.vm} of ${rec.n} frames`);
    // three frames as it plays (held there, so a slow save cannot let it run out), saved
    const len = await p.evaluate(() => { const F = __ore.flow.bestOf(__ore.game).frames; return F[F.length - 1].t - F[0].t; });
    for (const k of [.2, .5, .8]) { await p.evaluate(t => __ore.flow.holdBest(__ore.game, t), k * len); const f = await frame(); if (SHOTS) (await import('node:fs')).writeFileSync(`${SHOTS}/replay-${NAMES[side].toLowerCase()}-${Math.round(k * 100)}.jpg`, f); }
    // at a shot: the full frame against the bare one
    if (rec.shotAt >= 0) {
      await p.evaluate(t => __ore.flow.holdBest(__ore.game, t), rec.shotAt + .02); const full = await frame();
      await p.evaluate(t => __ore.flow.holdBest(__ore.game, t, true), rec.shotAt + .02); const bare = await frame();
      const d = await diff(full, bare);
      check(d.all > 3, `${NAMES[side]}: at a shot the replay frame differs from the bare one (mean ${d.all.toFixed(1)} over the screen, ${d.mid.toFixed(1)} in the middle)`);
      if (SHOTS) { const fs = await import('node:fs'); fs.writeFileSync(`${SHOTS}/replay-${NAMES[side].toLowerCase()}-shot.jpg`, full); fs.writeFileSync(`${SHOTS}/replay-${NAMES[side].toLowerCase()}-bare.jpg`, bare); }
      await p.evaluate(() => __ore.flow.holdBest(__ore.game, -1));
    } else check(false, `${NAMES[side]}: a shot in the replay to look at`);
    // B on a controller skips it
    await p.evaluate(() => { window.PADB = { connected: true, id: 'test pad', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [PADB]; });
    await frame(); await p.evaluate(() => { PADB.buttons[1] = { pressed: true, value: 1 }; });
    check(await until(() => !document.getElementById('bestPlay'), null, 30000), `${NAMES[side]}: B on a controller skips the replay`);
    await p.evaluate(() => { PADB.buttons[1] = { pressed: false, value: 0 }; navigator.getGamepads = () => []; });
    await p.evaluate(() => { document.getElementById('end').hidden = true; });
  }
} finally { await b.close(); }
console.log(fail.length ? `${fail.length} FAILED: ${fail.join('; ')}` : 'all best moment replay checks pass'); process.exit(fail.length ? 1 : 0);

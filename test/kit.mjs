// Stage 9a in the browser (src/kit.ts, src/kitplay.ts, src/kitshow.ts): one kit shape on the Fixed keys, in split screen versus, where the
// match runs on a host and both halves are its clients (the same path as online). For one body of each side and role (15 bodies):
//  - the body is made 25 m from the other player's body, and driven in its half;
//  - C and E each fire: the icon for that slot shows its wait as a wipe (--cd above 0) in the driver's kit row;
//  - (stage 15) a Line body's charged move whose shells land ahead draws a blast for each, walking along the aim it started with;
//  - Q at a full meter starts the charged move: the meter empties (the ring's wipe goes back to full), and the start is seen and heard in
//    BOTH halves: each half's record (KITSHOW.seen) counts it, names the move, and says how loud its sound came out there (above 0 at 25 m);
//  - the host's own meter (the one that counts) is what the move needs: a half that fakes a full meter while the host's is empty gets nothing.
// Then hold C on a body with three abilities opens the radial, and the kit row stays inside the bottom left of its half.
// Run with: npm run build && node test/kit.mjs   (SHOTS=dir saves the icon rows, each charged move mid-effect, and the Options row)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { testPage } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const page = await testPage(), SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const NAMES = ['Ironhold', 'Veyl', 'Gloam'], ROLES = ['Line', 'Flank', 'Heavy', 'Support', 'Air'];
// bodies that do not fight from where they stand (fixed guns, mines, carriers), that hold the radial, or whose abilities need a building to
// work on (the Sapper's Satchel, the Quillback's and Shellback's Ripen) are not the ones staged here
const SKIP = ['hauldrone', 'shaftmine', 'staketurret', 'stingerwalk', 'puffwalk', 'sapper', 'quillback', 'shellback', 'pup', 'drifter', 'lookoutsac', 'hopper', 'surveyor', 'ferry', 'listener', 'choirmaster', 'grazer', 'tender', 'rigger', 'flakwalker', 'longshot', 'omen', 'keeper', 'piledriverset', 'gantryflak'];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
let p = null;
const until = (fn, arg, ms = 60000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 40 }).then(() => true, () => false);

/** Split screen versus with player one on Ironhold and player two on `foe` (1 Veyl, 2 Gloam). */
async function versus(foe) {
  await p.evaluate(f => { __ore.setFree(true); __ore.pickSide(0, f - 1); __ore.startSplit(true); }, foe);
  check(await until(f => { const a = __ore.game, c = __ore.game2(); return a.me && c && c.me && a.me.team === 0 && c.me.team === f && __ore.game.units.length > 6; }, foe, 300000), `split screen versus: Ironhold against the ${NAMES[foe]}, both halves driving`);
  // every research done on both sides, so an ability that needs one (Overtime) is there to press
  await p.evaluate(() => { for (const g of [__ore.split().host, __ore.game, __ore.game2()]) for (const u of Object.values(g.ups || {})) for (const k in u) if (u[k] === false) u[k] = true; const H = __ore.split().host; for (let t = 0; t < H.purse.length; t++) { H.purse[t] = 1e5; H.fluxPurse[t] = 1e5; } });   // and ore to change shape (Ripen)
  await p.evaluate(() => { const H = __ore.split().host; H.truce = true; for (const g of [H, __ore.game, __ore.game2()]) { g.introT = 0; g.hourFix = 15; g.wxFix = 'clear'; } });
  await p.waitForTimeout(1500);
}
/** Makes `kind` on the host 25 m from the other half's body, and drives it in half `drv` (0 player one, 1 player two). */
async function stage(drv, kind) {
  // both halves' bodies must be bodies the host knows (a half can still hold its body from before the match started for a moment)
  if (!await until(() => { const H = __ore.split().host; return [__ore.game, __ore.game2()].every(g => g.me && H.units.some(u => u.id === g.me.id)); }, null, 120000)) { console.log('  host bodies: ' + await p.evaluate(() => { const H = __ore.split().host; return [__ore.game, __ore.game2()].map(g => g.me ? `${g.me.kind}#${g.me.id} alive ${g.me.alive} team ${g.me.team} known ${H.units.some(u => u.id === g.me.id)}` : 'none').join(' | ') + ' · host ids ' + H.units.filter(u => u.pilot).map(u => `${u.kind}#${u.id} pilot ${u.pilot}`).join(',') + ` n ${H.units.length} phase ${__ore.game.phase}/${__ore.game2().phase}`; })); return false; }
  const id = await p.evaluate(([drv, kind]) => {
    const H = __ore.split().host, D = drv ? __ore.game2() : __ore.game, V = drv ? __ore.game : __ore.game2(), vh = H.units.find(u => u.id === V.me.id);
    // the other half's body stands in the open, 50 m out from its main building toward the middle of the map, and this body 25 m further
    const hq = H.buildings.filter(b => b.alive && b.team === V.me.team).sort((a, b) => Math.hypot(a.pos.x, a.pos.z) - Math.hypot(b.pos.x, b.pos.z)).pop() || vh, dx0 = -hq.pos.x, dz0 = -hq.pos.z, L = Math.hypot(dx0, dz0) || 1, dx = dx0 / L, dz = dz0 / L;
    for (const w of [vh, V.me]) w.pos.set(hq.pos.x + dx * 50, w.pos.y, hq.pos.z + dz * 50);
    const u = H.spawn(kind, D.myTeam, vh.pos.x + dx * 25, vh.pos.z + dz * 25); u.pilot = 0;
    if (window.__keep) clearInterval(window.__keep);
    window.__keep = setInterval(() => { for (const x of H.units) if (x.id === u.id || x.id === vh.id) { x.hp = x.maxHp; if (x.maxEnergy) x.energy = x.maxEnergy; } }, 60);
    return u.id;
  }, [drv, kind]);
  const got = await until(([drv, id]) => { const D = drv ? __ore.game2() : __ore.game, u = D.units.find(x => x.id === id); if (!u) return false; if (D.me !== u) { D.jumpCd = 0; D.possess(u, true); } return D.me === u && __ore.split().host.units.some(x => x.id === id && x.pilot === drv + 1); }, [drv, id], 60000);
  await p.evaluate(([drv]) => { const D = drv ? __ore.game2() : __ore.game, V = drv ? __ore.game : __ore.game2(); window.__drvId = D.me.id;
    window.__face = () => { const a = D.me, c = V.me; if (!a || !c) return; const f = window.__foe ? D.units.find(u => u.id === window.__foe && u.alive) : null, t = f || c, dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z; D.yaw = Math.atan2(dx, dz);
      D.pitch = window.__pitch ?? (f ? Math.atan2((f.pos.y || 0) + 1 - ((a.pos.y || 0) + (a.alt || 0) + 1.5), Math.hypot(dx, dz)) : -.04); V.yaw = Math.atan2(-dx, -dz); V.pitch = -.04; D.lmb = D.rmb = V.lmb = V.rmb = false; D.mdx = D.mdy = V.mdx = V.mdy = 0; };
    if (window.__faceT) clearInterval(window.__faceT); window.__faceT = setInterval(() => { for (const g of [D, V]) if (g.phase === 'card') g.phase = 'play'; __face(); }, 30); }, [drv]);
  await p.waitForTimeout(2500);   // past the name line
  return got;
}
/** The driver's kit row cell for `slot`: its wipe and whether it is there. */
const cell = (drv, slot) => p.evaluate(([drv, slot]) => { const row = [...document.querySelectorAll('#abil')].find(e => !!e.closest('.hud') && e.closest('.hud').classList.contains('p2') === !!drv); const c = row?.querySelector(`[data-slot="${slot}"]`);
  return c ? { cd: parseFloat(c.style.getPropertyValue('--cd')) || 0, name: c.title, on: c.classList.contains('on') } : null; }, [drv, slot]);
/** Taps a key in half `drv` (the key as this half reads it: player two's half takes the same ids). */
const tap = (drv, code) => p.evaluate(([drv, code]) => { const D = drv ? __ore.game2() : __ore.game; D.pressed.add(code); D.keys.add(code); setTimeout(() => D.keys.delete(code), 90); }, [drv, code]);
async function fires(drv, slot, code, kind) {
  const before = await cell(drv, slot); if (!before) return { ok: false, why: 'no cell' };
  // an ability that works on a friend is cast on one: a friendly body stands between the two, under the crosshair
  await p.evaluate(([drv, slot]) => { const H = __ore.split().host, D = drv ? __ore.game2() : __ore.game, r = __ore.kit.KIT[D.me.kind][slot], a = r.ab || r.kit ? __ore.kit.abilityOf(D.me.kind, r.ab || 'k_' + r.kit) : null;
    window.__pitch = a && a.target === 'point' && (a.range || 99) < 25 ? -.55 : undefined;   // a short throw or a dig: look at the ground a few metres ahead
    if (a && a.who === 'ally' && a.target === 'body') { const m = D.me, V = drv ? __ore.game.me : __ore.game2().me, dx = V.pos.x - m.pos.x, dz = V.pos.z - m.pos.z, L = Math.hypot(dx, dz);
      const f = H.spawn(m.kind, D.myTeam, m.pos.x + dx / L * Math.min(4, Math.max(1.6, (a.range || 4) * .7)), m.pos.z + dz / L * Math.min(4, Math.max(1.6, (a.range || 4) * .7))); f.hp = f.maxHp * .5; window.__foe = f.id; }
    else if (a && a.target === 'body') { const m = D.me, V = drv ? __ore.game.me : __ore.game2().me, dx = V.pos.x - m.pos.x, dz = V.pos.z - m.pos.z, L = Math.hypot(dx, dz);   // an enemy in reach, under the crosshair
      const n = Math.min(6, Math.max(1.6, (a.range || 6) * .7)), e = H.spawn(V.kind, V.team, m.pos.x + dx / L * n, m.pos.z + dz / L * n); e.hp = e.maxHp; window.__foe = e.id; } }, [drv, slot]);
  await p.waitForTimeout(400);
  await until(drv => { const H = __ore.split().host, D = drv ? __ore.game2() : __ore.game, me = H.units.find(u => u.id === D.me.id); return me && !me.cast; }, drv, 8000);   // the last slot's cast (a dig) is over
  await until(([drv, slot]) => { const row = [...document.querySelectorAll('#abil')].find(e => e.closest('.hud') && e.closest('.hud').classList.contains('p2') === !!drv); const c = row?.querySelector(`[data-slot="${slot}"].on`); return !!c && !/Cannot act/.test(c.title); }, [drv, slot], 90000);   // and this slot is ready (a landing flier cannot act for a moment)
  for (let i = 0; i < 4; i++) { await tap(drv, code); const ok = await until(([drv, slot, name]) => { const row = [...document.querySelectorAll('#abil')].find(e => e.closest('.hud') && e.closest('.hud').classList.contains('p2') === !!drv); const c = row?.querySelector(`[data-slot="${slot}"]`); return c && ((parseFloat(c.style.getPropertyValue('--cd')) || 0) > 0 || c.title.split(' · ')[0] !== name); }, [drv, slot, before.name.split(' · ')[0]], 6000);   // a switch (Land / Take off) shows as its other half
    if (ok) { let host = false, err = '';
      for (let k = 0; k < 25 && !host; k++) { const r = await p.evaluate(([drv, slot, kind0]) => { try { const H = __ore.split().host, r = __ore.kit.KIT[kind0][slot], key = r.kit ? 'k_' + r.kit : r.ab, me = H.units.find(u => u.id === window.__drvId);
          return !key || !me || me.kind !== kind0 || (me.abCd?.[key] ?? 0) > 0 || !!me.cast ? 'yes' : 'no'; } catch (e) { return 'error ' + e.message; } }, [drv, slot, kind]); host = r === 'yes'; if (r.startsWith('error')) err = r; if (!host) await p.waitForTimeout(300); }
      await p.evaluate(() => { window.__pitch = undefined; window.__foe = 0; });
      return host ? { ok: true, name: before.name } : { ok: false, name: before.name, why: 'the host did not cast it' + (err ? ' (' + err + ')' : '') }; } }
  await p.evaluate(() => { window.__pitch = undefined; window.__foe = 0; });
  return { ok: false, name: before.name, why: JSON.stringify(await cell(drv, slot)) + ' ' + kind };
}
async function charged(drv, kind, side, role) {
  const pre = await p.evaluate(([drv]) => { const H = __ore.split().host, D = drv ? __ore.game2() : __ore.game, V = drv ? __ore.game : __ore.game2(), K = __ore.kit, S = K.KITSHOW.seen;
    const pid = K.pidOf(H, H.units.find(u => u.id === D.me.id)); K.kitState(H).meter.set(pid, 0); K.kitState(D).meter.set(K.pidOf(D, D.me), 1);   // the half thinks it is full; the host knows it is not
    return { pid, d: (S.get(D) || { n: 0 }).n, v: (S.get(V) || { n: 0 }).n, ht: H.time }; }, [drv]);
  await tap(drv, 'KeyQ'); await until(t => __ore.split().host.time > t + 1.5, pre.ht, 90000);   // by the match's own clock: a slow machine runs it slower than real time
  const fake = await p.evaluate(([drv, pre]) => { const H = __ore.split().host, D = drv ? __ore.game2() : __ore.game, V = drv ? __ore.game : __ore.game2(), S = __ore.kit.KITSHOW.seen; return (S.get(D) || { n: 0 }).n === pre.d && (S.get(V) || { n: 0 }).n === pre.v && !__ore.kit.kitState(H).runs.some(r => r.u.id === D.me.id); }, [drv, pre]);
  check(fake, `${NAMES[side]} ${role} (${kind}): a half claiming a full meter gets no charged move while the host's meter is empty`);
  const r0 = await p.evaluate(([drv, pre]) => { const H = __ore.split().host, D = drv ? __ore.game2() : __ore.game, K = __ore.kit; K.kitState(H).meter.set(pre.pid, 1); K.kitState(D).meter.set(K.pidOf(D, D.me), 1); return H.time; }, [drv, pre]);
  await until(([drv]) => { const row = [...document.querySelectorAll('#abil')].find(e => e.closest('.hud') && e.closest('.hud').classList.contains('p2') === !!drv); return !!row?.querySelector('[data-slot="q"].on'); }, [drv], 30000);   // the row has drawn the full meter
  const ring0 = await cell(drv, 'q');
  const tq = await p.evaluate(() => __ore.split().host.time); await tap(drv, 'KeyQ');
  await until(([drv]) => { const H = __ore.split().host, D = drv ? __ore.game2() : __ore.game, r = __ore.kit.kitState(H).runs.find(q => q.u.id === D.me.id); if (r) window.__runFrom = r.from; return !!r; }, [drv], 20000);   // the host's run: where it started and its aim (stage 15)
  if (SHOTS) { // the start as the other half sees it (the column and the closing ring), then mid-effect; the driver's half is the first person view
    const c = await p.evaluate(([s, r]) => __ore.kit.CHARGED[s][r], [side, role]), tag = `${NAMES[side].toLowerCase()}-${role.toLowerCase()}-${kind}-${drv ? 'p2' : 'p1'}`;
    await until(([drv, n]) => ((__ore.kit.KITSHOW.seen.get(drv ? __ore.game : __ore.game2()) || { n: 0 }).n > n), [drv, pre.v], 20000); await p.screenshot({ path: `${SHOTS}/charged-${tag}-start.jpg`, quality: 80 });
    await until(t => __ore.split().host.time > t, tq + c.wind + (c.t ? 1.4 : .12), 20000); await p.screenshot({ path: `${SHOTS}/charged-${tag}-mid.jpg`, quality: 80 });
  }
  const both = await until(([drv, pre]) => { const D = drv ? __ore.game2() : __ore.game, V = drv ? __ore.game : __ore.game2(), S = __ore.kit.KITSHOW.seen; return (S.get(D) || { n: 0 }).n > pre.d && (S.get(V) || { n: 0 }).n > pre.v; }, [drv, pre], 20000);
  // stage 14: the driver's own half shows the charged move's card and screen edge, the card outside the middle third of that half
  { const cc = await p.evaluate(([drv]) => { const hud = [...document.querySelectorAll('.hud')].find(h => h.classList.contains('p2') === !!drv), c = hud?.querySelector('#chgCard'), e = hud?.querySelector('#chgEdge'), cv = hud?.parentElement?.getBoundingClientRect?.() || null;
      if (!c || c.hidden || !e || e.hidden) return null; const r = c.getBoundingClientRect(), hr = hud.getBoundingClientRect(), W = Math.min(hr.width, innerWidth / 2 + (drv ? 0 : 0)), x0 = drv ? innerWidth / 2 : 0, w = innerWidth / 2, h = innerHeight;
      return { text: c.innerText.replace(/\n/g, ' '), edge: +e.style.opacity, inMid: r.bottom > h / 3 && r.top < h * 2 / 3 && r.right > x0 + w / 3 && r.left < x0 + w * 2 / 3, box: [r.left, r.top, r.right, r.bottom].map(Math.round) }; }, [drv]);
    check(!!cc && (cc.edge > .1 || /Done/.test(cc.text)) && !cc.inMid, `${NAMES[side]} ${role} (${kind}): the driver's half shows the charged move's card ("${cc?.text}" at ${cc?.box?.join(', ')}, clear of the middle) and its screen edge (${cc?.edge}; it fades once the card says Done)`); }
  const rec = await p.evaluate(([drv]) => { const D = drv ? __ore.game2() : __ore.game, V = drv ? __ore.game : __ore.game2(), S = __ore.kit.KITSHOW.seen, H = __ore.split().host, me = H.units.find(u => u.id === D.me.id), K = __ore.kit;
    const a = S.get(D) || {}, c = S.get(V) || {}, run = K.kitState(H).runs.find(r => r.u === me); return { dn: a.name, vn: c.name, vv: c.v, dv: a.v, vby: c.by, id: D.me.id, meter: K.meterOf(H, K.pidOf(H, me)), wind: run ? +(run.go - H.time).toFixed(2) : -1, dist: Math.hypot(D.me.pos.x - V.me.pos.x, D.me.pos.z - V.me.pos.z) }; }, [drv]);
  const name = await p.evaluate(([s, r]) => __ore.kit.CHARGED[s][r].name, [side, role]);
  check(both && rec.dn === name && rec.vn === name && rec.vby === rec.id && rec.vv > 0 && rec.meter < .05, `${NAMES[side]} ${role} (${kind}): Q starts ${name}; the host's meter empties (${rec.meter.toFixed(2)}); the other half, ${rec.dist.toFixed(0)} m off, sees it start and hears it at ${rec.vv.toFixed(2)} of full (the driver at ${(rec.dv ?? 0).toFixed(2)})`);
  await until(([drv]) => { const row = [...document.querySelectorAll('#abil')].find(e => e.closest('.hud') && e.closest('.hud').classList.contains('p2') === !!drv), c = row?.querySelector('[data-slot="q"]'); return !!c && (parseFloat(c.style.getPropertyValue('--cd')) || 0) > .9; }, [drv], 30000);   // and the empty one
  const ring1 = await cell(drv, 'q');
  check(ring0 && ring1 && ring0.cd < .05 && ring0.on && ring1.cd > .9, `${NAMES[side]} ${role} (${kind}): the charged ring was full and lit before (${ring0?.cd}) and is empty after (${ring1?.cd})`);
  // stage 15: a move whose shells land ahead walks them along the aim it had at the start, as the rules do: each blast this screen drew is
  // `walk` metres past the one before on one straight line, the first `ahead` metres out from where the host's run started
  { const c = await p.evaluate(([s, r]) => __ore.kit.CHARGED[s][r], [side, role]);
    if (c.kind === 'pulses' && c.at === 'ahead') { await until(t => __ore.split().host.time > t, tq + c.wind + c.t + .6, 240000);
      const w = await p.evaluate(([drv]) => { const D = drv ? __ore.game2() : __ore.game, l = __ore.kit.KITSHOW.pulses.get(D)?.get(D.me.id) || [], f = window.__runFrom; if (l.length < 2 || !f) return { n: l.length, f: !!f };
        const st = l.slice(1).map((q, i) => Math.hypot(q[0] - l[i][0], q[1] - l[i][1])), dir = [(l[l.length - 1][0] - l[0][0]), (l[l.length - 1][1] - l[0][1])], L = Math.hypot(...dir), off = Math.max(...l.map(q => Math.abs(((q[0] - l[0][0]) * dir[1] - (q[1] - l[0][1]) * dir[0]) / (L || 1))));
        return { n: l.length, step: [Math.min(...st), Math.max(...st)].map(v => +v.toFixed(2)), off: +off.toFixed(2), first: +Math.hypot(l[0][0] - f.x, l[0][1] - f.z).toFixed(2), along: +((dir[0] * f.dx + dir[1] * f.dz) / (L || 1)).toFixed(3) }; }, [drv]);
      check(w.n >= 10 && Math.abs(w.step[0] - c.walk) < .05 && Math.abs(w.step[1] - c.walk) < .05 && w.off < .05 && Math.abs(w.first - c.ahead) < 1 && w.along > .99, `${NAMES[side]} ${role} (${kind}): ${c.name}'s ${w.n} blasts walk ${w.step?.join(' to ')} m apart (${c.walk} m) on one line (${w.off} m off it) along the aim at the start (${w.along}), the first ${w.first} m out (${c.ahead} m)`); } }
  await until(t => __ore.split().host.time > t + 2, r0, 240000);   // (the next body is a new one: its checks look only at its own run, so this one's need not end first)
}

try {
  p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(600000);
  p.on('pageerror', e => { console.log('[pageerror]', (e.stack || e.message).slice(0, 900)); fail.push('page error'); });
  await p.goto(page); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(() => localStorage.setItem('ore-else', JSON.stringify({ q: 1, hn: 3 }))); await p.reload(); await p.waitForFunction('window.__ore && __ore.game');
  check(await p.evaluate(() => __ore.keys.KB.ab === 'fixed'), 'the Fixed ability keys are on by default');
  const picks = await p.evaluate(SKIP => { const K = __ore.kit.KIT, out = {}; for (const s of [0, 1, 2]) for (const r of ['Line', 'Flank', 'Heavy', 'Support', 'Air']) out[s + r] = Object.keys(K).find(k => K[k].side === s && K[k].role === r && !SKIP.includes(k)); return out; }, SKIP);
  console.log('bodies:', Object.entries(picks).map(([k, v]) => `${k}=${v}`).join(' '));
  // `node test/kit.mjs 1` runs one side only (0 Ironhold, 1 Veyl, 2 Gloam): the whole file is too long for one run on the build machine
  const ONE = process.argv[2] === undefined ? -1 : +process.argv[2];
  for (const foe of [1, 2]) {
    if (ONE >= 0 && (ONE === 2) !== (foe === 2)) continue;
    await versus(foe);
    for (const [side, drv] of foe === 1 ? [[0, 0], [1, 1]] : [[2, 1]]) for (const role of ROLES) {
      if (ONE >= 0 && side !== ONE) continue;
      const kind = picks[side + role]; if (!kind) { check(false, `${NAMES[side]} has a ${role} body`); continue; }
      const ok = await stage(drv, kind); check(ok, `${NAMES[side]} ${role}: ${kind} is made and driven in player ${drv + 1}'s half`); if (!ok) continue;
      for (const [slot, code] of [['c', 'KeyC'], ['e', 'KeyE']]) { let f = await fires(drv, slot, code, kind); /* pressed again, up to twice more, when the wait has not started: on a slow machine the read can come while the cast is still winding up, or after a body of the match walked between the two */ for (let i = 0; i < 2 && !f.ok; i++) { console.log(`  (${kind} ${code}: ${f.why}; pressed again)`); await p.waitForTimeout(1500); f = await fires(drv, slot, code, kind); } check(f.ok, `${NAMES[side]} ${role} (${kind}): ${code.slice(3)} fires ${f.name || '?'} and its icon shows the wait${f.ok ? '' : ' · ' + f.why}`); }
      await charged(drv, kind, side, role);
    }
    if (foe === 1 && ONE <= 0) { // the radial: hold C on the Longshot (three abilities)
      const ok = await stage(0, 'longshot');
      await p.evaluate(() => { __ore.game.keys.add('KeyC'); __ore.game.pressed.add('KeyC'); });
      const open = ok && await until(() => { const e = [...document.querySelectorAll('#kitRad')].find(x => !x.closest('.hud').classList.contains('p2')); return e && !e.hidden && e.querySelectorAll('.kr').length >= 3; }, undefined, 40000);
      await p.evaluate(() => __ore.game.keys.delete('KeyC'));
      const whyNot = open ? '' : await p.evaluate(() => { const g = __ore.game, e = [...document.querySelectorAll('#kitRad')].find(x => !x.closest('.hud').classList.contains('p2')); return ' | ' + JSON.stringify({ kind: g.me?.kind, alive: g.me?.alive, phase: g.phase, cmd: !!g.cmd?.on, c: g.keys.has('KeyC'), now: __ore.kit.radialNow ? __ore.kit.radialNow(g) : 'no radialNow', el: e ? { hidden: e.hidden, n: e.querySelectorAll('.kr').length } : null, t: +g.time.toFixed(1), ab: __ore.keys.KB.ab }); });
      check(open, 'holding C on the Longshot opens the radial with its three or more abilities' + whyNot);
      // the row sits in the bottom left of its half, clear of the middle
      const box = await p.evaluate(() => { const e = [...document.querySelectorAll('#abil')].find(x => !x.closest('.hud').classList.contains('p2')), r = e.getBoundingClientRect(), h = e.closest('.hud').getBoundingClientRect(); return { l: r.left - h.left, r: r.right - h.left, t: r.top - h.top, b: r.bottom - h.top, w: h.width, h: h.height }; });
      check(box.b <= box.h + 1 && box.t > box.h * .6 && box.r < box.w * .62, `the kit row sits at the bottom, left of centre, in its half (${JSON.stringify(box)})`);
    }
    if (SHOTS) { // the icon row for six bodies of each side in this match
      const sides = foe === 1 ? [[0, 0], [1, 1]] : [[2, 1]];
      for (const [side, drv] of sides) { const six = await p.evaluate(s => Object.keys(__ore.kit.KIT).filter(k => __ore.kit.KIT[k].side === s && !['shaftmine', 'staketurret', 'piledriverset', 'gantryflak', 'stingerwalk', 'puffwalk'].includes(k)).filter((_, i) => i % 2 === 0).slice(0, 6), side);
        for (const kind of six) { if (!await stage(drv, kind)) continue; await p.waitForTimeout(600); const el = (await p.$$('#abil')).find(Boolean); const all = await p.$$('.hud' + (drv ? '.p2' : ':not(.p2)') + ' #abil');
          if (all[0]) await all[0].screenshot({ path: `${SHOTS}/row-${NAMES[side].toLowerCase()}-${kind}.png` }); void el; } }
    }
    await p.evaluate(() => { clearInterval(window.__keep); clearInterval(window.__faceT); document.getElementById('toMenu')?.click(); });
    await p.waitForTimeout(1000);
  }
  // Options: the Ability keys row, and Classic switches the keys back
  await p.evaluate(() => { document.getElementById('menu').hidden = false; document.getElementById('optsBtn').click(); document.querySelectorAll('#keySet button')[0].click(); document.getElementById('fHome').hidden = true; document.getElementById('fInner').hidden = false; document.getElementById('abKeysRow').scrollIntoView({ block: 'center' }); });
  const opt = await p.evaluate(() => { const r = document.getElementById('abKeysRow'), bs = [...r.querySelectorAll('button')]; const on0 = bs[0].classList.contains('on'); bs[1].click(); const ab1 = __ore.keys.KB.ab, on1 = bs[1].classList.contains('on'); bs[0].click(); return { shown: !r.hidden && r.getBoundingClientRect().height > 0, on0, ab1, on1, ab2: __ore.keys.KB.ab }; });
  check(opt.shown && opt.on0 && opt.ab1 === 'classic' && opt.on1 && opt.ab2 === 'fixed', `Options: "Ability keys: Fixed / Classic" switches the set (${JSON.stringify(opt)})`);
  if (SHOTS) { const r = await p.$('#abKeysRow'); if (r && await r.isVisible()) await r.screenshot({ path: `${SHOTS}/options-abilitykeys.png` }); }
} catch (e) { console.log('ERROR', e); fail.push('exception'); }
await b.close();
console.log(fail.length ? `\n${fail.length} FAILED` : '\nall kit browser checks passed'); process.exit(fail.length ? 1 : 0);

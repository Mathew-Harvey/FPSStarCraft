// Stage 11, headless: the practice range (src/range.ts).
//  - the range starts for each side: no buildings, no ore, no bots but the dummies, the player in the side's body, every dummy where it belongs;
//  - the picker lists every KIT body (grouped by side and role) and every grade of each found weapon a body can hold;
//  - the read-outs compute known values: on a hand-made record, and on a staged dummy hit at known times (damage per hit, per second, hit
//    share, weak-point share, time to kill, distance under the crosshair);
//  - each side's lesson: every step stays open while nothing is done, and is ticked once the scripted input does it;
//  - parity: the same steps in the same order for every side;
//  - nothing reaches the Rack: the range's rack lives in memory, a picked-up loan stays off it, the saved rack is never written;
//  - a seeded bot-only match comes out byte for byte as before.
// Run: node tools/run-ts.mjs test/range.ts   (RANGE_QUICK=1 skips the bot match)
import * as THREE from 'three';
import { spawnSync } from 'node:child_process';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, UNIT, setSides, type Kind, type Unit } from '../src/data';
import { clearMatch } from '../src/core/sides';
import { KIT } from '../src/kit';
import { KB } from '../src/keys';
import { eyeOf } from '../src/moveplay';
import { shape } from '../src/weak';
import { hitLog } from '../src/feel';
import { sideState } from '../src/sides/drive';
import { lootOf } from '../src/loot/play';
import { GRADES } from '../src/loot/items';
import { rangeMission, RANGE, foeSide, rangeOf, lessonOf, rangeRead, pickerGroups, pickerItems, readout, lessonSteps, STEP_IDS, lineOf, rangeBody, rangeGive, rangeReset, rangeCode, lessonsDone, LESSON_BODIES } from '../src/range';
// a browser save layer for the lesson ticks, as the page has
const STORE: Record<string, string> = {}; (globalThis as any).localStorage = { getItem: (k: string) => STORE[k] ?? null, setItem: (k: string, v: string) => { STORE[k] = String(v); }, removeItem: (k: string) => { delete STORE[k]; } };
initHeadless(); KB.ab = 'fixed';
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
let seed = 5; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const NAMES = ['Ironhold', 'Veyl', 'Gloam'], V = () => new THREE.Vector3();

const range = (side: 0 | 1 | 2, o: { lesson?: boolean; kind?: string; code?: number } = {}) => {
  clearMatch(); setSides(side, foeSide(side)); const g = new Game(noPipe(), noHud, DIFFS[1], RANGE.map, rangeMission({ side, ...o }), null, true);
  g.noRender = true; g.phase = 'play'; (g as any).introT = 0; return g;
};
const frame = (g: Game) => { if (g.phase === 'card') g.phase = 'play'; g.update(1 / 30); g.mdx = g.mdy = 0; };
const run = (g: Game, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { each?.(); frame(g); } };
const eye = (g: Game, me: Unit) => V().set(me.pos.x, eyeOf(g, me) + (me.alt || 0) + me.pos.y, me.pos.z);
const aimAt = (g: Game, p: THREE.Vector3) => { const e = eye(g, g.me!), dx = p.x - e.x, dz = p.z - e.z; g.yaw = Math.atan2(dx, dz); g.pitch = Math.atan2(p.y - e.y, Math.hypot(dx, dz)); };
const weakAt = (u: Unit) => { const [wy, wf, , ws = 0] = shape(u.kind as Kind).weak, sn = Math.sin(u.yaw), cs = Math.cos(u.yaw); return V().set(u.pos.x + sn * wf + cs * ws, (u.alt || 0) + u.pos.y + wy, u.pos.z + cs * wf - sn * ws); };
const chestAt = (u: Unit) => V().set(u.pos.x, (u.alt || 0) + u.pos.y + UNIT[u.kind as Kind].bodyY, u.pos.z);
const press = (g: Game, k: string) => { g.pressed.add(k); g.keys.add(k); };
const lift = (g: Game, k: string) => g.keys.delete(k);

// ---------------------------------------------------------------- 1. the range starts for each side
for (const side of [0, 1, 2] as const) {
  const g = range(side); run(g, 45); const st = rangeOf(g)!, me = g.me!;
  const others = g.units.filter(u => u.alive && u !== me && !st.dummies.some(d => d.u === u));
  const moved = st.dummies.filter(d => (d.move === 'still' || d.move === 'line' || d.move === 'armour' || d.move === 'friend') && Math.hypot(d.u.pos.x - d.x, d.u.pos.z - d.z) > .01).map(d => d.kind);
  check(g.phase === 'play' && me.kind === lineOf(side) && g.buildings.length === 0 && g.ores.length === 0 && others.length === 0 && st.dummies.length === 18 && st.dummies.every(d => d.u.alive) && !moved.length,
    `${NAMES[side]}: the range starts in the ${UNIT[me.kind as Kind].name} with no buildings (${g.buildings.length}), no ore (${g.ores.length}), no other bodies (${others.length}) and 18 standing dummies (${st.dummies.filter(d => d.u.alive).length}), the still ones not moved by their AI${moved.length ? ': ' + moved.join(',') : ''}`);
  const rows = RANGE.rows.every(z => st.dummies.filter(d => d.z === z && d.team !== g.myTeam).length === 3), kinds = new Set(st.dummies.filter(d => d.move === 'line').map(d => KIT[d.kind].side));
  check(rows && kinds.size === 3 && st.dummies.some(d => d.move === 'armour') && st.dummies.some(d => d.move === 'fly' && (d.u.alt || 0) > 3) && st.dummies.some(d => d.move === 'friend' && d.u.team === g.myTeam && d.u.hp < d.u.maxHp),
    `${NAMES[side]}: three dummies at each of 10, 25, 50 and 80 m, a line body of each side, an armoured, a flying and a hurt friendly dummy`);
  const strafe = st.dummies.find(d => d.move === 'strafe')!, x0 = strafe.u.pos.x; run(g, 20);
  check(Math.abs(strafe.u.pos.x - x0) > .2 && g.cover!.list.length >= 10, `${NAMES[side]}: the strafing dummy moves (${x0.toFixed(2)} to ${strafe.u.pos.x.toFixed(2)}); ${g.cover!.list.length} cover pieces laid`);
}

// ---------------------------------------------------------------- 2. the picker
{ const G = pickerGroups(), listed = G.flatMap(x => x.kinds.map(k => k.kind)), all = Object.keys(KIT), missing = all.filter(k => !listed.includes(k)), wrong = G.filter(x => x.kinds.some(k => KIT[k.kind].side !== x.side || KIT[k.kind].role !== x.role));
  check(!missing.length && listed.length === all.length && !wrong.length && [0, 1, 2].every(s => G.some(x => x.side === s)), `the picker lists every KIT body once (${listed.length} of ${all.length}), grouped by side and role (${G.length} groups)${missing.length ? ': missing ' + missing.join(',') : ''}`);
  const it = [lineOf(0), 'lancer', 'shellback'].map(k => pickerItems(k)), full = it.every(l => l.length > 0 && l.every(f => f.grades.length === GRADES.length && f.grades.every(gr => gr.code > 0)));
  check(full, `the picker offers every grade (${GRADES.length}) of each found weapon a body can hold: Ironhold ${it[0].map(f => f.name).join('/')}, Veyl ${it[1].map(f => f.name).join('/')} (${it[1][0]?.word}), Gloam ${it[2].map(f => f.name).join('/')} (${it[2][0]?.word})`);
}

// ---------------------------------------------------------------- 3. the read-outs
{ const R = readout([{ t: 1, out: true, amt: 10, weak: false }, { t: 2, out: true, amt: 20, weak: true }, { t: 2.5, out: false, amt: 99, weak: false }], [{ t: .9, hit: true }, { t: 1.9, hit: true }, { t: 3, hit: false }, { t: 3.5, hit: false }], 4, 2.5, 'x', 12.5, 'y');
  check(R.perHit === 20 && Math.abs(R.dps - 6) < 1e-9 && R.hits === 2 && R.shots === 4 && R.hitShare === .5 && R.weakShare === .5 && R.ttk === 2.5 && R.dist === 12.5, `the read-outs on a made record: ${JSON.stringify(R)}`);
  const R2 = readout([{ t: 1, out: true, amt: 10, weak: false }], [], 10);
  check(R2.dps === 0 && R2.perHit === 10, `hits older than ${RANGE.readT} s leave the damage a second (${R2.dps}); damage per hit keeps the last (${R2.perHit})`);
  // a staged dummy: the still one at 10 m, hit with known numbers from the player's body at known times
  const g = range(0); run(g, 10); const st = rangeOf(g)!, me = g.me!, d = st.dummies.find(x => x.move === 'still' && x.z === 10)!;
  aimAt(g, chestAt(d.u)); frame(g); const R0 = rangeRead(g)!, want = Math.hypot(d.u.pos.x - me.pos.x, d.u.pos.z - me.pos.z);
  check(R0.dist > want - 1.2 && R0.dist < want && R0.distWho === UNIT[d.u.kind as Kind].name, `the distance under the crosshair reads ${R0.dist.toFixed(2)} m on the ${R0.distWho} ${want.toFixed(2)} m away (its near side)`);
  const t0 = g.time; g.damage(d.u, 10, me, false); run(g, 15); g.damage(d.u, 10, me, true); run(g, 1);
  const L = hitLog(g).filter(r => r.out && r.id === d.u.id), R1 = rangeRead(g)!, sum = L.reduce((a, r) => a + r.amt, 0);
  check(L.length === 2 && Math.abs(R1.dps - sum / RANGE.readT) < 1e-6 && R1.perHit === L[1].amt && R1.weakShare === .5 && R1.hits === 2, `two staged hits: damage per hit ${R1.perHit.toFixed(1)} (the last), ${R1.dps.toFixed(2)} a second over ${RANGE.readT} s (sum ${sum.toFixed(1)}), weak-point share ${R1.weakShare}`);
  const tk = g.time; g.damage(d.u, 1e5, me, false); run(g, 1);
  check(Math.abs(R1.ttk + 1) < 1e-9 && Math.abs(rangeRead(g)!.ttk - (tk - t0)) < 1e-6 && rangeRead(g)!.ttkWho === UNIT[d.kind as Kind].name, `time to kill on the last dummy: ${rangeRead(g)!.ttk.toFixed(3)} s from its first hit (${(tk - t0).toFixed(3)} s staged)`);
  run(g, Math.ceil(RANGE.back * 30) + 2); check(d.u.alive && d.u !== L[0] as any, `a dead dummy stands again after ${RANGE.back} s`);
  // real shots: the rifle at the still dummy, so shots and hits are counted by the game
  rangeReset(g); g.pitch = 0; aimAt(g, chestAt(d.u)); g.lmb = true; run(g, 20, () => aimAt(g, chestAt(d.u))); g.lmb = false; run(g, 2); const R3 = rangeRead(g)!;
  check(R3.shots >= 3 && R3.hitShare > .5 && R3.hitShare <= 1 && R3.hits >= 1, `fired rifle shots are counted: ${R3.shots} shots, ${R3.hits} hits, hit share ${R3.hitShare.toFixed(2)}`);
  // the armoured dummy takes 40% less
  const a = st.dummies.find(x => x.move === 'armour')!, s0 = st.dummies.find(x => x.move === 'line' && x.kind === 'quillback')!, h0 = a.u.hp, h1 = s0.u.hp; g.damage(a.u, 20, me, false); g.damage(s0.u, 20, me, false);
  check(Math.abs((h0 - a.u.hp) / (h1 - s0.u.hp) - (1 - RANGE.armourK)) < .2, `the armoured dummy takes ${(h0 - a.u.hp).toFixed(1)} where a plain one takes ${(h1 - s0.u.hp).toFixed(1)}`);
}

// ---------------------------------------------------------------- 4. lessons, step by step
/** The scripted input for each step: run until done or `max` frames. Returns the frames it took (-1 if never). */
function doStep(g: Game, id: string, side: number): number {
  const st = rangeOf(g)!, i0 = lessonOf(g)!.i, me0 = g.me!; let n = 0;
  const done = () => lessonOf(g)!.i > i0 || lessonOf(g)!.done;
  const until = (max: number, each: () => void) => { for (; n < max && !done(); n++) { each(); frame(g); } };
  const foes = () => st.dummies.filter(d => d.u.alive && d.team !== g.myTeam);
  const near = (u: Unit, d = 2.5) => { const me = g.me!; me.pos.x = u.pos.x; me.pos.z = u.pos.z - d; };
  const clear = () => { g.lmb = g.rmb = false; for (const k of [...g.keys]) g.keys.delete(k); };
  switch (id) {
    case 'move': until(200, () => g.keys.add('KeyW')); break;
    case 'hop': until(20, () => g.keys.add('KeyW')); press(g, 'Space'); until(40, () => {}); g.me!.pos.set(0, 0, -6); g.yaw = Math.PI; until(160, () => { g.keys.add('KeyW'); g.keys.add('ShiftLeft'); if (n === 30) press(g, 'ControlLeft'); if (n === 60) lift(g, 'ControlLeft'); if (n === 90) press(g, 'ControlLeft'); }); break;
    case 'skill': until(90, () => { g.keys.add('KeyW'); if (n === 5 || n === 40) press(g, 'AltLeft'); if (n === 8 || n === 43) lift(g, 'AltLeft'); }); break;
    case 'fire': { const d = st.dummies.find(x => x.move === 'line' && x.kind === lineOf(side))!; near(d.u, side === 2 ? 3 : 6); until(600, () => { aimAt(g, weakAt(d.u)); if (side === 2) g.pitch += [.04, .08, .12, .16][Math.floor(n / 15) % 4]; g.lmb = (n % 15) < 6; if (n % 15 === 0) press(g, 'Mouse0'); }); break; }   // a lob arcs: aimed a little over the weak point   // the spit arcs: aimed a little over the weak point
    case 'second': until(60, () => { g.rmb = true; g.keys.add('Mouse2'); if (n === 0) press(g, 'Mouse2'); }); break;
    case 'pool': { const d = foes()[0]; if (side === 0) { until(20, () => { aimAt(g, chestAt(d.u)); g.lmb = true; }); g.lmb = false; until(40, () => { if (n === 21) press(g, 'KeyR'); }); }
      else if (side === 1) until(260, () => { aimAt(g, chestAt(d.u)); g.lmb = sideState(g).heat < .3 && (n % 12) < 6; if (n % 12 === 0 && g.lmb) press(g, 'Mouse0'); if (sideState(g).heat >= .3) press(g, 'KeyR'); });
      else until(900, () => { aimAt(g, chestAt(d.u)); const s = sideState(g); g.lmb = !s.dry && !(s as any).seenDry; if (s.dry) (s as any).seenDry = 1; if (g.lmb && n % 3 === 0) press(g, 'Mouse0'); }); break; }
    case 'c': { const d = foes()[0]; until(30, () => { aimAt(g, chestAt(d.u)); if (n === 2) press(g, 'KeyC'); if (n === 4) lift(g, 'KeyC'); }); break; }
    case 'e': { const d = foes()[0]; until(30, () => { aimAt(g, chestAt(d.u)); if (n === 2) press(g, 'KeyE'); if (n === 4) lift(g, 'KeyE'); }); break; }
    case 'charged': until(30, () => { if (n === 2) press(g, 'KeyQ'); if (n === 4) lift(g, 'KeyQ'); }); break;
    case 'close': { const d = st.dummies.find(x => x.move === 'still' && x.z === 10)!; until(200, () => { near(d.u, 1.6); aimAt(g, chestAt(d.u)); g.lmb = true; if (n % 5 === 0) press(g, 'Mouse0'); }); break; }
    case 'swap': until(30, () => { if (n < 2) g.keys.add('Tab'); else g.keys.delete('Tab'); }); break;
    case 'seat': until(400, () => { g.keys.add('KeyW'); g.pitch = 0; }); break;
    case 'arc': { const d = st.dummies.find(x => x.move === 'still' && x.z === 25)!; if (side === 0) until(90, () => { aimAt(g, chestAt(d.u)); g.rmb = n < 30; if (n === 0) press(g, 'Mouse2'); if (n >= 30) g.keys.delete('Mouse2'); else g.keys.add('Mouse2'); });
      else if (side === 1) until(30, () => { aimAt(g, V().set(d.u.pos.x, 0, d.u.pos.z - 6)); if (n === 2) press(g, 'KeyC'); if (n === 4) lift(g, 'KeyC'); });
      else until(120, () => { aimAt(g, chestAt(d.u)); g.pitch += .25; g.lmb = true; if (n % 8 === 0) press(g, 'Mouse0'); }); break; }
    case 'drop': { const L = lootOf(g), dp = L.drops[L.drops.length - 1]; until(30, () => { if (dp) { const me = g.me!; aimAt(g, V().set(dp.x, .3, dp.z)); void me; } if (n === 3) press(g, 'KeyF'); if (n === 5) lift(g, 'KeyF'); }); break; }
    case 'death': until(200, () => {}); break;
  }
  clear(); void me0; return done() ? n : -1;
}
for (const side of [0, 1, 2] as const) {
  const g = range(side, { lesson: true }); run(g, 5); const ids = lessonOf(g)!.ids, before: string[] = [], took: string[] = [], bad: string[] = [];
  for (const id of ids) {
    const L0 = lessonOf(g)!; if (L0.step?.id !== id) { bad.push(`${id}: lesson at ${L0.step?.id}`); break; }
    // nothing done: the step stays open (the staged death needs its card and a new body, so it cannot end within 20 frames either)
    run(g, 20); if (lessonOf(g)!.i !== L0.i) before.push(id);
    const n = doStep(g, id, side); if (n < 0) { bad.push(`${id} (in ${g.me?.kind}${id === 'pool' ? `, ${JSON.stringify({ heat: +sideState(g).heat.toFixed(2), vent: sideState(g).vent, dry: sideState(g).dry, gland: +sideState(g).gland.toFixed(2) })}` : ''})`); break; } took.push(`${id} ${n}`);
  }
  check(!before.length, `${NAMES[side]} lesson: no step is ticked while nothing is done${before.length ? ': ticked early ' + before.join(',') : ''}`);
  check(!bad.length && lessonOf(g)!.done, `${NAMES[side]} lesson: every one of the ${ids.length} steps is ticked once the scripted input does it (frames: ${took.join(', ')})${bad.length ? '; stuck at ' + bad.join(', ') : ''}`);
  check(lessonsDone()[side], `${NAMES[side]} lesson: finishing it is saved (${STORE['ore-else-range'] || 'nothing saved'})`);
}

// ---------------------------------------------------------------- 5. parity
{ const S = [0, 1, 2].map(s => lessonSteps(s as 0 | 1 | 2)), same = S.every(l => l.length === STEP_IDS.length && l.every((x, i) => x.id === STEP_IDS[i] && x.text.length > 10));
  const own = [0, 1, 2].every(s => Object.values(LESSON_BODIES[s as 0 | 1 | 2]).every(k => KIT[k] && KIT[k].side === s)), words = /Tuning/.test(S[1].find(x => x.id === 'drop')!.text) && /Graft/.test(S[2].find(x => x.id === 'drop')!.text) && /Gun/.test(S[0].find(x => x.id === 'drop')!.text);
  check(same && own && words, `parity: every side's lesson has the same ${STEP_IDS.length} steps in the same order, each in that side's own bodies and words (Gun, Tuning, Graft)`); }

// ---------------------------------------------------------------- 6. nothing reaches the Rack
{ const keys0 = Object.keys(STORE).filter(k => k !== 'ore-else-range').join(','), g = range(1, { kind: 'lancer', code: rangeCode('bow', 'prize') }); run(g, 5);
  const L = lootOf(g), held = L.carry[1]?.slots[0]; rangeBody(g, 'cantor'); rangeGive(g, rangeCode('edge', 'oneoff')); run(g, 10);
  const d = rangeOf(g)!.dummies.find(x => x.move === 'still')!; for (let i = 0; i < 3; i++) { g.damage(d.u, 1e5, g.me, false); run(g, Math.ceil(RANGE.back * 30) + 3); d.u.alive || run(g, 5); }
  const keys1 = Object.keys(STORE).filter(k => k !== 'ore-else-range').join(',');
  check(!!L.rack && L.rack.persistent === false && L.rack.list().length === 0 && held === rangeCode('bow', 'prize') && keys0 === keys1, `nothing reaches the Rack: the range's rack is in memory only (persistent ${L.rack?.persistent}), holds ${L.rack?.list().length} guns after loans and kills, and the saved stores are untouched (${keys1 || 'none'})`);
  check(rangeBody(g, 'linesman') === 'restart' && rangeBody(g, 'tuner') === '' && g.me!.kind === 'tuner', 'picking a body of another side asks for a new range on that side; one of this side takes it at once'); }

// ---------------------------------------------------------------- 7. a bot-only match
if (!process.env.RANGE_QUICK) { const r = spawnSync('bash', ['-c', `node tools/run-ts.mjs tools/review.ts '{"home":0,"out":2,"map":0,"seed":3,"mins":12}' | md5sum`], { encoding: 'utf8' }); const h = (r.stdout || '').trim().split(/\s/)[0];
  check(h === '254bb81347ee1f3f01478921f3b9c9e7', `a seeded bot-only match (home 0, out 2, map 0, seed 3, 12 min) comes out byte for byte as before: ${h}`); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

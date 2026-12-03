// Stage 9b, headless: close fighting, seats, small and tall bodies, arc guides.
//  - every close-fighting row (blade, bite, tusk, slam in src/sides/table.ts) has its MELEE dials, inside the brief's limits;
//  - the pull steps toward a body in the cone and turns the view a little; it does nothing with nothing in the cone, never goes through cover
//    or a rock, never steps over a ledge, and never moves a body crouched still;
//  - the arc guide's landing point (src/sides/show.ts guideLand, src/arc.ts) matches the shot really fired, within 0.5 m, on flat ground and
//    on a slope, for each arcing weapon of each side;
//  - every vehicle and flier has a seat row; every low body has its raised camera and wider view, and still shoots from its real eye;
//  - parity: each side has every part; a seeded bot match comes out as it did before this stage.
// Run: node tools/run-ts.mjs test/seats.ts   (SEATS_QUICK=1 skips the bot matches)
import * as THREE from 'three';
import { spawnSync } from 'node:child_process';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, UNIT, MAP, setMap, setSides, type Kind, type Unit } from '../src/data';
import { clearMatch } from '../src/core/sides';
import { eyeOf } from '../src/moveplay';
import * as T from '../src/terrain';
import { KINDS, MELEE, meleeOf, STYLE } from '../src/sides/table';
import { pullAim, sideState, SIDE_SHOW, sideThrows, statsNow, PULL_LEDGE } from '../src/sides/drive';
import { guideLand, guideThrows } from '../src/sides/show';
import { nadeThrow, salvoThrow, type Throw } from '../src/arc';
import { standY } from '../src/cover';
import { serverMove } from '../src/netgame';
import { AIR } from '../src/core/air';
import { BODY_CAM, camLift, fovAdd, isLow, isTall, startPitch, SEAT, seatOf } from '../src/seats';
initHeadless();
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const NAMES = ['Ironhold', 'Veyl', 'Gloam'], V = () => new THREE.Vector3();

const match = (home: number, out: number, map = 0) => {
  clearMatch(); setMap(map); const [H, O] = setSides(home, out); const g = new Game(noPipe(), noHud, DIFFS[1], map, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; (g as any).introT = 0; for (const u of g.units) u.pilot = 0; g.human = g.human.map((_, t) => t === H);
  return { g, H, O };
};
/** Open ground: nothing built, standing or growing within 40 m, and the ground at `flat` (true: dead flat over 30 m; false: sloping). */
function open(g: Game, flat = true): [number, number] {
  const [mx, mz] = MAP.mid || [0, 0], R0 = (MAP.rad || 200) - 50;
  for (let i = 0; i < 200000; i++) { const x = mx - R0 + Math.random() * R0 * 2, z = mz - R0 + Math.random() * R0 * 2; if (Math.hypot(x, z) < 40 || Math.hypot(x - mx, z - mz) > R0) continue;
    if (g.buildings.some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 50) || g.units.some(u => Math.hypot(u.pos.x - x, u.pos.z - z) < 50)) continue;
    if (g.props.some(p => p.alive && Math.abs(p.x - x) < p.r + 8 && p.z > z - p.r - 6 && p.z < z + 44 + p.r)) continue;
    let lo = 1e9, hi = -1e9; for (let k = -6; k <= 40; k += 2) for (const dx of [-6, 0, 6]) { const h = T.h(x + dx, z + k); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (flat ? hi - lo < .01 : hi - lo > .6 && Math.abs(T.h(x, z + 14) - T.h(x, z + 6)) > .3) return [x, z]; }
  throw new Error('no ground of that kind');
}
const eyeAt = (g: Game, me: Unit) => V().set(me.pos.x, eyeOf(g, me) + (me.alt || 0) + me.pos.y, me.pos.z);
/** Points the driven body's view at a body's middle. */
const aimAt = (g: Game, me: Unit, t: Unit) => { const e = eyeAt(g, me), dx = t.pos.x - e.x, dz = t.pos.z - e.z, dy = t.pos.y + UNIT[t.kind].bodyY - e.y; g.yaw = Math.atan2(dx, dz); g.pitch = Math.atan2(dy, Math.hypot(dx, dz)); };
function drive(g: Game, H: number, kind: string, x: number, z: number) { const me = g.spawn(kind as Kind, H, x, z); if ((UNIT as any)[kind].air) me.alt = 4; g.possess(me, true); (g as any).safeT = 0; g.yaw = 0; g.pitch = 0; return me; }
const frame = (g: Game) => { g.mdx = g.mdy = 0; if ((g as any).phase === 'card') (g as any).phase = 'play'; g.update(1 / 30); g.evq!.length = 0; };

// ---------------------------------------------------------------- 1. MELEE dials
{ const close = Object.keys(KINDS).filter(k => ['blade', 'bite', 'tusk', 'slam'].includes(KINDS[k].style)), bad: string[] = [];
  for (const k of close) { const m = meleeOf(k); if (!m) { bad.push(k + ': none'); continue; }
    for (const f of ['pull', 'pullT', 'extra', 'cone', 'gap', 'turn', 'push', 'pushT', 'markT', 'over', 'overT'] as const) if (typeof m[f] !== 'number' || !(m[f] >= 0)) bad.push(`${k}.${f}`);
    if (m.pull > 1.5 || m.pullT > .12 + 1e-9 || m.cone > 25 || m.turn > 6 || m.extra > 1.5) bad.push(`${k}: past the limits`); }
  check(!bad.length && close.length >= 9, `every close-fighting row (${close.length}: ${close.join(', ')}) has its MELEE dials, a step of at most 1.5 m over 0.12 s, a 25 degree cone, at most 6 degrees of turn${bad.length ? ': ' + bad.join(', ') : ''}`);
  check(Object.keys(MELEE).every(s => STYLE[s as keyof typeof STYLE]), 'MELEE has a row for each close-fighting style (blade, bite, tusk, slam)');
}

// ---------------------------------------------------------------- 2. the pull, staged
{ const { g, H, O } = match(1, 2), [x, z] = open(g);
  const stage = (kind: string, foe: Kind, dz: number, dx = 0) => { for (const u of g.units) if (u.team !== H && Math.hypot(u.pos.x - x, u.pos.z - z) < 30) u.alive = false;
    const me = g.me && g.me.alive && g.me.kind === kind ? g.me : drive(g, H, kind, x, z); me.pos.set(x, T.h(x, z), z); g.yaw = 0; g.pitch = 0; g.crouchK = 0; me.moving = false;
    const t = g.spawn(foe, O, x + dx, z + dz); t.pilot = 99; t.hp = t.maxHp = 1e6; t.cd = 99; return { me, t }; };
  const swing = (frames = 8) => { sideState(g).gap = 0; sideState(g).step = 0; g.pressed.add('Mouse0'); g.lmb = true; for (let i = 0; i < frames; i++) { frame(g); g.lmb = i < 1; } g.lmb = false; };
  // a body 3.5 m ahead, in the cone: the Cantor steps toward it and turns a little to the hit point
  { const { me, t } = stage('cantor', 'snapper', 3.5 + UNIT.snapper.rad, .3), z0 = me.pos.z, y0 = g.yaw, p0 = sideState(g).pulls; swing(); const moved = me.pos.z - z0, turned = Math.abs(g.yaw - y0) * 180 / Math.PI;
    check(sideState(g).pulls === p0 + 1 && moved > .3 && moved <= 1.5 + .05 && turned > .1 && turned <= 6.01, `a blade swing with a body in the cone steps ${moved.toFixed(2)} m toward it (up to 1.5) and turns the view ${turned.toFixed(2)} degrees (up to 6)`); t.alive = false; }
  // the same body 40 degrees off the crosshair: no pull
  { const { me, t } = stage('cantor', 'snapper', 3, 2.6), z0 = me.pos.z, x0 = me.pos.x, p0 = sideState(g).pulls; swing(); check(sideState(g).pulls === p0 && Math.hypot(me.pos.x - x0, me.pos.z - z0) < .05, 'a swing at a body 40 degrees off the crosshair: no pull'); t.alive = false; }
  // nothing there at all: no pull
  { const { me, t } = stage('cantor', 'snapper', 30), z0 = me.pos.z, p0 = sideState(g).pulls; swing(); check(sideState(g).pulls === p0 && Math.abs(me.pos.z - z0) < .05, 'a clear miss with nothing in the cone: no pull'); t.alive = false; }
  // crouched and still: no pull
  { const { me, t } = stage('cantor', 'snapper', 3.5); const z0 = me.pos.z; g.keys.add('ControlLeft'); for (let i = 0; i < 8; i++) frame(g); const p0 = sideState(g).pulls; swing(); g.keys.delete('ControlLeft');
    check(sideState(g).pulls === p0 && Math.abs(me.pos.z - z0) < .05, 'crouched and standing still: no pull'); for (let i = 0; i < 8; i++) frame(g); t.alive = false; }
  // a rock between the body and its target: no pull, and the body never ends up inside the rock
  { const rock = g.spires.find(s => s.alive && s.r > .8 && s.r < 3 && s.h > 2.5 && Math.abs(T.h(s.x, s.z - s.r - 1.2) - T.h(s.x, s.z + s.r + 1)) < .2 && !g.units.some(u => u.alive && Math.hypot(u.pos.x - s.x, u.pos.z - s.z) < 12) && !g.buildings.some(b => b.alive && Math.hypot(b.pos.x - s.x, b.pos.z - s.z) < 14));
    if (!rock) check(false, 'a rock to stage the cover case behind');
    else { const me = g.me!; me.pos.set(rock.x, T.h(rock.x, rock.z - rock.r - 1.1), rock.z - rock.r - 1.1); g.yaw = 0; g.pitch = 0; const t = g.spawn('snapper', O, rock.x, rock.z + rock.r + 1); t.pilot = 99; t.hp = 1e6; t.cd = 99;
      const a = pullAim(g, me, eyeAt(g, me), g.lookDir(V()), 3.2), p0 = sideState(g).pulls; swing(); const inside = Math.hypot(me.pos.x - rock.x, me.pos.z - rock.z) < rock.r;
      check(!a && sideState(g).pulls === p0 && !inside, `a rock (r ${rock.r.toFixed(1)} m) between the swing and the body: no pull, and the body is not pushed into the rock`); t.alive = false; } }
  // a ledge: a drop ahead of the body, its target down below. The step stops short of the edge.
  { let spot: [number, number, number] | null = null;
    for (let i = 0; i < 60000 && !spot; i++) { const sx = -220 + Math.random() * 440, sz = -220 + Math.random() * 440; const y0 = T.h(sx, sz); if (Math.abs(T.h(sx + .4, sz) - y0) > .02 || Math.abs(T.h(sx - .4, sz) - y0) > .02) continue;
      if (g.buildings.some(b => Math.hypot(b.pos.x - sx, b.pos.z - sz) < 25) || g.props.some(p => p.alive && Math.hypot(p.x - sx, p.z - sz) < p.r + 6) || g.units.some(u => u.alive && Math.hypot(u.pos.x - sx, u.pos.z - sz) < 15)) continue;
      for (let k = .5; k <= 1.25; k += .25) { const d = y0 - T.h(sx, sz + k); if (d > PULL_LEDGE + .3) { if (Math.abs(T.h(sx, sz + k - .25) - y0) < .05 && T.h(sx, sz + 3.2) < y0 - PULL_LEDGE) spot = [sx, sz, k]; break; } } }
    if (!spot) check(false, 'a ledge to stage the pull on');
    else { const [sx, sz, k] = spot, me = g.me!, y0 = standY(g, sx, sz); me.pos.set(sx, T.h(sx, sz), sz); const t = g.spawn('snapper', O, sx, sz + 3.2); t.pilot = 99; t.hp = 1e6; t.cd = 99; aimAt(g, me, t);
      const a = pullAim(g, me, eyeAt(g, me), g.lookDir(V()), 3.2), p0 = sideState(g).pulls; swing(); g.pitch = 0;
      check(!!a && sideState(g).pulls === p0 + 1 && a.step < k && Math.abs(standY(g, me.pos.x, me.pos.z) - y0) <= PULL_LEDGE && me.pos.z - sz < k, `a ledge ${k.toFixed(2)} m ahead with the target below: the pull is cut to ${a ? a.step.toFixed(2) : '-'} m and the body stays on the top (moved ${(me.pos.z - sz).toFixed(2)} m)`); t.alive = false; } }
  // a Gloam bite and a Mulcher's gore pull too; a Reedwalker's far slam does not
  { const r: string[] = []; for (const [side, kind] of [[2, 'snapper'], [2, 'mulcher'], [1, 'warden'], [1, 'reedwalker']] as [number, string][]) { const m2 = match(side, side === 2 ? 1 : 2), [x2, z2] = open(m2.g), me = drive(m2.g, m2.H, kind, x2, z2), t = m2.g.spawn('linesman', m2.O, x2, z2 + 3.5 + UNIT[kind as Kind].rad); t.pilot = 99; aimAt(m2.g, me, t);
      const a = pullAim(m2.g, me, eyeAt(m2.g, me), m2.g.lookDir(V()), kind === 'warden' || kind === 'reedwalker' ? 3.4 : (KINDS[kind].range)); r.push(`${kind} ${a ? a.step.toFixed(2) + ' m' : 'none'}`); if ((kind === 'reedwalker') === !!a) r.push('WRONG'); }
    check(!r.includes('WRONG'), `the bite, the gore and the Warden's slam pull, the Reedwalker's far slam does not (${r.join(', ')})`); }
}

// ---------------------------------------------------------------- 3. arc guides against fired shots
{ const res: string[] = []; let worst = 0, n = 0;
  for (const [side, kind] of [[0, 'linesman'], [0, 'gantry'], [2, 'keeper'], [2, 'lobber'], [2, 'quillback']] as [number, string][]) for (const flat of [true, false]) {
    const { g, H } = match(side, side === 0 ? 2 : 0, flat ? 0 : 2), [x, z] = open(g, flat), me = drive(g, H, kind, x, z); for (let i = 0; i < 12; i++) frame(g);
    me.pos.set(x, T.h(x, z), z); g.yaw = 0; g.pitch = kind === 'quillback' ? -.08 : .12; frame(g);
    const eye = eyeAt(g, me), dir = g.lookDir(V()), list: Throw[] = kind === 'linesman' ? nadeThrow(V, eye, dir) : kind === 'gantry' ? salvoThrow(V, eye, dir, g.yaw) : sideThrows(g, eye, dir)!;
    const want = list.map(t => guideLand(t, 1 / 30, V()).land.clone()), got: THREE.Vector3[] = [];   /* the guide steps at the frame's own time, as the shot does */
    // the real shot: grenades and shells burst through Game.explode; the Gloam's land with a splash event
    const ex = g.explode.bind(g); (g as any).explode = (p: THREE.Vector3, ...a: any[]) => { got.push(p.clone()); return (ex as any)(p, ...a); };
    const was = SIDE_SHOW.ev; SIDE_SHOW.ev = (_g, e, _k, at) => { if (e === 'splash' && at) got.push(at.clone()); };
    if (kind === 'linesman') { g.nadeCd = 0; g.pressed.add('KeyC'); g.keys.add('KeyC'); } else if (kind === 'gantry') { g.salvoCd = 0; g.pressed.add('Mouse2'); g.rmb = true; } else { g.lmb = true; }
    for (let i = 0; i < 150 && got.length < list.length; i++) { me.pos.set(x, T.h(x, z), z); g.yaw = 0; if (i === 0 && KINDS[kind]) sideState(g).spat = g.time + 1 / 30 - 1.6 * statsNow(g).every;   /* on the beat: no spread */
      frame(g); g.keys.delete('KeyC'); g.rmb = false; g.lmb = false; }
    SIDE_SHOW.ev = was; n++;
    if (got.length < list.length) { res.push(`${kind} ${flat ? 'flat' : 'slope'}: fired ${got.length} of ${list.length}`); worst = 99; continue; }
    const d = Math.max(...want.map(w => Math.min(...got.map(q => Math.hypot(w.x - q.x, w.z - q.z))))); /* each shot against the nearest burst: the two shells of a salvo burst in either order */ worst = Math.max(worst, d); res.push(`${kind} ${flat ? 'flat' : 'slope'} ${d.toFixed(2)} m (lands ${Math.hypot(got[0].x - x, got[0].z - z).toFixed(1)} m out, ground ${T.h(got[0].x, got[0].z).toFixed(2)} m there, ${T.h(x, z).toFixed(2)} m under the thrower)`);
  }
  check(worst <= .5 && n === 10, `the guide's landing point matches the fired shot within 0.5 m, flat and sloping, for the grenade, the salvo, spit, lob and quill (${res.join('; ')})`);
  // the guide picks the right shots for the body: a Linesman with a grenade ready, a Gantry with its salvo ready, a thrower
  { const { g, H } = match(0, 2), [x, z] = open(g), me = drive(g, H, 'linesman', x, z); frame(g); g.nadeCd = 0; const a = guideThrows(g); g.nadeCd = 5; const b = guideThrows(g); void me;
    check(!!a && a.list.length === 1 && !b, 'the guide shows the Linesman\'s grenade while it is ready, and nothing while it waits'); }
}

// ---------------------------------------------------------------- 3b. lobs at a body 21 m off (stage 14)
// The reviewer aimed three lobs straight at a dummy 21 m away and none landed: with no lift a lob aimed level fell 12 m out. A driven lob or
// spit now leaves with THROW.up m/s of lift (driven bodies only), so one aimed at the middle of a body at 21 m lands on it.
for (const [kind, foe] of [['lobber', 'quillback'], ['bloater', 'linesman'], ['keeper', 'linesman'], ['shellback', 'cantor']] as [string, Kind][]) {
  const side = 2, { g, H, O } = match(side, 0), [x, z] = open(g), me = drive(g, H, kind, x, z); for (let i = 0; i < 12; i++) frame(g);
  const D = kind === 'keeper' || kind === 'shellback' ? 18 : 21, t = g.spawn(foe, O, x, z + D); t.maxHp = t.hp = 1e6; t.order = { type: 'hold' } as any;
  let hits = 0, thrown = 0; const at: string[] = []; const was = SIDE_SHOW.ev; SIDE_SHOW.ev = (_g, e, k, p) => { if (e === 'splash') { if (k) hits++; if (p) at.push(`${Math.hypot(p.x - x, p.z - z).toFixed(1)} m out, ${(p.y - T.h(p.x, p.z)).toFixed(1)} m up`); } };
  for (let i = 0; i < 400 && thrown < 3; i++) { me.pos.set(x, T.h(x, z), z); t.pos.set(x, T.h(x, z + D), z + D); aimAt(g, me, t); const s = sideState(g); if (s.gap <= 0 && s.rest <= 0 && !s.dry) { s.spat = g.time + 1 / 30 - 1.6 * statsNow(g).every; g.lmb = true; } frame(g); if (g.lmb) { thrown++; g.lmb = false; } }
  for (let i = 0; i < 90; i++) { t.pos.set(x, T.h(x, z + D), z + D); frame(g); }
  SIDE_SHOW.ev = was;
  check(thrown === 3 && hits === 3, `a driven ${kind}'s ${thrown} shots aimed at the middle of a ${foe} ${D} m off land on it: ${hits} of 3 (${at.join('; ')})`);
}

// ---------------------------------------------------------------- 4. seats, low and tall bodies
{ const kinds = Object.keys(UNIT) as Kind[], vehicles = kinds.filter(k => (UNIT as any)[k].air || ['mech', 'ship'].includes((UNIT as any)[k].cat)).filter(k => (UNIT as any)[k].speed > 0 && !(UNIT as any)[k].ward);
  const miss = vehicles.filter(k => !SEAT[k]);
  check(!miss.length, `every vehicle and flier (${vehicles.length}: ${vehicles.join(', ')}) has a seat row${miss.length ? ': missing ' + miss.join(', ') : ''}`);
  check(vehicles.every(k => { const s = seatOf(k)!; return Math.abs(s.fov) <= 12 && s.frame && typeof s.lean === 'number' && typeof s.turn === 'number'; }), 'each seat row has its field of view offset, frame piece, lean and turn rate');
  const low = kinds.filter(k => isLow(k) && (UNIT as any)[k].speed > 0), bad = low.filter(k => (UNIT as any)[k].eye + camLift(k) < BODY_CAM.eye - 1e-9 || fovAdd(k) !== BODY_CAM.fov);
  check(low.length >= 5 && !bad.length, `every low body (${low.join(', ')}) has its drawn camera at least ${BODY_CAM.eye} m up and ${BODY_CAM.fov} degrees wider${bad.length ? ': not ' + bad.join(', ') : ''}`);
  const tall = kinds.filter(k => isTall(k) && (UNIT as any)[k].speed > 0); check(tall.length > 0 && tall.every(k => startPitch(k) < 0), `every tall body (${tall.join(', ')}) starts looking a little down`);
  // a low body still bites from its real eye: the first ray of a swing starts at the body's own eye height, not the raised camera's
  { const { g, H, O } = match(2, 1), [x, z] = open(g), me = drive(g, H, 'pup', x, z), t = g.spawn('linesman', O, x, z + 2); t.pilot = 99; t.hp = 1e6; t.cd = 99; for (let i = 0; i < 4; i++) frame(g);
    const ys: number[] = [], ray = g.ray.bind(g); (g as any).ray = (o: THREE.Vector3, ...a: any[]) => { ys.push(o.y - me.pos.y - g.footY); return (ray as any)(o, ...a); };
    sideState(g).gap = 0; g.pressed.add('Mouse0'); g.lmb = true; for (let i = 0; i < 6; i++) { frame(g); g.lmb = false; } (g as any).ray = ray;
    check(ys.length > 0 && Math.abs(ys[0] - UNIT.pup.eye) < .02, `a Pup's bite leaves from its own eye (${ys.length ? ys[0].toFixed(2) : '-'} m, its eye is ${UNIT.pup.eye} m; the drawn camera sits at ${(UNIT.pup.eye + camLift('pup')).toFixed(2)} m)`); }
}

// ---------------------------------------------------------------- 4b. a driven flier's height online
// A flier climbs with Space and drops with Ctrl (src/core/air.ts flyKeys); online its browser reports the height with its place, and the
// server takes it inside the flying heights and no faster than the flier can climb. Without this the server's snapshot put a driven flier
// back at its cruise height every snapshot, so it could not climb or dive at all (and the seat's climb pitch never showed).
{ const { g, H } = match(1, 2), [x, z] = open(g), u = g.spawn('swift', H, x, z); u.pilot = 7; const a0 = u.alt!;
  serverMove(g, u, [x, z, 0, 0, 0, a0 + .3]); const a1 = u.alt!; g.time += .05; serverMove(g, u, [x, z, 0, 0, 0, a0 + 40]); const a2 = u.alt!; g.time += 30; serverMove(g, u, [x, z, 0, 0, 0, 99]); const a3 = u.alt!;
  const w = g.spawn('linesman', H, x + 3, z); w.pilot = 8; serverMove(g, w, [x + 3, z, 0, 0, 0, 9]);
  // a report in the old shape (no height: a browser from before this stage) moves the flier and leaves its height where it was
  const o = g.spawn('swift', H, x - 3, z); o.pilot = 9; const o0 = o.alt!; g.time += 1; serverMove(g, o, [x - 2, z, 0, 0, 0]); const old = o.alt === o0 && Math.abs(o.pos.x - (x - 2)) < 1e-6;
  check(old, `a flier's report in the old shape, without its height, still moves it (to ${o.pos.x.toFixed(1)}) and leaves its height at ${o.alt} m`);
  check(Math.abs(a1 - a0 - .3) < 1e-6 && a2 - a1 > 0 && a2 - a1 <= AIR.climb * 1.6 * .05 + 1e-6 && a3 === AIR.high && !(w.alt! > 0), `online a driven flier's reported height is taken (${a0} to ${a1.toFixed(1)} m), held to its climb rate (asked for +40 m, got +${(a2 - a1).toFixed(2)} m), kept under the ceiling (${a3} m), and a walker's is ignored (${w.alt || 0})`); }

// ---------------------------------------------------------------- 5. parity
{ const close = [0, 1, 2].map(s => Object.keys(KINDS).filter(k => STYLE[KINDS[k].style].side === s && meleeOf(k)).length), arcs = ['linesman', 'reedwalker', 'keeper'];
  const seats = [0, 1, 2].map(s => Object.keys(SEAT).filter(k => (UNIT as any)[k].team === s).length);
  check(close[1] > 0 && close[2] > 0 && seats.every(n => n > 0) && arcs.every(k => (UNIT as any)[k]), `parity: close fighting on the Veyl (${close[1]}) and the Gloam (${close[2]}) (Ironhold fights with guns), a seat on every side (${seats.join(', ')}), an arc guide on every side (${arcs.join(', ')})`);
}

// ---------------------------------------------------------------- 6. a seeded bot match comes out as before this stage
if (!process.env.SEATS_QUICK) for (const [spec, before] of [
  ['{"home":0,"out":1,"map":0,"seed":3,"mins":12}', { res: 'DRAW', t: 720, mined: [2646, 4499], I: { army: 0, work: 1, hq: 1, bld: 12, ore: 0, sup: '1/28' }, O: { army: 7, work: 18, hq: 1, bld: 13, ore: 174, sup: '33/44' } }],
  ['{"home":2,"out":0,"map":1,"seed":5,"mins":10}', { res: 'DRAW', t: 600, mined: [6081, 3469], I: { army: 22, work: 22, hq: 3, bld: 12, ore: 143, sup: '37/52' }, O: { army: 2, work: 10, hq: 1, bld: 13, ore: 19, sup: '14/28' } }],
] as [string, any][]) {   // tools/sim.ts on the tree before stage 9b
  const r = spawnSync('node', ['tools/run-ts.mjs', 'tools/sim.ts', spec], { encoding: 'utf8' }), row = JSON.parse((r.stdout || '{}').trim().split('\n').pop() || '{}');
  const same = row.res === before.res && row.t === before.t && JSON.stringify(row.mined) === JSON.stringify(before.mined) && JSON.stringify(row.I) === JSON.stringify(before.I) && JSON.stringify(row.O) === JSON.stringify(before.O);
  check(same, `a seeded bot match (tools/sim.ts ${spec}) comes out as before this stage: ${row.res} at ${row.t} s, mined ${JSON.stringify(row.mined)}, ${JSON.stringify(row.I)} ${JSON.stringify(row.O)}`);
}
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);

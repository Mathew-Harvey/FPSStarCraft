// The practice range (stage 11): a small place built in code where a person tries any drivable body of any side, with any grade of found gun,
// Tuning or Graft, against dummies that stand still, strafe, pop out from cover, fly, wear armour or shoot back softly. A board (press F at
// it) opens the picker (src/rangeui.ts). Read-outs show damage per hit and per second, hit share, weak-point share, time to kill and the
// distance to what the crosshair is on. Three lessons, one per side, walk a new player through every part of a body's kit, step by step,
// each step ticked by the game when it sees the thing done.
//
// The range is a Mission that nobody can win or lose (Game.mission, so the bots' opening, the rich seam and the career stay out of it): its
// setup clears the map round the yard of buildings, bodies, ore and rocks, lays the dummies and the cover pieces, and its tick runs them.
// Nothing here runs in any other match: the range only exists when the page starts one (src/main.ts startRange). No ore, no base, no enemy
// bots; found guns are loans held in a rack that lives only in memory, so nothing reaches the Rack. Per-range state lives in a WeakMap<Game>.
import * as THREE from 'three';
import type { Game } from './game';
import type { Mission } from './campaign';
import { UNIT, FACTION, UPGRADES, fac, isUnit, type Kind, type Unit } from './data';
import { KIT, ROLES, NEW, CHARGED, chargedOf, type Role } from './kit';
import { kitState } from './kitplay';
import { abilityOf } from './core/ability';
import { hitLog, deathCard } from './feel';
import { moveState, eyeOf } from './moveplay';
import { sideState } from './sides/drive';
import { placePieces, type CoverKind } from './cover';
import { shape } from './weak';
import { lootOf, carryOf, OFFLINE_PID, memoryRack, addDrop, heldItem, localDraw, itemOf } from './loot/play';
import { itemCode, holdable, GRADES, DROP_WORD, FAMILY_NAME, GRADE_WORD, type Family, type GradeId } from './loot/items';
import { sfx } from './audio';
import { keyText, fk } from './keys';
import { isDug } from './factions/gloam/roster';
import { addHitFilter } from './core/registry';

// ---------------------------------------------------------------- the dials
/** Every number of the range. Distances in metres, times in seconds of match time. */
export const RANGE = {
  /** The map it is built on (Needle's Eye, small: dead flat for 110 m round the yard) and the box cleared of everything round it. */
  map: 0, clear: { x0: -46, x1: 46, z0: -16, z1: 104 },
  /** Where the player stands and the board stands. The range runs down +z from the firing line at z = 0. */
  start: [0, -1] as [number, number], board: [-4.5, 1.5] as [number, number], boardReach: 3.5,
  /** The four rows of targets, each with a still dummy (x = still), a strafing one (x = strafe, `swing` either way over `swingT`) and one that
   *  steps out from behind a tall block (x = pop, `popOut` metres to the side, out for `popUp` of every `popT`). */
  rows: [10, 25, 50, 80], still: -6, strafe: 0, swing: 3.5, swingT: 4, pop: 7, popOut: 2.6, popT: 3.2, popUp: .45,
  /** The row of each side's line body (its weak point marked), the armoured dummy, the flying one and the friend. */
  lineZ: 16, lineX: [-17, -13.5, -10], armour: [-15, 32] as [number, number], armourK: .4,
  fly: [0, 40] as [number, number], flyR: 6, flyAlt: 7, flyT: 9, friend: [4, 3] as [number, number], friendHp: .5,
  /** A dead dummy stands again after this long. */ back: 2.5,
  /** Shooting back (the dummy option): a dummy within `shootReach` with a clear line takes a shot of `shootDmg` every `shootEvery`. */
  shootReach: 35, shootDmg: 3, shootEvery: 2.2,
  /** The read-outs: damage per second over the last `readT`; a shot counts as landed when a hit is logged within `landT` after it. */
  readT: 5, landT: 1,
  /** Lessons: how far the walk step and the drive step want the body moved, and the right mouse hold the second-fire step wants. */
  walk: 5, drive: 15, hold: .6, close: 4,
};
export type DummyMode = 'still' | 'moving' | 'shooting';
export const DUMMY_MODES: { id: DummyMode; name: string }[] = [{ id: 'still', name: 'Still' }, { id: 'moving', name: 'Moving' }, { id: 'shooting', name: 'Shooting back (low damage)' }];
export const HOURS: { h: number; name: string }[] = [{ h: 7, name: 'Morning' }, { h: 13, name: 'Noon' }, { h: 18.5, name: 'Dusk' }, { h: 23, name: 'Night' }];
export const WEATHERS = ['clear', 'haze', 'overcast', 'mist', 'dust'];
export const SIDE_NAME = ['Ironhold', 'Veyl', 'Gloam'];
/** The side a range for side `s` puts the dummies on (any other side; the dummies' own looks come from their kinds). */
export const foeSide = (s: number) => s === 1 ? 0 : 1;

/** How a range starts: the side, the body (else the side's Line body), a found item to put in its hands, and whether it is that side's lesson. */
export interface RangeStart { side: 0 | 1 | 2; kind?: string; code?: number; lesson?: boolean }
type Move = 'still' | 'strafe' | 'pop' | 'fly' | 'friend' | 'line' | 'armour';
interface Dummy { u: Unit; kind: string; team: number; x: number; z: number; move: Move; label: string; ph: number; dead: number; shotT: number }
export interface Read { perHit: number; dps: number; hits: number; shots: number; hitShare: number; weakShare: number; ttk: number; ttkWho: string; dist: number; distWho: string }
interface Show { root: THREE.Group; marks: Map<Unit, THREE.Mesh>; signs: THREE.Sprite[] }
interface RangeState {
  o: RangeStart; want: string; body: Unit | null; dummies: Dummy[]; mode: DummyMode; homes: WeakMap<Unit, [number, number]>;
  shots: { t: number; hit: boolean }[]; prev: { ammo: number; fireCd: number; used: number; spat: number; kind: string };
  first: WeakMap<Unit, number>; ttk: number; ttkWho: string; read: Read; lesson: Lesson | null; picking: boolean; started: boolean; show: Show | null;
}
const RS = new WeakMap<Game, RangeState>();
/** The range's state, or null when this match is not the range. */
export const rangeOf = (g: Game): RangeState | null => RS.get(g) || null;
export const isRange = (g: Game) => RS.has(g);

// ---------------------------------------------------------------- the picker's lists (pure)
export interface PickGroup { side: 0 | 1 | 2; role: Role; kinds: { kind: string; name: string }[] }
/** Every drivable body (every row of KIT), grouped by side and then by role, in the order KIT and ROLES list them. */
export function pickerGroups(): PickGroup[] {
  const out: PickGroup[] = [];
  for (const side of [0, 1, 2] as const) for (const role of ROLES) { const kinds = Object.keys(KIT).filter(k => KIT[k].side === side && KIT[k].role === role).map(k => ({ kind: k, name: UNIT[k as Kind]?.name || k })); if (kinds.length) out.push({ side, role, kinds }); }
  return out;
}
/** The found things a body can hold, by family, with every grade: [family, family name, [grade id, grade word, code]]. */
export function pickerItems(kind: string): { family: Family; name: string; word: string; grades: { id: GradeId; name: string; code: number }[] }[] {
  const side = KIT[kind]?.side ?? 0;
  return holdable(kind).map(f => ({ family: f, name: FAMILY_NAME[f], word: DROP_WORD[side], grades: GRADES.map((gr, i) => ({ id: gr.id, name: GRADE_WORD[side][i] || gr.name, code: rangeCode(f, gr.id) })) }));
}
/** The code of the range's own copy of a family at a grade (always the same one, so a try is the same each time). */
export const rangeCode = (family: Family, grade: GradeId) => itemCode({ family, grade, seed: 4242 });
/** The Line body a side's range starts in (the first Line row of KIT). */
export const lineOf = (side: number) => Object.keys(KIT).find(k => KIT[k].side === side && KIT[k].role === 'Line')!;

// ---------------------------------------------------------------- the read-outs (pure)
/** The read-outs from the hit record (`out` hits dealt), the shots counted and the last kill: see Read. `now` is the match clock. */
export function readout(log: { t: number; out: boolean; amt: number; weak: boolean }[], shots: { t: number; hit: boolean }[], now: number, ttk = -1, ttkWho = '', dist = -1, distWho = ''): Read {
  const T = RANGE.readT, mine = log.filter(r => r.out && r.t >= now - T && r.t <= now), last = [...log].reverse().find(r => r.out);
  const sum = mine.reduce((a, r) => a + r.amt, 0), sh = shots.filter(s => s.t >= now - T && s.t <= now), landed = sh.filter(s => s.hit).length;
  return { perHit: last ? last.amt : 0, dps: sum / T, hits: mine.length, shots: sh.length, hitShare: sh.length ? landed / sh.length : 0, weakShare: mine.length ? mine.filter(r => r.weak).length / mine.length : 0, ttk, ttkWho, dist, distWho };
}

// ---------------------------------------------------------------- lessons
export type StepId = 'move' | 'hop' | 'skill' | 'fire' | 'second' | 'pool' | 'c' | 'e' | 'charged' | 'close' | 'swap' | 'seat' | 'arc' | 'drop' | 'death';
export const STEP_IDS: StepId[] = ['move', 'hop', 'skill', 'fire', 'second', 'pool', 'c', 'e', 'charged', 'close', 'swap', 'seat', 'arc', 'drop', 'death'];
/** The bodies each side's lesson uses: its main body, the close fighter, the vehicle or flier, and the body with an arcing weapon. */
export const LESSON_BODIES: Record<0 | 1 | 2, { main: string; close: string; seat: string; arc: string }> = {
  0: { main: 'linesman', close: 'breacher', seat: 'dustbike', arc: 'gantry' },
  1: { main: 'lancer', close: 'cantor', seat: 'swift', arc: 'chord' },
  2: { main: 'lobber', close: 'snapper', seat: 'gnatwing', arc: 'quillback' },
};
export interface Step { id: StepId; text: string; body: string }
interface Lesson { side: 0 | 1 | 2; steps: Step[]; i: number; t0: number; body0: Unit | null; x0: number; z0: number; seen: Record<string, number>; done: boolean }
const nm = (k: string) => UNIT[k as Kind]?.name || k;
const slotText = (kind: string, s: 'c' | 'e') => { const sl = KIT[kind][s], a = sl.kit ? NEW[sl.kit] : null, ab = sl.ab ? abilityOf(kind, sl.ab) : null, blurb = a?.blurb || ab?.blurb || ''; return `${sl.name}${blurb ? '. ' + blurb : '.'}`; };
/** The steps of a side's lesson, each with its one instruction line and the body it is done in. The same steps, in the same order, for every side. */
export function lessonSteps(side: 0 | 1 | 2): Step[] {
  const B = LESSON_BODIES[side], m = B.main, K = KIT[m], ch = chargedOf(m)!, word = DROP_WORD[side], air = !!UNIT[B.seat as Kind]?.air;
  const skill = side === 0 ? 'Press Left Alt to dash a few metres the way you are walking.' : side === 1 ? `Press Left Alt to ${K.move.name}: a quick hop forward.` : `Press Left Alt to ${K.move.name}: you sink into the ground and take less damage. Press Left Alt again to come back up.`;
  const second = `Hold the right mouse button for one second to ${K.second.name.toLowerCase()}.`;
  const pool = side === 0 ? 'Fire a few shots, then press R to reload.' : side === 1 ? 'Fire a few times so the heat number at the bottom right goes up, then press R to vent the heat.' : 'Keep firing until the gland number at the bottom right says Gland resting, then stop firing and wait while it fills again.';
  const close = side === 0 ? `You are in a ${nm(B.close)} now. Walk right up to a dummy and hit it from 4 metres or closer (left mouse fires, right mouse bashes with the shield).` : side === 1 ? `You are in a ${nm(B.close)} now. Walk right up to a dummy and cut it with the blade (left mouse) from 4 metres or closer.` : `You are in a ${nm(B.close)} now. Run right up to a dummy and bite it (left mouse) from 4 metres or closer.`;
  const arc = side === 0 ? `You are in a ${nm(B.arc)} now. Hold the right mouse button: the dotted lines show where the shells will land. Let go to fire them.` : side === 1 ? `You are in a ${nm(B.arc)} now. Press C to throw a Chime Burst at a dummy: the ring on the ground shows where it lands, and it cracks a second later.` : `You are in a ${nm(B.arc)} now. Look at a dummy and hold the left mouse button: the dotted line shows where the quill will land. Let go to fire it.`;
  return [
    { id: 'move', body: m, text: `Walk with W, A, S and D. Walk ${RANGE.walk} metres.` },
    { id: 'hop', body: m, text: 'Press Space to jump. Then hold Left Shift to run and press Left Ctrl while running to slide.' },
    { id: 'skill', body: m, text: skill },
    { id: 'fire', body: m, text: 'Click the left mouse button to fire. Hit a dummy on its weak point (on the three dummies to your left it is marked with a yellow ball; on most bodies it is the head).' },
    { id: 'second', body: m, text: second },
    { id: 'pool', body: m, text: pool },
    { id: 'c', body: m, text: `Press C: ${slotText(m, 'c')}` },
    { id: 'e', body: m, text: `Press E: ${slotText(m, 'e')}` },
    { id: 'charged', body: m, text: `Your charged meter has been filled for this lesson. Press Q to use ${ch.name}. ${ch.blurb}` },
    { id: 'close', body: B.close, text: close },
    { id: 'swap', body: B.close, text: `Tap Tab once to jump back into your ${nm(m)}.` },
    { id: 'seat', body: B.seat, text: `You are in a ${nm(B.seat)} now. ${air ? 'Fly' : 'Drive'} ${RANGE.drive} metres with W.` },
    { id: 'arc', body: B.arc, text: arc },
    { id: 'drop', body: m, text: `A ${word} lies on the ground in front of you. Look at it and press F to pick it up: it goes straight into your hands.` },
    { id: 'death', body: m, text: 'This step knocks your body out on purpose. Read the card: it says what hit you, from how far, and how much you dealt and took. You get a new body by yourself after a moment.' },
  ];
}

// ---------------------------------------------------------------- the saved ticks (browser save layer, as the career uses)
const LKEY = 'ore-else-range';
/** Which sides' lessons have been finished on this machine: [Ironhold, Veyl, Gloam]. */
export function lessonsDone(): boolean[] { try { const o = JSON.parse(localStorage.getItem(LKEY) || '{}'); return [0, 1, 2].map(i => Array.isArray(o.done) && !!o.done[i]); } catch { return [false, false, false]; } }
function markLesson(side: number) { try { const d = lessonsDone(); d[side] = true; localStorage.setItem(LKEY, JSON.stringify({ done: d })); } catch { /* no storage here: the tick is lost when the page closes */ } }

// ---------------------------------------------------------------- the mission
/** The Mission that makes a Game into the range. Call setSides(o.side, foeSide(o.side)) first and make the Game on RANGE.map with eco on. */
export function rangeMission(o: RangeStart): Mission {
  const lessonLine = (g: Game, k: number) => { const L = rangeOf(g)?.lesson; if (!L) return ''; const i = Math.max(0, L.i - 1) + k; if (i < L.steps.length) return L.steps[i].text; return i === L.steps.length ? 'Lesson done. Press Esc, then Quit to the menu to go back, or walk to the board and press F to keep practising.' : ''; };
  const lessonDone = (g: Game, k: number) => { const L = rangeOf(g)?.lesson; if (!L) return false; const i = Math.max(0, L.i - 1) + k; return i < L.i; };
  const objectives = o.lesson ? [0, 1, 2].map(k => ({ text: (g: Game) => lessonLine(g, k) || ' ', done: (g: Game) => lessonDone(g, k) && !!lessonLine(g, k) }))
    : [{ text: () => 'Free practice. Walk to the board on your left and press F to pick a body, a found weapon, the dummies and the light. Press Esc to leave.', done: () => false }];
  const m: Mission = { name: o.lesson ? `${SIDE_NAME[o.side]} lesson` : 'Free practice', tag: 'Practice range', map: RANGE.map, diff: 1, brief: '', teaches: '', act: 0, side: o.side, foe: foeSide(o.side), out: false,
    allow: [], units: [], raids: false, auto: false, lockAuto: true, noHq: true, objectives, setup: g => setup(g, o), tick: (g, _s, dt) => tick(g, dt), outro: '' };
  return m;
}

// ---------------------------------------------------------------- building the place
const visual = (g: Game) => !g.noRender && !g.evq && typeof document !== 'undefined';
function vanish(g: Game, u: Unit) { u.alive = false; g.scene.remove(u.obj); if (g.lastBody === u) g.lastBody = null; }
function setup(g: Game, o: RangeStart) {
  // everything the map started with round the yard goes: buildings, bodies, ore, vents and the rocks in the box
  for (const b of g.buildings) { if (fac(b.team) === 2) g.carpet.drop(b); b.alive = false; g.scene.remove(b.obj); if (b.holo) g.scene.remove(b.holo); }
  g.buildings.length = 0; for (const u of g.units) vanish(g, u); g.units.length = 0;
  for (const n of g.ores) { n.amount = 0; g.scene.remove(n.obj); } g.ores.length = 0;
  for (const v of g.vents) if (v.obj) g.scene.remove(v.obj); g.vents.length = 0;
  const C = RANGE.clear; for (const q of g.props.slice()) if (q.alive && !q.cover && q.x > C.x0 && q.x < C.x1 && q.z > C.z0 && q.z < C.z1) g.clearProp(q);
  for (const t of Object.keys(g.purse)) g.purse[+t] = 0;
  g.lootSeed = 4242;
  // every research of the player's side that unlocks something (not the attack, armour and shield levels), so every ability can be tried
  { const up = g.ups[g.myTeam] as Record<string, boolean>; for (const u of UPGRADES) if (!u.line && !u.cat && (u.team ?? 0) === o.side) up[u.key] = true; }
  const st: RangeState = { o, want: o.kind && KIT[o.kind] && KIT[o.kind].side === o.side ? o.kind : o.lesson ? LESSON_BODIES[o.side].main : lineOf(o.side), body: null, dummies: [], mode: 'moving', homes: new WeakMap(),
    shots: [], prev: { ammo: 0, fireCd: 0, used: 0, spat: 0, kind: '' }, first: new WeakMap(), ttk: -1, ttkWho: '', read: readout([], [], 0), lesson: null, picking: false, started: false, show: null };
  RS.set(g, st);
  // the player's body first: the Game takes units[0] as the body it starts in
  st.body = g.spawn(st.want as Kind, g.myTeam, RANGE.start[0], RANGE.start[1]); if (UNIT[st.want as Kind]?.air) st.body.alt = 4;
  // found weapons are loans: the match's loot is made now with a rack that lives only in memory, so the page never hands it the saved one
  const L = lootOf(g); L.rack = memoryRack(); L.rack.persistent = false; L.rack.note = 'The practice range lends its weapons. Nothing here goes on your rack.';
  // the dummies
  const foe = foeSide(o.side) === o.side ? o.side + 3 : foeSide(o.side), add = (kind: string, team: number, x: number, z: number, move: Move, label: string) => { const u = g.spawn(kind as Kind, team, x, z); u.yaw = Math.PI; const d: Dummy = { u, kind, team, x, z, move, label, ph: st.dummies.length * 1.37, dead: -1, shotT: st.dummies.length * .31 }; if (move === 'fly') u.alt = RANGE.flyAlt; st.dummies.push(d); return d; };
  const line = [0, 1, 2].map(s => lineOf(s));
  for (const z of RANGE.rows) { add(line[o.side], foe, RANGE.still, z, 'still', `${z} m`); add(line[(o.side + 1) % 3], foe, RANGE.strafe, z, 'strafe', `${z} m, strafing`); add(line[(o.side + 2) % 3], foe, RANGE.pop, z, 'pop', `${z} m, from cover`); }
  line.forEach((k, i) => add(k, foe, RANGE.lineX[i], RANGE.lineZ, 'line', `${SIDE_NAME[i]} ${nm(k)}: weak point marked`));
  add('mulcher', foe, RANGE.armour[0], RANGE.armour[1], 'armour', 'Armoured: takes 40% less');
  add('shard', foe, RANGE.fly[0], RANGE.fly[1], 'fly', 'Flying');
  { const f = add(lineOf(o.side), g.myTeam, RANGE.friend[0], RANGE.friend[1], 'friend', 'Friend: heal or shield it'); f.u.hp = f.u.maxHp * RANGE.friendHp; }
  // the cover course on the right and the movement lane on the left (src/cover.ts pieces), and the stand the board is on
  const P: [CoverKind, number, number, number][] = [
    ...RANGE.rows.map(z => ['tall', RANGE.pop - .2, z - 1.6, 0] as [CoverKind, number, number, number]),
    ['tall', 21, 6, 0], ['low', 25, 9, 0], ['perch', 27, 17, Math.PI / 2], ['low', 21, 14, Math.PI / 2],
    ['low', -26, 4, 0], ['low', -26, 6.4, 0], ['screen', -30, 16, Math.PI / 2], ['tall', RANGE.board[0] - 1.6, RANGE.board[1], Math.PI / 2],
  ];
  placePieces(g, P);
  // the Game's own steps, wrapped for this one match: after the bodies move the dummies are put back where the range wants them; a lost body
  // comes back as the body picked, at the firing line (the range has no base to come back to)
  const up = g.updateUnits.bind(g); g.updateUnits = (dt: number) => { up(dt); pin(g, st); };
  g.respawn = () => { const u = putIn(g, st, st.lesson ? st.lesson.steps[Math.min(st.lesson.i, st.lesson.steps.length - 1)].body : st.want, true); g.safeT = 1.5; g.pipe.flash = .4; sfx.jump(); void u; };
  if (o.lesson) startLesson(g, st);
}
/** Puts the player in a body of this kind: one already standing (not a dummy), or a new one at the firing line. */
function putIn(g: Game, st: RangeState, kind: string, fresh = false): Unit {
  const me = g.me, isD = (u: Unit) => st.dummies.some(d => d.u === u);
  let u = !fresh ? g.units.find(x => x.alive && x.team === g.myTeam && x.kind === kind && !isD(x)) || null : null;
  if (u && u === me) return u;
  if (!u) { const [x, z] = me && me.alive ? [me.pos.x + 1.2, me.pos.z] : RANGE.start; u = g.spawn(kind as Kind, g.myTeam, x, z); if (UNIT[kind as Kind]?.air) u.alt = 4; }
  // a range keeps two bodies of the player's at most: the one in use and the last one (Tab goes back to it)
  for (const x of g.units) if (x.alive && x.team === g.myTeam && x !== u && x !== me && !isD(x)) vanish(g, x);
  const yaw = g.yaw; g.possess(u, true); g.yaw = yaw; st.body = u; if (KIT[kind]) st.want = KIT[kind].side === fac(g.myTeam) ? kind : st.want;
  u.abCd = {}; if (UNIT[kind as Kind]?.energy) u.energy = UNIT[kind as Kind].energy;
  return u;
}
/** Puts a found weapon in the player's hands (a loan: the carry slots only, never the rack). */
function give(g: Game, code: number) { const L = lootOf(g), c = carryOf(L, OFFLINE_PID), it = itemOf(code); c.slots[0] = code; c.brought[0] = ''; c.ammo[1] = it.kind === 'gun' ? it.mag : 0; L.ver++; if (g.me && localDraw(g, 1)) { /* in hand */ } }

// ---------------------------------------------------------------- once a frame
const dummyAt = (st: RangeState, d: Dummy, t: number): [number, number] => {
  const moving = st.mode !== 'still', R = RANGE;
  if (d.move === 'strafe' && moving) return [d.x + R.swing * Math.sin((t + d.ph) * 2 * Math.PI / R.swingT), d.z];
  if (d.move === 'pop' && moving) { const f = ((t + d.ph) % R.popT) / R.popT, out = f < R.popUp ? Math.sin(f / R.popUp * Math.PI) : 0; return [d.x + R.popOut * Math.min(1, out * 1.6), d.z]; }
  if (d.move === 'fly' && moving) { const a = (t + d.ph) * 2 * Math.PI / R.flyT; return [d.x + R.flyR * Math.sin(a), d.z + R.flyR * Math.cos(a)]; }
  return [d.x, d.z];
};
/** Every body but the player's stays where the range puts it, with its weapon cold. */
function pin(g: Game, st: RangeState) {
  for (const d of st.dummies) { const u = d.u; if (!u.alive || u === g.me) continue; const [x, z] = dummyAt(st, d, g.time), dx = x - u.pos.x, dz = z - u.pos.z;
    if (d.move === 'strafe' || d.move === 'pop' || d.move === 'fly') { if (Math.abs(dx) + Math.abs(dz) > .004) { u.yaw = Math.atan2(dx, dz); u.moving = true; } else u.moving = false; }
    u.pos.x = x; u.pos.z = z; u.kx = u.kz = 0; u.cd = 9; u.target = null; if (d.move === 'fly') u.alt = RANGE.flyAlt; if (d.move !== 'strafe' && d.move !== 'pop' && d.move !== 'fly') u.yaw = Math.atan2(RANGE.start[0] - x, RANGE.start[1] - z); u.obj.position.set(u.pos.x, u.pos.y + (u.alt || 0), u.pos.z); }
  for (const u of g.units) { if (!u.alive || u === g.me || st.dummies.some(d => d.u === u)) continue; let h = st.homes.get(u); if (!h) st.homes.set(u, h = [u.pos.x, u.pos.z]); u.pos.x = h[0]; u.pos.z = h[1]; u.kx = u.kz = 0; u.cd = 9; u.target = null; }
}
function tick(g: Game, dt: number) {
  const st = rangeOf(g); if (!st) return; const me = g.me;
  if (!st.started) { st.started = true; g.yaw = 0; g.pitch = 0; if (st.o.code) give(g, st.o.code); }   // a weapon brought from the Rack's Try it comes into the hands once the body is taken
  if (me && g.staticT <= 0) { if (!st.body || !st.body.alive) st.body = me; else if (me !== st.body) st.body = me; st.homes.delete(me); }
  // the dummies: a dead one stands again, a friend tops back up, and in Shooting back each one in reach with a clear line fires a soft shot
  for (const d of st.dummies) {
    if (!d.u.alive) { if (d.dead < 0) { d.dead = g.time; const f = st.first.get(d.u), last = [...hitLog(g)].reverse().find(r => r.out && r.id === d.u.id); if (f !== undefined && last && d.team !== g.myTeam) { st.ttk = last.t - f; st.ttkWho = nm(d.kind); } } if (g.time - d.dead >= RANGE.back) respawnDummy(g, st, d); continue; }
    if (d.u === g.me) continue;
    if (st.mode === 'shooting' && me && me.alive && d.team !== g.myTeam && g.staticT <= 0) { d.shotT -= dt; if (d.shotT <= 0) { d.shotT = RANGE.shootEvery; const a = new THREE.Vector3(d.u.pos.x, (d.u.alt || 0) + UNIT[d.u.kind as Kind].bodyY + .3, d.u.pos.z), b = new THREE.Vector3(me.pos.x, me.pos.y + 1.2, me.pos.z), dir = b.clone().sub(a), L = dir.length();
      if (L < RANGE.shootReach) { dir.divideScalar(L); const h = g.ray(a, dir, L + 1, -1, d.u); if (h && h.unit === me) { g.tracer(a, b); g.damage(me, RANGE.shootDmg, d.u); } } } }
  }
  // the record of the first hit on each enemy dummy (time to kill), and the shots this body fires
  for (const r of hitLog(g)) if (r.out && r.t >= g.time - dt - 1e-6) { const d = st.dummies.find(x => x.u.id === r.id); if (d && !st.first.has(d.u)) st.first.set(d.u, r.t); for (let i = st.shots.length - 1; i >= 0; i--) { const s = st.shots[i]; if (r.t - s.t > RANGE.landT) break; if (!s.hit && s.t <= r.t + 1e-6) { s.hit = true; break; } } }
  if (me && me.alive) countShot(g, st);
  while (st.shots.length && st.shots[0].t < g.time - RANGE.readT - RANGE.landT) st.shots.shift();
  // the read-outs, the distance under the crosshair included
  { let dist = -1, who = ''; if (me && me.alive) { const eye = new THREE.Vector3(me.pos.x, eyeOf(g, me) + (me.alt || 0) + me.pos.y, me.pos.z), h = g.ray(eye, g.lookDir(new THREE.Vector3()), 160, -1, me); if (h) { dist = h.dist; who = h.unit ? nm(h.unit.kind) : h.prop ? h.prop.name || 'cover' : h.b ? 'building' : ''; } else { const p = new THREE.Vector3(); if (g.groundPoint(p, 160)) { dist = p.distanceTo(eye); who = 'ground'; } } }
    st.read = readout(hitLog(g), st.shots, g.time, st.ttk, st.ttkWho, dist, who); }
  if (st.lesson) lessonTick(g, st, dt);
  if (visual(g)) showTick(g, st);
}
function countShot(g: Game, st: RangeState) {
  const me = g.me!, s = sideState(g), p = st.prev, same = p.kind === me.kind;
  const fired = same && ((g.fireCd > p.fireCd + 1e-4) || (g.ammo < p.ammo && g.reloadT <= 0) || s.used !== p.used || s.spat !== p.spat);
  if (fired) st.shots.push({ t: g.time, hit: false });
  p.ammo = g.ammo; p.fireCd = g.fireCd; p.used = s.used; p.spat = s.spat; p.kind = me.kind;
}
function respawnDummy(g: Game, st: RangeState, d: Dummy) {
  vanish(g, d.u); const u = g.spawn(d.kind as Kind, d.team, d.x, d.z); u.yaw = Math.PI; if (d.move === 'fly') u.alt = RANGE.flyAlt; if (d.move === 'friend') u.hp = u.maxHp * RANGE.friendHp; d.u = u; d.dead = -1;
  const m = st.show?.marks.get(d.u); void m;
}

// The armoured dummy takes RANGE.armourK less from every hit. Only a range has dummies: in any other match this returns the hit as it was.
addHitFilter((g, t, amt) => { const st = RS.get(g); if (!st || !isUnit(t)) return amt; const d = st.dummies.find(x => x.u === t); return d && d.move === 'armour' ? Math.max(1, amt * (1 - RANGE.armourK)) : amt; });

// ---------------------------------------------------------------- the board's actions (the picker calls these)
/** Puts the player in a body. A body of another side needs a new range on that side: returns 'restart' then (the page starts it). */
export function rangeBody(g: Game, kind: string): '' | 'restart' {
  const st = rangeOf(g); if (!st || !KIT[kind]) return ''; if (KIT[kind].side !== fac(g.myTeam)) return 'restart';
  st.want = kind; putIn(g, st, kind, true); return '';
}
export function rangeGive(g: Game, code: number) { if (rangeOf(g)) give(g, code); }
export function rangeFill(g: Game) { const me = g.me; if (!me || !rangeOf(g)) return; kitState(g).meter.set(0, 1); sfx.tick(); }
export function rangeReset(g: Game) { const st = rangeOf(g); if (!st) return; for (const d of st.dummies) { if (d.u.alive) { d.u.hp = d.move === 'friend' ? d.u.maxHp * RANGE.friendHp : d.u.maxHp; d.u.shield = d.u.maxShield; d.u.status = undefined as any; } else respawnDummy(g, st, d); } st.ttk = -1; st.ttkWho = ''; st.shots.length = 0; }
export function rangeMode(g: Game, m: DummyMode) { const st = rangeOf(g); if (st) st.mode = m; }
export function rangeLight(g: Game, hour: number | undefined, wx: string | undefined) { g.hourFix = hour; g.wxFix = wx; }
export const rangeRead = (g: Game) => rangeOf(g)?.read || null;
export const rangeDummies = (g: Game) => rangeOf(g)?.dummies || [];
/** True when the player stands at the board and looks at it, so F opens the picker. */
export function atBoard(g: Game) { const me = g.me; if (!me || !me.alive) return false; const dx = RANGE.board[0] - me.pos.x, dz = RANGE.board[1] - me.pos.z, d = Math.hypot(dx, dz); if (d > RANGE.boardReach) return false; const a = Math.atan2(dx, dz) - g.yaw; return Math.cos(a) > .5 || d < 1.6; }

// ---------------------------------------------------------------- lessons, run
function startLesson(g: Game, st: RangeState) { const side = st.o.side; st.lesson = { side, steps: lessonSteps(side), i: 0, t0: g.time, body0: null, x0: 0, z0: 0, seen: {}, done: false }; beginStep(g, st); }
export const lessonOf = (g: Game) => { const L = rangeOf(g)?.lesson; return L ? { side: L.side, i: L.i, n: L.steps.length, done: L.done, step: L.steps[L.i] || null, ids: L.steps.map(s => s.id) } : null; };
function beginStep(g: Game, st: RangeState) {
  const L = st.lesson!, s = L.steps[L.i]; if (!s) return;
  if (s.id !== 'swap' && g.me?.kind !== s.body) putIn(g, st, s.body); const me = g.me!;
  L.t0 = g.time; L.body0 = me; L.x0 = me.pos.x; L.z0 = me.pos.z; L.seen = {}; me.abCd = {}; if (UNIT[me.kind as Kind]?.energy) me.energy = UNIT[me.kind as Kind].energy;
  if (s.id === 'charged') kitState(g).meter.set(0, 1);
  if (s.id === 'drop') { const fam = holdable(me.kind)[0]; if (fam) addDrop(g, lootOf(g), rangeCode(fam, 'tuned'), me.pos.x + Math.sin(g.yaw) * 1.8, me.pos.z + Math.cos(g.yaw) * 1.8, false); }
  if (s.id === 'death') { const d = st.dummies.find(x => x.u.alive && x.team !== g.myTeam && x.move === 'still') || st.dummies.find(x => x.u.alive && x.team !== g.myTeam); g.safeT = 0; g.damage(me, me.hp + me.shield + 5000, d ? d.u : null); }
}
/** One frame of the lesson: what the game sees the player do this frame, then the step's own check. */
function lessonTick(g: Game, st: RangeState, dt: number) {
  const L = st.lesson!; if (L.done) return; const s = L.steps[L.i], me = g.me, seen = L.seen, K = kitState(g).used, ss = sideState(g); if (!s) return;
  if (me && me.alive && g.staticT <= 0) {
    const mv = moveState(g); if (mv.air) seen.air = 1; if (mv.slide) seen.slide = 1;
    if (g.hopT > 0 || me.dashT > 0) seen.dash = 1; if (g.rmb) seen.rmb = (seen.rmb || 0) + dt;
    if (g.reloadT > 0) seen.reload = 1; if (ss.vent >= 0) seen.vent = 1; if (ss.dry) seen.dry = 1; if (seen.dry && !ss.dry) seen.wet = 1;
    if (isDug(me)) seen.dug = 1; else if (seen.dug) seen.up = 1;
    if (g.salvoCd > 0) seen.salvo = 1; if (ss.shots.length) seen.thrown = 1;
  }
  if (deathCard(g)) seen.card = 1;
  const after = (k: string) => (K[k] ?? -1) >= L.t0, dealt = hitLog(g).filter(r => r.out && r.t >= L.t0);
  let ok = false;
  switch (s.id) {
    case 'move': ok = !!me && me === L.body0 && Math.hypot(me.pos.x - L.x0, me.pos.z - L.z0) >= RANGE.walk; break;
    case 'hop': ok = !!seen.air && !!seen.slide; break;
    case 'skill': ok = L.side === 2 ? !!seen.up : after('move') || !!seen.dash; break;
    case 'fire': ok = dealt.some(r => r.weak); break;
    case 'second': ok = (seen.rmb || 0) >= RANGE.hold; break;
    case 'pool': ok = L.side === 0 ? !!seen.reload : L.side === 1 ? !!seen.vent : !!seen.wet; break;
    case 'c': ok = after('c'); break;
    case 'e': ok = after('e'); break;
    case 'charged': ok = after('q'); break;
    case 'close': ok = !!me && me.kind === s.body && dealt.some(r => { const d = st.dummies.find(x => x.u.id === r.id); return !!d && Math.hypot(r.x - me.pos.x, r.z - me.pos.z) <= RANGE.close; }); break;
    case 'swap': ok = !!me && me.alive && me !== L.body0 && !!L.body0 && L.body0.alive && me.kind === LESSON_BODIES[L.side].main; break;
    case 'seat': ok = !!me && me.kind === s.body && Math.hypot(me.pos.x - L.x0, me.pos.z - L.z0) >= RANGE.drive; break;
    case 'arc': ok = !!me && me.kind === s.body && (L.side === 0 ? !!seen.salvo : L.side === 1 ? after('c') : !!seen.thrown); break;
    case 'drop': ok = !!me && !!heldItem(g); break;
    case 'death': ok = !!seen.card && !!me && me.alive && g.staticT <= 0 && me !== L.body0 && me.kind === s.body; break;
  }
  if (!ok) return;
  sfx.tick(); L.i++;
  if (L.i >= L.steps.length) { L.done = true; markLesson(L.side); g.feed('Signal', `${SIDE_NAME[L.side]} lesson done. It is ticked on the menu.`, 'al'); return; }
  beginStep(g, st);
}

// ---------------------------------------------------------------- what the range looks like (pages that draw only)
/** The range's signs on the screen (stage 15): `px` the least height of their letters in screen pixels (a far sign is drawn bigger, up to
 *  `most` times its own size), `letter` the letters' height over the board's, `gap` the pixels kept between two signs (a sign whose box comes
 *  closer than that to a nearer one's is hidden) and `clear` the metres a sign is kept above a cover piece standing under it. */
export const SIGN = { px: 14, most: 3, letter: .47, gap: 2, clear: .15 };
/** A sign: the words in big letters on a dark board fitted to them, `h` metres tall (the letters are about two thirds of it). */
function sign(text: string, h: number, col = '#f4ead2'): THREE.Sprite {
  const x0 = document.createElement('canvas').getContext('2d')!; x0.font = 'bold 84px sans-serif';
  const c = document.createElement('canvas'); c.width = Math.min(2048, Math.ceil(x0.measureText(text).width) + 64); c.height = 128; const x = c.getContext('2d')!;
  x.fillStyle = 'rgba(14,13,20,.9)'; x.fillRect(0, 0, c.width, 128); x.strokeStyle = col; x.globalAlpha = .7; x.lineWidth = 6; x.strokeRect(3, 3, c.width - 6, 122); x.globalAlpha = 1;
  x.fillStyle = col; x.font = 'bold 84px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, c.width / 2, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true })); s.scale.set(h * c.width / 128, h, 1); return s;
}
/** The dummy paint: a copy of each body material whose side band aims at a mid lightness, with a floor (DUMMY_BAND: lightness aimed at, how
 *  far toward it, colour kept, floor). Show only; the copies are kept, one per material. */
export const DUMMY_BAND = new THREE.Vector4(.52, .8, .75, .36), DUMMY_LIFT = 2.2;
const DUMMY_U = { value: DUMMY_BAND }, DUMMY_MAT = new Map<THREE.Material, THREE.Material>(), PAINTED = new WeakSet<THREE.Material>();
function dummyPaint(m: THREE.Material): THREE.Material {
  const s = m as THREE.ShaderMaterial; if (!s.isShaderMaterial || !s.uniforms?.uColor) return m;
  let c = DUMMY_MAT.get(m); if (!c) { const k = s.clone(); k.defines = { ...s.defines }; k.userData = { ...s.userData };
    // a figure material takes the dummy band; a plain toon one is lifted by a brighter colour
    // the range is lit from in front of the firing line, so a dummy is mostly seen on its shaded side: both kinds also get light in the shade
    const lit = { uFill: { value: Math.max(.85, s.uniforms.uFill?.value ?? 0) }, uEmis: { value: Math.max(.16, s.uniforms.uEmis?.value ?? 0) } };
    if (s.uniforms.uFigBand) k.uniforms = { ...s.uniforms, ...lit, uFigBand: DUMMY_U };
    else k.uniforms = { ...s.uniforms, ...lit, uColor: { value: (s.uniforms.uColor.value as THREE.Color).clone().multiplyScalar(DUMMY_LIFT) } };
    DUMMY_MAT.set(m, c = k); PAINTED.add(k); }
  return c;
}
const SV = new THREE.Vector3(), SD = new THREE.Vector3(), SR = new THREE.Vector3();
/** True when a cover piece stands between the eye and a sign: a line to its middle or to either end of its words meets the piece first
 *  (stage 15: a container cut through a sign's words). Looked at four times a second per sign, and kept in between. */
function coverCuts(g: Game, sp: THREE.Sprite, d: number): boolean {
  const U = sp.userData; if (U.cutT !== undefined && g.pipe.time - U.cutT < .25) return !!U.cut; U.cutT = g.pipe.time; U.cut = false;
  const cam = g.cam; SR.set(1, 0, 0).applyQuaternion(cam.quaternion);
  for (const k of [0, -.42, .42]) { SD.copy(sp.position).addScaledVector(SR, k * sp.scale.x).sub(cam.position); const l = SD.length(); SD.divideScalar(l);
    const h = g.ray(cam.position, SD, Math.min(l, d + 2), -1, g.me); if (h && h.prop?.cover && h.dist < l - .3) { U.cut = true; break; } }
  return !!U.cut;
}
function showTick(g: Game, st: RangeState) {
  if (!st.show) { // made the first time the range is drawn
    const root = new THREE.Group(); g.scene.add(root); st.show = { root, marks: new Map(), signs: [] };
    const signs: THREE.Sprite[] = [], put = (s: THREE.Sprite, x: number, y: number, z: number) => { s.position.set(x, y, z); root.add(s); signs.push(s); };
    // sizes (stage 14): every sign reads from the firing line at 1280x720, its letters about 16 px tall or more where it stands
    for (const z of RANGE.rows) put(sign(`${z} m`, .8 + z * .028, '#ffd24a'), 12.5, 2.2 + z * .012, z);
    put(sign('PRESS F: PICK A BODY', .42, '#ffd24a'), RANGE.board[0], 2.6, RANGE.board[1]);
    const labels: [string, number, number][] = [['COVER COURSE', 24, 3], ['JUMP OVER', -26, 2.4], ['DASH ALONG THE WALL: ' + keyText(fk('AltLeft')).toUpperCase(), -30, 11], ['ARMOURED', RANGE.armour[0], RANGE.armour[1] + 2.5], ['FRIEND: HEAL OR SHIELD', RANGE.friend[0], RANGE.friend[1] + .5], ['WEAK POINTS MARKED', -13.5, RANGE.lineZ + 2.5]];
    for (const [t, x, z] of labels) { const far = Math.hypot(x - RANGE.start[0], z - RANGE.start[1]); put(sign(t, Math.min(1.5, .3 + far * .026), '#f4ead2'), x, (t.startsWith('FRIEND') ? 2.4 : 4.2) + far * .03, z); }   // above the dummies' health bars
    st.show.signs = signs;
    // each sign keeps the size it was made at (the floor below only ever enlarges it), and is lifted clear of a cover piece standing under
    // it (its box above the piece's top, where its width meets the piece), so a container does not cut through the words (stage 15)
    for (const sp of signs) { sp.userData.base = sp.scale.clone();
      for (const q of g.props) { if (!q.alive || !q.cover) continue; const hw = sp.scale.x / 2, lo = sp.position.y - sp.scale.y / 2;
        if (Math.hypot(q.x - sp.position.x, q.z - sp.position.z) < hw + q.r && lo < q.h + SIGN.clear) sp.position.y = q.h + SIGN.clear + sp.scale.y / 2; } }
    // a painted firing line across the lane
    const line = new THREE.Mesh(new THREE.PlaneGeometry(26, .25), new THREE.MeshBasicMaterial({ color: 0xffd24a })); line.rotation.x = -Math.PI / 2; line.position.set(0, .03, .6); root.add(line);
  }
  // the dummies wear a lit, mid-tone paint (stage 14): a body's own side band takes it dark (gfx.ts READ.band), which against the range's
  // sun left every dummy near-black and the weak-point marks hard to read
  // (looked at every frame: a body's drawn model and its finer and coarser levels come after it is made, as the art files land)
  for (const d of st.dummies) if (d.u.alive && d.u.obj) d.u.obj.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material) && !PAINTED.has(m.material)) m.material = dummyPaint(m.material); });
  // a sign that would be drawn behind the read-out panel or the objective box goes, so the panel's words are the only ones there; so does a
  // sign whose box on the screen meets a nearer sign's (stage 15: they were drawn over each other), and a far sign is drawn big enough
  // that its letters are at least SIGN.px tall
  const boxes = ['rangeRead', 'objs'].flatMap(id => { const e = document.getElementById(id); return e && !e.hidden && e.offsetWidth ? [e.getBoundingClientRect()] : []; }), cv = ((g.pipe as { renderer?: THREE.WebGLRenderer })?.renderer?.domElement || document.querySelector('canvas')) as HTMLCanvasElement | null;
  if (cv) { const cr = cv.getBoundingClientRect(), cam = g.cam, f = cr.height / 2 / Math.tan(cam.fov * Math.PI / 360), m = SIGN.gap;
    const order = st.show.signs.map(sp => ({ sp, d: cam.position.distanceTo(sp.position) })).sort((a, b) => a.d - b.d), kept: { left: number; right: number; top: number; bottom: number }[] = [];
    for (const { sp, d } of order) { let op = 1; const base = sp.userData.base as THREE.Vector3 | undefined;
      if (base) { const px = base.y * SIGN.letter * f / Math.max(.1, d); sp.scale.copy(base).multiplyScalar(px > 0 && px < SIGN.px ? Math.min(SIGN.most, SIGN.px / px) : 1); }
      SV.copy(sp.position).project(cam); const hw = sp.scale.x / 2 * f / d, hh = sp.scale.y / 2 * f / d, cx = cr.left + (SV.x + 1) / 2 * cr.width, cy = cr.top + (1 - SV.y) / 2 * cr.height;
      const r = { left: cx - hw, right: cx + hw, top: cy - hh, bottom: cy + hh }, meets = (pr: { left: number; right: number; top: number; bottom: number }) => r.right + m > pr.left && r.left - m < pr.right && r.bottom + m > pr.top && r.top - m < pr.bottom;
      if (SV.z < 1 && SV.z > -1) { if (boxes.some(meets) || kept.some(meets) || coverCuts(g, sp, d)) op = 0; else kept.push(r); }
      const mt = sp.material as THREE.SpriteMaterial; mt.opacity = op ? mt.opacity + (op - mt.opacity) * .35 : 0; } }   // gone at once, back gently
  // the weak point marks follow the line bodies
  const S = st.show; for (const d of st.dummies) { if (d.move !== 'line') continue; let m = S.marks.get(d.u);
    if (!m && d.u.alive) { m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: .55, depthWrite: false })); S.root.add(m); S.marks.set(d.u, m); }
    if (!m) continue; m.visible = d.u.alive; if (!d.u.alive) { S.root.remove(m); S.marks.delete(d.u); continue; }
    const [wy, wf, wr, ws = 0] = shape(d.u.kind as Kind).weak, sn = Math.sin(d.u.yaw), cs = Math.cos(d.u.yaw); m.scale.setScalar(wr * .8); m.position.set(d.u.pos.x + sn * wf + cs * ws, (d.u.alt || 0) + d.u.pos.y + wy, d.u.pos.z + cs * wf - sn * ws); }
}
/** For the tests: is `u` one of the range's dummies. */
export const isDummy = (g: Game, u: Unit | null) => !!u && !!rangeOf(g)?.dummies.some(d => d.u === u);
void isUnit; void FACTION; void CHARGED;

// The opening flight over a map, played when a map is picked on the Skirmish screen. It runs on the real game the menu keeps behind it:
// two bot armies and a few buildings of both sides are put on the map, the real unit brains fight it out, and only the outcome is fixed
// (the side whose body is ridden first is weaker, that body dies at a set second, the far headquarters falls at a set second). Every
// die the sim throws comes from this file's own seeded streams, one stream per fixed step, so each map and pairing plays the same way
// every time and nothing here moves the dice of a match played later; every piece of art the film can make is made before its first step,
// so the first run after a page load is the same as the next. The camera is eased Hermite splines through keyed poses, with a look-ahead,
// a little roll into turns, and a wider lens on the dives. Eight shots, about forty seconds:
//   1 arrival, low under the map's own sky, its own way in on each map (0 s) · 2 descent through the landmark (6 s) · 3 drop into an
//   enemy fighter (11 s) · 4 first person, fighting with its line until it dies (13 s) · 5 lift out of the body and over the fight (19 s)
//   6 drop into one of the player's side (24 s) · 7 first person as the headquarters falls, then back over its shoulder onto the wreck and
//   "<SIDE> TAKES <MAP>" (26 s) · 8 the whole map, three-quarter on from behind the player's start, labelled, drifting (32 s)
import * as THREE from 'three';
import { Game, ids } from './game';
import { MAP, ROAD, SIDE, FACTION, UNIT, BLD, fac, isFighter, roadPt, compass, homeXZ, type Kind, type BKind, type Unit, type Building } from './data';
import { reseed, R, SHARED, offDice, M, type Pipeline } from './gfx';
import { SUNDIR } from './light';
import * as T from './terrain';
import { sfx, setTheme, setMood, setEar, heardAt, sets as SOUND_SETS } from './audio';
import { scrawl } from './skins';
import { factionRule } from './core/registry';
import { isEnemy } from './core/sides';
import { resetAbilityClock } from './core/ability';
import { resetIronClock } from './factions/ironhold/rules';
import { resetShowClock } from './factions/ironhold/show';
import { INTRO as GATE } from './introgate';

/** When each shot starts, in seconds, and the fixed seconds the story turns on. */
export const INTRO = { len: 40, shots: [0, 6, 11, 13, 19, 24, 26, 32], step: 1 / 30, snap1: 12, retreat: 16.2, death: 18.4, lift: 19.2, siege: 20, snap2: 25.6, fall: 29.2, sting: 29.6, win: 30.1, end: 32, card: 35, settle: 36 };
type V = THREE.Vector3;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** A 32 bit hash of a few whole numbers, for seeds. */
const hash = (...n: number[]) => { let h = 2166136261 >>> 0; for (const v of n) { h ^= (v | 0) + 0x9e3779b9 + (h << 6) + (h >>> 2); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; } return h >>> 0; };
/** A small seeded random stream (mulberry32). */
const stream = (s: number) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Each side's army for the intro, front rank first, and the kind whose eyes the camera drops into (one with a gun and a view model). */
const ARMY: Record<number, { mix: Kind[]; body: Kind; camp: BKind[] }> = {
  0: { mix: ['linesman', 'linesman', 'breacher', 'linesman', 'longshot', 'linesman', 'breacher', 'gantry', 'linesman', 'patch', 'linesman', 'sapper', 'breacher', 'linesman'], body: 'linesman', camp: ['bunkhouse', 'depot'] },
  1: { mix: ['cantor', 'lancer', 'cantor', 'lancer', 'mute', 'cantor', 'lancer', 'warden', 'cantor', 'lancer', 'mute', 'cantor', 'lancer', 'cantor'], body: 'lancer', camp: ['broodpit', 'hushwell'] },
  2: { mix: ['snapper', 'quillback', 'snapper', 'quillback', 'shellback', 'snapper', 'quillback', 'mulcher', 'snapper', 'quillback', 'shellback', 'snapper', 'quillback', 'snapper'], body: 'quillback', camp: ['sporesac', 'warren'] },
};
/** The dials that fix who wins the staged fight: health and the share of each hit taken, per side. */
export const DIAL = { pHp: 1.5, eHp: .9, pTake: .3, eTake: 1.25 };
/** Hand-tuned changes for the maps that exist now. Every number is optional; anything left out is worked out from the map itself. */
export interface Tune {
  /** Where the two armies meet, as a share of the road from the enemy headquarters to the player's. */ fight?: number;
  /** Which side of the road the crew at the enemy headquarters stands on, 1 or -1. */ side?: number;
  /** The landmark the dive passes, and its name on the last shot. */ mark?: [number, number]; markName?: string;
  /** Turns where the arrival comes in from, radians about the map's middle. */ swing?: number;
  /** Heights of the arrival, the dive's pass over the landmark, and the lift, in metres. */ high?: number; pass?: number; lift?: number;
  /** How far over the first body's eyes the camera comes in behind it, in metres: the last two keys before it drops in (default 9 and 6). */ over?: [number, number];
  /** The map's spires are trunks under a roof of caps: the camera keeps below them and does not ride over them as it does over rock. */ under?: boolean;
  /** How far to the side of the fight the lift swings out, in metres (default 24). */ wide?: number;
  /** A film-only lift of the shadows: the gamma put on the picture while the film runs (below 1 is lighter; leave out for none). */ expo?: number;
}
export const TUNED: Record<number, Tune> = {
  // Needle's Eye: the arch over the east road is the landmark; the dive comes in low under the north ridge and threads past it.
  0: { mark: undefined, markName: "The Needle's Eye", swing: -.32, high: 230, pass: 34, lift: 60, side: 1 },
  // Switchback: a tight canyon, so the dive stays higher over the buttes and the crew at the far base stands on the open side.
  1: { expo: .8, markName: 'The broken bridge', swing: .45, high: 225, pass: 58, lift: 64, side: -1 },
  // Glass Flats: wide open salt, so the dive can skim it and the lift can go higher; the lines meet short of the arch's mesa, which
  // would otherwise fill half the first body's view.
  // Capwood: a fallen giant's stem lies over the middle lane on root pillars; the dive goes under it like the arch of Needle's Eye.
  // Capwood: under the roof of caps all the way in, so the camera comes in low behind the first body and lifts out of it only to
  // below the caps over the road, swinging out only a little way to the side, as the trunks stand close either side of it.
  8: { markName: 'The fallen cap', side: 1, over: [3.6, 2.6], under: true, lift: 22, wide: 5, expo: .78 },
  // The Slagworks: the cold blast furnace in the middle, the lava channel beside the road.
  9: { markName: 'The blast furnace', side: 1, expo: .8 },
  2: { fight: .3, markName: 'The singing pillars', swing: -.2, high: 220, pass: 26, lift: 66, side: 1 },
};

/** Plays every map as if it had no hand tuning and no themed landmark pass (Flyover.plain), so the default film can be tested. */
let PLAIN = false;
/** The map's hand tuning, or none: anything left out is worked out from the map (its landmark, MAP.mark, and the two starts). */
const tuneOf = (): Tune => PLAIN ? {} : TUNED[MAP.base ?? -1] || {};

/** The intro as it stands, for tests and pictures. */
export interface FlyState { on: boolean; t: number; shot: number; mode: string; me: number; body1: number; body1Alive: boolean; body2: number; hqAlive: boolean; hqHp: number; cam: number[]; camY: number; ground: number; discIn: boolean; card: boolean; units: number; P: number; E: number;
  /** The last shot: every place it names in the free part of the frame, the horizon's height in the frame (1 = top), and the angle down to the player's start from the camera. */ framed: boolean; horizon: number; elev: number;
  /** Where the enemy headquarters' foot is in the last drawn frame (-1..1 across and up, and 1 when it is in front of the lens). */ hqView: number[] | null }

// ---------------------------------------------------------------- sound off the world's dice
/** The real Math.random, for sounds while the intro's world runs on its own dice. Sounds pick samples and pitches by chance, and whether
 *  one plays at all depends on whether the sound files have arrived yet, so a sound drawing from the world's dice would make the first
 *  intro after a page load differ from the next. While the intro runs, every sound call draws from the real Math.random instead. */
let REAL_RANDOM = Math.random, wrapped: [any, string, any, boolean][] = [];
function soundOffDice(on: boolean, show: object[] = []) {
  if (!on) { for (const [o, k, f, own] of wrapped) { if (own) o[k] = f; else delete o[k]; } wrapped = []; return; }
  if (wrapped.length) return;
  const wrap = (o: any, k: string, f: any, own: boolean) => { wrapped.push([o, k, f, own]); o[k] = function (this: any, ...a: any[]) { const m = Math.random; Math.random = REAL_RANDOM; try { return f.apply(this, a); } finally { Math.random = m; } }; };
  for (const o of [SOUND_SETS.synth, SOUND_SETS.sampled] as any[]) for (const k of Object.keys(o)) if (typeof o[k] === 'function') wrap(o, k, o[k], true);
  // The game's show-only effects (hit sparks, the HUD's floating numbers) draw from Math.random too: they get the real one, on the object itself.
  for (const o of show as any[]) { let pr = Object.getPrototypeOf(o); const ks = new Set<string>(); while (pr && pr !== Object.prototype) { for (const k of Object.getOwnPropertyNames(pr)) if (k !== 'constructor') ks.add(k); pr = Object.getPrototypeOf(pr); }
    for (const k of ks) { const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(o), k) || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Object.getPrototypeOf(o)) || {}, k); if (d && (d.get || d.set)) continue; if (typeof o[k] === 'function' && !Object.prototype.hasOwnProperty.call(o, k)) wrap(o, k, o[k], false); } }
}

// ---------------------------------------------------------------- staging
/** Everything the intro put on the map and the places its camera works from. */
interface Cast {
  P: number; E: number; pHQ: Building; eHQ: Building; H0: number; F: V; uP: V; perp: V; side: number; mark: V; markName: string; lm: Landmark;
  /** The next id for anything the intro's world makes: the intro counts its own, so a match played later gets the ids it would have. */ idN: number;
  armyP: Unit[]; armyE: Unit[]; van: Unit[]; body1: Unit; body2: Unit; extras: Building[]; all: Set<Unit>; tune: Tune;
}
/** Road coordinates: distance along the road from where it leaves the yard, and offset to its right. */
const sOf = (x: number, z: number) => (x - ROAD.x) * ROAD.dx + (z - ROAD.z) * ROAD.dz;
/** Clear ground for a body near a spot: off rocks and buildings, out of the map's bars (lava, wood), on the same level as the road. */
function spot(g: Game, x: number, z: number, r = 1.2): [number, number] {
  const ok = (px: number, pz: number) => { for (const p of g.spires) if (p.alive && Math.hypot(p.x - px, p.z - pz) < p.r + r) return false; for (const b of g.buildings) if (b.alive && Math.abs(px - b.pos.x) < b.hx + r && Math.abs(pz - b.pos.z) < b.hz + r) return false; if (T.TER.bars.some(B => T.segD(px, pz, B.ax, B.az, B.bx, B.bz) < B.r + r + 1.5)) return false; return Math.abs(T.h(px, pz) - T.h(x, z)) < 1.2; };
  if (ok(x, z)) return [x, z];
  for (let d = 1.5; d < 14; d += 1.5) for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + d, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (ok(px, pz)) return [px, pz]; }
  return [x, z];
}
/** Open, level ground for a building: off rocks, ore, roads and other buildings. */
function lot(g: Game, k: BKind, x: number, z: number): [number, number] | null {
  const st = BLD[k], hx = st.hx, hz = st.hz;
  const ok = (px: number, pz: number) => { if (!T.flat(px, pz, hx + .6, hz + .6, true)) return false; for (const p of g.spires) if (p.alive && Math.abs(px - p.x) < hx + p.r + 1 && Math.abs(pz - p.z) < hz + p.r + 1) return false;
    for (const b of g.buildings) if (b.alive && Math.abs(px - b.pos.x) < hx + b.hx + 3 && Math.abs(pz - b.pos.z) < hz + b.hz + 3) return false; for (const o of g.ores) if (Math.abs(px - o.pos.x) < hx + 3 && Math.abs(pz - o.pos.z) < hz + 3) return false;
    const off = -(px - ROAD.x) * ROAD.dz + (pz - ROAD.z) * ROAD.dx; if (Math.abs(off) < Math.max(hx, hz) + 4) return false; const [mx, mz] = MAP.mid!; return Math.hypot(px - mx, pz - mz) + Math.max(hx, hz) < MAP.rad! * .95; };
  for (let d = 0; d < 22; d += 2) for (let i = 0; i < (d ? 12 : 1); i++) { const a = i / 12 * 6.283 + d * .7, px = Math.round(x + Math.cos(a) * d), pz = Math.round(z + Math.sin(a) * d); if (ok(px, pz)) return [px, pz]; }
  return null;
}
/** Takes a body off the map with no fall, no sound and no word: for clearing the stage. */
const gone = (g: Game, u: Unit) => { u.alive = false; g.scene.remove(u.obj); };
const goneB = (g: Game, b: Building) => { b.alive = false; g.scene.remove(b.obj); if (b.holo) g.scene.remove(b.holo); if (fac(b.team) === 2) g.carpet.drop(b); };

/** Puts the two armies, the crew at the enemy headquarters and a few buildings on the map. The dice are this intro's own (`seed`). */
function stage(g: Game, P: number, E: number, low: boolean, seed: number): Cast {
  const tune = tuneOf();
  reseed(seed); const was = ids.next; ids.next = 1000000;
  // The stage starts empty: the menu's own crews go, and so does anything but the home buildings.
  for (const u of g.units) gone(g, u); g.units = []; g.me = null; g.lastBody = null;
  for (const b of g.buildings) if (!g.isHQ(b)) goneB(g, b); g.buildings = g.buildings.filter(b => b.alive);
  for (const p of g.projs) g.scene.remove(p.obj); g.projs.length = 0;
  // The buildings that stay keep their own clocks from the menu's world; they start again on this intro's dice.
  g.buildings.forEach((b, i) => { b.id = 999000 + i; if (typeof (b as any).cd === 'number') (b as any).cd = .3 + (i % 5) * .11; });
  const hq = (team: number, nearX: number, nearZ: number) => g.hqs(team, false).sort((a, b) => Math.hypot(a.pos.x - nearX, a.pos.z - nearZ) - Math.hypot(b.pos.x - nearX, b.pos.z - nearZ))[0];
  const pHQ0 = g.hqs(P, false)[0], eHQ = hq(E, pHQ0.pos.x, pHQ0.pos.z), pHQ = hq(P, eHQ.pos.x, eHQ.pos.z);
  const sE = sOf(eHQ.pos.x, eHQ.pos.z), sP = sOf(pHQ.pos.x, pHQ.pos.z), sg = Math.sign(sP - sE) || 1, L = Math.abs(sP - sE);
  const uP = V3(ROAD.dx * sg, 0, ROAD.dz * sg), perp = V3(-uP.z, 0, uP.x);
  const at = (s: number, off: number): [number, number] => roadPt(sE + sg * s, off * sg);
  // The landmark, and the line the dive flies through it (landmark()). The enemy line stands a little past it, toward the player's side,
  // so the dive comes out of the landmark straight onto the first body's back.
  const lm = landmark(sE, sg, uP, g), dM = lm.s === null ? null : (lm.s - sE) * sg;
  const dF0 = dM === null ? L * (tune.fight ?? .42) : dM + 37, lo = 34, hi = Math.max(lo + 1, L - 42);
  const n = low ? 9 : 14, nE = low ? 8 : 12, nV = low ? 3 : 4, all = new Set<Unit>();
  const put = (k: Kind, team: number, x: number, z: number, fx2: number, fz2: number, hp: number) => { const [px, pz] = spot(g, x, z, UNIT[k].rad + .4); const u = g.spawn(k, team, px, pz); u.yaw = Math.atan2(fx2 - px, fz2 - pz); u.obj.rotation.y = u.yaw; u.hp = u.maxHp = u.maxHp * hp * (team === P ? DIAL.pHp : DIAL.eHp); if (u.maxShield) u.shield = u.maxShield = u.maxShield * hp; all.add(u); return u; };
  const AE = ARMY[fac(E)], AP = ARMY[fac(P)];
  // The two lines: the enemy side holds across the road, a little toward its home; the player's side comes up the road at it. The first
  // body is the enemy fighter of the riding kind nearest the middle of the front rank. Before anything else is put down the fight is
  // checked from that body's eyes (stageCheck: open ground ahead, enemies in view) and moved along the road until it passes.
  let armyE: Unit[] = [], armyP: Unit[] = [], body1: Unit = null as any, F = V3(), dF = dF0, best = -1, bestD = dF0;
  const lay = (d: number) => {
    dF = clamp(d, lo, hi); const [fx, fz] = at(dF, 0); F = V3(fx, T.h(fx, fz), fz); armyE = []; armyP = []; ids.next = 1000000;
    // Loose lines: three ranks at different depths, about three metres between bodies, so single figures and their colours read, and
    // a clear gap between the sides. The player's side walks up to its own stop line and holds there until the enemy falls back.
    const rank = (i: number, per: number) => { const row = i % 3, col = Math.floor(i / 3); return { off: (col - (per - 1) / 2) * 3.3 + (row - 1) * 1.1, deep: row * 3.6 + ((i * 7) % 5) * .35 }; };
    for (let i = 0; i < nE; i++) { const r = rank(i, Math.ceil(nE / 3)); const [x, z] = at(dF - 9 - r.deep, r.off);
      const u = put(AE.mix[i % AE.mix.length], E, x, z, F.x + uP.x * 30, F.z + uP.z * 30, 2.1); u.order = { type: 'amove', x: u.pos.x, z: u.pos.z }; armyE.push(u); }
    for (let i = 0; i < n; i++) { const r = rank(i, Math.ceil(n / 3)); const [x, z] = at(dF + 17 + r.deep, r.off), [hx, hz] = at(dF + 9 + r.deep, r.off);
      const u = put(AP.mix[i % AP.mix.length], P, x, z, eHQ.pos.x, eHQ.pos.z, 3); u.order = { type: 'amove', x: hx, z: hz }; armyP.push(u); }
    const front = armyE.filter(u => u.kind === AE.body); body1 = (front.length ? front : armyE).sort((a, b) => a.pos.distanceTo(F) - b.pos.distanceTo(F))[0];
    const c = stageCheck(g, body1, Math.atan2(uP.x, uP.z), armyP); return c.clear >= 12 && c.seen >= 3 ? 1e3 : Math.min(c.clear, 12) + c.seen * 4;
  };
  const unlay = () => { for (const u of [...armyE, ...armyP]) { gone(g, u); all.delete(u); } g.units = g.units.filter(u => u.alive); };
  for (const off of [0, 5, -5, 10, -10, 15, 20, -15, 25, 30, -20]) { const sc = lay(dF0 + off); if (sc >= 1e3) { best = sc; bestD = dF; break; } if (sc > best) { best = sc; bestD = dF; } unlay(); }
  if (best < 1e3 || dF !== bestD) { if (!armyE.length || dF !== bestD) { unlay(); lay(bestD); } }
  // The crew already at the enemy headquarters, waiting for the siege. The one the camera rides stands 22 m out from the middle on a
  // diagonal (the headquarters seen three-quarter on, two of its faces lit), the rest to either side of it, out of the lens.
  const side = tune.side ?? 1, reach = Math.max(eHQ.hx, eHQ.hz), van: Unit[] = [];
  const want = uP.clone().multiplyScalar(-.2).addScaledVector(perp, side), diag = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => V3(a, 0, b).normalize()).sort((a, b) => b.dot(want) - a.dot(want));
  // Nearer for a slim headquarters, so it still fills the frame; the diagonal with the clearest view of it, and level ground, wins.
  const out2 = clamp(Math.max(eHQ.h * 1.25, reach * 3.2), 19.5, 24), hb = V3(eHQ.pos.x, T.h(eHQ.pos.x, eHQ.pos.z) + eHQ.h * .5, eHQ.pos.z);
  let dg = diag[0], bestC = 1e9; diag.forEach((d, i) => { const x = eHQ.pos.x + d.x * out2, z = eHQ.pos.z + d.z * out2, [sx, sz] = spot(g, x, z, 1.4); if (Math.hypot(sx - x, sz - z) > 2.5 || Math.abs(T.h(x, z) - T.h(eHQ.pos.x, eHQ.pos.z)) > 2) return;
    const e = V3(x, T.h(x, z) + 1.6, z); let cl = i * .5; for (const p of g.props) { if (!p.alive || p.dress || p.h < 1.2) continue; const k = clamp(((p.x - e.x) * (hb.x - e.x) + (p.z - e.z) * (hb.z - e.z)) / ((hb.x - e.x) ** 2 + (hb.z - e.z) ** 2), 0, 1); if (k <= 0 || k >= .97) continue; if (Math.hypot(e.x + (hb.x - e.x) * k - p.x, e.z + (hb.z - e.z) * k - p.z) < p.r + 2.5) cl += 3 + p.h * .2; }
    if (!lineClear(g, e, hb)) cl += 50; if (cl < bestC) { bestC = cl; dg = d; } });
  const b2p = V3(eHQ.pos.x + dg.x * out2, 0, eHQ.pos.z + dg.z * out2), lat = V3(-dg.z, 0, dg.x);
  for (let i = 0; i < nV; i++) { const k = i === 0 ? AP.body : AP.mix[(i * 3) % AP.mix.length], sl = [0, 6.5, -6.5, 10][i] ?? (i * 3), back = i ? 1.5 : 0;
    const u = put(k, P, b2p.x + lat.x * sl + dg.x * back, b2p.z + lat.z * sl + dg.z * back, eHQ.pos.x, eHQ.pos.z, 4); u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; van.push(u); }
  const body2 = van[0];
  // A forward camp behind the player's line, and two more buildings by the enemy headquarters on the far side from the crew.
  const extras: Building[] = [];
  const build = (k: BKind, team: number, s: number, off: number) => { if (!BLD[k]) return; const [x, z] = at(s, off), p = lot(g, k, x, z); if (!p) return; const b = g.addBuilding(k, team, p[0], p[1], true); extras.push(b); };
  build(AP.camp[0], P, dF + 34, 15); build(AP.camp[1], P, dF + 40, -17);
  const away = dg.clone().negate(), ax = Math.abs(away.x) > Math.abs(away.z) ? V3(Math.sign(away.x), 0, 0) : V3(0, 0, Math.sign(away.z));
  for (const [k, sh] of [[AE.camp[0], 4], [AE.camp[1], -9]] as [BKind, number][]) { if (!BLD[k]) continue; const x = eHQ.pos.x + ax.x * (reach + 11) + ax.z * sh, z = eHQ.pos.z + ax.z * (reach + 11) + ax.x * sh, q = lot(g, k, x, z); if (q) extras.push(g.addBuilding(k, E, q[0], q[1], true)); }
  // The enemy headquarters is already on fire when the camera arrives: the crew beside it has been at it all morning.
  const H0 = eHQ.maxHp; eHQ.hp = H0 * .45; g.damage(eHQ, 1, van[1] || body2);
  const markName = (MAP as any).markName || tune.markName || (lm.kind !== 'none' ? 'The landmark' : MAP.road[0].toUpperCase() + MAP.road.slice(1));
  const idN = ids.next; ids.next = Math.max(was, 1);
  return { idN, P, E, pHQ, eHQ, H0, F, uP, perp, side, mark: lm.p, markName, lm, armyP, armyE, van, body1, body2, extras, all, tune };
}
/** What the map's landmark is, where it stands, the road distance the dive crosses it at, and the dive's line through it (`thru`, at
 *  the heights the camera flies it; the first point is where the descent starts). */
interface Landmark { kind: 'arch' | 'bridge' | 'ring' | 'furnace' | 'mark' | 'none'; p: V; s: number | null; thru: V[]; look?: V[]; far?: V }
function landmark(sE: number, sg: number, uP: V, g?: Game): Landmark {
  // The line through is tried at a few offsets across it; the one with the most room round it at its narrowest is flown.
  const roomy = (line: (o: number) => V[], offs: number[]) => { if (!g) return line(offs[0]); let best = line(offs[0]), bv = -1; for (const o of offs) { const pts = line(o); let worst = 9; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k <= 8; k++) worst = Math.min(worst, meshNear(g, pts[i].clone().lerp(pts[i + 1], k / 8), 5.5)); if (worst > bv + .05) { bv = worst; best = pts; } if (worst >= 5.5) break; } return best; };
  const th = (MAP as any).theme as string | undefined, mk = (MAP as any).mark as [number, number] | null | undefined, yA = (v: V, up: number) => v.setY(T.h(v.x, v.z) + up);
  const xA = V3(ROAD.dx, 0, ROAD.dz), zA = V3(-ROAD.dz, 0, ROAD.dx);
  if (MAP.arch && (th === 'canyon' || th === 'capwood' || !th) && !PLAIN) {
    // Needle's Eye: along the road under the arch's lintel and its hanging sign, a step to the side of the winch's bucket.
    const [ax, az] = roadPt(MAP.arch, 0), A = V3(ax, 0, az), pt = (d: number, up: number, w: number) => yA(A.clone().addScaledVector(uP, d).addScaledVector(zA, w), up);
    return { kind: 'arch', p: yA(A.clone(), 0), s: MAP.arch, thru: roomy(w => [pt(-44, 15, w * .3), pt(-9, 5.2, w), pt(8, 4.8, w)], [-1.5, -3, 0, -4.5, 1.5, -6, 3]) };
  }
  if (mk && th === 'storm' && !PLAIN) {
    // Switchback: down the flood channel toward the road, through the gap the bridge's fallen span left, under the chains off the break.
    const B = V3(mk[0], 0, mk[1]), sB = sOf(B.x, B.z), [rx, rz] = roadPt(sB, 0), R0 = V3(rx, 0, rz), toB = B.clone().sub(R0), off = toB.length(), aw = zA.clone().multiplyScalar(Math.sign(toB.dot(zA)) || 1);
    const pt = (z: number, up: number, x: number) => yA(B.clone().addScaledVector(xA, x).addScaledVector(aw, z), up);
    return { kind: 'bridge', p: yA(B.clone(), 0), s: sB, thru: roomy(x => [pt(48, 17, x), pt(13, 5.4, x), pt(0, 5.2, x), pt(-off * .55, 6.2, x), yA(R0.clone().addScaledVector(uP, 5), 5.2)], [6, 5, 7]) };
  }
  if (mk && th === 'glass' && !PLAIN) {
    // Glass Flats: along the road through the gap between two of the singing pillars, into the ring.
    const C = V3(mk[0], 0, mk[1]), sC = sOf(C.x, C.z); let sX = sC;
    for (let d = 0; d < 120; d += .5) { const s = sC - sg * d, [x, z] = roadPt(s, 0); if (Math.hypot(x - C.x, z - C.z) >= 40) { sX = s; break; } }
    const [xx, xz] = roadPt(sX, 0), X = V3(xx, 0, xz), pt = (d: number, up: number, w: number) => yA(X.clone().addScaledVector(uP, d).addScaledVector(zA, w), up);
    return { kind: 'ring', p: yA(C.clone(), 0), s: sX, thru: roomy(w => [pt(-46, 9, w * .3), pt(-7, 6, w), pt(9, 5.2, w)], [0, 2.5, -2.5, 5, -5]) };
  }
  if (mk && th === 'slag' && !PLAIN) {
    // The Slagworks: in over the lava channel beside the cold blast furnace, across the furnace's face at the height of the Charter's
    // stencil (the camera looking at it as it goes by, the channel beside the furnace in the foreground), and back round onto the road
    // behind the first body. The furnace faces its stoves; the channel is the one nearest the furnace.
    const fp = g?.props.find(q => q.name === 'Blast furnace'), sp = g?.props.find(q => q.name === 'Hot blast stoves'), C = V3(fp?.x ?? mk[0], 0, fp?.z ?? mk[1]), r = fp?.r ?? 8.7;
    const fd = sp ? V3(sp.x - C.x, 0, sp.z - C.z).normalize() : zA.clone().multiplyScalar(-1), L = V3(-fd.z, 0, fd.x), S = yA(C.clone().addScaledVector(fd, r * 1.09), 13.4);
    let lv = C.clone().addScaledVector(L, 20), bd = 1e9; for (const B of T.TER.bars) { if (B.kind !== 'lava') continue; const m = V3((B.ax + B.bx) / 2, 0, (B.az + B.bz) / 2), d = m.distanceTo(C); if (d < bd) { bd = d; lv = m; } }
    const sgn = Math.sign(lv.clone().sub(C).dot(L)) || 1, pt = (f: number, l: number, up: number) => yA(C.clone().addScaledVector(fd, f).addScaledVector(L, sgn * l), up);
    const th0 = yA(C.clone().add(lv.clone().sub(C).multiplyScalar(1.9)).addScaledVector(fd, 12), 22);
    return { kind: 'furnace', p: yA(C.clone(), 0), s: sOf(C.x, C.z), thru: [th0, pt(29, -2, 15), pt(33, 8, 8)], look: [S, S.clone().setY(11), S.clone()], far: lv.setY(T.h(lv.x, lv.z)) };
  }
  const mk2 = mk || (MAP.arch ? roadPt(MAP.arch, 0) : null);
  if (mk2) { const mk = mk2;
    // Any other map with a landmark (a new map, or no hand tuning yet): along the road past it, on the side with the most room.
    const C = V3(mk[0], 0, mk[1]), sC = sOf(C.x, C.z), [cx, cz] = roadPt(sC, 0), X = V3(cx, 0, cz), pt = (d: number, up: number, w: number) => yA(X.clone().addScaledVector(uP, d).addScaledVector(zA, w), up);
    return { kind: 'mark', p: yA(C.clone(), 0), s: sC, thru: roomy(w => [pt(-46, 12, w * .4), pt(-8, 7, w), pt(10, 6.2, w)], [0, 4, -4, 8, -8, 12, -12]) };
  }
  const [mx, mz] = roadPt(sE + sg * 40, 0);
  return { kind: 'none', p: yA(V3(mx, 0, mz), 0), s: null, thru: [] };
}
/** Whether something solid stands at a point: rock (any solid prop) or a building, up to its top. */
function solidAt(g: Game, x: number, z: number, y: number, pad = .2) {
  for (const p of g.spires) if (p.alive && Math.abs(p.x - x) < p.r + pad && Math.abs(p.z - z) < p.r + pad && Math.hypot(p.x - x, p.z - z) < p.r + pad && y < p.h + pad && y > (p.y0 || -99) - pad) return true;
  for (const b of g.buildings) if (b.alive && Math.abs(x - b.pos.x) < b.hx + pad && Math.abs(z - b.pos.z) < b.hz + pad && y < T.h(b.pos.x, b.pos.z) + b.h + pad) return true;
  return false;
}
const SOFT_SCORCH = new THREE.MeshBasicMaterial({ color: 0x4a3226, transparent: true, opacity: .42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
/** The world's still meshes with their boxes, for the near-miss check (meshNear); bodies are checked as bodies. */
const STILL = new WeakMap<Game, { m: THREE.Object3D; b: THREE.Box3 }[]>(), RC = new THREE.Raycaster(), DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]].map(([x, y, z]) => V3(x, y, z).normalize());
const shown = (o: THREE.Object3D | null) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
/** How near the nearest surface of the world's own meshes (rock, buildings, the landmark, props; not the ground, not bodies) is to a
 *  point, up to `r` metres. */
function meshNear(g: Game, p: V, r: number): number {
  let list = STILL.get(g); if (!list) { list = []; const units = new Set<THREE.Object3D>(); for (const u of g.units) units.add(u.obj); const tb = new THREE.Box3(), big: THREE.Mesh[] = [];
    g.scene.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || !(m.layers.mask & 1)) return; for (let q: THREE.Object3D | null = m; q; q = q.parent) if (units.has(q)) return; tb.setFromObject(m); const sz = tb.getSize(V3()); if (!isFinite(sz.x)) return;
      // scenery merged into one mesh per look covers the whole map: it goes into the grid of triangles below (the flat ground cover and
      // the far sky bodies stay out)
      if (sz.x > 150 || sz.z > 150) { if (sz.x < 1500 && sz.z < 1500 && sz.y > 3 && !(m as any).isInstancedMesh && m.material !== M.ground) big.push(m); return; } list!.push({ m, b: tb.clone() }); });
    STILL.set(g, list); GRID.set(g, triGrid(big)); }
  const near: THREE.Object3D[] = []; for (const e of list) if (e.b.distanceToPoint(p) < r && shown(e.m)) near.push(e.m);
  let best = r; const G = GRID.get(g)!; if (G.n) { const c0 = Math.floor((p.x - r) / GC), c1 = Math.floor((p.x + r) / GC), d0 = Math.floor((p.z - r) / GC), d1 = Math.floor((p.z + r) / GC);
    for (let i = c0; i <= c1; i++) for (let j = d0; j <= d1; j++) { const cell = G.cells.get(i * 65536 + j); if (!cell) continue; for (const k of cell) { if (!shown(G.mesh[G.of[k]])) continue; const o = k * 9, t = G.t;
      TRI.a.set(t[o], t[o + 1], t[o + 2]); TRI.b.set(t[o + 3], t[o + 4], t[o + 5]); TRI.c.set(t[o + 6], t[o + 7], t[o + 8]); if (Math.min(TRI.a.y, TRI.b.y, TRI.c.y) > p.y + best || Math.max(TRI.a.y, TRI.b.y, TRI.c.y) < p.y - best) continue;
      best = Math.min(best, TRI.closestPointToPoint(p, TP).distanceTo(p)); } } }
  if (!near.length) return best;
  RC.near = 0; RC.far = best; for (const d of DIRS) { RC.set(p, d); const h = RC.intersectObjects(near, false)[0]; if (h) best = Math.min(best, h.distance); } return best;
}
/** The merged scenery's triangles in world space, filed by the ground cells (GC metres a side) their boxes touch. */
const GRID = new WeakMap<Game, { n: number; t: Float32Array; of: Uint16Array; mesh: THREE.Mesh[]; cells: Map<number, number[]> }>(), GC = 6, TRI = new THREE.Triangle(), TP = V3();
function triGrid(meshes: THREE.Mesh[]) {
  let n = 0; for (const m of meshes) { const g = m.geometry; n += Math.floor((g.index ? g.index.count : g.attributes.position.count) / 3); }
  const t = new Float32Array(n * 9), of = new Uint16Array(n), cells = new Map<number, number[]>(), v = V3(); let k = 0;
  meshes.forEach((m, mi) => { m.updateMatrixWorld(true); const g = m.geometry, P = g.attributes.position, I = g.index, cnt = I ? I.count : P.count;
    for (let i = 0; i + 2 < cnt; i += 3) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let e = 0; e < 3; e++) { const vi = I ? I.getX(i + e) : i + e; v.fromBufferAttribute(P, vi).applyMatrix4(m.matrixWorld); t[k * 9 + e * 3] = v.x; t[k * 9 + e * 3 + 1] = v.y; t[k * 9 + e * 3 + 2] = v.z; x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); }
      of[k] = mi; for (let a = Math.floor(x0 / GC); a <= Math.floor(x1 / GC); a++) for (let b = Math.floor(z0 / GC); b <= Math.floor(z1 / GC); b++) { const key = a * 65536 + b; let c = cells.get(key); if (!c) cells.set(key, c = []); c.push(k); } k++; } });
  return { n: k, t, of, mesh: meshes, cells };
}
/** A clear line between two points: over the ground and through nothing solid. */
function lineClear(g: Game, a: V, b: V) { const d = a.distanceTo(b), n = Math.ceil(d); for (let i = 1; i < n; i++) { const k = i / n, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k; if (T.h(x, z) > y - .15 || solidAt(g, x, z, y, 0)) return false; } return true; }
/** The staging check, from a body's eyes looking along `yaw`: metres of open ground ahead before anything solid (up to 30), and how many
 *  of `foes` stand in its view (within 70 m, inside the first-person frame's width, in clear sight). */
export function stageCheck(g: Game, me: Unit, yaw: number, foes: Unit[]): { clear: number; seen: number } {
  const eye = V3(me.pos.x, UNIT[me.kind].eye + me.pos.y, me.pos.z), fx = Math.sin(yaw), fz = Math.cos(yaw); let clear = 30;
  for (let d = .5; d <= 30; d += .5) { const x = eye.x + fx * d, z = eye.z + fz * d; if (T.h(x, z) > eye.y - .25 || solidAt(g, x, z, eye.y - .3)) { clear = d; break; } }
  let seen = 0; for (const u of foes) { if (!u.alive) continue; const dx = u.pos.x - eye.x, dz = u.pos.z - eye.z, d = Math.hypot(dx, dz); if (d > 70 || d < 2) continue; if (Math.abs(angDiff(yaw, Math.atan2(dx, dz))) > .85) continue;
    if (lineClear(g, eye, V3(u.pos.x, u.pos.y + UNIT[u.kind].bodyY, u.pos.z))) seen++; }
  return { clear, seen };
}

// ---------------------------------------------------------------- the camera
interface Key { t: number; p: V; l: V; f: number; /** Comes to rest here: no speed through the key. */ rest?: boolean }
interface Pose { p: V; q: THREE.Quaternion; fov: number; near: number; fogK: number; span: number; focus: V; off: [number, number] | null }
const EYE_Q = new THREE.Quaternion(), TMPE = new THREE.Euler(), TQ = new THREE.Quaternion(), TM = new THREE.Matrix4(), UPV = V3(0, 1, 0), AX = V3();
/** Where a body's eyes are, and the way they look (the game's own first-person framing). */
function eyeOf(u: Unit, pitch = 0): { p: V; q: THREE.Quaternion; fwd: V } {
  const p = V3(u.pos.x, UNIT[u.kind].eye + (u.alt || 0) + u.pos.y, u.pos.z);
  const q = new THREE.Quaternion().setFromEuler(TMPE.set(pitch, u.yaw + Math.PI, 0, 'YXZ')), fwd = V3(0, 0, -1).applyQuaternion(q);
  return { p, q, fwd };
}
/** Cubic Hermite through timed keys: each channel's tangent is the slope across its neighbours, zero at the ends and at resting keys. */
function hermite(keys: Key[], t: number, out: { p: V; l: V; f: number }) {
  if (t <= keys[0].t) { out.p.copy(keys[0].p); out.l.copy(keys[0].l); out.f = keys[0].f; return; }
  const last = keys[keys.length - 1]; if (t >= last.t) { out.p.copy(last.p); out.l.copy(last.l); out.f = last.f; return; }
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1], h = b.t - a.t, s = (t - a.t) / h, s2 = s * s, s3 = s2 * s, h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  const tan = (j: number, get: (k: Key) => number) => { const k = keys[j]; if (k.rest || j === 0 || j === keys.length - 1) return 0; const p = keys[j - 1], n = keys[j + 1]; return (get(n) - get(p)) / (n.t - p.t); };
  const ch = (get: (k: Key) => number) => h00 * get(a) + h10 * h * tan(i, get) + h01 * get(b) + h11 * h * tan(i + 1, get);
  out.p.set(ch(k => k.p.x), ch(k => k.p.y), ch(k => k.p.z)); out.l.set(ch(k => k.l.x), ch(k => k.l.y), ch(k => k.l.z)); out.f = ch(k => k.f);
}

/** Stands in for the game's picture pipeline while the intro runs: it keeps the game's own flash and clock, and in the shots the
 *  intro films itself it puts the camera where the intro wants it (with roll and an off-centre frame), thins the haze for height and
 *  widens the shadows, then hands the frame to the real pipeline. In first person it passes everything through untouched. */
class FlyPipe {
  time = 0; flash = 0; static = 0; sat = 1;
  constructor(public base: Pipeline, private fly: Flyover) { /* its own clock from 0, so the shimmer and sway of the world are the same every run */ }
  get w() { return this.base.w; } get h() { return this.base.h; }
  setSky(hour: number, wx = 'clear', w = 0) { this.base.time = this.time + this.fly.tOff; this.base.setSky(hour, wx, w); }
  setDusk(k: number) { this.base.setDusk(k); }
  draw(scene: THREE.Scene, cam: THREE.PerspectiveCamera | THREE.OrthographicCamera, focus: THREE.Vector3, span: number, shadows = false) {
    const b = this.base; b.time = this.time + this.fly.tOff; b.flash = this.flash; b.static = this.static; b.sat = this.sat;
    const P = this.fly.posed, pc = cam as THREE.PerspectiveCamera;
    if (P && pc.isPerspectiveCamera) {
      const sh = this.fly.shakeK(); pc.position.copy(P.p).add(AX.set((Math.random() - .5) * sh, (Math.random() - .5) * sh, (Math.random() - .5) * sh)); pc.quaternion.copy(P.q); pc.fov = P.fov; pc.near = P.near;
      if (P.off) pc.setViewOffset(b.w, b.h, P.off[0] * b.w, P.off[1] * b.h, b.w, b.h); pc.updateProjectionMatrix(); pc.updateMatrixWorld();
      SHARED.uFogD.value *= P.fogK; focus = P.focus; span = P.span;
    }
    // Stepped by hand, the camera moves a long way between pictures: the shadows are made again for each one.
    b.draw(scene, cam, focus, span, shadows || this.fly.held);
    this.fly.drew(cam);
    if (P && P.off && pc.isPerspectiveCamera) { pc.clearViewOffset(); pc.updateProjectionMatrix(); }
  }
}

// ---------------------------------------------------------------- the words on screen
/** The map's name as pen strokes, from the game's own hand lettering, so it can be drawn on one stroke at a time. */
export function strokesOf(txt: string, h: number, fit = 0): number[][][] {
  const polys: number[][][] = []; let cur: number[][] = [];
  const rec: any = { fillStyle: '', globalAlpha: 1, beginPath() { cur = []; }, moveTo(x: number, y: number) { cur.push([x, y]); }, lineTo(x: number, y: number) { cur.push([x, y]); }, closePath() {}, fill() { polys.push(cur); } };
  offDice(() => scrawl(rec, txt, 0, 0, h, '#000', .15, 1, fit));
  return polys;
}
/** A torn scrap of dark paper behind lettering, so it reads on any ground: a padded box with ragged, slightly uneven edges (the same
 *  tears every frame for the same `seed`), a faint light rim. */
export function plate(c: CanvasRenderingContext2D, box: number[], seed: number, pad: number, alpha = .84) {
  const [x0, y0, x1, y1] = [box[0] - pad, box[1] - pad * .8, box[2] + pad, box[3] + pad * .8], rnd = (i: number) => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
  const pts: number[][] = [], edge = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number, k0: number) => { const L = Math.hypot(bx - ax, by - ay), n = Math.max(2, Math.round(L / (pad * 1.1))); for (let i = 0; i < n; i++) { const f = i / n, j = (rnd(k0 + i) - .5) * pad * .7; pts.push([ax + (bx - ax) * f + nx * j, ay + (by - ay) * f + ny * j]); } };
  edge(x0, y0, x1, y0, 0, 1, 0); edge(x1, y0, x1, y1, 1, 0, 50); edge(x1, y1, x0, y1, 0, 1, 100); edge(x0, y1, x0, y0, 1, 0, 150);
  c.save(); c.globalAlpha *= alpha; c.fillStyle = '#121019'; c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); c.fill();
  c.globalAlpha /= alpha; c.globalAlpha *= .3; c.strokeStyle = '#f4ead2'; c.lineWidth = Math.max(1, pad * .12); c.stroke(); c.restore();
}
/** Pen strokes with a dark ink outline all round (`ink` in the strokes' own units), then the colour on top. */
export function inkStrokes(c: CanvasRenderingContext2D, polys: number[][][], col: string, ink: number, upto: number) {
  c.fillStyle = '#0e0d14'; for (let a = 0; a < 8; a++) drawStrokes(c, polys, Math.cos(a * .785) * ink, Math.sin(a * .785) * ink, upto);
  c.fillStyle = col; drawStrokes(c, polys, 0, 0, upto);
}
/** Draws pen strokes, the last one only part way (`upto` counts strokes, the fraction is how far along the last one is). */
export function drawStrokes(c: CanvasRenderingContext2D, polys: number[][][], x: number, y: number, upto: number) {
  const whole = Math.floor(upto), part = upto - whole;
  for (let i = 0; i < polys.length && i <= whole; i++) {
    const p = polys[i], n = p.length / 2, m = i < whole ? n - 1 : Math.floor(part * (n - 1)); if (m < 1 && i === whole) break;
    c.beginPath(); for (let j = 0; j <= m; j++) j ? c.lineTo(x + p[j][0], y + p[j][1]) : c.moveTo(x + p[j][0], y + p[j][1]);
    for (let j = n + (n - 1 - m); j < 2 * n; j++) c.lineTo(x + p[j][0], y + p[j][1]); c.closePath(); c.fill();
  }
}
const CSS = `
#fly{position:absolute;inset:0;pointer-events:none;z-index:4;overflow:hidden}
#fly .fb{position:absolute;left:0;right:0;height:11.5vh;background:#07060a;transition:transform .7s cubic-bezier(.6,0,.2,1)}
#fly .fb.t{top:0;transform:translateY(-100%)} #fly .fb.b{bottom:0;transform:translateY(100%)}
#fly.bars .fb{transform:none}
#fly canvas.ft{position:absolute;inset:0;width:100%;height:100%}
#fly .fp{position:absolute;left:0;right:0;top:41%;text-align:center;font-family:var(--cond);font-weight:700;font-size:clamp(14px,1.7vw,24px);letter-spacing:.32em;text-transform:uppercase;color:var(--paper);text-shadow:2px 2px 0 var(--ink);opacity:0;transition:opacity .8s}
#fly .fp.on{opacity:.92}
#fly .ftag{position:absolute;left:5vw;bottom:calc(11.5vh + 26px);display:flex;align-items:baseline;gap:14px;padding:0 0 6px;border-bottom:1px solid rgba(244,234,210,.55);font-family:var(--cond);text-transform:uppercase;letter-spacing:.24em;color:var(--paper);text-shadow:1px 1px 0 var(--ink);opacity:0;transform:translateX(-14px);transition:opacity .45s,transform .6s cubic-bezier(.2,.8,.2,1)}
#fly .ftag.on{opacity:1;transform:none} #fly .ftag b{font-family:var(--display);font-weight:400;font-size:clamp(20px,2.2vw,32px);letter-spacing:.04em;color:var(--yel)} #fly .ftag span{font-size:clamp(11px,1vw,15px);font-weight:600}
#fly .ftag.ffoe b{color:var(--teal)}
#fly .fskip{position:absolute;right:3vw;bottom:calc(5.75vh - 9px);font-family:var(--cond);font-size:13px;font-weight:700;letter-spacing:.3em;text-transform:uppercase;color:rgba(244,234,210,.5);opacity:0;transition:opacity .6s}
#fly.bars .fskip.on{opacity:1}
#fly .flab{position:absolute;left:0;top:0;white-space:nowrap;font-family:var(--cond);font-weight:700;text-transform:uppercase;letter-spacing:.14em;font-size:13px;color:var(--paper);text-shadow:1px 1px 0 var(--ink),-1px -1px 0 var(--ink),1px -1px 0 var(--ink),-1px 1px 0 var(--ink);opacity:0;transition:opacity .9s;will-change:transform}
#fly .flab.on{opacity:1} #fly .flab i{display:inline-block;width:9px;height:9px;margin-right:6px;border:2px solid var(--ink);transform:rotate(45deg);background:var(--ore)}
#fly .flab.fst{font-family:var(--display);font-weight:400;font-size:20px;letter-spacing:.04em;padding:2px 10px 4px;background:rgba(14,13,20,.82);border:3px solid var(--ink);box-shadow:3px 3px 0 var(--ink);text-shadow:none}
#fly .flab.fst small{display:block;font-family:var(--cond);font-weight:700;font-size:11px;letter-spacing:.2em;color:var(--muted)}
#fly .flab.fst.fyou{color:var(--yel)} #fly .flab.fst.ffoe{color:var(--teal)} #fly .flab.fmk{font-size:15px;color:var(--yel)} #fly .flab.fmk i{background:var(--yel)}
#fly .fwipe{position:absolute;inset:0;background:#07060a;opacity:0;transition:opacity .25s}
#fly .fwipe.on{opacity:1;transition:none}
#hud.flyhud #hudMain>*:not(#cross):not(#hitm):not(#streak){display:none!important}
#hud.flyhud #anchors>.hb,#hud.flyhud #anchors>.st,#hud.flyhud #anchors>.lab,#hud.flyhud #lost,#hud.flyhud #tcard,#hud.flyhud #jump,#hud.flyhud #cmdUI{display:none!important}
`;

/** Whether a label box sits below its spot (its leader line then leaves from the box's top). */
const oyBelow = (box: number[], sy: number) => box[1] > sy;

// ---------------------------------------------------------------- the player
export interface FlyOpts {
  /** The player's side and the other side, as teams. */ P: number; E: number;
  /** Fewer bodies, for the Low picture setting. */ low?: boolean;
  /** Start on the last shot (a map already watched, or a skip): no battle is put on the map. */ last?: boolean;
  /** Called when the last shot is far enough along for the map card. */ onCard?: () => void;
  /** Called when a key or click asks to skip, so the menu can build a clean world for the last shot. */ onSkip?: () => void;
  /** Only a picture is wanted (the map picker's cards): no music, no words on screen. */ pic?: boolean;
  /** Part of the screen the map card covers on the last shot, as fractions of the width and height. */ inset?: () => [number, number];
}
export class Flyover {
  g: Game | null = null; o: FlyOpts | null = null; c: Cast | null = null;
  /** The intro's clock in seconds, and the steps it has taken. */ t = 0; private k = 0; private acc = 0; private seed = 1;
  /** Tests and picture tools step the intro by hand: real time then moves nothing. */ held = false;
  mode: 'air' | 'fp' | 'fall' | 'map' = 'air'; posed: Pose | null = null; private done = new Set<string>();
  private pipe0: any = null; private ui: HTMLElement | null = null; private title: { polys: number[][][]; at: number; w: number; h: number; n: number } | null = null;
  private eyeAt: { p: V; q: THREE.Quaternion; f: number } | null = null; private fallP: { p: V; q: THREE.Quaternion } | null = null; private mapFrom: { p: V; l: V; f: number } | null = null;
  private last: Unit | null = null; private killer: Unit | null = null; private winP: { p: V; l: V } | null = null; private arr: V | null = null; private userT = -9; private userFire = false; private drainT = 0; private az0 = 0; private D = 400; private watch = 0; private vp = new THREE.Matrix4(); private vpOk = false; private rollNow = 0;
  private labels: { polys: number[][][]; w: number; h: number; sub: string; p: V; pri: number; col: string; px: number }[] = []; private winTxt: { polys: number[][][]; w: number; h: number } | null = null; private cardShown = false; private camP = V3(); private camL = V3(); private camF = 50;
  /** The sky's clock runs this far ahead of the film's, so that on Switchback a lightning flash lands on the cut into the descent. */ tOff = 0;
  get on() { return !!this.g; }

  /** Takes over a Game the menu built (in its 'menu' phase) and plays the intro on it. */
  start(g: Game, o: FlyOpts) {
    this.stop(); this.g = g; this.o = o; this.t = 0; this.k = 0; this.acc = 0; this.done.clear(); this.drainT = 0; this.fallP = null; this.mapFrom = null; this.last = null; this.eyeAt = null; this.az0 = 0; this.posed = null; this.killer = null; this.winP = null; this.pois = null; this.edge = null; this.arr = null; this.userT = -9; this.userFire = false; this.cardShown = false; this.vpOk = false; this.rollNow = 0; this.dodge = 0; this.nYaw = null;
    PLAIN = this.plain; this.seed = hash(MAP.code ?? 0, SIDE.home, SIDE.out, o.low ? 1 : 0, 4471);
    g.phase = 'cut'; g.cutSim = true; g.cutSat = 1; g.human = g.human.map(() => false); g.introT = 0; g.myTeam = o.P; g.quiet = false;
    this.pipe0 = g.pipe; g.pipe = new FlyPipe(g.pipe as Pipeline, this) as any;
    // The game's own step and draw are taken over: this file decides when the world moves (fixed steps on its own dice) and draws once per frame.
    (g as any).update = (dt: number) => this.frame(dt);
    (g as any).vol = (p: THREE.Vector3) => this.vol(p);
    // The outcome is fixed by how hard each side is hit: the side whose body is ridden first takes more, the winners much less.
    (g as any).damage = (t: Unit | Building, amt: number, from: Unit | Building | null, crit = false) => Game.prototype.damage.call(g, t, this.cap(t, amt * this.takes(t)), from, crit);
    if (o.last) { this.c = null; this.k = Math.round(INTRO.end / INTRO.step); this.t = INTRO.end; g.me = null; this.mode = 'map'; this.mapFrom = null; this.done.add('end'); }
    else { this.warm(g, [o.P, o.E]);
      g.time = 0; resetAbilityClock(g); resetIronClock(g); resetShowClock(g);   // every film starts on the same clock, after the warm-up's step
      const real = Math.random; Math.random = stream(this.seed ^ 0x7a11); try { this.c = stage(g, o.P, o.E, !!o.low, this.seed); } finally { Math.random = real; }
      // Bodies build some of their parts the first time they are posed (an Ironhold Depot's lid); pose once here, off the film's dice, so no step pays for it.
      offDice(() => { const nr = g.noRender; g.noRender = false; try { g.poseUnits(0); } finally { g.noRender = nr; } }); this.mode = 'air'; }
    g.wxSalt = (MAP.code ?? 0) + 7;   // the weather too is the same every time
    // The storm's flashes come on the sky's own clock (gfx.ts setSky: one chance every 8 s, at a hashed moment): find the first and set
    // the clock so it strikes on the cut at 6 s.
    this.tOff = 0; if ((MAP as any).theme === 'storm' && !o.last) { const h = (a: number) => { const v = Math.sin(a * 127.1 + 31.7) * 43758.5453; return v - Math.floor(v); };
      for (let n = 1; n < 40; n++) if (h(n) < .7) { this.tOff = n * 8 + h(n + .5) * 6.5 - INTRO.shots[1]; break; } }
    g.dustT = 0; g.thudT = 0;   // the menu leaves its dust and thud clocks part-run
    // The game's effect pools (puffs, tracers, chunks, scorch...) hand out their first free slot and roll its dice only when one is free,
    // so slots the menu or the last film left busy would change the rolls: every slot starts free.
    // The hit effects' fallen bodies and loose pieces are not pools: they are let go of, not cleared slot by slot.
    { const fx = g.fx as any; for (const b of fx.bodies || []) if (b.obj) g.scene.remove(b.obj); for (const q of fx.pieces || []) g.scene.remove(q.o); if (fx.bodies) fx.bodies.length = 0; if (fx.pieces) fx.pieces.length = 0; }
    for (const v of [...Object.values(g), ...Object.values(g.fx)]) if (Array.isArray(v) && v !== (g.fx as any).bodies && v !== (g.fx as any).pieces && v.length && v[0] && typeof v[0] === 'object' && ((v[0] as any).m?.isObject3D || (v[0] as any).g?.isObject3D || (v[0] as any).obj?.isObject3D) && typeof (v[0] as any).t === 'number')
      for (const e of v as any[]) { e.t = 0; (e.m || e.g || e.obj).visible = false; if ('rest' in e) e.rest = false; if ('u' in e) e.u = null; }
    // The hit effects roll the real Math.random (src/hitfx.ts keeps its own), and they fill the same puff and chip pools as the world, whose
    // rolls happen only when a slot is free. While the film runs the hit effects get pools of their own, the back part of each (split()).
    this.split(g, true);
    // Scorch marks: the game's are ink-black stars laid flat at a fixed height. In the film they are a soft burnt brown laid on the ground.
    this.scorch0 = g.scorch.map(e => e.m.material as THREE.Material); for (const e of g.scorch) e.m.material = SOFT_SCORCH;
    if (!o.pic) { this.buildUi(); this.listen(true); this.exNow = tuneOf().expo; this.expose(this.exNow); } soundOffDice(true, [g.fx, g.hud]);
    if (this.watch) clearInterval(this.watch);
    this.watch = setInterval(() => { const w = (window as any).__ore?.game; if (this.g && w && w !== this.g) this.stop(); }, 300) as any;
  }
  /** Builds, once per page, every body and building the two sides can show, so no art is built for the first time while the intro runs
   *  (building art throws Math.random, and the first run after a page load would then not be the same as the next). */
  private warmed = new Set<string>();
  private warm(g: Game, teams: number[]) {
    const kinds = Object.keys(UNIT) as Kind[], blds = Object.keys(BLD) as BKind[];
    offDice(() => { for (const team of teams) { const f = fac(team), key = f + ':' + (team > 2 ? 'm' : ''); if (this.warmed.has(key)) continue; this.warmed.add(key);
      const was = ids.next;
      const us: Unit[] = [], bs: Building[] = [], [wx, wz] = MAP.mid || [0, 0];
      for (const k of kinds) if ((UNIT[k].team ?? 0) === f) { try { us.push(g.spawn(k, team, wx, wz)); } catch { /* a kind that cannot stand alone */ } }
      for (const k of blds) if (FACTION[f].builds.includes(k) || FACTION[f].hq === k) { try { bs.push(g.addBuilding(k, team, wx + 30, wz, true)); } catch { } }
      // One still tick with them standing, so the parts a side's buildings grow when they are first posed are built too.
      { const nr = g.noRender, t0 = g.time, p0 = g.pipe.time; g.noRender = false; const render = g.render; (g as any).render = () => {}; try { Game.prototype.update.call(g, INTRO.step); } catch { } finally { g.noRender = nr; delete (g as any).render; g.time = t0; g.pipe.time = p0; } }
      for (const u of g.units) if (u.id >= was && u.alive) gone(g, u); for (const b of g.buildings) if (b.id >= was && b.alive) goneB(g, b);   // with whatever they made in that step
      g.units = g.units.filter(u => u.alive); g.buildings = g.buildings.filter(b => b.alive); ids.next = was; } });
  }
  /** Puts everything back: the game's own step, draw and pipeline, the HUD, and the words on screen. Safe to call twice. */
  private pools: { puffs: any[]; bits: any[] } | null = null; private scorch0: THREE.Material[] | null = null; private crat0 = new Set<THREE.Mesh>();
  private split(g: Game, on: boolean) {
    const SHOW = ['puff', 'debris', 'chunk', 'shove', 'updateChunks'] as const;
    if (!on) { if (this.pools) { g.puffs = this.pools.puffs; g.bits = this.pools.bits; (g.fx as any).g = g; for (const k of SHOW) delete (g as any)[k]; } this.pools = null; return; }
    if (this.pools) return;
    const P = this.pools = { puffs: g.puffs, bits: g.bits }, cut = (a: any[]) => Math.floor(a.length * .6);
    g.puffs = P.puffs.slice(0, cut(P.puffs)); g.bits = P.bits.slice(0, cut(P.bits));
    const own = Object.create(g); own.puffs = P.puffs.slice(cut(P.puffs)); own.bits = P.bits.slice(cut(P.bits)); (g.fx as any).g = own;
    // Dust, chips and rubble only show: they roll the world's dice and put them back (offDice), so a corpse crumbling on the hit effects'
    // own clock, or a pool slot being free, cannot move the fight.
    for (const k of SHOW) { const f = (Game.prototype as any)[k]; (g as any)[k] = function (this: Game, ...a: any[]) { return offDice(() => f.apply(this, a)); }; }
  }
  /** The hit effects' own pools move as the game moves its (Game.update). */
  private fxPools(dt: number) {
    const own = this.pools && (this.g!.fx as any).g; if (!own || own === this.g) return;
    for (const f of own.puffs) if (f.t > 0) { f.t -= dt; const k = 1 - f.t / f.life; f.m.position.addScaledVector(f.v, dt * 2.2); const s = f.s * (.4 + k) * (1 - k * k); f.m.scale.set(s, s, s); if (f.t <= 0) f.m.visible = false; }
    for (const f of own.bits) if (f.t > 0) { f.t -= dt; f.v.y -= 22 * dt; f.m.position.addScaledVector(f.v, dt); f.m.rotation.x += f.spin * dt; f.m.rotation.z += f.spin * .7 * dt; if (f.m.position.y < .08) { f.m.position.y = .08; f.v.y *= -.35; f.v.x *= .5; f.v.z *= .5; f.spin *= .4; } if (f.t < .3) f.m.scale.multiplyScalar(Math.max(0, 1 - dt * 6)); if (f.t <= 0) f.m.visible = false; }
  }
  /** A film-only lift of the shadows (a gamma below 1 on the game's picture) for a map whose look is too dark from up high. The
   *  map's own look, and every match played on it, are left as they are: this is a filter on the page's canvas while the film runs. */
  private exNow: number | undefined = undefined;
  private expose(gamma?: number) { const cv = document.getElementById('c') as HTMLCanvasElement | null; if (!cv) return;
    if (!gamma || gamma === 1) { if (cv.style.filter.includes('flyLift')) cv.style.filter = ''; return; }
    let f = document.getElementById('flyLiftSvg'); if (!f) { f = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as any; f!.id = 'flyLiftSvg'; f!.setAttribute('width', '0'); f!.setAttribute('height', '0'); f!.style.position = 'absolute'; document.body.appendChild(f!); }
    f!.innerHTML = `<filter id="flyLift" color-interpolation-filters="sRGB"><feComponentTransfer>${['R', 'G', 'B'].map(c => `<feFunc${c} type="gamma" amplitude="1" exponent="${gamma}" offset="0"/>`).join('')}</feComponentTransfer></filter>`;
    cv.style.filter = 'url(#flyLift)'; }
  stop() {
    this.expose(undefined);
    const g = this.g; if (this.watch) { clearInterval(this.watch); this.watch = 0; } this.listen(false);
    if (g) this.split(g, false);
    for (const b of this.crat0) b.material = M.scorch; this.crat0.clear(); if (g && this.scorch0) { g.scorch.forEach((e, i) => { e.m.material = this.scorch0![i] || e.m.material; }); this.scorch0 = null; }
    if (g) { delete (g as any).update; delete (g as any).vol; delete (g as any).damage; if (this.pipe0) g.pipe = this.pipe0; this.pipe0 = null; g.shot = null; g.cutSim = false; }
    const hud = document.getElementById('hud'); if (hud) hud.classList.remove('flyhud');
    soundOffDice(false); this.ui?.remove(); this.ui = null; this.labels = []; this.g = null; this.c = null; this.o = null; this.posed = null; this.title = null;
  }
  /** The story's wide shot (src/introgate.ts): the last shot of a map's intro on its own, the map from above with its labels, for about
   *  seven seconds, then `done`. Any key, click or touch ends it early. `clean` builds a fresh world for whatever comes next. */
  wide(g: Game, P: number, E: number, done: () => void, clean: () => void): boolean {
    this.start(g, { P, E, last: true });
    const menu = document.getElementById('menu'), was = menu ? menu.hidden : true; if (menu) menu.hidden = true;
    const t0 = performance.now(); let fin = false, iv = 0;
    const end = () => { if (fin) return; fin = true; clearInterval(iv); for (const k of ['keydown', 'mousedown', 'touchstart']) removeEventListener(k, cut, true);
      this.stop(); clean(); if (menu) menu.hidden = was; done(); };
    const cut = (e: Event) => { if (performance.now() - t0 < 350) return; e.preventDefault(); e.stopImmediatePropagation(); end(); };
    for (const k of ['keydown', 'mousedown', 'touchstart']) addEventListener(k, cut, true);
    iv = setInterval(() => { if (this.g !== g || this.t >= INTRO.end + WIDE) end(); }, 100) as any;
    this.wideOn = end; return true;
  }
  /** The story's record of which maps have shown their intro, and its wide shot (src/introgate.ts), for tests. */
  gate = GATE;
  /** Ends the story's wide shot now, if one is playing (for tests). */
  wideOn: (() => void) | null = null;
  /** Asks to jump to the last shot. The menu builds a clean world for it and starts again from there (see FlyOpts.onSkip). */
  skip() { if (!this.g || this.mode === 'map') return; const k = this.o?.onSkip; this.wipe(); if (k) k(); else { this.c = null; this.k = Math.round(INTRO.end / INTRO.step); this.t = INTRO.end; this.mode = 'map'; this.mapFrom = null; this.done.add('end'); } }
  /** Which shot a second falls in (0 to 7). */
  shotAt(t: number) { let i = 0; while (i < INTRO.shots.length - 1 && t >= INTRO.shots[i + 1]) i++; return i; }
  /** Steps the intro by hand, `n` fixed steps, and draws the last one if asked (tests and the picture tool). */
  step(n: number, draw = false) { const g = this.g; if (!g) return; for (let i = 0; i < n && this.g; i++) this.sub(); if (draw && this.g) { const nr = g.noRender; g.noRender = false; this.render(clamp(this.t - this.drawnT, INTRO.step, .25)); g.noRender = nr; } }
  /** Steps until the intro clock reaches `t`, drawing only at the end if asked. */
  to(t: number, draw = false) { const n = Math.max(0, Math.round((t - this.t) / INTRO.step)); this.step(n, draw); }

  // ---- one frame of real time
  private frame(dtReal: number) {
    const g = this.g; if (!g) return;
    if (!this.held) { this.acc += Math.min(dtReal, .2); let n = 0; while (this.acc >= INTRO.step && n < 6 && this.g) { this.sub(); this.acc -= INTRO.step; n++; } if (this.acc > INTRO.step) this.acc = 0; }
    if (this.g && !g.noRender) this.render(this.held ? clamp(this.t - this.drawnT, 0, .25) : dtReal);   // held: the picture moves on only as far as the intro has
  }
  /** One fixed step of the world, on dice of its own: the gfx world dice and Math.random are both seeded from this step's number. */
  private sub() {
    const g = this.g!, dt = INTRO.step, real = REAL_RANDOM = Math.random, nr = g.noRender, idw = ids.next; if (this.c) ids.next = this.c.idN; reseed(hash(this.seed, this.k)); Math.random = stream(hash(this.seed ^ 0x51ed, this.k)); this.k++; this.t = this.k * dt;
    try {
      g.noRender = false; this.events();
      const P = this.camP; setEar(P.x, P.z, Math.atan2(this.camL.x - P.x, this.camL.z - P.z));
      if (this.mode === 'fp' && g.me?.alive) this.drive(dt);
      for (const f of new Set([fac(SIDE.home), fac(SIDE.out)])) factionRule(f).fx?.(g, dt);
      const render = g.render; (g as any).render = () => {}; try { Game.prototype.update.call(g, dt); } finally { if ((g as any).render !== render) delete (g as any).render; }
      if (g.staticT > 0) g.staticT = 0;
      this.fxPools(dt);
      for (const e of g.scorch) if (e.t > 0) e.m.position.y = T.h(e.m.position.x, e.m.position.z) + .06;
      for (const c of g.craters) { const b = c.m.children[0] as THREE.Mesh | undefined; if (b && b.material === M.scorch) { b.material = SOFT_SCORCH; this.crat0.add(b); } }
      if (this.mode === 'fall') this.clearFall(); else if (this.mode === 'fp' && this.c && g.me === this.c.body1) this.clearAhead();
      if (this.g) this.pose();
    } finally { Math.random = real; g.noRender = nr; if (this.c) { this.c.idN = ids.next; ids.next = idw; } }
  }
  /** While the camera lies in the fallen body's eyes, anyone walking through that spot is eased aside (a step's worth), so the
   *  picture never cuts inside a passing body. In the step, not the draw, so drawing or not plays the same. */
  private clearFall() { const g = this.g!, P = this.fallPose().p, b1 = this.c?.body1;
    for (const u of g.units) { if (!u.alive || u === b1) continue; const dx = u.pos.x - P.x, dz = u.pos.z - P.z, d = Math.hypot(dx, dz), r = UNIT[u.kind].rad + .9; if (d >= r || P.y > u.pos.y + (u.alt || 0) + UNIT[u.kind].eye + 1) continue;
      const k = (r - d) / Math.max(d, .05), nx = d > .05 ? dx : 1, nz = d > .05 ? dz : 0; u.pos.x += nx * (d > .05 ? k : r); u.pos.z += nz * (d > .05 ? k : 0); u.obj.position.x = u.pos.x; u.obj.position.z = u.pos.z; } }
  /** While the camera rides the first body, its own side keeps out of the middle of its view: anyone of that side standing in a narrow
   *  cone ahead of it, within 9 m, steps aside (a little each step), so the fight ahead is seen past them, not through them. */
  private clearAhead() { const g = this.g!, me = g.me!, fx = Math.sin(g.yaw), fz = Math.cos(g.yaw);
    for (const u of g.units) { if (!u.alive || u === me || u.team !== me.team) continue; const dx = u.pos.x - me.pos.x, dz = u.pos.z - me.pos.z, a = dx * fx + dz * fz, l = dx * fz - dz * fx, r = UNIT[u.kind].rad;
      if (a <= 0 || a > 9) continue; const need = a * .55 + r + .4; if (Math.abs(l) >= need) continue; const sg = l >= 0 ? 1 : -1, k = Math.min(.12, need - Math.abs(l));
      u.pos.x += fz * sg * k; u.pos.z -= fx * sg * k; u.obj.position.x = u.pos.x; u.obj.position.z = u.pos.z; } }
  private drawnT = 0;
  private render(dt: number) {
    const g = this.g!; this.drawnT = this.t; this.pose(); g.shot = this.posed ? { pos: this.posed.p, look: this.posed.focus, fov: this.posed.fov } : null;
    if (this.mode === 'fp') { g.shot = null; }
    { const ex = tuneOf().expo; if (ex && ex !== 1) { const want = this.mode === 'fp' ? undefined : ex; if (want !== this.exNow) { this.exNow = want; this.expose(want); } } }
    // Smoke and fire puffs the flown camera would sit inside (a blast by the fallen body, say) are left out of this frame's picture: a
    // puff that close is a wall of flat colour, not smoke. Drawing only; the puffs live on as before.
    // The same for a blast's flash (the game's bursts), in first person too: the lens never sits inside one.
    { const P = this.posed ? this.posed.p : g.cam.position, own = (g.fx as any).g; for (const pool of [g.puffs, own && own !== g ? own.puffs : null]) if (pool) for (const f of pool as any[]) if (f.t > 0 && f.m.visible && f.m.position.distanceTo(P) < f.m.scale.x * 1.15 + 2.2) f.m.visible = false;
      for (const b of ((g as any).bursts || []) as any[]) if (b.t > 0 && b.g.visible && b.g.position.distanceTo(P) < (b.s || 1) * 1.4 + 2.5) b.g.visible = false; }
    const hud = document.getElementById('hud'); if (hud) { const fp = this.mode === 'fp'; hud.classList.toggle('flyhud', true); g.hud.show(fp); }
    Game.prototype.render.call(g, dt);
    if (!this.o!.pic && (this.c || this.mode === 'map')) { setTheme(fac(this.o!.P)); setMood(this.mode === 'map' ? (this.t < INTRO.card ? .55 : .3) : this.t > INTRO.fall ? 1 : .85); }
    this.paintUi();
  }

  // ---- the story's fixed seconds
  private once(id: string) { if (this.done.has(id)) return false; this.done.add(id); return true; }
  private events() {
    const g = this.g!, C = this.c, t = this.t; if (!C) { if (this.mode !== 'map') this.mode = 'map'; return; }
    const { body1: b1, body2: b2, eHQ: hq } = C;
    // Nobody the story needs dies before their second. The first body's health runs down on a schedule as the hits land (the red edge
    // on screen follows it); the crew at the headquarters is held above a floor.
    if (t < INTRO.death && b1.alive) { const want = b1.maxHp * (1 - .78 * smooth((t - INTRO.shots[3]) / (INTRO.death - INTRO.shots[3]))); b1.hp = clamp(b1.hp, want - b1.maxHp * .04, want); b1.hp = Math.max(b1.hp, b1.maxHp * .12); }
    for (const u of C.van) if (u.alive) u.hp = Math.max(u.hp, u.maxHp * .45);
    // The body the camera drops into is out of the picture for the last moment of the drop, so the lens never passes through its head.
    if (t >= INTRO.snap1 - .3 && t < INTRO.snap1 && this.once('hide1')) this.hideBody(b1, true);
    if (t >= INTRO.snap2 - .3 && t < INTRO.snap2 && this.once('hide2') && b2.alive) this.hideBody(b2, true);
    if (t >= INTRO.snap1 && this.once('snap1') && b1.alive) { this.hideBody(b1, false); g.myTeam = C.E; g.seenKinds.add(b1.kind); g.possess(b1, true); g.pitch = -.04; this.mode = 'fp'; g.pipe.flash = 1; try { sfx.jump(); } catch { /* no sound */ } this.tag(b1); }
    // Bodies on the player's side pick out the one the camera rides, so hits land on it.
    if (t >= 13 && t < INTRO.death && b1.alive && Math.floor(t * 2) !== Math.floor((t - INTRO.step) * 2)) { const near = C.armyP.filter(u => u.alive && isFighter(u)).sort((a, b) => a.pos.distanceTo(b1.pos) - b.pos.distanceTo(b1.pos)).slice(0, 3); for (const u of near) if (u.pos.distanceTo(b1.pos) < 30) u.target = b1; }
    // Its own side falls around it: three of the fighters beside it, in its view, each to the nearest of the player's side.
    for (const [i, at] of [14.7, 15.9, 17.1].entries()) if (t >= at && this.once('drop' + i) && b1.alive) {
      const yaw = g.me === b1 ? g.yaw : b1.yaw, ang = (u: Unit) => Math.abs(angDiff(yaw, Math.atan2(u.pos.x - b1.pos.x, u.pos.z - b1.pos.z))),
        // in view but a few strides off and off the middle of it, so its going down is seen beside the body and its blast is not in the lens
        cost = (u: Unit) => Math.abs(u.pos.distanceTo(b1.pos) - 9) + Math.abs(ang(u) - .45) * 6, pick = C.armyE.filter(u => u.alive && u !== b1 && u.pos.distanceTo(b1.pos) > 5.5 && u.pos.distanceTo(b1.pos) < 15 && ang(u) < .8).sort((a, b) => cost(a) - cost(b))[0];
      if (pick) { const k = C.armyP.filter(u => u.alive).sort((a, b) => a.pos.distanceTo(pick.pos) - b.pos.distanceTo(pick.pos))[0] || null; if (k) g.tracer(V3(k.pos.x, k.pos.y + UNIT[k.kind].bodyY + .3, k.pos.z), V3(pick.pos.x, pick.pos.y + UNIT[pick.kind].bodyY, pick.pos.z)); g.damage(pick, pick.hp + pick.shield + 5000, k); if (pick.alive) g.killUnit(pick, k); }
    }
    // The one who kills it is picked a second early, in its view, and it turns to face them: the killer is in frame when the last hit lands.
    if (t >= INTRO.death - 1.1 && this.once('killer') && b1.alive) { const e = eyeOf(b1, 0); this.killer = C.armyP.filter(u => u.alive && u.pos.distanceTo(b1.pos) < 45 && lineClear(g, e.p, V3(u.pos.x, u.pos.y + UNIT[u.kind].bodyY, u.pos.z))).sort((a, b) => Math.abs(angDiff(g.yaw, Math.atan2(a.pos.x - b1.pos.x, a.pos.z - b1.pos.z))) * 20 + a.pos.distanceTo(b1.pos) - Math.abs(angDiff(g.yaw, Math.atan2(b.pos.x - b1.pos.x, b.pos.z - b1.pos.z))) * 20 - b.pos.distanceTo(b1.pos))[0] || null; if (this.killer) { this.killer.target = b1; } }
    if (t >= INTRO.death - .4 && this.once('push')) for (const u of C.armyP) if (u.alive) u.order = { type: 'amove', x: C.eHQ.pos.x, z: C.eHQ.pos.z } as any;
    if (t >= INTRO.retreat && this.once('retreat')) for (const u of C.armyE) if (u.alive && u !== b1) { u.target = null; u.order = { type: 'amove', x: hq.pos.x + C.perp.x * (u.id % 5 - 2) * 3, z: hq.pos.z + C.perp.z * (u.id % 5 - 2) * 3, pass: true } as any; }
    if (t >= INTRO.death && this.once('death')) {
      const e0 = eyeOf(b1, g.pitch); g.me = null;   // the body is let go of first, so the game's own death splash for a player does not fill the frame
      if (b1.alive) { const k = this.killer?.alive ? this.killer : C.armyP.filter(u => u.alive).sort((a, b) => a.pos.distanceTo(b1.pos) - b.pos.distanceTo(b1.pos))[0] || null;
        if (k) g.tracer(V3(k.pos.x, k.pos.y + UNIT[k.kind].bodyY + .3, k.pos.z), V3(b1.pos.x, b1.pos.y + UNIT[b1.kind].eye - .3, b1.pos.z)); g.damage(b1, b1.hp + b1.shield + 5000, k); if (b1.alive) g.killUnit(b1, k); }
      this.fallP = { p: e0.p, q: e0.q }; g.staticT = 0; g.myTeam = C.P; this.hideBody(b1, true); this.mode = 'fall'; this.untag(); this.keysUp();
    }
    if (t >= INTRO.lift && this.once('lift')) { this.mode = 'air'; this.fallP = this.fallPose(); try { sfx.zoom(true); } catch { /* no sound */ } }
    if (t >= INTRO.lift + .85 && this.once('show1')) this.hideBody(b1, false);
    // The siege: the crew at the headquarters goes at it from where it stands, and it comes down on a schedule whoever does the damage.
    if (t >= INTRO.siege && this.once('siege')) for (const u of C.van) if (u.alive && u !== g.me) { u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; u.target = hq; }
    if (hq.alive && t < INTRO.fall) { const want = C.H0 * (t < INTRO.siege ? .45 : .45 - .39 * smooth((t - INTRO.siege) / (INTRO.fall - INTRO.siege - .3)));
      if (hq.hp > want + C.H0 * .03 && t >= this.drainT && t >= INTRO.siege) { this.drainT = t + .5; const src = C.van.find(u => u.alive) || null; g.damage(hq, hq.hp - want, src); }
      if (hq.hp < want - C.H0 * .03) hq.hp = want - C.H0 * .03; hq.hp = Math.max(hq.hp, 2); }
    if (t >= INTRO.snap2 - 1.6 && t < INTRO.snap2 && b2.alive) { b2.target = null; b2.order = { type: 'guard', x: b2.pos.x, z: b2.pos.z }; b2.yaw = Math.atan2(hq.pos.x - b2.pos.x, hq.pos.z - b2.pos.z); }
    if (t >= INTRO.snap2 && this.once('snap2') && b2.alive) { this.hideBody(b2, false); g.myTeam = C.P; g.seenKinds.add(b2.kind); g.possess(b2, true); g.pitch = .06; this.mode = 'fp'; g.pipe.flash = 1; try { sfx.jump(); } catch { /* no sound */ } this.tag(b2); }
    if (b2.alive) b2.hp = Math.max(b2.hp, b2.maxHp * .5);
    if (t >= INTRO.fall && this.once('fall') && hq.alive) { g.fallA = Math.atan2(hq.pos.x - b2.pos.x, hq.pos.z - b2.pos.z); g.damage(hq, hq.hp + 5000, g.me || b2); if (hq.alive) g.killBuilding(hq); }
    // The crew lowers its guns and stands to watch it burn.
    if (t >= INTRO.fall + .2 && this.once('cheer')) for (const u of C.van) if (u.alive) { u.target = null; u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; u.cd = 9; }
    if (t > INTRO.fall + .2) for (const u of C.van) if (u.alive) { u.target = null; u.cd = Math.max(u.cd, 1); }
    if (t >= INTRO.sting && this.once('sting')) try { sfx.win(); } catch { /* no sound */ }
    // Out of the second body's eyes, back over its shoulder onto the wreck (keys(), 7b): the body is shown again as the camera leaves it.
    if (t >= INTRO.win && this.once('win')) { const me = g.me; if (me) { const e = eyeOf(me, g.pitch); this.winP = { p: e.p, l: e.p.clone().addScaledVector(e.fwd, 12) }; this.last = me; this.hideBody(me, true); } else this.winP = { p: this.camP.clone(), l: this.camL.clone() };
      g.me = null; g.myTeam = C.P; this.mode = 'air'; this.untag(); this.keysUp(); }
    if (t >= INTRO.win + .55 && this.once('show2') && this.last) this.hideBody(this.last, false);
    if (t >= INTRO.end && this.once('end')) { this.mapFrom = { p: this.camP.clone(), l: this.camL.clone(), f: this.camF }; g.me = null; this.mode = 'map'; try { sfx.zoom(true); } catch { /* no sound */ } this.untag(); }
  }
  /** Takes a body out of the picture (or puts it back): plainly hidden, not moved to the first-person layer, which some passes still draw. */
  /** Hides a body from the picture (or shows it again). The game's own draw and its sight rules set every body's visibility afresh
   *  each frame, so a hidden body is put on the layer the game keeps for the body being ridden: out of the picture, its shadow kept. */
  private hideBody(u: Unit, hide: boolean) { this.g!.bodyLayer(u, hide); u.obj.visible = !hide; }
  private keysUp() { const K = this.g?.keys as Set<string> | undefined; if (K) for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) K.delete(k); }
  /** First person on autopilot: turns toward the nearest foe (the headquarters, for the second body) and fires in bursts. Moving the mouse
   *  or holding the button hands the body to the player for as long as they keep at it. */
  private drive(dt: number) {
    const g = this.g!, me = g.me!, C = this.c!, mine = this.t - this.userT < 1.4;
    if (mine) { g.lmb = this.userFire; g.updatePlayer(dt, g.pressed); return; }
    let aim: V | null = null, d = 1e9; const K = g.keys as Set<string>;
    // The second body keeps its eyes on the headquarters, and still on it as it comes down (the fall is the shot), holding fire then.
    if (me === C.body2 && (C.eHQ.alive || this.t < INTRO.win)) { const b = C.eHQ; aim = V3(b.pos.x, b.pos.y + Math.min(b.h * .5, 4) * (b.alive ? 1 : .5), b.pos.z); d = g.distToBox(b, me.pos.x, me.pos.z); }
    else if (me === C.body1 && this.killer?.alive && this.t >= INTRO.death - 1.1) { const u = this.killer; aim = V3(u.pos.x, u.pos.y + UNIT[u.kind].bodyY, u.pos.z); }
    else { const eye = V3(me.pos.x, me.pos.y + UNIT[me.kind].eye, me.pos.z);
      for (const u of g.units) { if (!u.alive || !isEnemy(u.team, me.team) || u.inside) continue; const dd = u.pos.distanceTo(me.pos), off = Math.abs(angDiff(g.yaw, Math.atan2(u.pos.x - me.pos.x, u.pos.z - me.pos.z))); const sc = dd + off * 14; if (dd < 46 && sc < d) { const p = V3(u.pos.x, u.pos.y + UNIT[u.kind].bodyY, u.pos.z); if (!lineClear(g, eye, p)) continue; d = sc; aim = p; } } }
    // The first body moves up with its line and strafes as it fires: forward over the open ground, side to side in bursts.
    if (me === C.body1) { const t = this.t, fw = t > 13.2 && t < 15.6 || (t > 16.4 && t < 17.0), sd = Math.floor((t - 13) / .9) % 2 ? 'KeyA' : 'KeyD';
      // Once its line falls back it gives ground too, so the last of the fight is seen at a few strides, not nose to nose.
      let near = 1e9; for (const u of C.armyP) if (u.alive) near = Math.min(near, u.pos.distanceTo(me.pos));
      for (const k of ['KeyW', 'KeyA', 'KeyD', 'KeyS']) K.delete(k); if (fw && near > 11) K.add('KeyW'); if (t > INTRO.retreat && near < 9) K.add('KeyS'); if (t > 13.6 && t < INTRO.death - 1.2) K.add(sd); }
    if (aim) {
      const eye = UNIT[me.kind].eye + me.pos.y, wy = Math.atan2(aim.x - me.pos.x, aim.z - me.pos.z), wp = Math.atan2(aim.y - eye, Math.hypot(aim.x - me.pos.x, aim.z - me.pos.z)), dy = angDiff(g.yaw, wy), dp = wp - g.pitch;
      g.yaw += clamp(dy * Math.min(1, dt * 5), -2.4 * dt, 2.4 * dt); g.pitch += clamp(dp * Math.min(1, dt * 5), -1.5 * dt, 1.5 * dt);
      const burst = (this.t * 1.1) % 1.6 < 1.15; g.lmb = Math.abs(dy) < .14 && burst && !(me === C.body2 && !C.eHQ.alive);
    } else g.lmb = false;
    g.mdx = g.mdy = 0; g.updatePlayer(dt, g.pressed);
  }
  /** Sound is heard from the camera, and from high up the battle is quieter. */
  private vol(p: THREE.Vector3) { heardAt(p.x, p.z); const c = this.camP, up = Math.max(0, c.y - T.h(c.x, c.z) - 6), d = Math.hypot(p.x - c.x, p.z - c.z) + up * .55; return Math.max(0, 1 - d / 120) ** 2; }
  /** No hit takes a body the story still needs below a sliver of health before its second (the scripted blows are big enough to pass). */
  private cap(t: Unit | Building, amt: number) { const C = this.c; if (!C || amt > 4000) return amt; if (t === C.eHQ) return this.t < INTRO.fall ? Math.max(0, Math.min(amt, t.hp - C.H0 * .04)) : amt; if (!C.all.has(t as Unit)) return amt; const u = t as Unit, keep = u === C.body1 && this.t < INTRO.death ? .06 : (u === C.body2 || C.van.includes(u)) ? .4 : -1;
    return keep < 0 ? amt : Math.max(0, Math.min(amt, u.hp + u.shield - u.maxHp * keep)); }
  /** How much of a hit lands, by whose it is: only the staged armies are touched, and only before the last shot. */
  private takes(t: Unit | Building) { const C = this.c; if (!C || !('kind' in t) || !C.all.has(t as Unit)) return 1; return t.team === C.P ? DIAL.pTake : DIAL.eTake; }
  shakeK() { return this.g ? Math.min(.35, this.g.shake * .05) : 0; }
  private vc = new THREE.PerspectiveCamera();
  /** The view the posed camera gives (for the labels and for the test), the same sums the picture pipeline does. */
  private viewOf(P: Pose) { const c = this.vc, g = this.g!, w = g.pipe.w || 16, h = g.pipe.h || 9; c.aspect = w / h; c.position.copy(P.p); c.quaternion.copy(P.q); c.fov = P.fov; c.near = P.near; c.far = g.cam.far;
    if (P.off) c.setViewOffset(w, h, P.off[0] * w, P.off[1] * h, w, h); else c.clearViewOffset(); c.updateProjectionMatrix(); c.updateMatrixWorld(); this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.vpOk = true; }
  drew(cam: THREE.Camera) { this.vp.multiplyMatrices((cam as THREE.PerspectiveCamera).projectionMatrix, cam.matrixWorldInverse); this.vpOk = true; }

  // ---- the camera, shot by shot
  private fallPose(): { p: V; q: THREE.Quaternion } {
    const b1 = this.c!.body1, o = b1.obj, st = UNIT[b1.kind]; o.updateMatrixWorld(true);
    const p = V3(0, st.eye * .92, .12).applyMatrix4(o.matrixWorld), q = o.getWorldQuaternion(new THREE.Quaternion()).multiply(TQ.setFromEuler(TMPE.set(-(this.fallP ? 0 : 0), Math.PI, 0)));
    const f0 = this.fallP; if (f0) { const k = smooth((this.t - INTRO.death) / .22); q.slerpQuaternions(f0.q, q, k); p.lerpVectors(f0.p, p, k); }
    p.y = Math.max(p.y, T.h(p.x, p.z) + .25); return { p, q };
  }
  /** The keys of whichever flown stretch the clock is in. Keys that follow a body are worked out again every frame. */
  private keys(): Key[] {
    const C = this.c!, t = this.t, tu = C.tune, F = C.F, uP = C.uP, M = MAP.mid!, R = MAP.rad!, y0 = (x: number, z: number) => T.h(x, z), up = (v: V, h: number) => v.setY(y0(v.x, v.z) + h);
    const at = (base: V, along: number, across: number, h: number) => up(V3(base.x + uP.x * along + C.perp.x * across, 0, base.z + uP.z * along + C.perp.z * across), h);
    if (t < INTRO.snap1 + .01) {
      const b1 = C.body1, e = this.eyeAt || eyeOf(b1, -.04), fwd = V3(0, 0, -1).applyQuaternion(e.q), fh = V3(fwd.x, 0, fwd.z).normalize();
      const ov = tu.over || [9, 6];
      // Behind the body, or as near behind it as there is room: the first bearing (found once as the dive starts down, then kept) where both keys and the lines between
      // them, the dive's last point and the eyes are clear of trunks, rock and buildings.
      if (this.nYaw === null && t >= 8) { this.nYaw = 0; const g = this.g!, ok = (q: V) => !solidAt(g, q.x, q.z, q.y, 1.2) && meshNear(g, q, 1.2) >= 1 && q.y > y0(q.x, q.z) + .8;
        for (const a of [0, .3, -.3, .6, -.6, .9, -.9, 1.2, -1.2]) { const c = Math.cos(a), sn = Math.sin(a), d = V3(fh.x * c - fh.z * sn, 0, fh.x * sn + fh.z * c), bq = e.p.clone().addScaledVector(d, -13).setY(e.p.y + ov[1]), nq = e.p.clone().addScaledVector(d, -26).setY(e.p.y + ov[0]);
          const t0 = C.lm.thru[C.lm.thru.length - 1]; let good = true; for (let k = 0; k <= 12 && good; k++) good = ok(nq.clone().lerp(bq, k / 12)) && ok(bq.clone().lerp(e.p, k / 16)) && (!t0 || ok(t0.clone().lerp(nq, k / 12)));
          if (good) { this.nYaw = a; break; } } }
      const yc = Math.cos(this.nYaw ?? 0), ys = Math.sin(this.nYaw ?? 0), bh = V3(fh.x * yc - fh.z * ys, 0, fh.x * ys + fh.z * yc), behind = e.p.clone().addScaledVector(bh, -13).setY(e.p.y + ov[1]), near = e.p.clone().addScaledVector(bh, -26).setY(e.p.y + ov[0]);
      const end: Key[] = [{ t: 11.45, p: behind, l: e.p.clone().addScaledVector(fwd, 10), f: 70 }, { t: INTRO.snap1, p: e.p, l: e.p.clone().addScaledVector(fwd, 10), f: 76, rest: true }];
      const lm = C.lm, th = lm.thru, war = F.clone().setY(F.y + 3);
      // 1. The arrival, low and tilted up so the sky, the light and the weather fill the top of the frame and the fight is flashes and
      //    smoke in the middle distance; then a climb or a bank into the dive. Each map comes in its own way.
      let arrive: Key[];
      if (lm.kind === 'arch') {
        // Needle's Eye, out of the low sun: the camera comes in from the sun's side along the canyon floor, the light behind it.
        // The start is the first spot near the sun's bearing with a clear view of the fight over the canyon floor (found once, kept).
        if (!this.arr) { const sun = V3(SUNDIR.x, 0, SUNDIR.z); if (sun.lengthSq() < 1e-4) sun.copy(uP).negate(); sun.normalize(); const a0 = Math.atan2(sun.x, sun.z); let pick: V | null = null;
          for (const da of [0, .2, -.2, .4, -.4, .6, -.6, .85, -.85, 1.1, -1.1]) { for (const d of [175, 150, 125, 200]) { for (const h of [8, 13, 19]) { const q = up(F.clone().add(V3(Math.sin(a0 + da) * d, 0, Math.cos(a0 + da) * d)), h);
            if (Math.hypot(q.x - M[0], q.z - M[1]) > R * 1.15 || solidAt(this.g!, q.x, q.z, q.y, 3)) continue; if (lineClear(this.g!, q, war.clone().setY(war.y + 2))) { pick = q; break; } } if (pick) break; } if (pick) break; }
          this.arr = pick || up(F.clone().addScaledVector(sun, 150), 30); }
        const p0 = this.arr.clone(), p1 = up(p0.clone().lerp(th[0], .45), 0); p1.y = Math.max(p1.y, y0(p1.x, p1.z) + 34);
        arrive = [{ t: 0, p: p0, l: war.clone().setY(war.y + 22), f: 42 }, { t: 3.4, p: p1, l: war.clone().setY(war.y + 6), f: 46 }];
      } else if (lm.kind === 'bridge') {
        // Switchback, down through the rain under the cloud lid: high in the murk, falling toward the channel, lightning on the cut.
        const aw = th[0].clone().sub(th[2]).setY(0).normalize(), p0 = up(th[0].clone().addScaledVector(aw, 150).addScaledVector(V3(-aw.z, 0, aw.x), 30), 52);
        arrive = [{ t: 0, p: p0, l: war.clone().setY(war.y + 30), f: 44 }, { t: 3.4, p: up(p0.clone().lerp(th[0], .55), 30), l: war.clone().setY(war.y + 8), f: 46 }];
      } else if (lm.kind === 'furnace') {
        // The Slagworks at dusk: high over the works from beyond the lava channel, the furnace and its stacks against the last light,
        // then down toward the channel. The start is the first one with a clear line to the furnace's top.
        if (!this.arr) { const C = lm.p, out = th[0].clone().sub(C).setY(0).normalize(), a0 = Math.atan2(out.x, out.z), top = C.clone().setY(C.y + 30); let pick: V | null = null;
          for (const da of [0, .25, -.25, .5, -.5, .8, -.8]) { for (const h of [44, 52, 36]) { const q = up(th[0].clone().add(V3(Math.sin(a0 + da) * 150, 0, Math.cos(a0 + da) * 150)), h);
            if (Math.hypot(q.x - M[0], q.z - M[1]) > R * 1.15 || solidAt(this.g!, q.x, q.z, q.y, 3)) continue; if (lineClear(this.g!, q, top)) { pick = q; break; } } if (pick) break; }
          this.arr = pick || up(th[0].clone().addScaledVector(out, 150), 44); }
        const p0 = this.arr.clone(), p1 = up(p0.clone().lerp(th[0], .55), 30), top = lm.p.clone().setY(lm.p.y + 26);
        arrive = [{ t: 0, p: p0, l: top, f: 44 }, { t: 3.4, p: p1, l: top.clone().lerp(lm.far || war, .4).setY(top.y - 12), f: 48 }];
      } else if (lm.kind === 'ring' || lm.kind === 'mark') {
        // Glass Flats, skimming the salt: two metres up, the pillar ring standing on the horizon ahead.
        const p0 = up(th[0].clone().addScaledVector(uP, -170), 2.6), ring = lm.p.clone().setY(lm.p.y + 12);
        arrive = [{ t: 0, p: p0, l: ring, f: 40 }, { t: 3.6, p: up(p0.clone().lerp(th[0], .55), 3.2), l: ring.clone().setY(ring.y - 3), f: 44 }];
      } else {
        const sw = tu.swing ?? -.3, cs = Math.cos(sw), sn = Math.sin(sw), dir = V3(uP.x * cs - uP.z * sn, 0, uP.x * sn + uP.z * cs), mid = V3(M[0], 0, M[1]);
        return [{ t: 0, p: up(F.clone().addScaledVector(dir, -R * .8), 10), l: war.clone().setY(war.y + 20), f: 42 }, { t: 6, p: up(F.clone().addScaledVector(dir, -R * .4), 40), l: F.clone(), f: 46 },
          { t: 8.6, p: at(F, -40, 12, tu.pass ?? 30), l: F.clone().lerp(mid, .1), f: 54 }, { t: 10.4, p: near, l: e.p.clone(), f: 62 }, ...end];
      }
      // 2. The descent, through the landmark at eye-catching range, out onto the first body's back.
      const dv: Key[] = [], ts = th.length === 5 ? [6, 8.3, 9.1, 9.8, 10.5] : [6, 8.5, 9.4];
      for (let i = 0; i < th.length; i++) dv.push({ t: ts[i], p: th[i].clone(), l: lm.look && i < th.length - 1 ? lm.look[i].clone() : i < th.length - 1 ? th[i + 1].clone().lerp(th[Math.min(th.length - 1, i + 2)], .5).setY(th[i + 1].y + (i === 0 ? -1 : 2.2)) : e.p.clone(), f: i ? 66 : 52 });
      return [...arrive, ...dv, { t: 10.75, p: near.clone().lerp(behind, .3), l: e.p.clone(), f: 66 }, ...end];
    }
    // 5. The lift: a beat on the fallen body, the camera rising backward out of it, then tilting up to the whole fight and the push to the
    //    headquarters, swinging across it.
    const lift = tu.lift ?? 60, b1 = C.body1, b2 = C.body2, f0 = this.fallP!, fw0 = V3(0, 0, -1).applyQuaternion(f0.q), fh = V3(fw0.x, 0, fw0.z).normalize();
    const e2 = this.eyeAt || eyeOf(b2, .06), fwd2 = V3(0, 0, -1).applyQuaternion(e2.q), crowd = C.armyP.filter(u => u.alive), cen = crowd.length ? crowd.reduce((a, u) => a.add(u.pos), V3()).divideScalar(crowd.length) : F.clone();
    const bp = (b1.obj.getWorldPosition(V3())).setY(Math.max(b1.obj.getWorldPosition(V3()).y, y0(b1.pos.x, b1.pos.z)) + .45), sideV = V3(-fh.z, 0, fh.x).multiplyScalar(C.side);
    if (t < INTRO.snap2 - 1.3 || !this.winP) {
      return [
        { t: INTRO.lift, p: f0.p.clone(), l: f0.p.clone().addScaledVector(fw0, 6), f: 66, rest: true },
        { t: 20.2, p: bp.clone().addScaledVector(fh, -4.6).setY(bp.y + 2.8), l: bp.clone().addScaledVector(fh, 1), f: 60 },
        { t: 21.3, p: bp.clone().addScaledVector(fh, -10).addScaledVector(sideV, 2.5).setY(bp.y + 8.5), l: bp.clone().addScaledVector(fh, 8), f: 56 },
        { t: 22.7, p: up(cen.clone().lerp(bp, .5).addScaledVector(sideV, -(tu.wide ?? 24)).addScaledVector(uP, -6), lift * .55), l: cen.clone().lerp(C.eHQ.pos, .5).setY(cen.y + 2), f: 50 },
        { t: 24.4, p: e2.p.clone().addScaledVector(fwd2, -24).setY(e2.p.y + 18), l: C.eHQ.pos.clone().setY(C.eHQ.pos.y + 4), f: 50 },
        { t: 25.15, p: e2.p.clone().addScaledVector(fwd2, -6).setY(e2.p.y + 3), l: e2.p.clone().addScaledVector(fwd2, 12), f: 66 },
        { t: INTRO.snap2, p: e2.p, l: e2.p.clone().addScaledVector(fwd2, 12), f: 76, rest: true },
      ];
    }
    // 7b. Out of the second body's eyes as the headquarters comes down: back over its shoulder onto the wreck, the crew either side.
    const w = this.winP, hq = C.eHQ.pos.clone().setY(y0(C.eHQ.pos.x, C.eHQ.pos.z) + 3.2), wf = hq.clone().sub(w.p).setY(0).normalize(), wl = V3(-wf.z, 0, wf.x);
    return [
      { t: INTRO.win, p: w.p.clone(), l: w.l.clone(), f: 76, rest: true },
      { t: INTRO.win + .7, p: w.p.clone().addScaledVector(wf, -4.2).addScaledVector(wl, 1.2).setY(w.p.y + 1.4), l: hq, f: 64 },
      { t: INTRO.end, p: w.p.clone().addScaledVector(wf, -9.5).addScaledVector(wl, 2).setY(w.p.y + 3.6), l: hq.clone().setY(hq.y + .2), f: 64, rest: true },
    ];
  }
  /** The last shot's resting place: three-quarter on from behind and above the player's start, on a line about 40 degrees down to it,
   *  far enough back that both starts, the road, the landmark and the ore fields are all in the part of the frame the card leaves free,
   *  looking low enough that the horizon and the sky are along the top. `drift` slides it sideways, in metres. */
  private finale(drift: number): { p: V; l: V; f: number } {
    const o = this.o!, F0 = this.fin, f = F0.f, ins = this.o?.inset?.() || [0, 0], pp = this.homeOf(o.P), ep = MAP.hid ? V3(MAP.mid![0], 0, MAP.mid![1]) : this.homeOf(o.E);
    if (!this.pois) { const lm = this.c?.lm || landmark(0, 1, V3(ROAD.dx, 0, ROAD.dz)), pts = [pp, ep, ...(lm.kind !== 'none' ? [lm.p] : []), ...(MAP.sites || []).map(q => V3(q[0], T.h(q[0], q[1]), q[1]))];
      for (let i = 0; i <= 6; i++) { const [x, z] = roadPt(ROAD.len * i / 6, 0); pts.push(V3(x, T.h(x, z), z)); } this.pois = pts; }
    const pts = this.pois, cen = pts.reduce((a, q) => a.add(q), V3()).divideScalar(pts.length), tw = ep.clone().sub(pp).setY(0).normalize(), side = (this.c?.side ?? tuneOf().side ?? 1);
    const az = Math.atan2(-tw.x, -tw.z) + side * F0.az, back = V3(Math.sin(az), 0, Math.cos(az)), el = F0.el * Math.PI / 180, pitch = f * F0.pk * Math.PI / 180;
    const asp = (this.g?.pipe.w || 16) / (this.g?.pipe.h || 9), cam = new THREE.PerspectiveCamera(f, asp, 1, 9000), v = V3(), limX = 1 - ins[0] - .06, limY = 1 - ins[1] - .08;
    const place = (D: number) => { const p = pp.clone().addScaledVector(back, Math.cos(el) * D).setY(pp.y + Math.sin(el) * D), yaw = Math.atan2(cen.x - p.x, cen.z - p.z);
      const l = p.clone().add(V3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(100)); return { p, l }; };
    const fits = (D: number) => { const { p, l } = place(D); cam.position.copy(p); cam.lookAt(l); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      for (const q of pts) { v.copy(q).project(cam); if (v.z > 1 || Math.abs(v.x) > limX || Math.abs(v.y) > limY) return false; } return true; };
    // As far back as the whole map allows (about its radius), else the nearest that frames it all.
    let hi = 0; for (let D = (MAP.rad || 200) * F0.k; D >= 30; D -= 4) if (fits(D)) { hi = D; break; } if (!hi) { let lo = 30; hi = 3000; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; } } this.D = hi;
    const { p, l } = place(hi), right = V3(-(l.z - p.z), 0, l.x - p.x).normalize(); p.addScaledVector(right, drift); l.addScaledVector(right, drift);
    return { p, l, f };
  }
  private pois: V[] | null = null;
  /** The last shot's lens (degrees), its turn off the line between the starts (radians), the angle down to the player's start, and how far down it looks (a share of the lens). */
  fin = { f: 60, az: .4, el: 38, pk: .38, k: .75 };
  /** Plays the default film, as for a map with no entry in TUNED (for the test). */
  plain = false;
  private dodge = 0; private nYaw: number | null = null;
  private pose() {
    const g = this.g!, t = this.t, cam = g.cam, out = { p: V3(), l: V3(), f: 50 };
    if (this.mode === 'fp') { this.posed = null; this.camP.copy(cam.position); this.camL.copy(cam.position).add(V3(0, 0, -1).applyQuaternion(cam.quaternion)); this.eyeAt = null; return; }
    let q: THREE.Quaternion | null = null, roll = 0, high = false, off: [number, number] | null = null;
    if (this.mode === 'fall') { const f = this.fallPose(); out.p.copy(f.p); q = f.q; out.f = 66; out.l.copy(f.p).add(V3(0, 0, -6).applyQuaternion(q)); }
    else if (this.mode === 'map') {
      const ins = this.o?.inset?.() || [0, 0], since = t - INTRO.end, ramp = Math.max(0, t - INTRO.settle), drift = 1.1 * (ramp > 2 ? ramp - 1 : ramp * ramp / 4), from = this.mapFrom;
      const ov = this.finale(drift);
      if (from && t < INTRO.settle) { const mid = from.p.clone().lerp(ov.p, .35).setY(Math.max(from.p.y + 30, from.p.y * .6 + ov.p.y * .4));
        hermite([{ t: INTRO.end, p: from.p, l: from.l, f: from.f, rest: true }, { t: INTRO.end + 1.6, p: mid, l: from.l.clone().lerp(ov.l, .4), f: 56 }, { t: INTRO.settle, p: ov.p, l: ov.l, f: ov.f, rest: true }], t, out); }
      else { out.p.copy(ov.p); out.l.copy(ov.l); out.f = ov.f; }
      { let need = T.h(out.p.x, out.p.z) + 2.5; for (const p of g.spires) { if (!p.alive) continue; const d = Math.hypot(p.x - out.p.x, p.z - out.p.z) - p.r; if (d < 4) need = Math.max(need, p.h + 2 - Math.max(0, d)); } if (out.p.y < need) out.p.y = need; }
      // The frame slides to make room for the card as it comes in.
      const k = from ? smooth((t - INTRO.card + .4) / 1.2) : smooth(since / .8); off = [ins[0] * .5 * k, ins[1] * .5 * k]; high = true; if (since < 0) off = null;
    } else {
      const keys = this.keys(); hermite(keys, t, out);
      // A little look-ahead: the eye leads into where the camera is going, except as it settles into a body's eyes.
      const near = Math.min(Math.abs(t - INTRO.snap1), Math.abs(t - INTRO.snap2), Math.abs(t - INTRO.lift), Math.abs(t - INTRO.win)), w = .28 * smooth((near - .5) / 1.2);
      if (w > 0) { const ah = { p: V3(), l: V3(), f: 0 }; hermite(keys, t + .7, ah); const d1 = out.l.clone().sub(out.p), d2 = ah.p.clone().sub(out.p); if (d2.lengthSq() > 4) { const L = d1.length(); d1.normalize().lerp(d2.normalize(), w).normalize(); out.l.copy(out.p).addScaledVector(d1, L); } }
      // Roll into turns: how fast the path bends sideways.
      const h = .12, a = { p: V3(), l: V3(), f: 0 }, b = { p: V3(), l: V3(), f: 0 }; hermite(keys, t - h, a); hermite(keys, t + h, b);
      const vx = (b.p.x - a.p.x) / (2 * h), vz = (b.p.z - a.p.z) / (2 * h), ax2 = (b.p.x - 2 * out.p.x + a.p.x) / (h * h), az2 = (b.p.z - 2 * out.p.z + a.p.z) / (h * h), sp = Math.hypot(vx, vz);
      roll = sp > 2 ? clamp(-(vx * az2 - vz * ax2) / sp * .006, -.13, .13) * smooth((near - .3) / .8) : 0;
      // Clear of rock: the camera rides over any butte or mesa near its path, softly, and never below the ground.
      const settle = smooth((near - .15) / .9); let need = T.h(out.p.x, out.p.z) + 1.2;
      if (!this.c?.tune.under) for (const p of g.spires) { if (!p.alive || p.h < 2.5) continue; const d = Math.hypot(p.x - out.p.x, p.z - out.p.z) - p.r; if (d > 3.5) continue; if (p.y0 > 1 && out.p.y < p.y0 - 1) continue; const top = p.h + 1.5; need = Math.max(need, top - Math.max(0, d) * 1.2); }
      for (const b of g.buildings) if (b.alive && Math.abs(out.p.x - b.pos.x) < b.hx + 3 && Math.abs(out.p.z - b.pos.z) < b.hz + 3) need = Math.max(need, T.h(b.pos.x, b.pos.z) + b.h + 2);
      let needU = 0;
      // and over any body standing in its way (not the one it is about to drop into, which is out of the picture by then)
      for (const u of g.units) { if (!u.alive || !u.obj.visible || !u.obj.layers.isEnabled(0) || u === g.me) continue; const d = Math.hypot(u.pos.x - out.p.x, u.pos.z - out.p.z), r = UNIT[u.kind].rad + .7; if (d > r + 1.5) continue; const top = u.pos.y + (u.alt || 0) + UNIT[u.kind].eye + .9; if (out.p.y < top && out.p.y > u.pos.y - 1) needU = Math.max(needU, top - Math.max(0, d - r) * .8); }
      if (out.p.y < need) out.p.y += (need - out.p.y) * Math.max(settle, out.p.y < T.h(out.p.x, out.p.z) + .4 ? 1 : 0);
      if (out.p.y < needU) out.p.y = needU;
      // and clear of the scenery the bodies walk among (trunks, caps, roots, heaps): the nearest height within six metres up or down that
      // keeps the lens a metre and a half off it, eased in so the camera rides over and under it rather than jumping.
      { const gy = T.h(out.p.x, out.p.z), y = out.p.y, want = 1.5; let dy = 0;
        if (meshNear(g, out.p, want + .2) < want) { dy = NaN; for (let i = 1; i <= 24 && isNaN(dy); i++) for (const sg of [1, -1]) { const ty = y + sg * i * .25; if (ty < gy + 1.2) continue; if (meshNear(g, V3(out.p.x, ty, out.p.z), want + .2) >= want) { dy = ty - y; break; } } if (isNaN(dy)) dy = this.dodge; }
        this.dodge += (dy - this.dodge) * .3 * Math.max(settle, .35); out.p.y += this.dodge; }
      high = out.p.y - T.h(out.p.x, out.p.z) > 30;
    }
    this.rollNow += (roll - this.rollNow) * .25;
    if (!q) { TM.lookAt(out.p, out.l, UPV); q = new THREE.Quaternion().setFromRotationMatrix(TM); if (Math.abs(this.rollNow) > 1e-4) q.multiply(TQ.setFromAxisAngle(AX.set(0, 0, 1), this.rollNow)); }
    const far = out.p.distanceTo(out.l), up = out.p.y - T.h(out.p.x, out.p.z);
    this.posed = { p: out.p, q, fov: out.f, near: up > 40 ? Math.max(.06, Math.min(far, up) * .2) : .06, fogK: clamp(70 / Math.max(1, Math.max(far, up)), .1, 1), span: clamp(Math.max(far, up) * (high ? 1.9 : 1.4), 130, 700), focus: out.l.clone().setY(T.h(out.l.x, out.l.z)), off };
    this.camP.copy(out.p); this.camL.copy(out.l); this.camF = out.f; this.viewOf(this.posed);
    // Where the camera will be at the moment it drops into a body: that body's eyes, framed the way first person frames them.
    const tgt = t < INTRO.snap1 ? this.c?.body1 : t > INTRO.lift && t < INTRO.snap2 ? this.c?.body2 : null; if (tgt && tgt.alive) { const e = eyeOf(tgt, tgt === this.c?.body1 ? -.04 : .06); this.eyeAt = { p: e.p, q: e.q, f: 76 }; }
  }

  // ---- the words on screen
  private buildUi() {
    const host = document.getElementById('game') || document.body; if (!document.getElementById('flyCss')) { const s = document.createElement('style'); s.id = 'flyCss'; s.textContent = CSS; document.head.appendChild(s); }
    const ui = this.ui = document.createElement('div'); ui.id = 'fly';
    ui.innerHTML = '<canvas class="ft"></canvas><div class="fp"></div><div class="fb t"></div><div class="fb b"></div><div class="ftag"><b></b><span></span></div><div class="fskip">Any key · skip</div><div class="fls"></div><div class="fwipe"></div>';
    host.appendChild(ui); (ui.querySelector('.fp') as HTMLElement).textContent = (MAP as any).place || MAP.blurb;
    const H = 1, polys = strokesOf(MAP.name.toUpperCase(), 100 * H, 1400); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, n = 0; for (const p of polys) for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); n += q.length; }
    this.title = { polys: polys.map(p => p.map(q => [q[0] - (x0 + x1) / 2, q[1] - (y0 + y1) / 2])), at: 0, w: x1 - x0, h: y1 - y0, n };
    { const wp = strokesOf(`${FACTION[this.o!.P].name} takes ${MAP.name}`.toUpperCase(), 100, 2200); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of wp) for (const q of p) { a0 = Math.min(a0, q[0]); a1 = Math.max(a1, q[0]); b0 = Math.min(b0, q[1]); b1 = Math.max(b1, q[1]); }
      this.winTxt = { polys: wp.map(p => p.map(q => [q[0] - (a0 + a1) / 2, q[1] - (b0 + b1) / 2])), w: a1 - a0, h: b1 - b0 }; }
    // Labels for the last shot: both starts, the landmark by its name, the ore fields. They are hand-lettered on the canvas (the game's
    // own scrawl), with a leader line down to the spot each names.
    const o = this.o!, g = this.g!, tune = tuneOf();
    const lab = (txt: string, sub: string, p: V, pri: number, col: string, h: number) => { const polys = strokesOf(txt.toUpperCase(), 100); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of polys) for (const v of q) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); }
      this.labels.push({ polys: polys.map(q => q.map(v => [v[0] - (x0 + x1) / 2, v[1] - y1])), w: x1 - x0, h: y1 - y0, sub, p, pri, col, px: h }); };
    const home = (team: number) => this.homeOf(team), where = (p: V) => { const [mx, mz] = MAP.mid!; return compass(p.x - mx, p.z - mz); };
    const pp = home(o.P), ep = home(o.E);
    lab('You start here', `${FACTION[o.P].name} · ${where(pp)} end`, pp.clone().setY(pp.y + 4), 3, '#ffc21a', 38);
    if (!MAP.hid) lab('They start here', `${FACTION[o.E].name} · ${where(ep)} end`, ep.clone().setY(ep.y + 4), 3, '#3fe0d0', 38);
    const C = this.c, mp = C ? C.mark.clone() : landmark(0, 1, V3(ROAD.dx, 0, ROAD.dz)).p, kind = C ? C.lm.kind : landmark(0, 1, V3(ROAD.dx, 0, ROAD.dz)).kind;
    if (!MAP.hid && kind !== 'none') lab((MAP as any).markName || tune.markName || 'The landmark', '', mp.setY(T.h(mp.x, mp.z) + (kind === 'arch' ? 12 : kind === 'bridge' ? 9 : kind === 'furnace' ? 37 : 14)), 2, '#ffc21a', 30);
    for (const s2 of MAP.sites || []) lab('Ore', '', V3(s2[0], T.h(s2[0], s2[1]) + 1, s2[1]), 1, '#f4ead2', 24);
    void g;
  }
  /** Where a side starts: its headquarters, or the start the map gives it. */
  private homeOf(team: number): V { const b = this.g?.hqs(team, false)[0]; if (b) return V3(b.pos.x, T.h(b.pos.x, b.pos.z), b.pos.z); const [x, z] = homeXZ(team); return V3(x, T.h(x, z), z); }
  private tag(u: Unit) { const el = this.ui?.querySelector('.ftag') as HTMLElement | null; if (!el) return; const mine = u.team === this.o!.P; el.querySelector('b')!.textContent = UNIT[u.kind].name; el.querySelector('span')!.textContent = `${FACTION[u.team].name} · ${mine ? 'your side' : 'their side'}`; el.classList.toggle('ffoe', !mine); setTimeout(() => { if (this.mode === 'fp') el.classList.add('on'); }, 260); }
  private untag() { this.ui?.querySelector('.ftag')?.classList.remove('on'); }
  private wipe() { const w = this.ui?.querySelector('.fwipe') as HTMLElement | null; if (!w) return; w.classList.add('on'); void w.offsetWidth; setTimeout(() => w.classList.remove('on'), 60); }
  private paintUi() {
    const ui = this.ui, g = this.g; if (!ui || !g) return; const t = this.t, bars = this.mode !== 'map' || t < INTRO.end + .35;
    ui.classList.toggle('bars', bars); ui.querySelector('.fskip')!.classList.toggle('on', t > 1.2 && this.mode !== 'map');
    ui.querySelector('.fp')!.classList.toggle('on', t > 2.5 && t < 5.4 && !!this.c);
    // The name, drawn on one pen stroke at a time from 0.6 s, held, then wiped off by 6 s.
    const cv = ui.querySelector('canvas.ft') as HTMLCanvasElement, T0 = this.title, dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(ui.clientWidth * dpr), Hh = Math.round(ui.clientHeight * dpr);
    if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; }
    const c = cv.getContext('2d')!; c.clearRect(0, 0, W, Hh);
    if (T0 && this.c && t < 6.2) {
      const k = Math.min(W * .78 / T0.w, Hh * .2 / T0.h), drawn = clamp((t - .6) / 2.3, 0, 1) * T0.polys.length, fade = 1 - smooth((t - 5.2) / .9), x = W / 2, y = Hh * .3;
      c.save(); c.globalAlpha = fade; c.translate(x, y); c.rotate(-.035); c.scale(k, k);
      for (const [dx, dy, col] of [[8, 8, '#ff4f9a'], [4, 5, '#0e0d14'], [0, 0, '#ffc21a']] as [number, number, string][]) { c.fillStyle = col; drawStrokes(c, T0.polys, dx / k * dpr, dy / k * dpr, drawn); }
      c.restore();
    }
    // The red edge: grows as the first body's health falls.
    const me = g.me, C = this.c;
    if (C && me && me === C.body1 && this.mode === 'fp') { const a = clamp((1 - me.hp / me.maxHp) * 1.05, 0, .85), gr = c.createRadialGradient(W / 2, Hh / 2, Math.min(W, Hh) * .28, W / 2, Hh / 2, Math.hypot(W, Hh) * .56);
      gr.addColorStop(0, 'rgba(150,0,10,0)'); gr.addColorStop(.55, `rgba(170,8,18,${(a * .45).toFixed(3)})`); gr.addColorStop(1, `rgba(120,0,8,${a.toFixed(3)})`); c.fillStyle = gr; c.fillRect(0, 0, W, Hh); }
    // "<SIDE> TAKES <MAP>", lettered across the frame over the wreck before the pull-out.
    if (C && this.winTxt && t > INTRO.win + .3 && t < INTRO.end + 1.4) { const T1 = this.winTxt, k = Math.min(W * .8 / T1.w, Hh * .14 / T1.h), drawn = clamp((t - INTRO.win - .3) / 1.1, 0, 1) * T1.polys.length, fade = 1 - smooth((t - INTRO.end - .6) / .7);
      // In the lower third, at the height there that covers the fewest of the crew (their boxes on screen, feet to head).
      const tw = T1.w * k, th = T1.h * k, crew = this.vpOk ? C.van.filter(u => u.alive && u.obj.visible && u.obj.layers.isEnabled(0)).map(u => { const a = V3(u.pos.x, u.pos.y, u.pos.z).applyMatrix4(this.vp), b = V3(u.pos.x, u.pos.y + UNIT[u.kind].eye + .5, u.pos.z).applyMatrix4(this.vp); return a.z > 1 ? null : [(a.x * .5 + .5) * W, (-b.y * .5 + .5) * Hh, (-a.y * .5 + .5) * Hh, Math.abs(b.y - a.y) * Hh * .25]; }).filter(Boolean) as number[][] : [];
      let wy = Hh * .78, wx = W / 2, bestO = 1e9;
      for (const fy of [.8, .74, .86, .69]) for (const fx of [.5, .42, .58]) { const y0 = Hh * fy - th / 2 - 14 * dpr, y1 = Hh * fy + th / 2 + 14 * dpr, x0 = W * fx - tw / 2, x1 = W * fx + tw / 2; if (x0 < 8 || x1 > W - 8) continue;
        let o = 0; for (const [cx, top, bot, hw] of crew) if (cx + hw > x0 && cx - hw < x1) o += Math.max(0, Math.min(y1, bot) - Math.max(y0, top)); if (o < bestO - 1) { bestO = o; wy = Hh * fy; wx = W * fx; } }
      c.save(); c.globalAlpha = fade; plate(c, [wx - tw / 2, wy - th / 2, wx - tw / 2 + tw * Math.min(1, .08 + drawn / Math.max(1, T1.polys.length) * 1.05), wy + th / 2], 7, 16 * dpr, .8); c.translate(wx, wy); c.rotate(-.03); c.scale(k, k);
      c.fillStyle = '#ff4f9a'; drawStrokes(c, T1.polys, 7 / k * dpr, 7 / k * dpr, drawn); inkStrokes(c, T1.polys, '#ffc21a', 3 * dpr / k, drawn);
      c.restore(); }
    // The labels on the last shot: lettered by hand, each with a leader line down to its spot, giving way to each other and to the card.
    const show = this.mode === 'map' && t > (this.mapFrom ? INTRO.card - .6 : INTRO.end + .5) && this.vpOk, ins = this.o?.inset?.() || [0, 0], used: number[][] = [], v = V3();
    const fadeIn = this.mapFrom ? smooth((t - INTRO.card + .6) / .9) : smooth((t - INTRO.end - .5) / .9);
    // Every label's spot on screen first, so no label's lettering is put over another's spot.
    const spots = show ? this.labels.map(L => { v.copy(L.p).applyMatrix4(this.vp); return v.z > 1 ? [-1e9, -1e9] : [(v.x * .5 + .5) * W, (-v.y * .5 + .5) * Hh]; }) : [];
    const boxes: number[][] = [], leads: number[][][] = [], drawn: { L: typeof this.labels[0]; box: number[]; sx: number; sy: number; k: number }[] = [];
    if (show) for (const L of [...this.labels].sort((a, b) => b.pri - a.pri)) {
      v.copy(L.p).applyMatrix4(this.vp); if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue; const mine = spots[this.labels.indexOf(L)];
      const sx = (v.x * .5 + .5) * W, sy = (-v.y * .5 + .5) * Hh, k = L.px * dpr / 100 * clamp(W / dpr / 1600, .62, 1.2), w = L.w * k, h = L.h * k + (L.sub ? 18 * dpr : 0), lim = [8 * dpr, 8 * dpr, W * (1 - ins[0]) - 8 * dpr, Hh * (1 - ins[1]) - 8 * dpr];
      // The first place round the spot that is on screen, clear of the card and of the other labels and their spots; the starts and
      // the landmark are not left out for want of room, they take the first place clear of other lettering at least.
      let box: number[] | null = null;
      const OFF = [[0, -1], [.9, -.8], [-.9, -.8], [0, -1.8], [1.5, -1.4], [-1.5, -1.4], [0, 1.2], [1.1, .9], [-1.1, .9], [2, -.4], [-2, -.4], [0, -2.6], [2.2, -2.2], [-2.2, -2.2], [0, 2.2], [1.6, 1.8], [-1.6, 1.8], [2.8, -1], [-2.8, -1], [0, -3.4]];
      const crosses = (r: number[], a: number[], b: number[], pad: number) => { for (let i = 0; i <= 16; i++) { const x = a[0] + (b[0] - a[0]) * i / 16, y = a[1] + (b[1] - a[1]) * i / 16; if (x > r[0] - pad && x < r[2] + pad && y > r[1] - pad && y < r[3] + pad) return true; } return false; };
      for (let pass = 0; pass < (L.pri >= 2 ? 3 : 1) && !box; pass++) for (const [ox, oy] of OFF) { const cx = sx + ox * Math.max(w * .55, 60 * dpr), by = sy + oy * 62 * dpr; let r = [cx - w / 2, by - h, cx + w / 2, by];
        // slid sideways back onto the free part of the frame, if it hangs over an edge (the leader line still finds its spot)
        if (r[0] < lim[0]) r = [lim[0], r[1], lim[0] + w, r[3]]; if (r[2] > lim[2]) r = [lim[2] - w, r[1], lim[2], r[3]];
        if (r[0] < lim[0] || r[1] < lim[1] || r[2] > lim[2] || r[3] > lim[3]) continue; const m = pass < 2 ? 1 : .3; if (used.some(u => r[0] < u[2] + 14 * dpr * m && r[2] > u[0] - 14 * dpr * m && r[1] < u[3] + 10 * dpr * m && r[3] > u[1] - 10 * dpr * m)) continue;
        if (pass === 0 && spots.some(q => q !== mine && q[0] > r[0] - 12 * dpr && q[0] < r[2] + 12 * dpr && q[1] > r[1] - 12 * dpr && q[1] < r[3] + 12 * dpr)) continue;
        // no leader line through another label, and this one's leader through none
        if (pass < 2) { const a = [(r[0] + r[2]) / 2, oyBelow(r, sy) ? r[1] : r[3]]; if (boxes.some(u => crosses(u, a, [sx, sy], 6 * dpr)) || leads.some(([p, q]) => crosses(r, p, q, 4 * dpr))) continue; }
        box = r; break; }
      if (!box) continue; used.push(box, [sx - 6, sy - 6, sx + 6, sy + 6]); boxes.push(box); leads.push([[(box[0] + box[2]) / 2, oyBelow(box, sy) ? box[1] : box[3]], [sx, sy]]);
      drawn.push({ L, box, sx, sy, k });
    }
    // Leader lines first, then each label on its scrap of dark paper, inked round, so nothing of the ground shows through the letters.
    for (const { L, box, sx, sy } of drawn) { const lx = (box[0] + box[2]) / 2, ly = oyBelow(box, sy) ? box[1] - 6 * dpr : box[3] + 6 * dpr;
      c.save(); c.globalAlpha = fadeIn; c.lineCap = 'round';
      for (const [col, wd] of [['#0e0d14', 5.5], [L.col, 2.4]] as [string, number][]) { c.strokeStyle = col; c.lineWidth = wd * dpr; c.beginPath(); c.moveTo(lx, ly); c.lineTo(sx, sy); c.stroke(); c.beginPath(); c.arc(sx, sy, 5 * dpr, 0, 6.283); c.stroke(); }
      c.restore(); }
    for (const { L, box, k } of drawn) { const lx = (box[0] + box[2]) / 2;
      c.save(); c.globalAlpha = fadeIn; plate(c, box, L.w + L.pri * 7, (L.pri > 1 ? 9 : 6) * dpr); c.translate(lx, box[1] + L.h * k); c.rotate(-.02); c.scale(k, k);
      inkStrokes(c, L.polys, L.col, 2.4 * dpr / k, 1e9); c.restore();
      if (L.sub) { c.save(); c.globalAlpha = fadeIn; c.font = `700 ${Math.round(13 * dpr)}px Barlow Condensed, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.lineWidth = 4 * dpr; c.strokeStyle = '#0e0d14'; c.strokeText(L.sub.toUpperCase(), lx, box[3]); c.fillStyle = '#f4ead2'; c.fillText(L.sub.toUpperCase(), lx, box[3]); c.restore(); }
    }
    if (this.mode === 'map' && t >= (this.mapFrom ? INTRO.card : INTRO.end + .4) && !this.cardShown) { this.cardShown = true; this.o?.onCard?.(); }
  }

  // ---- input: any key or click skips, but in first person the mouse aims and the button fires
  private listen(on: boolean) {
    const f = on ? addEventListener : removeEventListener;
    f('keydown', this.onKey, true); f('mousedown', this.onDown, true); f('mouseup', this.onUp, true); f('mousemove', this.onMove, true); f('touchstart', this.onTouch, true);
  }
  private onKey = (e: KeyboardEvent) => { if (!this.g || this.mode === 'map' || e.repeat) return; if (document.getElementById('menu') && !document.getElementById('menu')!.hidden) return; e.preventDefault(); e.stopImmediatePropagation(); this.skip(); };
  private onDown = (e: MouseEvent) => { if (!this.g || this.mode === 'map') return; if ((e.target as HTMLElement)?.closest?.('#menu,#mpCard')) return; e.preventDefault(); if (this.mode === 'fp' && e.button === 0) { this.userT = this.t; this.userFire = true; return; } this.skip(); };
  private onUp = (e: MouseEvent) => { if (e.button === 0) this.userFire = false; };
  private onMove = (e: MouseEvent) => { const g = this.g; if (!g || this.mode !== 'fp' || (!e.movementX && !e.movementY)) return; if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.userT = this.t; g.mdx += e.movementX || 0; g.mdy += e.movementY || 0; };
  private onTouch = (e: TouchEvent) => { if (!this.g || this.mode === 'map') return; if ((e.target as HTMLElement)?.closest?.('#menu,#mpCard')) return; this.skip(); };

  // ---- for tests
  /** The picture for the map's card on the Skirmish screen (tools/intro/heroes.mjs): the landmark from a low three-quarter angle. */
  heroShot(g: Game): { pos: V; look: V; fov: number } {
    const lm = landmark(0, 1, V3(ROAD.dx, 0, ROAD.dz), g), xA = V3(ROAD.dx, 0, ROAD.dz), zA = V3(-ROAD.dz, 0, ROAD.dx), up = (v: V, h: number) => v.setY(T.h(v.x, v.z) + h), P = lm.p.clone();
    if (lm.kind === 'arch') return { pos: up(P.clone().addScaledVector(xA, -30).addScaledVector(zA, -12), 3), look: up(P.clone().addScaledVector(xA, 2), 8.5), fov: 50 };
    if (lm.kind === 'bridge') { const aw = lm.thru[0].clone().sub(lm.thru[2]).setY(0).normalize(); return { pos: up(P.clone().addScaledVector(aw, 19).addScaledVector(xA, -13), 2.6), look: up(P.clone().addScaledVector(xA, -4), 6.5), fov: 56 }; }
    if (lm.kind === 'ring') { const th = lm.thru; return { pos: up(th[1].clone().addScaledVector(xA, -18).addScaledVector(zA, 9), 2.2), look: up(th[1].clone().addScaledVector(xA, 6).addScaledVector(zA, -2), 10), fov: 54 }; }
    // the furnace three-quarter on from in front, across the channel beside it, its stencil in the middle of the picture
    if (lm.kind === 'furnace') { const f = lm.look![0], fd = f.clone().sub(P).setY(0).normalize(), lv = (lm.far || P).clone().sub(P).setY(0).normalize(), w = fd.clone().addScaledVector(lv, .8).normalize(); return { pos: up(P.clone().addScaledVector(w, 46), 10), look: f.clone().setY(f.y - 3), fov: 50 }; }
    return { pos: up(P.clone().addScaledVector(xA, -30), 12), look: up(P.clone(), 2), fov: 50 };
  }
  /** The staging check (stageCheck) from the eyes of the body the camera rides, looking where it looks. */
  staging(): { clear: number; seen: number } | null { const g = this.g, me = g?.me; if (!g || !me || this.mode !== 'fp') return null; return stageCheck(g, me, g.yaw, g.units.filter(u => u.alive && isEnemy(u.team, me.team))); }
  /** What is wrong with where the camera is now, if anything: inside the ground or too near it, inside rock, a building or a body, or
   *  looking past the edge of the world (a ray through the frame that leaves the ground's edge before it meets the ground). */
  /** Where a point falls in the last frame posed, from -1 to 1 across and up, and whether it is in front of the camera (for the tests). */
  onScreen(x: number, y: number, z: number): [number, number, boolean] { const q = V3(x, y, z).applyMatrix4(this.vp); return [q.x, q.y, q.z < 1 && Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1]; }
  /** How near the world's own meshes come to a point, up to `r` metres (for the tests). */
  meshAt(x: number, y: number, z: number, r = 3) { return this.g ? meshNear(this.g, V3(x, y, z), r) : r; }
  clearance(min = .5): string[] {
    const g = this.g; if (!g || !this.posed || this.mode === 'fp') return []; const P = this.posed.p, out: string[] = [], gy = T.h(P.x, P.z);
    if (P.y < gy + .45) out.push(`ground ${(P.y - gy).toFixed(2)} m`);
    if (solidAt(g, P.x, P.z, P.y, .35)) out.push('inside rock or a building');
    { const d = meshNear(g, P, Math.max(.8, min + .3)); if (d < min) out.push(`a mesh ${d.toFixed(2)} m from the lens`); }
    for (const u of g.units) if (u.alive && u.obj.visible && u.obj.layers.isEnabled(0) && u !== g.me && Math.hypot(u.pos.x - P.x, u.pos.z - P.z) < UNIT[u.kind].rad + .35 && P.y < u.pos.y + (u.alt || 0) + UNIT[u.kind].eye + .5 && P.y > u.pos.y + (u.alt || 0) - .2) out.push(`inside ${u.kind} ${u.id}`);
    // The world's edge: the far side of the widest flat ground in the scene (the plain the map sits in).
    if (!this.edge) { const bb = new THREE.Box3(), tb = new THREE.Box3(); let best = 0; g.scene.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || !m.visible || !m.geometry || !(m.layers.mask & 1)) return; tb.setFromObject(m); const w = Math.min(tb.max.x - tb.min.x, tb.max.z - tb.min.z); if (tb.max.y - tb.min.y < 60 && w > best) { best = w; bb.copy(tb); } });
      if (!best) bb.set(V3(-1e4, -99, -1e4), V3(1e4, 99, 1e4)); this.edge = bb; }
    const bb = this.edge, c = this.vc, d = V3();
    for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) { d.set(-1 + i / 3, -1 + j * .5, .5).unproject(c).sub(c.position).normalize(); if (d.y > -.026) continue;   // within 1.5 degrees of level: the far haze
      let hit = false; for (let s2 = 1; s2 < 9000; s2 += Math.max(1, s2 * .02)) { const x = P.x + d.x * s2, y = P.y + d.y * s2, z = P.z + d.z * s2; if (x < bb.min.x || x > bb.max.x || z < bb.min.z || z > bb.max.z) break; if (y <= T.h(x, z)) { hit = true; break; } }
      if (!hit) { out.push('the edge of the world in view'); i = 9; break; } }
    return out;
  }
  private edge: THREE.Box3 | null = null;
  private framing(): { framed: boolean; horizon: number; elev: number } {
    if (!this.vpOk || !this.o || !this.pois || this.mode !== 'map') return { framed: false, horizon: 0, elev: 0 };
    const ins = this.o.inset?.() || [0, 0], v = V3(); let framed = true;
    for (const q of this.pois) { v.copy(q).applyMatrix4(this.vp); if (v.z > 1 || v.x < -1 || v.x > 1 - ins[0] * 2 || v.y < -1 + ins[1] * 2 || v.y > 1) framed = false; }
    const p = this.camP, dir = this.camL.clone().sub(p).setY(0).normalize(); v.copy(p).addScaledVector(dir, 1e5).setY(p.y).applyMatrix4(this.vp);
    const pp = this.homeOf(this.o.P), elev = Math.atan2(p.y - pp.y, Math.hypot(p.x - pp.x, p.z - pp.z)) * 180 / Math.PI;
    return { framed, horizon: v.y, elev };
  }
  state(): FlyState {
    const g = this.g, C = this.c, p = this.camP, v = V3(); let discIn = false;
    if (this.vpOk && MAP.mid) { discIn = true; const ins = this.o?.inset?.() || [0, 0]; for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; v.set(MAP.mid[0] + Math.cos(a) * MAP.rad!, 0, MAP.mid[1] + Math.sin(a) * MAP.rad!).applyMatrix4(this.vp); if (v.z > 1 || v.x < -1 || v.x > 1 - ins[0] * 2 || Math.abs(v.y) > 1 - ins[1]) discIn = false; } }
    return { on: !!g, t: this.t, shot: this.shotAt(this.t), mode: this.mode, me: g?.me?.id ?? 0, body1: C?.body1.id ?? 0, body1Alive: !!C?.body1.alive, body2: C?.body2.id ?? 0, hqAlive: !!C?.eHQ.alive, hqHp: C ? C.eHQ.hp / C.H0 : 0,
      cam: [p.x, p.y, p.z], camY: p.y, ground: T.h(p.x, p.z), discIn, card: this.cardShown, units: g ? g.units.filter(u => u.alive).length : 0, P: this.o?.P ?? -1, E: this.o?.E ?? -1, hqView: C && this.vpOk ? (() => { const q = V3(C.eHQ.pos.x, T.h(C.eHQ.pos.x, C.eHQ.pos.z) + 2, C.eHQ.pos.z).applyMatrix4(this.vp); return [+q.x.toFixed(3), +q.y.toFixed(3), q.z < 1 ? 1 : 0]; })() : null, ...this.framing() };
  }
}
/** The one intro player the menu uses. */
export const fly = new Flyover();
/** How long the story's wide shot holds, in seconds. */
export const WIDE = 7.2;
/** Puts the story's wide shot where src/introgate.ts looks for it. `world` builds the world of the story job about to start and says
 *  which sides play it (null when that world is not on map base `base`); `clean` builds a fresh world again after the shot. */
export function hookWideShot(world: (base: number) => { g: Game; P: number; E: number } | null, clean: () => void) {
  GATE.shot = (base, done) => { const w = world(base); if (!w) return false; return fly.wide(w.g, w.P, w.E, () => { fly.wideOn = null; done(); }, clean); };
  (globalThis as any).__ore = Object.assign((globalThis as any).__ore || {}, { wideShot: GATE.shot });
}

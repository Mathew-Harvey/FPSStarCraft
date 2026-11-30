// The opening flight over a map, played when a map is picked on the Skirmish screen. It runs on the real game the menu keeps behind it:
// two bot armies and a few buildings of both sides are put on the map, the real unit brains fight it out, and only the outcome is fixed
// (the side whose body is ridden first is weaker, that body dies at a set second, the far headquarters falls at a set second). Every
// die the sim throws comes from this file's own seeded streams, one stream per fixed step, so each map and pairing plays the same way
// every time and nothing here moves the dice of a match played later. The camera is eased Hermite splines through keyed poses, with a
// look-ahead, a little roll into turns, and a wider lens on the dives. Eight shots, about forty seconds:
//   1 arrival (0 s) · 2 descent (6 s) · 3 drop into an enemy fighter (11 s) · 4 first person until it dies (13 s) · 5 lift out (19 s)
//   6 drop into one of the player's side (24 s) · 7 first person as the headquarters falls (26 s) · 8 the whole map, turning (32 s)
import * as THREE from 'three';
import { Game, ids } from './game';
import { MAP, ROAD, SIDE, FACTION, UNIT, BLD, fac, isFighter, roadPt, compass, homeXZ, type Kind, type BKind, type Unit, type Building } from './data';
import { reseed, SHARED, offDice, type Pipeline } from './gfx';
import * as T from './terrain';
import { sfx, setTheme, setMood, setEar, heardAt } from './audio';
import { scrawl } from './skins';
import { factionRule } from './core/registry';
import { isEnemy } from './core/sides';

/** When each shot starts, in seconds, and the fixed seconds the story turns on. */
export const INTRO = { len: 40, shots: [0, 6, 11, 13, 19, 24, 26, 32], step: 1 / 30, snap1: 12, retreat: 16.2, death: 18.4, lift: 19.2, siege: 20, snap2: 25.6, fall: 30, sting: 30.3, end: 32, card: 35, settle: 36 };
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
  /** How steeply the last shot looks down, in degrees. */ tilt?: number;
}
export const TUNED: Record<number, Tune> = {
  // Needle's Eye: the arch over the east road is the landmark; the dive comes in low under the north ridge and threads past it.
  0: { mark: undefined, markName: "The Needle's Eye", swing: -.32, high: 230, pass: 34, lift: 60, side: 1, tilt: 57 },
  // Switchback: a tight canyon, so the dive stays higher over the buttes and the crew at the far base stands on the open side.
  1: { markName: 'The canyon road', swing: .45, high: 225, pass: 58, lift: 64, side: -1, tilt: 60 },
  // Glass Flats: wide open salt, so the dive can skim it and the lift can go higher; the lines meet short of the arch's mesa, which
  // would otherwise fill half the first body's view.
  2: { fight: .3, markName: 'The salt arch', swing: -.2, high: 220, pass: 26, lift: 66, side: 1, tilt: 54 },
};

/** The intro as it stands, for tests and pictures. */
export interface FlyState { on: boolean; t: number; shot: number; mode: string; me: number; body1: number; body1Alive: boolean; body2: number; hqAlive: boolean; hqHp: number; cam: number[]; camY: number; ground: number; discIn: boolean; card: boolean; units: number; P: number; E: number }

// ---------------------------------------------------------------- staging
/** Everything the intro put on the map and the places its camera works from. */
interface Cast {
  P: number; E: number; pHQ: Building; eHQ: Building; H0: number; F: V; uP: V; perp: V; side: number; mark: V; markName: string;
  /** The next id for anything the intro's world makes: the intro counts its own, so a match played later gets the ids it would have. */ idN: number;
  armyP: Unit[]; armyE: Unit[]; van: Unit[]; body1: Unit; body2: Unit; extras: Building[]; all: Set<Unit>; tune: Tune;
}
/** Road coordinates: distance along the road from where it leaves the yard, and offset to its right. */
const sOf = (x: number, z: number) => (x - ROAD.x) * ROAD.dx + (z - ROAD.z) * ROAD.dz;
/** Clear ground for a body near a spot: off rocks and buildings, on the same level as the road. */
function spot(g: Game, x: number, z: number, r = 1.2): [number, number] {
  const ok = (px: number, pz: number) => { for (const p of g.spires) if (p.alive && Math.hypot(p.x - px, p.z - pz) < p.r + r) return false; for (const b of g.buildings) if (b.alive && Math.abs(px - b.pos.x) < b.hx + r && Math.abs(pz - b.pos.z) < b.hz + r) return false; return Math.abs(T.h(px, pz) - T.h(x, z)) < 1.2; };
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
  const tune = TUNED[MAP.base ?? 0] || {};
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
  const dF = clamp(L * (tune.fight ?? .42), 34, Math.min(60, L * .6)), sF = sE + sg * dF, [fx, fz] = roadPt(sF, 0), F = V3(fx, T.h(fx, fz), fz);
  const at = (s: number, off: number): [number, number] => roadPt(sE + sg * s, off * sg);
  const n = low ? 9 : 14, nE = low ? 8 : 12, nV = low ? 3 : 4, all = new Set<Unit>();
  const put = (k: Kind, team: number, x: number, z: number, fx2: number, fz2: number, hp: number) => { const [px, pz] = spot(g, x, z, UNIT[k].rad + .4); const u = g.spawn(k, team, px, pz); u.yaw = Math.atan2(fx2 - px, fz2 - pz); u.obj.rotation.y = u.yaw; u.hp = u.maxHp = u.maxHp * hp * (team === P ? DIAL.pHp : DIAL.eHp); if (u.maxShield) u.shield = u.maxShield = u.maxShield * hp; all.add(u); return u; };
  // The enemy side holds a line across the road, a little toward its home; the player's side comes up the road at it.
  const armyE: Unit[] = [], armyP: Unit[] = [], AE = ARMY[fac(E)], AP = ARMY[fac(P)];
  for (let i = 0; i < nE; i++) { const row = i % 2, col = Math.floor(i / 2), per = Math.ceil(nE / 2), off = (col - (per - 1) / 2) * 2.6 + (row ? 1.3 : 0); const [x, z] = at(dF - 10 - row * 3, off);
    const u = put(AE.mix[i % AE.mix.length], E, x, z, F.x + uP.x * 30, F.z + uP.z * 30, 2.1); u.order = { type: 'amove', x: u.pos.x, z: u.pos.z }; armyE.push(u); }
  for (let i = 0; i < n; i++) { const row = i % 2, col = Math.floor(i / 2), per = Math.ceil(n / 2), off = (col - (per - 1) / 2) * 2.6 + (row ? 1.3 : 0); const [x, z] = at(dF + 13 + row * 3, off);
    const u = put(AP.mix[i % AP.mix.length], P, x, z, eHQ.pos.x, eHQ.pos.z, 3); u.order = { type: 'amove', x: eHQ.pos.x, z: eHQ.pos.z }; armyP.push(u); }
  // The first body: the enemy fighter of the riding kind nearest the middle of the front rank.
  const front = armyE.filter(u => u.kind === AE.body); const body1 = (front.length ? front : armyE).sort((a, b) => a.pos.distanceTo(F) - b.pos.distanceTo(F))[0];
  // The crew already at the enemy headquarters, on the open side of it, waiting for the siege to start.
  const side = tune.side ?? 1, reach = Math.max(eHQ.hx, eHQ.hz), van: Unit[] = [];
  for (let i = 0; i < nV; i++) { const [x, z] = at(4 - i * 2.4, side * (reach + 13 + (i % 2) * 2.2)); const k = i === 0 ? AP.body : AP.mix[(i * 3) % AP.mix.length]; const u = put(k, P, x, z, eHQ.pos.x, eHQ.pos.z, 4); u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; van.push(u); }
  const body2 = van[0];
  // A forward camp behind the player's line, and two more buildings by the enemy headquarters on the far side of the road from the crew.
  const extras: Building[] = [];
  const build = (k: BKind, team: number, s: number, off: number) => { if (!BLD[k]) return; const [x, z] = at(s, off), p = lot(g, k, x, z); if (!p) return; const b = g.addBuilding(k, team, p[0], p[1], true); extras.push(b); };
  build(AP.camp[0], P, dF + 34, 15); build(AP.camp[1], P, dF + 40, -17);
  build(AE.camp[0], E, 2, -side * (reach + 12)); build(AE.camp[1], E, -8, -side * (reach + 10));
  // The enemy headquarters is already on fire when the camera arrives: the crew beside it has been at it all morning.
  const H0 = eHQ.maxHp; eHQ.hp = H0 * .45; g.damage(eHQ, 1, van[1] || body2);
  const mk = tune.mark || (MAP as any).mark as [number, number] | undefined, [mx, mz] = mk || (MAP.arch ? roadPt(MAP.arch, 0) : roadPt((sE + sP) / 2, 0));
  const markName = (MAP as any).markName || tune.markName || (mk || MAP.arch ? 'The landmark' : MAP.road[0].toUpperCase() + MAP.road.slice(1));
  const idN = ids.next; ids.next = Math.max(was, 1);
  return { idN, P, E, pHQ, eHQ, H0, F, uP, perp, side, mark: V3(mx, T.h(mx, mz), mz), markName, armyP, armyE, van, body1, body2, extras, all, tune };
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
  setSky(hour: number, wx = 'clear', w = 0) { this.base.setSky(hour, wx, w); }
  setDusk(k: number) { this.base.setDusk(k); }
  draw(scene: THREE.Scene, cam: THREE.PerspectiveCamera | THREE.OrthographicCamera, focus: THREE.Vector3, span: number, shadows = false) {
    const b = this.base; b.time = this.time; b.flash = this.flash; b.static = this.static; b.sat = this.sat;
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
  private last: Unit | null = null; private userT = -9; private userFire = false; private drainT = 0; private az0 = 0; private D = 400; private watch = 0; private vp = new THREE.Matrix4(); private vpOk = false; private rollNow = 0;
  private labels: { el: HTMLElement; p: V; pri: number }[] = []; private cardShown = false; private camP = V3(); private camL = V3(); private camF = 50;
  get on() { return !!this.g; }

  /** Takes over a Game the menu built (in its 'menu' phase) and plays the intro on it. */
  start(g: Game, o: FlyOpts) {
    this.stop(); this.g = g; this.o = o; this.t = 0; this.k = 0; this.acc = 0; this.done.clear(); this.userT = -9; this.userFire = false; this.cardShown = false; this.vpOk = false; this.rollNow = 0;
    this.seed = hash(MAP.code ?? 0, SIDE.home, SIDE.out, o.low ? 1 : 0, 4471);
    g.phase = 'cut'; g.cutSim = true; g.cutSat = 1; g.human = g.human.map(() => false); g.introT = 0; g.myTeam = o.P; g.quiet = false;
    this.pipe0 = g.pipe; g.pipe = new FlyPipe(g.pipe as Pipeline, this) as any;
    // The game's own step and draw are taken over: this file decides when the world moves (fixed steps on its own dice) and draws once per frame.
    (g as any).update = (dt: number) => this.frame(dt);
    (g as any).vol = (p: THREE.Vector3) => this.vol(p);
    // The outcome is fixed by how hard each side is hit: the side whose body is ridden first takes more, the winners much less.
    (g as any).damage = (t: Unit | Building, amt: number, from: Unit | Building | null, crit = false) => Game.prototype.damage.call(g, t, amt * this.takes(t), from, crit);
    if (o.last) { this.c = null; this.k = Math.round(INTRO.end / INTRO.step); this.t = INTRO.end; g.me = null; this.mode = 'map'; this.mapFrom = null; this.done.add('end'); }
    else { const real = Math.random; Math.random = stream(this.seed ^ 0x7a11); try { this.c = stage(g, o.P, o.E, !!o.low, this.seed); } finally { Math.random = real; } this.mode = 'air'; }
    g.wxSalt = (MAP.code ?? 0) + 7;   // the weather too is the same every time
    if (!o.pic) { this.buildUi(); this.listen(true); }
    if (this.watch) clearInterval(this.watch);
    this.watch = setInterval(() => { const w = (window as any).__ore?.game; if (this.g && w && w !== this.g) this.stop(); }, 300) as any;
  }
  /** Puts everything back: the game's own step, draw and pipeline, the HUD, and the words on screen. Safe to call twice. */
  stop() {
    const g = this.g; if (this.watch) { clearInterval(this.watch); this.watch = 0; } this.listen(false);
    if (g) { delete (g as any).update; delete (g as any).vol; delete (g as any).damage; if (this.pipe0) g.pipe = this.pipe0; this.pipe0 = null; g.shot = null; g.cutSim = false; }
    const hud = document.getElementById('hud'); if (hud) hud.classList.remove('flyhud');
    this.ui?.remove(); this.ui = null; this.labels = []; this.g = null; this.c = null; this.o = null; this.posed = null; this.title = null;
  }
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
    const g = this.g!, dt = INTRO.step, real = Math.random, nr = g.noRender, idw = ids.next; if (this.c) ids.next = this.c.idN; reseed(hash(this.seed, this.k)); Math.random = stream(hash(this.seed ^ 0x51ed, this.k)); this.k++; this.t = this.k * dt;
    try {
      g.noRender = false; this.events();
      const P = this.camP; setEar(P.x, P.z, Math.atan2(this.camL.x - P.x, this.camL.z - P.z));
      if (this.mode === 'fp' && g.me?.alive) this.drive(dt);
      for (const f of new Set([fac(SIDE.home), fac(SIDE.out)])) factionRule(f).fx?.(g, dt);
      const render = g.render; (g as any).render = () => {}; try { Game.prototype.update.call(g, dt); } finally { if ((g as any).render !== render) delete (g as any).render; }
      if (g.staticT > 0) g.staticT = 0;
      if (this.g) this.pose();
    } finally { Math.random = real; g.noRender = nr; if (this.c) { this.c.idN = ids.next; ids.next = idw; } }
  }
  private drawnT = 0;
  private render(dt: number) {
    const g = this.g!; this.drawnT = this.t; this.pose(); g.shot = this.posed ? { pos: this.posed.p, look: this.posed.focus, fov: this.posed.fov } : null;
    if (this.mode === 'fp') { g.shot = null; }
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
    // Nobody the story needs dies before their second: the first body, and the crew at the headquarters, are held above a floor.
    if (t < INTRO.death && b1.alive) b1.hp = Math.max(b1.hp, b1.maxHp * .32);
    for (const u of C.van) if (u.alive) u.hp = Math.max(u.hp, u.maxHp * .45);
    if (t >= INTRO.snap1 && this.once('snap1') && b1.alive) { g.myTeam = C.E; g.seenKinds.add(b1.kind); g.possess(b1, true); g.pitch = -.04; this.mode = 'fp'; g.pipe.flash = 1; try { sfx.jump(); } catch { /* no sound */ } this.tag(b1); }
    // Bodies on the player's side pick out the one the camera rides, so hits land on it.
    if (t >= 13 && t < INTRO.death && b1.alive && Math.floor(t * 2) !== Math.floor((t - INTRO.step) * 2)) { const near = C.armyP.filter(u => u.alive && isFighter(u)).sort((a, b) => a.pos.distanceTo(b1.pos) - b.pos.distanceTo(b1.pos)).slice(0, 3); for (const u of near) if (u.pos.distanceTo(b1.pos) < 30) u.target = b1; }
    if (t >= INTRO.retreat && this.once('retreat')) for (const u of C.armyE) if (u.alive && u !== b1) { u.target = null; u.order = { type: 'amove', x: hq.pos.x + C.perp.x * (u.id % 5 - 2) * 3, z: hq.pos.z + C.perp.z * (u.id % 5 - 2) * 3, pass: true } as any; }
    if (t >= INTRO.death && this.once('death')) {
      if (b1.alive) { const k = C.armyP.filter(u => u.alive).sort((a, b) => a.pos.distanceTo(b1.pos) - b.pos.distanceTo(b1.pos))[0] || null; g.damage(b1, b1.hp + b1.shield + 500, k); if (b1.alive) g.killUnit(b1, k); }
      const e = eyeOf(b1, g.pitch); this.fallP = { p: e.p, q: e.q }; g.me = null; g.staticT = 0; g.myTeam = C.P; g.bodyLayer(b1, true); this.mode = 'fall'; this.untag();
    }
    if (t >= INTRO.lift && this.once('lift')) { this.mode = 'air'; this.fallP = this.fallPose(); try { sfx.zoom(true); } catch { /* no sound */ } }
    if (t >= INTRO.lift + .35 && this.once('show1')) g.bodyLayer(b1, false);
    // The siege: the crew at the headquarters goes at it, and it comes down on a schedule whoever does the damage.
    if (t >= INTRO.siege && this.once('siege')) for (const u of C.van) if (u.alive && u !== g.me) { u.order = { type: 'amove', x: hq.pos.x, z: hq.pos.z }; u.target = hq; }
    if (hq.alive && t < INTRO.fall) { const want = C.H0 * (t < INTRO.siege ? .45 : .45 - .39 * smooth((t - INTRO.siege) / (INTRO.fall - INTRO.siege - .3)));
      if (hq.hp > want + C.H0 * .03 && t >= this.drainT && t >= INTRO.siege) { this.drainT = t + .5; const src = C.van.find(u => u.alive) || null; g.damage(hq, hq.hp - want, src); }
      if (hq.hp < want - C.H0 * .03) hq.hp = want - C.H0 * .03; hq.hp = Math.max(hq.hp, 2); }
    if (t >= INTRO.snap2 - 1.6 && t < INTRO.snap2 && b2.alive) { b2.target = null; b2.order = { type: 'guard', x: b2.pos.x, z: b2.pos.z }; b2.yaw = Math.atan2(hq.pos.x - b2.pos.x, hq.pos.z - b2.pos.z); }
    if (t >= INTRO.snap2 && this.once('snap2') && b2.alive) { g.myTeam = C.P; g.seenKinds.add(b2.kind); g.possess(b2, true); g.pitch = .06; this.mode = 'fp'; g.pipe.flash = 1; try { sfx.jump(); } catch { /* no sound */ } this.tag(b2); }
    if (b2.alive) b2.hp = Math.max(b2.hp, b2.maxHp * .5);
    if (t >= INTRO.fall && this.once('fall') && hq.alive) { g.fallA = Math.atan2(hq.pos.x - b2.pos.x, hq.pos.z - b2.pos.z); g.damage(hq, hq.hp + 5000, g.me || b2); if (hq.alive) g.killBuilding(hq); }
    if (t >= INTRO.sting && this.once('sting')) try { sfx.win(); } catch { /* no sound */ }
    if (t >= INTRO.end - .9 && this.once('untag2')) this.untag();
    // The body the camera just left stays out of its own picture until the camera is clear of its head.
    if (t >= INTRO.end + .7 && this.once('show2') && this.last) g.bodyLayer(this.last, false);
    if (t >= INTRO.end && this.once('end')) { const me = g.me; if (me) { const e = eyeOf(me, g.pitch); this.mapFrom = { p: e.p, l: e.p.clone().addScaledVector(e.fwd, 12), f: 66 }; this.last = me; } g.me = null; this.mode = 'map'; try { sfx.zoom(true); } catch { /* no sound */ } this.untag(); }
  }
  /** First person on autopilot: turns toward the nearest foe (the headquarters, for the second body) and fires in bursts. Moving the mouse
   *  or holding the button hands the body to the player for as long as they keep at it. */
  private drive(dt: number) {
    const g = this.g!, me = g.me!, C = this.c!, mine = this.t - this.userT < 1.4;
    if (mine) { g.lmb = this.userFire; g.updatePlayer(dt, g.pressed); return; }
    let aim: V | null = null, d = 1e9;
    if (me === C.body2 && C.eHQ.alive) { const b = C.eHQ; aim = V3(b.pos.x, b.pos.y + Math.min(b.h * .5, 4), b.pos.z); d = g.distToBox(b, me.pos.x, me.pos.z); }
    else for (const u of g.units) { if (!u.alive || !isEnemy(u.team, me.team) || u.inside) continue; const dd = u.pos.distanceTo(me.pos), off = Math.abs(angDiff(g.yaw, Math.atan2(u.pos.x - me.pos.x, u.pos.z - me.pos.z))); const sc = dd + off * 14; if (dd < 46 && sc < d) { d = sc; aim = V3(u.pos.x, u.pos.y + UNIT[u.kind].bodyY, u.pos.z); } }
    if (aim) {
      const eye = UNIT[me.kind].eye + me.pos.y, wy = Math.atan2(aim.x - me.pos.x, aim.z - me.pos.z), wp = Math.atan2(aim.y - eye, Math.hypot(aim.x - me.pos.x, aim.z - me.pos.z)), dy = angDiff(g.yaw, wy), dp = wp - g.pitch;
      g.yaw += clamp(dy * Math.min(1, dt * 5), -2.4 * dt, 2.4 * dt); g.pitch += clamp(dp * Math.min(1, dt * 5), -1.5 * dt, 1.5 * dt);
      const burst = (this.t * 1.1) % 1.6 < 1.15; g.lmb = Math.abs(dy) < .14 && burst;
    } else g.lmb = false;
    g.mdx = g.mdy = 0; g.updatePlayer(dt, g.pressed);
  }
  /** Sound is heard from the camera, and from high up the battle is quieter. */
  private vol(p: THREE.Vector3) { heardAt(p.x, p.z); const c = this.camP, up = Math.max(0, c.y - T.h(c.x, c.z) - 6), d = Math.hypot(p.x - c.x, p.z - c.z) + up * .55; return Math.max(0, 1 - d / 120) ** 2; }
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
    const C = this.c!, t = this.t, tu = C.tune, F = C.F, uP = C.uP, n = C.perp, M = MAP.mid!, R = MAP.rad!, y0 = (x: number, z: number) => T.h(x, z);
    const at = (base: V, along: number, across: number, up: number) => V3(base.x + uP.x * along + n.x * across, 0, base.z + uP.z * along + n.z * across).setY(y0(base.x + uP.x * along + n.x * across, base.z + uP.z * along + n.z * across) + up);
    if (t < INTRO.snap1 + .01) {
      const sw = tu.swing ?? -.3, cs = Math.cos(sw), sn = Math.sin(sw), dir = V3(uP.x * cs - uP.z * sn, 0, uP.x * sn + uP.z * cs), mid = V3(M[0], 0, M[1]), high = tu.high ?? 220, pass = tu.pass ?? 40;
      const b1 = C.body1, e = this.eyeAt || eyeOf(b1, -.04), fwd = V3(0, 0, -1).applyQuaternion(e.q); const behind = e.p.clone().addScaledVector(fwd, -13).setY(e.p.y + 7);
      const mk = C.mark, mkOff = mk.distanceTo(F) > 18 ? 1 : 0;
      return [
        { t: 0, p: mid.clone().addScaledVector(dir, R + 70).add(V3(0, high, 0)), l: F.clone().lerp(mid, .35), f: 38 },
        { t: 6, p: mid.clone().addScaledVector(dir, R * .5).add(V3(0, high * .8, 0)), l: F.clone(), f: 42 },
        { t: 8.6, p: mkOff ? at(mk, 16, 10, pass) : at(F, 40, 12, pass + 20), l: F.clone().addScaledVector(uP, -10), f: 54 },
        { t: 10.6, p: at(F, -24, 7, 15), l: F.clone().addScaledVector(uP, 8).setY(F.y + 1.5), f: 62 },
        { t: 11.45, p: behind, l: e.p.clone().addScaledVector(fwd, 10), f: 70 },
        { t: INTRO.snap1, p: e.p, l: e.p.clone().addScaledVector(fwd, 10), f: 76, rest: true },
      ];
    }
    const lift = tu.lift ?? 60, b1 = C.body1, b2 = C.body2, f0 = this.fallP!, fw0 = V3(0, 0, -1).applyQuaternion(f0.q);
    const e2 = this.eyeAt || eyeOf(b2, .06), fwd2 = V3(0, 0, -1).applyQuaternion(e2.q), crowd = C.armyP.filter(u => u.alive), cen = crowd.length ? crowd.reduce((a, u) => a.add(u.pos), V3()).divideScalar(crowd.length) : F.clone();
    return [
      { t: INTRO.lift, p: f0.p.clone(), l: f0.p.clone().addScaledVector(fw0, 6), f: 66, rest: true },
      { t: 20.5, p: V3(b1.pos.x - uP.x * 3, b1.pos.y + 11, b1.pos.z - uP.z * 3), l: V3(b1.pos.x, b1.pos.y + .5, b1.pos.z), f: 58 },
      { t: 22.4, p: at(F, 6, C.side * -22, lift), l: cen.clone().lerp(C.eHQ.pos, .45), f: 50 },
      { t: 24.4, p: e2.p.clone().addScaledVector(fwd2, -24).setY(e2.p.y + 22), l: C.eHQ.pos.clone().setY(C.eHQ.pos.y + 3), f: 48 },
      { t: 25.15, p: e2.p.clone().addScaledVector(fwd2, -6).setY(e2.p.y + 3.2), l: e2.p.clone().addScaledVector(fwd2, 12), f: 66 },
      { t: INTRO.snap2, p: e2.p, l: e2.p.clone().addScaledVector(fwd2, 12), f: 76, rest: true },
    ];
  }
  /** The last shot's resting place: high over the middle of the map, the whole disc in frame beside the map card. */
  private overview(az: number): { p: V; l: V; f: number } {
    const M = MAP.mid!, R = MAP.rad!, tilt = ((this.c?.tune.tilt ?? TUNED[MAP.base ?? 0]?.tilt) || 57) * Math.PI / 180, f = 38, ins = this.o?.inset?.() || [0, 0];
    // The distance that fits every point of the rim inside the part of the screen the card leaves free (the frame is shifted to centre on it).
    const asp = (this.g?.pipe.w || 16) / (this.g?.pipe.h || 9), cam = new THREE.PerspectiveCamera(f, asp, 1, 9000), c = V3(M[0], 0, M[1]), limX = 1 - ins[0] - .05, limY = 1 - ins[1] - .07, v = V3();
    const fits = (D: number) => { cam.position.set(c.x + Math.sin(az) * Math.cos(tilt) * D, Math.sin(tilt) * D, c.z + Math.cos(az) * Math.cos(tilt) * D); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; v.set(c.x + Math.cos(a) * R, 0, c.z + Math.sin(a) * R).project(cam); if (Math.abs(v.x) > limX || Math.abs(v.y) > limY || v.z > 1) return false; } return true; };
    let lo = R * .4, hi = R * 9; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; } this.D = hi;
    return { p: V3(c.x + Math.sin(az) * Math.cos(tilt) * hi, Math.sin(tilt) * hi, c.z + Math.cos(az) * Math.cos(tilt) * hi), l: c, f };
  }
  private pose() {
    const g = this.g!, t = this.t, cam = g.cam, out = { p: V3(), l: V3(), f: 50 };
    if (this.mode === 'fp') { this.posed = null; this.camP.copy(cam.position); this.camL.copy(cam.position).add(V3(0, 0, -1).applyQuaternion(cam.quaternion)); this.eyeAt = null; return; }
    let q: THREE.Quaternion | null = null, roll = 0, high = false, off: [number, number] | null = null;
    if (this.mode === 'fall') { const f = this.fallPose(); out.p.copy(f.p); q = f.q; out.f = 66; out.l.copy(f.p).add(V3(0, 0, -6).applyQuaternion(q)); }
    else if (this.mode === 'map') {
      const ins = this.o?.inset?.() || [0, 0], since = t - INTRO.end, ramp = Math.max(0, t - INTRO.settle), spin = .035 * (ramp > 3 ? ramp - 1.5 : ramp * ramp / 6), from = this.mapFrom;
      if (!this.done.has('az')) { this.done.add('az'); this.az0 = from ? Math.atan2(from.p.x - from.l.x, from.p.z - from.l.z) : Math.atan2(-ROAD.dx, -ROAD.dz) * .5 + .6; }
      const ov = this.overview(this.az0 + spin);
      if (from && t < INTRO.settle) { const mid = from.p.clone().add(V3(from.p.x - from.l.x, 0, from.p.z - from.l.z).normalize().multiplyScalar(28)).setY(from.p.y + 46);
        hermite([{ t: INTRO.end, p: from.p, l: from.l, f: from.f, rest: true }, { t: INTRO.end + 1.4, p: mid, l: from.l.clone().lerp(ov.l, .35), f: 56 }, { t: INTRO.settle, p: ov.p, l: ov.l, f: ov.f, rest: true }], t, out); }
      else { out.p.copy(ov.p); out.l.copy(ov.l); out.f = ov.f; }
      // The frame slides to make room for the card as it comes in.
      const k = from ? smooth((t - INTRO.card + .4) / 1.2) : smooth(since / .8); off = [ins[0] * .5 * k, ins[1] * .5 * k]; high = true; if (since < 0) off = null;
    } else {
      const keys = this.keys(); hermite(keys, t, out);
      // A little look-ahead: the eye leads into where the camera is going, except as it settles into a body's eyes.
      const near = Math.min(Math.abs(t - INTRO.snap1), Math.abs(t - INTRO.snap2), Math.abs(t - INTRO.lift)), w = .28 * smooth((near - .5) / 1.2);
      if (w > 0) { const ah = { p: V3(), l: V3(), f: 0 }; hermite(keys, t + .7, ah); const d1 = out.l.clone().sub(out.p), d2 = ah.p.clone().sub(out.p); if (d2.lengthSq() > 4) { const L = d1.length(); d1.normalize().lerp(d2.normalize(), w).normalize(); out.l.copy(out.p).addScaledVector(d1, L); } }
      // Roll into turns: how fast the path bends sideways.
      const h = .12, a = { p: V3(), l: V3(), f: 0 }, b = { p: V3(), l: V3(), f: 0 }; hermite(keys, t - h, a); hermite(keys, t + h, b);
      const vx = (b.p.x - a.p.x) / (2 * h), vz = (b.p.z - a.p.z) / (2 * h), ax2 = (b.p.x - 2 * out.p.x + a.p.x) / (h * h), az2 = (b.p.z - 2 * out.p.z + a.p.z) / (h * h), sp = Math.hypot(vx, vz);
      roll = sp > 2 ? clamp(-(vx * az2 - vz * ax2) / sp * .006, -.13, .13) * smooth((near - .3) / .8) : 0;
      // Clear of rock: the camera rides over any butte or mesa near its path, softly, and never below the ground.
      const settle = smooth((near - .15) / .9); let need = T.h(out.p.x, out.p.z) + 1.2;
      for (const p of g.props) { if (!p.alive || p.h < 2.5) continue; const d = Math.hypot(p.x - out.p.x, p.z - out.p.z) - p.r; if (d > 16) continue; const top = p.h + 3 + T.h(p.x, p.z); need = Math.max(need, top - Math.max(0, d) * .35 * (top > out.p.y + 30 ? .2 : 1)); }
      if (out.p.y < need) out.p.y += (need - out.p.y) * Math.max(settle, out.p.y < T.h(out.p.x, out.p.z) + .4 ? 1 : 0);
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
    // Labels for the last shot: both starts, the ore fields, the landmark.
    const lab = (cls: string, html: string, p: V, pri: number) => { const el = document.createElement('div'); el.className = 'flab ' + cls; el.innerHTML = html; ui.querySelector('.fls')!.appendChild(el); this.labels.push({ el, p, pri }); };
    const o = this.o!, hqP = this.g!.hqs(o.P, false)[0], hqE = this.g!.hqs(o.E, false)[0], tune = TUNED[MAP.base ?? 0] || {};
    const at = (team: number, b: Building | undefined): V => { if (b) return b.pos.clone(); const [x, z] = homeXZ(team); return V3(x, T.h(x, z), z); };
    const where = (p: V) => { const [mx, mz] = MAP.mid!; return compass(p.x - mx, p.z - mz); };
    const pp = at(o.P, hqP), ep = at(o.E, hqE);
    lab('fst fyou', `You start here<small>${FACTION[o.P].name} · ${where(pp)} end</small>`, pp.setY(pp.y + 6), 3);
    lab('fst ffoe', MAP.hid ? `They start out there<small>${FACTION[o.E].name} · nobody has seen where</small>` : `They start here<small>${FACTION[o.E].name} · ${where(ep)} end</small>`, MAP.hid ? V3(MAP.mid![0], 0, MAP.mid![1]) : ep.setY(ep.y + 6), MAP.hid ? 0 : 3);
    for (const s of MAP.sites || []) lab('fore', '<i></i>Ore', V3(s[0], T.h(s[0], s[1]) + 1, s[1]), 1);
    const mk = tune.mark || (MAP as any).mark; const mp = mk ? V3(mk[0], 0, mk[1]) : MAP.arch ? V3(...[roadPt(MAP.arch, 0)[0], 0, roadPt(MAP.arch, 0)[1]] as [number, number, number]) : null;
    if (mp && !MAP.hid) lab('fmk', `<i></i>${(MAP as any).markName || tune.markName || 'The landmark'}`, mp.setY(T.h(mp.x, mp.z) + 8), 2);
  }
  private tag(u: Unit) { const el = this.ui?.querySelector('.ftag') as HTMLElement | null; if (!el) return; const mine = u.team === this.o!.P; el.querySelector('b')!.textContent = UNIT[u.kind].name; el.querySelector('span')!.textContent = `${FACTION[u.team].name} · ${mine ? 'your side' : 'their side'}`; el.classList.toggle('ffoe', !mine); setTimeout(() => el.classList.add('on'), 260); }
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
    // The labels on the last shot follow the ground they name, and give way to each other and to the card.
    const show = this.mode === 'map' && t > (this.mapFrom ? INTRO.card - .6 : INTRO.end + .5) && this.vpOk, ins = this.o?.inset?.() || [0, 0], cw = ui.clientWidth, ch = ui.clientHeight, used: number[][] = [], v = V3();
    for (const L of [...this.labels].sort((a, b) => b.pri - a.pri)) {
      let ok = show; if (ok) { v.copy(L.p).applyMatrix4(this.vp); ok = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1; }
      const x = (v.x * .5 + .5) * cw, y = (-v.y * .5 + .5) * ch, w = L.el.offsetWidth || 60, h = L.el.offsetHeight || 18;
      let r = [x - w / 2, y - h, x + w / 2, y]; if (ok && (r[2] > cw * (1 - ins[0]) - 8 || r[3] > ch * (1 - ins[1]) - 8 || r[0] < 6 || r[1] < 6)) ok = false;
      if (ok) for (let tries = 0; tries < 3; tries++) { const hit = used.some(u => r[0] < u[2] + 4 && r[2] > u[0] - 4 && r[1] < u[3] + 3 && r[3] > u[1] - 3); if (!hit) break; if (tries === 2 || L.pri < 2) { ok = false; break; } r = [r[0], r[1] - h - 4, r[2], r[3] - h - 4]; }
      if (ok) { used.push(r); L.el.style.transform = `translate(${r[0].toFixed(1)}px,${r[1].toFixed(1)}px)`; }
      L.el.classList.toggle('on', ok);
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
  state(): FlyState {
    const g = this.g, C = this.c, p = this.camP, v = V3(); let discIn = false;
    if (this.vpOk && MAP.mid) { discIn = true; const ins = this.o?.inset?.() || [0, 0]; for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; v.set(MAP.mid[0] + Math.cos(a) * MAP.rad!, 0, MAP.mid[1] + Math.sin(a) * MAP.rad!).applyMatrix4(this.vp); if (v.z > 1 || v.x < -1 || v.x > 1 - ins[0] * 2 || Math.abs(v.y) > 1 - ins[1]) discIn = false; } }
    return { on: !!g, t: this.t, shot: this.shotAt(this.t), mode: this.mode, me: g?.me?.id ?? 0, body1: C?.body1.id ?? 0, body1Alive: !!C?.body1.alive, body2: C?.body2.id ?? 0, hqAlive: !!C?.eHQ.alive, hqHp: C ? C.eHQ.hp / C.H0 : 0,
      cam: [p.x, p.y, p.z], camY: p.y, ground: T.h(p.x, p.z), discIn, card: this.cardShown, units: g ? g.units.filter(u => u.alive).length : 0, P: this.o?.P ?? -1, E: this.o?.E ?? -1 };
  }
}
/** The one intro player the menu uses. */
export const fly = new Flyover();

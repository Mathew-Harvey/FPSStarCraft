// The gun in the player's hands: how wide a driven gun throws its shots (spread), how it climbs as it fires (recoil pattern) and comes back
// when the trigger is let go, how fast it comes up to the eye, and how the view model moves on its own springs (kick, sway, landing, sprint).
// Only a body a person drives runs any of this, so it never changes a match nobody plays in. The spread picks its shots with the seeded dice
// (R), as the guns did before, so a recorded match with a player in it plays back the same; the springs are for show and use no dice at all.
// Per-match state lives in a WeakMap keyed by the Game (a server or a replay runs many games).
import * as THREE from 'three';
import { R } from './gfx';
import type { Game } from './game';
import type { VmPose } from './core/registry';
import { moveK } from './moveplay';
import { heldItem, FAMILY_KIND } from './loot/play';
import { STOCK, type GunItem } from './loot/items';
import { KINDS, STYLE, PULSE, type Style } from './sides/table';

/** How one driven gun aims. Angles are radians: a spread is the half-angle of the cone the shot can land in. */
export interface Aim {
  /** Spread from the hip and fully aimed down the sights, standing still with the gun settled. */ hip: number; ads: number;
  /** Spread added by each shot, the most it can add up to, and how fast it goes away (radians a second) once the gun has had its
   *  fire-rate gap. Fast: a full bloom is gone in about a quarter of a second. */ add: number; max: number; rec: number;
  /** Spread added at walking speed (more when faster), and in the air; and what a crouch multiplies the whole cone by. */ move: number; air: number; crouch: number;
  /** Seconds to bring the gun up to the eye (and the same to lower it). */ adsT: number;
  /** The recoil pattern: how far each shot of a magazine pushes the aim up (pitch) and right (yaw), by shot number. The same every magazine. */ pat: [number, number][];
  /** What the pattern is multiplied by when fully aimed. */ adsPat: number;
  /** How fast the aim goes back to where the burst started once the trigger is let go: a share of what is left, a second. */ back: number;
  /** The camera's own kick each shot (radians, for show only: it does not move the aim). */ cam: number;
  /** The view model's kick each shot: back toward the eye (m), muzzle up (rad), roll (rad). */ vm: [number, number, number];
}
/** A pattern of `n` shots built from three stretches: [shots, pitch each, yaw each]. */
const pattern = (n: number, parts: [number, number, number][]): [number, number][] => { const out: [number, number][] = []; for (const [k, p, y] of parts) for (let i = 0; i < k && out.length < n; i++) out.push([p, y]); while (out.length < n) out.push(out[out.length - 1]); return out; };
/** Every driven gun's aim, by the kind that carries it. */
export const AIM: Record<string, Aim> = {
  // Rifle: climbs fast for six shots, then drifts right for eight, then back left.
  linesman: { hip: .02, ads: 0, add: .0035, max: .03, rec: .12, move: .022, air: .05, crouch: .7, adsT: .18, adsPat: .6, back: 9, cam: .006,
    pat: pattern(24, [[1, .0105, 0], [1, .0100, .0006], [1, .0095, -.0004], [1, .0088, .0008], [1, .008, 0], [1, .007, .001], [8, .0035, .0028], [10, .0022, -.0032]]), vm: [.035, .05, .02] },
  // Long Rifle: one big lift a shot, a little to the right.
  longshot: { hip: .05, ads: 0, add: .03, max: .05, rec: .2, move: .05, air: .1, crouch: .7, adsT: .3, adsPat: .7, back: 6, cam: .03,
    pat: pattern(5, [[5, .045, .004]]), vm: [.09, .16, .04] },
  // Rivet Pistol: a sharp hop each shot, left then right.
  patch: { hip: .016, ads: 0, add: .006, max: .03, rec: .12, move: .012, air: .04, crouch: .75, adsT: .12, adsPat: .6, back: 10, cam: .006,
    pat: pattern(14, [[1, .013, .0015], [1, .012, -.0015], [1, .011, .0015], [1, .01, -.0015], [10, .009, 0]]).map(([p, y], i) => [p, i >= 4 ? (i % 2 ? -.0012 : .0012) : y] as [number, number]), vm: [.03, .09, .03] },
  // Scattergun: the cone is the pellets' spread, wide from the start.
  breacher: { hip: .065, ads: .065, add: 0, max: 0, rec: 1, move: .01, air: .03, crouch: .85, adsT: .2, adsPat: 1, back: 7, cam: .03,
    pat: pattern(6, [[6, .03, .003]]), vm: [.07, .12, .05] },
  // Autocannon: the barrels take turns, so the kick goes left, right, left.
  gantry: { hip: .012, ads: .006, add: .002, max: .012, rec: .05, move: .008, air: .02, crouch: 1, adsT: .2, adsPat: .8, back: 8, cam: .008,
    pat: pattern(12, [[12, .012, 0]]).map(([p], i) => [p, i % 2 ? -.002 : .002] as [number, number]), vm: [.04, .03, .02] },
};
// The driven Veyl and Gloam fighters (src/sides/table.ts): each style's spread, bloom, climb and kicks, laid on every kind of that style.
// Beams wander slowly while held; bolts and slams lift once; pulses climb like a light rifle; thrown quills and globs nod the head;
// blades and bites have no cone (they hit what is in front) and no climb.
const SIDE_AIM: Record<Style, Omit<Aim, 'hip' | 'ads' | 'adsT'>> = {
  beam: { add: 0, max: 0, rec: 1, move: .016, air: .04, crouch: .8, adsPat: .5, back: 8, cam: .0008, pat: pattern(60, [[60, .0005, .0003]]), vm: [.004, .006, .004] },
  bolt: { add: .012, max: .02, rec: .2, move: .02, air: .05, crouch: .7, adsPat: .6, back: 7, cam: .02, pat: pattern(8, [[8, .026, .003]]), vm: [.06, .12, .03] },
  pulse: { add: PULSE.bloom, max: PULSE.bloomMax, rec: PULSE.bloomRec, move: .014, air: .04, crouch: .75, adsPat: .6, back: 9, cam: .004, pat: pattern(30, [[4, .006, .001], [26, .003, -.0015]]), vm: [.025, .04, .02] },
  blade: { add: 0, max: 0, rec: 1, move: 0, air: 0, crouch: 1, adsPat: 1, back: 9, cam: .01, pat: pattern(1, [[1, 0, 0]]), vm: [0, 0, 0] },
  slam: { add: 0, max: 0, rec: 1, move: 0, air: 0, crouch: 1, adsPat: .7, back: 6, cam: .03, pat: pattern(4, [[4, .02, 0]]), vm: [.05, .1, .02] },
  bite: { add: 0, max: 0, rec: 1, move: 0, air: 0, crouch: 1, adsPat: 1, back: 9, cam: .01, pat: pattern(1, [[1, 0, 0]]), vm: [0, 0, 0] },
  tusk: { add: 0, max: 0, rec: 1, move: 0, air: 0, crouch: 1, adsPat: 1, back: 9, cam: .02, pat: pattern(1, [[1, 0, 0]]), vm: [0, 0, 0] },
  quill: { add: .004, max: .02, rec: .15, move: .016, air: .04, crouch: .75, adsPat: .6, back: 9, cam: .006, pat: pattern(12, [[12, .008, .001]]), vm: [.03, .05, .02] },
  spine: { add: 0, max: 0, rec: 1, move: 0, air: 0, crouch: 1, adsPat: 1, back: 8, cam: .02, pat: pattern(4, [[4, .01, 0]]), vm: [.03, .06, .02] },
  spit: { add: .006, max: .03, rec: .15, move: .018, air: .04, crouch: .75, adsPat: .6, back: 8, cam: .008, pat: pattern(10, [[10, .012, 0]]), vm: [.04, .07, .03] },
  lob: { add: .008, max: .03, rec: .12, move: .02, air: .05, crouch: .75, adsPat: .6, back: 7, cam: .012, pat: pattern(10, [[10, .018, 0]]), vm: [.05, .09, .03] },
};
for (const k in KINDS) { const st = KINDS[k].style, S = STYLE[st]; AIM[k] = { hip: S.hip, ads: S.aim, adsT: S.adsT, ...SIDE_AIM[st] }; }
// The fliers (stage 9b): each its own row on top of its style's, where they shared one. A flier is always moving through the air, so its
// spread does not grow in the air (air 0); its sway (move) is by how steady a gun platform it is, its kicks by its weight.
const FLIER_AIM: Record<string, Partial<Aim>> = {
  prism: { move: .01, cam: .0006, vm: [.003, .004, .006] },          // a slow, steady crystal: barely wanders while it moves
  omen: { move: .014, cam: .001, vm: [.004, .006, .008] },
  cantus: { move: .008, cam: .0005, vm: [.002, .003, .004], adsT: .26 },   // the great choir ship: the steadiest of all, slow to focus
  swift: { move: .02, cam: .005, vm: [.03, .05, .03], adsT: .13 },  // a darting fighter: quick to focus, shakes as it fires
  shard: { move: .024, cam: .003, vm: [.02, .03, .03], adsT: .12 },
  gnatwing: { cam: .014 },                                            // a bite on the wing jolts the view more than one on foot
  bloater: { move: .012, cam: .016, vm: [.06, .1, .03], adsT: .26 },  // a heavy sac: steady to aim, every lob heaves it
};
for (const k in FLIER_AIM) if (AIM[k]) AIM[k] = { ...AIM[k], air: 0, ...FLIER_AIM[k] };
/** The aim of the gun in the driven body's hands: the body's own row above, or for a found gun (src/loot/play.ts) its family's stock row with
 *  the spread scaled by the gun's hip and aimed spread against its family's stock, the climb and kicks by its kick, and the time to aim by its
 *  own. Kept per gun, so each costs one object. */
export function aimOf(g: Game): Aim | undefined {
  const me = g.me; if (!me) return undefined; const it = heldItem(g); if (!it || (it.kind !== 'gun' && !(KINDS[me.kind] && it.family === KINDS[me.kind].family))) return AIM[me.kind];
  if (it.kind !== 'gun') { const key = it.code * 64 + Object.keys(KINDS).indexOf(me.kind); let t = FOUND_AIM.get(key); if (!t) FOUND_AIM.set(key, t = { ...AIM[me.kind], ads: AIM[me.kind].ads * it.focus }); return t; }   // a Tuning or Graft: its own focus spread
  let a = FOUND_AIM.get(it.code); if (a) return a;
  const base = AIM[FAMILY_KIND[it.family]], st = STOCK[it.family] as GunItem, sk = it.spread.hip / st.spread.hip, ak = st.spread.ads > 0 ? it.spread.ads / st.spread.ads : 1, kk = it.kick / st.kick;
  const pat = base.pat.map(([p, y]) => [p * kk, y * kk] as [number, number]); while (pat.length < it.mag * it.burst) pat.push(pat[pat.length - 1]);
  a = { ...base, hip: base.hip * sk, ads: base.ads * ak, add: base.add * sk, max: base.max * sk, adsT: base.adsT * it.adsTime / st.adsTime, pat, cam: base.cam * kk, vm: base.vm.map(x => x * Math.sqrt(kk)) as [number, number, number] };
  FOUND_AIM.set(it.code, a); return a;
}
const FOUND_AIM = new Map<number, Aim>();
/** How fast a gun with no row above (or a body with no gun) comes up to the eye. */
export const ADS_T = .18;

/** One damped spring: where it is and how fast it moves. */
interface Spring { x: number; v: number }
const S = (): Spring => ({ x: 0, v: 0 });
interface State {
  /** How far the gun is up to the eye, 0 to 1, before the ease curve. */ adsP: number;
  /** Spread added by the shots fired, and when the last one went. */ bloom: number; last: number;
  /** Shot number in the pattern; how far the punch has moved the aim from where the burst started (what the player has not pulled back). */ shot: number; oweP: number; oweY: number;
  /** Spread a gun outside the table reported this frame (src/factions/ironhold/kit.ts), and when. */ ext: number; extT: number;
  /** The view model's springs: back, muzzle up, roll, drop, yaw lag; the camera's kick; the eye's dip on landing. */ bk: Spring; rise: Spring; roll: Spring; drop: Spring; yaw: Spring; cam: Spring; dip: Spring;
  /** Shot kicks and landings waiting for the next drawn frame to give them to the springs. */ kickQ: number; kickN: number; landQ: number;
}
const STATE = new WeakMap<Game, State>();
const st = (g: Game) => { let s = STATE.get(g); if (!s) STATE.set(g, s = { adsP: 0, bloom: 0, last: -9, shot: 0, oweP: 0, oweY: 0, ext: -1, extT: -9, bk: S(), rise: S(), roll: S(), drop: S(), yaw: S(), cam: S(), dip: S(), kickQ: 0, kickN: 0, landQ: 0 }); return s; };
/** Puts a new body's gun at rest: settled, lowered, no burst under way. */
export function resetGun(g: Game) { STATE.delete(g); }

/** The ease curve the gun comes up to the eye on: slow out of the hip, fast in the middle, settling into the sight. */
export const easeAds = (p: number) => p * p * (3 - 2 * p);
/** Moves the gun toward the eye (aiming) or away, at the gun's own pace, and sets g.ads to the eased amount. */
export function adsStep(g: Game, aiming: boolean, dt: number) {
  const s = st(g), T = aimOf(g)?.adsT || ADS_T; s.adsP = Math.max(0, Math.min(1, s.adsP + (aiming ? 1 : -1) * dt / T)); g.ads = easeAds(s.adsP);
}
/** The mouse moved the aim by dPitch, dYaw this frame. Pulling against the punch takes that much off what the gun will bring back. */
export function aimInput(g: Game, dPitch: number, dYaw: number) {
  const s = st(g);
  if (s.oweP > 0 && dPitch < 0) s.oweP = Math.max(0, s.oweP + dPitch); else if (s.oweP < 0 && dPitch > 0) s.oweP = Math.min(0, s.oweP + dPitch);
  if (s.oweY > 0 && dYaw < 0) s.oweY = Math.max(0, s.oweY + dYaw); else if (s.oweY < 0 && dYaw > 0) s.oweY = Math.min(0, s.oweY + dYaw);
}
/** Once a frame for the driven body: the spread settles after the gun's fire-rate gap, and once the trigger has been let go (no shot for a
 *  little over the gap) the aim goes back to where the burst started, less what the player pulled back, and the pattern starts again. */
export function aimTick(g: Game, dt: number) {
  const me = g.me; if (!me) return; const s = st(g), A = aimOf(g), gun = g.weapon(), gap = gun ? gun.cd : .2, since = g.time - s.last;
  if (A && since > gap) s.bloom = Math.max(0, s.bloom - A.rec * dt);
  if (since > gap + .06 || !g.lmb && since > .05) {
    s.shot = 0; if (!A) { s.oweP = s.oweY = 0; return; }
    // a share of what is left each second, and never slower than 0.03 rad a second, so it gets all the way back and stops
    const back = (o: number) => { const m = Math.min(Math.abs(o), Math.max(Math.abs(o) * A.back, .03) * dt); return Math.sign(o) * m; };
    if (s.oweP) { const m = back(s.oweP), was = g.pitch; g.pitch = Math.max(-1.45, Math.min(1.45, g.pitch - m)); s.oweP -= m; if (g.pitch === was) s.oweP = 0; }
    if (s.oweY) { const m = back(s.oweY); g.yaw -= m; s.oweY -= m; }
  }
}
/** The driven body's spread right now, in radians (the half-angle of the cone). -1 for a body with no gun to aim. */
export function cone(g: Game) {
  const me = g.me; if (!me) return -1; const s = st(g), A = aimOf(g);
  if (!A) return s.extT > g.time - .5 ? s.ext : -1;
  const mv = moveK(g), base = A.hip + (A.ads - A.hip) * g.ads;
  return (base + s.bloom * (1 - .4 * g.ads) + A.move * Math.min(1.5, mv) + (g.footY > .05 ? A.air : 0)) * (g.crouchK > .5 ? A.crouch : 1);
}
/** A gun outside the table (src/factions/ironhold/kit.ts) says how wide its shots go, so the crosshair can show it. */
export function noteCone(g: Game, rad: number) { const s = st(g); s.ext = rad; s.extT = g.time; }
/** A shot's direction: somewhere in a cone of half-angle `c` around `dir`, spread evenly over the cone's face. A cone of 0 is dead on and
 *  throws no dice. */
export function spreadDir(dir: THREE.Vector3, c: number, out: THREE.Vector3) {
  out.copy(dir); if (c <= 1e-6) return out;
  const r = Math.tan(c) * Math.sqrt(R(0, 1)), a = R(0, Math.PI * 2), up = Math.abs(dir.y) < .95;
  // two directions across the shot: side = dir x up (up is straight up, or along x for a shot fired nearly straight up or down), top = side x dir
  const ux = up ? 0 : 1, uy = up ? 1 : 0; let sx = -dir.z * uy, sy = dir.z * ux, sz = dir.x * uy - dir.y * ux; const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
  const tx = sy * dir.z - sz * dir.y, ty = sz * dir.x - sx * dir.z, tz = sx * dir.y - sy * dir.x, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
  out.x += sx * ca + tx * sa; out.y += sy * ca + ty * sa; out.z += sz * ca + tz * sa;
  return out.normalize();
}
/** A shot has gone: the aim takes the pattern's next push (and keeps a note of it, to bring back later), the spread blooms, and the camera
 *  and the view model are given their kick for the next drawn frame. */
export function punch(g: Game) {
  const me = g.me; if (!me) return; const s = st(g), A = aimOf(g); if (!A) return;
  const [pp, py] = A.pat[Math.min(s.shot, A.pat.length - 1)], k = 1 + (A.adsPat - 1) * g.ads, was = g.pitch;
  g.pitch = Math.min(1.45, g.pitch + pp * k); s.oweP += g.pitch - was; g.yaw -= py * k; s.oweY -= py * k;
  s.shot++; s.last = g.time; s.bloom = Math.min(A.max, s.bloom + A.add); s.kickQ += 1; s.kickN++;
}
/** The body has landed from a fall at `speed` metres a second: the view and the gun dip. */
export function land(g: Game, speed: number) { st(g).landQ = Math.max(st(g).landQ, Math.min(1, speed / 9)); }
/** Where the pattern is (for tests): shot number and what the gun will bring back, pitch and yaw. */
export const burst = (g: Game) => { const s = st(g); return { shot: s.shot, oweP: s.oweP, oweY: s.oweY, bloom: s.bloom }; };

// ------------------------------------------------------------ the springs (for show: drawn frames only)
/** How stiff the springs are (per second squared) and how much they are damped (1 settles with no overshoot; under 1 overshoots a little). */
export const SPRING = { k: 230, damp: .55, camK: 300, camDamp: .7 };
const step = (p: Spring, to: number, k: number, z: number, dt: number) => { const c = 2 * Math.sqrt(k) * z; p.v += (-(p.x - to) * k - p.v * c) * dt; p.x += p.v * dt; };
/** Moves the springs on by one drawn frame. Shots and landings queued since the last frame go in as kicks. */
export function vmTick(g: Game, dt: number) {
  const me = g.me; if (!me) return; const s = st(g), A = aimOf(g), K = SPRING;
  if (s.kickQ > 0) {
    const n = Math.min(3, s.kickQ), w = 1 - .45 * g.ads, [b, r, l] = A ? A.vm : [.03, .05, .02], kk = Math.sqrt(K.k) * 1.6;
    s.bk.v += b * kk * w * n; s.rise.v += r * kk * w * n; s.roll.v += l * kk * w * (s.kickN % 2 ? 1 : -1); s.cam.v += (A ? A.cam : .005) * Math.sqrt(K.camK) * 1.6 * n; s.kickQ = 0;
  }
  if (s.landQ > 0) { s.dip.v += s.landQ * 1.1; s.drop.v += s.landQ * .9; s.landQ = 0; }
  const sprint = g.keys.has('ShiftLeft') && me.moving && g.ads < .3 && g.footY <= .05, cr = g.crouchK;
  // targets: sprinting lowers the gun and tips it over, a crouch drops it a little, turning makes it lag behind the view
  const tDrop = sprint ? .06 : cr * .012, tRoll = sprint ? .42 : cr * .06, tRise = sprint ? -.3 : 0, tYaw = -g.swayX * 1.4;
  for (let left = Math.min(dt, .1); left > 1e-6; left -= 1 / 120) {
    const h = Math.min(left, 1 / 120);
    step(s.bk, 0, K.k, K.damp, h); step(s.rise, tRise, K.k, K.damp, h); step(s.roll, tRoll, K.k * .6, K.damp, h); step(s.drop, tDrop, K.k * .7, K.damp, h); step(s.yaw, tYaw, K.k, .8, h);
    step(s.cam, 0, K.camK, K.camDamp, h); step(s.dip, 0, K.k * .5, .75, h);
  }
}
/** The camera's own kick (radians up, for show; the aim does not move with it). */
export const camKick = (g: Game) => st(g).cam.x;
/** How far the eye has dipped on landing (metres down). */
export const eyeDip = (g: Game) => st(g).dip.x * .12;
/** The pose function the view functions are handed (src/core/registry.ts VmPose): the gun's rest and aimed poses, blended by `k`, with its
 *  walk bob, sway and the springs on top; `kick` and `dip` are what the view function adds of its own (a reload, a pump, a bash). */
export function vmPose(g: Game): VmPose {
  const me = g.me!, s = st(g);
  return (m, k, kick, dip) => {
    const a = m.userData.rest, b = m.userData.ads || a, mv = me.moving && g.footY <= .05 ? 1 - k * .8 : 0, w = 1 - k * .75, dr = s.drop.x * (1 - k * .9); m.visible = true;
    m.position.set(a[0] + (b[0] - a[0]) * k + Math.cos(g.bob) * .008 * mv + g.swayX * w,
      a[1] + (b[1] - a[1]) * k + Math.sin(g.bob * 2) * .006 * mv - dip - g.drawT * .9 + g.swayY * w - dr - s.dip.x * .04,
      a[2] + (b[2] - a[2]) * k + kick + s.bk.x);
    m.rotation.set(a[3] + (b[3] - a[3]) * k + kick * 1.6 - dip * 2.4 - g.drawT * 1.6 + g.swayY * 2 * w + s.rise.x * (1 - k * .5) - dr * 1.5,
      a[4] + (b[4] - a[4]) * k + s.yaw.x * w,
      a[5] + (b[5] - a[5]) * k + dip * 1.2 + s.roll.x * w);
  };
}

// ------------------------------------------------------------ the field of view
/** The vertical field of view (degrees) that gives `h` degrees across a 16:9 screen. The default 100 is the 68 the game has always used. */
export const vfov = (h: number) => 2 * Math.atan(Math.tan(h * Math.PI / 360) * 9 / 16) * 180 / Math.PI;
/** Limits of the Options slider (degrees across). */
export const FOV = { min: 70, max: 120, def: 100 };
// ---- slim HUD (stage 7): the view model's own field of view
/** The view model's own field of view (degrees across a 16:9 screen) for each Options size: small, normal, large (large is the size the gun
 *  was always drawn at, with the default field of view of 100). A wider one draws the gun smaller. `off` moves the gun right and down (metres in front of the eye, shrinking to nothing as the gun comes up to aim). */
export const VMFOV = { size: [118, 108, 100], off: [[.02, -.03], [.008, -.014], [0, 0]] as [number, number][] };
/** Stretches the box the view models hang in (g.vmBox) across and up by the ratio of the camera's field of view to the view model's own, so
 *  the gun is drawn as a camera with the view model's field of view would draw it: a wide field of view no longer pulls it long and thin.
 *  Sprinting, a hop, aiming and recoil widen or narrow the view model's field of view by as much as they do the camera's. For show only: it runs
 *  only for a body a person drives, never on the server. */
export function vmFit(g: Game, cam: THREE.PerspectiveCamera, fv: number) {
  const i = Math.max(0, Math.min(2, g.vmSize | 0)), own = g.fitFov(vfov(VMFOV.size[i])), f = Math.max(5, Math.min(150, cam.fov - g.fitFov(fv) + own));
  const k = Math.tan(cam.fov * Math.PI / 360) / Math.tan(f * Math.PI / 360), o = VMFOV.off[i], a = 1 - Math.min(1, g.ads);
  let box = g.vmBox; if (!box) { box = g.vmBox = new THREE.Group(); g.cam.add(box); }
  for (const key in g.vm) if (g.vm[key].parent !== box) box.add(g.vm[key]);   // view models made later (src/factions/veyl/look/wire.ts) hang on the camera until here
  box.scale.set(k, k, 1); box.position.set(o[0] * k * a, o[1] * k * a, 0);
}
// ---- end slim HUD
/** A cone of half-angle `c` (radians) on a screen `h` pixels tall drawn with vertical field of view `fov` (degrees): its radius in pixels. */
export const conePx = (c: number, fov: number, h: number) => Math.tan(c) / Math.tan(fov * Math.PI / 360) * h / 2;

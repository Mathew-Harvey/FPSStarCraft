// Where a body can be hit, for the first-person hit test (Game.ray). Each body has three shapes: a weak point (a ball), a chest (a capsule
// standing upright: a ball swept from a low point to a high one) and its legs (a ball). A shot that meets the weak point counts as a weak-point
// hit (Hit.head is true, Hit.part is 'weak'), and a driven gun multiplies its damage by its `crit` (src/core/registry.ts Weapon and Shot).
// Only the first-person guns use these shapes: bots never cast a ray to hit, so nothing here changes a match nobody plays in.
//
// Heights are metres above the body's feet (its terrain height and its flying height are added on), `fwd` is metres toward the way the body
// faces, `side` metres to its right. The numbers were read off the models' named parts (head, halo) as the game builds them.
import { UNIT, type Kind } from './data';

/** What a weak-point hit multiplies by for the Veyl and Gloam bodies' plain driven attacks (src/factions/veyl/units.ts driveNew, src/factions/gloam/roster.ts
 *  driveSpit), the same x2 the Ironhold kit guns use (kit.ts driveGun). Their rows in the match server's table (veyl/arms.ts, gloam/arms.ts) allow for it. */
export const DRIVE_WEAK = 2;
/** One body's weak point: height, metres forward, radius, metres to the right. */
export type Weak = [y: number, fwd: number, r: number, side?: number];
/** A body's chest: the capsule's low and high centres and its radius. */
export type Chest = [y0: number, y1: number, r: number];
/** A body's legs: the ball's height and radius. */
export type Legs = [y: number, r: number];
export interface Shape { weak: Weak; chest: Chest; legs: Legs }

/** Weak points by kind. People (Ironhold crews and riders) have a head, smaller than the old head ball (0.46 m for a Linesman, now 0.19 m).
 *  Veyl bodies have the halo ring over the head, or the lens at the front of a hull for the flyers with no upper body. Gloam bodies have the
 *  eye cluster at the front of the head, or the gas sac on the ones that carry one. Machines and fliers have the cockpit or the vent. */
export const WEAK: Partial<Record<Kind, Weak>> = {
  // Ironhold: people
  rigger: [1.78, .05, .19], linesman: [1.8, .05, .19], longshot: [1.8, .05, .19], patch: [1.8, .05, .19], sapper: [1.74, .05, .19],
  breacher: [2.0, .05, .22],
  dustbike: [1.68, .05, .19],   // the rider's head over the handlebars
  // Ironhold: machines
  gantry: [3.05, .35, .42], gantryflak: [3.05, .35, .42],   // the cockpit's glass in the front of the hull
  hauldrone: [1.05, .55, .22],                                // the camera eye on the nose
  piledriver: [2.15, -.2, .32, -.62], piledriverset: [2.15, -.2, .32, -.62],   // the driver's head out of the cab hatch
  flakwalker: [1.75, .55, .32], flakkite: [1.75, .55, .32],   // the pilot's open cockpit
  gadfly: [1.4, 1.2, .32], surveyor: [1.0, 1.0, .32], hopper: [1.6, 2.2, .42],   // the cockpit in the nose
  claimbarge: [2.6, -3.6, .6],                                // the wheelhouse at the stern
  staketurret: [.98, 0, .24], shaftmine: [.15, 0, .3],       // the gun's sight box; the mine's fuse
  // Veyl: the halo ring above and behind the head
  tender: [1.9, -.4, .26], cantor: [2.44, -.32, .28], lancer: [2.2, -.36, .27], tuner: [2.35, -.06, .27], mute: [1.96, -.02, .26],
  choirmaster: [2.93, -.45, .3], chord: [3.75, -.5, .45], knell: [2.2, -.3, .3], omen: [2.8, -.3, .3], warden: [4.4, -.7, .55],
  cantus: [6.2, -.9, .75], reedwalker: [6.7, 0, .55],
  bell: [2.72, .05, .32],      // the bell's head is its weak point: its halo hangs inside the bell
  listener: [1.4, .3, .3],     // the listening lens on the front
  // Veyl: the lens at the front of the hull, for the flyers with no upper body
  ferry: [2.15, 2.0, .38], swift: [1.72, .85, .3], prism: [2.4, 1.9, .38], lyre: [3.2, 3.3, .5], shard: [1.2, .42, .2],
  // Gloam: the eye cluster on the front of the head
  grazer: [.5, .42, .17], snapper: [.62, .52, .17], quillback: [2.0, .55, .24], mulcher: [1.45, 1.7, .36], keeper: [1.98, .5, .24],
  shellback: [.52, .78, .18], needler: [.76, 1.34, .2], seeder: [.64, 1.04, .2], husk: [.42, .28, .14], pup: [.27, .26, .12],
  gnatwing: [.62, .64, .19], hooksail: [.5, .82, .22],
  // Gloam: the gas sac, on the bodies that carry one
  blister: [.86, -.08, .28], lobber: [1.56, -.13, .38], smother: [2.0, -.05, .3], bloater: [1.4, 0, .42], sower: [2.1, 0, .45],
  drifter: [1.2, 0, .45], lookoutsac: [2.9, 0, .45], puffwalk: [3.4, 0, .45], stingerwalk: [2.6, .3, .4],
};

/** A body's three hit shapes. A kind with nothing listed gets a weak point at its head height (`headY`), a quarter of its body's width. */
export function shapeOf(kind: Kind): Shape {
  const st = UNIT[kind], w = WEAK[kind] || [st.headY, 0, Math.max(.14, st.rad * .28)] as Weak;
  // The chest stands from a little under the old body ball's middle up to the bottom of the weak point (or its own middle, if that is higher).
  const top = Math.max(st.bodyY, Math.min(st.headY, w[0]) - w[2] - st.rad * .45);
  return { weak: w, chest: [st.bodyY * .8, top, st.rad * .85], legs: [st.bodyY * .35, st.rad * .7] };
}
const CACHE = new Map<Kind, Shape>();
/** The shapes, worked out once per kind. */
export const shape = (kind: Kind) => { let s = CACHE.get(kind); if (!s) CACHE.set(kind, s = shapeOf(kind)); return s; };

/** Distance along a ray (origin o, unit direction d) to a ball, or -1 when it misses. */
export function ball(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, cx: number, cy: number, cz: number, r: number) {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz, b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r, disc = b * b - c;
  if (disc < 0) return -1; const t = -b - Math.sqrt(disc); return t > 0 ? t : -1;
}
/** Distance along a ray to an upright capsule (a ball of radius r swept from height y0 to y1 at x, z), or -1 when it misses. */
export function capsule(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, x: number, y0: number, y1: number, z: number, r: number) {
  // The side of the upright cylinder first, then the two end balls.
  let best = -1; const ox = o.x - x, oz = o.z - z, a = d.x * d.x + d.z * d.z;
  if (a > 1e-9) { const b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r, disc = b * b - a * c; if (disc >= 0) { const t = (-b - Math.sqrt(disc)) / a, y = o.y + d.y * t; if (t > 0 && y >= y0 && y <= y1) best = t; } }
  for (const yc of [y0, y1]) { const t = ball(o, d, x, yc, z, r); if (t > 0 && (best < 0 || t < best)) best = t; }
  return best;
}
/** How a body stands for the hit test: `lift` is metres added to every height (terrain, flight, a jump) and `squash` scales every height
 *  (1 standing, under 1 crouched). */
export interface Pose { x: number; z: number; yaw: number; lift: number; squash: number }
/** The ray against one body's three shapes. Returns the nearest hit and which shape, or null. A ray that passes through the weak point counts
 *  as a weak-point hit when the weak point is no deeper than its own width behind the first shape it meets, so a ball half sunk into the chest
 *  is still a fair target from the front. */
export function hitBody(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, kind: Kind, p: Pose): { t: number; part: 'weak' | 'chest' | 'legs' } | null {
  const s = shape(kind), [wy, wf, wr, ws = 0] = s.weak, sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), q = p.squash, L = p.lift;
  const tw = ball(o, d, p.x + sn * wf + cs * ws, L + wy * q, p.z + cs * wf - sn * ws, wr);
  const tc = capsule(o, d, p.x, L + s.chest[0] * q, L + Math.max(s.chest[0], s.chest[1]) * q, p.z, s.chest[2]);
  const tl = ball(o, d, p.x, L + s.legs[0] * q, p.z, s.legs[1]);
  let tb = -1; for (const t of [tc, tl]) if (t > 0 && (tb < 0 || t < tb)) tb = t;
  if (tw > 0 && (tb < 0 || tw <= tb + wr * 2)) return { t: tb > 0 ? Math.min(tw, tb) : tw, part: 'weak' };
  if (tb < 0) return null; return { t: tb, part: tb === tc ? 'chest' : 'legs' };
}

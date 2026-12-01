// The arc of a thrown or lobbed shot, in one place (stage 9b): the grenades and shells in flight (Game.updateProjs), the Gloam's quills, spit
// and lobbed globs (src/sides/drive.ts flyShots) and the arc guide that shows where the next one will land (src/sides/show.ts) all step a
// shot with arcStep, so the guide and the shot cannot disagree. Pure maths: no three.js scene, no DOM, no dice.
import type * as THREE from 'three';

/** Gravity on grenades and lobbed shells (m/s²), as Game.updateProjs has always used. */
export const NADE_G = 20;
/** A grenade or shell bursts once it is this low (m), whatever the ground under it (as Game.updateProjs has always done). */
export const NADE_FLOOR = .12;
/** One step of a shot in flight, `dt` seconds: gravity on its speed, then its speed on its place (the order the game has always used). */
export function arcStep(p: THREE.Vector3, v: THREE.Vector3, grav: number, dt: number) { v.y -= grav * dt; p.addScaledVector(v, dt); }
/** Where a shot thrown from `p0` at `v0` comes down: stepped `dt` at a time with arcStep until `landed(p)` says so or `maxT` seconds pass.
 *  `out`, if given, gets the path's points (x, y, z, ...) up to its length; the result is the landing point (into `land`) and how many
 *  points were written. `p0` and `v0` are not changed. */
export function arcLand(p0: THREE.Vector3, v0: THREE.Vector3, grav: number, dt: number, landed: (p: THREE.Vector3) => boolean, land: THREE.Vector3, out?: Float32Array, maxT = 4) {
  const p = p0.clone(), v = v0.clone(), every = out ? Math.max(1, Math.ceil(maxT / dt / (out.length / 3))) : 1; let n = 0, i = 0;
  for (let t = 0; t < maxT; t += dt, i++) {
    const was = p.clone(); arcStep(p, v, grav, dt);
    if (landed(p)) { land.copy(p); if (out && n < out.length / 3) { out[n * 3] = p.x; out[n * 3 + 1] = p.y; out[n * 3 + 2] = p.z; n++; } return { land, n, t: t + dt, from: was }; }
    if (out && i % every === 0 && n < out.length / 3) { out[n * 3] = p.x; out[n * 3 + 1] = p.y; out[n * 3 + 2] = p.z; n++; }
  }
  land.copy(p); return { land, n, t: maxT, from: p };
}

/** The arc guide's setting (Options, "Arc guides"): 0 On (while the fire button is held or the body is braced), 1 Braced only, 2 Off. */
export const ARC_OPT = { mode: 0 };
/** The guide's own dials: how long it takes to fade in (s), the longest step it takes (s: it steps at the frame's own time, as the shot does,
 *  up to this), how many dots it can draw, the landing ring's size (m) and how bright it is at most. */
export const ARC_GUIDE = { fadeT: .15, dt: 1 / 20, dots: 72, ring: 1, alpha: .95, /** a dot's size on screen (px), and how far its side colour is taken toward white */ px: 6, pale: .55,
  /** Stage 14: seen from the eye, a shot thrown straight ahead is a straight up-and-down line on the screen. The drawn arc starts at the hand
   *  instead, `hand` metres to the right of and under the shot's start, and joins the shot's own path over its first `join` metres, so it
   *  reads as a curve; from there on (and where it lands) it is the shot's own path. `dim`: how bright it stays while the gland rests. */
  hand: [.32, -.3] as [number, number], join: 7, dim: .6, /** past this far (m) the landing ring grows with its distance */ far: 24 };

/** One shot a weapon throws: where it leaves from, its speed, its gravity, and how it comes down ('nade': bursts at NADE_FLOOR as grenades
 *  and shells do; 'ground': lands on the ground or the first thing it meets, as the Gloam's thrown shots do). */
export interface Throw { from: THREE.Vector3; v: THREE.Vector3; grav: number; floor: 'nade' | 'ground' }
/** The Linesman's grenade from the eye along the look: 19 m/s along it and 4.5 m/s up, from 0.7 m ahead. `V` makes a vector. */
export const nadeThrow = (V: () => THREE.Vector3, eye: THREE.Vector3, dir: THREE.Vector3): Throw[] => { const v = V().copy(dir).multiplyScalar(19); v.y += 4.5; return [{ from: V().copy(eye).addScaledVector(dir, .7), v, grav: NADE_G, floor: 'nade' }]; };
/** The Gantry's salvo: a shell from each barrel, 30 m/s along the look, 1.3 m/s out to its own side and 3.2 m/s up. */
export function salvoThrow(V: () => THREE.Vector3, eye: THREE.Vector3, dir: THREE.Vector3, yaw: number): Throw[] {
  const rx = Math.cos(yaw), rz = -Math.sin(yaw), out: Throw[] = [];
  for (const sd of [-1, 1]) { const v = V().copy(dir).multiplyScalar(30); v.x += rx * sd * 1.3; v.z += rz * sd * 1.3; v.y += 3.2; out.push({ from: V().set(eye.x + dir.x * 1.6 + rx * sd * .9, eye.y - .5, eye.z + dir.z * 1.6 + rz * sd * .9), v, grav: NADE_G, floor: 'nade' }); }
  return out;
}

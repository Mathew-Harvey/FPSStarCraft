// Stage R (design: strategy-arpg/gap-round4.md): buildings that let the crew show through, from above.
//
// The camera looks down at about 52 degrees, so a 10 m Mother Cap hides some 8 m of ground behind it and a Bunkhouse roof about 4 m. Each
// drawn frame from above this lists up to eight bodies that a building stands in front of: the picked ones first, then our own in a fight,
// then the foe under the cursor. The toon shader (gfx.ts, the [topdown] stage R block) draws the patch of any building in front of a listed
// body as a comic halftone: part of its dots left out, the rest a shade darker, so the body shows through a screen of dots. It is a change
// to the building's material, not a line round the body.
//
// The test is plain arithmetic, no ray casts into the scene: the line from the body (at its feet and at its chest) to the camera against
// each living building's box (its footprint, a little widened to the model, and the model's height). Flyers are skipped: they are above
// the roofs. The list eases in and out over .15 s, so nothing pops.
//
// Nothing here is read by the rules, and nothing is made here: it writes numbers into SHARED.uTopS (gfx.ts), which exists from load.
// Box3 and Vector3 draw no dice. Bench key: __oreTop.see (0 off).
import * as THREE from 'three';
import type { Game } from '../game';
import type { Command } from '../command';
import type { Unit, Building } from '../data';
import { UNIT } from '../data';
import { SHARED } from '../gfx';
import { isEnemy } from '../core/sides';
import { isWorker } from '../data';
import { SW } from './switch';
(() => { if (SW.see === undefined) SW.see = 1; })();

const N = 8, EASE = 1 / .15;
type Slot = { id: number; x: number; z: number; r: number; w: number };
const SLOT: Slot[] = Array.from({ length: N }, () => ({ id: -1, x: 0, z: 0, r: 1.4, w: 0 }));

// ---------------------------------------------------------------- each building's box, from its model, kept a couple of seconds
type Bx = { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; t: number };
const BOX = new WeakMap<Building, Bx>(), TB = new THREE.Box3();
function boxOf(b: Building, t: number): Bx {
  let o = BOX.get(b);
  if (o && t - o.t < 2 && t >= o.t) return o;
  if (!o) { o = { x0: 0, x1: 0, z0: 0, z1: 0, y0: 0, y1: 0, t }; BOX.set(b, o); }
  o.t = t; TB.makeEmpty();
  // the model's own extent (the walls, a cap's brim), but never more than half again the footprint: ground decals under it are left out
  b.obj.updateWorldMatrix(true, false); TB.setFromObject(b.obj);
  const ex = TB.isEmpty() ? b.hx : Math.max(b.hx, Math.min(b.hx * 1.5, (TB.max.x - TB.min.x) / 2)), ez = TB.isEmpty() ? b.hz : Math.max(b.hz, Math.min(b.hz * 1.5, (TB.max.z - TB.min.z) / 2));
  const cx = TB.isEmpty() ? b.pos.x : (TB.max.x + TB.min.x) / 2, cz = TB.isEmpty() ? b.pos.z : (TB.max.z + TB.min.z) / 2;
  o.x0 = cx - ex; o.x1 = cx + ex; o.z0 = cz - ez; o.z1 = cz + ez;
  o.y0 = TB.isEmpty() ? 0 : Math.max(0, TB.min.y); o.y1 = TB.isEmpty() ? b.h : Math.min(b.h * 2.2 + 2, Math.max(b.h, TB.max.y));
  return o;
}
/** Whether the segment from p to the camera c passes through the box (slab test, t in 0..1). */
function hits(px: number, py: number, pz: number, c: THREE.Vector3, o: Bx) {
  let t0 = 0, t1 = 1;
  const d = [c.x - px, c.y - py, c.z - pz], p = [px, py, pz], lo = [o.x0, o.y0, o.z0], hi = [o.x1, o.y1, o.z1];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-6) { if (p[k] < lo[k] || p[k] > hi[k]) return false; continue; }
    let a = (lo[k] - p[k]) / d[k], b = (hi[k] - p[k]) / d[k]; if (a > b) { const s = a; a = b; b = s; }
    if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return false;
  }
  return true;
}
function hidden(g: Game, u: Unit, cam: THREE.Vector3) {
  const st = UNIT[u.kind], top = Math.max(.6, (st?.bodyY ?? .9) * 1.6);
  for (const b of g.buildings) {
    if (!b.alive || !b.obj.visible) continue;
    if (Math.abs(b.pos.x - u.pos.x) > 40 || Math.abs(b.pos.z - u.pos.z) > 40) continue;
    const o = boxOf(b, g.pipe.time);
    if (hits(u.pos.x, .3, u.pos.z, cam, o) || hits(u.pos.x, top, u.pos.z, cam, o)) return true;
  }
  return false;
}

const WANT: Unit[] = [];
/** Each drawn frame from above, from look(): which bodies a building hides, into SHARED.uTopS (x, z, radius, strength). */
export function see(g: Game, C: Command, dt: number) {
  WANT.length = 0;
  if (SW.see) {
    const cam = g.cam.position, T = g.myTeam, fx = C.focus.x, fz = C.focus.z, reach = C.h * 3 + 20;
    const ok = (u: Unit) => u.alive && !u.inside && u.obj.visible && !(u.air || (u.alt || 0) > .5) && Math.abs(u.pos.x - fx) < reach && Math.abs(u.pos.z - fz) < reach && !WANT.includes(u);
    const add = (u: Unit) => { if (WANT.length < N && ok(u) && hidden(g, u, cam)) WANT.push(u); };
    for (const u of C.sel) add(u);
    if (WANT.length < N) for (const u of g.units) { if (WANT.length >= N) break; if (u.team !== T || !C.mine(u)) continue; const t = u.target as any; if (g.time - u.lastHit < 2.5 || (t && t.alive && !isWorker(u.kind))) add(u); }
    if (WANT.length < N) { const f = (C as any).unitAt?.(false) as Unit | null; if (f && isEnemy(f.team, T) && g.fog.sees(f.pos.x, f.pos.z)) add(f); }
  }
  const k = Math.min(1, dt * EASE), used = new Set<Slot>();
  for (const u of WANT) {
    let s = SLOT.find(q => q.id === u.id && !used.has(q));
    if (!s) s = SLOT.find(q => !used.has(q) && q.w <= 0) || null;
    if (!s) continue;
    if (s.id !== u.id) { s.id = u.id; s.w = 0; }
    used.add(s); s.x = u.pos.x; s.z = u.pos.z; s.r = Math.max(1.4, (UNIT[u.kind]?.rad ?? .5) * 2 + .5); s.w = Math.min(1, s.w + k);
  }
  for (const s of SLOT) if (!used.has(s)) { s.w = Math.max(0, s.w - k); if (s.w <= 0) s.id = -1; else { const u = g.units.find(q => q.id === s.id); if (u && u.alive) { s.x = u.pos.x; s.z = u.pos.z; } } }
  SHARED.uTopS.value.forEach((v, i) => { const s = SLOT[i]; v.set(s.x, s.z, s.r, s.w); });
}
/** The plain picture back for a draw look() did not prepare (first person, the menu, the portraits and icons drawn after the view): the
 *  uniform is cleared, the list itself is kept, so the easing goes on from where it was on the next frame from above. */
export function unsee() { for (const v of SHARED.uTopS.value) v.w = 0; }
/** Bench: the listed bodies now (id, strength), for the capture script. */
(globalThis as any).__oreSee = () => SLOT.filter(s => s.w > 0).map(s => [s.id, +s.w.toFixed(2)]);
/** Bench: why a body is or is not listed. */
(globalThis as any).__oreSeeWhy = (g: Game, u: Unit) => ({ vis: u.obj.visible, inside: !!u.inside, air: !!u.air, alt: u.alt || 0, hid: hidden(g, u, g.cam.position), cam: g.cam.position.toArray().map(v => +v.toFixed(1)),
  boxes: g.buildings.filter(b => b.alive && Math.abs(b.pos.x - u.pos.x) < 40 && Math.abs(b.pos.z - u.pos.z) < 40).map(b => [b.kind, b.obj.visible, boxOf(b, g.pipe.time)]) });

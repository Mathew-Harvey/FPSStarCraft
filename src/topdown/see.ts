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
//
// Stage T (strategy-arpg/gap-round5.md): a big flier hangs close to the camera and is drawn a third again its size, so a Lyre or a Hopper
// over the crew hides the bodies under it. After the bodies a building hides, the same list takes the bodies a flier hides, with the
// strength's sign turned (w < 0), and the shader dots the flier's own patch over that body (its kept dots keep their tone). The test is
// the shader's own on the flier's shape points (air.ts eachPoint): the line from the camera through a point, taken down to the body's
// middle height, lands on the body. Bench key: __oreTop.over (0 off).
import * as THREE from 'three';
import type { Game } from '../game';
import type { Command } from '../command';
import type { Unit, Building } from '../data';
import { UNIT } from '../data';
import { SHARED } from '../gfx';
import { isEnemy } from '../core/sides';
import { isWorker } from '../data';
import { SW } from './switch';
import { eachPoint } from './air';
(() => { if (SW.see === undefined) SW.see = 1; if (SW.over === undefined) SW.over = 1; })();

const N = 8, EASE = 1 / .15;
type Slot = { id: number; x: number; z: number; r: number; w: number; neg: boolean; gy: number; my: number };
const SLOT: Slot[] = Array.from({ length: N }, () => ({ id: -1, x: 0, z: 0, r: 1.4, w: 0, neg: false, gy: 0, my: 0 }));
const radOf = (u: Unit) => Math.max(1.4, (UNIT[u.kind]?.rad ?? .5) * 2 + .5);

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

// ---------------------------------------------------------------- stage T: a body under a flier
/** The numbers: fliers this big or bigger are tested; a flier point must be this far over the body's ground; a body this tall or more is
 *  never listed (it stands up through any flier); how far past the patch a body may stand, of its own radius. */
export const OVER = { rad: 1.0, up: 3.4, tall: 3.2, near: .6, /** stage X2: a shared slot's reach past its farthest body, and its cap of the flier's radius */ pad: 1.2, cap: 1.4 };
const FLY: Unit[] = [];
function under(u: Unit, cam: THREE.Vector3): Unit | null {
  const st = UNIT[u.kind]; if (!st || st.headY >= OVER.tall) return null;
  const gy = u.pos.y || 0, my = gy + st.bodyY, r = st.rad * OVER.near, ux = u.pos.x, uz = u.pos.z;
  for (const f of FLY) {
    if (Math.abs(f.pos.x - ux) > 16 || Math.abs(f.pos.z - uz) > 16) continue;
    // the flier's shape points taken down the camera's line to the body's middle height: the body is listed when it stands inside the
    // patch they cover (their box there, a little widened). The points are sparse on a big hull, so a near miss of one point is no test;
    // the shader then dots only what really lies over the body.
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    eachPoint(f, (x, y, z) => { if (y < gy + OVER.up || cam.y <= y) return; const t = (y - my) / (cam.y - y), qx = x + (x - cam.x) * t, qz = z + (z - cam.z) * t; if (qx < x0) x0 = qx; if (qx > x1) x1 = qx; if (qz < z0) z0 = qz; if (qz > z1) z1 = qz; });
    if (ux > x0 - r && ux < x1 + r && uz > z0 - r && uz < z1 + r) return f;
  }
  return null;
}

const WANT: Unit[] = [], COVER: Unit[] = [];
// Stage X2 (strategy-arpg/gap-round6.md): the bodies under one flier share one slot, so five fliers need at most five slots, whatever the
// crowd under them (round 6: ten Linesmen under five fliers filled the list of eight and left two hidden). A shared slot sits at the
// middle of its bodies, its radius reaching the farthest one plus OVER.pad, at most the flier's own radius times OVER.cap. Bodies behind
// buildings keep their own slots and still come first. Bench key `__oreTop.overShare` (0: one slot per body, as stage T).
type Grp = { f: Unit; us: Unit[] };
const GRP: Grp[] = [];
(() => { if (SW.overShare === undefined) SW.overShare = 1; })();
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
  COVER.length = 0; FLY.length = 0; GRP.length = 0;
  if (SW.over && WANT.length < N) {
    const cam = g.cam.position, T = g.myTeam, fx = C.focus.x, fz = C.focus.z, reach = C.h * 3 + 20, share = !!SW.overShare;
    for (const f of g.units) if (f.alive && f.air && (f.alt || 0) > .5 && f.obj.visible && (UNIT[f.kind]?.rad ?? 0) >= OVER.rad && Math.abs(f.pos.x - fx) < reach && Math.abs(f.pos.z - fz) < reach) FLY.push(f);
    if (FLY.length) {
      const room = () => WANT.length + (share ? GRP.length : COVER.length) < N;
      const ok = (u: Unit) => u.alive && !u.inside && u.obj.visible && !u.air && !((u.alt || 0) > .5) && Math.abs(u.pos.x - fx) < reach && Math.abs(u.pos.z - fz) < reach && !WANT.includes(u) && !COVER.includes(u);
      const add = (u: Unit) => { if (!ok(u)) return; if (!share) { if (room() && under(u, cam)) COVER.push(u); return; }
        const f = under(u, cam); if (!f) return; const q = GRP.find(q => q.f === f); if (q) { q.us.push(u); COVER.push(u); } else if (room()) { GRP.push({ f, us: [u] }); COVER.push(u); } };
      // with shared slots a crowd no longer fills the list, so every candidate is tried (a new flier still needs room)
      const more = () => share || room();
      for (const u of C.sel) add(u);
      if (more()) for (const u of g.units) { if (!more()) break; if (u.team !== T || !C.mine(u)) continue; const t = u.target as any; if (g.time - u.lastHit < 2.5 || (t && t.alive && !isWorker(u.kind))) add(u); }
      if (more()) { const f = (C as any).unitAt?.(false) as Unit | null; if (f && isEnemy(f.team, T) && g.fog.sees(f.pos.x, f.pos.z)) add(f); }
      // the foes our crew is fighting (they carry bars too)
      if (more()) for (const u of g.units) { if (!more()) break; const t = u.target as any; if (u.team !== T || !C.mine(u) || !t || !t.alive || t.team === T || !(t as Unit).pos || (t as Unit).kind === undefined || !UNIT[(t as Unit).kind]) continue; if (g.fog.sees(t.pos.x, t.pos.z)) add(t as Unit); }
    }
  }
  const k = Math.min(1, dt * EASE), used = new Set<Slot>();
  const take = (id: number, neg: boolean) => {
    let s = SLOT.find(q => q.id === id && q.neg === neg && !used.has(q));
    if (!s) s = SLOT.find(q => !used.has(q) && q.w <= 0) || null;
    if (!s) return null;
    if (s.id !== id || s.neg !== neg) { s.id = id; s.w = 0; s.neg = neg; }
    used.add(s); s.w = Math.min(1, s.w + k); return s;
  };
  const put = (u: Unit, neg: boolean) => { const s = take(u.id, neg); if (!s) return;
    s.x = u.pos.x; s.z = u.pos.z; s.r = radOf(u); s.gy = u.pos.y || 0; s.my = s.gy + (UNIT[u.kind]?.bodyY ?? .9); };
  for (const u of WANT) put(u, false);
  if (SW.overShare) for (const q of GRP) {
    // a shared slot is keyed by its flier (ids never clash with a body's own: the sign of w keeps the two lists apart)
    const s = take(q.f.id, true); if (!s) continue; let x = 0, z = 0, gy = 1e9, my = 0;
    for (const u of q.us) { x += u.pos.x; z += u.pos.z; gy = Math.min(gy, u.pos.y || 0); my += (u.pos.y || 0) + (UNIT[u.kind]?.bodyY ?? .9); }
    x /= q.us.length; z /= q.us.length; my /= q.us.length; let far = 0, rb = 0;
    for (const u of q.us) { far = Math.max(far, Math.hypot(u.pos.x - x, u.pos.z - z)); rb = Math.max(rb, radOf(u)); }
    s.x = x; s.z = z; s.gy = gy; s.my = my;
    s.r = q.us.length === 1 ? rb : Math.max(rb, Math.min(far + OVER.pad, (UNIT[q.f.kind]?.rad ?? 1) * OVER.cap));
  }
  else for (const u of COVER) put(u, true);
  for (const s of SLOT) if (!used.has(s)) { s.w = Math.max(0, s.w - k); if (s.w <= 0) s.id = -1; else if (!s.neg || !SW.overShare) { const u = g.units.find(q => q.id === s.id); if (u && u.alive) { s.x = u.pos.x; s.z = u.pos.z; } } }
  const SY = SHARED.uTopSY.value;
  SHARED.uTopS.value.forEach((v, i) => { const s = SLOT[i]; v.set(s.x, s.z, s.r, s.neg ? -s.w : s.w); SY[i].set(s.gy, s.my); });
}
/** The plain picture back for a draw look() did not prepare (first person, the menu, the portraits and icons drawn after the view): the
 *  uniform is cleared, the list itself is kept, so the easing goes on from where it was on the next frame from above. */
export function unsee() { for (const v of SHARED.uTopS.value) v.w = 0; }
/** Stage Y (rings.ts): how strongly a building is listed as hiding this body now, 0 when not (the list itself: the uniform is zeroed
 *  for the icon draws after the view). */
export function hiddenW(id: number) { for (const s of SLOT) if (s.id === id && !s.neg && s.w > 0) return s.w; return 0; }
/** Bench: the listed bodies now (id, strength), for the capture script. */
(globalThis as any).__oreSee = () => SLOT.filter(s => s.w > 0).map(s => [s.id, +(s.neg ? -s.w : s.w).toFixed(2)]);
/** Bench (stage X2): the bodies under each flier this frame, [flier id, body ids], and the slots as the shader gets them. */
(globalThis as any).__oreSeeGrp = () => ({ grp: GRP.map(q => [q.f.id, q.us.map(u => u.id)]), cover: COVER.map(u => u.id), slots: SLOT.filter(s => s.w > 0).map(s => [s.id, s.neg ? 1 : 0, +s.x.toFixed(1), +s.z.toFixed(1), +s.r.toFixed(2), +s.w.toFixed(2)]) });
/** Bench: why a body is or is not listed. */
(globalThis as any).__oreSeeWhy = (g: Game, u: Unit) => ({ vis: u.obj.visible, inside: !!u.inside, air: !!u.air, alt: u.alt || 0, hid: hidden(g, u, g.cam.position), cam: g.cam.position.toArray().map(v => +v.toFixed(1)),
  boxes: g.buildings.filter(b => b.alive && Math.abs(b.pos.x - u.pos.x) < 40 && Math.abs(b.pos.z - u.pos.z) < 40).map(b => [b.kind, b.obj.visible, boxOf(b, g.pipe.time)]) });

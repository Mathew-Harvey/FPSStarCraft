// Fliers from above (stage P of strategy-arpg/gap-round4.md). A flier holds its true height (a rule number: shots start and end there), so
// its body is not moved; its marks move to it instead. Everything in src/topdown that puts a mark on a body reads `lift(u)`:
//   - the bar (plates.ts) sits just over the top of the flier's body as drawn (its box on screen, `airTop`);
//   - the ring (rings.ts) floats round the middle of the body (`airMid`), the same size on screen as a ring on the ground, at most 1.6 m;
//   - a small paper dot stays on the ground where the ring used to be, so with the tether (fx/kit.ts lift) it shows where an area must land;
//   - picking (command.ts unitAt and the box) tests the body where it is drawn;
//   - the shadow under it is lighter and smaller (fx/kit.ts AIR_SHADE), so it reads as shade, not as a hole.
// Bench key `__oreTop.air` (0: as before). Nothing here makes a three.js object with an id (only boxes and vectors, which draw no dice);
// nothing here runs in a bot-only match.
import * as THREE from 'three';
import type { Game } from '../game';
import { UNIT, Unit } from '../data';
import { L_FX } from '../gfx';
import { AIR_SHADE } from '../fx/kit';

export const SW: Record<string, number> = (() => { const g = globalThis as any; const s = g.__oreTop || (g.__oreTop = {}); if (s.air === undefined) s.air = 1; if (s.airSize === undefined) s.airSize = 1; if (s.airMid === undefined) s.airMid = 1; return s; })();
/** The numbers: the shadow from above (strength and size factors), the cap on a flier's ring, where the ring sits in the body's box (0 its
 *  bottom, 1 its top), the foot dot, how many frames a body's box is kept before it is measured again. */
export const AIRV = { shadeK: .28, shadeR: .7, ringMax: 1.6, ringAt: .4, dotPx: 6, dotA: .5, boxFrames: 20, barTop: 19 };

let G: Game | null = null, frame = 0;
/** Is the view from above up, with the key on? */
export const airOn = (g: Game | null = G) => !!g && !!SW.air && g.cmd.on && !g.cmd.map;
/** How far a body's marks lift off the ground from above: its flying height while the view from above is up and the key is on, else 0. */
export const lift = (u: Unit, g: Game | null = G) => (u.air && airOn(g) ? u.alt || 0 : 0);

// Stage X1 (strategy-arpg/gap-round6.md): from above a lifted flier hangs close to the camera, so it is drawn a third again its size and
// an army with fliers is one heap at the near stop. For the draw only, its root is scaled by 1 - alt / (camera height over its ground),
// which is the size it would have on the ground (about .78 at the near stop, .93 mid, .98 far), eased over .2 s. airDraw(g, true) sets it
// just before the draw and airDraw(g, false) puts the scale back at once after it (game.ts render), so the rules, shots and first person
// never see it. Every mark here (the bar, the ring, picking, the see-through list) reads the drawn size through `drawnK`, on the
// matrices as the rules keep them. Bench key `__oreTop.airSize` (0: full size). Nothing here makes a three.js object.
const SIZE = new Map<Unit, { k: number; t: number }>(), SAVED: [THREE.Object3D, number, number, number][] = [];
/** The size a lifted flier is drawn at from above this frame (1 for anything else). */
export const drawnK = (u: Unit, g: Game | null = G) => (lift(u, g) > 0 ? SIZE.get(u)?.k ?? 1 : 1);
const OW = new THREE.Vector3();
/** A world point of a flier's body as it is drawn: pulled toward its root by the drawn size. */
function drawnAt(u: Unit, v: THREE.Vector3, k: number) { if (k >= 1) return v; const e = u.obj.matrixWorld.elements; OW.set(e[12], e[13], e[14]); return v.sub(OW).multiplyScalar(k).add(OW); }
/** From game.ts render, around the draw from above: `before` true sets each lifted flier's drawn size, false puts the scale back. */
export function airDraw(g: Game, before: boolean) {
  if (!before) { for (const [o, x, y, z] of SAVED) { o.scale.set(x, y, z); o.updateMatrixWorld(true); } SAVED.length = 0; return; }
  if (SAVED.length) airDraw(g, false);
  const C = g.cmd; if (!(C.z > 0)) { SIZE.clear(); return; }   // first person: nothing is touched
  const t = g.pipe.time, on = !!SW.airSize && airOn(g), cy = g.cam.position.y;
  for (const [u, e] of SIZE) if (!u.alive || t - e.t > .25) SIZE.delete(u);
  for (const u of g.units) {
    if (!u.alive || !u.obj.visible) continue; const alt = u.alt || 0, e = SIZE.get(u);
    if (!e && !(u.air && alt > .5)) continue;
    const want = on && u.air && alt > .5 ? Math.max(.6, Math.min(1, 1 - alt / Math.max(alt * 2, cy - (u.pos.y || 0)))) : 1;
    const q = e || { k: 1, t }; const dt = Math.max(0, Math.min(.1, t - q.t)); q.t = t;
    q.k = want < q.k ? Math.max(want, q.k - dt / .2) : Math.min(want, q.k + dt / .2); if (!e) SIZE.set(u, q);
    if (q.k >= 1) { if (want >= 1) SIZE.delete(u); continue; }
    const o = u.obj; SAVED.push([o, o.scale.x, o.scale.y, o.scale.z]); o.scale.multiplyScalar(q.k);
  }
}

// A body's shape: its box in its own frame, and up to PTS points taken from its visible meshes' vertices, kept in each mesh's own frame
// so a flapping wing is followed on every frame (stage T4: the points used to be frozen in the body's frame for 90 frames, and the bar
// fell inside a body whose wings or sac had moved since). Each mesh gives its six extreme vertices first (its top, its front, its back,
// its sides: real vertices, so the bar never floats over a box corner), then points evenly over the rest. Measured again every
// `boxFrames` frames, as the level of detail changes.
const PTS = 160;
type Shape = { b: THREE.Box3; p: Float32Array; m: THREE.Mesh[]; mi: Uint16Array; n: number; f: number; h: [number, number] | null };
const BOX = new WeakMap<THREE.Object3D, Shape>(), TB = new THREE.Box3(), M4 = new THREE.Matrix4(), INV = new THREE.Matrix4(), V = new THREE.Vector3(), W = new THREE.Vector3();
function shape(o: THREE.Object3D) {
  const e = BOX.get(o); if (e && frame - e.f < AIRV.boxFrames && frame >= e.f) return e.b.isEmpty() ? null : e;
  const b = e?.b || new THREE.Box3(), pts = e?.p || new Float32Array(PTS * 3), mi = e?.mi || new Uint16Array(PTS); b.makeEmpty(); o.updateMatrixWorld(true); INV.copy(o.matrixWorld).invert();
  const ms: THREE.Mesh[] = []; let total = 0; const mb: THREE.Box3[] = [];
  o.traverse(c => { const m = c as THREE.Mesh; if (!m.isMesh || (m as any).isInstancedMesh || !m.geometry?.attributes?.position || (m.layers.mask & (1 << L_FX))) return;
    for (let p: THREE.Object3D | null = m; p && p !== o.parent; p = p.parent) if (!p.visible) return; ms.push(m); total += m.geometry.attributes.position.count; });
  let n = 0; const put = (j: number, pa: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => { if (n >= PTS) return; pts[n * 3] = pa.getX(i); pts[n * 3 + 1] = pa.getY(i); pts[n * 3 + 2] = pa.getZ(i); mi[n] = j; n++; };
  const ext = ms.length * 6 <= PTS / 2;   // a body of many small parts takes even points only
  for (let j = 0; j < ms.length; j++) { const m = ms[j], pa = m.geometry.attributes.position; M4.multiplyMatrices(INV, m.matrixWorld);
    const hi = [0, 0, 0, 0, 0, 0], hv = [-1e9, -1e9, -1e9, 1e9, 1e9, 1e9], bj = new THREE.Box3(); mb.push(bj);
    for (let i = 0; i < pa.count; i++) { V.set(pa.getX(i), pa.getY(i), pa.getZ(i)); if (ext) { if (V.x > hv[0]) { hv[0] = V.x; hi[0] = i; } if (V.y > hv[1]) { hv[1] = V.y; hi[1] = i; } if (V.z > hv[2]) { hv[2] = V.z; hi[2] = i; } if (V.x < hv[3]) { hv[3] = V.x; hi[3] = i; } if (V.y < hv[4]) { hv[4] = V.y; hi[4] = i; } if (V.z < hv[5]) { hv[5] = V.z; hi[5] = i; } }
      V.applyMatrix4(M4); b.expandByPoint(V); bj.expandByPoint(V); }
    if (ext) for (const i of hi) put(j, pa, i); }
  const left = PTS - n, step = Math.max(1, Math.ceil(total / Math.max(1, left))); let k = 0;
  for (let j = 0; j < ms.length && n < PTS; j++) { const pa = ms[j].geometry.attributes.position; for (let i = 0; i < pa.count && n < PTS; i++, k++) if (k % step === 0) put(j, pa, i); }
  // stage X4: the hull, for the ring: the parts whose box holds at least a fifth of the biggest part's volume. Rotor blades, wings and
  // sails are flat, so they drop out, and the ring no longer sits off the hull toward them.
  const vol = (q: THREE.Box3) => q.isEmpty() ? 0 : Math.max(.01, q.max.x - q.min.x) * Math.max(.01, q.max.y - q.min.y) * Math.max(.01, q.max.z - q.min.z);
  let vm = 0; for (const q of mb) vm = Math.max(vm, vol(q)); TB.makeEmpty(); for (const q of mb) if (vol(q) >= vm * .2) TB.union(q);
  const h: [number, number] | null = TB.isEmpty() ? null : [(TB.min.x + TB.max.x) / 2, (TB.min.z + TB.max.z) / 2];
  const out: Shape = { b, p: pts, m: ms, mi, n, f: frame, h }; BOX.set(o, out); return b.isEmpty() ? null : out;
}
/** Each of a lifted flier's shape points where it is drawn now (world metres). False when it has no shape. */
export function eachPoint(u: Unit, fn: (x: number, y: number, z: number) => void) {
  const s = shape(u.obj); if (!s) return false;
  const k = drawnK(u); for (let i = 0; i < s.n; i++) { drawnAt(u, V.set(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]).applyMatrix4(s.m[s.mi[i]].matrixWorld), k); fn(V.x, V.y, V.z); }
  return true;
}
const localBox = (o: THREE.Object3D) => shape(o)?.b ?? null;
/** Stage X4: the fliers whose rotors, wings or sails pulled the ring off the hull (bench key `__oreTop.airMid`). */
const HULL = new Set(['gadfly', 'hooksail', 'sower', 'bloater', 'prism']);
/** A lifted flier's middle, for its ring: the middle of its box across, `AIRV.ringAt` of the way up it (world metres). Null for a walker. */
export function airMid(u: Unit, out: THREE.Vector3, g: Game | null = G): THREE.Vector3 | null {
  if (!(lift(u, g) > 0)) return null; const b = localBox(u.obj); if (!b) return out.set(u.pos.x, (u.pos.y || 0) + lift(u, g) + UNIT[u.kind].bodyY, u.pos.z);
  const h = SW.airMid && HULL.has(u.kind) ? shape(u.obj)?.h : null;
  return drawnAt(u, out.set(h ? h[0] : (b.min.x + b.max.x) / 2, b.min.y + (b.max.y - b.min.y) * AIRV.ringAt, h ? h[1] : (b.min.z + b.max.z) / 2).applyMatrix4(u.obj.matrixWorld), drawnK(u, g));
}
/** A lifted flier's box on screen (HUD pixels): [middle x, top y, middle y]. Null for a walker or off screen. */
export function airScreen(u: Unit, cam: THREE.Camera, Wd: number, Ht: number, g: Game | null = G): [number, number, number] | null {
  if (!(lift(u, g) > 0)) return null; const s = shape(u.obj); if (!s) return null; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const k = drawnK(u, g);
  for (let i = 0; i < s.n; i++) { drawnAt(u, V.set(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]).applyMatrix4(s.m[s.mi[i]].matrixWorld), k).project(cam); if (V.z > 1 || V.z < -1) return null;
    const x = (V.x * .5 + .5) * Wd, y = (-V.y * .5 + .5) * Ht; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  // a body whose top is off the top of the screen keeps its bar just inside it, 8 px under the edge (the bar is drawn 11 px over this point)
  if (y0 < AIRV.barTop && y1 > AIRV.barTop + 10) y0 = AIRV.barTop;
  return [(x0 + x1) / 2, y0, (y0 + y1) / 2];
}
/** The height at which a body is picked: bodyY for a walker (as before), the middle of its box for a lifted flier. */
export function pickY(u: Unit, g: Game | null = G) { return airMid(u, W, g) ? W.y : UNIT[u.kind].bodyY; }

/** Each frame, from the ground hook (Command.show): remembers the game, and sets the flier shadow's strength and size for this frame. */
export function airFrame(g: Game, on: boolean) {
  G = g; frame++; const top = on && airOn(g);
  AIR_SHADE.k = top ? AIRV.shadeK : 1; AIR_SHADE.r = top ? AIRV.shadeR : 1;
}
/** Bench (stage X1): the size a body is drawn at from above this frame. */
(globalThis as any).__oreAirK = (u: Unit) => drawnK(u);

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

export const SW: Record<string, number> = (() => { const g = globalThis as any; const s = g.__oreTop || (g.__oreTop = {}); if (s.air === undefined) s.air = 1; return s; })();
/** The numbers: the shadow from above (strength and size factors), the cap on a flier's ring, where the ring sits in the body's box (0 its
 *  bottom, 1 its top), the foot dot, how many frames a body's box is kept before it is measured again. */
export const AIRV = { shadeK: .35, shadeR: .7, ringMax: 1.6, ringAt: .4, dotPx: 6, dotA: .5, boxFrames: 90 };

let G: Game | null = null, frame = 0;
/** Is the view from above up, with the key on? */
export const airOn = (g: Game | null = G) => !!g && !!SW.air && g.cmd.on && !g.cmd.map;
/** How far a body's marks lift off the ground from above: its flying height while the view from above is up and the key is on, else 0. */
export const lift = (u: Unit, g: Game | null = G) => (u.air && airOn(g) ? u.alt || 0 : 0);

// A body's box in its own frame, from its visible meshes' geometry boxes; measured again every few seconds (the level of detail changes).
const BOX = new WeakMap<THREE.Object3D, { b: THREE.Box3; f: number }>(), TB = new THREE.Box3(), M4 = new THREE.Matrix4(), INV = new THREE.Matrix4(), V = new THREE.Vector3(), W = new THREE.Vector3();
function localBox(o: THREE.Object3D): THREE.Box3 | null {
  const e = BOX.get(o); if (e && frame - e.f < AIRV.boxFrames) return e.b.isEmpty() ? null : e.b;
  const b = e?.b || new THREE.Box3(); b.makeEmpty(); o.updateMatrixWorld(true); INV.copy(o.matrixWorld).invert();
  o.traverse(c => { const m = c as THREE.Mesh; if (!m.isMesh || (m as any).isInstancedMesh || !m.geometry || (m.layers.mask & (1 << L_FX))) return;
    for (let p: THREE.Object3D | null = m; p && p !== o.parent; p = p.parent) if (!p.visible) return;
    m.geometry.boundingBox || m.geometry.computeBoundingBox(); if (!m.geometry.boundingBox) return; b.union(TB.copy(m.geometry.boundingBox).applyMatrix4(M4.multiplyMatrices(INV, m.matrixWorld))); });
  BOX.set(o, { b, f: frame }); return b.isEmpty() ? null : b;
}
/** A lifted flier's middle, for its ring: the middle of its box across, `AIRV.ringAt` of the way up it (world metres). Null for a walker. */
export function airMid(u: Unit, out: THREE.Vector3, g: Game | null = G): THREE.Vector3 | null {
  if (!(lift(u, g) > 0)) return null; const b = localBox(u.obj); if (!b) return out.set(u.pos.x, (u.pos.y || 0) + lift(u, g) + UNIT[u.kind].bodyY, u.pos.z);
  return out.set((b.min.x + b.max.x) / 2, b.min.y + (b.max.y - b.min.y) * AIRV.ringAt, (b.min.z + b.max.z) / 2).applyMatrix4(u.obj.matrixWorld);
}
/** A lifted flier's box on screen (HUD pixels): [middle x, top y, middle y]. Null for a walker or off screen. */
export function airScreen(u: Unit, cam: THREE.Camera, Wd: number, Ht: number, g: Game | null = G): [number, number, number] | null {
  if (!(lift(u, g) > 0)) return null; const b = localBox(u.obj); if (!b) return null; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < 8; i++) { V.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(u.obj.matrixWorld).project(cam); if (V.z > 1 || V.z < -1) return null;
    const x = (V.x * .5 + .5) * Wd, y = (-V.y * .5 + .5) * Ht; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [(x0 + x1) / 2, y0, (y0 + y1) / 2];
}
/** The height at which a body is picked: bodyY for a walker (as before), the middle of its box for a lifted flier. */
export function pickY(u: Unit, g: Game | null = G) { return airMid(u, W, g) ? W.y : UNIT[u.kind].bodyY; }

/** Each frame, from the ground hook (Command.show): remembers the game, and sets the flier shadow's strength and size for this frame. */
export function airFrame(g: Game, on: boolean) {
  G = g; frame++; const top = on && airOn(g);
  AIR_SHADE.k = top ? AIRV.shadeK : 1; AIR_SHADE.r = top ? AIRV.shadeR : 1;
}

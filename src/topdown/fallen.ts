// The fallen step back (stage L2 of the command view design, gap 9). HitFx keeps a dead body's own paint while it lies in the fight, and
// look.ts tagged that paint as a figure (uFig 1: lifted, rimmed), so from above five fallen read as bright as six standing. While the view
// is up, .8 s after a body falls its meshes swap to dim copies of their materials: colour times VALUE (round 3: 1.6) with 60% of its colour taken out (the figure lift is gone too),
// glow times VALUE, and uFig 0 so the figure lift and rim leave it. The copies are kept by source material (a few dozen at most), made inside
// offDice, each with uColor, uFig and uEmis objects of its own (a copy otherwise shares its uniform objects with the material it came from,
// see look.ts). The swap is undone the frame the view lands, when the body is taken out of the scene, or if it stands up again.
//
// For show only: nothing here is read by the rules, and nothing runs until the view from above has drawn (juice.ts calls fallen() from
// its fx.kill wrap, which only runs then). The far model (level 2) is left alone: the far crowd draws it in one call per material, and a
// new material there would make a new instanced mesh outside offDice.
import * as THREE from 'three';
import type { Game } from '../game';
import type { Unit } from '../data';
import { offDice, PRE_DRAW } from '../gfx';
import { SW } from './switch';

const DIM_AFTER = .8, GREY = .6;   // the design said .45; from above that left a fallen Linesman a black hole (median 57 on ground 141), see stage notes
// Round 3 (stage N2, __oreTop.fall3): .8 made the fallen darker than a scorch (36 on ground 74) and piled them into one black heap. The
// design asked .95; measured, that moved the dark of a fallen Linesman only from 28 to 31 (stageN/log-n5.txt and log-n6.txt, the body's pixels darker than
// .8 of the ground), so it is 1.6 (about 38, its brightest tenth still under 45% of a standing body's). With the key at 0 it is .8 again.
const VALUE_L = .8, FALL = { value: 1.6 }; (globalThis as any).__oreFallenV = FALL;   // the bench can try other values live
let G: Game | null = null;
const COPIES = new Map<number, Map<THREE.Material, THREE.Material>>();
let VALUE = FALL.value, COPY = new Map<THREE.Material, THREE.Material>(); COPIES.set(VALUE, COPY);
const ORIG = new WeakMap<THREE.Object3D, [THREE.Mesh, THREE.Material][]>();
const DOWN: { u: Unit; o: THREE.Object3D; t: number }[] = [];
/** What fallen.ts did last frame, for the bench. */
const STAT = { down: 0, dim: 0, copies: 0 }; (globalThis as any).__oreFallen = STAT;

/** From juice.ts's fx.kill wrap, while the view is up and drawn: a body has just fallen. */
export function fallen(g: Game, u: Unit) {
  if (!SW.fallen) return; G = g;
  if (!DOWN.some(d => d.o === u.obj)) DOWN.push({ u, o: u.obj, t: g.pipe.time });
}
function dimOf(m: THREE.Material): THREE.Material | null {
  const sm = m as THREE.ShaderMaterial; if (!sm.uniforms || !sm.uniforms.uColor || !sm.uniforms.uFig) return null;
  let c = COPY.get(m); if (c) return c;
  const c0 = sm.uniforms.uColor.value as THREE.Color, l = c0.r * .3 + c0.g * .59 + c0.b * .11;
  const col = new THREE.Color(c0.r + (l - c0.r) * GREY, c0.g + (l - c0.g) * GREY, c0.b + (l - c0.b) * GREY).multiplyScalar(VALUE);
  const t = sm.clone(); t.uniforms = { ...sm.uniforms, uColor: { value: col }, uFig: { value: 0 }, uEmis: { value: (sm.uniforms.uEmis?.value ?? 0) * VALUE } };
  COPY.set(m, c = t); return c;
}
function dim(g: Game, o: THREE.Object3D) {
  (g.fx as any).unflash?.(o);   // a white flash still on would put the bright paint back when it ends
  const list: [THREE.Mesh, THREE.Material][] = [];
  offDice(() => o.traverse(x => {
    const m = x as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material) || m.userData.lv === 2) return;
    const d = dimOf(m.material); if (!d) return; list.push([m, m.material]); m.material = d;
  }));
  ORIG.set(o, list);
}
function undim(g: Game | null, o: THREE.Object3D) {
  const l = ORIG.get(o); if (!l) return; if (g) (g.fx as any).unflash?.(o);
  for (const [m, mat] of l) if (m.material === COPY.get(mat)) m.material = mat;
  ORIG.delete(o);
}
// Before each draw: dim what has lain .8 s, put back what has gone or stood up, and everything when the view is down.
PRE_DRAW.push(() => {
  const g = G; if (!g || !DOWN.length) { STAT.down = STAT.dim = 0; return; }
  { const v = SW.fall3 !== 0 ? FALL.value : VALUE_L; if (v !== VALUE) { for (const d of DOWN) undim(g, d.o); VALUE = v; let c = COPIES.get(v); if (!c) COPIES.set(v, c = new Map()); COPY = c; } }
  const up = !!SW.fallen && !g.evq && g.cmd.on && !g.cmd.map, t = g.pipe.time; let n = 0;
  for (let i = DOWN.length - 1; i >= 0; i--) {
    const d = DOWN[i];
    if (!d.o.parent || d.u.alive || d.u.obj !== d.o) { undim(g, d.o); DOWN.splice(i, 1); continue; }
    if (!up) { undim(g, d.o); continue; }
    if (!ORIG.has(d.o) && t - d.t >= DIM_AFTER) dim(g, d.o);
    if (ORIG.has(d.o)) n++;
  }
  // bodies that fell in an earlier look from above and lie on after the view landed: forget them once the view has been down a while
  if (!up && DOWN.length > 40) DOWN.splice(0, DOWN.length - 40);
  STAT.down = DOWN.length; STAT.dim = n; STAT.copies = [...COPIES.values()].reduce((a, c) => a + c.size, 0);
});

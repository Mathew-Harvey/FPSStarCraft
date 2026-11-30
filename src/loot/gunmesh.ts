// Meshes for a found Ironhold gun, built from its recipe (src/loot/gunkit.ts) in the game's own toon materials. Three levels: 'fp' every part
// and two arms (the player's own hands), 'held' the outline and the detail seen at arm's length (another player's hands, the gun on the ground).
// Each moving part is its own group with its pivot where it turns; every group's still parts are merged by material, so a gun costs a draw
// per material per group. Show only: everything is made the first time it is needed, inside offDice (src/gfx.ts), so a match nobody plays
// in never builds any of it and its seeded dice never move.
import * as THREE from 'three';
import { M, toonMaterial, heldMaterial, offDice, L_VM, TX } from '../gfx';
import { put } from '../units';
import { rbox, lathe, hard, plate, ring, blob, nub, tube, capsule } from '../sculpt';
import { bake } from '../models';
import { GRADES } from './items';
import { gunRecipe, type Recipe, type Part, type Mat, type Group, type V3 } from './gunkit';

const H2 = Math.PI / 2;
export type Level = 'fp' | 'held';
/** A built gun: its root, each moving group, where its muzzle and ejection port are, and (first person) the two arms. */
export interface GunMesh {
  root: THREE.Group; rig: THREE.Group; groups: Partial<Record<Group, THREE.Group>>; rest: Partial<Record<Group, THREE.Vector3>>; recipe: Recipe;
  muzzle: THREE.Object3D; port: THREE.Object3D; armL: THREE.Group | null; armR: THREE.Group | null; shell: THREE.Group | null; clip: THREE.Group | null;
  /** draw calls (meshes) and triangles this gun costs, counted when built */ draws: number; tris: number;
}

// ---------------------------------------------------------------- materials
/** Paints the game does not already have, made the first time one is asked for. */
const OWN: Record<string, THREE.Material> = {};
function own(key: string, make: () => THREE.Material) { return OWN[key] || (OWN[key] = offDice(make)); }
/** The toon material for a paint; turned shapes (the cylinders) take the band cut of a plate paint where the game has one. */
function matOf(m: Mat, turned: boolean, grade: number): THREE.Material {
  switch (m) {
    case 'steel': return turned ? M.gunB : M.gunm; case 'dark': return turned ? M.bD : M.pD; case 'plate': return turned ? M.bS : M.pS;
    case 'yellow': return turned ? M.bY : M.pY; case 'orange': return turned ? M.bO : M.pO; case 'bone': return turned ? M.bW : M.pW; case 'red': return turned ? M.bR : M.pR;
    case 'leather': return turned ? M.leaB : M.lea; case 'cloth': return M.fabT; case 'olive': return M.fabG; case 'rib': return M.rib; case 'haz': return turned ? M.hazB : M.haz;
    case 'glass': return M.lens; case 'glow': return M.visor; case 'teal': return M.teal; case 'violet': return M.violet; case 'fire': return M.fireD;
    case 'ink': return own('ink', () => toonMaterial(null, { color: '#17151f', hatch: 0, flat: 1 }));
    case 'brass': return own('brass', () => toonMaterial(TX.yellowP, { color: '#b8913e', shine: .7, hatch: .4 }));
    case 'copper': return own('copper', () => toonMaterial(TX.yellowP, { color: '#c06a3a', shine: .6, hatch: .4 }));
    case 'tape': return own('tape', () => toonMaterial(TX.cloth, { color: '#b3ad98', hatch: .6 }));
    case 'wood': return own('wood', () => toonMaterial(TX.door, { color: '#b07a48', hatch: .7 }));
    case 'green': return own('green', () => toonMaterial(null, { color: '#8ef05a', emis: .75 }));
    case 'grade': return own('grade' + grade, () => toonMaterial(null, { color: GRADES[grade]?.color || '#ffffff', emis: .9, hatch: 0 }));
  }
  return M.gunm;
}

// ---------------------------------------------------------------- shapes
/** A turned shape along y: r0 at the top (+y), r1 at the bottom, with a small lip. */
const turnedY = (r0: number, r1: number, len: number) => { const h = len / 2, lip = Math.min(.004, r0 * .25, r1 * .25, h * .3); return lathe(hard([[0, -h], [r1 - lip, -h], [r1, -h + lip], [r0, h - lip], [r0 - lip, h], [0, h]]), r0 > .03 ? 18 : 12); };
function geoOf(q: Part): { geo: THREE.BufferGeometry; rot: V3 } {
  const s = q.s;
  switch (q.shape) {
    case 'box': return { geo: rbox(s[0], s[1], s[2], Math.min(.006, Math.min(s[0], s[1], s[2]) * .3)), rot: q.r };
    case 'prof': return { geo: plate(q.pts!.map(([z, y]) => [-z, y]), s[0], Math.min(.004, s[0] * .2)), rot: [q.r[0], H2 + q.r[1], q.r[2]] };
    case 'cyl': return { geo: turnedY(s[0], s[1], s[2]), rot: [H2 + q.r[0], q.r[1], q.r[2]] };
    case 'cylx': return { geo: turnedY(s[0], s[1], s[2]), rot: [q.r[0], q.r[1], H2 + q.r[2]] };
    case 'cyly': return { geo: turnedY(s[0], s[1], s[2]), rot: q.r };
    case 'ring': return { geo: ring(s[0], s[1]), rot: q.r };
    case 'ringx': return { geo: ring(s[0], s[1]), rot: [q.r[0], H2 + q.r[1], q.r[2]] };
    case 'ball': return { geo: Math.max(s[0], s[1], s[2]) < .009 ? nub(s[0] * 2, s[1] * 2, s[2] * 2) : blob(s[0] * 2, s[1] * 2, s[2] * 2), rot: q.r };
    case 'cone': return { geo: lathe([[0, s[2] / 2], [s[0], s[2] / 2], [s[0] * .4, -s[2] * .2], [0, -s[2] / 2]], 10), rot: [H2 + q.r[0], q.r[1], q.r[2]] };
  }
}
/** Where each moving group turns about: the magazine at its well, the bolt, wheel, hammer and gate at their own part, the rest at the origin. */
function pivotOf(r: Recipe, g: Group): V3 {
  if (g === 'mag') return r.at.well;
  const pick = (name: string, d: V3 = [0, 0, 0]): V3 => { const q = r.parts.find(x => x.name === name); return q ? [q.p[0] + d[0], q.p[1] + d[1], q.p[2] + d[2]] : [0, 0, 0]; };
  if (g === 'selector') return pick('selector'); if (g === 'hammer') return pick('hammer', [0, -.014, .004]); if (g === 'gate') return pick('gate', [0, 0, .045]);
  if (g === 'bolt' && r.family === 'long') return [0, .018, .1];
  return [0, 0, 0];
}

// ---------------------------------------------------------------- arms
/** A forearm whose glove sits at the group's origin and whose sleeve runs back along +z to the elbow, as the stock view models' arms are
 *  drawn (src/models.ts vmArm): sleeve, bracer, glove with knuckles and a thumb. `side` is 1 for the right arm, -1 for the left. */
function arm(side: number, sleeve: THREE.Material, glove: THREE.Material): THREE.Group {
  const g = new THREE.Group(), L = .56, gl = glove, gN = M.gloveN || glove;
  put(tube([[0, 0, L], [0, 0, L * .5], [0, 0, L * .14]], [.085, .075, .058]), sleeve, g);
  put(tube([[0, 0, L * .64], [0, 0, L * .3]], [.09, .072]), M.bS, g); put(tube([[0, 0, L * .28], [0, 0, L * .24]], .076), M.rib, g);
  put(tube([[0, 0, L * .18], [0, 0, L * .04]], [.062, .07]), gl, g); put(blob(.15, .13, .17), gN, g, [0, 0, -.01]);
  for (let i = 0; i < 4; i++) put(capsule(.022, .1, 8), gN, g, [-side * .055, .045 - i * .032, -.05 + (i % 3) * .008], [0, 0, H2]);
  put(capsule(.026, .1, 8), gN, g, [side * .03, .06, -.05], [H2 * .7, 0, 0]);
  return g;
}

// ---------------------------------------------------------------- the build
function count(o: THREE.Object3D) { let draws = 0, tris = 0; o.traverse(x => { const m = x as THREE.Mesh; if (!m.isMesh) return; draws++; const geo = m.geometry; tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3; }); return { draws, tris: Math.round(tris) }; }
/** Builds a gun at a level of detail. 'fp' meshes take the held-in-the-hand copy of each material and the view model's layer. */
/** How many guns have been built (the gunart test checks a match nobody plays in builds none). */
export const BUILT = { guns: 0 };
export function buildGun(code: number, level: Level): GunMesh {
  BUILT.guns++;
  return offDice(() => {
    const r = gunRecipe(code), root = new THREE.Group(), rig = new THREE.Group(); root.add(rig); rig.name = 'rig';
    const groups: Partial<Record<Group, THREE.Group>> = {}, rest: Partial<Record<Group, THREE.Vector3>> = {}, maxLod = level === 'fp' ? 2 : 1;
    const groupOf = (g: Group) => { let o = groups[g]; if (!o) { o = new THREE.Group(); o.name = g; const p = pivotOf(r, g); o.position.set(p[0], p[1], p[2]); rest[g] = o.position.clone(); rig.add(o); groups[g] = o; } return o; };
    for (const q of r.parts) {
      if (q.lod > maxLod) continue; const o = groupOf(q.group), pv = rest[q.group]!, { geo, rot } = geoOf(q);
      const m = put(geo, matOf(q.mat, q.shape === 'cyl' || q.shape === 'cylx' || q.shape === 'cyly', r.grade), o, [q.p[0] - pv.x, q.p[1] - pv.y, q.p[2] - pv.z], rot); m.name = q.name;
    }
    for (const g in groups) bake(groups[g as Group]!);
    const A = r.at, muzzle = new THREE.Object3D(); muzzle.position.set(A.muzzle[0], A.muzzle[1], A.muzzle[2]); rig.add(muzzle);
    const port = new THREE.Object3D(); port.position.set(A.port[0], A.port[1], A.port[2]); (groups.slide || rig).add(port); if (groups.slide) port.position.sub(groups.slide.position);
    let armL: THREE.Group | null = null, armR: THREE.Group | null = null, shell: THREE.Group | null = null, clip: THREE.Group | null = null;
    if (level === 'fp') {
      armR = bake(arm(1, M.fab, M.leaB)); armL = bake(arm(-1, M.fab, M.leaB)); rig.add(armR, armL);
      if (r.family === 'scatter' || r.family === 'long') { shell = roundMesh(r.family); shell.visible = false; rig.add(shell); }
      if (r.family === 'long') { clip = new THREE.Group(); put(rbox(.012, .01, .07, .003), M.gunB, clip); for (let i = 0; i < 5; i++) { const s = roundMesh('long'); s.rotation.x = -H2; s.position.set(0, .03, -.026 + i * .013); clip.add(s); } clip.visible = false; rig.add(clip); }
      root.traverse(o => { o.layers.set(L_VM); const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material)) m.material = heldMaterial(m.material); });
    }
    const c = count(root);
    return { root, rig, groups, rest, recipe: r, muzzle, port, armL, armR, shell, clip, draws: c.draws, tris: c.tris };
  });
}
/** One round as the hand carries it: a scattergun shell (red hull, brass base) lying along z, or a long rifle cartridge standing up. */
export function roundMesh(kind: 'scatter' | 'long' | 'rifle' | 'burst' | 'pistol'): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'scatter') { put(turnedY(.0105, .0105, .05), M.pR, g, [0, 0, 0], [H2, 0, 0]); put(turnedY(.0112, .0112, .014), matOf('brass', true, 0), g, [0, 0, .03], [H2, 0, 0]); }
  else { put(turnedY(.0055, .006, .045), matOf('brass', true, 0), g, [0, 0, 0], [-H2, 0, 0]); put(lathe([[0, .012], [.0045, .0], [.0045, -.004], [0, -.004]], 8), M.gunB, g, [0, 0, -.026], [-H2, 0, 0]); }
  return g;
}
const HELD = new Map<number, GunMesh>();
/** The arm's-length gun (another player's hands, the ground): built once per code and copied (copies share geometry and paint). */
export function heldGun(code: number): THREE.Group { let m = HELD.get(code); if (!m) { m = buildGun(code, 'held'); HELD.set(code, m); if (HELD.size > 40) { const k = HELD.keys().next().value; if (k !== undefined) HELD.delete(k); } } return offDice(() => { const c = m!.root.clone(true); c.traverse(o => { o.userData.shared = true; }); return c; }); }

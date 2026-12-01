// The kit a theme's art file builds with (theme-art.ts explains the whole): its own dice, the record of what each theme draws (ART), lamps,
// and Kit, which finds free ground and puts props down. Kept apart from theme-art.ts so the art files can import it without a loop.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAP, ROAD, OUTPOST, NORTH_PATH, type Prop } from './data';
import { near as nearGround, h as groundH } from './terrain';

/** A generator of its own: the same numbers for the same seed, and nothing drawn from the match's dice. */
export type Dice = (a?: number, b?: number) => number;
export const dice = (s: number): Dice => { let v = (Math.abs(Math.floor(s)) % 2147483645) + 1; return (a = 0, b = 1) => { v = (v * 16807) % 2147483647; return a + (b - a) * (v - 1) / 2147483646; }; };
/** One plain piece of rock noted while the world was laid out, with the numbers it was laid out with (see buildWorld). */
export interface Pending { id: number; kind: 'mesa' | 'butte' | 'spire' | 'rock' | 'crystal' | 'archLeg' | 'archTop' | 'hauler' | 'furnace' | 'stoves'; a: Record<string, number> }
/** A theme's shape for one kind of rock: it builds into `g` in world metres (the arch in its own frame, x along the road), using `D` for any variety. */
export type Shape = (g: THREE.Group, a: Record<string, number>, D: Dice) => void;
export interface Art {
  /** Shapes that replace what a mesa, butte, spire, boulder, crystal growth, the arch or the wrecked hauler look like. */
  shapes?: Partial<Record<Pending['kind'], Shape>>;
  /** Materials of the plain world swapped for others of the theme's (scrub for salt crust, say), by their names in M. */
  swap?: Record<string, string>;
  /** A painted texture (by its name in TX) laid over the plain boulders' skin. */
  rockTx?: string;
  /** Props: the theme's dressing, placed by rule along the roads, round the bases and in the open. None of it is solid or a target. */
  dress?: (k: Kit) => void;
  /** The landmark, built at the spot theme.ts worked out for it (MAP.mark). */
  mark?: (k: Kit, at: [number, number]) => void;
  /** Kinds of shape that only ever stand far from where anyone goes (the skyline): drawn in the colour picture alone, so they cast no shadow and take no ink. */
  far?: Pending['kind'][];
  /** Merges its props in square tiles this many metres across instead of one mesh per material for the whole map, so each tile can be left
   *  out of a picture it is not in (the colour, the ink and the shadow passes) and the near ones draw first and hide the ones behind. For a
   *  place whose props stand thick and tall (Capwood's canopy). */
  tile?: number;
  /** Builds its landmark on a map with more than two starts too (teammaps.ts), where the landmark stands at the middle. */
  ring?: boolean;
}
export const ART: Record<string, Art> = {};
export const defineArt = (id: string, a: Art) => { ART[id] = a; };
/** Lamps the theme's props carry: x, y, z, reach, colour, strength. game.ts lists them with the others each frame; they show by night. */
export const SCENE_LAMPS: [number, number, number, number, [number, number, number], number][] = [];

const segD = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
/** What a theme's art file builds with: its own dice, a test for free ground, and a way to put a prop down. */
export class Kit {
  D: Dice; private flat = new THREE.Group(); private live: THREE.Object3D[] = []; private solids: Prop[]; taken: number[][] = [];
  constructor(public scene: THREE.Scene, public anim: ((t: number) => void)[], props: Prop[], seed: number) { this.D = dice(seed); this.solids = props.filter(p => p.solid); }
  /** Height of the ground. */ y(x: number, z: number) { return Math.max(0, groundH(x, z)); }
  /** Whether a prop `r` metres round fits here: off the bases, the ore fields, the paths, the high ground, every solid thing and every prop put
   *  down before. `road` lets it stand at the road's edge (but never on it); `base` lets it stand at the edge of a base; `high` lets it stand on
   *  the high ground or against a cliff (for a landmark that has to be where it is). */
  open(x: number, z: number, r: number, o: { road?: boolean; base?: boolean; high?: boolean } = {}) {
    const k = MAP.k || 1, [cx, cz] = MAP.mid || [MAP.out[0] / 2, MAP.out[1] / 2];
    if (MAP.hid || MAP.ring ? Math.hypot(x - cx, z - cz) > (MAP.rad || 200) * (MAP.ring ? .9 : .95) : Math.abs(x - cx) > 178 * k || Math.abs(z - cz) > 148 * k) return false;
    if (!o.high && nearGround(x, z, r + 2)) return false;
    const yard = o.base ? 36 : 46; if (Math.hypot(x, z) < yard + r || Math.hypot(x - OUTPOST.x, z - OUTPOST.z) < yard - 6 + r) return false;
    for (const [sx, sz] of MAP.starts || []) if (Math.hypot(x - sx, z - sz) < yard + r) return false;
    const end = [ROAD.x + ROAD.dx * (ROAD.len + 6), ROAD.z + ROAD.dz * (ROAD.len + 6)]; if (segD(x, z, ROAD.x, ROAD.z, end[0], end[1]) < (o.road ? 5.2 : 9.5) + r) return false;
    for (const [ex, ez] of MAP.sites || [MAP.exp]) if (Math.hypot(x - ex, z - ez) < 24 + r || segD(x, z, ex, ez, 0, 0) < 6.5 + r) return false;
    for (const q of (MAP.roads || []).slice(1)) if (segD(x, z, q[0], q[1], q[2], q[3]) < (o.road ? 5 : 8) + r) return false;
    let px = OUTPOST.x, pz = OUTPOST.z; for (const [qx, qz] of NORTH_PATH) { if (segD(x, z, px, pz, qx, qz) < 8.5 + r) return false; px = qx; pz = qz; } if (segD(x, z, px, pz, 0, 0) < 8.5 + r) return false;
    for (const q of this.solids) if (q.alive && Math.hypot(x - q.x, z - q.z) < q.r + r + 1) return false;
    for (const t of this.taken) if (Math.hypot(x - t[0], z - t[1]) < t[2] + r + .4) return false;
    return true;
  }
  /** Puts a prop down on the ground at x, z, turned `ry`, and keeps `r` metres round it for it. Its parts are merged with every other prop's. */
  put(x: number, z: number, ry: number, r: number, build: (g: THREE.Group) => void) { const g = new THREE.Group(); g.position.set(x, this.y(x, z), z); g.rotation.y = ry; build(g); this.flat.add(g); this.taken.push([x, z, r]); return g; }
  /** The same for a prop with moving parts: it is kept as its own group, and `tick` moves it every frame. */
  moving(x: number, z: number, ry: number, r: number, build: (g: THREE.Group) => ((t: number) => void) | void) { const g = new THREE.Group(); g.position.set(x, this.y(x, z), z); g.rotation.y = ry; const f = build(g); this.live.push(g); this.taken.push([x, z, r]); if (f) this.anim.push(f); return g; }
  /** Puts down up to `n` props `r` metres round where players spend their time: round the yards and the outpost (38 to 56 m out), round
   *  each ore field (just outside it), or along the edge of the road, each turned to face the yard, the field or the road. */
  around(where: 'yard' | 'site' | 'road', n: number, r: number, build: (g: THREE.Group, i: number) => void, tries = n * 14) {
    const D = this.D, cs: number[][] = where === 'yard' ? [[0, 0], [OUTPOST.x, OUTPOST.z], ...(MAP.starts || [])] : where === 'site' ? (MAP.sites || [MAP.exp]) as number[][] : [];
    let k = 0;
    for (let i = 0; i < tries && k < n; i++) { let x: number, z: number, ry: number;
      if (where === 'road') { const s = D(8, ROAD.len - 6), off = (D() < .5 ? -1 : 1) * D(5.8 + r, 8.5 + r); x = ROAD.x + ROAD.dx * s - ROAD.dz * off; z = ROAD.z + ROAD.dz * s + ROAD.dx * off; ry = Math.atan2(ROAD.dz * off, -ROAD.dx * off) + D(-.3, .3); }
      else { const c = cs[Math.floor(D(0, cs.length))], a = D(0, 6.28), d = where === 'yard' ? D(38, 56) : D(25 + r, 33 + r); x = c[0] + Math.cos(a) * d; z = c[1] + Math.sin(a) * d; ry = Math.atan2(c[0] - x, c[1] - z) + D(-.4, .4); }
      if (!this.open(x, z, r, { road: where === 'road', base: where === 'yard' })) continue; const kk = k++; this.put(x, z, ry, r, g => build(g, kk)); }
    return k;
  }
  /** The roads players walk, as [ax, az, bx, bz]: on a map with more than two starts, the road from every start to the middle; else the road between the bases. */
  roads(): number[][] { if (MAP.starts && MAP.roads) return MAP.roads; const L = ROAD.len; return [[ROAD.x, ROAD.z, ROAD.x + ROAD.dx * L, ROAD.z + ROAD.dz * L]]; }
  /** A point `s` metres along road `q` (from its first end) and `off` metres to its right, and the road's heading there. */
  along(q: number[], s: number, off = 0): [number, number] { const l = Math.hypot(q[2] - q[0], q[3] - q[1]) || 1, dx = (q[2] - q[0]) / l, dz = (q[3] - q[1]) / l; return [q[0] + dx * s - dz * off, q[1] + dz * s + dx * off]; }
  /** Puts down up to `n` props along the edges of every road (`around('road')` for a map with more than two starts). */
  alongRoads(n: number, r: number, build: (g: THREE.Group, i: number) => void, tries = n * 14) {
    const D = this.D, rs = this.roads(); let k = 0;
    for (let i = 0; i < tries && k < n; i++) { const q = rs[i % rs.length], l = Math.hypot(q[2] - q[0], q[3] - q[1]), s = D(8, l - 14), off = (D() < .5 ? -1 : 1) * D(5.8 + r, 8.5 + r), [x, z] = this.along(q, s, off), [tx, tz] = this.along(q, s, 0);
      if (!this.open(x, z, r, { road: true })) continue; const kk = k++; this.put(x, z, Math.atan2(tx - x, tz - z) + D(-.3, .3), r, g => build(g, kk)); }
    return k;
  }
  /** Keeps a spot so nothing else is put there (for a landmark's footprint). */ keep(x: number, z: number, r: number) { this.taken.push([x, z, r]); }
  /** A lamp at a point given in a prop's own frame. */
  lamp(g: THREE.Object3D, p: [number, number, number], r: number, c: [number, number, number], k = 1) { g.updateWorldMatrix(true, false); const v = new THREE.Vector3(...p).applyMatrix4(g.matrixWorld); SCENE_LAMPS.push([v.x, v.y, v.z, r, c, k]); }
  /** Merges everything put down into one mesh per material, and adds it and the moving props to the world. */
  finish(w: THREE.Object3D, tile = 0) {
    w.add(merge(this.flat, tile));
    for (const g of this.live) { for (const c of [...g.children]) if (!(c as THREE.Mesh).isMesh && c.children.length) c.userData.keep = true; w.add(g); flattenStatic(g); }
  }
}
/** Every mesh under `root`, in world space, merged into one mesh per material. */
export function merge(root: THREE.Object3D, tile = 0) {
  root.updateMatrixWorld(true); const by = new Map<string, { mat: THREE.Material; gs: THREE.BufferGeometry[] }>(), out = new THREE.Group(), V = new THREE.Vector3();
  root.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material)) return; const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrixWorld); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    // a tiled merge files each piece under the tile its middle stands in (each prop's parts are small beside a tile, so they stay together)
    let key = m.material.uuid; if (tile > 0) { m.getWorldPosition(V); key += ':' + Math.floor(V.x / tile) + ',' + Math.floor(V.z / tile); }
    let l = by.get(key); if (!l) by.set(key, l = { mat: m.material, gs: [] }); l.gs.push(g); });
  for (const { mat, gs } of by.values()) { const geo = gs.length > 1 ? mergeGeometries(gs) : gs[0], mesh = new THREE.Mesh(geo, mat);
    if (tile > 0) { geo.computeBoundingSphere(); geo.boundingSphere!.radius += 2; mesh.frustumCulled = true; } else mesh.frustumCulled = false; out.add(mesh); }
  return out;
}
/** A moving prop: the meshes that sit straight in its group are merged by material; groups inside it (the moving parts) are merged one by one. */
export function flattenStatic(g: THREE.Object3D) {
  for (const c of [...g.children]) if (!(c as THREE.Mesh).isMesh && c.children.length) flattenStatic(c);
  const meshes = g.children.filter(c => (c as THREE.Mesh).isMesh) as THREE.Mesh[]; if (meshes.length < 2) return;
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>(); for (const m of meshes) { m.updateMatrix(); const gg = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); gg.applyMatrix4(m.matrix); for (const k of Object.keys(gg.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') gg.deleteAttribute(k); let l = by.get(m.material as THREE.Material); if (!l) by.set(m.material as THREE.Material, l = []); l.push(gg); g.remove(m); }
  for (const [mat, gs] of by) g.add(new THREE.Mesh(gs.length > 1 ? mergeGeometries(gs) : gs[0], mat));
}


// ---------------------------------------------------------------- painted things
import { EXTRA, M, TX, T, paint, tone, grime, offDice, INK, R, type ToonOpts } from './gfx';
import { pen, brush, sky, nicks, hatch, scrawl, frame } from './skins';
type Ctx = CanvasRenderingContext2D;
/** Paints a theme's textures with the rest, once, at start. They are painted on dice of their own, so every other texture comes out as it did. */
export function paintLater(fn: (S: (n: string, tex: THREE.Texture, o?: ToonOpts) => void) => void) { EXTRA.push(() => offDice(() => fn((n, tex, o = {}) => { TX[n] = tex; M[n] = T(tex, o); }))); }
/** A paper poster: pasted, folded twice, grimy, with a dog-eared corner. */
export const paper = (base: string, draw: (g: Ctx, s: number) => void) => paint(base, (g, s) => {
  brush(g, s, base, 12, .2); draw(g, s);
  g.globalAlpha = .3; for (const t of [.34, .67]) pen(g, [[0, s * t], [s * .5, s * t + R(-5, 5)], [s, s * t]], 2.5, tone(base, .55), .1); g.globalAlpha = 1;
  grime(g, s, 6); nicks(g, s, 10, tone(base, .6), 40, 3);
  const c = s * R(.1, .16); g.fillStyle = tone(base, .45); g.beginPath(); g.moveTo(s, s); g.lineTo(s - c, s); g.lineTo(s, s - c); g.fill(); pen(g, [[s - c, s], [s - c * .9, s - c * .9], [s, s - c]], 2.5);
  pen(g, [[3, 3], [s - 3, 3], [s - 3, s - 3], [3, s - 3], [3, 3]], 4, INK, .1);
}, { blot: 30 });
/** Sawn planks painted by hand; `k` is how many times wider than tall the board hangs, `wood` its colour. */
export const board = (k: number, draw: (g: Ctx, w: number, h: number) => void, wood = '#8a6846') => paint(wood, (g, s) => {
  g.save(); g.scale(1 / k, 1); const w = s * k;
  for (let i = 0; i < 46; i++) { g.globalAlpha = R(.15, .4); const y = R(0, s), x = R(-.1, 1) * w; pen(g, [[x, y], [x + R(.1, .4) * w, y + R(-6, 6)]], R(2, 5), R(0, 1) < .5 ? tone(wood, .7) : tone(wood, 1.25), .7); } g.globalAlpha = 1;
  for (const t of [.33, .68]) pen(g, [[0, s * t], [w * .5, s * t + R(-5, 5)], [w, s * t]], 5, INK, .1);
  draw(g, w, s);
  for (const x of [18, w - 18]) for (const y of [.16, .5, .85]) { g.fillStyle = INK; g.beginPath(); g.arc(x, s * y, 7, 0, 7); g.fill(); }
  pen(g, [[4, 4], [w - 4, 4], [w - 4, s - 4], [4, s - 4], [4, 4]], 6, INK, .1);
  g.restore(); grime(g, s, 6);
}, { blot: 0 });
export { pen, brush, sky, nicks, hatch, scrawl, frame, tone, grime, INK, R, paint };

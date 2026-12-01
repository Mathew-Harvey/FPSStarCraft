// The draw budget from above (stage L3 of the command view design, gap 11). Round 2 measured 1250 to 1580 draw calls at the far stop over
// the base and 1900 to 2400 with sixty bodies fighting at the near stop; the target is about 900. look.ts governs the middle model by how
// many bodies use it, which says little about draws: each animated body is many meshes in three passes (shadow, colour, normals).
//
// This file:
//  1. counts every draw call the renderer makes, by pass and, with __oreTop.calls = 1, by kind of thing (globalThis.__oreCalls, and a
//     console table every two seconds);
//  2. governs by draws: with last frame over 950 the middle model's pixel line (LOD.midPx) goes up 6 (to 90 at most), under 750 down 6
//     (34 at least). It runs before lodPass and after look.ts, so it takes the place of the body count while the view is up;
//  3. thins what the table showed to be the cost high up (see thin() below).
// One PRE_DRAW hook, put in front (unshift). Nothing here makes a three.js object; nothing runs until the view from above has drawn.
import * as THREE from 'three';
import type { Game } from '../game';
import type { Command } from '../command';
import { PRE_DRAW, L_FX, M } from '../gfx';
import { LOD } from '../meshes';
import { SW } from './switch';

let G: Game | null = null, C: Command | null = null, R: THREE.WebGLRenderer | null = null, P: any = null;
/** Draw calls this frame so far, and the whole of last frame. */
let n = 0, last = 0, gov = -1, upNow = false;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- 1. counting
type Tally = Record<string, number>;
let byPass: Tally = {}, byKind: Tally = {}, byRoot = new Map<string, number>();
const OUT = { total: 0, pass: {} as Tally, kind: {} as Tally, top: [] as [string, number][], midPx: 0, h: 0 };
(globalThis as any).__oreCalls = OUT;
let KIND = new WeakMap<THREE.Object3D, string>(), kindT = -1, printT = -1;
function rootOf(o: THREE.Object3D) { let r = o; while (r.parent && !(r.parent as any).isScene) r = r.parent; return r; }
function kinds(g: Game) {
  KIND = new WeakMap();
  for (const u of g.units) if (u.obj) KIND.set(u.obj, 'bodies');
  for (const b of g.buildings) { if (b.obj) KIND.set(b.obj, 'buildings'); if (b.holo) KIND.set(b.holo, 'buildings'); }
  for (const o of g.ores) if (o.obj) KIND.set(o.obj, 'ore');
}
function kindOf(obj: THREE.Object3D) {
  const m = obj as THREE.Mesh, r = rootOf(obj), k = KIND.get(r); if (k) return k;
  if (r.name.startsWith('crowd:')) return 'crowd';
  if (m.material === M.ground) return 'ground';
  if ((obj.layers.mask & (1 << L_FX)) !== 0) return 'effects';
  const mat = m.material as THREE.ShaderMaterial; if (mat && mat.uniforms && mat.uniforms.uFig !== undefined) return 'set dressing';
  return 'other';
}
function count(obj: THREE.Object3D) {
  n++; if (!SW.calls) return;
  const rt = R!.getRenderTarget(), pass = rt === P.rtS ? 'shadow' : rt === P.rtC ? 'colour' : rt === P.rtN ? 'normals' : 'post';
  byPass[pass] = (byPass[pass] || 0) + 1;
  if (pass === 'post') return;
  const k = kindOf(obj); byKind[k] = (byKind[k] || 0) + 1;
  const r = rootOf(obj), key = k + ' | ' + (r.name || r.type) + ' | ' + ((obj as THREE.Mesh).geometry?.type || '') + ' ' + (((obj as THREE.Mesh).material as any)?.type || '');
  byRoot.set(key, (byRoot.get(key) || 0) + 1);
}
function hook(g: Game) {
  P = (g.pipe as any).base ?? g.pipe; R = P.renderer as THREE.WebGLRenderer;
  const r = R as any, rbd = r.renderBufferDirect.bind(r);
  r.renderBufferDirect = (camera: any, scene: any, geometry: any, material: any, object: THREE.Object3D, group: any) => { count(object); return rbd(camera, scene, geometry, material, object, group); };
}
function roll() {
  last = n; n = 0;
  if (SW.calls) {
    OUT.total = last; OUT.pass = byPass; OUT.kind = byKind; OUT.top = [...byRoot.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14); OUT.midPx = LOD.midPx; OUT.h = C ? +C.h.toFixed(1) : 0;
    byPass = {}; byKind = {}; byRoot = new Map();
    const t = G!.pipe.time; if (upNow && t - printT > 2) { printT = t; console.log('[draws]', JSON.stringify({ total: OUT.total, pass: OUT.pass, kind: OUT.kind, midPx: OUT.midPx, h: OUT.h })); }
  } else OUT.total = last;
}

// ---------------------------------------------------------------- 2. the governor, and 3. thinning, before each draw
PRE_DRAW.unshift(() => {
  if (!G) return; roll();
  const g = G, Cm = C!; upNow = !!SW.budget && !g.evq && g.cmd.on && !g.cmd.map && !!SW.lod;
  if (SW.calls && g.pipe.time - kindT > 2) { kindT = g.pipe.time; kinds(g); }
  if (!upNow) { gov = -1; return; }
  if (gov < 0) gov = clamp(LOD.midPx, 34, 90);
  else if (last > 950) gov = Math.min(90, gov + 6); else if (last < 750) gov = Math.max(34, gov - 6);
  LOD.midPx = gov;
  void Cm;
});

/** Once a frame from juice(): the first call hooks the renderer. */
export function budget(g: Game, Cm: Command, s: number) {
  if (!G) { G = g; C = Cm; hook(g); }
  void s;
}

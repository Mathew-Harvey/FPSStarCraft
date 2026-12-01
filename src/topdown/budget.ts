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
import { PRE_DRAW, SHADOW_SWAP, L_FX, L_VM, M } from '../gfx';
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
  n++; if (R!.getRenderTarget() === P.rtS) nS++; if (!SW.calls) return;
  const rt = R!.getRenderTarget(), pass = rt === P.rtS ? 'shadow' : rt === P.rtC ? 'colour' : rt === P.rtN ? 'normals' : 'post';
  byPass[pass] = (byPass[pass] || 0) + 1;
  if (pass === 'post') return;
  const k = kindOf(obj), kk = SW.calls === 2 ? pass + ' ' + k : k; byKind[kk] = (byKind[kk] || 0) + 1;   // calls 2: by pass and kind
  const r = rootOf(obj), key = (SW.calls === 2 ? pass + ' ' : '') + k + ' | ' + (r.name || r.type) + ' | ' + ((obj as THREE.Mesh).geometry?.type || '') + ' ' + (((obj as THREE.Mesh).material as any)?.type || '');
  byRoot.set(key, (byRoot.get(key) || 0) + 1);
}
function hook(g: Game) {
  P = (g.pipe as any).base ?? g.pipe; R = P.renderer as THREE.WebGLRenderer;
  const r = R as any, rbd = r.renderBufferDirect.bind(r);
  r.renderBufferDirect = (camera: any, scene: any, geometry: any, material: any, object: THREE.Object3D, group: any) => { count(object); return rbd(camera, scene, geometry, material, object, group); };
}
function roll() {
  last = n; n = 0; if (nS) { if (SHADOW_CUT.cut) sC = nS; else sU = nS; } nS = 0;
  if (SW.calls) {
    OUT.total = last; OUT.pass = byPass; OUT.kind = byKind; OUT.top = [...byRoot.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14); OUT.midPx = LOD.midPx; OUT.h = C ? +C.h.toFixed(1) : 0;
    byPass = {}; byKind = {}; byRoot = new Map();
    const t = G!.pipe.time; if (upNow && t - printT > 2) { printT = t; console.log('[draws]', JSON.stringify({ total: OUT.total, pass: OUT.pass, kind: OUT.kind, midPx: OUT.midPx, h: OUT.h })); }
  } else OUT.total = last;
}

// ---------------------------------------------------------------- 2. the governor, and 3. thinning, before each draw
let otherDraw = false, shX = 0, shZ = 0;
PRE_DRAW.unshift((scene, cam, h) => {
  if (!G) return; ourDraw = scene === G.scene; if (ourDraw) { camNow = cam; hNow = h; }
  // the shadow map is shared by every draw through the pipeline (the portrait and icon sheets in main.ts too): a frame that skips its
  // shadow pass must not reuse a map some other scene drew, so the first frame of ours after another draw always draws its own
  if (scene !== G.scene) { otherDraw = true; return; }
  // and so does a frame whose view has moved on more than 4 m since the map was drawn (a jump on the round map, a fast pan)
  if (shadowOwn && C && (otherDraw || Math.hypot(C.focus.x - shX, C.focus.z - shZ) > 4)) P.frameN = 0; otherDraw = false;
  if (C && P.frameN % P.shadowEvery === 0) { shX = C.focus.x; shZ = C.focus.z; }
  roll();
  const g = G, Cm = C!; upNow = !!SW.budget && !g.evq && g.cmd.on && !g.cmd.map && !!SW.lod;
  if (SW.calls && g.pipe.time - kindT > 2) { kindT = g.pipe.time; kinds(g); }
  if (!upNow) { gov = -1; thin(g, null); shadowCut(); return; }
  if (gov < 0) gov = clamp(LOD.midPx, 34, 90);
  else if (last > 950) gov = Math.min(90, gov + 6); else if (last < 750) gov = Math.max(34, gov - 6);
  LOD.midPx = gov;
  thin(g, Cm);
  shadowCut();
});

// ---------------------------------------------------------------- 4. big fights: a lighter shadow pass (round 3 stage N3, __oreTop.shad3)
// With sixty bodies the shadow pass was still about 600 to 700 draws (1350 to 1750 a frame on average against 1300). Above SHADOW_CUT.on
// calls in the heavier of the last two frames (one of them drew the shadow map), for the shadow pass only (hidden, and put back right
// after it):
//  - a body standing under the middle model's pixel line (LOD.midPx) casts no shadow, and nor does the far crowd (the design's line);
//  - nor does a body or a loose piece of set dressing whose shadow cannot reach the screen: the sun's square is drawn wider than the view,
//    and the table showed about a third of the pass (285 body draws against 192 in colour, 254 set dressing against 165) is off screen.
//    "Cannot reach" is its middle more than SHADOW_CUT.pad metres plus its own size outside the view, so nothing on screen changes.
//    The design's line alone took 47 draws, since at the near stop nearly every body stands over it.
//  - and the shadow map is drawn every fourth frame in place of every third (thin() below).
// Measured in the sixty-body fight (stageN/log-n4.txt): the cut pass is about 100 draws lighter (535 to 625 against 600 to 720); the frame
// average moves less than the fight's own noise, see the stage notes.
// It comes back once the frame would be under SHADOW_CUT.off with the pass drawn in full (the shadow draws of the last full pass and of the
// last cut one are kept, so the line does not flick on and off). Nothing is made; a body's own drawing is untouched.
export const SHADOW_CUT = { on: 1300, off: 1100, pad: 12, cut: false, left: 0, full: 0, thin: 0 };
(globalThis as any).__oreShadowCut = SHADOW_CUT;
let ourDraw = false, camNow: THREE.Camera | null = null, hNow = 0, prev = 0, nS = 0, sU = 0, sC = 0;
const HID: THREE.Object3D[] = [], WPS = new THREE.Vector3(), CPS = new THREE.Vector3(), NDC = new THREE.Vector3();
let dress: THREE.Mesh[] = [], dressT = -1;
function shadowCut() {
  const peak = Math.max(last, prev); prev = last; SHADOW_CUT.full = sU; SHADOW_CUT.thin = sC;
  if (!upNow || SW.shad3 === 0) SHADOW_CUT.cut = false;
  else if (!SHADOW_CUT.cut) { if (peak > SHADOW_CUT.on) SHADOW_CUT.cut = true; }
  else if (peak - sC + sU < SHADOW_CUT.off) SHADOW_CUT.cut = false;
}
SHADOW_SWAP.push(on => {
  if (!on) { for (const o of HID) o.visible = true; HID.length = 0; return; }
  if (!G || !ourDraw || !SHADOW_CUT.cut || !upNow || SW.shad3 === 0 || !camNow) return;
  const g = G, cam = camNow, pe = cam.projectionMatrix.elements, ortho = !!(cam as any).isOrthographicCamera, line = LOD.midPx; cam.getWorldPosition(CPS);
  // the middle of a thing more than pad + r metres outside the view
  const off = (p: THREE.Vector3, r: number) => { NDC.copy(p).project(cam); if (NDC.z > 1) return true; const d = ortho ? 1 : Math.max(.1, p.distanceTo(CPS)), m = SHADOW_CUT.pad + r;
    return Math.abs(NDC.x) > 1 + m * pe[0] / d || Math.abs(NDC.y) > 1 + m * pe[5] / d; };
  let left = 0; const hide = (o: THREE.Object3D) => { o.visible = false; HID.push(o); o.traverse(m => { if ((m as THREE.Mesh).isMesh && m.visible) left++; }); };
  for (const o of g.scene.children) {
    if (!o.visible) continue;
    if ((o as THREE.InstancedMesh).isInstancedMesh && o.name.startsWith('crowd:')) { hide(o); continue; }
    if (!o.userData.lod) continue;
    const size = (o.userData.lodH || 2) * o.scale.y; o.getWorldPosition(WPS);
    const px = size * pe[5] * hNow * .5 / (ortho ? 1 : Math.max(.1, WPS.distanceTo(CPS)));
    if (px < line || off(WPS, size)) hide(o);
  }
  // loose set dressing (as small() finds it), looked up twice a second
  const t = g.pipe.time; if (t - dressT > .5 || t < dressT) { dressT = t; dress = [];
    const look = (o: THREE.Object3D) => { const m = o as THREE.Mesh; if (!m.isMesh || (m as any).isInstancedMesh || Array.isArray(m.material) || m.material === M.ground || !(m.layers.mask & 1)) return; const u = (m.material as THREE.ShaderMaterial).uniforms; if (!u || !u.uFig || u.uFig.value >= .25) return; dress.push(m); };
    for (const o of g.scene.children) { look(o); if (o.type === 'Group' && !o.userData.lod && o.children.length > 20) for (const c of o.children) look(c); } }
  for (const m of dress) {
    if (!m.visible || !m.parent) continue; const geo = m.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere();
    const bs = geo.boundingSphere!; WPS.copy(bs.center).applyMatrix4(m.matrixWorld); const r = bs.radius * Math.max(m.scale.x, m.scale.y, m.scale.z);
    if (off(WPS, r)) hide(m);
  }
  SHADOW_CUT.left = left;
});

// ---------------------------------------------------------------- 3. what the table showed (see the stage notes for the numbers)
// a) The shadow pass was the largest line everywhere (about 450 of 1300 at the near stop, 840 of 1820 in the sixty-body fight). From
//    above the camera moves slowly and the light not at all, so the shadow map is drawn every second frame below a 40 m half-height and
//    every third above it or while the governor is at its limit and still over budget, as the game's own low setting does. The player's setting is kept if it is already sparer, and put back on landing.
// b) HitFx's ground marks (bullet holes, ichor, 56 of them once a fight has gone on) were each three draws, the same at every height.
//    From above they are drawn in the colour pass only (L_FX: no shadow, no ink normals; they are flat marks on the ground), and above a
//    40 m half-height, where each is under 3 px, not at all.
// c) From a 40 m half-height up (and until back under 36 m), loose set dressing (meshes standing on their own in the scene or in the
//    world group, toon paint with uFig under .25, not the ground) under 6 px across is not drawn, and under 12 px casts no shadow. It is
//    done with layers, not visibility, so pools that show and hide their own meshes (debris, chunks) are never fought: a layer the camera
//    does not see (30) for "not drawn", L_VM (colour and ink, no shadow) for "no shadow", and the mesh's own layers put back after.
const LAYER_OFF = 30, SMALL = new Map<THREE.Mesh, number>(); let cand: THREE.Mesh[] = [], candT = -1, high = false;
function small(g: Game, Cm: Command | null) {
  high = !!Cm && (high ? Cm.h >= 36 : Cm.h >= 40);
  if (!high) { if (SMALL.size) { for (const [m, mask] of SMALL) m.layers.mask = mask; SMALL.clear(); } return; }
  const t = g.pipe.time;
  if (t - candT > .5 || t < candT) { candT = t; cand = [];
    const look = (o: THREE.Object3D) => { const m = o as THREE.Mesh; if (!m.isMesh || (m as any).isInstancedMesh || Array.isArray(m.material)) return; const u = (m.material as THREE.ShaderMaterial).uniforms; if (!u || !u.uFig || u.uFig.value >= .25 || m.material === M.ground) return; cand.push(m); };
    for (const o of g.scene.children) { look(o); if (o.type === 'Group' && !o.userData.lod && o.children.length > 20) for (const c of o.children) look(c); }
  }
  const pxm = g.hud.H / (2 * Cm!.h);
  for (const m of cand) {
    let mask = SMALL.get(m); if (mask === undefined) mask = m.layers.mask; if (mask !== 1) continue;   // only meshes on the plain layer
    const geo = m.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere();
    const px = 2 * geo.boundingSphere!.radius * m.scale.x * pxm;   // the pools and dressing are not nested in scaled parents
    const want = px < 6 ? 1 << LAYER_OFF : px < 12 ? 1 << L_VM : 1;
    if (want === 1) { if (SMALL.has(m)) { m.layers.mask = 1; SMALL.delete(m); } } else { if (!SMALL.has(m)) SMALL.set(m, 1); m.layers.mask = want; }
  }
}
let shadowOwn = 0, shadowWas = 0;
const DECAL_HID = new Set<{ m: THREE.Mesh; t: number }>(); let decalsFx = false;
function thin(g: Game, Cm: Command | null) {
  // a) shadows
  if (Cm) { const want = SHADOW_CUT.cut ? 4 : Cm.h >= 40 || (gov >= 90 && last > 950) ? 3 : 2;  /* round 3 N3: every fourth frame in a big fight */ if (!shadowOwn) shadowWas = P.shadowEvery; if (P.shadowEvery === shadowOwn || !shadowOwn) { P.shadowEvery = Math.max(shadowWas, want); shadowOwn = P.shadowEvery; } }
  else if (shadowOwn) { if (P.shadowEvery === shadowOwn) P.shadowEvery = shadowWas; shadowOwn = 0; }
  // c) small set dressing high up
  small(g, Cm);
  // b) ground marks
  const ds = (g.fx as any).decals as { m: THREE.Mesh; t: number }[] | undefined; if (!ds) return;
  if (Cm) {
    const high = Cm.h >= 40;
    for (const d of ds) { if (!decalsFx) d.m.layers.set(L_FX); if (high && d.t > 0 && d.m.visible) { d.m.visible = false; DECAL_HID.add(d); } }
    decalsFx = true;
    if (!high && DECAL_HID.size) { for (const d of DECAL_HID) if (d.t > 0) d.m.visible = true; DECAL_HID.clear(); }
  } else if (decalsFx) {
    for (const d of ds) d.m.layers.set(0);
    for (const d of DECAL_HID) if (d.t > 0) d.m.visible = true; DECAL_HID.clear(); decalsFx = false;
  }
}

/** Once a frame from juice(): the first call hooks the renderer. */
export function budget(g: Game, Cm: Command, s: number) {
  if (!G) { G = g; C = Cm; hook(g); }
  void s;
}

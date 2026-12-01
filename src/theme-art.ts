// The drawn side of the themes (theme.ts holds the table). This file hands a theme's palette, light, air and rock to the renderer, and then, once
// the world is laid out (models.ts buildWorld), builds the theme's own rock over the plain rock, its props and its landmark. All of it runs on
// dice of its own: buildWorld calls themeWorld inside offDice (three.js draws an id from Math.random for every mesh), and every placement here
// comes from a generator seeded by the map. No prop the rules can touch is added, moved, resized or toughened: a themed rock takes over the
// plain rock's place in the drawing and its record (Prop.ranges), so it still crumbles and falls when the rules say so.
// Each theme's art lives in its own file, which calls defineArt; those files are imported at the bottom of this one.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ART, Kit, SCENE_LAMPS, dice, type Pending } from './theme-kit';
import { M, TX, LOOK, GROUND_PAL, CLIFF_PAL, SHARED, L_FX, EYE, SKYU, SHADE_N } from './gfx';
import { MAP, type Prop } from './data';
import { THEMES, type Theme } from './theme';
import { PLACE } from './light';
import { h as groundH } from './terrain';

export type { Pending } from './theme-kit';
const setDefs = (m: THREE.ShaderMaterial, on: Record<string, boolean>) => { const d: Record<string, any> = { ...(m.defines || {}) }; let ch = false; for (const k in on) { if (on[k] && !d[k]) { d[k] = 1; ch = true; } else if (!on[k] && d[k]) { delete d[k]; ch = true; } } if (ch) { m.defines = d; m.needsUpdate = true; } };
let plainRock: THREE.Texture | null = null;
/** Hands the theme's palette, light and air to the renderer. */
export function applyLook(T: Theme) {
  const art = ART[T.id], g = M.ground, gu = g?.uniforms;
  if (gu?.uGP) { (T.ground.pal.length ? T.ground.pal : GROUND_PAL).forEach((c, i) => gu.uGP.value[i].set(c[0], c[1], c[2])); gu.uSheen.value = T.ground.sheen || 0; gu.uChanN.value = 0; const ch = T.ground.chan; if (ch) { gu.uChanC.value.set(...ch.col); gu.uChanB.value.set(...ch.bank); gu.uChanW.value = ch.w; gu.uChanV.value = ch.v; gu.uChanE.value = ch.glow; }
    const f = T.ground.feats; setDefs(g, { G_LINE: f.includes('line'), G_SALT: f.includes('salt'), G_WET: f.includes('wet'), G_CHAN: f.includes('chan'), G_DRY: f.includes('dry') }); }
  const cu = M.mesa?.uniforms; if (cu?.uCB) { (T.cliff.pal.length ? T.cliff.pal : CLIFF_PAL).forEach((c, i) => cu.uCB.value[i].set(c[0], c[1], c[2])); setDefs(M.mesa, { C_WET: T.cliff.feats.includes('wet') }); if (cu.uFogK) cu.uFogK.value = .0032 * (T.cliff.fog ?? 1); }
  const ru = M.rockB?.uniforms; if (ru) { if (!plainRock) plainRock = ru.uMap.value; ru.uMap.value = art?.rockTx && TX[art.rockTx] ? TX[art.rockTx] : plainRock; ru.uColor.value.setRGB(...T.cliff.rock); }
  { const sd = T.shade; SHARED.uShd.value.set(...(sd ? sd.tint : [1, 1, 1] as [number, number, number])); SHARED.uRimS.value.set(...(sd ? sd.rim : [.45, .6, .95] as [number, number, number])); }
  { const n = T.shadeNight; SHADE_N.on = !!n; SHADE_N.day.copy(SHARED.uShd.value); SHADE_N.dayRim.copy(SHARED.uRimS.value); if (n) { SHADE_N.tint.set(...n.tint); SHADE_N.rim.set(...n.rim); } }
  { const e = T.eye; SHARED.uHeatP.value.set(17, 11, 0); EYE.on = !!e; EYE.above.shd.copy(SHARED.uShd.value); EYE.above.rim.copy(SHARED.uRimS.value); EYE.above.heat.set(17, 11, 0);
    if (e) { EYE.eye.shd.set(...e.tint); EYE.eye.rim.set(...e.rim); EYE.eye.heat.set(...e.heat); }
    const b = T.band; SKYU.uBandK.value = b ? b.k : 0; if (b) SKYU.uBand.value.set(...b.col); }
  PLACE.on = T.id === 'frontier' ? null : T.light; SHARED.uGlwN.value = 0; SHARED.uHeatN.value = 0;   // a place's glow pools and lava heat are its art's to set (themeWorld)
  const a = T.air; LOOK.specks = a.specks; LOOK.speckN = a.n; LOOK.speckCol = a.col || null; LOOK.fall = a.fall || 0; LOOK.size = a.size || 1; LOOK.rain = a.rain || 0; LOOK.shimmer = a.shimmer || 0; LOOK.sat = a.sat || 1;
}

/** Builds the theme into the world: called by buildWorld once the plain world is laid out, on dice of its own. */
export function themeWorld(w: THREE.Object3D, scene: THREE.Scene, anim: ((t: number) => void)[], props: Prop[], pend: Pending[], merged: THREE.Mesh[]) {
  const T = THEMES[MAP.theme || ''] || THEMES.frontier, art = ART[T.id]; SCENE_LAMPS.length = 0; applyLook(T); if (!art) return;
  const seed = 50021 + Math.round(MAP.out[0] * 11 + MAP.out[1] * 5) + (MAP.code || 0) * 3;
  // the theme's own rock, built over the plain rock, which is put out of sight below the ground
  if (art.shapes) {
    const by = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; recs: { p: Prop; start: number; count: number }[]; n: number }>(), byFar = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; recs: { p: Prop; start: number; count: number }[]; n: number }>();
    for (const q of pend) { const S = art.shapes[q.kind]; if (!S) continue; const p = props[q.id], g = new THREE.Group(), a = q.a;
      if (q.kind === 'archLeg' || q.kind === 'archTop') { g.position.set(a.x, 0, a.z); g.rotation.y = a.ry; }
      const gy = groundH(p.x, p.z); if (gy > 0) g.position.y = gy;
      S(g, a, dice(seed + q.id * 131)); g.updateMatrixWorld(true); let any = false;
      g.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; any = true; const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); geo.applyMatrix4(m.matrixWorld); for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
        const B = art.far?.includes(q.kind) ? byFar : by; let b = B.get(m.material as THREE.Material); if (!b) B.set(m.material as THREE.Material, b = { geos: [], recs: [], n: 0 }); const count = geo.attributes.position.count; b.recs.push({ p, start: b.n, count }); b.n += count; b.geos.push(geo); });
      if (!any) continue;
      for (const r of p.ranges) { const arr = r.attr.array as Float32Array; for (let k = r.start * 3, e = (r.start + r.count) * 3; k < e; k += 3) { arr[k] = p.x; arr[k + 1] = -80; arr[k + 2] = p.z; } r.attr.needsUpdate = true; }
      p.ranges.length = 0; }
    // shapes the theme keeps far off (Art.far) go on the layer only the colour picture draws: no shadow cast, and no ink round them
    for (const [B, far] of [[by, false], [byFar, true]] as const) for (const [mat, b] of B) { const geo = b.geos.length > 1 ? mergeGeometries(b.geos) : b.geos[0], mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; if (far) mesh.layers.set(L_FX); w.add(mesh); const attr = geo.attributes.position as THREE.BufferAttribute; for (const r of b.recs) r.p.ranges.push({ attr, start: r.start, count: r.count }); }
  }
  if (art.swap) for (const m of merged) { const k = Object.keys(M).find(n => M[n] === m.material); if (k && art.swap[k] && M[art.swap[k]]) m.material = M[art.swap[k]]; }
  const kit = new Kit(scene, anim, props, seed);
  if (art.mark && MAP.mark && !MAP.set && (!MAP.ring || art.ring)) art.mark(kit, MAP.mark);
  if (art.dress) art.dress(kit);
  kit.finish(w, art.tile);
}

import './theme-canyon';
import './theme-storm';
import './theme-glass';
import './theme-capwood';
import './theme-slag';

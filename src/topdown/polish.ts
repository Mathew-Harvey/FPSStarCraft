// Stage AA (strategy-arpg/gap-round8.md, section 3): the last small polish from above, one bench key, __oreTop.polish (0: as before).
//   - AA1 area rings: a Tuner's Ward Hum rings are drawn at 40% of their width and mix(.7, .45, night) of their strength (the violet dome
//     as it is); the warning band every area cast lays down (game.ts warn) at 40% of its width with a 10% fill inside, mix(1, .6, night);
//   - AA2 ore glow: by night the ore crystals (M.ore) keep .75 of their glow and .95 of their paint, so a seam stops being a white blot by
//     a fight (glow is what feeds the glow pass; .75 brought the crystal from 231 to about 170 and no white area is left on it);
//   - AA3 dark paint: dark paint (the Ironhold Breacher's plates, any body's near-black parts) takes the warm key of a night pool as if
//     it were at least .24 in value, at 1.6 strength (gfx.ts, uTopAA). A lift of value in the material, never an outline. The Mute and a
//     dug-in Needler are hidden bodies drawn in the shimmer (fx/kit.ts), so this does not reach them;
//   - AA4 smoke: whatever wears the smoke material (the headframe's chimney column, a vent's plume, a hurt building's and a shell's puffs)
//     at 55% opacity and .7 of its size, drawn in colour only (no ink from the normals pass, no cast shadow).
// AA1, AA2 and AA4 are set just before the 3D draw from above and put back just after it (game.ts render, through TOP.draw), so the
// rules, a bot-only match (no draw) and first person never see them. The few three.js objects this needs (a thin ring, a thin band, a
// fill disc per warning band, a see-through smoke material) are made on the first frame drawn from above, inside offDice. No dice.
import * as THREE from 'three';
import type { Game } from '../game';
import type { Command } from '../command';
import { SHARED, M, offDice, L_FX } from '../gfx';
import { ENV } from '../light';
import { SW } from './switch';
(() => { if (SW.polish === undefined) SW.polish = 1; })();

/** Bench handle `__orePolish` for tuning: ring width and strength by day and night, band width, fill, band strength at night, ore glow and
 *  paint at night, smoke opacity and size. */
const PK = { ringW: .4, ringD: .7, ringN: .45, bandW: .4, fill: .1, bandN: .6, oreE: .75, oreC: .95, darkK: 1.6, darkF: .24, smokeA: .55, smokeS: .7 };
(globalThis as any).__orePolish = PK;

let G: Game | null = null, k0 = 0;
const on = (g: Game) => G === g && !!SW.polish && g.cmd.on && !(g.cmd as any).map && k0 >= .5;
const night = () => Math.max(0, Math.min(1, (ENV.stars - .2) / .6));

/** Each frame from above (Command.view, with the juice): how far the view is up; the shader's key follows the bench switch. */
export function polishFrame(g: Game, _C: Command, s: number) { G = g; k0 = Math.max(0, Math.min(1, s)); SHARED.uTopAA.value.set(SW.polish ? PK.darkK : 0, PK.darkF); }

let THIN: THREE.BufferGeometry | null = null, BAND: THREE.BufferGeometry | null = null, FILLG: THREE.BufferGeometry | null = null, SMOKE: THREE.ShaderMaterial | null = null, smokeSrc: THREE.Material | null = null;
const ORE_C = new THREE.Color(), SMOKY: THREE.Mesh[] = []; let smokeT = -9, smokeG: Game | null = null;
const FILL = new WeakMap<THREE.Mesh, THREE.Mesh>();
type Saved = () => void;
const BACK: Saved[] = [];

/** game.ts render, around the draw: `before` true sets the looks above for this draw, false puts everything back. */
export function polishDraw(g: Game, before: boolean) {
  if (!before) { for (let i = BACK.length - 1; i >= 0; i--) BACK[i](); BACK.length = 0; return; }
  if (BACK.length) polishDraw(g, false);
  if (!on(g)) return;
  const n = night();
  // AA1 the Ward Hum: thinner rings, softer by night (fx.obj tagged in src/factions/veyl/look/wire.ts; children 0 to 3 are its rings)
  for (const o of g.scene.children) {
    if (!o.userData.wardHum) continue;
    if (!THIN) THIN = offDice(() => new THREE.TorusGeometry(1, .03 * PK.ringW, 6, 40));
    const f = PK.ringD + (PK.ringN - PK.ringD) * n;
    for (let i = 0; i < 4 && i < o.children.length; i++) {
      const m = o.children[i] as THREE.Mesh, mat = m.material as THREE.MeshBasicMaterial; if (!m.isMesh || !(m.geometry as any).parameters?.tube) continue;
      const geo = m.geometry, op = mat.opacity; m.geometry = THIN; mat.opacity = op * f; BACK.push(() => { m.geometry = geo; mat.opacity = op; });
    }
  }
  // AA1 the warning band: 40% of its width, a faint fill inside, softer by night
  const W = (g as any).warns as { m: THREE.Mesh; t: number }[] | undefined;
  if (W) for (const w of W) {
    if (w.t <= 0 || !w.m.visible) continue;
    if (!BAND) offDice(() => { BAND = new THREE.RingGeometry(.5 - .08 * PK.bandW, .5, 40); FILLG = new THREE.CircleGeometry(.5 - .08 * PK.bandW, 40); });
    const m = w.m, mat = m.material as THREE.MeshBasicMaterial, geo = m.geometry, op = mat.opacity, fb = 1 + (PK.bandN - 1) * n;
    let fl = FILL.get(m); if (!fl) { fl = offDice(() => new THREE.Mesh(FILLG!, new THREE.MeshBasicMaterial({ color: mat.color, transparent: true, depthWrite: false, side: THREE.DoubleSide }))); fl.visible = false; m.add(fl); FILL.set(m, fl); }
    m.geometry = BAND; mat.opacity = op * fb; fl.visible = true; (fl.material as THREE.MeshBasicMaterial).opacity = PK.fill * fb;
    const f2 = fl; BACK.push(() => { m.geometry = geo; mat.opacity = op; f2.visible = false; });
  }
  // AA2 the ore crystals by night: less glow, a step darker
  const ore = M.ore as THREE.ShaderMaterial | undefined;
  if (ore && ore.uniforms?.uEmis && n > .02) {
    const e = ore.uniforms.uEmis.value as number, c = ORE_C.copy(ore.uniforms.uColor.value as THREE.Color);
    ore.uniforms.uEmis.value = e * (1 + (PK.oreE - 1) * n); (ore.uniforms.uColor.value as THREE.Color).multiplyScalar(1 + (PK.oreC - 1) * n);
    BACK.push(() => { ore.uniforms.uEmis.value = e; (ore.uniforms.uColor.value as THREE.Color).copy(c); });
  }
  // AA4 smoke: see-through and smaller. Every mesh that wears M.smoke: the blast and hurt-building puffs (game.ts puffs) and the standing
  // plumes of the set (the Ironhold headframe's chimney column, models.ts; a vent's plume, ventart.ts), found by a walk of the scene every 2 s
  const src = M.smoke as THREE.ShaderMaterial | undefined;
  if (src && src.uniforms) {
    const t = g.pipe.time; if (t - smokeT > 2 || t < smokeT || smokeG !== g) { smokeT = t; smokeG = g; SMOKY.length = 0; g.scene.traverse(o => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === src) SMOKY.push(o as THREE.Mesh); }); }
    const P = (g as any).puffs as { m: THREE.Mesh; t: number }[] | undefined;
    if (P) for (const f of P) if (f.t > 0 && f.m.material === src && !SMOKY.includes(f.m)) SMOKY.push(f.m);
    for (const m of SMOKY) {
      if (m.material !== src || !m.visible || !m.parent) continue;
      if (!SMOKE || smokeSrc !== src) { smokeSrc = src; SMOKE = offDice(() => { const c = src.clone(); c.uniforms = { ...src.uniforms, uOpacity: { value: PK.smokeA } }; c.transparent = true; c.depthWrite = false; return c; }); }
      SMOKE.uniforms.uOpacity.value = PK.smokeA;
      // on the effects layer for this draw: drawn in colour only, so the normals pass (the ink) and the shadow map do not take a see-through
      // ball for a solid one (in the normals pass it came out as a dark disc over the ground)
      const sx = m.scale.x, sy = m.scale.y, sz = m.scale.z, lm = m.layers.mask; m.material = SMOKE; m.scale.multiplyScalar(PK.smokeS); m.layers.set(L_FX); m.updateMatrixWorld();
      BACK.push(() => { m.material = src; m.scale.set(sx, sy, sz); m.layers.mask = lm; m.updateMatrixWorld(); });
    }
  }
}

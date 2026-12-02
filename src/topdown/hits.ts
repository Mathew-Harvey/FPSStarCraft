// Hits that keep the body in sight (stage S of strategy-arpg/gap-round5.md). From above, a body under steady fire used to turn into a white
// ball: every shielded hit drew a mint sphere round it (game.ts bubble), and every hit swapped the whole body to white (hitfx.ts flash), with
// the glow pass spilling a halo off both. The hit is still felt from above through the number, the star and "KO!" (juice.ts); this keeps the
// body a body:
//   - S1 the shield bubble is a soft mint wash (HITV.bubA of its opacity, HITV.bubS of its size), one per body (HITV.one);
//   - S2 it sits on the body, at a flier's height (game.ts reads `lift`);
//   - S3 the shield strip of the body's bar blinks paper white for BLINK s on a shielded hit (plates.ts reads `shieldBlink`);
//   - S4 the white frame is at most FLASH s, then that body takes no new one for LOCK s; a flier or a body with rad >= BIG takes none;
//   - S5 the "anything white-hot glows" path of the glow pass is halved (gfx.ts, where uHot is set; it reads the bench key itself).
// Bench key `__oreTop.hits` (0: as before). For show only: nothing here touches health, positions or any dice (no Math.random; it makes no
// three.js object). Outside the view from above every value is the first-person one (1 and 1, the flash as asked), so first person and a
// bot-only match are unchanged.
import type * as THREE from 'three';
import type { Game } from '../game';
import type { Command } from '../command';
import { UNIT, Unit } from '../data';
import { SW } from './switch';
import { lift } from './air';
import { ENV, TOPK } from '../light';
import { WHITE_BACK } from '../hitfx';
import { M, offDice } from '../gfx';

export { lift };
(() => { if (SW.hits === undefined) SW.hits = 1; })();

let G: Game | null = null, k0 = 0;
/** How far the look from above is on: the view's `s` from the last frame drawn from above, while the view is still up and the key on. */
const k = () => (G && G.cmd.on && SW.hits ? k0 : 0);
const TOPV = { bubA: .12, bubS: .8, blink: .12, flash: .05, lock: .15, big: 1.4 };
/** The shield bubble (game.ts): opacity and size factors, 1 and 1 in first person; `one`: a body keeps one bubble, a new hit renews it
 *  (from above six guns on one Cantor stacked six additive bubbles into a white ball), 0 in first person. */
export const HITV = {
  get bubA() { return 1 + (TOPV.bubA - 1) * k(); },
  get bubS() { return 1 + (TOPV.bubS - 1) * k(); },
  get one() { return k() >= .5; },
};

/** Each frame from above (Command.view, after the look): how far the view is up, `s` 0 to 1. */
export function hitsFrame(g: Game, _C: Command, s: number) { G = g; k0 = Math.max(0, Math.min(1, s)); nightUnflash(g); acidFrame(); }
const top = () => k() >= .5;
const now = () => G!.pipe.time;

const blinkAt = new Map<number, number>();
/** game.ts bubble(): a shielded hit landed on `u`. */
export function onBubble(u: Unit) { if (!top()) return; blinkAt.set(u.id, now()); if (blinkAt.size > 64) for (const [id, t] of blinkAt) if (now() - t > 1) blinkAt.delete(id); }
/** plates.ts: is this body's shield strip blinking white now? */
export function shieldBlink(u: Unit) { if (!top()) return false; const t = blinkAt.get(u.id); return t !== undefined && now() - t < TOPV.blink; }

// Which body an object is, for the flash (HitFx.flash takes the object). Kept once found, so a body that has just fallen is still known.
const bodyOf = new WeakMap<THREE.Object3D, Unit | null>();
const lockTo = new WeakMap<THREE.Object3D, number>();
/** hitfx.ts flash(): how long the white frame on `obj` lasts, `dur` as asked in first person. 0 for none. */
export function flashFor(obj: THREE.Object3D, dur: number): number {
  if (!top()) return dur;
  let u = bodyOf.get(obj); if (u === undefined) { u = G!.units.find(o => o.obj === obj) || null; if (u) bodyOf.set(obj, u); }
  if (u && (u.air || UNIT[u.kind].air || UNIT[u.kind].rad >= TOPV.big)) return 0;
  const t = now(), l = lockTo.get(obj); if (l !== undefined && t < l && t > l - 5) return 0;
  if (ENV.stars > .4) return 0;   // by night an unlit body's white frame and its glow read as a white column on the dark ground
  lockTo.set(obj, t + TOPV.flash + TOPV.lock); return Math.min(dur, TOPV.flash);
}

// Stage V (strategy-arpg/gap-round6.md): no white ball at night. V0 (stageV/vdiag.mjs) found the ball is a body in its white hit frame
// (hitfx.ts whiteOf: colour 2.3, fully glowing), which by night the glow pass (ENV.glow 2.2) spreads into a ball: with the glow pass off
// it is a white body, with the frame taken off it is the body. The blasts, puffs, flash lamps and white-hot glow were not it (hiding each
// left the ball as it was). S4 refuses the frame at night, but two ways past it were left:
//   - S4 reads ENV.stars at the hit, and ENV only comes up to the hour on a drawn frame: a hit on the first frame after the hour turns (the
//     capture bench sets the hour and steps; at dusk the crossing frame) took the day's rule, and the night drew the body white;
//   - a body could be left wearing a white copy with no frame entry to take it off (a lifted Shellback, then the fallen body it became).
// So on every frame drawn from above at night, before the picture is drawn, every white frame comes off and no body wears a white copy
// (`nightUnflash`). Bench key `__oreTop.night` (0: as before).
// Bench switches used for the diagnosis (stageV/vdiag.mjs, capV.mjs), 1 unless set, from above only: `dFlash` 0 skips every flash lamp
// (light.ts lampsCommit), `dHot` 0 turns the glow pass's white-hot path off (gfx.ts). Neither is a fix; the toggles did not blame them.
(() => { if (SW.night === undefined) SW.night = 1; })();
function nightUnflash(g: Game) {
  if (!top() || !SW.night || ENV.stars <= .4) return;
  const L = (g.fx as any).flashes as { mats: [THREE.Mesh, THREE.Material | THREE.Material[]][] }[] | undefined;
  if (L && L.length) { for (const f of L) for (const [m, mat] of f.mats) m.material = mat; L.length = 0; }
  // A body can also be left wearing a white copy with no frame of its own to take it off (seen on a lifted Shellback and on the fallen
  // body it became). By night from above no body wears one: each white copy goes back to the material it was made from.
  if (WHITE_BACK.size) for (const u of g.units) u.obj.traverse(unwhite);
}
const unwhite = (o: THREE.Object3D) => { const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material)) return; const b = WHITE_BACK.get(m.material); if (b) m.material = b; };
const dk = (key: string) => (top() && SW[key] === 0 ? 0 : 1);
TOPK.flash = () => dk('dFlash');
TOPK.hot = () => dk('dHot');
/** Bench handle (stageV/vdiag.mjs counts flash lamps through it). */
(globalThis as any).__oreNight = { TOPK };

// Stage Z5 (strategy-arpg/gap-round7.md, Small 2): an acid blast at night from above was a yellow-green cloud with a near-white middle
// 126 to 164 px wide, over the bodies under it: its glowing puffs wear M.gGlow, which is self-lit and so feeds the glow pass on the dark
// ground. From above by night those puffs (game.ts explode) wear a copy of it at mix(1, .6, night) of its glow and light (.45, as first
// designed, left dull olive balls; .6 keeps a glow and the widest white area at 32 px against 132 before); the plain acid
// smoke, the debris and the comic star are not touched. The copy is made once, on a frame drawn from above, inside offDice; its uniform
// objects are the shared ones but for its own colour and glow. Bench key `__oreTop.puffZ` (0: as before). First person, and any frame not
// from above, get M.gGlow itself (`puffMat` returns null), so a bot-only match and first person are unchanged.
(() => { if (SW.puffZ === undefined) SW.puffZ = 1; })();
let DIM: THREE.ShaderMaterial | null = null, dimSrc: THREE.ShaderMaterial | null = null, nP = 0;
const PZ = { k: .6 };
(globalThis as any).__orePuff = PZ;
function acidFrame() {
  const src = M.gGlow; if (!top() || !src || !src.uniforms || !src.uniforms.uColor) return;
  if (!DIM || dimSrc !== src) { dimSrc = src; DIM = offDice(() => { const t = src.clone(); t.uniforms = { ...src.uniforms, uColor: { value: src.uniforms.uColor.value.clone() }, uEmis: { value: src.uniforms.uEmis.value } }; return t; }); }
  nP = Math.max(0, Math.min(1, (ENV.stars - .2) / .6)) * (SW.puffZ ?? 1);
  const f = 1 + (PZ.k - 1) * nP; DIM.uniforms.uColor.value.copy(src.uniforms.uColor.value).multiplyScalar(f); DIM.uniforms.uEmis.value = src.uniforms.uEmis.value * f;
}
/** game.ts explode(): the material for an acid blast's glowing puffs, or null for M.gGlow as it is (not from above, by day, key off). */
export function puffMat(): THREE.Material | null { return top() && DIM && nP > .02 ? DIM : null; }

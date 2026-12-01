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
import { ENV } from '../light';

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
export function hitsFrame(g: Game, _C: Command, s: number) { G = g; k0 = Math.max(0, Math.min(1, s)); }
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

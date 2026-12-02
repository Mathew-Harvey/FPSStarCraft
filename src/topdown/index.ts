// The command view's new look and controls (design: strategy-arpg/gap-round1.md). Everything here is for show: nothing changes what
// happens in a match. Shared files call these hooks as TOP.x?.(...), one line each, so every part can be built, switched off on the bench
// (globalThis.__oreTop, see switch.ts and prefs.ts) and merged on its own.
//
// Dice: nothing in this folder makes a three.js object at import, in the Game constructor or at spawn. What has to be made is made on the
// first draw of the view from above, inside offDice (gfx.ts), so the seeded bot-match tests roll the same dice with or without it.
import type * as THREE from 'three';
import type { Game } from '../game';
import type { Hud } from '../hud';
import type { Command } from '../command';
import { SW } from './switch';
import { look } from './look';
import { topFogMaterial } from './fogsheet';
import { belt } from './belt';
import { mini } from './minimap';
import { plates } from './plates';
import { rings } from './rings';
import { airFrame, airDraw } from './air';
import { aim, castFlash, holdAim } from './aim';
import './prefs';
import './swde';
import { mark, paths } from './orders';
import { cursor } from './cursor';
import { pan, follow, lifted, kick, steer } from './cam';
import { juice } from './juice';
import { hitsFrame, puffMat } from './hits';
import { smallFrame } from './small';
import { polishFrame, polishDraw } from './polish';
import './fallen';
import './budget';
// Round 3 stage N bench keys: blot3 (shorter, lighter blast blots), fall3 (the fallen a shade lighter), shad3 (small bodies cast no shadow
// in a big fight), mini3 (the round map sized by the yard, not the scouts).
(() => { const s = (globalThis as any).__oreTop || ((globalThis as any).__oreTop = {}); for (const [k, v] of Object.entries({ blot3: 1, fall3: 1, shad3: 1, mini3: 1 })) if (s[k] === undefined) s[k] = v; })();
// Stage L bench keys: the blast sized for the height, the fallen dimmed, the draw budget (calls: 1 prints draw calls by pass and kind).
(() => { const s = (globalThis as any).__oreTop || ((globalThis as any).__oreTop = {}); for (const [k, v] of Object.entries({ blast: 1, fallen: 1, budget: 1, calls: 0 })) if (s[k] === undefined) s[k] = v; })();

export { SW };
export interface TopHooks {
  /** End of Command.view(): sets the picture from above, by `s` (0 first person, 1 fully above). */
  look?: (g: Game, C: Command, s: number) => void;
  /** The sheet over ground nobody has seen, for Command.veil(). */
  fog?: (tex: THREE.Texture, n: number) => THREE.ShaderMaterial;
  /** The slim command bar along the bottom (stage G). True when it drew, so the HUD skips the classic panel and card. */
  belt?: (hud: Hud, g: Game) => boolean;
  /** The round whole-world map from above (stage H), called where the HUD redraws its minimap. True when it drew, so the old one is skipped. */
  mini?: (hud: Hud, g: Game) => boolean;
  /** The slim bars, names and status words over bodies from above (stage C). True when it drew, so the HUD skips its own unit bars. */
  hud?: (g: Game, cam: THREE.Camera, dt: number) => boolean;
  /** What is drawn on the ground each frame from Command.show: the rings (stage C) and the aiming shapes (stage F). */
  ground?: (g: Game, on: boolean) => void;
  /** An aimed ability was just given: its shape flashes (stage F). */
  castFlash?: () => void;
  /** Hold to aim is on (stage F setting). */
  holdAim?: () => boolean;
  /** Stage D. An order was given (Step['k'], 'r' rally, 'stake', 'steer'): its mark on the ground. True when it drew, so the HUD's text ping is kept for queued orders only. */
  mark?: (g: Game, C: Command, kind: string, x: number, z: number, id?: number, hx?: number, hz?: number) => boolean;
  /** Stage D. Command.show(): the path ribbons, stops and marks for this frame. True when it drew, so the thin lines are hidden. */
  paths?: (g: Game, C: Command, on: boolean) => boolean;
  /** Stage D. After Command.input(): the cursor's shape. */
  cursor?: (g: Game, C: Command) => void;
  /** Stage D. In place of the old pan: eased, a ramped edge band, a speed setting. */
  pan?: (g: Game, C: Command, dt: number) => void;
  /** Stage D. After Command.input(): V follows the picked crew. */
  follow?: (g: Game, C: Command, dt: number, P: Set<string>, wheel: number) => void;
  /** Stage D. End of Command.lift(): offline the body left behind is picked and followed. */
  lifted?: (g: Game, C: Command) => void;
  /** Stage D. Command.view(), on the spot the camera is going to: what is left of a blast's kick. */
  kick?: (g: Game, C: Command, pos: THREE.Vector3) => void;
  /** Stage D. Command.input(), before a right click on the ground is read: holding the right button steers. */
  steer?: (g: Game, C: Command, dt: number, P: Set<string>) => void;
  /** Stage E. Command.view(), after the look: hit flashes, stars, numbers and words from above. */
  juice?: (g: Game, C: Command, s: number) => void;
  /** Stage Z5. Game.explode: the material for an acid blast's glowing puffs, null for M.gGlow as it is. */
  puffMat?: () => THREE.Material | null;
  /** Stage X1. Game.render, just before (true) and just after (false) the 3D draw: fliers from above drawn at their ground size. */
  draw?: (g: Game, before: boolean) => void;
  [k: string]: any;
}
let lastT = 0;
export const TOP: TopHooks = {
  look, fog: topFogMaterial, belt, mini, hud: plates, castFlash, holdAim,
  ground: (g, on) => { const t = g.pipe.time, dt = Math.max(0, Math.min(.1, t - lastT)); lastT = t; airFrame(g, on); rings(g, on); aim(g, on, dt); },
  mark, paths, cursor, pan, follow, lifted, kick, steer,
  juice: (g, C, s) => { hitsFrame(g, C, s); smallFrame(g, C, s); polishFrame(g, C, s); juice(g, C, s); },   // stage S hits (hits.ts), stage Y small items (small.ts), stage AA polish (polish.ts), then stage E's juice
  puffMat,   // stage Z5: an acid blast's glowing puffs from above at night (hits.ts)
  draw: (g, before) => { airDraw(g, before); polishDraw(g, before); },   // stage X1: fliers from above at their ground size, for the draw only (air.ts); stage AA rings, ore, smoke (polish.ts)
};

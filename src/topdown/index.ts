// The command view's new look and controls (design: strategy-arpg/gap-round1.md). Shared files call these hooks as TOP.x?.(...), one
// line each, so every part can be built, switched off on the bench (globalThis.__oreTop, see prefs.ts) and merged on its own.
import type * as THREE from 'three';
import type { Game } from '../game';
import type { Hud } from '../hud';
import { belt } from './belt';
import { mini } from './minimap';
import { plates } from './plates';
import { rings } from './rings';
import { aim, castFlash, holdAim } from './aim';
import './prefs';

export interface TopHooks {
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
  [k: string]: any;
}
let lastT = 0;
export const TOP: TopHooks = {
  belt, mini, hud: plates, castFlash, holdAim,
  ground: (g, on) => { const t = g.pipe.time, dt = Math.max(0, Math.min(.1, t - lastT)); lastT = t; rings(g, on); aim(g, on, dt); },
};

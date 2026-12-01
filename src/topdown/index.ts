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
import './prefs';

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
  [k: string]: any;
}
export const TOP: TopHooks = { look, fog: topFogMaterial, belt, mini };

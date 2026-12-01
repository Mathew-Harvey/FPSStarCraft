// The command view's own look and feel (see the design in strategy-arpg/gap-round1.md). Everything here is for show: nothing changes what
// happens in a match. Shared files reach it through TOP, one optional hook a line (`TOP.look?.(...)`), so a part can be left out cleanly.
//
// Dice: nothing in this folder makes a three.js object at import, in the Game constructor or at spawn. What has to be made is made on the
// first draw of the view from above, inside offDice (gfx.ts), so the seeded bot-match tests roll the same dice with or without it.
import type * as THREE from 'three';
import type { Game } from '../game';
import type { Command } from '../command';
import { SW } from './switch';
import { look } from './look';
import { topFogMaterial } from './fogsheet';

export { SW };
export interface TopHooks {
  /** End of Command.view(): sets the picture from above, by `s` (0 first person, 1 fully above). */
  look?: (g: Game, C: Command, s: number) => void;
  /** The sheet over ground nobody has seen, for Command.veil(). */
  fog?: (tex: THREE.Texture, n: number) => THREE.ShaderMaterial;
}
export const TOP: TopHooks = { look, fog: topFogMaterial };

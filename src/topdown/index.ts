// The command view's new look and controls (design: strategy-arpg/gap-round1.md). Shared files call these hooks as TOP.x?.(...), one
// line each, so every part can be built, switched off on the bench (globalThis.__oreTop, see prefs.ts) and merged on its own.
import type { Game } from '../game';
import type { Hud } from '../hud';
import { belt } from './belt';
import { mini } from './minimap';
import './prefs';

export interface TopHooks {
  /** The slim command bar along the bottom (stage G). True when it drew, so the HUD skips the classic panel and card. */
  belt?: (hud: Hud, g: Game) => boolean;
  /** The round whole-world map from above (stage H), called where the HUD redraws its minimap. True when it drew, so the old one is skipped. */
  mini?: (hud: Hud, g: Game) => boolean;
  [k: string]: any;
}
export const TOP: TopHooks = { belt, mini };

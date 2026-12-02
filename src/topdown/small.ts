// Stage Y (strategy-arpg/gap-round6.md, "Stage Y"): the small items from above, one bench key, __oreTop.small (0: as before).
//   - Small 4: a body's pale glowing paint (the Prism's core, Veyl crystal) is capped at .7 of its value by day and .5 by night (gfx.ts, uTopY);
//   - Small 5: a dug-in Gloam body (any hidden body its own side still sees) is drawn in the effect kit's additive shimmer (fx/kit.ts),
//     the palest thing on the ground at night: from above it is let down to .45 of its strength by night (SHIMMER_K, set before each draw);
//   - Small 7: the dots a building keeps over a listed body are darkened less (gfx.ts), and the picked rings of those bodies are drawn
//     once more over the buildings at 60% (rings.ts);
//   - Small 8: the Omen's Reveal band at 45% and half its width (src/factions/veyl/look/figures.ts reads revealK());
//   - Small 9: blast blots lighter by night, fading over the second half of their time, six at most (juice.ts);
//   - Small 10: four or more picked bodies on one target share one attack ribbon that fades to 35% after 1.2 s (orders.ts);
//   - Small 11: the light pools start at their strength on the first frame after the view opens (look.ts easePools).
// For show only: nothing here touches a rule, a position or the dice. It makes no three.js object (figures.ts makes its thin ring inside
// offDice). Outside the view from above every factor is the first-person one, so first person and a bot-only match are unchanged.
import type { Game } from '../game';
import type { Command } from '../command';
import { SHARED, PRE_DRAW } from '../gfx';
import { SHIMMER_K } from '../fx/kit';
import { ENV } from '../light';
import { SW } from './switch';
(() => { if (SW.small === undefined) SW.small = 1; })();

let G: Game | null = null, k0 = 0;
/** Is stage Y on now: the view up (past half way), the key on. */
export const smallOn = () => !!(G && G.cmd.on && !G.cmd.map && SW.small && k0 >= .5);
/** How far into the night, 0 by day to 1 (the sky's stars, as look.ts lets the ground up by). */
export const nightK = () => Math.max(0, Math.min(1, ENV.stars));
/** The Omen's Reveal from above: [opacity factor, band width factor]; [1, 1] in first person. */
export const revealK = (): [number, number] => smallOn() ? [.45, .5] : [1, 1];

/** Each frame from above (Command.view, with the juice): how far the view is up. The shader's key follows the bench switch. */
export function smallFrame(g: Game, _C: Command, s: number) { G = g; k0 = Math.max(0, Math.min(1, s)); SHARED.uTopY.value = SW.small ? 1 : 0; }

// Before every draw, first person too: the shimmer's strength (1 unless the view from above is up, stage Y on).
PRE_DRAW.push(() => { SHIMMER_K.value = smallOn() ? 1 - .55 * nightK() : 1; });

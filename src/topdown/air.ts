// Fliers from above (stage P of strategy-arpg/gap-round4.md). A flier holds its true height (a rule number: shots start and end there), so
// its body is not moved; its marks move to it instead. Everything in src/topdown that puts a mark on a body reads `lift(u)`:
//   - the bar (plates.ts) projects from the flier's own head;
//   - the ring (rings.ts) floats at the flier's body, the same size on screen as a ring on the ground, at most 1.6 m across a half;
//   - a small paper dot stays on the ground where the ring used to be, so with the tether (fx/kit.ts lift) it shows where an area must land;
//   - picking (command.ts unitAt and the box) tests the body where it is drawn;
//   - the shadow under it is lighter and smaller (fx/kit.ts AIR_SHADE), so it reads as shade, not as a hole.
// Bench key `__oreTop.air` (0: as before). Nothing here makes a three.js object; nothing here runs in a bot-only match.
import type { Game } from '../game';
import { UNIT, Unit } from '../data';
import { AIR_SHADE } from '../fx/kit';

export const SW: Record<string, number> = (() => { const g = globalThis as any; const s = g.__oreTop || (g.__oreTop = {}); if (s.air === undefined) s.air = 1; return s; })();
/** The numbers: the shadow from above (strength and size factors), the cap on a flier's ring, where the ring sits on the body (a share of
 *  bodyY above the flier's height), the foot dot. */
export const AIRV = { shadeK: .6, shadeR: .7, ringMax: 1.6, ringAt: .5, dotPx: 6, dotA: .5 };

let G: Game | null = null;
/** Is the view from above up, with the key on? */
export const airOn = (g: Game | null = G) => !!g && !!SW.air && g.cmd.on && !g.cmd.map;
/** How far a body's marks lift off the ground from above: its flying height while the view from above is up and the key is on, else 0. */
export const lift = (u: Unit, g: Game | null = G) => (u.air && airOn(g) ? u.alt || 0 : 0);
/** Where on a flier the ring sits, in metres above its ground point (0 for a walker or in first person). */
export const ringY = (u: Unit, g: Game | null = G) => { const l = lift(u, g); return l > 0 ? (u.pos.y || 0) + l + UNIT[u.kind].bodyY * AIRV.ringAt : 0; };

/** Each frame, from the ground hook (Command.show): remembers the game, and sets the flier shadow's strength and size for this frame. */
export function airFrame(g: Game, on: boolean) {
  G = g; const top = on && airOn(g);
  AIR_SHADE.k = top ? AIRV.shadeK : 1; AIR_SHADE.r = top ? AIRV.shadeR : 1;
}

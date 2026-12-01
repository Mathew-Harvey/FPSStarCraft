/**
 * The first story job on a map plays that map's intro wide shot before the job's own cut scenes.
 * Which map bases have shown their intro is a bitmask kept in the save (`iv`).
 * The wide shot itself lives elsewhere: a function put in INTRO.shot, or `__ore.wideShot` on the page. With neither, nothing plays.
 */
/** Plays the intro wide shot of map base `base`, then calls `done`. Returns false when it cannot play that map, and then does not call `done`. */
export type WideShot = (base: number, done: () => void) => boolean;
export const INTRO: { seen: number; shot: WideShot | null } = { seen: 0, shot: null };
export const introSeen = (base: number) => !!(INTRO.seen & (1 << base));
export const markIntroSeen = (base: number) => { INTRO.seen |= 1 << base; };
/** Runs `then` after the intro of map base `base`, if that intro has not been seen and a wide shot is there to play it. `save` runs once the map is marked seen. */
export function wideShotFirst(base: number, then: () => void, save?: () => void) {
  const shot = INTRO.shot || (globalThis as { __ore?: { wideShot?: WideShot } }).__ore?.wideShot;
  if (introSeen(base) || typeof shot !== 'function') { then(); return; }
  let ran = false; const once = () => { if (!ran) { ran = true; then(); } };
  if (shot(base, once)) { markIntroSeen(base); save?.(); } else once();
}

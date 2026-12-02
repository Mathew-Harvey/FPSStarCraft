// A small private random generator for show-only effects from above, so they never draw from Math.random (which the seeded rule tests
// replay) nor from gfx's own. Made the first time an effect asks for it.
let R: (() => number) | null = null;
export function rng() {
  if (!R) { let a = 0x9e3779b9 | 0; R = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  return R;
}

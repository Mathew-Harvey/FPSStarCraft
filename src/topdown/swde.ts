// The bench switch keys for stages D and E (see switch.ts): each 1 on, 0 off, on the same shared globalThis.__oreTop object.
const DEF = {
  /** Stage D: order marks on the ground and the dashed path ribbons, in place of the thin lines. */
  marks: 1,
  /** Stage D: the cursor's shapes. */
  cursor: 1,
  /** Stage D: eased pan with a ramped edge band. */
  pan: 1,
  /** Stage D: V follows the picked crew; lifting out of a body follows it. */
  follow: 1,
  /** Stage D: a blast in view kicks the camera. */
  kick: 1,
  /** Stage D: holding the right button steers. */
  steer: 1,
  /** Stage E: hit flashes, stars, numbers, KO words, wider tracers, a smaller blast light. */
  juice: 1,
};
(() => { const g = globalThis as any; const s = g.__oreTop || (g.__oreTop = {}); for (const [k, v] of Object.entries(DEF)) if (s[k] === undefined) s[k] = v; })();
export {};

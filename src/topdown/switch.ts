/** The bench switch, `globalThis.__oreTop`: one key per part of the command view's look, each 0 (off, as before) or 1 (on).
 *  `look` is also a strength: .7 eases the darker ground back a little. For before/after pictures, like `__oreLOD`. */
const DEF = {
  /** Stage A: tone squeeze of the ground, figure lift and rim, short shadows, light pools, ink remap, vignette. */
  look: 1,
  /** Stage B: the nearer zoom (half-height 7 m at the nearest stop instead of 13). */
  cam: 1,
  /** Stage B: the animated middle model from above, with its governor. */
  lod: 1,
  /** Stage B: the near-black sheet over unknown ground. */
  fog: 1,
};
/** One shared object with the belt/map keys from prefs.ts: whichever file loads first makes it, the other fills in its own keys. */
export const SW: typeof DEF & Record<string, number> = (() => { const g = globalThis as any; const s = g.__oreTop || (g.__oreTop = {}); for (const [k, v] of Object.entries(DEF)) if (s[k] === undefined) s[k] = v; return s; })();

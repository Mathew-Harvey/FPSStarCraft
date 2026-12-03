// The weapons of the Veyl and the Gloam in first person: every dial for every driven fighter kind of those two sides, in one place.
// Pure data and small pure functions: no three.js, no DOM, no Game. The match server, the item maker (src/loot/items.ts), the browser and
// the tests all read this file, so a change here moves the game, the server's hit checks and the cards together.
//
// Each driven kind has a row in KINDS: which attack style it uses (STYLE), which item family it can hold (src/loot/items.ts), how hard and
// how far it hits. A style is how the attack is played:
//   Veyl (song and focused light). Every Veyl style builds Resonance (heat, 0 to 1) and is vented with R: a vent with a second, timed press
//   of R. A press inside the window clears the heat at once and makes the next hits ring harder; a press outside it cracks the vent.
//     beam   held on a target, it tightens and hits harder the longer it stays on that one body (Prism, Omen, Chord, Cantus)
//     bolt   hold to charge, let go inside the exact full-charge window for a true note (Lancer, Tuner, Bell)
//     pulse  quick paired bolts; each hit in a row on the same body adds a chime (Swift, Shard)
//     blade  a three-swing chain with a timing window between swings; right mouse lunges (Cantor, Mute)
//     slam   hold to wind up a ground blast, let go inside the window (Warden, Reedwalker)
//   Gloam (the body is the weapon). Spitters carry a gland (pressure, 1 full to 0 empty): spitting fast drains it, it refills when resting,
//   an empty gland must rest before it refills. Biters chain bites and pounce.
//     bite   a three-bite chain with a timing window; right mouse held charges a pounce (Snapper, Pup, Husk, Gnatwing)
//     tusk   the Mulcher's two sweeps and a gore; right mouse is its charge
//     quill  fast, nearly flat thrown quills (Quillback)
//     spine  a line of spines along the ground from under it (Needler)
//     spit   an arced glob that splashes a little (Keeper, Shellback)
//     lob    a heavy arced glob with a wide splash (Lobber, Bloater)
// Only a body a person drives uses any of this. Bots keep their own numbers and brains (rule 1).

export type Style = 'beam' | 'bolt' | 'pulse' | 'blade' | 'slam' | 'bite' | 'tusk' | 'quill' | 'spine' | 'spit' | 'lob';
export type SideFamily = 'edge' | 'reed' | 'bow' | 'chime' | 'pipe' | 'fang' | 'tusk' | 'quill' | 'gland' | 'sac';
/** What right mouse does in each style: focus (narrows, zooms, slows the body), lunge, pounce (held: charges), brace (arc guide, steadier),
 *  charge (the Mulcher's own charge, kept as it was). */
export type Rmb = 'focus' | 'lunge' | 'pounce' | 'brace' | 'charge';

/** One style's dials. Times in seconds, spreads in radians (half-angle of the cone), multipliers are on the kind's own hit. */
export interface StyleDial {
  side: 1 | 2; name: string; rmb: Rmb; pool: 'heat' | 'gland' | 'none';
  /** Weak point multiplier for this attack, in the guns' range (1.5 to 2.6): precise attacks high, wide ones low. */ weak: number;
  /** The best-timed version's weak point multiplier where it differs (true note, pounce from above). */ weakHi?: number;
  /** Spread from the hip and when focused or braced (0 = dead on). */ hip: number; aim: number;
  /** Seconds to bring the focus or brace up. */ adsT: number; /** Degrees of view taken off when focused or braced. */ zoom: number;
  /** Shortest wait between two uses (between beam ticks, between swings, between bolts), before the item's speed. */ every: number;
  /** The most one use can be worth as a multiple of the kind's hit, before the weak point (the timing, the lock, the chain's last swing).
   *  The server's hit check is built from this. */ top: number;
  /** Separate bodies one use can hit (a swing's arc, a blast, a line). */ n: number;
  /** Heat one use adds (Veyl), or gland one use spends (Gloam), spaced out at the base rate. */ cost: number;
  /** How much of top x uses a second a script that plays well lands, against a Linesman script that lands its share of LINESMAN_DPS (calibrated
   *  by test/sides.ts: it sets each kind's hit, so that a well played kind comes to its KINDS dps scaled as the rifle's). */ good: number;
}
export const STYLE: Record<Style, StyleDial> = {
  beam: { side: 1, name: 'Beam', rmb: 'focus', pool: 'heat', weak: 1.6, hip: .03, aim: .012, adsT: .2, zoom: 10, every: .1, top: 1.2, n: 1, cost: .1 / 3.2, good: 1.0 },
  bolt: { side: 1, name: 'Bolt', rmb: 'focus', pool: 'heat', weak: 1.9, weakHi: 2.4, hip: .02, aim: .003, adsT: .22, zoom: 16, every: .97, top: 1.2, n: 1, cost: .16, good: 1.62 },
  pulse: { side: 1, name: 'Pulse', rmb: 'focus', pool: 'heat', weak: 2.0, hip: .016, aim: .006, adsT: .16, zoom: 10, every: .16, top: 1.5, n: 1, cost: .045, good: 1.61 },
  blade: { side: 1, name: 'Blade', rmb: 'lunge', pool: 'heat', weak: 1.7, weakHi: 2.1, hip: 0, aim: 0, adsT: .1, zoom: 0, every: .3, top: 2.1, n: 6, cost: .06, good: 0.70 },
  slam: { side: 1, name: 'Slam', rmb: 'focus', pool: 'heat', weak: 1.5, hip: 0, aim: 0, adsT: .2, zoom: 6, every: .9, top: 1.62, n: 10, cost: .22, good: 1.3 },
  bite: { side: 2, name: 'Bite', rmb: 'pounce', pool: 'none', weak: 1.8, weakHi: 2.4, hip: 0, aim: 0, adsT: .1, zoom: 0, every: .24, top: 2.0, n: 4, cost: 0, good: 0.62 },
  tusk: { side: 2, name: 'Tusk', rmb: 'charge', pool: 'none', weak: 1.5, hip: 0, aim: 0, adsT: .1, zoom: 0, every: .7, top: 1.7, n: 6, cost: 0, good: .78 },
  quill: { side: 2, name: 'Quill', rmb: 'brace', pool: 'gland', weak: 2.2, hip: .018, aim: .004, adsT: .18, zoom: 12, every: .3, top: 1.25, n: 1, cost: .06, good: 0.78 },
  spine: { side: 2, name: 'Spines', rmb: 'brace', pool: 'gland', weak: 1.5, hip: 0, aim: 0, adsT: .2, zoom: 4, every: .9, top: 1.25, n: 8, cost: .16, good: 0.81 },
  spit: { side: 2, name: 'Spit', rmb: 'brace', pool: 'gland', weak: 2.0, hip: .022, aim: .006, adsT: .2, zoom: 8, every: .5, top: 1.25, n: 4, cost: .1, good: 0.8 },
  lob: { side: 2, name: 'Lob', rmb: 'brace', pool: 'gland', weak: 1.5, hip: .03, aim: .01, adsT: .22, zoom: 6, every: .7, top: 1.25, n: 8, cost: .13, good: 0.76 },
};

// ---------------------------------------------------------------- the mechanics, style by style
/** Resonance, the Veyl heat: what a full bar does, how it cools, the vent. A vent takes `t` seconds; its second press is good when it comes
 *  while the vent's marker is between win[0] and win[1] of the way through (a share of t). */
export const RES = {
  /** Heat over 1 locks the attack out for `over` seconds while it falls back to `overTo`. */ over: 2.2, overTo: .55,
  /** Cooling when the attack is not used, a share of the bar a second, after `wait` seconds. */ cool: .32, wait: .45,
  /** The vent: its time, its good window (shares of that time). */ t: 1.4, win: [.5, .72] as [number, number],
  /** A good press: heat to 0 at once, and for `ringT` seconds every hit is worth `ringK` times as much. */ ringT: 1.6, ringK: 1.2,
  /** A bad press (outside the window): the vent stops, heat goes back up to at least `crack`, and the attack is locked for `crackT`. */ crack: .6, crackT: .9,
};
/** The beam: ticks every STYLE.beam.every; on one body it tightens and builds damage from `lo` of its hit to all of it over `lockT` seconds
 *  (Focus builds it `focusK` times as fast). Off the body the lock falls at `off` a second. The beam's cone shrinks to `tight` of itself at full lock. */
export const BEAM = { lockT: 1.0, lo: .4, off: 2.4, focusK: 1.5, tight: .3, heatS: 3.2 };
/** The bolt: hold to charge for `chargeT`; let go in the `win` seconds after that for a true note (all of its hit, the higher weak point).
 *  Let go early: `early[0]` to `early[1]` of the hit by how far the charge got. Held past the window: it sours to `sour` of the hit, and fires
 *  by itself `auto` seconds after the window. `gap` is the wait after a bolt before the next charge starts. Focus widens the window by `focusWin`. */
export const BOLT = { chargeT: .72, win: .15, early: [.2, .7] as [number, number], sour: .55, auto: .45, gap: .25, focusWin: .04, trueHeat: .7 };
/** The pulse: paired bolts on a held button; every hit in a row on the same body adds a chime (`per` more damage, up to `max` chimes); a
 *  miss or another body starts again. */
export const PULSE = { per: .05, max: 5, bloom: .004, bloomMax: .028, bloomRec: .1 };
/** A chain (blades, bites, tusks): after a swing lands the body waits its `every`; then the window is open for `open` seconds, and a press in
 *  it swings the next in the chain (mul). A press during the wait is a rushed swing: the chain starts again and waits `rush` seconds longer.
 *  Too late (or the button simply held): the chain starts again at the plain pace. `wind` is the wind-up before the hit lands. */
export interface Chain { open: number; mul: number[]; rush: number; wind: number; reach: number; cone: number }
export const CHAIN: Record<'blade' | 'bite' | 'tusk', Chain> = {
  blade: { open: .16, mul: [1, 1.2, 1.75], rush: .3, wind: .08, reach: 3.2, cone: .45 },
  bite: { open: .12, mul: [1, 1.15, 1.6], rush: .25, wind: .05, reach: 2.6, cone: .4 },
  tusk: { open: .25, mul: [1, 1.2, 1.7], rush: .35, wind: .22, reach: 4.4, cone: .3 },
};
/** Close fighting (stage 9b), for every style that swings, bites, gores or slams. Only the driven body uses it; online the step is ordinary
 *  movement of the player's own body, so the server needs no new message.
 *  Target pull: when a swing starts, an enemy within the swing's reach + `extra` metres and within `cone` degrees of the crosshair draws the
 *  body toward it: a step of up to `pull` metres over `pullT` seconds (stopping `gap` metres short of its edge), never through cover or a body,
 *  never over a ledge (a ground step taller than the terrain's own step) and never from a crouch while standing still; the view turns at
 *  most `turn` degrees toward the point it will hit. Nothing in the cone: no pull.
 *  Contact: a landed hit holds the view model at its contact pose (the freeze in src/hitfx.ts, FREEZE.melee or FREEZE.weak on a weak point),
 *  the camera is pushed `push` metres toward the hit and eases back over `pushT` seconds, and the stroke's mark stays on the body `markT`.
 *  A clear miss carries the swing `over` times as far past the centre and takes `overT` seconds to come back (the wait itself is the
 *  chain's, unchanged). The chain's window shows on the view model as a held, lifted pose with a glint for its length. */
export interface MeleeDial { pull: number; pullT: number; extra: number; cone: number; gap: number; turn: number; push: number; pushT: number; markT: number; over: number; overT: number }
export const MELEE: Record<'blade' | 'bite' | 'tusk' | 'slam', MeleeDial> = {
  blade: { pull: 1.5, pullT: .12, extra: 1.5, cone: 25, gap: .5, turn: 6, push: .06, pushT: .16, markT: .4, over: 1.6, overT: .45 },
  bite: { pull: 1.5, pullT: .12, extra: 1.5, cone: 25, gap: .35, turn: 6, push: .07, pushT: .14, markT: .4, over: 1.5, overT: .4 },
  // the Mulcher's tusks are heavy: the same pull, a harder push and a longer swing through on a miss
  tusk: { pull: 1.5, pullT: .12, extra: 1.5, cone: 25, gap: .6, turn: 6, push: .1, pushT: .2, markT: .4, over: 1.4, overT: .55 },
  // a slam steps in as its wind-up starts (the Warden's blast lands 3.4 m ahead)
  slam: { pull: 1.5, pullT: .12, extra: 1.5, cone: 25, gap: 2.2, turn: 6, push: .08, pushT: .2, markT: .4, over: 1.2, overT: .4 },
};
/** Kinds whose close-fighting dials differ from their style's: the Reedwalker's slam lands far off where it looks, so it never steps. */
export const MELEE_KIND: Record<string, Partial<MeleeDial>> = { reedwalker: { pull: 0, turn: 0 }, gnatwing: { pull: 0 } };
/** A kind's close-fighting dials, or null for a kind that does not fight close. */
export const meleeOf = (kind: string): MeleeDial | null => { const r = KINDS[kind]; if (!r || !(r.style in MELEE)) return null; return { ...MELEE[r.style as keyof typeof MELEE], ...(MELEE_KIND[kind] || {}) }; };
/** The blade's lunge (right mouse): `dist` metres in `t` seconds; its strike is worth `mul` of the hit; `heat` added; `cd` between lunges. */
export const LUNGE = { dist: 7, t: .22, mul: 1.4, heat: .3, cd: 2.2 };
/** The pounce (right mouse held): charges to full in `chargeT`; the leap covers `d0` + `d1` x charge metres and lands with a bite worth
 *  `mul0` + `mul1` x charge of the hit. A body that comes down on a target from at least `above` metres over its weak point gets the higher
 *  weak point (STYLE.bite.weakHi). `cd` between pounces. */
export const POUNCE = { chargeT: .8, d0: 3, d1: 8, up: 5.5, mul0: 1.2, mul1: .8, above: .4, cd: 2.4, reach: 2.4 };
/** The slam: hold to wind up for `chargeT`; let go inside `win`: struck true, `true` of the hit and `wide` times the radius. Early: `early`
 *  by charge. Past the window it sours (`sour`) and goes by itself after `auto`. `gap` after a slam. */
export const SLAM = { chargeT: .65, win: .18, true: 1.35, wide: 1.25, early: [.3, .75] as [number, number], sour: .6, auto: .4, gap: .3 };
/** The gland, and the spitter's rhythm. The wait between two spits is measured in the style's `every` (after the item's speed): a spit that
 *  comes between beat[0] and beat[1] of those after the last one is on the beat, a clean spit: it costs `cleanK` of a spit and flies dead
 *  straight. One before beat[0] is a quick spit: it costs `quickK` times as much and lands thin, `thin` of the hit. The gland refills at `refill` of itself a second once
 *  nothing has been spat for `wait` seconds; empty, it must rest `rest` seconds first and cannot spit again until it is `wet` full. */
export const GLAND = { beat: [1.35, 1.9] as [number, number], cleanK: .5, quickK: 2.5, thin: .7, wet: .5, refill: .38, wait: .45, rest: 1.5 };
/** Thrown things (quill, spit, lob): speed (m/s), gravity (m/s²), splash radius (m) and the splash's share of the hit. */
/** `up` (stage 14): m/s added straight up when it leaves, as the grenade has, so a lob or spit aimed level at a body carries to it (a lob
 *  aimed level at a body 21 m off reaches it about chest high; with no lift it fell at 12 m). Driven bodies only: bots throw their own way. */
export const THROW: Record<'quill' | 'spit' | 'lob', { speed: number; grav: number; splash: number; splashK: number; up: number }> = {
  quill: { speed: 62, grav: 9, splash: 0, splashK: 0, up: 0 },
  spit: { speed: 30, grav: 16, splash: 1.1, splashK: .5, up: 4 },   // a spit aimed at the middle of a body 18 m off lands on it
  lob: { speed: 24, grav: 14, splash: 2.2, splashK: .6, up: 5.5 },
};

// ---------------------------------------------------------------- every driven kind
/** One driven kind. `dps` is what it does to a plain body (no weak points, no research) when played well, before the item; `hit` is worked
 *  out from it (see hitOf). `range` in metres. `air`: a flier (its hits take the Veyl air levels). `bld`: share of a hit a building takes. */
export interface KindRow { style: Style; family: SideFamily; dps: number; range: number; air?: boolean; bld?: number; splash?: number }
/** How the dps targets were set: a driven Linesman's rifle played well (every shot on the body, a third on the head, reloads included) does
 *  LINESMAN_DPS. A fighter worth V (ore plus gas) is given LINESMAN_DPS x sqrt(V / 50) x a role factor (1 for a plain fighter, under 1
 *  for a body that hits many at once or is mostly a caster). The square root splits a body's worth between staying alive and killing. */
export const LINESMAN_DPS = 53.7;
export const KINDS: Record<string, KindRow> = {
  // Veyl
  cantor: { style: 'blade', family: 'edge', dps: 76, range: 3.2, bld: .6 },
  mute: { style: 'blade', family: 'edge', dps: 108, range: 3.2, bld: .6 },
  lancer: { style: 'bolt', family: 'bow', dps: 100, range: 70 },
  tuner: { style: 'bolt', family: 'bow', dps: 56, range: 40 },
  bell: { style: 'bolt', family: 'bow', dps: 118, range: 30 },
  prism: { style: 'beam', family: 'reed', dps: 152, range: 26, air: true },
  omen: { style: 'beam', family: 'reed', dps: 118, range: 22, air: true },
  chord: { style: 'beam', family: 'reed', dps: 110, range: 18, splash: 2.2 },
  cantus: { style: 'beam', family: 'reed', dps: 170, range: 26, air: true },
  warden: { style: 'slam', family: 'chime', dps: 119, range: 4.6 },
  reedwalker: { style: 'slam', family: 'chime', dps: 105, range: 26 },
  swift: { style: 'pulse', family: 'pipe', dps: 120, range: 30, air: true },
  shard: { style: 'pulse', family: 'pipe', dps: 29, range: 16, air: true },
  // Gloam
  snapper: { style: 'bite', family: 'fang', dps: 38, range: 2.6, bld: .6 },
  pup: { style: 'bite', family: 'fang', dps: 20, range: 2.2, bld: .5 },
  husk: { style: 'bite', family: 'fang', dps: 26, range: 2.4, bld: .5 },
  gnatwing: { style: 'bite', family: 'fang', dps: 96, range: 4, air: true, bld: .5 },
  mulcher: { style: 'tusk', family: 'tusk', dps: 94, range: 4.4, bld: .8 },
  quillback: { style: 'quill', family: 'quill', dps: 70, range: 70 },
  needler: { style: 'spine', family: 'quill', dps: 92, range: 13 },
  keeper: { style: 'spit', family: 'gland', dps: 56, range: 30 },
  shellback: { style: 'spit', family: 'gland', dps: 76, range: 34 },
  lobber: { style: 'lob', family: 'sac', dps: 75, range: 36 },
  bloater: { style: 'lob', family: 'sac', dps: 84, range: 30, air: true },
};
/** The kinds of each side in KINDS, for tests and the audit. */
export const SIDE_KINDS = (side: 1 | 2) => Object.keys(KINDS).filter(k => STYLE[KINDS[k].style].side === side);
/** True when a kind is driven through this file. */
export const styled = (kind: string) => !!KINDS[kind];
/** A third of the hits of a well played script land on the weak point: the average multiplier that gives. */
export const wAvg = (weak: number) => 2 / 3 + weak / 3;
/** The kind's hit at stock: chosen so that `good` x top x uses a second x the weak point average comes to the kind's dps. */
export function hitOf(kind: string): number {
  const r = KINDS[kind], S = STYLE[r.style]; return Math.round(r.dps / (S.good * S.top * wAvg(S.weak) / S.every) * 100) / 100;
}
/** The most a single hit of this kind can be at stock, weak point included (the server's row). */
export const topHit = (kind: string) => { const r = KINDS[kind], S = STYLE[r.style]; return hitOf(kind) * S.top * Math.max(S.weak, S.weakHi ?? 0) * (S.side === 1 ? RES.ringK : 1); };

// ---------------------------------------------------------------- movement per side and kind
/** How each driven body jumps and falls on foot (src/moveplay.ts reads these over its MOVE row). jump: height of the jump (m); fall:
 *  gravity on the way down as a share of the normal (a Veyl floater sinks slowly while Space is held); air: steering left in the air. */
export interface MoveRow { jump: number; fall: number; air: number }
export const MOVE_SIDE: Record<0 | 1 | 2, MoveRow> = { 0: { jump: 1.1, fall: 1, air: .6 }, 1: { jump: 1.2, fall: .3, air: .75 }, 2: { jump: 1.5, fall: 1.1, air: .5 } };
export const MOVE_KIND: Record<string, Partial<MoveRow>> = {
  snapper: { jump: 2.1, air: .6 }, pup: { jump: 1.9 }, husk: { jump: 1.8 }, blister: { jump: 1.7 },   // the light Gloam bodies leap furthest
  mulcher: { jump: .6, fall: 1.3, air: .3 }, keeper: { jump: .8 }, shellback: { jump: .9 },         // the heavy ones barely leave the ground
  warden: { jump: .6, fall: .6, air: .4 }, reedwalker: { jump: .5, fall: .7, air: .3 },             // the big Veyl bodies float less
};
export const moveOf = (side: number, kind: string): MoveRow => ({ ...MOVE_SIDE[(side === 1 || side === 2 ? side : 0) as 0 | 1 | 2], ...(MOVE_KIND[kind] || {}) });

// ---------------------------------------------------------------- keys moved off right mouse
/** Abilities that sat on right mouse (or on R, which the Veyl vent now takes) for a styled kind, and the key they moved to. The kind's old
 *  drive code still reads its old key: the new key is handed to it under the old name. */
export const MOVED: Record<string, { from: string; to: string; label: string }> = {
  // T is free while driving (V and X are squad orders, C and E are taken): a building's train keys only read it while one is looked at.
  // Player two in split screen has it on 8, and a controller on the D-pad's up (src/main.ts).
  cantor: { from: 'Mouse2', to: 'KeyT', label: 'T' }, lancer: { from: 'Mouse2', to: 'KeyT', label: 'T' }, warden: { from: 'Mouse2', to: 'KeyT', label: 'T' },
  tuner: { from: 'KeyR', to: 'KeyT', label: 'T' }, cantus: { from: 'KeyR', to: 'KeyT', label: 'T' },
  quillback: { from: 'Mouse2', to: 'KeyR', label: 'R' }, keeper: { from: 'Mouse2', to: 'KeyR', label: 'R' }, lobber: { from: 'Mouse2', to: 'KeyR', label: 'R' },
};
/** The key an ability shows in the HUD for this kind (an ability moved off right mouse shows its new key). */
export function shownKey(kind: string, hotkey: string): string { const m = MOVED[kind]; if (!m) return hotkey; const h = hotkey.startsWith('Mouse') ? hotkey : hotkey.startsWith('Key') ? hotkey : 'Key' + hotkey; return h === m.from ? m.to : hotkey; }

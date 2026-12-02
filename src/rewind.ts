// Rewind for hit checks (stage 12).
//
// Online, each player's browser works out what its own shots hit and reports each hit ('dm'); the server checks the report against what the
// body could really do (src/net-arms.ts: reach, how hard, how often, a clear line for a gun). Other bodies are drawn on a player's screen
// where the server said they were a moment ago: the snapshot's delay on the way out, plus the screen's own interpolation delay. Checked
// against where bodies are when the report arrives, an honest hit on a moving body near the edge of reach, or one that has just stepped
// behind a rock, is dropped.
//
// So the match keeps a short history of every body (HISTORY: one frame a tick, REWIND.keep seconds): where it stood, its flying height, its
// feet over the ground and crouch (src/netmove.ts), and its facing, which together place its hit shapes (src/weak.ts). A report carries the
// host time its screen was drawing (the view time, 'dm' index 5). The check then also tries the target where it was at that time, rewound
// by at most REWIND.cap seconds: a report older than the cap is checked at the cap. A hit stands if it passes the checks either now or at
// the rewound spot. Rewinding never refuses anything the old check let through, and every other check (how hard, how often, which gun,
// whether the side was sent the target) is the same as before.
//
// The trade: a body that has moved behind cover in the last REWIND.cap seconds can still be hit there, because the shooter saw it in the
// open. That is accepted inside the cap only; past it the body is safe.
//
// The history is written by the match (Match.step) after each tick and read only by the claim check. It never feeds back into the world, so
// a bot-only match and a replay play the same: a replay rebuilds the same history from the same ticks and checks the same claims the same way.
import type { Game } from './game';
import { UNIT, type Unit } from './data';
import { hitBody } from './weak';
import { CROUCH_K } from './moveplay';
import { movesOf, MV } from './netmove';

/** Every dial for rewinding hit checks and for drawing other bodies between snapshots. Seconds of match time. */
export const REWIND = {
  /** How much history the host keeps for every body (s), one frame a tick. */
  keep: 1,
  /** The furthest back a report is checked (s). A report from further back is checked at this. */
  cap: .25,
  /** How far behind the host's clock a screen draws other bodies (s): just over one snapshot gap (snapshots go out 15 times a second). */
  interp: .075,
  /** The longest a screen carries a body on past its newest snapshot when one is late (s), and how long it takes to ease back after (s). */
  extrap: .1, ease: .1,
  /** Off: reports are checked where bodies are now, as before stage 12 (for tests that compare). */
  on: true,
};

/** One frame of a body's history: time, x, z, flying height, feet over the ground, crouched (0 or 1), facing. */
const F = 7, T_ = 0, X = 1, Z = 2, A = 3, FT = 4, C = 5, Y = 6;
interface Ring { d: Float64Array; n: number; head: number }
const HISTORY = new WeakMap<Game, Map<number, Ring>>();
const SIZE = () => Math.ceil(REWIND.keep * 30) + 2;

/** After a tick, on the host: one frame for every live body. Bodies that died are forgotten once a second. */
export function keepHistory(g: Game) {
  let H = HISTORY.get(g); if (!H) HISTORY.set(g, H = new Map());
  const n = SIZE(), t = g.time;
  for (const u of g.units) {
    if (!u.alive) continue; let r = H.get(u.id); if (!r) H.set(u.id, r = { d: new Float64Array(n * F), n: 0, head: 0 });
    const mv = u.pilot ? movesOf(u) : undefined, i = r.head * F, d = r.d;
    d[i + T_] = t; d[i + X] = u.pos.x; d[i + Z] = u.pos.z; d[i + A] = u.alt || 0; d[i + FT] = mv ? mv.foot : 0; d[i + C] = mv && mv.bits & (MV.crouch | MV.slide) ? 1 : 0; d[i + Y] = u.yaw;
    r.head = (r.head + 1) % n; if (r.n < n) r.n++;
  }
  if (Math.round(t * 30) % 30 === 0) { const live = new Set<number>(); for (const u of g.units) if (u.alive) live.add(u.id); for (const id of H.keys()) if (!live.has(id)) H.delete(id); }
}

/** Where a body was at host time `t`, from the history: x, z, flying height, feet, crouch and facing, eased between the two frames either
 *  side. Null when the match keeps no history for it. */
export interface Pose { x: number; z: number; alt: number; foot: number; crouch: number; yaw: number; t: number }
export function poseAt(g: Game, u: Unit, t: number): Pose | null {
  const r = HISTORY.get(g)?.get(u.id); if (!r || !r.n) return null; const n = SIZE(), d = r.d;
  const fr = (k: number) => ((r.head - 1 - k) % n + n) % n * F;   // k frames back from the newest
  let newer = fr(0); if (t >= d[newer + T_]) return pose(d, newer, newer, 0);
  for (let k = 1; k < r.n; k++) { const older = fr(k); if (d[older + T_] <= t) { const span = d[newer + T_] - d[older + T_]; return pose(d, older, newer, span > 0 ? (t - d[older + T_]) / span : 0); } newer = older; }
  return pose(d, newer, newer, 0);   // older than the history: the oldest frame
}
function pose(d: Float64Array, a: number, b: number, k: number): Pose {
  const l = (i: number) => d[a + i] + (d[b + i] - d[a + i]) * k;
  return { t: l(T_), x: l(X), z: l(Z), alt: l(A), foot: l(FT), crouch: k < .5 ? d[a + C] : d[b + C], yaw: k < .5 ? d[a + Y] : d[b + Y] };
}

/** What the rewinds have done since the server started: reports with a view time, how many were rewound to the cap, how many stood only
 *  because of the rewind, and whether the shooter's aim line met the target's shapes now and rewound (for the server log and tuning). */
export const REWOUND = { claims: 0, capped: 0, saved: 0, aimNow: 0, aimBack: 0 };

/** The rewound pose a report should also be checked at: the target where it was at the report's view time, no further back than the cap.
 *  Null when the report has no view time (an older browser), rewind is off, the target is not a body, or the match keeps no history. */
export function rewindFor(g: Game, t: unknown, vt: unknown): Pose | null {
  if (!REWIND.on || typeof vt !== 'number' || !isFinite(vt) || !t || !(typeof t === 'object' && 'kind' in t && (t as Unit).kind in UNIT)) return null;
  const now = g.time, back = Math.min(REWIND.cap, Math.max(0, now - vt)); REWOUND.claims++; if (now - vt > REWIND.cap) REWOUND.capped++;
  return poseAt(g, t as Unit, now - back);
}

/** Whether the shooter's centred aim line (from its eye, along its reported facing and pitch) passes through the target's hit shapes, with
 *  the target at `p` (or where it is now). Counted for the log only: it never refuses a report, because a spread, a blast or a swing is not
 *  on the centre line, and a report could leave its view time out to skip it. */
export function aimMeets(g: Game, by: Unit, t: Unit, p: Pose | null) {
  const mv = movesOf(by), eye = UNIT[by.kind].eye * (mv && mv.bits & (MV.crouch | MV.slide) ? 1 - CROUCH_K : 1) + (mv ? mv.foot : 0) + (by.alt || 0) + (by.pos.y || 0);
  const cp = Math.cos(by.pitch), o = { x: by.pos.x, y: eye, z: by.pos.z }, dir = { x: Math.sin(by.yaw) * cp, y: Math.sin(by.pitch), z: Math.cos(by.yaw) * cp };
  const at = p || { x: t.pos.x, z: t.pos.z, alt: t.alt || 0, foot: movesOf(t)?.foot || 0, crouch: movesOf(t)?.bits && movesOf(t)!.bits & (MV.crouch | MV.slide) ? 1 : 0, yaw: t.yaw, t: g.time };
  return !!hitBody(o, dir, t.kind, { x: at.x, z: at.z, yaw: at.yaw, lift: at.alt + at.foot + (t.pos.y || 0), squash: 1 - CROUCH_K * at.crouch });
}

/** How far ahead (s) a thrown or lobbed shot the host starts for a player should be put (stage 14): the player threw it while their screen
 *  drew the world at view time `vt`, so the host's copy starts as if thrown then: the time since `vt`, no more than REWIND.cap. 0 when the
 *  message has no view time (an older browser) or rewind is off. */
export function leadFor(g: Game, vt: unknown): number {
  if (!REWIND.on || typeof vt !== 'number' || !isFinite(vt)) return 0; return Math.min(REWIND.cap, Math.max(0, g.time - vt));
}

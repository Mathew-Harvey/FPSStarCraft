// Movement on the wire (stage 12): what a driven body is doing besides walking, and how other players' bodies are drawn between snapshots.
//
// The driver's browser adds two numbers to its position report (Net.flush, `me` index 6 and 7): bit flags for the movement state (MV below)
// and the height of its feet over the ground in tenths of a metre (a jump, a climb, a leap). Index 5 is the flier's height, as before; a body
// on the ground sends 0 there. An older browser sends neither and its body is taken as standing (MV 0). The server keeps the two numbers per
// body (MOVES), sends them to every screen as one number at the end of the body's snapshot row (unit row index 13, only when not 0: an older
// browser never reads it), and the host's hit history (src/rewind.ts) keeps them so a rewound claim sees the body crouched or in the air.
//
// The other screens play the matching pose (remotePose: lifted by the jump, squashed by the crouch, tipped by a slide, dash or leap) and move
// that body's hit shapes the same way (remoteLift, remoteSquash in Game.ray): a crouch lowers the head for everyone, as it does for the driver.
// None of this runs in a match nobody plays in: the server keeps MOVES only from a player's report, and every client reader returns 0 or 1
// for a body it was never sent. No dice are thrown here.
import type { Game } from './game';
import type { Unit } from './data';
import { CROUCH_K, MOVE, moveState, leaping } from './moveplay';
import { REWIND } from './rewind';
import { SEAT } from './seats';

/** The movement state bits. */
export const MV = { air: 1, crouch: 2, slide: 4, dash: 8, climb: 16, leap: 32 } as const;
const MV_ALL = 63;
/** The highest feet the server takes from a report (m): a leap goes higher than a jump. */
export const MV_FOOT_MAX = 6;

// ---------------------------------------------------------------- server: what each driven body reported
const MOVES = new WeakMap<Unit, { bits: number; foot: number }>();
/** Reads a position report's movement fields (index 6 flags, 7 feet in tenths of a metre). An older report without them stands the body up. */
export function takeMoves(u: Unit, m: any[]) {
  const b = m.length > 6 && isFinite(+m[6]) ? (+m[6] | 0) & MV_ALL : 0, f = m.length > 7 && isFinite(+m[7]) ? Math.max(0, Math.min(MV_FOOT_MAX, +m[7] / 10)) : 0;
  if (!b && !f) { MOVES.delete(u); return; } MOVES.set(u, { bits: b, foot: f });
}
/** A body's movement state on the server (bits, feet over the ground in m), or none. */
export const movesOf = (u: Unit) => MOVES.get(u);
/** Forget a body's movement state (it was handed back to the bots). */
export const dropMoves = (u: Unit) => { MOVES.delete(u); };
/** The one number at the end of a body's snapshot row: the bits, and the feet in tenths of a metre times 64. 0 when standing. */
export function moveCode(u: Unit) { const s = MOVES.get(u); if (!s) return 0; return s.bits | (Math.min(255, Math.round(s.foot * 10)) << 6); }
export const unpackMove = (n: number) => ({ bits: n & MV_ALL, foot: (n >> 6) / 10 });

// ---------------------------------------------------------------- driver: what this screen reports
/** The two numbers the driver adds to its report: the bits, and the feet over the ground in tenths of a metre. */
export function moveReport(g: Game, me: Unit): [number, number] {
  if (me.air) return [0, 0];
  const s = moveState(g); let b = 0;
  if (s.air || g.footY > .05) b |= MV.air;
  if (g.crouchK > .5) b |= MV.crouch;
  if (s.slide) b |= MV.slide;
  if (g.hopT > 0) b |= MV.dash;
  if (s.climb) b |= MV.climb;
  if (leaping(g)) b |= MV.leap;
  return [b, Math.round(Math.max(0, g.footY) * 10)];
}

// ---------------------------------------------------------------- client: the host's clock, as this screen reckons it
interface Clock { off: number; has: boolean; last: number; speed: number }
const CLOCK = new WeakMap<Game, Clock>();
const clockOf = (g: Game) => { let c = CLOCK.get(g); if (!c) CLOCK.set(g, c = { off: 0, has: false, last: 0, speed: 1 }); return c; };
/** This screen's clock in seconds. A test swaps `now` for its own clock to play a delayed connection without waiting for it. */
export const NETCLOCK = { now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000 };
const nowS = () => NETCLOCK.now();
/** A snapshot came in that the host stamped at `host` seconds (its `tm` field), at local time `at` (s). The offset between the clocks is
 *  the largest seen (the snapshot that came quickest), let down by 1 ms a snapshot so it follows a connection that gets slower. */
export function hearClock(g: Game, host: number, at: number, speed = 1) {
  const c = clockOf(g), s = host - at * speed; c.speed = speed; c.last = host;
  if (!c.has || s > c.off + .5 || s < c.off - 1) { c.off = s; c.has = true; return; }
  c.off = Math.max(s, c.off - .001);
}
/** The host's time now, as this screen reckons it, or NaN before the first stamped snapshot (an older server sends none). */
export function hostNow(g: Game) { const c = CLOCK.get(g); return c && c.has ? nowS() * c.speed + c.off : NaN; }
/** The host time other bodies are drawn at: the host's time now less the interpolation delay, never past the newest snapshot by more than
 *  the extrapolation limit. A shot claim carries this as its view time (src/rewind.ts). NaN before the first stamped snapshot. */
export function viewTime(g: Game) { const c = CLOCK.get(g); if (!c || !c.has) return NaN; return Math.min(hostNow(g) - REWIND.interp, c.last + REWIND.extrap); }

// ---------------------------------------------------------------- client: other bodies between snapshots
interface Sample { t: number; x: number; z: number; yaw: number; mv: number }
interface Track { s: Sample[]; ox: number; oz: number; ck: number; lean: number; lastYaw: number; /** the tip and roll put on the model last frame */ tipA: number; leanA: number }
const TRACK = new WeakMap<Unit, Track>();
const lerpA = (a: number, b: number, k: number) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * k; };
/** Where a track puts the body at host time `t`: between the two snapshots either side, or carried on past the newest for at most
 *  REWIND.extrap seconds. A jump of more than 14 m between two snapshots (a teleport, a respawn) is not drawn as a glide. */
function at(tr: Track, t: number) {
  const s = tr.s, n = s.length; if (!n) return null; const L = s[n - 1];
  if (t >= L.t) { if (n < 2) return { x: L.x, z: L.z, yaw: L.yaw, mv: L.mv }; const P = s[n - 2], dt = L.t - P.t; if (dt <= 0 || (L.x - P.x) ** 2 + (L.z - P.z) ** 2 > 196) return { x: L.x, z: L.z, yaw: L.yaw, mv: L.mv };
    const e = Math.min(t - L.t, REWIND.extrap) / dt; return { x: L.x + (L.x - P.x) * e, z: L.z + (L.z - P.z) * e, yaw: L.yaw, mv: L.mv }; }
  if (t <= s[0].t) return { x: s[0].x, z: s[0].z, yaw: s[0].yaw, mv: s[0].mv };
  for (let i = n - 2; i >= 0; i--) { const A = s[i], B = s[i + 1]; if (A.t <= t) { if ((B.x - A.x) ** 2 + (B.z - A.z) ** 2 > 196) return { x: B.x, z: B.z, yaw: B.yaw, mv: B.mv }; const k = (t - A.t) / Math.max(1e-6, B.t - A.t); return { x: A.x + (B.x - A.x) * k, z: A.z + (B.z - A.z) * k, yaw: lerpA(A.yaw, B.yaw, k), mv: k < .5 ? A.mv : B.mv }; } }
  return { x: L.x, z: L.z, yaw: L.yaw, mv: L.mv };
}
/** A body's row from a snapshot stamped at host time `t`: kept on its track. When the new snapshot moves where the body is drawn right now
 *  (it had been carried on past the old newest one and went elsewhere), the difference is kept as an offset that eases away over REWIND.ease. */
export function hearBody(g: Game, u: Unit, t: number, x: number, z: number, yaw: number, mv: number) {
  let tr = TRACK.get(u); if (!tr) TRACK.set(u, tr = { s: [], ox: 0, oz: 0, ck: 0, lean: 0, lastYaw: yaw, tipA: 0, leanA: 0 });
  const s = tr.s; if (s.length && t <= s[s.length - 1].t) { const L = s[s.length - 1]; L.x = x; L.z = z; L.yaw = yaw; L.mv = mv; return; }
  const vt = viewTime(g), a = isFinite(vt) ? at(tr, vt) : null;
  s.push({ t, x, z, yaw, mv }); while (s.length > 12) s.shift();
  if (a) { const b = at(tr, vt)!; tr.ox += a.x - b.x; tr.oz += a.z - b.z; if (tr.ox * tr.ox + tr.oz * tr.oz > 25) tr.ox = tr.oz = 0; }
}
/** Every frame, for a body somebody else moves: put it where its track says at the view time. Returns false when it has no track yet (an
 *  older server sends no stamp), so the old easing runs instead. */
export function smoothBody(g: Game, u: Unit, dt: number, place = true) {
  const tr = TRACK.get(u), vt = viewTime(g); if (!tr || !tr.s.length || !isFinite(vt)) return false;
  // `place` false (a replay in the page): only the pose, from the newest snapshot; the body is moved by the old easing
  const p = place ? at(tr, vt)! : tr.s[tr.s.length - 1], k = Math.max(0, 1 - dt / REWIND.ease); tr.ox *= k; tr.oz *= k; if (Math.abs(tr.ox) < .005) tr.ox = 0; if (Math.abs(tr.oz) < .005) tr.oz = 0;
  if (place) { u.pos.x = p.x + tr.ox; u.pos.z = p.z + tr.oz; u.yaw = p.yaw; }
  // the pose: the crouch eases in and out as the driver's does; a seat leans with its turning the way its driver's view does (src/seats.ts)
  const m = unpackMove(p.mv), want = m.bits & (MV.crouch | MV.slide) ? 1 : 0, ct = MOVE.crouchT; tr.ck += Math.max(-dt / ct, Math.min(dt / ct, want - tr.ck));
  const S = SEAT[u.kind]; if (S && S.lean) { let dy = u.yaw - tr.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const w = dt > 0 ? dy / dt : 0, l = Math.max(-S.leanMax, Math.min(S.leanMax, -w * S.lean)); tr.lean += (l - tr.lean) * Math.min(1, dt * 8); }
  tr.lastYaw = u.yaw; FOOT.set(u, m.foot); BITS.set(u, m.bits);
  return true;
}
const FOOT = new WeakMap<Unit, number>(), BITS = new WeakMap<Unit, number>();
/** The movement bits another screen last showed for a body (0 when none: a bot, or an older server). */
export const remoteBits = (u: Unit) => BITS.get(u) ?? 0;
/** Metres another player's body is lifted by its jump or climb, on this screen (0 for a body it was never sent a height for). */
export const remoteLift = (u: Unit) => FOOT.get(u) ?? 0;
/** How far another player's body is squashed by its crouch on this screen, as the hit shapes' height factor (1 standing). */
export function remoteSquash(u: Unit) { const tr = TRACK.get(u); return tr && tr.ck > 0 ? 1 - CROUCH_K * tr.ck : 1; }
/** The drawn pose for another player's body, after Game.poseUnits has stood it on the ground: lifted by its feet, squashed by its crouch,
 *  tipped back in a slide, forward in a dash or leap, rolled by a seat's lean. Show only. */
export function remotePose(g: Game, u: Unit) {
  const tr = TRACK.get(u); if (!tr || g.me === u) return; const b = BITS.get(u) ?? 0, f = FOOT.get(u) ?? 0, o = u.obj;
  if (f) o.position.y += f;
  if (tr.ck > 0) o.scale.y *= 1 - CROUCH_K * tr.ck * .8;
  // the tip and the roll are set only while there is one (and put back to level once when it ends), so a flier's own banking is left alone
  const tip = b & MV.slide ? -.35 : b & (MV.dash | MV.leap) ? .3 : b & MV.climb ? .25 : 0, lean = u.air ? 0 : Math.abs(tr.lean) > .005 ? tr.lean : 0;
  if (tip || tr.tipA) { o.rotation.x = tip; tr.tipA = tip; }
  if (lean || tr.leanA) { o.rotation.z = lean; tr.leanA = lean; }
}

// ---------------------------------------------------------------- client: the driver against the server's word
/** The driver's own body is never pulled back for small differences with the server: only when the server holds it more than `at` metres
 *  from anywhere it has been in the last second, for `hold` seconds without closing in, and then it is moved there over `blend` seconds. */
export const DRIVER_FIX = { at: 4, hold: .5, blend: .1 };
interface Fix { trail: { t: number; x: number; z: number }[]; sx: number; sz: number; has: boolean; since: number; d0: number; go: number; gx: number; gz: number }
const FIX = new WeakMap<Game, Fix>();
const fixOf = (g: Game) => { let f = FIX.get(g); if (!f) FIX.set(g, f = { trail: [], sx: 0, sz: 0, has: false, since: -1, d0: 0, go: 0, gx: 0, gz: 0 }); return f; };
/** Where the server last put the driver's body. */
export function hearDriver(g: Game, x: number, z: number) { const f = fixOf(g); f.sx = x; f.sz = z; f.has = true; }
/** Forget the trail (a new body, or the body was just moved by a fix). */
export function resetDriver(g: Game) { FIX.delete(g); }
/** Every frame for the driver's own body. Returns true while a fix is moving it. */
export function fixDriver(g: Game, me: Unit, dt: number, skip: boolean) {
  const f = fixOf(g), now = nowS();
  f.trail.push({ t: now, x: me.pos.x, z: me.pos.z }); while (f.trail.length && f.trail[0].t < now - 1) f.trail.shift();
  if (f.go > 0) { const k = Math.min(1, dt / f.go); me.pos.x += (f.gx - me.pos.x) * k; me.pos.z += (f.gz - me.pos.z) * k; f.go = Math.max(0, f.go - dt); if (f.go <= 0) { f.trail.length = 0; f.since = -1; } return true; }
  if (skip || !f.has) { f.since = -1; return false; }
  let d = 1e9; for (const p of f.trail) d = Math.min(d, Math.hypot(p.x - f.sx, p.z - f.sz));
  if (d <= DRIVER_FIX.at) { f.since = -1; return false; }
  if (f.since < 0 || d < f.d0 - .5) { f.since = now; f.d0 = d; return false; }   // farther than the limit: start the wait, or start it again while it closes in
  if (now - f.since < DRIVER_FIX.hold) return false;
  f.go = DRIVER_FIX.blend; f.gx = f.sx; f.gz = f.sz; FIXES.n++; return true;
}
/** How many times a driver has been moved to the server's spot, on this page (for tests). */
export const FIXES = { n: 0 };

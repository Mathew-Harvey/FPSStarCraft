// The cover kit (first-person overhaul, stage 4): four pieces a body can fight from, laid out on whatever map is loaded.
//  - Low wall: chest high. Crouched behind it a body is out of sight and out of the line of fire; standing, it shoots over the top.
//  - Tall block: a stack of two crates. Stand behind it, step out to shoot.
//  - Perch: a platform 3 m up on two stacked containers, with a ramp up one side. A driven body walks up and stands on top; bots walk round it.
//  - Sight screen: a long thin fence of sheet metal on posts that stops sight and shots.
// Every piece is a Prop in Game.props (so shots, blasts, the wire and the replays already know about it) with a `cover` record that holds
// its real shape: a few upright boxes turned to the piece's heading, one of them a ramp. Shots (Game.ray), bot shots and bot sight, blasts,
// projectiles and walking all use those boxes. Every piece can be broken: it shows two damage states and comes down in chunks.
//
// Cover is laid only in a match a person plays in: the skirmish menu, the match server (and so every replay), a split screen, and every
// page that shows one of those matches. In a match nobody plays in, placeCover is never called, so nothing here runs: no props, no meshes,
// no materials and no dice. The layout comes from the map's own data and a hash of the map and a seed, never from the match's dice.
// Per-match state lives on the Game (Game.cover).
import * as THREE from 'three';
import type { Game } from './game';
import { MAP, VHOME, ROAD, NORTH_PATH, OUTPOST, UNIT, swapEnd, roadPt, startXZ, turnPt, isUnit, type Unit, type Building, type Prop } from './data';
import { multi, MATCH } from './core/sides';
import { turn as ringTurn } from './teammaps';
import * as T from './terrain';
import { M, TX, G, mk, beam, offDice, V3, R, rnd, toonMaterial, INK, tone, stencil, grime, paint, type Ctx } from './gfx';
import { skin, pen, nicks, scrawl } from './skins';
import { slab, rbox } from './sculpt';
import { bake } from './models';
import { shape } from './weak';
import { CROUCH_K, eyeOf, fallFrom } from './moveplay';

export type CoverKind = 'low' | 'tall' | 'perch' | 'screen';

/** Every number of the cover kit. */
export const COVER = {
  /** The pieces. Sizes in metres; hp is the health a piece starts with (a wall is the weakest, the perch the strongest). */
  low: { h: 1.1, len: 3.2, thick: .6, hp: 220 },
  tall: { h: 2.6, w: 2.2, d: 1.2, hp: 420 },
  perch: { h: 3, size: 3.5, rampLen: 6.4, rampW: 1.8, landing: 1.2, rail: .55, /** The blinds at its two ends stand this high over the deck (an eye there is 1.6 m up). */ blind: 2.2, hp: 800 },
  screen: { h: 3, len: 8, thick: .3, hp: 300 },
  /** Damage to cover: a blast counts this many times over, a hit of `heavyAt` or more (a heavy gun) `heavyK` times, anything less (a rifle) `lightK` times. */
  blastK: 2.5, heavyAt: 18, heavyK: 1.5, lightK: .75,
  /** The share of a blast's damage that reaches a body with a piece of cover between it and the blast. */
  blastShield: .35,
  /** Shots from closer than this (m) are swings and bites: cover does not stop them. */
  melee: 4,
  /** The highest a body steps onto a piece without jumping (m): the ramp's slope is far less than this per stride, a low wall far more. */
  step: .45,
  /** A body crouched within this many metres of a piece whose top is over its eye ducks right down behind it: its hit shapes sink until the
   *  top of its weak point is `duckGap` under the top of the piece. */
  duckReach: 1.1, duckGap: .06,
  /** A bot's walking goal closer than this (m, past its own size) to a piece is moved out to here. */
  goalRoom: .5,
  /** A bot going round a piece heads for a point this far (m, past its own size) out from the piece's corner. */
  cornerRoom: .6,
  /** Height: a driven body standing this many metres or more above the ground its target stands on reaches `upK` times as far (REACH end). */
  upAt: 2, upK: 1.25,
  // ---- placement
  /** Nothing within this many metres of a worker's walk from a home building or a field's middle to its ore. */
  routeClear: 6,
  /** Half the width of the corridor kept clear along the straight lanes bots walk (base to base, base to the middle, base to each field, the road, the flank). */
  laneClear: 7,
  /** Nothing within this many metres of a start's middle (its home building and the ground its buildings go up on), or of a field's middle. */
  baseClear: 20, siteClear: 14,
  /** The classic match's Veyl outpost, a whole base from the first second: nothing within this many metres of its middle. */
  outpostClear: 30,
  /** The ring round each base: 2 or 3 pieces this far (m) from the start's middle, facing the way in. */
  ringR: [24, 36] as [number, number], ringN: [2, 3] as [number, number], ringArc: .8,
  /** The middle: each side's perch stands `back` metres toward its own end from the middle and `side` metres off to one flank (its blinds
   *  keep it from seeing down the lanes into either base). Two sight screens stand square to the lane `screen` metres further back on each
   *  flank, a low wall `low` metres back on the far flank and a tall block `tall` metres behind the perch. */
  mid: { back: 10, side: 24, screen: 12, low: 6, tall: 3 },
  /** The flank pocket: a tall block and a low wall this share of the way from the base to the middle, `side` metres off the lane. */
  flank: { at: .55, side: 30 },
  /** A bigger map gets one more pocket each side for every `perK` its size is over 1 (map size k: Small .75, Medium 1, Large 1.4, Vast 2), up to `maxExtra`. */
  perK: .35, maxExtra: 3,
  /** Room between two pieces (m), between a piece and a rock, and between a piece and an ore seam or a vent. */
  gap: 3.5, rockGap: 2.5, oreGap: 4.5,
  /** Ground that rises or falls more than this (m) under a piece is too steep. Pieces stay this share of the world's radius from its middle. */
  slope: { low: .12, tall: .15, perch: .06, screen: .3 } as Record<CoverKind, number>, edge: .86,
  /** How far a spot is looked round before it is given up, in rings 2.5 m apart (on every copy at once, so every side still gets the same). */
  rings: 7, perchRings: 5,
  /** The turns (radians) a sight screen tries at each spot, in this order; walls and blocks try the first three. */
  turns: [0, .4, -.4, .8, -.8, Math.PI / 2],
};

/** One upright box of a piece, in the piece's own frame (u along its length, v across, y up from its ground). A ramp rises along u: `rise`
 *  +1 climbs toward +u, -1 toward -u. A wall top is a box too; it is what keeps a body from walking off the perch. */
export interface Part { cu: number; cv: number; hu: number; hv: number; y0: number; y1: number; rise?: number }
export interface CoverPiece {
  kind: CoverKind; /** The middle of its footprint, its heading (u = cos, sin) and the ground it stands on. */ x: number; z: number; yaw: number; c: number; s: number; gy: number;
  /** Half the footprint along u and v (bots walk round this box), and its height. */ hu: number; hv: number; top: number;
  parts: Part[]; /** Which copy of the layout it is (0 is the yard's side) and which spot of the layout. */ side: number; slot: number;
  /** Its damage state shown, 0 to 2, and the three drawings (made only on a page that draws). */ stage: number; looks?: THREE.Group[]; obj?: THREE.Group;
}
export interface CoverState {
  list: Prop[];
  /** How far each body's height comes from standing on a piece (a perch, a ramp, the top of a wall). */ lift: WeakMap<Unit, number>;
  seed: number;
}

const NAME: Record<CoverKind, string> = { low: 'Low wall', tall: 'Tall block', perch: 'Perch', screen: 'Sight screen' };
const PKIND: Record<CoverKind, Prop['kind']> = { low: 'rock', tall: 'metal', perch: 'metal', screen: 'metal' };

/** The pieces' boxes, in a frame centred on the footprint. */
function partsOf(kind: CoverKind): { parts: Part[]; hu: number; hv: number; top: number } {
  if (kind === 'low') { const L = COVER.low; return { parts: [{ cu: 0, cv: 0, hu: L.len / 2, hv: L.thick / 2, y0: 0, y1: L.h }], hu: L.len / 2, hv: L.thick / 2, top: L.h }; }
  if (kind === 'tall') { const L = COVER.tall; return { parts: [{ cu: 0, cv: 0, hu: L.w / 2, hv: L.d / 2, y0: 0, y1: L.h }], hu: L.w / 2, hv: L.d / 2, top: L.h }; }
  if (kind === 'screen') { const L = COVER.screen; return { parts: [{ cu: 0, cv: 0, hu: L.len / 2, hv: L.thick / 2, y0: 0, y1: L.h }], hu: L.len / 2, hv: L.thick / 2, top: L.h }; }
  // The perch, in its own frame (the platform's middle at 0, 0): the platform, a landing and a ramp along its outer side (+v) climbing toward
  // +u, a low rail round the deck, and a blind at each end (u = -a and u = +a) taller than an eye on the deck. The blinds are what keep a body
  // up there from looking down the lanes into either base: the perch is turned so both bases are off its ends and the middle off its inner side.
  const P = COVER.perch, a = P.size / 2, n = P.rampLen, L1 = P.landing, w = P.rampW, t = .16, rt = P.h + P.rail, bt = P.h + P.blind;
  const u0 = a - L1 - n, cu0 = (u0 + a) / 2, cv0 = w / 2, B = (u1: number, u2: number, v1: number, v2: number, y0: number, y1: number, rise?: number): Part => ({ cu: (u1 + u2) / 2 - cu0, cv: (v1 + v2) / 2 - cv0, hu: (u2 - u1) / 2, hv: (v2 - v1) / 2, y0, y1, rise });
  return { hu: (a - u0) / 2, hv: (2 * a + w) / 2, top: bt, parts: [
    B(-a, a, -a, a, 0, P.h), B(a - L1, a, a, a + w, 0, P.h), B(u0, a - L1, a, a + w, 0, P.h, 1),
    B(-a, -a + t, -a, a, P.h, bt), B(a - t, a, -a, a + w, P.h, bt),
    B(-a, a, -a, -a + t, P.h, rt), B(-a, a - L1, a - t, a, P.h, rt), B(a - L1, a, a + w - t, a + w, P.h, rt),
  ] };
}
/** Where the perch's platform middle sits in its footprint's frame. */
const perchMid = () => { const P = COVER.perch, a = P.size / 2; return [-((a - P.landing - P.rampLen) + a) / 2, -P.rampW / 2]; };

// ---------------------------------------------------------------- shape tests
const loc = (p: CoverPiece, x: number, z: number) => { const dx = x - p.x, dz = z - p.z; return [dx * p.c + dz * p.s, -dx * p.s + dz * p.c]; };
/** A part's top (m over the piece's ground) at u in the piece's frame; a ramp's top at the nearest point on it. */
function partTop(q: Part, u: number) { if (!q.rise) return q.y1; const f = Math.max(0, Math.min(1, (q.rise * (u - q.cu) / q.hu + 1) / 2)); return q.y0 + (q.y1 - q.y0) * f; }
/** The pieces still standing. */
export const live = (g: Game) => g.cover ? g.cover.list.filter(p => p.alive) : [];
/** How many pieces stand, for the minimap's redraw key. */
export const coverLive = (g: Game) => g.cover ? g.cover.list.reduce((n, p) => n + (p.alive ? 1 : 0), 0) : 0;

/** Distance along a ray (origin o, unit direction d) to the first piece, or -1. Only the piece record: the ray never sees the drawing. */
export function rayPiece(pc: CoverPiece, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) {
  const lx = ox - pc.x, lz = oz - pc.z, u0 = lx * pc.c + lz * pc.s, v0 = -lx * pc.s + lz * pc.c, du = dx * pc.c + dz * pc.s, dv = -dx * pc.s + dz * pc.c, y0 = oy - pc.gy;
  let best = -1;
  for (const q of pc.parts) {
    let t0 = 0, t1 = max; const o = [u0 - q.cu, y0, v0 - q.cv], d = [du, dy, dv], mn = [-q.hu, q.y0, -q.hv], mx = [q.hu, q.y1, q.hv]; let ok = true;
    for (let i = 0; i < 3 && ok; i++) { if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) ok = false; } else { let a = (mn[i] - o[i]) / d[i], b = (mx[i] - o[i]) / d[i]; if (a > b) { const s = a; a = b; b = s; } t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) ok = false; } }
    if (!ok) continue;
    if (q.rise) {
      // inside the ramp's box and under its slope: y - top(u) <= 0, a straight line in t
      const k = (q.y1 - q.y0) * q.rise / (2 * q.hu), A = o[1] - q.y0 - (q.y1 - q.y0) / 2 - k * o[0], B = d[1] - k * d[0], at0 = A + B * t0;
      if (at0 > 0) { if (B >= 0) continue; const ts = -A / B; if (ts > t1) continue; t0 = ts; }
    }
    if (t0 > 1e-4 && (best < 0 || t0 < best)) best = t0;
  }
  return best;
}
/** The first standing piece along a ray within `max`, and how far. */
export function coverRay(g: Game, o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, max: number): { p: Prop; t: number } | null {
  const st = g.cover; if (!st) return null; let hit: Prop | null = null, best = max;
  for (const p of st.list) {
    if (!p.alive) continue; const ox = p.x - o.x, oz = p.z - o.z, a = d.x * d.x + d.z * d.z, along = a > 1e-9 ? (ox * d.x + oz * d.z) / a : 0;
    if (along < -p.r || along > best + p.r) continue; const cx = o.x + d.x * along - p.x, cz = o.z + d.z * along - p.z; if (cx * cx + cz * cz > p.r * p.r && a > 1e-9) continue;
    const t = rayPiece(p.cover!, o.x, o.y, o.z, d.x, d.y, d.z, best); if (t > 0 && t < best) { best = t; hit = p; }
  }
  return hit ? { p: hit, t: best } : null;
}
/** The first piece between two points, skipping `skip`, or null. */
export function coverBetween(g: Game, ax: number, ay: number, az: number, bx: number, by: number, bz: number, skip: Prop | null = null): Prop | null {
  const st = g.cover; if (!st) return null; const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz); if (L < 1e-3) return null;
  let hit: Prop | null = null, best = L;
  for (const p of st.list) {
    if (!p.alive || p === skip) continue; if (segD(p.x, p.z, ax, az, bx, bz) > p.r) continue;
    const t = rayPiece(p.cover!, ax, ay, az, dx / L, dy / L, dz / L, best); if (t > 0 && t < best) { best = t; hit = p; }
  }
  return hit;
}
/** The piece a point is inside, or null (a bolt or a grenade flying into cover). */
export function coverAt(g: Game, x: number, y: number, z: number): Prop | null {
  for (const p of live(g)) { if (Math.abs(x - p.x) > p.r || Math.abs(z - p.z) > p.r) continue; const pc = p.cover!, [u, v] = loc(pc, x, z), h = y - pc.gy;
    for (const q of pc.parts) if (Math.abs(u - q.cu) <= q.hu && Math.abs(v - q.cv) <= q.hv && h >= q.y0 - .05 && h <= partTop(q, u)) return p; }
  return null;
}
/** How high a body standing at (x, z) is held over the ground by a piece under it (the perch, its ramp, the top of a wall), or 0. */
export function liftAt(g: Game, x: number, z: number) {
  let best = 0;
  for (const p of live(g)) { if (Math.abs(x - p.x) > p.r || Math.abs(z - p.z) > p.r) continue; const pc = p.cover!, [u, v] = loc(pc, x, z);
    for (const q of pc.parts) if (Math.abs(u - q.cu) <= q.hu && Math.abs(v - q.cv) <= q.hv) best = Math.max(best, pc.gy + partTop(q, u) - T.h(x, z)); }
  return best;
}
/** The way out of a piece's surface at a point (for a bullet hole's decal). */
export function coverNormal(p: Prop, x: number, y: number, z: number, out: THREE.Vector3) {
  const pc = p.cover!, [u, v] = loc(pc, x, z), h = y - pc.gy; let bd = 1e9, nu = 0, nv = 0, up = false;
  for (const q of pc.parts) { const du = u - q.cu, dv = v - q.cv; if (Math.abs(du) > q.hu + .2 || Math.abs(dv) > q.hv + .2) continue;
    const fu = q.hu - Math.abs(du), fv = q.hv - Math.abs(dv), fy = Math.abs(partTop(q, u) - h);
    if (fy < bd && fy < fu && fy < fv) { bd = fy; up = true; } if (fu < bd) { bd = fu; up = false; nu = Math.sign(du) || 1; nv = 0; } if (fv < bd) { bd = fv; up = false; nu = 0; nv = Math.sign(dv) || 1; } }
  if (up) return out.set(0, 1, 0); return out.set(nu * pc.c - nv * pc.s, 0, nu * pc.s + nv * pc.c);
}

// ---------------------------------------------------------------- walking
/** Pushes a body out of the pieces. A body somebody drives meets each box as it is: one it can step up (the ramp's low end, the top of the
 *  perch from the ramp, the top of a wall from a jump) it walks onto. A body the computer walks meets one box per piece and slides along
 *  it toward its goal, heading for the nearer end when the goal is straight through: the same as Game.collide does for a building. */
export function coverCollide(g: Game, u: Unit, gx: number, gz: number, ai: boolean) {
  const st = g.cover; if (!st) return; const r = UNIT[u.kind].rad * .75, p = u.pos, drv = !ai || !!u.pilot, feet = p.y + (u === g.me ? g.footY : 0);
  for (const q of st.list) {
    if (!q.alive || Math.abs(p.x - q.x) > q.r + r || Math.abs(p.z - q.z) > q.r + r) continue; const pc = q.cover!;
    if (!drv) {
      const [lu, lv] = loc(pc, p.x, p.z), eu = pc.hu + r, ev = pc.hv + r; if (Math.abs(lu) >= eu || Math.abs(lv) >= ev) continue;
      const [gu, gv] = loc(pc, gx, gz); let nu = lu, nv = lv; const pu = eu - Math.abs(lu), pv = ev - Math.abs(lv);
      if (pu < pv) { nu += Math.sign(lu || 1) * pu; nv += (Math.abs(gv) < ev && gu * lu < 0 ? Math.sign(lv || 1) : Math.sign(gv - lv || 1)) * .07; }
      else { nv += Math.sign(lv || 1) * pv; nu += (Math.abs(gu) < eu && gv * lv < 0 ? Math.sign(lu || 1) : Math.sign(gu - lu || 1)) * .07; }
      p.x = pc.x + nu * pc.c - nv * pc.s; p.z = pc.z + nu * pc.s + nv * pc.c; continue;
    }
    for (const b of pc.parts) {
      const [lu, lv] = loc(pc, p.x, p.z), du = lu - b.cu, dv = lv - b.cv, eu = b.hu + r, ev = b.hv + r; if (Math.abs(du) >= eu || Math.abs(dv) >= ev) continue;
      const top = pc.gy + partTop(b, Math.max(b.cu - b.hu, Math.min(b.cu + b.hu, lu))); if (top <= feet + COVER.step || feet >= pc.gy + b.y1) continue;
      if (b.y0 > 0 && feet + UNIT[u.kind].eye < pc.gy + b.y0) continue;   // under a rail that is over its head: never, but cheap to say
      const pu = eu - Math.abs(du), pv = ev - Math.abs(dv); let nu = lu, nv = lv; if (pu < pv) nu += Math.sign(du || 1) * pu; else nv += Math.sign(dv || 1) * pv;
      p.x = pc.x + nu * pc.c - nv * pc.s; p.z = pc.z + nu * pc.s + nv * pc.c;
    }
  }
}
/** Game.collide's last step with cover on the map: the cliff check (terrain.ts block) on the ground's own height, then the body is lifted
 *  onto whatever piece it stands on. A driven body that walks off a piece, or whose piece breaks under it, falls (src/moveplay.ts). */
export function coverBlock(g: Game, u: Unit, gx: number, gz: number, ai: boolean) {
  const st = g.cover!, p = u.pos, L = st.lift.get(u) || 0; p.y -= L; T.block(p, gx, gz, ai);
  const S = !ai || u.pilot ? liftAt(g, p.x, p.z) : 0; p.y += S; if (S === L) return; if (S) st.lift.set(u, S); else st.lift.delete(u);
  if (u === g.me) { const f = g.footY + L - S; if (f > .02) fallFrom(g, f); else g.footY = Math.max(0, f); }
}
/** Whether the segment (u0, v0)-(u1, v1) passes through the box |u| < eu, |v| < ev (a slab test). */
function crosses(u0: number, v0: number, u1: number, v1: number, eu: number, ev: number) {
  let t0 = 0, t1 = 1; const o = [u0, v0], d = [u1 - u0, v1 - v0], e = [eu, ev];
  for (let i = 0; i < 2; i++) { if (Math.abs(d[i]) < 1e-9) { if (Math.abs(o[i]) >= e[i]) return false; continue; } let a = (-e[i] - o[i]) / d[i], b = (e[i] - o[i]) / d[i]; if (a > b) { const s = a; a = b; b = s; } t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 >= t1) return false; }
  return true;
}
/** Where a bot walking to (x, z) should head now, when cover is in the way, or null when nothing is. A goal on or against a piece (a guard
 *  spot in a formation, a rally point) is moved out to the piece's nearest side; a piece across the straight walk sends the bot to the
 *  corner of it that makes the shorter way round (`round` true: a corner to pass, not a place to stop). Without this a bot sent past a long
 *  sight screen would slide along it, against its own step, for ever. */
export function coverGoal(g: Game, u: Unit, x: number, z: number): [number, number, boolean] | null {
  const r = UNIT[u.kind].rad * .75, room = r + COVER.goalRoom; let out: [number, number, boolean] | null = null;
  for (const p of live(g)) {
    if (Math.abs(x - p.x) > p.r + room || Math.abs(z - p.z) > p.r + room) continue; const pc = p.cover!, [gu, gv] = loc(pc, x, z), eu = pc.hu + room, ev = pc.hv + room;
    if (Math.abs(gu) >= eu || Math.abs(gv) >= ev) continue;
    // out through the side nearest the body (so it does not walk round to the far face), the nearest face of that side
    const [bu, bv] = loc(pc, u.pos.x, u.pos.z), byU = Math.abs(bu) / eu > Math.abs(bv) / ev;
    const nu = byU ? Math.sign(bu || gu || 1) * eu : gu, nv = byU ? gv : Math.sign(bv || gv || 1) * ev;
    const w = world(pc, nu, nv); x = w[0]; z = w[1]; out = [x, z, false];
  }
  let best: Prop | null = null, bd = 1e9;
  for (const p of live(g)) { const d = Math.hypot(p.x - u.pos.x, p.z - u.pos.z); if (d >= bd || segD(p.x, p.z, u.pos.x, u.pos.z, x, z) > p.r + r) continue; const pc = p.cover!, [au, av] = loc(pc, u.pos.x, u.pos.z), [gu, gv] = loc(pc, x, z);
    if (crosses(au, av, gu, gv, pc.hu + r, pc.hv + r)) { best = p; bd = d; } }
  if (!best) return out;
  // the shortest way round: the body, the piece's four corners (a little out from it) and the goal, joined where the piece is not in the way.
  // A corner the body already stands on is passed, so the next one is taken.
  const pc = best.cover!, [au, av] = loc(pc, u.pos.x, u.pos.z), [gu, gv] = loc(pc, x, z), cu = pc.hu + r + COVER.cornerRoom, cv = pc.hv + r + COVER.cornerRoom, eu = pc.hu + r - .02, ev = pc.hv + r - .02;
  const N = [[au, av], [cu, cv], [cu, -cv], [-cu, -cv], [-cu, cv], [gu, gv]], dist = [0, 1e9, 1e9, 1e9, 1e9, 1e9], first = [-1, -1, -1, -1, -1, -1], done = [false, false, false, false, false, false];
  for (let k = 1; k <= 4; k++) if (Math.hypot(N[k][0] - au, N[k][1] - av) < .3) done[k] = true;
  for (;;) { let i = -1; for (let k = 0; k < 6; k++) if (!done[k] && dist[k] < 1e9 && (i < 0 || dist[k] < dist[i])) i = k; if (i < 0 || i === 5) break; done[i] = true;
    for (let k = 1; k <= 5; k++) { if (done[k] || crosses(N[i][0], N[i][1], N[k][0], N[k][1], eu, ev)) continue; const d = dist[i] + Math.hypot(N[k][0] - N[i][0], N[k][1] - N[i][1]); if (d < dist[k]) { dist[k] = d; first[k] = i === 0 ? k : first[i]; } } }
  const hop = first[5]; if (hop < 1 || hop > 4) return out; const w = world(pc, N[hop][0], N[hop][1]); return [w[0], w[1], true];
}
/** Each step: a driven body standing still on a piece that has just broken falls, and a bot shoved into a piece by the crowd, or by a blast,
 *  is put back out (it only meets the pieces when it walks). */
export function tickCover(g: Game) {
  const st = g.cover, me = g.me; if (!st) return;
  if (!g.net) for (const u of g.units) { if (!u.alive || u.air || u === me || u.inside) continue; for (const p of st.list) if (p.alive && Math.abs(u.pos.x - p.x) < p.r + 1.5 && Math.abs(u.pos.z - p.z) < p.r + 1.5) { coverCollide(g, u, u.pos.x, u.pos.z, true); break; } }
  if (!me || !me.alive || me.air) return; const L = st.lift.get(me) || 0;
  if (L > 0 && Math.abs(liftAt(g, me.pos.x, me.pos.z) - L) > .01) g.collide(me, me.pos.x, me.pos.z);
}
/** Where a body stands, height included, for a page that only hears where bodies are (online): the ground, or the piece under it. */
export const standY = (g: Game, x: number, z: number) => T.h(x, z) + liftAt(g, x, z);

// ---------------------------------------------------------------- shots, sight and blasts
/** How far the driven body's hit shapes are squashed: its crouch, and lower still when it ducks behind a piece taller than its eye. */
export function squashOf(g: Game, u: Unit) {
  const base = 1 - CROUCH_K * g.crouchK; if (!g.cover || g.crouchK < .5) return base;
  const feet = u.pos.y + g.footY, eye = feet + eyeOf(g, u) - g.footY, r = UNIT[u.kind].rad; let top = 0;
  for (const p of live(g)) { if (Math.abs(u.pos.x - p.x) > p.r + 2 || Math.abs(u.pos.z - p.z) > p.r + 2) continue; const pc = p.cover!, [lu, lv] = loc(pc, u.pos.x, u.pos.z);
    for (const q of pc.parts) { const du = Math.max(0, Math.abs(lu - q.cu) - q.hu), dv = Math.max(0, Math.abs(lv - q.cv) - q.hv); if (Math.hypot(du, dv) > r + COVER.duckReach) continue; const t = pc.gy + partTop(q, lu); if (t > eye && t - feet > top && pc.gy + q.y0 <= feet + .3) top = t - feet; } }
  if (!top) return base; const w = shape(u.kind).weak; return Math.max(.3, Math.min(base, (top - COVER.duckGap - w[2]) / w[0]));
}
/** The points a shot at a body aims for: its weak point and its chest, as the hit test (Game.ray) has them. */
function aimPoints(g: Game, t: Unit): number[][] {
  const me = t === g.me && g.driven(t), lift = (t.alt || 0) + t.pos.y + (me ? g.footY : 0), q = me ? squashOf(g, t) : 1, s = shape(t.kind);
  return [[t.pos.x, lift + s.weak[0] * q, t.pos.z], [t.pos.x, lift + s.chest[1] * q, t.pos.z], [t.pos.x, lift + (s.chest[0] + s.chest[1]) / 2 * q, t.pos.z]];
}
const eyeFrom = (f: Unit | Building): number[] => isUnit(f) ? [f.pos.x, f.pos.y + (f.alt || 0) + UNIT[f.kind].eye, f.pos.z] : [f.pos.x, f.pos.y + (f.alt || 0) + f.h * .8, f.pos.z];
/** A bot's shot or look at a body: the piece that stops it, when every point it could aim for is behind cover; null when any is in the open. */
export function coverStops(g: Game, from: Unit | Building, t: Unit): Prop | null {
  if (!g.cover) return null; const [ax, ay, az] = eyeFrom(from); if (Math.hypot(t.pos.x - ax, t.pos.z - az) < COVER.melee) return null;
  let first: Prop | null = null;
  for (const [bx, by, bz] of aimPoints(g, t)) { const c = coverBetween(g, ax, ay, az, bx, by, bz); if (!c) return null; first = first || c; }
  return first;
}
/** The share of a blast at p that reaches a body: all of it in the open, COVER.blastShield behind a piece. */
export function blastK(g: Game, p: { x: number; y: number; z: number }, u: Unit) {
  if (!g.cover) return 1; const inside = coverAt(g, p.x, p.y, p.z), y0 = Math.max(p.y, .25);
  return coverBetween(g, p.x, y0, p.z, u.pos.x, u.pos.y + (u.alt || 0) + UNIT[u.kind].bodyY, u.pos.z, inside) ? COVER.blastShield : 1;
}
/** What a hit on a piece takes off: blasts and heavy guns break cover quickly, rifles slowly. */
export const coverDmg = (amt: number, blast: boolean) => amt * (blast ? COVER.blastK : amt >= COVER.heavyAt ? COVER.heavyK : COVER.lightK);
/** The reach multiplier for a driven gun: COVER.upK when the body stands COVER.upAt metres or more over the ground its target stands on. */
export function upK(g: Game, me: Unit, tx: number, tz: number, ty?: number) {
  const ground = ty ?? (g.cover ? standY(g, tx, tz) : T.h(tx, tz)); return me.pos.y + (me === g.me ? g.footY : 0) - ground >= COVER.upAt ? COVER.upK : 1;
}

// ---------------------------------------------------------------- damage states and breaking (show only, except the falling)
/** A piece was hit: past two thirds and one third of its health it shows its next damage state, with a little rubble. */
export function coverHurt(g: Game, p: Prop) {
  const pc = p.cover!, k = p.hp / p.maxHp, want = k < 1 / 3 ? 2 : k < 2 / 3 ? 1 : 0; if (want <= pc.stage) return; pc.stage = want; show(pc);
  if (g.evq) return; const mat = g.propMat(p);
  for (let i = 0; i < 4 + want * 2; i++) { const [x, z] = world(pc, (Math.random() * 2 - 1) * pc.hu, (Math.random() * 2 - 1) * pc.hv); g.chunk(V3(x, pc.gy + pc.top * (.5 + Math.random() * .5), z), .25 + Math.random() * .3, i % 2 ? mat : offDice(kit).conc, 4, V3(pc.x, pc.gy, pc.z), true); }
  g.puff(V3(pc.x, pc.gy + pc.top * .6, pc.z), 3, Math.min(3, pc.hu * .6 + .6), M.dust, 1, 1.4);
}
/** A piece comes down: chunks the size of its blocks fly out from its boxes, dust, a thump. Its boxes are gone at once, so whoever stood on it falls. */
export function coverBreak(g: Game, p: Prop) {
  const pc = p.cover!; if (pc.obj) pc.obj.visible = false; if (g.evq) return;
  const k = offDice(kit), mats = pc.kind === 'low' ? [k.conc, k.conc, M.rockB] : pc.kind === 'screen' ? [k.corr, k.panel, k.conc] : pc.kind === 'tall' ? [k.crateT, k.crateO, k.bolt] : [k.crateY, k.crateT, k.deck];
  for (const q of pc.parts) { const vol = q.hu * q.hv * (q.y1 - q.y0), n = Math.max(2, Math.min(9, Math.round(vol * 1.4)));
    for (let i = 0; i < n; i++) { const [x, z] = world(pc, q.cu + (Math.random() * 2 - 1) * q.hu, q.cv + (Math.random() * 2 - 1) * q.hv); g.chunk(V3(x, pc.gy + q.y0 + Math.random() * (partTop(q, q.cu) - q.y0), z), Math.min(1.3, .35 + Math.random() * .6 + Math.min(q.hu, q.hv) * .3), mats[i % 3], 5, V3(pc.x, pc.gy, pc.z), true); } }
  for (let i = 0; i < 4; i++) { const [x, z] = world(pc, (Math.random() * 2 - 1) * pc.hu, (Math.random() * 2 - 1) * pc.hv); g.puff(V3(x, pc.gy + pc.top * .5, z), 3, Math.min(4, pc.hu * .7 + .8), M.dust, 1.4, 1.6); }
  if (pc.gy < 1) g.scorchAt(V3(pc.x, pc.gy, pc.z), Math.min(6, pc.hu + .8));
  const v = g.vol(V3(pc.x, pc.gy, pc.z)); g.shake = Math.max(g.shake, v * (pc.kind === 'perch' ? .9 : .4)); g.hud.damage(V3(pc.x, pc.gy + pc.top + 1, pc.z), pc.kind === 'low' ? 'CRUMBLE!' : 'KRUNCH!', 'ko');
}
const world = (pc: CoverPiece, u: number, v: number): [number, number] => [pc.x + u * pc.c - v * pc.s, pc.z + u * pc.s + v * pc.c];
function show(pc: CoverPiece) { if (pc.looks) pc.looks.forEach((l, i) => { l.visible = i === pc.stage; }); }

// ---------------------------------------------------------------- the drawings
// The yard's own kit: rounded slabs with tiled skins (src/sculpt.ts slab, the same as the crates and containers), the concrete, the
// corrugated sheet and painted skins, steel beams for posts and rails. The ink line is the screen pass every solid mesh gets.
//
// The skins are the cover's own. The yard's building skins (wallD, wallR, conc) are painted dark and inked heavily, because a building is
// seen from across the yard. A piece of cover is seen from a stride away, and as often from its shaded side as its lit one: there the toon
// shade (about a third of the paint's value, then the inked hatching) turned those dark skins nearly black. These are painted light, with
// thin ink and the wear drawn in, and their materials take a fill light in the shade (fill .75, see uFill in src/gfx.ts), so every
// face reads in day and night while the lit side still stands out from the shaded one.
// They are made the first time a piece is drawn (only on a page that draws, inside offDice), never on the server or in a bot match.
let KIT: Record<'conc' | 'crateT' | 'crateO' | 'crateY' | 'deck' | 'rail' | 'panel' | 'corr' | 'hazard' | 'steel' | 'bolt', THREE.ShaderMaterial> | null = null;
function kit() {
  if (KIT) return KIT;
  const cracks = (g: Ctx, s: number, n: number) => { for (let i = 0; i < n; i++) { let x = R(.1, .9) * s, y = R(.05, .5) * s; const pts = [[x, y]]; for (let k = 0; k < 4; k++) { x += R(-40, 40); y += R(25, 60); pts.push([x, y]); } pen(g, pts, R(2, 3.4)); g.globalAlpha = .6; pen(g, pts.map(q => [q[0] + 4, q[1] + 2]), 2, 'rgba(255,250,236,.9)'); g.globalAlpha = 1; } };
  const runs = (g: Ctx, s: number, n: number, col: string) => { for (let i = 0; i < n; i++) { const x = R(0, s), l = R(.15, .5) * s, gr = g.createLinearGradient(0, 0, 0, l); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x, 0, R(10, 30), l); } };
  // Worn concrete: pale cast block, a pen line round each block, cracks with a lit lip, pits, rust runs from the cap, dust up the foot.
  const conc = skin('#d6cdbd', { wear: .35, metal: '#a39885', hatch: 1, ink: 7, pre: (g, s) => runs(g, s, 4, 'rgba(150,84,48,.32)'),
    post: (g, s) => { cracks(g, s, 3); for (let i = 0; i < 60; i++) { g.fillStyle = rnd() < .5 ? 'rgba(90,78,70,.55)' : 'rgba(255,250,236,.6)'; g.beginPath(); g.arc(R(0, s), R(0, s), R(1.5, 4), 0, 7); g.fill(); }
      const gr = g.createLinearGradient(0, s * .7, 0, s); gr.addColorStop(0, 'rgba(214,150,96,0)'); gr.addColorStop(1, 'rgba(214,150,96,.45)'); g.fillStyle = gr; g.fillRect(0, s * .7, s, s * .3); } });
  // Painted crates: a bright coat over ribbed steel, chipped to the metal at the edges, a stencil, a rust run or two.
  const crate = (base: string, txt: string, ink: string) => skin(base, { rivets: 4, wear: 1, metal: '#d9dfe6', hatch: 1, ink: 8,
    pre: (g, s) => { for (let i = 0; i < 6; i++) { const x = (i + .5) / 6 * s; g.fillStyle = 'rgba(30,20,40,.12)'; g.fillRect(x, 0, s / 14, s); pen(g, [[x, 0], [x + R(-2, 2), s * .5], [x, s]], 3); g.globalAlpha = .5; pen(g, [[x - 6, 0], [x - 6, s]], 2.5, tone(base, 1.5), .2); g.globalAlpha = 1; } runs(g, s, 3, 'rgba(120,52,30,.4)'); },
    post: (g, s) => stencil(g, txt, s * .5, s * .5, txt.length > 2 ? 130 : 200, ink, -.03) });
  // Steel deck: light checker plate (raised bars, each inked under and lit on top) with a black and yellow hazard band along two edges.
  const deck = paint('#b9c0ca', (g, s) => {
    for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) { const x = (i + .5) / 12 * s, y = (j + .5) / 12 * s, a = (i + j) % 2 ? .8 : -.8, dx = Math.cos(a) * 11, dy = Math.sin(a) * 11;
      pen(g, [[x - dx + 1, y - dy + 2], [x + dx + 1, y + dy + 2]], 4, INK, .3); g.globalAlpha = .8; pen(g, [[x - dx, y - dy], [x + dx, y + dy]], 3, '#eef2f6', .3); g.globalAlpha = 1; }
    for (const [y0, y1] of [[0, .13], [.87, 1]]) { g.save(); g.beginPath(); g.rect(0, y0 * s, s, (y1 - y0) * s); g.clip(); g.fillStyle = '#f2b51e'; g.fillRect(0, y0 * s, s, (y1 - y0) * s); g.fillStyle = INK;
      for (let i = -2; i < 14; i++) { const x = i * s / 8, h = (y1 - y0) * s; g.beginPath(); g.moveTo(x, y0 * s); g.lineTo(x + s / 16, y0 * s); g.lineTo(x + s / 16 - h, y1 * s); g.lineTo(x - h, y1 * s); g.fill(); } g.restore();
      for (const y of [y0, y1]) if (y > 0 && y < 1) pen(g, [[0, y * s], [s * .5, y * s + R(-2, 2)], [s, y * s]], 5); }
    nicks(g, s, 30, '#f4f6f8', 60, 4); nicks(g, s, 16, INK, 40, 3); grime(g, s, 8);
  }, { blot: 40 });
  // The safety rail: yellow paint on box section, worn bright along its edges.
  const rail = skin('#f2b51e', { kind: 'band', wear: .8, metal: '#d9dfe6', hatch: 0, ink: 7 });
  // The screen's plain sheets: sun-faded sand paint with a hand-lettered warning.
  const panel = skin('#dcc89a', { wear: .7, metal: '#b8bec8', hatch: 1, ink: 7, pre: (g, s) => runs(g, s, 4, 'rgba(130,70,40,.35)'), post: (g, s) => { scrawl(g, 'KEEP', s * .5, s * .38, s * .14, '#b8342a', .16); scrawl(g, 'CLEAR', s * .5, s * .6, s * .14, '#b8342a', .16); } });
  const mat = (t: THREE.Texture, shine: number, rx = 1) => toonMaterial(t, { fill: .75, shine, rx });
  return KIT = { conc: mat(conc, .08), crateT: mat(crate('#3dbcae', 'A-4', 'rgba(244,234,210,.92)'), .36), crateO: mat(crate('#e8692f', 'IHC', 'rgba(244,234,210,.92)'), .36), crateY: mat(crate('#f4bf2a', '07', 'rgba(14,13,20,.85)'), .36),
    deck: mat(deck, .5), rail: mat(rail, .36), panel: mat(panel, .2),
    // the yard's corrugated sheet, hazard paint, steel and dark bolt-on parts, with the same fill
    corr: mat(TX.corr, .36, 2), hazard: mat(TX.hazard, .36), steel: mat(TX.steelD, .62), bolt: mat(M.pD.uniforms.uMap.value as THREE.Texture, .36) };
}
/** A wedge: a ramp's solid body, `len` long on u, `w` wide, rising from 0 at u = len/2 to `h` at u = -len/2. */
function wedge(len: number, w: number, h: number) {
  const a = len / 2, b = w / 2, P = [[-a, 0, -b], [a, 0, -b], [-a, h, -b], [-a, 0, b], [a, 0, b], [-a, h, b]];
  const faces = [[0, 2, 1], [3, 4, 5], [0, 1, 4, 3], [0, 3, 5, 2], [1, 2, 5, 4]], pos: number[] = [], uv: number[] = [];
  for (const f of faces) { const tri = f.length === 3 ? [f] : [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]; for (const t of tri) for (const i of t) { pos.push(...P[i]); uv.push((P[i][0] + a) / 2.5, (P[i][1] + P[i][2] + b) / 2.5); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals(); return geo;
}
type Look = (g: THREE.Group, st: number, rnd: () => number) => void;
let K: ReturnType<typeof kit>;
const LOOKS: Record<CoverKind, Look> = {
  // Two courses of cast blocks with a capping course, rubble at its foot; hurt, the cap cracks off an end and rebar shows.
  low: (g, st, r) => {
    const L = COVER.low, n = 4, w = L.len / n;
    for (let i = 0; i < n; i++) { const x = -L.len / 2 + w * (i + .5); mk(slab(w - .04, .5, L.thick, 1.3, .06), K.conc, [x, .25, 0], 0, [0, (r() - .5) * .03, 0], g); }
    for (let i = 0; i < n - 1; i++) { const x = -L.len / 2 + w * (i + 1); if (st === 2 && i === 2) continue; mk(slab(w - .04, .46, L.thick * .94, 1.3, .06), K.conc, [x + (st && i === 0 ? .08 : 0), .73, (r() - .5) * .04], 0, [0, (r() - .5) * .04, st === 2 ? (r() - .5) * .12 : 0], g); }
    for (const sx of [-1, 1]) mk(slab(w * .5 - .04, .46, L.thick * .94, 1.3, .06), K.conc, [sx * (L.len / 2 - w * .25), .73, 0], 0, 0, g);
    mk(slab(L.len - (st ? .7 : .06), .14, L.thick + .08, 2, .04), K.deck, [st ? -.32 : 0, L.h - .07, 0], 0, [0, 0, st === 2 ? .05 : 0], g);
    mk(G.box, K.hazard, [L.len / 2 - .02, .95, 0], [.04, .18, L.thick + .02], 0, g); mk(G.box, K.hazard, [-L.len / 2 + .02, .95, 0], [.04, .18, L.thick + .02], 0, g);
    for (let i = 0; i < 3 + st * 3; i++) mk(G.dod, K.conc, [(r() - .5) * L.len, .1, (r() < .5 ? -1 : 1) * (L.thick / 2 + .15 + r() * .3)], [.25 + r() * .2, .18, .25 + r() * .2], [r() * 3, r() * 3, r() * 3], g);
    if (st) for (let i = 0; i < 2 + st * 2; i++) beam([L.len / 2 - .4 - i * .25, .8, (r() - .5) * .3], [L.len / 2 - .3 - i * .2 + (r() - .5) * .3, 1.25 + r() * .2, (r() - .5) * .4], .022, M.rust, g);
  },
  // Two shipping crates, one on the other and a little turned; hurt, the top crate slews and sags.
  tall: (g, st, r) => {
    const L = COVER.tall, hh = L.h / 2;
    const crate = (mat: THREE.Material, y: number, ry: number, rz: number, w: number, d: number) => { const c = new THREE.Group(); c.position.set(0, y, 0); c.rotation.set(0, ry, rz); g.add(c);
      mk(slab(w, hh - .02, d, 1.3, .07), mat, 0, 0, 0, c); for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) mk(rbox(.16, .16, .16, .03), K.bolt, [sx * (w / 2 - .06), sy * (hh / 2 - .07), sz * (d / 2 - .06)], 0, 0, c);
      for (const sx of [-.3, .3]) beam([sx * w, -hh / 2 + .1, d / 2 + .01], [sx * w, hh / 2 - .1, d / 2 + .01], .025, K.bolt, c); };
    crate(K.crateT, hh / 2, 0, 0, L.w, L.d);
    crate(K.crateO, hh * 1.5, (st ? .12 : .05) * (r() < .5 ? -1 : 1), st === 2 ? .06 : 0, L.w - .08, L.d - .06);
    if (st) for (let i = 0; i < 2 + st * 3; i++) mk(G.dod, i % 2 ? K.crateO : M.rockB, [(r() - .5) * L.w * 1.2, .1, (r() < .5 ? -1 : 1) * (L.d / 2 + .2 + r() * .4)], [.2 + r() * .2, .14, .2 + r() * .2], [r() * 3, r() * 3, r() * 3], g);
    if (st === 2) mk(G.box, K.bolt, [L.w * .2, hh * 1.4, L.d / 2 + .005], [.5, .32, .02], [0, 0, .3], g);
  },
  // A fence of corrugated sheet between steel posts on a concrete footing; hurt, sheets buckle and tear at the corners.
  screen: (g, st, r) => {
    const L = COVER.screen, n = 4, w = L.len / n;
    mk(slab(L.len, .3, L.thick + .14, 2, .05), K.conc, [0, .15, 0], 0, 0, g);
    for (let i = 0; i < n; i++) { const x = -L.len / 2 + w * (i + .5), bend = st === 2 && i === 1 ? .1 : st && i === 2 ? .05 : 0;
      mk(slab(w - .06, L.h - .42, .1, 1.2, .02), i % 2 ? K.corr : K.panel, [x, .3 + (L.h - .42) / 2, 0], 0, [bend, (r() - .5) * .02, 0], g); }
    for (let i = 0; i <= n; i++) beam([-L.len / 2 + w * i, 0, 0], [-L.len / 2 + w * i, L.h, 0], .07, K.steel, g);
    beam([-L.len / 2, L.h - .1, 0], [L.len / 2, L.h - .1 - (st === 2 ? .15 : 0), 0], .05, K.steel, g);
    for (const sx of [-1, 1]) mk(G.box, K.hazard, [sx * (L.len / 2 - .45), 1.6, 0], [.5, .3, .14], 0, g);
    if (st) for (let i = 0; i < st * 3; i++) mk(G.box, K.bolt, [(r() - .5) * L.len * .8, .6 + r() * 1.8, (r() < .5 ? -1 : 1) * .065], [.18 + r() * .2, .12 + r() * .2, .01], [0, 0, r() * 3], g);
    if (st) for (let i = 0; i < 2 + st * 2; i++) mk(G.dod, K.conc, [(r() - .5) * L.len, .1, (r() < .5 ? -1 : 1) * (.4 + r() * .4)], [.22 + r() * .2, .15, .22 + r() * .2], [r() * 3, r() * 3, r() * 3], g);
  },
  // Two containers stacked square, a steel deck with a low rail and a tall plate blind at each end, and along the outer side a concrete ramp
  // with a checker-plate top up to a landing. Drawn in the platform's own frame, then moved to the footprint's.
  perch: (g0, st, r) => {
    const P = COVER.perch, a = P.size / 2, n = P.rampLen, L1 = P.landing, w = P.rampW, hh = P.h / 2, [mu, mv] = perchMid();
    const g = new THREE.Group(); g.position.set(mu, 0, mv); g0.add(g);
    const box = (mat: THREE.Material, y: number, ry: number) => { const c = new THREE.Group(); c.position.set(0, y, 0); c.rotation.y = ry; g.add(c);
      mk(slab(P.size - .04, hh - .04, P.size - .04, 2.3, .09), mat, 0, 0, 0, c); for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) mk(rbox(.2, .2, .2, .04), K.bolt, [sx * (a - .08), sy * (hh / 2 - .1), sz * (a - .08)], 0, 0, c);
      for (const sx of [-.25, .25]) beam([sx * P.size, -hh / 2 + .12, -a - .01], [sx * P.size, hh / 2 - .12, -a - .01], .03, K.bolt, c); };
    box(K.crateY, hh / 2, st === 2 ? .05 : 0); box(K.crateT, hh * 1.5, st ? -.03 : .02);
    mk(slab(P.size + .16, .14, P.size + .16, 2, .03), K.deck, [0, P.h - .05, 0], 0, 0, g);
    // the low rail: the inner side whole, the outer side open over the landing
    mk(slab(P.size, P.rail, .16, 1.4, .03), K.rail, [0, P.h + P.rail / 2, -a + .08], 0, [st === 2 ? .1 : 0, 0, 0], g);
    mk(slab(P.size - L1, P.rail, .16, 1.4, .03), K.rail, [-L1 / 2, P.h + P.rail / 2, a - .08], 0, 0, g);
    mk(slab(L1, P.rail, .16, 1.4, .03), K.rail, [a - L1 / 2, P.h + P.rail / 2, a + w - .08], 0, 0, g);
    mk(G.box, K.hazard, [0, P.h + P.rail - .07, -a - .005], [P.size - .3, .1, .02], 0, g);
    // the blinds: plate on two posts, a hazard band along the top, bolted to the deck
    const blind = (u: number, v1: number, v2: number, tilt: number) => { const l = v2 - v1, c = (v1 + v2) / 2;
      mk(slab(.14, P.blind, l, 1.2, .03), K.corr, [u, P.h + P.blind / 2, c], 0, [tilt, 0, 0], g);
      for (const v of [v1 + .1, v2 - .1]) beam([u, P.h, v], [u, P.h + P.blind + .1, v], .06, K.steel, g);
      mk(G.box, K.hazard, [u, P.h + P.blind - .12, c], [.16, .16, l - .1], 0, g); };
    blind(-a + .07, -a, a, st === 2 ? .06 : 0); blind(a - .07, -a, a + w, st ? -.03 : 0);
    // the landing and the ramp
    mk(slab(L1, P.h, w, 1.5, .05), K.conc, [a - L1 / 2, hh, a + w / 2], 0, 0, g);
    const rc = a - L1 - n / 2, ang = Math.atan2(P.h, n), sl = Math.hypot(n, P.h);
    const wd = mk(wedge(n, w, P.h), K.conc, [rc, 0, a + w / 2], 0, [0, Math.PI, 0], g); void wd;
    mk(slab(sl, .1, w + .06, 1.6, .02), K.deck, [rc, P.h / 2 + .04, a + w / 2], 0, [0, 0, ang], g);
    mk(slab(L1, .1, w + .06, 1.6, .02), K.deck, [a - L1 / 2, P.h + .02, a + w / 2], 0, 0, g);
    for (let i = 1; i < 7; i++) { const k = i / 7; mk(G.box, K.hazard, [a - L1 - n * k, P.h * (1 - k) + .1, a + w / 2], [.06, .04, w - .1], [0, 0, ang], g); }
    beam([a - L1 - n, .1, a + w], [a - L1, P.h + .9, a + w], .035, K.steel, g); beam([a - L1, P.h + .9, a + w], [a, P.h + .9, a + w], .035, K.steel, g);
    if (st) for (let i = 0; i < 3 + st * 3; i++) mk(G.dod, i % 2 ? K.crateY : K.conc, [(r() - .5) * P.size * 1.3, .12, -a - .3 - r() * .6], [.25 + r() * .25, .16, .25 + r() * .25], [r() * 3, r() * 3, r() * 3], g);
    if (st) mk(G.box, K.bolt, [(r() - .5) * 1.5, hh * (st === 2 ? .8 : 1.4), -a - .01], [.7, .4, .02], [0, 0, .3], g);
  },
};
/** The three drawings of a piece (whole, hurt, nearly gone), only on a page that draws, on dice of their own (offDice). */
function draw(g: Game, pc: CoverPiece, n: number) {
  if (g.evq || typeof document === 'undefined') return;
  offDice(() => {
    K = kit(); const root = new THREE.Group(); root.position.set(pc.x, pc.gy, pc.z); root.rotation.y = -pc.yaw; pc.looks = [];
    for (let st = 0; st < 3; st++) { let s = 9001 + n * 131 + st * 17; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const l = new THREE.Group(); LOOKS[pc.kind](l, st, rnd); bake(l); l.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; } }); root.add(l); pc.looks.push(l); }
    show(pc); g.scene.add(root); pc.obj = root;
  });
}

// ---------------------------------------------------------------- placement
const segT = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz; return l < 1e-9 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)); };
const segD = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => { const t = segT(x, z, ax, az, bx, bz); return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t); };
/** Distance from a segment to a turned rectangle (0 when they cross). */
function segRect(ax: number, az: number, bx: number, bz: number, x: number, z: number, c: number, s: number, hu: number, hv: number) {
  const L = (px: number, pz: number) => { const dx = px - x, dz = pz - z; return [dx * c + dz * s, -dx * s + dz * c]; };
  const [a0, a1] = L(ax, az), [b0, b1] = L(bx, bz);
  // the segment in the rectangle's frame, clipped against it: any part inside means 0
  let t0 = 0, t1 = 1; const d0 = b0 - a0, d1 = b1 - a1; let ok = true;
  for (const [o, d, h] of [[a0, d0, hu], [a1, d1, hv]]) { if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) ok = false; } else { let p = (-h - o) / d, q = (h - o) / d; if (p > q) { const k = p; p = q; q = k; } t0 = Math.max(t0, p); t1 = Math.min(t1, q); if (t0 > t1) ok = false; } }
  if (ok) return 0;
  const box = (u: number, v: number) => Math.hypot(Math.max(0, Math.abs(u) - hu), Math.max(0, Math.abs(v) - hv));
  let best = Math.min(box(a0, a1), box(b0, b1)); for (const [u, v] of [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]]) best = Math.min(best, segD(u, v, a0, a1, b0, b1)); return best;
}
/** Distance between a piece and a turned rectangle (0 when they overlap). */
function rectRect(p: CoverPiece, x: number, z: number, c: number, s: number, hu: number, hv: number) {
  const cs = (px: number, pz: number, pc: number, ps: number, u: number, v: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [px + a * u * pc - b * v * ps, pz + a * u * ps + b * v * pc]);
  const A = cs(p.x, p.z, p.c, p.s, p.hu, p.hv), B = cs(x, z, c, s, hu, hv); let d = 1e9;
  for (let i = 0; i < 4; i++) { const [a0, a1] = A[i], [b0, b1] = A[(i + 1) % 4]; d = Math.min(d, segRect(a0, a1, b0, b1, x, z, c, s, hu, hv)); }
  for (let i = 0; i < 4; i++) { const [a0, a1] = B[i], [b0, b1] = B[(i + 1) % 4]; d = Math.min(d, segRect(a0, a1, b0, b1, p.x, p.z, p.c, p.s, p.hu, p.hv)); }
  return d;
}
/** Dice from a hash of a string: the map and the seed. Never the match's dice. */
function hashDice(key: string) { let h = 2166136261; for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); } let s = ((h >>> 0) % 2147483646) + 1; return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * (s - 1) / 2147483646; }; }

/** How the map turns its first start into the others: the number of copies, and copy i of a point and a heading. */
export function copies(): { n: number; at: (i: number, x: number, z: number) => [number, number]; turn: (i: number) => number; mid: [number, number] } {
  if (MAP.ring) { const n = MAP.ring; return { n, at: (i, x, z) => ringTurn(MAP, i, x, z), turn: i => i * 2 * Math.PI / n, mid: [MAP.mid![0], MAP.mid![1]] }; }
  if (multi()) { const n = MATCH.n; return { n, at: (i, x, z) => turnPt(i, x, z), turn: i => i * 2 * Math.PI / n, mid: [VHOME.x / 2, VHOME.z / 2] }; }
  return { n: 2, at: (i, x, z) => i ? swapEnd(x, z) : [x, z], turn: i => i * Math.PI, mid: [VHOME.x / 2, VHOME.z / 2] };
}
/** A spot the layout asks for: a kind, a place and a heading in the yard's half of the map, and where to look round it if the spot is taken. */
/** The lowest ground under a footprint (its corners, edge middles and middle): a piece stands on that, its high side a little sunk. */
function floor(sh: { hu: number; hv: number }, x: number, z: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw); let y = 1e9;
  for (const [ku, kv] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) y = Math.min(y, T.h(x + ku * sh.hu * c - kv * sh.hv * s, z + ku * sh.hu * s + kv * sh.hv * c));
  return y;
}
interface Want { kind: CoverKind; x: number; z: number; yaw: number; /** Search along these two directions (unit vectors) when the spot is no good. */ ax?: number; az?: number; given?: boolean }
/** What a map may list to steer the layout: [kind, x, z, heading in degrees] in the yard's half of the map. See the notes for the map makers. */
export type CoverHint = [CoverKind, number, number, number?];

/** Lays the cover kit for the map now loaded. Call once, after the Game is made and before the match starts, and only in a match a person
 *  plays in. `seed` changes the layout within the rules (0 gives each map its usual layout). Returns the pieces laid. */
export function placeCover(g: Game, seed = 0): Prop[] {
  if (g.cover) return g.cover.list;
  const st: CoverState = { list: [], lift: new WeakMap(), seed }; g.cover = st;
  const C = copies(), [cx, cz] = C.mid, D = hashDice(`${MAP.name}|${g.mapI}|${T.MADE.code || ''}|${seed}`);
  const S = Array.from({ length: C.n }, (_, i) => C.at(i, ...startXZ(0)));
  const [bx, bz] = S[0], fl = Math.hypot(cx - bx, cz - bz) || 1, fx = (cx - bx) / fl, fz = (cz - bz) / fl, lx = -fz, lz = fx, K = MAP.k || 1;
  // ---- what must stay clear
  const routes: number[][] = [], lanes: number[][] = [], sites = (MAP.sites || []).map(s => [s[0], s[1]]);
  for (const [sx, sz] of [...S, ...sites]) for (const o of g.ores) if (Math.hypot(o.pos.x - sx, o.pos.z - sz) < 42) routes.push([sx, sz, o.pos.x, o.pos.z]);
  // the walk out to a new field is a worker's walk: from each start to the fields that are its own (no other start is much nearer)
  const own = (i: number, x: number, z: number) => { const d = Math.hypot(S[i][0] - x, S[i][1] - z); return S.every(([sx, sz]) => Math.hypot(sx - x, sz - z) * 1.15 >= d); };
  for (let i = 0; i < S.length; i++) { lanes.push([S[i][0], S[i][1], cx, cz]); for (let j = i + 1; j < S.length; j++) lanes.push([S[i][0], S[i][1], S[j][0], S[j][1]]); for (const [ex, ez] of sites) if (own(i, ex, ez)) routes.push([S[i][0], S[i][1], ex, ez]); }
  if (!MAP.ring && !MAP.hid) { const a = roadPt(-25), b = roadPt(ROAD.len + 41); lanes.push([a[0], a[1], b[0], b[1]]);
    const poly = (pts: number[][]) => { for (let i = 0; i + 1 < pts.length; i++) { lanes.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]); const [p, q] = [swapEnd(pts[i][0], pts[i][1]), swapEnd(pts[i + 1][0], pts[i + 1][1])]; lanes.push([p[0], p[1], q[0], q[1]]); } };
    poly(NORTH_PATH); poly([[OUTPOST.x, OUTPOST.z], ...MAP.flank, [0, 0]]); }
  for (const r of MAP.roads || []) lanes.push([r[0], r[1], r[2], r[3]]);
  const solids = g.props.filter(q => q.alive && (q.solid || (!q.dress && q.r > .8)) && !q.cover);
  const [mx, mz] = MAP.mid || [cx, cz], edge = (MAP.rad || 400) * COVER.edge;
  const fits = (kind: CoverKind, x: number, z: number, yaw: number, given: boolean, placed: CoverPiece[]) => {
    const sh = partsOf(kind), c = Math.cos(yaw), s = Math.sin(yaw), rad = Math.hypot(sh.hu, sh.hv);
    if (Math.hypot(x - mx, z - mz) + rad > edge) return false;
    const y = T.h(x, z); for (const [ku, kv] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const px = x + ku * sh.hu * c - kv * sh.hv * s, pz = z + ku * sh.hu * s + kv * sh.hv * c; if (Math.abs(T.h(px, pz) - y) > COVER.slope[kind]) return false; }
    for (const [ku, kv] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (T.near(x + ku * sh.hu * c - kv * sh.hv * s, z + ku * sh.hu * s + kv * sh.hv * c, 1)) return false;
    for (const q of solids) if (Math.hypot(q.x - x, q.z - z) < q.r + rad + COVER.rockGap && segRect(q.x, q.z, q.x, q.z, x, z, c, s, sh.hu, sh.hv) < q.r + (q.solid ? COVER.rockGap : .3)) return false;
    for (const o of g.ores) if (segRect(o.pos.x, o.pos.z, o.pos.x, o.pos.z, x, z, c, s, sh.hu, sh.hv) < COVER.oreGap) return false;
    for (const v of g.vents) if (Math.hypot(v.pos.x - x, v.pos.z - z) < rad + 5) return false;
    // (not Game.buildings: a page that shows an online match has none yet when it lays the cover, and every screen must lay the same)
    if (!g.eco && Math.hypot(OUTPOST.x - x, OUTPOST.z - z) < COVER.outpostClear + rad) return false;
    for (const p of placed) if (Math.hypot(p.x - x, p.z - z) < Math.hypot(p.hu, p.hv) + rad + COVER.gap && rectRect(p, x, z, c, s, sh.hu, sh.hv) < COVER.gap) return false;
    if (given) return true;
    for (const [sx, sz] of S) if (Math.hypot(sx - x, sz - z) < COVER.baseClear + rad) return false;
    for (const [sx, sz] of sites) if (Math.hypot(sx - x, sz - z) < COVER.siteClear + rad) return false;
    for (const r of routes) if (segRect(r[0], r[1], r[2], r[3], x, z, c, s, sh.hu, sh.hv) < COVER.routeClear) return false;
    for (const r of lanes) if (segRect(r[0], r[1], r[2], r[3], x, z, c, s, sh.hu, sh.hv) < COVER.laneClear) return false;
    return true;
  };
  // ---- the spots, in the yard's half: the ring, the middle, the flank pockets (or the map's own list)
  const wants: Want[] = [], ang = (dx: number, dz: number) => Math.atan2(dz, dx), side = D() < .5 ? 1 : -1;
  const hints = (MAP as any).cover as CoverHint[] | undefined;
  if (hints && hints.length) for (const [kind, x, z, deg] of hints) wants.push({ kind, x, z, yaw: (deg || 0) * Math.PI / 180, given: true });
  else {
    const M0 = COVER.mid, back = C.n > 2 ? Math.max(M0.back, M0.side / Math.tan(Math.PI / C.n) + 6) : M0.back;
    const px = cx - fx * back + lx * side * M0.side, pz = cz - fz * back + lz * side * M0.side;
    // the perch is turned so its two blinds face the two bases (its ends point half way between them) and its ramp side faces away from the middle
    { const [ex, ez] = C.at(C.n > 2 ? Math.floor(C.n / 2) : 1, bx, bz), lb = Math.hypot(bx - px, bz - pz) || 1, le = Math.hypot(ex - px, ez - pz) || 1;
      let yaw = ang((bx - px) / lb - (ex - px) / le, (bz - pz) / lb - (ez - pz) / le); if (-Math.sin(yaw) * (px - cx) + Math.cos(yaw) * (pz - cz) < 0) yaw += Math.PI;
      wants.push({ kind: 'perch', x: px, z: pz, yaw, ax: fx, az: fz }); }
    // two sight screens across the flanks of the middle, square to the lane: one between the perch and its own side, one on the far flank
    for (const [k, sd] of [[M0.back + M0.screen, side], [M0.low + M0.screen - 4, -side]]) { const off = COVER.laneClear + COVER.screen.len / 2 + 2;
      wants.push({ kind: 'screen', x: cx - fx * k + lx * sd * off, z: cz - fz * k + lz * sd * off, yaw: ang(lx, lz), ax: fx, az: fz }); }
    wants.push({ kind: 'low', x: cx - fx * M0.low - lx * side * (COVER.laneClear + 4), z: cz - fz * M0.low - lz * side * (COVER.laneClear + 4), yaw: ang(lx, lz), ax: lx, az: lz });
    wants.push({ kind: 'tall', x: cx - fx * (back + M0.tall) + lx * side * (COVER.laneClear + 3), z: cz - fz * (back + M0.tall) + lz * side * (COVER.laneClear + 3), yaw: ang(lx, lz), ax: fx, az: fz });
    const nR = COVER.ringN[0] + (D() < .5 ? 1 : 0), arc = COVER.ringArc;
    for (let i = 0; i < nR; i++) { const a = ang(fx, fz) + (nR === 1 ? 0 : -arc + 2 * arc * i / (nR - 1)) + D(-.12, .12), r = D(COVER.ringR[0], COVER.ringR[1]), x = bx + Math.cos(a) * r, z = bz + Math.sin(a) * r;
      wants.push({ kind: i % 2 ? 'tall' : 'low', x, z, yaw: a + Math.PI / 2, ax: -Math.sin(a), az: Math.cos(a) }); }
    const extra = Math.max(0, Math.min(COVER.maxExtra, Math.floor((K - 1) / COVER.perK + 1e-6)));
    for (let j = 0; j <= extra; j++) { const sd = j % 2 ? side : -side, t = j ? .3 + .15 * j : COVER.flank.at, lat = COVER.flank.side + 6 * Math.floor(j / 2), qx = bx + fx * fl * t + lx * sd * lat, qz = bz + fz * fl * t + lz * sd * lat;
      wants.push({ kind: 'tall', x: qx, z: qz, yaw: ang(lx, lz), ax: fx, az: fz });
      wants.push({ kind: 'low', x: qx + fx * 3.6 + lx * sd * 2, z: qz + fz * 3.6 + lz * sd * 2, yaw: ang(lx, lz), ax: fx, az: fz }); }
  }
  // ---- each spot is tried with all its copies: it goes down on every side or on none
  const placed: CoverPiece[] = [];
  wants.forEach((w, slot) => {
    const sh = partsOf(w.kind), ax = w.ax ?? 1, az = w.az ?? 0, bxx = -az, bzz = ax;
    // the spot itself, then rings round it 2.5 m apart, each tried first along the spot's own direction (ax, az) and then all the way round
    const tries: number[][] = [[0, 0]];
    if (!w.given) for (let ring = 1; ring <= COVER.rings + (w.kind === 'perch' ? COVER.perchRings : 0); ring++) { const n = 6 + ring * 4; for (let i = 0; i < n; i++) { const a = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2 * Math.PI / n; tries.push([Math.cos(a) * ring * 2.5, Math.sin(a) * ring * 2.5]); } }
    // a long piece may also turn at each spot (a screen fits between two lanes far more often along them); the perch only turns end for end
    const turns = w.given ? [0] : w.kind === 'perch' ? [0, Math.PI] : w.kind === 'screen' ? COVER.turns : COVER.turns.slice(0, 3);
    for (const [ta, tb] of tries) for (const dy of turns) {
      const x = w.x + ta * ax + tb * bxx, z = w.z + ta * az + tb * bzz;
      const here: CoverPiece[] = []; let ok = true;
      for (let n = 0; n < C.n && ok; n++) { const [qx, qz] = C.at(n, x, z), yaw = w.yaw + dy + C.turn(n); if (!fits(w.kind, qx, qz, yaw, !!w.given, [...placed, ...here])) { ok = false; break; }
        here.push({ kind: w.kind, x: qx, z: qz, yaw, c: Math.cos(yaw), s: Math.sin(yaw), gy: floor(sh, qx, qz, yaw), hu: sh.hu, hv: sh.hv, top: sh.top, parts: sh.parts, side: n, slot, stage: 0 }); }
      if (ok) { placed.push(...here); return; }
    }
  });
  // ---- the pieces become props, side by side in slot order, so every screen numbers them the same
  placed.sort((a, b) => a.slot - b.slot || a.side - b.side);
  for (const pc of placed) {
    const L = (COVER as any)[pc.kind] as { hp: number }, p: Prop = { id: g.props.length, kind: PKIND[pc.kind], name: NAME[pc.kind], x: pc.x, z: pc.z, r: Math.hypot(pc.hu, pc.hv) + .05, y0: pc.gy, h: pc.gy + pc.top, hp: L.hp, maxHp: L.hp, alive: true, solid: false, stage: 0, stages: 0, ranges: [], link: [], cover: pc };
    g.props.push(p); st.list.push(p);
    // litter under it goes
    for (const q of g.props) if (q.alive && q.dress && segRect(q.x, q.z, q.x, q.z, pc.x, pc.z, pc.c, pc.s, pc.hu, pc.hv) < q.r + .3) g.clearProp(q);
    draw(g, pc, st.list.length);
  }
  return st.list;
}
/** Lays pieces at given spots with no checks (the practice range, src/range.ts, builds its own small place in code): each is [kind, x, z,
 *  heading in radians]. Works with or without cover already laid. Returns the new props. */
export function placePieces(g: Game, list: [CoverKind, number, number, number][]): Prop[] {
  const st: CoverState = g.cover || (g.cover = { list: [], lift: new WeakMap(), seed: 0 }), out: Prop[] = [];
  list.forEach(([kind, x, z, yaw], slot) => {
    const sh = partsOf(kind), pc: CoverPiece = { kind, x, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw), gy: floor(sh, x, z, yaw), hu: sh.hu, hv: sh.hv, top: sh.top, parts: sh.parts, side: 0, slot: 900 + slot, stage: 0 };
    const L = (COVER as any)[kind] as { hp: number }, p: Prop = { id: g.props.length, kind: PKIND[kind], name: NAME[kind], x, z, r: Math.hypot(pc.hu, pc.hv) + .05, y0: pc.gy, h: pc.gy + pc.top, hp: L.hp, maxHp: L.hp, alive: true, solid: false, stage: 0, stages: 0, ranges: [], link: [], cover: pc };
    g.props.push(p); st.list.push(p); out.push(p); draw(g, pc, st.list.length);
  });
  return out;
}
/** The pieces as plain numbers, for tests and the notes: [kind, x, z, heading, copy]. */
export const layout = (g: Game) => (g.cover?.list || []).map(p => [p.cover!.kind, +p.x.toFixed(2), +p.z.toFixed(2), +p.cover!.yaw.toFixed(3), p.cover!.side] as [CoverKind, number, number, number, number]);
/** True when building ground at (x, z) with these half sizes would sit on a piece. */
export function coverOnSite(g: Game, x: number, z: number, hx: number, hz: number) {
  for (const p of live(g)) { const pc = p.cover!; if (segRect(x, z, x, z, pc.x, pc.z, pc.c, pc.s, pc.hu + hx * 1.42 + .5, pc.hv + hz * 1.42 + .5) <= 0) {
    // a finer test: the building's box against the piece's box, by the corners of each
    const [u, v] = loc(pc, x, z); if (Math.abs(u) < pc.hu + Math.hypot(hx, hz) + .5 && Math.abs(v) < pc.hv + Math.hypot(hx, hz) + .5) return true; } }
  return false;
}

/** For the minimap: each piece's footprint as four corners. */
export function footprints(props: Prop[]): number[][][] {
  const out: number[][][] = []; for (const p of props) { if (!p.alive || !p.cover) continue; const pc = p.cover; out.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => world(pc, a * pc.hu, b * pc.hv))); } return out;
}

/** A blast at p reaches a piece: full damage when it goes off inside or on the piece, less with distance from the piece's nearest face. */
export function coverBlast(g: Game, q: Prop, p: { x: number; y: number; z: number }, radius: number, dmg: number, from: Unit | Building | null) {
  const pc = q.cover!; if (p.y > pc.gy + pc.top + radius || p.y < pc.gy - radius) return;
  const d = segRect(p.x, p.z, p.x, p.z, pc.x, pc.z, pc.c, pc.s, pc.hu, pc.hv); if (d > radius) return;
  g.damageProp(q, dmg * (1 - .6 * Math.min(1, d / radius)), from, undefined, true);
}

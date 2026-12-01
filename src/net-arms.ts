// Checking a player's damage claims on the match server.
// In a match on the server each player's own browser works out what their shots hit, and reports each hit ('dm'). The server checks every
// report against what that body could really do: one of the body's own attacks has to reach the target, hit that hard, and be ready again.
// A gun needs a clear line from the eye to the target. A report that fits none of the body's attacks is dropped.
//
// The numbers here are the first-person attacks in src/game.ts (updateRigger, updateGun, updateCannon, updateVeyl) and src/gloam-play.ts
// (playerGloam), before damage research. If one of those attacks changes, change its row here, or honest hits start being dropped
// (test/online/claims.mjs fires every attack in this table at its limit).
import { COVER } from './cover';
import type { Game } from './game';
import { UNIT, Unit, Building, fac } from './data';
import { clear } from './net-fog';
import { itemOf, LOOT } from './loot/play';
import { BURST_GAP } from './loot/items';
import { sideMoves } from './sides/arms';
import { REWOUND, type Pose } from './rewind';
import { CROUCH_K } from './moveplay';

export interface Move {
  /** Attack name, for logs and tests. */ name: string;
  /** Reach in metres, from the attacker to the edge of the target. */ range: number;
  /** The most one hit can do to a body, and to a building (if different), before damage research. */ hit: number; bld?: number;
  /** Separate hits one use can land: pellets, pierced bodies, everything inside a blast. */ n: number;
  /** Seconds between uses, at the fastest. */ every: number;
  /** A shot along a line, which needs a clear line of sight. Blasts and swings do not. */ aim?: boolean;
  /** Hits one use can land on the same target: the scattergun's pellets. Everything else hits each target once. */ one: number;
  /** A Veyl heat bar or Gloam gland (src/sides/arms.ts): the most damage one full bar can deal before it must vent or rest, and what can be
   *  kept up per second cycling it at the best pace. Left out, the attack has no pool. */ pool?: number; sus?: number;
}
const M = (name: string, range: number, hit: number, n: number, every: number, aim = false, bld?: number, one = 1): Move => ({ name, range, hit, n, every, aim, bld, one });
const WORKER = [M('drill', 3.6, 10, 1, .25), M('drill kick', 3.6, 22, 6, 1.1, false, 40)];

/** Every attack a driven body can make, by kind. */
export const ARMS: Record<string, Move[]> = {
  rigger: WORKER, tender: WORKER, grazer: WORKER,
  linesman: [M('rifle', 150, 15.4, 1, .12, true), M('grenade', 70, 75, 10, 5, false)],
  breacher: [M('scattergun', 34, 16.2, 9, .78, true, undefined, 9), M('shield bash', 3.4, 24, 6, .9)],
  gantry: [M('autocannon', 140, 34, 1, .36, true), M('autocannon burst', 143, 14, 6, .36), M('shell salvo', 110, 70, 16, 7), M('stomp', 6.5, 46, 10, 6, false, 60)],
  longshot: [M('long rifle', 150, 150.8, 3, 1.15, true)],
  patch: [M('rivet pistol', 150, 12, 1, .2, true)],
  cantor: [M('blade', 3, 28, 6, .6, false, 14), M('whirl', 3.8, 24, 10, 6)],
  lancer: [M('note', 70, 40, 1, 1.15, true), M('held note', 80, 55, 4, 7, true, 40)],
  warden: [M('low note blast', 8.2, 38, 10, 2.5, false, 53.2)],
  snapper: [M('bite', 2.8, 12, 6, .36, false, 8), M('pounce', 3.2, 20, 6, 3, false, 10)],
  quillback: [M('quill', 70, 29, 1, .55, true), M('quill fan', 70, 18, 5, 6, true)],
  blister: [],   // the Blister's burst is done on the server ('gb'), so it never reports a hit
  mulcher: [M('tusk sweep', 4.4, 34, 6, 1.4, false, 27.2), M('charge', 4, 45, 10, 6)],
  // Ironhold's new kinds (stream B, src/factions/ironhold): the driven gun's reach and hit, fired every Weapon.cd. Abilities (mines,
  // satchels, cloaks, loading) are cast on the server, so they never report a hit. Bodies with no gun of their own have no row to fit.
  // The aimed guns (kit.ts driveGun) do twice their hit on a weak point (src/weak.ts), so their rows hold twice the bot's hit on a body and the
  // old hit on a building.
  hauldrone: WORKER,
  sapper: [M('carbine', 16, 12, 1, .16, true, 6)],
  dustbike: [M('flame spout', 9, 13, 6, .245, false, 8)],
  piledriver: [M('pile gun', 18, 30, 1, .88, true, 12)],
  piledriverset: [M('pile shell', 30, 42, 1, 2.24, false, 50.4), M('pile shell blast', 32.6, 21, 10, 2.24)],
  flakkite: [M('sky rockets', 13, 36, 1, .78, true, 18)],
  flakwalker: [M('short gun', 8, 24, 1, .35, true, 12)],
  gadfly: [M('twin guns', 7.5, 48, 1, .75, true, 24)],
  claimbarge: [M('gun decks', 10, 16, 1, .25, true, 8)],
  gantryflak: [M('flak shells', 22, 28, 1, .56, true, 14)],
  staketurret: [M('stake gun', 7, 16, 1, .4, true, 8)],
  hopper: [], surveyor: [], shaftmine: [],
};
/** A kind with no row here, whose unit definition gives its driven attack (reach, hit, rate: see UnitDef): one aimed attack from those. */
function fromDef(kind: string): Move[] | null {
  const d = UNIT[kind as keyof typeof UNIT] as any; if (!d || !(d.reach > 0) || !(d.hit > 0) || !(d.rate > 0)) return null;
  const m = [M('attack', d.reach, d.hit, 1, 1 / d.rate, d.reach > 6)]; ARMS[kind] = m; return m;
}
/** For a kind with no row yet (a new unit): the old flat allowance, so it still plays online. Logged once per kind. */
const LOOSE = [M('any', 175, 450, 2, 1)];
const warned = new Set<string>();

/** Room for the two ends seeing the world a little differently: a quarter second of movement each way, and rounding. */
export const SLACK = 4, TOL = 1.2;
/** How many uses of an attack can arrive at once: two, or what fits in 0.6 seconds, so a late batch of shots still counts. One for a slow attack. */
const burstOf = (m: Move) => m.every >= 1.5 ? 1 : Math.max(2, .6 / m.every);

type Left = { left: number; t: number };
const BUCKET = new WeakMap<Unit, Map<string, Left>>();
/** Takes `amt` from a refilling allowance, or returns false and takes nothing. */
function take(all: Map<string, Left>, key: string, full: number, perSec: number, now: number, amt: number) {
  let b = all.get(key); if (!b) all.set(key, b = { left: full, t: now }); b.left = Math.min(full, b.left + Math.max(0, now - b.t) * perSec); b.t = now;
  return b.left >= amt;
}
/** Claims dropped since the server started, by reason. For tests and the server log. */
export const dropped: Record<string, number> = {};
const drop = (why: string) => { dropped[why] = (dropped[why] || 0) + 1; return 0; };

/** The most a hit can be pushed up by this side's research, the difficulty and the Veyl's song. */
function mulOf(g: Game, team: number) { return Math.max(1, g.gunMul(team), g.foeK(team) * g.gunMul(team), fac(team) === 1 ? g.vMul(team) : 1) * (g.upOf(team).glass ? 1.15 : 1); }

/** The attacks a body has with a found gun drawn (src/loot): the claim names the gun by its 32-bit code ('dm', fifth field), and the server
 *  bounds the hit by that gun's own numbers. A found Ironhold gun: its damage a pellet at its weak point, its pellets and rounds a pull, its
 *  pull time and its reach; a Tuning or a Graft: the body's own rows above with their hit, rate and reach scaled. Each trick the gun carries
 *  adds a row for the damage it deals (Pierce, Blast, Arc, Burn's ticks, Skip). Plate Cut and Shield Cut raise the main row's hit. */
export function gunMoves(kind: string, code: number): Move[] {
  const key = kind + ':' + code; let out = GUN_MOVES.get(key); if (out) return out; out = [];
  const it = itemOf(code), tr = (id: string) => it.tricks.find(x => x.id === id)?.strength || 0, cut = (1 + tr('platecut')) * Math.max(1, tr('shieldcut'));
  let top = 0, every = 1, range = 0;
  if (it.kind === 'gun') {
    const pull = it.cd + (it.burst - 1) * BURST_GAP, long = it.family === 'long', n = it.pellets * it.burst * (long ? 1 + LOOT.longThrough : 1), hit = it.dmg * it.crit * cut;
    top = it.dmg * it.crit; every = pull; range = it.reach[1] * COVER.upK + 2;   // a body standing high reaches a quarter further (src/cover.ts)
    out.push(M('found ' + it.family, range, hit, n, pull, true, it.dmg * (LOOT.bldK[it.family] ?? .5) * cut, it.pellets * it.burst));
  } else {
    // a Tuning or Graft: the body's own attack rows with the item's numbers (src/sides/arms.ts), and the body's other rows (its abilities) as they are
    const own = sideMoves(kind, it), names = new Set(sideMoves(kind).map(m => m.name));
    for (const m of own) out.push({ ...m, name: m.name + ' tuned' });
    for (const m of ARMS[kind] || []) if (!names.has(m.name)) out.push(m);
    if (own.length) { top = own[0].hit; every = own[0].every; range = own[0].range; }
  }
  const s = (id: string) => tr(id) * top;
  if (tr('pierce')) out.push(M('trick pierce', range + LOOT.pierceReach, s('pierce'), 1, every));
  if (tr('blast')) out.push(M('trick blast', range + 3, s('blast'), 10, every));
  if (tr('arc')) out.push(M('trick arc', range + 7, s('arc'), 1, every));
  if (tr('skip')) out.push(M('trick skip', range + LOOT.skipReach, s('skip'), 1, every));
  if (tr('burn')) out.push(M('trick burn', range + 30, s('burn') / LOOT.burnTicks * 1.05, 4, LOOT.burnT / LOOT.burnTicks));
  GUN_MOVES.set(key, out); return out;
}
const GUN_MOVES = new Map<string, Move[]>();

/** Checks one damage report. Returns how much of it stands (0 when it is dropped). `list` replaces the body's own attacks (a found gun's).
 *  `back` is the target where it was at the report's view time (src/rewind.ts): reach and the line of sight then pass if they pass either
 *  now or there. Every other check is the same with or without it. */
export function checkClaim(g: Game, by: Unit, t: Unit | Building, amt: number, list?: Move[], back?: Pose | null): number {
  if (!(amt > 0) || !isFinite(amt)) return drop('amount');
  const isB = !('kind' in t && t.kind in UNIT), reach = isB ? g.distToBox(t as Building, by.pos.x, by.pos.z) : Math.max(0, Math.hypot(t.pos.x - by.pos.x, t.pos.z - by.pos.z) - UNIT[(t as Unit).kind].rad);
  const bk = !isB && back ? back : null, reachB = bk ? Math.max(0, Math.hypot(bk.x - by.pos.x, bk.z - by.pos.z) - UNIT[(t as Unit).kind].rad) : Infinity; let sightB: boolean | null = null;
  let moves = list || ARMS[by.kind] || fromDef(by.kind); if (!moves) { moves = LOOSE; if (!warned.has(by.kind)) { warned.add(by.kind); console.warn(`no wire attacks listed for ${by.kind}: using the loose allowance (src/net-arms.ts)`); } }
  const mul = mulOf(g, by.team); let why = moves.length ? 'range' : 'no attack';
  let all = BUCKET.get(by); if (!all) BUCKET.set(by, all = new Map()); if (all.size > 400) all.clear();
  let sight: boolean | null = null;
  for (const m of [...moves].sort((a, b) => a.hit - b.hit)) {
    const farNow = reach > m.range + SLACK; if (farNow && reachB > m.range + SLACK) continue;
    const cap = (isB && m.bld !== undefined ? m.bld : m.hit) * mul * TOL + .5; if (amt > cap) { why = 'too hard'; continue; }
    // the line is needed where the reach passed: now, or at the rewound spot (a body that has just stepped behind cover, see src/rewind.ts)
    let usedB = farNow;
    if (m.aim && reach > 6) { if (!farNow && sight === null) sight = seen(g, by, t, isB); const nowOk = !farNow && !!sight;
      if (!nowOk) { if (bk && reachB <= m.range + SLACK) { if (sightB === null) sightB = reachB <= 6 || seenAt(g, by, t as Unit, bk); } if (!(bk && reachB <= m.range + SLACK && sightB)) { why = 'no line of sight'; continue; } usedB = true; } }
    // Two allowances: everything this attack can do in a use (all the bodies in a blast), and what it can do to this one target.
    const one = (isB && m.bld !== undefined ? m.bld : m.hit) * mul, k = burstOf(m) * TOL, now = g.time, tk = m.name + ':' + t.id;
    if (!take(all, m.name, one * m.n * k, one * m.n / m.every * TOL, now, amt) || !take(all, tk, one * m.one * k, one * m.one / m.every * TOL, now, amt)) { why = 'too fast'; continue; }
    const pk = m.name + ':pool'; if (m.pool && !take(all, pk, m.pool * mul * TOL, (m.sus || 0) * mul * TOL, now, amt)) { why = 'over the heat or gland'; continue; }
    all.get(m.name)!.left -= amt; all.get(tk)!.left -= amt; if (m.pool) all.get(pk)!.left -= amt; if (usedB) REWOUND.saved++; return amt;
  }
  return drop(why);
}
/** A clear line from the attacker's eye to some part of the target as it stood at a rewound pose: the same three points, raised by its
 *  flying height and its feet, lowered by its crouch. */
function seenAt(g: Game, by: Unit, t: Unit, p: Pose) {
  const eye = UNIT[by.kind].eye, st = UNIT[t.kind], q = 1 - CROUCH_K * p.crouch, up = p.alt + p.foot, at = { x: p.x, z: p.z };
  return clear(g, by, eye, p.x, st.bodyY * q + up, p.z, t, at) || clear(g, by, eye, p.x, st.headY * q + up, p.z, t, at) || clear(g, by, eye, p.x, st.bodyY * .35 * q + up, p.z, t, at);
}
/** A clear line from the attacker's eye to some part of the target. */
function seen(g: Game, by: Unit, t: Unit | Building, isB: boolean) {
  const eye = UNIT[by.kind].eye;
  if (!isB) { const st = UNIT[(t as Unit).kind]; return clear(g, by, eye, t.pos.x, st.bodyY, t.pos.z, t) || clear(g, by, eye, t.pos.x, st.headY, t.pos.z, t) || clear(g, by, eye, t.pos.x, st.bodyY * .35, t.pos.z, t); }
  const b = t as Building, nx = Math.max(b.pos.x - b.hx, Math.min(b.pos.x + b.hx, by.pos.x)), nz = Math.max(b.pos.z - b.hz, Math.min(b.pos.z + b.hz, by.pos.z));
  return clear(g, by, eye, b.pos.x, b.h * .5, b.pos.z, b) || clear(g, by, eye, nx, Math.min(1.2, b.h * .5), nz, b) || clear(g, by, eye, nx, b.h * .85, nz, b);
}

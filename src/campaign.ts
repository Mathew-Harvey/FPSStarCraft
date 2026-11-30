// The story campaign: 44 jobs across four acts and three side jobs. Each job teaches part of one side and moves the story on.
// Act 1 plays the Ironhold Charter, Act 2 the Veyl, Act 3 the Gloam, and Act 4 one job for each against Charter Security.
// Jobs where the player is at the outpost end of the map run on a hidden local host (see split.ts); the job's script runs there.
import type { Game } from './game';
import type { BKind, Kind, Building, Unit } from './data';
import { SIDE, FACTION, MAP, ROAD, VHOME, STORY, UNIT, BLD, roadPt, foeOf, fac, isWorker, swapEnd } from './data';
import { abilitiesOf } from './core/ability';
import { addStatus } from './core/status';
import { usedOf } from './core/cargo';
import { isEnemy, type TeamPlan } from './core/sides';
import * as TR from './terrain';
import { silent } from './factions/veyl/fields';
import { LEAD } from './command';
import { REACH } from './factions/ironhold/rules';
import { setDug, isDug } from './factions/gloam/roster';
import { ck, keyText } from './keys';

export interface Objective { text: (g: Game) => string; done: (g: Game) => boolean }
export interface Mission {
  name: string; tag: string; /** Map code: base map plus ten times the size. */ map: number; diff: number; brief: string; teaches: string;
  /** 1 to 4 for the acts, 0 for a side job. */ act: number;
  /** The faction the player plays and the one they fight (0 Ironhold, 1 Veyl, 2 Gloam). */ side: number; foe: number;
  /** True when the player holds the outpost end of the map. Then the job runs on a local host and the player's screen is one seat of it. */ out: boolean;
  /** Buildings and units the job allows the player's side. The other side builds whatever it likes. */
  allow: BKind[]; units: Kind[];
  /** Whether the classic Veyl outpost raids on its own clock, and whether the side's builder starts switched on. */
  raids: boolean; auto: boolean;
  /** Fixed light for the whole job, 0 day to 1 night. Left out, the light follows the clock as usual. */ dusk?: number;
  /** Charter Security: which end of the map wears company grey, if any. */ charter?: 'home' | 'out';
  /** The builder cannot be switched on (job 12), weapons are locked (job 25), losing the home building does not end the job. */
  lockAuto?: boolean; noFire?: boolean; noHq?: boolean;
  /** The words in front of a countdown in the goal line, when the job keeps `ms.clock`. */ clockLabel?: string;
  /** What the squad should go for when it pushes, if not the usual. */
  target?: (g: Game) => Building | null;
  objectives: Objective[]; setup?: (g: Game) => void; tick?: (g: Game, s: Record<string, number>, dt: number) => void;
  outro: string; /** The end screen line when the job is lost, if not the usual. */ fail?: string | ((g: Game) => string);
  /** Cut scenes before the job starts and after it is won (see cutscene.ts). */ cutIn?: string[]; cutOut?: string[];
  /** A side job opens once this many story jobs are done. */ opens?: number;
  /** On a hidden map, the build plan the bot side follows (an index into DOCTRINES in doctrine.ts: 1 early rush, 2 dig in, 3 second base early). */ plan?: number;
  /** A team job: the start layout on a map with more than two starts (see core/sides.ts). The player holds start 0; every other start is a bot. */ team?: TeamPlan;
  /** A set piece the job adds to a map that has none of its own (models.ts): 'rigs' puts the three Deep Charge rigs on the far ore fields. */ props?: 'rigs';
}

// ---------------------------------------------------------------- helpers the jobs share
/** The player's team, and the team they fight. */
const me = (g: Game) => g.mission?.out || g.story?.out ? SIDE.out : SIDE.home;
const them = (g: Game) => foeOf(me(g));
/** A line in the player's message feed. */
const say = (g: Game, who: string, text: string, cls = 'in') => g.feed(who, text, cls, me(g));
/** Says it once, the first time the condition holds. */
const once = (g: Game, s: Record<string, number>, key: string, when: boolean, who: string, text: string, cls = 'in') => { if (!when || s[key]) return false; s[key] = 1; say(g, who, text, cls); return true; };
const nB = (g: Game, k: BKind, team = me(g)) => g.ownB(k, true, team).length;
const nU = (g: Game, k: Kind, team = me(g)) => g.own(k, team).length;
const army = (g: Game, team = me(g)) => g.army(team).length;
/** A team's home buildings, finished or not, refits and ripened Caps included (a Bastion is still a Headframe, an Elder Cap a Mother Cap). */
const hq = (g: Game, team: number) => g.buildings.filter(b => b.alive && b.team === team && g.isHQ(b));
const banked = (g: Game) => me(g) === SIDE.home ? g.stats.mined : g.stats.minedV;
const upped = (g: Game, team = me(g)) => Object.values(g.upOf(team)).some(Boolean);
const propUp = (g: Game, name: string) => g.props.filter(p => p.alive && p.name === name).length;
const propDown = (g: Game, name: string) => g.props.filter(p => !p.alive && p.name === name).length;
/** Heavy Metal: how much of the hot blast stoves is still standing, in percent. */
const stovesLeft = (g: Game) => { const q = g.props.find(p => p.name === 'Hot blast stoves'); return q && q.alive ? Math.ceil(q.hp / q.maxHp * 100) : 0; };
/** The body the player is in: the local one, or on a local host the one a seat is driving. */
const body = (g: Game): Unit | null => g.me && g.me.alive ? g.me : g.units.find(u => u.alive && u.pilot > 0) || null;
const near = (u: { pos: { x: number; z: number } } | null, x: number, z: number, r: number) => !!u && Math.hypot(u.pos.x - x, u.pos.z - z) < r;
const mmss = (t: number) => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0')}`;
/** Where a team's first home building stands, or its end of the map. */
const homeOf = (g: Game, team: number): [number, number] => { const h = hq(g, team)[0]; return h ? [h.pos.x, h.pos.z] : team === SIDE.home ? [0, 0] : [VHOME.x, VHOME.z]; };
/** The road between the ends, as waypoints walking away from the given end. */
const roadPath = (fromHome: boolean) => { const p = [.25, .5, .75].map(k => roadPt(ROAD.len * k, 0)); return fromHome ? p : p.reverse(); };

// Bodies a job is keeping an eye on: a wave it sent, a survey team, a pair of Tenders.
const watched = new WeakMap<Game, Record<string, Unit[]>>();
const track = (g: Game, key: string, us: Unit[]) => { let w = watched.get(g); if (!w) watched.set(g, w = {}); w[key] = (w[key] || []).concat(us); return us; };
const left = (g: Game, key: string) => (watched.get(g)?.[key] || []).filter(u => u.alive).length;
/** How many of a watched group are still alive within `r` of a spot. */
const leftNear = (g: Game, key: string, [x, z]: [number, number], r: number) => (watched.get(g)?.[key] || []).filter(u => u.alive && near(u, x, z, r)).length;
/** Sends a column of `team` from its end of the map at the other end, along the road, and keeps track of it under `key`. */
function send(g: Game, team: number, kinds: Kind[], key: string, to?: [number, number]) {
  const fromHome = team === SIDE.home, [hx, hz] = homeOf(g, team), [tx, tz] = to || homeOf(g, foeOf(team)), path = roadPath(fromHome), start = roadPt(fromHome ? 10 : ROAD.len - 10, 0);
  const us = kinds.map((k, i) => { const u = g.spawn(k, team, (start[0] + hx) / 2 + (i % 4) * 1.6 - 2.4, (start[1] + hz) / 2 + Math.floor(i / 4) * 1.6 - 1.6); u.order = { type: 'raid', x: tx + (i % 3) * 2 - 2, z: tz + Math.floor(i / 3) * 2 - 2, path: path.map(p => [p[0] + (i % 3) - 1, p[1] + (i % 2)]) }; return u; });
  return track(g, key, us);
}
/** Puts a small base for `team` at a spot: the buildings named, already standing, and a guard of the units named. */
function outpost(g: Game, team: number, x: number, z: number, blds: BKind[], guards: Kind[], key: string) {
  const bs = blds.map((k, i) => g.addBuilding(k, team, x + (i % 2 ? 7 : -7) * (i > 1 ? .5 : 1), z + (i > 1 ? 7 : -3), true));
  const us = guards.map((k, i) => { const u = g.spawn(k, team, x + (i % 3) * 2 - 2, z + 4 + Math.floor(i / 3) * 2); u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; return u; });
  track(g, key, us); (g as any)['_b_' + key] = bs; return bs;
}
const standing = (g: Game, key: string) => (((g as any)['_b_' + key] || []) as Building[]).filter(b => b.alive).length;
/** Stops a bot side from planning its own pushes, so the job's script decides when it attacks. */
const hush = (g: Game, team: number, t = 1e9) => { g.dir.side(team).nextPlan = t; };
/** A countdown in `s.clock`. It ends the job as a loss at zero unless `win` says the clock reaching zero is the point. */
const countdown = (g: Game, s: Record<string, number>, dt: number, from: number, win = false) => { if (s.clock === undefined) s.clock = from; s.clock = Math.max(0, s.clock - dt); if (s.clock <= 0 && !win) s.lose = 1; return s.clock <= 0; };
const held = (s: Record<string, number>, key: string, dt: number, when: boolean) => { if (when) s[key] = (s[key] || 0) + dt; return s[key] || 0; };

/** A newer kind when the rules for it are in the build, else the older kind that stands in for it (Veyl Mutes before the Veyl rules land). */
const vk = (k: string, alt: Kind): Kind => ((UNIT as any)[k] ? k : alt) as Kind;
/** Hides a body the way a Veyl hiding song does: unseen until a detector is near it. A kind that is always unseen needs nothing. */
const hide = (u: Unit) => { if (!UNIT[u.kind].cloak) addStatus(u, 'unseen', Infinity); };
/** Flux banked by the player's side this job: every rise of the Flux purse (spending only lowers it). */
const fluxIn = (g: Game, s: Record<string, number>) => { const f = g.flux(me(g)); if (s.fLast !== undefined && f > s.fLast) s.fluxIn = (s.fluxIn || 0) + f - s.fLast; s.fLast = f; };
/** The player's base on a far field: a home building more than 40 m from the yard. */
const farHq = (g: Game) => g.hqs(me(g)).find(b => Math.hypot(b.pos.x, b.pos.z) > 40) || null;
/** Shaft Mines the player's side has in the ground on the middle of the road (from 30% to 65% of the way to the far end, within 12 m of it). */
const mines = (g: Game) => g.units.filter(u => { if (!u.alive || u.kind !== 'shaftmine' || u.team !== me(g)) return false; const dx = u.pos.x - ROAD.x, dz = u.pos.z - ROAD.z, a = dx * ROAD.dx + dz * ROAD.dz; return a > ROAD.len * .3 && a < ROAD.len * .65 && Math.abs(dx * ROAD.dz - dz * ROAD.dx) < 12; }).length;
/** Job 6: the top of the ledge over the Switchback canyon road (map 1). Job 11: the middle of the island south of the Needle's Eye road (map 20). */
const LEDGE: [number, number] = [78.8, -47.6], ISLE: [number, number] = [91, -103];

/** The ways over the lava on the Slagworks (MapDef.bars): the gaps between the pieces of each channel, as [x, z, width], nearest the yard first.
 *  `near` is the channel nearer the yard, `far` the other. A gap up to 24 m wide has an iron bridge over it, a wider one is a slag causeway
 *  (theme-slag.ts draws them the same way). Worked out once per match from the ground, so it follows the map if the channels move. */
const lavaWays = new WeakMap<Game, { near: number[][]; far: number[][] }>();
export function lavaCrossings(g: Game) {
  let w = lavaWays.get(g); if (w) return w;
  const lines = new Map<number, TR.Bar[]>(); for (const B of TR.TER.bars) if (B.kind === 'lava') { const l = lines.get(B.line) || []; l.push(B); lines.set(B.line, l); }
  const [mx, mz] = MAP.mid || [0, 0], rad = MAP.rad || 200, yd = (p: number[]) => Math.hypot(p[0], p[1]);
  const gaps = [...lines.values()].map(bs => { const out: number[][] = [];
    for (let j = 0; j + 1 < bs.length; j++) { const B = bs[j], N = bs[j + 1]; if (N.i - B.i < 2) continue; const x = (B.bx + N.ax) / 2, z = (B.bz + N.az) / 2; if (Math.hypot(x - mx, z - mz) < rad - 20) out.push([x, z, Math.hypot(N.ax - B.bx, N.az - B.bz)]); }
    return out.sort((a, b) => yd(a) - yd(b)); }).filter(l => l.length).sort((a, b) => yd(a[0]) - yd(b[0]));
  lavaWays.set(g, w = { near: gaps[0] || [], far: gaps[1] || [] }); return w;
}
/** A crossing as the crew would name it: by what it is nearest, the furnace road, the near ore field or the flank. */
function wayName([x, z, w]: number[]) {
  const end = roadPt(ROAD.len), dRoad = segDist(x, z, ROAD.x, ROAD.z, end[0], end[1]), dExp = Math.hypot(x - MAP.exp[0], z - MAP.exp[1]), dFlank = Math.min(...MAP.flank.map(p => Math.hypot(x - p[0], z - p[1])));
  const kind = w <= 24 ? 'bridge' : 'causeway';
  return dRoad <= Math.min(dExp, dFlank) ? `the ${kind} on the ${MAP.road}` : dExp <= dFlank ? `the ${kind} by the ore field` : `the ${kind} by the ${MAP.flankName}`;
}
const segDist = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
/** Cold Furnace: the three crossings of the near channel nearest the yard, and how many of them have a finished Dugout of the player's within 14 m. */
const nearWays = (g: Game) => lavaCrossings(g).near.slice(0, 3);
const dugWays = (g: Game) => nearWays(g).filter(([x, z]) => g.ownB('dugout', true, me(g)).some(b => near(b, x, z, 14))).length;
/** Sends a column like `send`, but by way of the given points instead of down the road. */
function sendOver(g: Game, team: number, kinds: Kind[], key: string, via: number[][], to?: [number, number]) {
  const us = send(g, team, kinds, key, to); us.forEach((u, i) => { (u.order as { path?: number[][] }).path = via.map(p => [p[0] + (i % 3) - 1, p[1] + (i % 2)]); }); return us;
}
/** The blast furnace in the middle of the Slagworks: where it stands and how far its walls reach. */
const furnace = (g: Game) => { const q = g.props.find(p => p.name === 'Blast furnace'); return q ? { x: q.x, z: q.z, r: q.r } : { x: (MAP.mark || [0, 0])[0], z: (MAP.mark || [0, 0])[1], r: 8 }; };

/** Capwood's fallen cap: its stem lies over the middle lane on two root pillars (the plain map's arch). The pillars are the parts that can be cut
 *  through; once one goes, the stem comes down. Found by where they stand, not by name, at the job's start. */
const capAt = (): [number, number] => roadPt(MAP.arch || ROAD.len * .5, 0);
const pillarsOf = new WeakMap<Game, { p: Game['props'][number][] }>();
const pillars = (g: Game) => { let c = pillarsOf.get(g); if (!c) { const [x, z] = capAt(); pillarsOf.set(g, c = { p: g.props.filter(q => q.solid && q.y0 === 0 && !q.dress && Math.hypot(q.x - x, q.z - z) < 11) }); } return c.p; };
/** How much of the fallen cap is left, as the weaker pillar's share of its health (0 once a pillar is through). */
const capLeft = (g: Game) => { const ps = pillars(g); return !ps.length ? 100 : ps.some(q => !q.alive) ? 0 : Math.ceil(Math.min(...ps.map(q => q.hp / q.maxHp)) * 100); };
/** The player's Quillbacks standing on top of one of Capwood's root shelves (the hand-laid high ground, MapDef.shelves). */
const onShelf = (g: Game) => g.own('quillback', me(g)).filter(u => !u.inside && TR.h(u.pos.x, u.pos.z) > 2 && TR.TER.ridges.some(R => R.kind === 'ledge' && segDist(u.pos.x, u.pos.z, R.ax, R.az, R.bx, R.bz) < R.r + 1)).length;
/** Capwood's three lanes from the yard end, as waypoints: the middle lane is the road, the north lane runs by the flank, the south lane is the north lane turned round the middle. */
const lanes = (): number[][][] => { const f = MAP.flank; return [[roadPt(ROAD.len * .2), roadPt(ROAD.len * .35)], [f[f.length - 1], f[Math.floor(f.length / 2)]], [swapEnd(f[0][0], f[0][1]), swapEnd(f[Math.floor(f.length / 2)][0], f[Math.floor(f.length / 2)][1])]]; };

/** A Veyl building standing outside every song field, so it does nothing. */
const quiet = (g: Game, b: Building) => silent(g, b);
/** Ticks `s.c_<key>` once any body of the player's side has used an ability (its cooldown starts running when it is used). */
const usedAb = (g: Game, s: Record<string, number>, key: string) => { if (!s['c_' + key] && g.units.some(u => u.alive && u.team === me(g) && (u.abCd?.[key] ?? 0) > 0)) s['c_' + key] = 1; return !!s['c_' + key]; };
/** The same, but only for a body within `r` of a spot: ticks `s.c_<key>_isle`. */
const castNear = (g: Game, s: Record<string, number>, key: string, [x, z]: [number, number], r: number) => { if (!s['c_' + key + '_isle'] && g.units.some(u => u.alive && u.team === me(g) && (u.abCd?.[key] ?? 0) > 0 && near(u, x, z, r))) s['c_' + key + '_isle'] = 1; };
/** Counts fighters a Brood Pit sang in at a far field (Far Singing): new bodies that first show up more than 25 m from every Brood Pit.
 *  With `at`, the ones that showed up within 20 m of that spot count in `s.isleSung` too. */
const seenAt = new WeakMap<Game, WeakSet<Unit>>();
const PIT_KINDS: Kind[] = ['cantor', 'lancer', 'tuner', 'mute', 'choirmaster'];
function farSung(g: Game, s: Record<string, number>, at?: [number, number]) {
  let seen = seenAt.get(g); if (!seen) seenAt.set(g, seen = new WeakSet());
  const pits = g.ownB('broodpit', true, me(g));
  for (const u of g.units) { if (!u.alive || u.team !== me(g) || seen.has(u)) continue; seen.add(u); if (!PIT_KINDS.includes(u.kind) || !pits.length || pits.some(b => near(u, b.pos.x, b.pos.z, 25))) continue; s.farSung = (s.farSung || 0) + 1; if (at && near(u, at[0], at[1], 20)) s.isleSung = (s.isleSung || 0) + 1; }
}
/** Puts a Gloam body under the ground, unseen and still, the way Dig In does. */
const digIn = (g: Game, u: Unit) => { if (!setDug(g, u, true)) hide(u); };

/** In a team job, the bot ally playing a faction (0 Ironhold, 1 Veyl, 2 Gloam), or -1 if there is none. */
/** Player fighters (not workers, not mines or turrets) within `r` of a spot. */
const fightersNear = (g: Game, [x, z]: [number, number], r: number) => g.units.filter(u => u.alive && u.team === me(g) && !isWorker(u.kind) && !UNIT[u.kind]?.ward && near(u, x, z, r)).length;
/** A call for help from an ally under attack `key`: the player has `wait` seconds from the call to get three fighters to the ally's
 *  base. If they come, `s[key + 'h']` is set; if not, the ally gives up its start and the job is lost (`s.alone`). */
const answer = (g: Game, s: Record<string, number>, dt: number, key: string, ally: number, wait: number) => {
  if (!s[key] || s[key + 'h'] || ally < 0) return; s[key + 'c'] = (s[key + 'c'] || 0) + dt;
  if (fightersNear(g, homeOf(g, ally), 30) >= 3) s[key + 'h'] = 1; else if (s[key + 'c'] > wait) { s.alone = 1; s.lose = 1; }
};
const allyTeam = (g: Game, f: number) => { for (let t = 0; t < 24; t++) if (t !== me(g) && fac(t) === f && !isEnemy(t, me(g)) && g.buildings.some(b => b.team === t)) return t; return -1; };

// ---- scouting on the hidden (Vast) maps
/** The enemy buildings the player's side has on record that match. */
const onRecord = (g: Game, f: (k: BKind) => boolean = () => true) => [...g.intel.seen[g.intel.ix(me(g))].values()].filter(r => f(r.kind)).length;
const scouting = (g: Game) => g.units.some(u => u.alive && u.team === me(g) && u.order.type === 'scout');
const isTower = (k: BKind) => k === 'watchpost' || k === 'flaktower' || k === 'dugout';
const isCap = (k: BKind) => k === 'mothercap' || k === 'eldercap' || k === 'ancientcap';
/** Puts a finished building for `team` on the nearest spot to (x, z) the build rules allow. For a bot side that has not got round to it. */
function plant(g: Game, team: number, k: BKind, x: number, z: number): Building | null {
  for (let r = 0; r <= 30; r += 3) for (let a = 0; a < 6.28; a += r ? .5 : 9) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (g.canPlace(k, px, pz, false, team)) return g.addBuilding(k, team, px, pz, true); }
  return null;
}
/** The ore field nearest a team's home that nobody has a home building on, from `min` to `max` metres out. */
function freeField(g: Game, team: number, min: number, max: number): [number, number] | null {
  const [hx, hz] = homeOf(g, team), all = g.buildings.filter(b => b.alive && g.isHQ(b));
  const s = (MAP.sites || []).map(p => [p[0], p[1], Math.hypot(p[0] - hx, p[1] - hz)]).filter(p => p[2] >= min && p[2] <= max && !all.some(b => near(b, p[0], p[1], 30))).sort((a, b) => a[2] - b[2])[0];
  return s ? [s[0], s[1]] : null;
}
/** Buildings of the player's side that have crawled: how far the one that went furthest is from where the job first saw it. */
const stoodAt = new WeakMap<Game, Map<number, [number, number]>>();
function crawled(g: Game) {
  let m = stoodAt.get(g); if (!m) stoodAt.set(g, m = new Map()); let far = 0;
  for (const b of g.buildings) { if (!b.alive || b.team !== me(g)) continue; const p = m.get(b.id); if (!p) m.set(b.id, [b.pos.x, b.pos.z]); else far = Math.max(far, Math.hypot(b.pos.x - p[0], b.pos.z - p[1])); }
  return far;
}
/** The player's fighters the game is driving that get the crew bonus right now (within LEAD.reach of the body the player is in). */
const ledNow = (g: Game) => g.units.filter(u => u.alive && u.team === me(g) && !isWorker(u.kind) && g.led(u)).length;
const pct = (k: number) => Math.round(Math.abs(k - 1) * 100);

const QM = 'Quartermaster', AG = 'Aggie', MO = 'Moss', PIM = 'Pim', H5 = 'Held Fifth', PB = 'Phrasebook 3', AL = 'Abbot-Lyle', GL = 'The Gloam';
const raiders = (g: Game) => g.units.filter(u => u.alive && u.team === 1 && u.order.type === 'raid').length;
const own = (g: Game, k: Kind) => g.own(k).length;
const has = (g: Game, k: BKind) => g.ownB(k, true).length > 0;
// The Ironhold tree by tier, as the jobs open it up. Add-ons (Twin Bay, Lab Bay) count as buildings on a job's paperwork.
const IRON_T1: BKind[] = ['bunkhouse', 'depot', 'watchpost', 'dugout', 'pumpjack'];
const IRON_T3: BKind[] = [...IRON_T1, 'machineshop', 'twinbay', 'labbay', 'assay', 'flaktower', 'mast', 'foundry'];
const IRON_ALL: BKind[] = [...IRON_T3, 'hangar', 'annex'];
const IRON_UNITS: Kind[] = ['linesman', 'breacher', 'patch', 'sapper', 'longshot', 'dustbike', 'piledriver', 'gantry', 'hopper', 'flakkite', 'gadfly', 'surveyor', 'claimbarge'];
// The Veyl tree as the jobs open it up. Every building but a Choir Stone, a Hush Well and a Siphon Bell has to stand in a song field.
const V1: BKind[] = ['choir', 'hushwell', 'siphonbell', 'broodpit', 'wardpylon', 'thornspire'];
const V2: BKind[] = [...V1, 'reedgate', 'mendingpool'];
const V3: BKind[] = [...V2, 'duskhall', 'quiethouse'];
const V4: BKind[] = [...V3, 'kiln'];
const V5: BKind[] = [...V4, 'songarchive'];
const V6: BKind[] = [...V5, 'skyloft'];
const V7: BKind[] = [...V6, 'tuningfork'];
const VEYL_ALL: BKind[] = [...V7, 'highbeacon'];
const VEYL_UNITS: Kind[] = ['tender', 'cantor', 'lancer', 'tuner', 'mute', 'choirmaster', 'warden', 'bell', 'listener', 'ferry', 'reedwalker', 'knell', 'swift', 'prism', 'omen', 'lyre', 'cantus'];
// The Gloam tree as the jobs open it up. The Elder and Ancient Caps are a Mother Cap ripened in place (N at the Cap).
const G2: BKind[] = ['mothercap', 'sporesac', 'ventbladder', 'warren', 'stinger', 'oldgrowth'];
const G3: BKind[] = [...G2, 'quillgarden', 'blisterbed', 'puffball'];
const G5: BKind[] = [...G3, 'eldercap', 'rotden'];
const G6: BKind[] = [...G5, 'shellpit', 'tuskhollow'];
const G7: BKind[] = [...G6, 'wingspire'];
const G8: BKind[] = [...G7, 'deeproot', 'tunnelroot', 'needleden', 'ancientcap'];
const GLOAM_ALL: BKind[] = [...G8, 'tallspire'];
const GLOAM_UNITS: Kind[] = ['grazer', 'snapper', 'quillback', 'blister', 'mulcher', 'keeper', 'shellback', 'lobber', 'needler', 'smother', 'seeder', 'gnatwing', 'bloater', 'sower', 'hooksail', 'drifter', 'lookoutsac'];
const DAY = .05, DUSK = .55, NIGHT = .85;

const job = (n: number, act: number, m: Omit<Mission, 'tag' | 'act' | 'out'> & { out?: boolean }): Mission => ({ ...m, tag: `Job ${n}`, act, out: m.out ?? m.side !== 0 });

// ================================================================ Act 1: Dig
// Fifteen jobs, one new piece of the Ironhold kit each: the yard (1, 2), Flux (3), the Lab Bay (4), a second base (5), high ground (6),
// lava, crossings and the Dugout (7), tier three and siege (8), Sappers (9), unseen bodies and detectors (10), fliers and transport (11),
// the command view (12), orders from the command view and the crew bonus (13), scouting a hidden map and reading a build plan (14), all of it (15).
const ACT1: Mission[] = [
  job(1, 1, {
    name: 'First Shift', side: 0, foe: 1, map: 0, diff: 0, dusk: DAY, teaches: 'Walking, drilling, banking ore, jumping bodies, the Linesman rifle',
    brief: 'You are Rigger Nineteen, new on Tithe, and you owe the Charter for the trip down. Walk to the green ore, hold the mouse button to drill, and carry the pack back to the Headframe. Aggie runs the yard. Moss is taking bets on how long you last.',
    allow: [], units: [], raids: false, auto: false, cutIn: ['arrival'],
    objectives: [
      { text: g => `Drill ore yourself (${Math.min(40, Math.floor(g.obj.drilled))}/40)`, done: g => g.obj.drilled >= 40 },
      { text: g => `Bank 250 ore as a crew (${Math.min(250, Math.floor(g.stats.mined))}/250)`, done: g => g.stats.mined >= 250 },
      { text: () => 'Jump into a Linesman (hold Tab, or look at one and press F)', done: g => g.ms.probe > 0 && g.obj.jumped },
      { text: g => g.ms.probe ? `See off the Veyl probe (${raiders(g)} left)` : 'See off whatever comes down the road', done: g => g.ms.probe === 2 },
    ],
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt;
      once(g, s, 'l1', s.t0 > 3, QM, 'Welcome to Tithe, Nineteen. Your balance is minus eleven thousand ore. Noted.');
      once(g, s, 'l2', s.t0 > 10, AG, 'Hold the trigger, fill the pack, walk it home. Nobody gets paid for ore on the ground.');
      once(g, s, 'l3', g.obj.drilled > 15, MO, 'Four to one you freeze when something shoots back. Prove me wrong and I buy the first round.');
      if (!s.probe && g.stats.mined >= 250) {
        s.probe = 1; s.t = 14; g.obj.jumped = false;
        for (const [x, z] of [[6, 12], [9, 13], [7.5, 15]]) g.spawn('linesman', 0, x, z);
        say(g, QM, 'Dust on the road. The company sent three rifles on credit. Hold Tab and jump into one. A drill is a bad idea against these.', 'al');
      }
      if (s.probe === 1) { s.t -= dt; if (s.t <= 0 && !s.sent) { s.sent = 1; g.dir.wave(['cantor', 'cantor', 'cantor']); for (const u of g.units) if (u.team === 1 && u.order.type === 'raid') { u.hp *= .6; u.shield *= .5; } say(g, PIM, 'Three Veyl on the road. They sing before they shoot. Don\'t wait for the song to finish.', 'al'); } if (s.sent && !raiders(g)) s.probe = 2; else if (s.sent && !g.soldiers().length) { for (const [x, z] of [[6, 12], [9, 13]]) g.spawn('linesman', 0, x, z); say(g, QM, 'Two more rifles. This is coming out of your pay. Tab into one.', 'al'); } }
      once(g, s, 'l4', s.probe === 2, MO, 'You didn\'t freeze. I owe you a drink. Write it down before I forget.');
    },
    outro: 'You drilled ore, jumped into a rifle and shot three strangers. Moss owes you a drink and has not written it down.',
  }),
  job(2, 1, {
    name: 'Payroll', side: 0, foe: 1, map: 0, diff: 0, dusk: DAY, teaches: 'The build menu, the Bunkhouse, the Depot, Watchposts, raid warnings, grenades, the crew bonus for standing with your squad',
    brief: 'One body can\'t run a yard. Press 2 to open the build menu and stake out a Bunkhouse. Walk up to it and press E to train Linesmen. Every body needs a bed, so build a Depot too. A Depot sinks flat so your own crew can walk over it, and rises into a wall when an enemy comes near. Pim says the Veyl are coming three times today.',
    allow: ['bunkhouse', 'depot', 'watchpost'], units: ['linesman'], raids: false, auto: false,
    objectives: [
      { text: () => 'Build a Bunkhouse (press 2, then click)', done: g => has(g, 'bunkhouse') },
      { text: () => 'Build a Depot', done: g => has(g, 'depot') },
      { text: g => `Train four Linesmen (${Math.min(4, Math.max(own(g, 'linesman'), g.ms.best || 0))}/4)`, done: g => (g.ms.best || 0) >= 4 },
      { text: g => `Hold the road through three raids (${Math.min(3, g.ms.cleared || 0)}/3)`, done: g => g.ms.cleared >= 3 },
    ],
    tick: (g, s, dt) => {
      s.best = Math.max(s.best || 0, own(g, 'linesman'));
      once(g, s, 'l1', has(g, 'bunkhouse'), QM, 'Bunkhouse approved. Cost added to your balance. Noted.');
      once(g, s, 'l2', !!s.go && (s.t ?? 20) < 12, AG, `Stand on the road with your rifles when it lands. Crew within ${LEAD.reach} metres of the body you are in hit ${pct(LEAD.dmg)}% harder and take ${pct(LEAD.guard)}% less.`);
      if (!s.go && (s.best >= 4 || g.time > 300)) { s.go = 1; s.t = 20; say(g, PIM, 'They know we\'re hiring. First raid in twenty seconds. The one in front is Gary. Try not to hit Gary.', 'al'); }
      if (!s.go) return;
      if (s.live) { if (!raiders(g)) { s.live = 0; s.cleared = (s.cleared || 0) + 1; s.t = 45; if (s.cleared === 1) say(g, MO, 'That one was on the house. Put a Watchpost by the road. It shoots, and it doesn\'t ask for pay.'); else if (s.cleared === 2) say(g, PIM, 'Fifteen seconds after this one, they come back with more. Gary looks upset.', 'al'); } return; }
      if ((s.cleared || 0) >= 3) return;
      s.t -= dt; if (s.t <= 0) { const n = s.cleared || 0; s.live = 1; g.dir.wave(n === 0 ? ['cantor', 'cantor', 'cantor'] : n === 1 ? ['cantor', 'cantor', 'cantor', 'lancer', 'lancer'] : ['cantor', 'cantor', 'cantor', 'cantor', 'lancer', 'lancer', 'lancer'], n === 2); }
    },
    outro: 'The road held and the payroll cleared. You run a crew now. Pim has named every raider you shot.',
  }),
  job(3, 1, {
    name: 'Gas Money', side: 0, foe: 1, map: 0, diff: 0, dusk: DAY, teaches: 'Flux vents, the Pump Jack, carrying Flux, the Machine Shop, the Twin Bay, Dustbikes and Kick Start',
    brief: 'Machines cost Flux as well as ore. Flux is a gas that comes out of vents in the ground. Stake a Pump Jack on the vent beside the yard, and Riggers carry Flux from it the way they carry ore. A Machine Shop costs 100 Flux and builds Dustbikes: fast bikes with a flame spout that burns soft bodies. Bolt a Twin Bay onto the Machine Shop (press N at it) and it builds two at once. Veyl Tenders are humming ore out of the north field, with a guard. Drive them off it.',
    allow: ['bunkhouse', 'depot', 'watchpost', 'pumpjack', 'machineshop', 'twinbay'], units: ['linesman', 'dustbike'], raids: false, auto: false, cutIn: ['ironyard'],
    objectives: [
      { text: () => 'Stake a Pump Jack on a Flux vent (press 2)', done: g => has(g, 'pumpjack') },
      { text: g => `Bank 150 Flux (${Math.min(150, Math.floor(g.ms.fluxIn || 0))}/150)`, done: g => (g.ms.fluxIn || 0) >= 150 },
      { text: () => 'Build a Machine Shop', done: g => has(g, 'machineshop') },
      { text: () => 'Bolt a Twin Bay onto the Machine Shop (N)', done: g => has(g, 'twinbay') },
      { text: g => `Train four Dustbikes (${Math.min(4, Math.max(own(g, 'dustbike'), g.ms.bikes || 0))}/4)`, done: g => (g.ms.bikes || 0) >= 4 },
      { text: g => `Drive the Veyl off the north field (${leftNear(g, 'camp', MAP.exp, 30)} still there)`, done: g => !!g.ms.camp && !leftNear(g, 'camp', MAP.exp, 30) },
    ],
    setup: g => { const [x, z] = MAP.exp; outpost(g, them(g), x, z, [], ['tender', 'tender', 'tender', 'tender', 'cantor', 'cantor', 'lancer'], 'camp'); g.ms.camp = 1; hush(g, them(g), 600); },
    tick: (g, s, dt) => {
      fluxIn(g, s); s.bikes = Math.max(s.bikes || 0, own(g, 'dustbike')); s.t0 = (s.t0 || 0) + dt;
      once(g, s, 'l1', s.t0 > 3, AG, 'See the grey plume by the fence? That\'s a Flux vent. Put a Pump Jack on it and the Riggers will haul the gas in by the can.');
      once(g, s, 'l2', has(g, 'pumpjack'), QM, 'Flux is billed separately from ore. Two balances now, Nineteen. Noted twice.');
      once(g, s, 'l3', own(g, 'dustbike') > 0, MO, 'Two to one the first bike tips over on the first corner. Press T in one for Kick Start: it goes faster for a couple of seconds.');
      once(g, s, 'l4', !!s.camp && leftNear(g, 'camp', MAP.exp, 30) < 4, PIM, 'The Tenders are running. Gary\'s cousin is down there. I can tell by the hat.', 'al');
      // From seven minutes in, a raid every two and a half minutes, one Cantor bigger each time.
      if (s.t0 > 420 && s.t0 > (s.w || 0)) { const n = Math.round((s.t0 - 420) / 150); s.w = s.t0 + 150; g.dir.wave([...Array(3 + n).fill('cantor'), 'lancer']); }
    },
    outro: 'The north field is the yard\'s, and the Flux comes in by the can. The Quartermaster now sends two bills.',
  }),
  job(4, 1, {
    name: 'Tools of the Trade', side: 0, foe: 1, map: 0, diff: 0, dusk: NIGHT, teaches: 'The Lab Bay add-on, Breachers, the Assay Office, Patches and Painkiller, Infantry Guns and research levels, squad plans',
    brief: 'Rifles alone won\'t break the Veyl gate. Bolt a Lab Bay onto a Bunkhouse (press M at it) and that Bunkhouse can train Breachers, who carry shields and do extra damage to plated bodies. Build an Assay Office and the Bunkhouse can train Patches, who heal; a Patch can also press T to give one body a Painkiller. The Assay Office sells Infantry Guns. When the squad pitches a plan, press Z to say yes.',
    allow: ['bunkhouse', 'depot', 'watchpost', 'pumpjack', 'machineshop', 'twinbay', 'labbay', 'assay'], units: ['linesman', 'dustbike', 'breacher', 'patch'], raids: true, auto: false,
    objectives: [
      { text: () => 'Bolt a Lab Bay onto a Bunkhouse (M at the Bunkhouse)', done: g => has(g, 'labbay') },
      { text: g => `Train three Breachers (${Math.min(3, Math.max(own(g, 'breacher'), g.ms.br || 0))}/3)`, done: g => (g.ms.br || 0) >= 3 },
      { text: () => 'Build an Assay Office and buy Infantry Guns 1', done: g => !!g.upOf(me(g)).dmg },
      { text: () => 'Train a Patch', done: g => (g.ms.pat || 0) > 0 },
      { text: () => 'Say yes to a squad plan (Z)', done: g => g.obj.answered },
      { text: () => 'Break the Reed Gate', done: g => !g.gate() },
    ],
    tick: (g, s, dt) => {
      once(g, s, 'lv', !!g.upOf(me(g)).dmg, QM, 'Infantry Guns 1 purchased. Guns and Plate each come in three levels. Each level costs more than the last and needs the one before it. Level two also needs a Signal Mast. Noted.');
      s.t0 = (s.t0 || 0) + dt; s.br = Math.max(s.br || 0, own(g, 'breacher')); s.pat = Math.max(s.pat || 0, own(g, 'patch'));
      once(g, s, 'l1', has(g, 'labbay'), QM, 'Lab Bay bolted on. Fifty ore and twenty-five Flux for a shed with test benches in it. Noted.');
      once(g, s, 'l2', own(g, 'breacher') > 0, AG, 'Shield goes in front. Patch goes behind the shield. You go where I tell you.');
      once(g, s, 'l3', s.t0 > 70, MO, 'The Reed Gate is where their reinforcements come from. The yard has never broken it. Four to one you don\'t either.');
      once(g, s, 'l4', !g.gate(), PIM, 'Gate\'s down! Gary is going to be furious.');
    },
    target: g => g.gate(),
    outro: 'The gate is down, and Veyl reinforcements have to walk now. Moss wants to bring the heavy gear next time.',
  }),
  job(5, 1, {
    name: 'Night Shift', side: 0, foe: 1, map: 20, diff: 0, dusk: .7, teaches: 'A second Headframe on a far field, the Bastion Head, Riggers repairing, seams growing back',
    brief: 'Large map, at night. The yard\'s seams are running low, so stake a second Headframe on a far ore field and keep it standing until morning. Stand at the new Headframe and press L to refit it into a Bastion Head: thicker walls and a gun on the roof. A Dugout seats four Linesmen, who shoot out of it. Riggers repair anything they stand next to. Pim is keeping an eye on the empty seam by the yard.',
    allow: [...IRON_T1, 'machineshop', 'twinbay', 'labbay', 'assay'], units: ['linesman', 'dustbike', 'breacher', 'patch'], raids: true, auto: false,
    objectives: [
      { text: g => `Stake a second Headframe on a far field (${Math.min(2, g.hqs(me(g)).length)}/2)`, done: g => !!farHq(g) },
      { text: () => 'Refit the far Headframe into a Bastion Head (L at the Headframe)', done: g => farHq(g)?.kind === 'bastion' },
      { text: g => g.ms.post ? `Keep the far base standing until sunrise (${mmss(300 - (g.ms.hold || 0))})` : 'Keep the far base standing until sunrise', done: g => (g.ms.hold || 0) >= 300 },
    ],
    setup: g => { const n = g.ores[0]; if (n) n.amount = 0; },
    tick: (g, s, dt) => {
      const far = farHq(g);
      if (far && far.kind === 'bastion') { s.post = 1; s.farId = far.id; }
      once(g, s, 'l1', !!far, QM, 'Expansion approved. The Charter thanks you for your unpaid overtime.');
      if (s.post) { held(s, 'hold', dt, !!far); if (!far || !far.alive) s.lose = 1; }
      once(g, s, 'l2', !!far && far.hp < far.maxHp * .7, AG, 'You built it, you fix it. Put a Rigger next to it and it gets repaired. That\'s the whole management course.', 'al');
      if (s.post && !s.pushed) { s.pushed = 1; const fx = far!.pos.x, fz = far!.pos.z; s.fx = fx; s.fz = fz; }
      if (s.post && (s.hold || 0) > 60 && !s.w1) { s.w1 = 1; send(g, them(g), ['cantor', 'cantor', 'cantor', 'lancer', 'lancer'], 'w', [s.fx, s.fz]); say(g, PIM, 'Veyl heading for the new Headframe. Five of them.', 'al'); }
      if (s.post && (s.hold || 0) > 180 && !s.w2) { s.w2 = 1; send(g, them(g), ['cantor', 'cantor', 'cantor', 'cantor', 'lancer', 'lancer', 'lancer'], 'w', [s.fx, s.fz]); say(g, PIM, 'Seven more on the way to the far field.', 'al'); }
      // The seam that ran dry comes back overnight, and two Tenders are kneeling at it.
      s.t0 = (s.t0 || 0) + dt;
      if (s.t0 > 150 && !s.tend) { s.tend = 1; const n = g.ores[0]; if (n) { const us = [0, 1].map(i => { const u = g.spawn('tender', them(g), n.pos.x + 3 + i * 2, n.pos.z + 3); u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; return u; }); track(g, 'tend', us); } say(g, PIM, 'There are two Veyl at the empty seam by the yard. They\'re kneeling. They\'re humming at it.', 'al'); }
      if (s.tend === 1 && s.t0 > 190) { s.tend = 2; const n = g.ores[0]; if (left(g, 'tend') === 2 && n) { n.amount = Math.round(n.max * .35); g.oreCheck(n); say(g, PIM, 'They left. The seam is a third full again. Why are they putting it back?'); s.spared = 1; } else say(g, PIM, 'Somebody shot them. The seam is still empty.'); }
      once(g, s, 'l3', s.tend === 2 && !!s.spared, QM, 'Seam restored. Recorded as geological settling. Noted.');
    },
    fail: g => g.ms.post ? 'The Bastion Head on the far field was knocked down before sunrise.' : 'The Headframe is scrap. The Charter will be billing your next of kin.',
    outro: 'The far Bastion Head made it to morning. A seam you drilled dry is a third full again, and the Quartermaster has logged it as geological settling.',
  }),
  job(6, 1, {
    name: 'Core Sample', side: 0, foe: 1, map: 1, diff: 0, dusk: DAY, teaches: 'High ground and ramps, Survey Beacons, the Signal Mast, Longshots, how far each gun reaches when you fire it yourself',
    brief: 'Switchback Canyon. The Assay Office wants a core from the seam on top of the ledge over the canyon road. Veyl Lancers hold the ledge. A body below a cliff cannot see what stands on top of it, but the Lancers up there can see you. Walk up the ramp, or stand a body on a Survey Beacon to see up onto the ledges near it. A Signal Mast lets the Bunkhouse train Longshots, who shoot a long way. Clear the ledge, then get a Rigger up there and drill for twenty seconds.',
    allow: [...IRON_T1, 'machineshop', 'twinbay', 'labbay', 'assay', 'mast'], units: ['linesman', 'dustbike', 'breacher', 'patch', 'longshot'], raids: true, auto: false,
    objectives: [
      { text: () => 'Build a Signal Mast (it needs an Assay Office)', done: g => has(g, 'mast') },
      { text: g => `Train two Longshots (${Math.min(2, Math.max(own(g, 'longshot'), g.ms.ls || 0))}/2)`, done: g => (g.ms.ls || 0) >= 2 },
      { text: g => `Clear the Lancers off the ledge (${left(g, 'ledge')} left)`, done: g => !!g.ms.ledge && !left(g, 'ledge') },
      { text: g => g.ms.at ? `Drill a core on the ledge (${Math.min(20, Math.floor(g.ms.core || 0))}/20 s)` : 'Get a Rigger up the ramp onto the ledge', done: g => (g.ms.core || 0) >= 20 },
      { text: () => 'Carry the core back to the Headframe', done: g => g.ms.home === 1 },
    ],
    setup: g => { const [x, z] = LEDGE; outpost(g, them(g), x, z, [], ['lancer', 'lancer', 'lancer', 'lancer', 'lancer', 'cantor'], 'ledge'); g.ms.ledge = 1; },
    tick: (g, s, dt) => {
      s.ls = Math.max(s.ls || 0, own(g, 'longshot'));
      const [lx, lz] = LEDGE, b = body(g), up = (u: Unit | null) => near(u, lx, lz, 8) && TR.h(u!.pos.x, u!.pos.z) > 2;
      const rig = b && b.kind === 'rigger' && up(b) ? b : g.own('rigger').find(u => up(u)) || null;
      if (rig && !left(g, 'ledge')) s.at = 1;
      if (s.at && (s.core || 0) < 20) held(s, 'core', dt, !!rig);
      once(g, s, 'l0', s.t0 === undefined, AG, 'The ledge is three and a half metres up. From the road you\'re shooting at a cliff. Go round by the ramp.');
      s.t0 = (s.t0 || 0) + dt;
      once(g, s, 'l0b', s.t0 > 25, AG, `A Linesman rifle you fire yourself hits at full strength out to ${REACH.linesman[0]} metres and does nothing past ${REACH.linesman[1]}. A Longshot is full to ${REACH.longshot[0]} and reaches ${REACH.longshot[1]}. Get close, or bring Longshots.`);
      once(g, s, 'l1', own(g, 'longshot') > 0, MO, 'A Longshot on a Beacon sees the whole ledge. Five to one you still miss.');
      once(g, s, 'l2', !!s.at, QM, 'Core sample approved. Please don\'t die holding company equipment.');
      once(g, s, 'l3', (s.core || 0) >= 20, AG, 'Bring it home. I want to cut it open myself.');
      if ((s.core || 0) >= 20 && near(b, 0, 0, 14)) s.home = 1;
    },
    outro: 'The core has rings in it, one inside the next, like a tree trunk. Aggie looks at it for a long time and doesn\'t say anything.',
    cutOut: ['rings'],
  }),
  job(7, 1, {
    name: 'Cold Furnace', side: 0, foe: 1, map: 9, diff: 0, teaches: 'Ground nobody walks on: lava channels, and the bridges and causeways over them as choke points; the Dugout, and calling crew into it (N)',
    brief: 'The Slagworks. The Charter built this smelter to melt Tithe ore into ingots, and shut it the year it opened. Two channels of lava cross the works, and nobody can walk on lava. The only ways over are iron bridges where a channel is narrow and slag causeways where it is wide, and the Veyl have to use them too. A Dugout seats four Linesmen, who shoot out of it from under a roof. Dig one in at each of the three crossings nearest the yard, then stand at one and press N to call your crew in. Then get a Rigger to the cold blast furnace in the middle of the works and drill the plug out of its tap hole. Aggie wants to see what is inside.',
    allow: [...IRON_T1, 'machineshop', 'twinbay', 'labbay', 'assay', 'mast'], units: ['linesman', 'dustbike', 'breacher', 'patch', 'longshot'], raids: false, auto: false, cutOut: ['lastmelt'],
    objectives: [
      { text: g => `Dig a Dugout in at each of the three crossings nearest the yard (${dugWays(g)}/${nearWays(g).length})`, done: g => nearWays(g).length > 0 && dugWays(g) >= nearWays(g).length },
      { text: () => 'Call four of your crew into a Dugout (N at the Dugout)', done: g => g.ownB('dugout', true, me(g)).some(b => usedOf(b) >= 4) },
      { text: g => `Hold the crossings through three Veyl attacks (${Math.min(3, g.ms.held || 0)}/3)`, done: g => (g.ms.held || 0) >= 3 },
      { text: g => g.ms.at ? `Drill the plug out of the tap hole (${Math.min(20, Math.floor(g.ms.plug || 0))}/20 s)` : 'Get a Rigger to the blast furnace in the middle of the works', done: g => (g.ms.plug || 0) >= 20 },
    ],
    setup: g => { hush(g, them(g)); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; const ways = nearWays(g), far = lavaCrossings(g).far, f = furnace(g), b = body(g);
      const dugs = dugWays(g), full = g.ownB('dugout', true, me(g)).some(d => usedOf(d) >= 4);
      // Three attacks, each over a different crossing: a bridge, the causeway on the road, the other bridge. The next one comes 40 s after the
      // last is wiped out. One still alive after two and a half minutes gets more Veyl behind it, so a yard that does nothing is overrun.
      const order = [1, 0, 2].filter(i => i < ways.length), n = s.held || 0;
      if (!s.live && n < 3 && order.length && s.t0 > (s.next ?? 200) && (n > 0 || dugs > 0 || s.t0 > 200)) {
        const w = ways[order[n % order.length]], fw = far.slice().sort((p, q) => Math.hypot(p[0] - w[0], p[1] - w[1]) - Math.hypot(q[0] - w[0], q[1] - w[1]))[0];
        s.live = 1; s.sentT = s.t0; s.via = order[n % order.length];
        sendOver(g, them(g), [...Array(4 + n).fill('cantor'), 'lancer', ...(n ? ['lancer'] : [])] as Kind[], 'w' + n, fw ? [fw, w] : [w]);
        say(g, PIM, n === 0 ? `Five Veyl heading for ${wayName(w)}. Gary isn't with them. I checked.` : n === 1 ? `Seven this time, going for ${wayName(w)}.` : `Eight going for ${wayName(w)}. It's the last way over they haven't tried.`, 'al');
      }
      if (s.live && !left(g, 'w' + n)) { s.live = 0; s.held = n + 1; s.next = s.t0 + 40; }
      if (s.live && s.t0 > s.sentT + 150) { s.sentT = s.t0; const w = ways[s.via]; sendOver(g, them(g), ['cantor', 'cantor', 'cantor', 'lancer'], 'w' + n, [w]); once(g, s, 'l9', true, PIM, 'There are still Veyl on our side of the lava, and more are coming over behind them.', 'al'); }
      // The plug: a Rigger stood at the furnace's wall drills it out in twenty seconds.
      const rig = b && b.kind === 'rigger' && near(b, f.x, f.z, f.r + 6) ? b : g.own('rigger', me(g)).find(u => near(u, f.x, f.z, f.r + 6)) || null;
      if (rig) s.at = 1; if (s.at && (s.plug || 0) < 20) held(s, 'plug', dt, !!rig);
      once(g, s, 'l1', s.t0 > 3, AG, 'Nobody walks on lava. Not you and not the Veyl. They have to come over the bridges and the causeways, so that is where you stand.');
      once(g, s, 'l2', s.t0 > 16, QM, 'The Slagworks is a closed site. A closed site has no safety budget. Noted.');
      once(g, s, 'l3', s.t0 > 40, MO, 'Four to one you step in the lava before the shift is out. Please don\'t make me win.');
      once(g, s, 'l4', dugs > 0, QM, 'Dugout dug. One hundred ore for a hole with a roof on it. Noted.');
      once(g, s, 'l5', full, MO, 'Four of them in a hole. Two to one the Veyl just walk round it.');
      if (s.l5 && !s.l5t) s.l5t = s.t0; once(g, s, 'l6', !!s.l5t && s.t0 > s.l5t + 5, AG, 'They can\'t walk round it. That\'s what the lava is for.');
      once(g, s, 'l7', !!s.at, AG, 'That\'s the furnace. The plug is in the tap hole at the bottom. Drill it out.');
      once(g, s, 'l8', (s.plug || 0) >= 20, AG, 'Plug\'s out. Everybody stand back from the tap hole.', 'al');
    },
    fail: 'The Headframe is scrap. The Veyl came over the lava and nobody was at the crossings.',
    outro: 'The crossings held and the plug is out of the tap hole. Aggie has sent everyone else back to the yard so she can look into the furnace on her own.',
  }),
  job(8, 1, {
    name: 'Heavy Metal', side: 0, foe: 1, map: 9, diff: 0, teaches: 'Tier three: the Foundry and the Gantry; a Lab Bay on the Machine Shop for the Pile Driver and its anchor; wrecking the map',
    brief: 'Back at the Slagworks. The Foundry builds the Gantry, a walking crane with two cannons. With a Lab Bay on the Machine Shop you can also build a Pile Driver: press C in it to anchor, and once its stakes are down it shells anything 13 to 30 metres away. Everything on this map can be broken. Head office wants the steel in the old works, so knock down the hot blast stoves, the three towers across the road from the furnace, and the Quartermaster will book them as scrap. Then shell a Brood Pit from out of its guards\' reach and cave it in.',
    allow: IRON_T3, units: ['linesman', 'dustbike', 'breacher', 'patch', 'longshot', 'gantry', 'piledriver'], raids: true, auto: false,
    objectives: [
      { text: () => 'Build a Foundry', done: g => has(g, 'foundry') },
      { text: () => 'Field a Gantry walker', done: g => (g.ms.gantry || 0) > 0 },
      { text: g => `Knock down the hot blast stoves (${stovesLeft(g)}% standing)`, done: g => !propUp(g, 'Hot blast stoves') },
      { text: () => 'Anchor a Pile Driver within 30 m of a Brood Pit (C in the Pile Driver)', done: g => g.ms.anch === 1 },
      { text: g => `Cave in a Brood Pit (${2 - g.pits().length}/1)`, done: g => g.pits().length < 2 },
    ],
    // In a skirmish the stoves take 16000 to bring down. Here they take 2400, about what the arch on Needle's Eye took when this job was there.
    setup: g => { for (const q of g.props) if (q.alive && q.name === 'Hot blast stoves') { q.maxHp = q.hp = 2400; } },
    tick: (g, s) => {
      if (!s.gantry && own(g, 'gantry')) { s.gantry = 1; g.dir.wave(['warden', 'cantor', 'cantor', 'cantor', 'cantor']); say(g, MO, 'I want it noted that I love her. Also, a Warden column is coming over the causeway on the furnace road.'); }
      if (!s.anch && g.own('piledriverset' as Kind).some(u => g.pits().some(p => Math.hypot(p.pos.x - u.pos.x, p.pos.z - u.pos.z) < 31))) s.anch = 1;
      once(g, s, 'l1', !propUp(g, 'Hot blast stoves'), QM, 'Hot blast stoves recovered as scrap. Credited to head office, not to you. Noted.');
      once(g, s, 'l2', !!s.anch, AG, 'Stakes are down. Now it can\'t move, so somebody stand in front of it.');
    },
    target: g => g.pits().length > 1 ? g.pits()[0] : null,
    outro: 'Three stoves, a Brood Pit and a Warden, all flat. Moss is taking bets on what the Gantry can step on next.',
  }),
  job(9, 1, {
    name: 'Ground Rules', side: 0, foe: 1, map: 2, diff: 1, dusk: DUSK, teaches: 'Sappers: Shaft Mines (C) and Satchels (T)',
    brief: 'Glass Flats, at dusk. Every evening a Warden walks the west causeway with a Cantor guard and flattens whatever the survey crew left out. A Sapper digs Shaft Mines: press C and the mine goes into the ground where you look, unseen, and blows up the first enemy that steps near it. Dig four on the causeway, halfway between the yard and the Veyl, before the column comes. Then press T at the Reed Gate to plant a Satchel on it.',
    allow: [...IRON_T1, 'machineshop', 'twinbay', 'labbay', 'assay'], units: ['linesman', 'dustbike', 'breacher', 'patch', 'sapper'], raids: false, auto: false,
    objectives: [
      { text: g => `Train two Sappers (${Math.min(2, Math.max(own(g, 'sapper'), g.ms.sap || 0))}/2)`, done: g => (g.ms.sap || 0) >= 2 },
      { text: g => `Dig Shaft Mines on the causeway, halfway to the Veyl (${Math.min(4, mines(g))}/4)`, done: g => mines(g) >= 4 },
      { text: g => g.ms.col ? `Stop the Warden column (${left(g, 'col')} left)` : 'Stop the Warden column', done: g => g.ms.col === 2 },
      { text: () => 'Blow up the Reed Gate', done: g => !g.gate() },
    ],
    setup: g => { hush(g, them(g), 900); },
    tick: (g, s, dt) => {
      s.sap = Math.max(s.sap || 0, own(g, 'sapper')); s.t0 = (s.t0 || 0) + dt;
      once(g, s, 'l1', s.t0 > 3, AG, 'Halfway down, the causeway is twenty metres wide. Mines there, and the Warden has to walk over them.');
      once(g, s, 'l2', own(g, 'sapper') > 0, MO, 'Sappers get paid by the hole. Don\'t stand near one when it counts.');
      if (!s.col && (mines(g) >= 4 || s.t0 > 480)) { s.col = 1; send(g, them(g), ['warden', 'cantor', 'cantor', 'cantor', 'cantor', 'lancer', 'lancer'], 'col'); say(g, PIM, 'Warden on the causeway. It\'s walking straight down the middle. They always do.', 'al'); }
      if (s.col === 1 && !left(g, 'col')) s.col = 2;
      once(g, s, 'l3', s.col === 2, QM, 'Causeway cleared. The Sappers have billed for the holes. Noted.');
      once(g, s, 'l4', !g.gate(), PIM, 'That was the Satchel? I felt it in my teeth.', 'al');
    },
    target: g => g.gate(),
    outro: 'The causeway is quiet and the Reed Gate is a crater. The survey crew can leave its gear out overnight.',
  }),
  job(10, 1, {
    name: 'Lamps', side: 0, foe: 1, map: 0, diff: 1, dusk: NIGHT, teaches: 'Unseen bodies and detectors: the Flak Tower and the Spotlight',
    brief: 'Riggers on the north field are being cut down at night, and nobody has seen who does it. The Veyl have bodies you cannot see. Nobody can aim at an unseen body until a detector is near it: a Flak Tower sees unseen bodies within 11 metres, and the Spotlight research at the Assay Office lets every Watchpost do the same. Light up the north field and kill what comes for the Riggers.',
    allow: [...IRON_T1, 'machineshop', 'twinbay', 'labbay', 'assay', 'flaktower'], units: ['linesman', 'dustbike', 'breacher', 'patch', 'sapper'], raids: false, auto: false,
    objectives: [
      { text: () => 'Put a detector on the north field: a Flak Tower, or a Watchpost with Spotlight', done: g => g.ms.lit === 1 },
      { text: g => `Kill the unseen Veyl (${Math.min(8, g.ms.cut || 0)}/8)`, done: g => (g.ms.cut || 0) >= 8 },
      { text: g => `Get six Riggers working the north field under the lamp (${Math.min(6, g.ms.rig || 0)}/6)`, done: g => g.ms.lit === 1 && (g.ms.rig || 0) >= 6 },
    ],
    setup: g => { hush(g, them(g), 1e9); },
    tick: (g, s, dt) => {
      const [fx, fz] = MAP.exp; s.t0 = (s.t0 || 0) + dt;
      if (!s.lit && (g.ownB('flaktower', true, me(g)).some(b => near(b, fx, fz, 26)) || (!!g.upOf(me(g)).spotlight && g.ownB('watchpost', true, me(g)).some(b => near(b, fx, fz, 26))))) s.lit = 1;
      s.rig = g.own('rigger', me(g)).filter(u => near(u, fx, fz, 20)).length;
      // Every forty seconds, two unseen Veyl come for the Riggers on the north field. With no detector out there by five minutes in, they
      // start coming for the yard instead, one more every two minutes. Once a detector stands on the field, twelve more come and that is the last.
      s.nt = (s.nt ?? 30) - dt;
      if (s.lit && s.cap === undefined) s.cap = (s.sent || 0) + 12;
      if (s.nt <= 0 && (s.cap === undefined || (s.sent || 0) < s.cap)) { s.nt = 40; const yard = !s.lit && s.t0 > 300, n = s.lit ? 3 : yard ? 3 + Math.floor((s.t0 - 300) / 120) : 2; s.sent = (s.sent || 0) + n; for (const u of send(g, them(g), Array(n).fill(vk('mute', 'cantor')), 'ghost', yard ? [0, 0] : [fx, fz])) hide(u); once(g, s, 'l5', yard, PIM, 'Riggers at the fence are going down now, and I still can\'t see who\'s doing it.', 'al'); }
      s.cut = (s.sent || 0) - left(g, 'ghost');
      once(g, s, 'l1', (s.sent || 0) > 0 && s.t0 > 40, PIM, 'Another Rigger down at the north field. There\'s nobody there. There\'s nobody on any camera.', 'al');
      once(g, s, 'l2', !!s.l1 && s.t0 > 50, AG, 'There\'s somebody there. You just can\'t see them. Get a lamp on that field.');
      once(g, s, 'l3', !!s.lit, MO, 'Lamp\'s on. Near it they show up as a see-through shimmer. Shoot the shimmer.');
      once(g, s, 'l4', (s.cut || 0) >= 8, QM, 'Rigger losses this quarter: within forecast. Noted.');
    },
    outro: 'The unseen Veyl that cut down the Riggers are dead, and the north field has lamps on it all night. Pim has started sleeping with the light on.',
  }),
  job(11, 1, {
    name: 'Air Freight', side: 0, foe: 1, map: 20, diff: 1, dusk: DAY, teaches: 'The Hangar, the Hopper (carries eight beds of crew), islands only fliers reach, flying in first person',
    brief: 'Large map. The rings in the core run deeper under the island of rock south of the canyon, and no road or ramp goes up there. A Hangar builds Hoppers, which fly and carry eight beds of crew. Jump into the Hopper, fly it down beside a Rigger and some Linesmen and press the right mouse button to load them. Land on the island and press it again to let them out. The Rigger drills for twenty seconds, and then the Hopper flies it home.',
    allow: [...IRON_T3, 'hangar'], units: ['linesman', 'dustbike', 'breacher', 'patch', 'longshot', 'sapper', 'gantry', 'piledriver', 'hopper'], raids: true, auto: false,
    objectives: [
      { text: () => 'Build a Hangar (it needs a Machine Shop)', done: g => has(g, 'hangar') },
      { text: () => 'Train a Hopper', done: g => (g.ms.hop || 0) > 0 },
      { text: () => 'Land a Rigger on the island', done: g => (g.ms.isle || 0) > 0 },
      { text: g => `Drill a core on the island (${Math.min(20, Math.floor(g.ms.core || 0))}/20 s)`, done: g => (g.ms.core || 0) >= 20 },
      { text: () => 'Fly the Rigger back to the Headframe', done: g => g.ms.home === 1 },
    ],
    setup: g => { const [x, z] = ISLE; outpost(g, them(g), x, z, [], ['lancer', 'lancer', 'cantor', 'cantor'], 'isle'); },
    tick: (g, s, dt) => {
      s.hop = Math.max(s.hop || 0, own(g, 'hopper')); s.t0 = (s.t0 || 0) + dt; const [ix, iz] = ISLE;
      const on = g.own('rigger', me(g)).filter(u => !u.inside && near(u, ix, iz, 16));
      if (on.length) { s.isle = 1; if (!s.rid) s.rid = on[0].id; }
      if (s.isle && (s.core || 0) < 20) held(s, 'core', dt, on.length > 0);
      if ((s.core || 0) >= 20 && g.own('rigger', me(g)).some(u => u.id === s.rid && !u.inside && near(u, 0, 0, 16))) s.home = 1;
      once(g, s, 'l1', s.hop > 0, QM, 'Hopper on the books. Eight seats, no refunds. Noted.');
      once(g, s, 'l2', !!s.isle, AG, 'Lancers on the island. Get the rifles out first and the Rigger out last.');
      once(g, s, 'l3', (s.core || 0) >= 20, AG, 'Same rings. Deeper. Bring it home.');
      once(g, s, 'l4', !!s.l3 && s.t0 > 1, MO, 'Even money the Rigger asks to walk back next time.');
    },
    outro: 'The island core has the same rings, closer together. Aggie has started keeping the cores in her own locker.',
  }),
  job(12, 1, {
    name: 'Off the Books', side: 0, foe: 1, map: 2, diff: 1, dusk: NIGHT, teaches: 'Running the yard with no Quartermaster, the command view (N), control groups (Ctrl and a number), the Survey Rig and Haul Drones',
    brief: 'Glass Flats, at night. The Quartermaster has switched itself off to re-forecast, so nothing gets built unless you build it. Press N to lift out of your body into the command view, where you can see the whole yard and give orders from above. Drag a box round fighters and press Ctrl and a number to make a control group; press the number again to pick them. Refit a Headframe into a Survey Rig (J at the Headframe) to call down Haul Drones (P), then keep three bases standing while the raids get bigger.',
    allow: IRON_T3.concat(['hangar']), units: IRON_UNITS.filter(k => k !== 'claimbarge' && k !== 'gadfly' && k !== 'surveyor' && k !== 'flakkite'), raids: true, auto: false, lockAuto: true,
    objectives: [
      { text: () => 'Lift into the command view (N)', done: g => g.ms.lift === 1 },
      { text: () => 'Make a control group (Ctrl and a number key)', done: g => g.ms.grp === 1 },
      { text: () => 'Refit a Headframe into a Survey Rig and call down a Haul Drone (P)', done: g => (g.ms.drone || 0) > 0 },
      { text: g => `Run three bases (${Math.min(3, g.hqs(me(g)).length)}/3)`, done: g => (g.ms.three || 0) > 0 },
      { text: g => g.ms.three ? `Keep three bases standing (${mmss(480 - (g.ms.hold || 0))})` : 'Keep three bases standing for eight minutes', done: g => (g.ms.hold || 0) >= 480 },
    ],
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; const c = (g as any).cmd;
      if (c && c.on) s.lift = 1;
      if (c && c.groups && c.groups.some((G: any) => G.us.some((u: Unit) => u.alive) || (G.b && G.b.alive))) s.grp = 1;
      s.drone = Math.max(s.drone || 0, nU(g, 'hauldrone' as Kind));
      once(g, s, 'l1', s.t0 > 2, QM, 'I will be re-forecasting for this job. Try not to touch anything expensive.');
      const n = g.hqs(me(g)).length; if (n >= 3) s.three = 1;
      if (s.three) held(s, 'hold', dt, n >= 3);
      if (s.three && !s.raise && s.t0 > 60) { s.raise = 1; g.dir.raidIn = Math.min(g.dir.raidIn, 40); }
      once(g, s, 'l2', !!s.lift, AG, 'From up there you can see where the raid is going before it gets there. Use it.');
      once(g, s, 'l3', (s.drone || 0) > 0, QM, 'Haul Drone dispatched. It is rented by the minute and it will leave on time. Noted.');
      once(g, s, 'l4', s.t0 > 90, AL, 'Further to your previous message: quota remains outstanding. Please clear the Switchback outpost at your earliest convenience. Kind regards.', 'al');
      once(g, s, 'l5', !!s.l4 && s.t0 > 120, AG, 'That was sent forty minutes ago. Nobody upstairs is coming to help. Now we have it in writing.');
    },
    outro: 'Three bases stood all night with nobody but you building. Head office wants the Switchback outpost cleared by the end of the week.',
    cutOut: ['queue'],
  }),
  job(13, 1, {
    name: 'Desk Job', side: 0, foe: 1, map: 0, diff: 0, dusk: DAY, teaches: 'Orders from the command view: staking a building from above (B), rally points (R), orders in a row (Shift), patrols (P), the idle Rigger and whole army keys (F1, F2). Then the crew bonus for coming back down',
    brief: 'Head office read last night\'s report and made you Acting Shift Supervisor for one shift. The pay is the same. A supervisor gives orders from the command view (N). Up there: click a Rigger, press B, pick the Bunkhouse and click the ground to stake it. Click the Bunkhouse, press R and click the road: every Linesman it trains will walk to that spot by itself. Hold Shift while you give orders and a body does them one after the other. Press P and click, and the picked bodies walk to that spot and back until told otherwise. F1 picks a Rigger with nothing to do. F2 picks every fighter. Then press N to come back down, and knock down a Veyl building with your crew round you.',
    allow: IRON_T3, units: ['linesman', 'dustbike', 'breacher', 'patch', 'sapper', 'longshot', 'gantry', 'piledriver'], raids: true, auto: false, lockAuto: true, cutIn: ['promotion'],
    objectives: [
      { text: () => `From the command view (N), stake a Bunkhouse: click a Rigger, press ${keyText(ck('build'))}`, done: g => g.ms.staked === 1 },
      { text: () => `Give a building a rally point: click it, press ${keyText(ck('rally'))}, click the ground`, done: g => g.ms.rally === 1 },
      { text: () => 'Hold Shift and give one body two orders in a row', done: g => g.ms.row === 1 },
      { text: () => `Send fighters on patrol: pick them, press ${keyText(ck('patrol'))}, click the ground`, done: g => g.ms.patrol === 1 },
      { text: g => `Come down (N) and knock down a Veyl building with three of your crew within ${LEAD.reach} m of you (${Math.min(3, g.ms.led || 0)}/3 with you now)`, done: g => g.ms.front === 1 },
    ],
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; const c = (g as any).cmd, up = !!(c && c.on);
      const bunks = g.ownB('bunkhouse', false, me(g)).length; if (up && s.bunks !== undefined && bunks > s.bunks) s.staked = 1; s.bunks = bunks;
      if (c && c.rally && c.rally.size) s.rally = 1;
      if (c && c.queue && [...c.queue.values()].some((q: unknown[]) => q.length > 0)) s.row = 1;
      if (c && c.cur && [...c.cur.values()].some((st: { k: string }) => st.k === 'p')) s.patrol = 1;
      // A Veyl building that falls while the player is on the ground with three crew in reach counts. One that falls any other way does not.
      s.led = up ? 0 : ledNow(g); const foeB = g.ownB(undefined, false, them(g)).length;
      if (s.foeB !== undefined && foeB < s.foeB) { if (s.led >= 3) s.front = 1; else once(g, s, 'l6', true, AG, up ? 'That one fell while you were in the chair. It doesn\'t count. Come down and do the next one yourself.' : 'You were on your own for that one. Bring three of them with you next time.'); }
      s.foeB = foeB;
      once(g, s, 'l1', s.t0 > 3, QM, 'Congratulations, Acting Shift Supervisor. A chair has been issued. Chair rental has been added to your balance. Noted.');
      once(g, s, 'l2', up, MO, 'Ten to one you never come back down. Supervisors don\'t.');
      once(g, s, 'l3', !!s.rally, AG, 'Now they walk to the road without being told. That\'s most of the job.');
      once(g, s, 'l4', !!s.row, PIM, 'It went to the first spot and then the second, and you only told it once. I have to tell Moss everything three times.');
      once(g, s, 'l5', !!s.patrol && !!s.row && !!s.rally && !!s.staked, AG, `That\'s the desk part. Now come down. They hit ${pct(LEAD.dmg)}% harder and take ${pct(LEAD.guard)}% less with you stood next to them. I timed it.`);
      once(g, s, 'l7', !!s.front, MO, 'You came down. That\'s another bet I\'ve lost. I\'m starting to think it\'s me.');
    },
    target: g => g.buildings.find(b => b.alive && b.kind === 'thornspire') || null,
    outro: 'You ran the yard from a chair, and then you knocked a building down on foot. Head office withdrew the promotion at the end of the shift. They did not withdraw the chair rental.',
  }),
  job(14, 1, {
    name: 'Lost Property', side: 0, foe: 1, map: 431, diff: 0, dusk: .3, plan: 1, teaches: 'The biggest maps, where nobody is told where the enemy is: the scout order (H), the full map (M), what your scouts have on record, reading the enemy\'s build plan, answering an early rush, crawling a building on skids (K)',
    brief: 'This is the biggest map, and the Charter\'s chart of it is wrong. A Veyl camp out here has been feeding the raids on the yard. Five roads leave the yard and four of them go nowhere. Press H and your fastest idle body runs down a road nobody has tried. Press M for the full map: it shows only what your crew has seen. A Veyl building a scout has seen stays on the map, and the pause screen lists them and says what they mean. Two Brood Pits and no towers means the Veyl are spending everything on an early attack, so put a Watchpost and a Dugout on the road before it lands. A Bunkhouse can pack onto skids and crawl: stand at it, look where it should go and press K. Then break their Choir Stone.',
    allow: IRON_T3.concat(['hangar']), units: IRON_UNITS.filter(k => k !== 'claimbarge' && k !== 'gadfly' && k !== 'surveyor' && k !== 'flakkite'), raids: false, auto: true, cutIn: ['gridref'],
    objectives: [
      { text: () => 'Open the full map (M)', done: g => g.ms.map === 1 },
      { text: () => 'Send a scout down a road (H)', done: g => g.ms.sent === 1 },
      { text: () => 'Find the Veyl camp', done: g => g.intel.knows(me(g)) },
      { text: g => `Get both Brood Pits on record (${Math.min(2, onRecord(g, k => k === 'broodpit'))}/2)`, done: g => onRecord(g, k => k === 'broodpit') >= 2 },
      { text: g => g.ms.rush ? `Hold the yard against the rush (${left(g, 'rush')} left)` : 'Hold the yard against the rush when it comes', done: g => g.ms.rush === 2 },
      { text: g => `Crawl a building 25 metres: stand at it, look where it should go, press K (${Math.min(25, Math.floor(g.ms.crawl || 0))}/25 m)`, done: g => (g.ms.crawl || 0) >= 25 },
      { text: () => 'Break their Choir Stone', done: g => g.intel.knows(me(g)) && !hq(g, them(g)).length },
    ],
    setup: g => { hush(g, them(g)); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; const c = (g as any).cmd, found = g.intel.knows(me(g)), pits = onRecord(g, k => k === 'broodpit');
      if (c && c.map) s.map = 1; if (scouting(g)) s.sent = 1; s.crawl = Math.max(s.crawl || 0, crawled(g));
      if (found && !s.foundT) s.foundT = s.t0;
      // The camp's plan is an early rush: it must have its second Brood Pit by the time anyone looks, and it does attack.
      if (!s.pit && s.t0 > 170) { s.pit = 1; const [x, z] = homeOf(g, them(g)); if (nB(g, 'broodpit', them(g)) < 2) plant(g, them(g), 'broodpit', x + 9, z + 9); if (nB(g, 'broodpit', them(g)) < 2) plant(g, them(g), 'broodpit', x - 9, z + 9); }
      if (!s.rush && hq(g, them(g)).length && (s.t0 > 420 || (pits >= 2 && s.t0 > 200) || (s.foundT && s.t0 > s.foundT + 120))) { s.rush = 1; s.next = s.t0 + 200; send(g, them(g), ['cantor', 'cantor', 'cantor', 'cantor', 'cantor', 'cantor', 'lancer', 'lancer'], 'rush'); say(g, PIM, 'Eight Veyl on the road, running. This is the early attack.', 'al'); }
      if (s.rush === 1 && !left(g, 'rush')) { s.rush = 2; say(g, AG, 'That was everything they had. They built no towers, so there is nothing at their camp to stop you. Go now.'); }
      if (s.rush && s.t0 > s.next && hq(g, them(g)).length) { s.next = s.t0 + 180; s.n = (s.n || 0) + 1; send(g, them(g), ([] as Kind[]).concat(...Array(3 + s.n).fill(['cantor', 'cantor', 'lancer'])), 'w'); }
      once(g, s, 'l1', s.t0 > 3, QM, 'A corrected chart of this area is on order. Estimated delivery is after you need it. Noted.');
      once(g, s, 'l2', !!s.sent, MO, 'Three to one the first thing it finds out there is Gary.');
      once(g, s, 'l3', found, PIM, 'It found Gary. He waved.');
      once(g, s, 'l4', pits >= 2 && !s.rush, PIM, 'Two Brood Pits and not one tower. They aren\'t going to sit there. They\'re coming here, soon. Watchpost and a Dugout on the road.', 'al');
      once(g, s, 'l5', (s.crawl || 0) >= 25, QM, 'A building has changed address. A forwarding fee has been added to your balance. Noted.');
      once(g, s, 'l6', s.t0 > 150 && !s.sent && !found, AG, 'Nobody is going to tell you where they are. Press H and send somebody to look.', 'al');
    },
    target: g => g.intel.known(me(g)).find(b => g.isHQ(b)) || null,
    fail: 'The Headframe is scrap. The Veyl camp is still not on the chart.',
    outro: 'The raiding camp is gone, and it is on the Charter\'s chart in your handwriting. Head office has replied that this was the wrong outpost. The one they meant is in Switchback Canyon.',
  }),
  job(15, 1, {
    name: 'Ore Else', side: 0, foe: 1, map: 21, diff: 1, dusk: NIGHT, teaches: 'Everything Ironhold on a large map: the Head Office Annex and the Claim Barge, the whole Veyl base, the Warden',
    brief: 'Switchback Canyon, large, at night. This is the job head office asked for. Head office has sent the papers for a Head Office Annex, which lets the Hangar build a Claim Barge, a flying ship with two gun decks. The Ward Pylon halves every hit on Veyl buildings, so break it first. The Brood Pits feed their raids and the Reed Gate feeds their guard. Then break all three Choir Stones, and be ready to hold the yard after. Moss is leading the squad.',
    allow: IRON_ALL, units: IRON_UNITS, raids: true, auto: true,
    objectives: [
      { text: () => 'Build a Head Office Annex and field a Claim Barge', done: g => (g.ms.barge || 0) > 0 },
      { text: () => 'Knock down the Ward Pylon', done: g => !g.buildings.some(b => b.alive && b.kind === 'wardpylon') },
      { text: g => `Cave in both Brood Pits (${2 - g.pits().length}/2)`, done: g => !g.pits().length },
      { text: () => 'Break the Reed Gate', done: g => !g.gate() },
      { text: g => `Smash the Choir Stones (${3 - g.stones().length}/3)`, done: g => !g.stones().length },
      { text: g => g.ms.erupt ? `Hold the yard until the canyon settles (${mmss(g.ms.clock ?? 90)})` : 'Then get back to the yard', done: g => g.ms.safe === 1 },
    ],
    tick: (g, s, dt) => {
      s.barge = Math.max(s.barge || 0, nU(g, 'claimbarge'));
      once(g, s, 'l0', s.barge > 0, QM, 'Claim Barge on the books. It costs more than the yard. Please bring it back. Noted.');
      once(g, s, 'l1', g.stones().length === 1, MO, 'One Stone left. Drinks are on me after this.');
      if (!g.stones().length && !s.erupt) {
        s.erupt = 1; g.shake = 1.2; g.pipe.flash = 1;
        say(g, MO, 'That\'s the lot. Hang on. Why is the ground moving?', 'al');
        say(g, PIM, 'What is that? Nineteen, the canyon floor is splitting. Everybody back to the yard!', 'al');
        for (let i = 0; i < 3; i++) send(g, them(g), ['warden', 'cantor', 'cantor', 'cantor'], 'chase', [0, 0]);
      }
      if (s.erupt === 1) { g.shake = Math.max(g.shake, .35); once(g, s, 'l2', (s.clock ?? 90) < 80, MO, 'I\'ll hold the road. Go! Fifty says you make it out.', 'al'); once(g, s, 'l2b', (s.clock ?? 90) < 70, PIM, 'Moss, you bet ON Nineteen? You never win!', 'al'); once(g, s, 'l3', (s.clock ?? 90) < 40, PIM, 'I can\'t raise Moss. He was on the road when it went.', 'al'); if (countdown(g, s, dt, 90, true)) { s.safe = 1; s.erupt = 2; } }
    },
    target: g => g.buildings.find(b => b.alive && b.kind === 'wardpylon') || (g.stones().length ? null : g.pits()[0] || g.gate()),
    outro: 'The yard held. Moss didn\'t come back. Down the canyon the floor has split open, and pale fungus is pushing up out of the crack.',
    cutOut: ['seal'],
  }),
];

// ================================================================ Act 2: Sing
// Twelve jobs, one new piece of the Chorus each: Tenders and song fields (16), the Brood Pit and Flux (17), the Reed Gate and Far Singing (18),
// the Ward Pylon, the Mending Pool and the Tuner (19), Mutes and unseen bodies (20), the Kiln and the Listener against dug-in Gloam (21),
// Choirmasters and the Chord (22), scouting a hidden map (23), fliers and the Ferry (24), no weapons (25), the Tuning Fork and high ground (26), all of it (27).
const ACT2: Mission[] = [
  job(16, 2, {
    name: 'Wrong Body', side: 1, foe: 2, map: 13, diff: 0, dusk: .35, teaches: 'Tenders humming ore, banking at a Choir Stone, song fields, the Hush Well, shields growing back',
    brief: 'You wake up in a Veyl Tender. Held Fifth pulled your mind into it and wants help. A Tender hums ore into its sling with the mouse button and carries it to the Choir Stone. Press 2 to sing a building up. Every Veyl building except a Choir Stone, a Hush Well and a Siphon Bell has to stand inside a song field, the blue ring round a Choir Stone or a Hush Well. The Choir Stone is cracked. Tenders mend it if nothing is hitting it.',
    allow: ['hushwell', 'choir'], units: ['tender'], raids: false, auto: false, cutIn: ['wrongbody'],
    objectives: [
      { text: g => { const c = hq(g, me(g))[0]; return `Let the Tenders mend the Choir Stone (${c ? Math.floor(c.hp / c.maxHp * 100) : 0}%)`; }, done: g => { const c = hq(g, me(g))[0]; return !!c && c.hp >= c.maxHp * .95; } },
      { text: g => `Bank 200 ore at the Choir Stone (${Math.min(200, Math.floor(banked(g)))}/200)`, done: g => banked(g) >= 200 },
      { text: () => 'Sing a Hush Well (press 2). It makes a song field of its own', done: g => nB(g, 'hushwell') > 0 },
      { text: g => `Wake eight Tenders at the Stone (${Math.min(8, nU(g, 'tender'))}/8)`, done: g => nU(g, 'tender') >= 8 },
      { text: g => g.ms.wave ? `See off the Gloam stragglers (${left(g, 'w')} left)` : 'Hold the Stone', done: g => g.ms.wave === 2 },
    ],
    setup: g => { const c = hq(g, SIDE.out)[0]; if (c) c.hp = c.maxHp * .35; hush(g, SIDE.home); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt;
      once(g, s, 'l1', s.t0 > 2, H5, 'YOU BROKE OUR STONES. NOW YOU WILL HELP US FIX THEM. THAT IS FAIR.');
      once(g, s, 'l2', s.t0 > 14, PB, '[FREE VERSION] ORE. SLING. STONE. WALK. [WORDS LEFT THIS MONTH: 2]');
      once(g, s, 'l3', s.t0 > 60, PIM, '(on the radio, faint) Nineteen? Anybody? Is anybody on this channel?');
      once(g, s, 'l4', nB(g, 'hushwell') > 0, H5, 'THE BLUE RING IS WHERE WE CAN HEAR EACH OTHER. A BUILDING OUTSIDE IT HEARS NOTHING AND DOES NOTHING.');
      // Until the Chorus wakes, the Gloam tries the Stone every two and a half minutes from the sixth, a little harder each time.
      if (!s.wave && s.t0 > (s.next || 360)) { s.next = s.t0 + 150; s.n = (s.n || 0) + 1; send(g, SIDE.home, ([] as Kind[]).concat(...Array(1 + s.n).fill(['snapper', 'snapper', 'snapper', 'quillback'])), 'early'); once(g, s, 'le', true, H5, 'THE GLOAM IS COMING FOR THE STONE AND THE CHORUS IS STILL ASLEEP. WAKE MORE TENDERS.', 'al'); }
      if (!s.wave && nU(g, 'tender') >= 8) { s.wave = 1; send(g, SIDE.home, ['snapper', 'snapper', 'snapper', 'snapper', 'snapper', 'snapper'], 'w'); say(g, H5, 'THE GLOAM SMELLS THE STONE GETTING WELL. TENDERS CAN FIGHT. HIT AND STEP BACK. YOUR SHIELD GROWS BACK IF NOTHING HITS IT.', 'al'); }
      if (s.wave === 1 && !left(g, 'w')) s.wave = 2;
    },
    outro: 'The Choir Stone is whole again and eight Tenders are working it. You woke most of them.',
  }),
  job(17, 2, {
    name: 'Brood', side: 1, foe: 2, map: 3, diff: 0, dusk: DAY, teaches: 'The Brood Pit inside a song field, Cantors and Rush, the Siphon Bell and Flux, the Ward Pylon and the Thorn Spire',
    brief: 'The Gloam has a nest on the north ridge. Wake a Brood Pit inside a song field to train Cantors, who run in and cut. Ward Pylons and Thorn Spires cost Flux, the blue gas that comes out of the vents. Sing a Siphon Bell onto a vent and send Tenders to carry the gas home. A Ward Pylon must stand before a Thorn Spire can. Then burn the nest off the ridge.',
    allow: V1, units: ['tender', 'cantor'], raids: false, auto: false,
    objectives: [
      { text: () => 'Wake a Brood Pit inside a song field', done: g => g.ownB('broodpit', true, me(g)).some(b => !quiet(g, b)) },
      { text: () => 'Sing a Siphon Bell onto a vent', done: g => nB(g, 'siphonbell') > 0 },
      { text: g => `Carry 100 Flux home (${Math.min(100, Math.floor(g.ms.fluxIn || 0))}/100)`, done: g => (g.ms.fluxIn || 0) >= 100 },
      { text: g => `Raise a Ward Pylon and two Thorn Spires (${Math.min(1, nB(g, 'wardpylon')) + Math.min(2, nB(g, 'thornspire'))}/3)`, done: g => nB(g, 'wardpylon') > 0 && nB(g, 'thornspire') >= 2 },
      { text: g => `Train six Cantors (${Math.min(6, g.ms.best || 0)}/6)`, done: g => (g.ms.best || 0) >= 6 },
      { text: g => `Break the Gloam nest on the north ridge (${standing(g, 'nest')} left)`, done: g => g.ms.nest === 1 && !standing(g, 'nest') },
    ],
    setup: g => { const f = MAP.flank[1] || MAP.flank[0]; outpost(g, SIDE.home, f[0], f[1], ['sporesac', 'stinger', 'warren'], ['snapper', 'snapper', 'blister', 'quillback'], 'nest'); g.ms.nest = 1; hush(g, SIDE.home); },
    tick: (g, s, dt) => {
      s.best = Math.max(s.best || 0, nU(g, 'cantor')); s.t0 = (s.t0 || 0) + dt; fluxIn(g, s);
      once(g, s, 'l1', nU(g, 'cantor') > 0, H5, 'HIT THEM AND GET OUT. IF YOU STAND STILL, THEY BITE.');
      once(g, s, 'l2', g.ownB('broodpit', true, me(g)).some(b => quiet(g, b)), H5, 'THAT PIT IS OUTSIDE THE RING. IT CANNOT HEAR US, SO IT WILL NOT WAKE ANYONE. SING IT CLOSER, OR SING A HUSH WELL NEXT TO IT.', 'al');
      once(g, s, 'l3', nB(g, 'siphonbell') > 0, H5, 'THE BELL RINGS ON THE VENT AND THE GAS COMES UP. THREE TENDERS ON A BELL IS ENOUGH.');
      if (!s.w1 && s.t0 > 150) { s.w1 = 1; send(g, SIDE.home, ['snapper', 'snapper', 'blister', 'blister'], 'w'); say(g, PB, '[FREE VERSION] BLISTERS. [WORDS LEFT THIS MONTH: 1]', 'al'); }
      if (!s.w2 && s.t0 > 330) { s.w2 = 1; send(g, SIDE.home, ['snapper', 'snapper', 'snapper', 'quillback', 'quillback', 'blister'], 'w'); }
      // After that the nest keeps sending, a little more each time, until it is gone.
      if (s.w2 && standing(g, 'nest') && s.t0 > (s.next || 480)) { s.next = s.t0 + 120; s.n = (s.n || 0) + 1; send(g, SIDE.home, ([] as Kind[]).concat(...Array(2 + s.n).fill(['snapper', 'snapper', 'quillback'])), 'w'); }
      once(g, s, 'l4', s.t0 > 240, 'Static', '...four to one...', '');
    },
    outro: 'The ridge is clear and the Bloom on it is drying out. Somebody on the radio sounded like Moss.',
  }),
  job(18, 2, {
    name: 'Salt Road', side: 1, foe: 2, map: 22, diff: 1, dusk: DAY, teaches: 'The Reed Gate, Lancers, a second Choir Stone on a far field, Far Singing, killing Gloam buildings so the Bloom dies',
    brief: 'Glass Flats, large. Wake a Reed Gate. It lets the Brood Pit train Lancers, who shoot from far off, and it sells Far Singing: with it, the Brood Pit sings each new body in at the song field nearest the front instead of at home. Walk Tenders across the flats, raise a Choir Stone on a far ore field and sing your fighters in there. The Gloam has two camps out here. Each Gloam building spreads Bloom around it, and the Bloom dies when the building does.',
    allow: V2, units: ['tender', 'cantor', 'lancer'], raids: false, auto: false,
    objectives: [
      { text: () => 'Wake a Reed Gate', done: g => nB(g, 'reedgate') > 0 },
      { text: g => `Raise a Choir Stone on a far field (${Math.min(2, nB(g, 'choir'))}/2)`, done: g => nB(g, 'choir') >= 2 },
      { text: () => 'Learn Far Singing at the Reed Gate', done: g => !!g.upOf(me(g)).vfar },
      { text: g => `Sing four fighters in at the far Stone (${Math.min(4, g.ms.farSung || 0)}/4)`, done: g => (g.ms.farSung || 0) >= 4 },
      { text: g => `Break the first Gloam camp (${standing(g, 'c1')} left)`, done: g => !standing(g, 'c1') },
      { text: g => `Break the second Gloam camp (${standing(g, 'c2')} left)`, done: g => !standing(g, 'c2') },
    ],
    setup: g => { const st = MAP.sites || []; const a = st[2] || st[0], b = st[3] || st[1] || st[0]; outpost(g, SIDE.home, a[0], a[1], ['sporesac', 'stinger'], ['snapper', 'snapper', 'quillback'], 'c1'); outpost(g, SIDE.home, b[0], b[1], ['sporesac', 'stinger', 'warren'], ['snapper', 'snapper', 'snapper', 'quillback'], 'c2'); hush(g, SIDE.home, 600); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; farSung(g, s);
      once(g, s, 'l1', s.t0 > 4, H5, 'WE HAVE SUNG HERE FOR NINE HUNDRED YEARS. YOU ARRIVED LAST WEEK. FOLLOW ME.');
      once(g, s, 'l2', standing(g, 'c1') < 2 || standing(g, 'c2') < 3, H5, 'KILL A GLOAM BUILDING AND ITS CARPET DIES. SO KILL THE BUILDINGS.');
      once(g, s, 'l3', nB(g, 'choir') >= 2, H5, 'WE SANG THE GROUND INTO GLASS TO KEEP THE GLOAM DOWN THERE. WE HAVE SUNG EVERY NIGHT SINCE, TO KEEP THE GLASS THICK.');
      once(g, s, 'l4', !!g.upOf(me(g)).vfar, H5, 'NOW THE PIT SINGS EACH BODY OUT AT THE RING NEAREST YOUR FIGHTERS. KEEP THEM NEAR THE FAR STONE.');
      // From ten minutes on, the camps come for the home Stone.
      if (s.t0 > (s.next || 600) && (standing(g, 'c1') || standing(g, 'c2'))) { s.next = s.t0 + 150; s.n = (s.n || 0) + 1; send(g, SIDE.home, ([] as Kind[]).concat(...Array(2 + s.n).fill(['snapper', 'snapper', 'quillback', 'blister'])), 'w'); }
    },
    outro: 'Both camps are dead and the new Stone is singing. Held Fifth has told you how the glass was made.',
    cutOut: ['howsealed'],
  }),
  job(19, 2, {
    name: 'Old Friends', side: 1, foe: 0, map: 0, diff: 1, dusk: NIGHT, teaches: 'The Ward Pylon and its songs, the Mending Pool, the Tuner and its Glass Wall, energy, Watcher warnings',
    brief: 'Aggie\'s yard thinks the Veyl opened the canyon and killed Moss. The Quartermaster is sending the crew up the road three times tonight. Learn a song at the Ward Pylon. Raise a Mending Pool, which puts shields back on everyone near it. Train a Tuner at the Brood Pit: R puts up a Glass Wall that nobody can walk or shoot through, and it costs 50 of the Tuner\'s energy. Block the road with one when the crew comes. Try not to kill the Riggers.',
    allow: V2, units: ['tender', 'cantor', 'lancer', 'tuner'], raids: false, auto: false,
    objectives: [
      { text: () => 'Learn a song at the Ward Pylon (Ground Edge, Ground Glass or Shell)', done: g => ['vedge', 'vglass', 'vshell'].some(k => !!(g.upOf(me(g)) as any)[k]) },
      { text: () => 'Raise a Mending Pool', done: g => nB(g, 'mendingpool') > 0 },
      { text: () => 'Train a Tuner', done: g => nU(g, 'tuner') > 0 },
      { text: () => 'Put up a Glass Wall on the road (R, as a Tuner)', done: g => !!g.ms.c_wall },
      { text: g => `Hold off three attacks from the yard (${Math.min(3, g.ms.done || 0)}/3)`, done: g => (g.ms.done || 0) >= 3 },
    ],
    setup: g => { hush(g, SIDE.home); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; usedAb(g, s, 'wall');
      once(g, s, 'l0', nU(g, 'tuner') > 0, H5, 'THE TUNER HAS A BAR OF ENERGY UNDER ITS SHIELD. THE WALL SPENDS HALF OF IT. THE BAR FILLS BACK SLOWLY.');
      const waves: Kind[][] = [['linesman', 'linesman', 'linesman', 'linesman', 'linesman'], ['linesman', 'linesman', 'breacher', 'breacher', 'patch', 'linesman', 'linesman'], ['breacher', 'breacher', 'breacher', 'linesman', 'linesman', 'linesman', 'patch', 'longshot', 'longshot', 'dustbike', 'dustbike']];
      const n = s.done || 0;
      if (!s.live && n < 3 && s.t0 > (s.next || 150)) { s.live = 1; send(g, SIDE.home, waves[n], 'yard'); say(g, 'Watcher', n === 2 ? 'IRONHOLD ON THE ROAD. MANY OF THEM. LOUD BOOTS. SHIELDS IN FRONT.' : 'IRONHOLD ON THE ROAD. LOUD BOOTS.', 'al'); if (n === 0) say(g, AG, '(on the yard channel) Push them! They took Moss!', 'al'); if (n === 1) say(g, PIM, 'That Lancer walks like Nineteen. Why does it walk like Nineteen?'); if (n === 2) say(g, PIM, 'I can see Gary up there. Hi, Gary.'); }
      // A wave only counts as held off once the player has walled the road; without a wall the yard keeps coming with the same wave.
      if (s.live && !left(g, 'yard')) { s.live = 0; if (s.c_wall || n === 0) s.done = n + 1; else once(g, s, 'lw', true, H5, 'THEY WILL COME AGAIN THE SAME WAY. PUT A WALL ACROSS THE ROAD THIS TIME.', 'al'); s.next = s.t0 + 90; }
    },
    outro: 'The crew went home three times. Pim kept calling your name on the old frequency.',
  }),
  job(20, 2, {
    name: 'Quiet Feet', side: 1, foe: 0, map: 1, diff: 1, dusk: NIGHT, teaches: 'The Dusk Hall, the Quiet House, Mutes, unseen bodies and the buildings that can see them',
    brief: 'The Quartermaster has put three Pump Jacks on the vents behind the yard to pay for the next attack. Watchposts guard them. A Mute is unseen: nobody can shoot it unless a detector is near, and a Watchpost is not a detector. Wake a Dusk Hall, then a Quiet House, train three Mutes and break the three Pump Jacks. Keep away from the Flak Tower by the gate, which sees unseen bodies.',
    allow: V3, units: ['tender', 'cantor', 'lancer', 'tuner', 'mute'], raids: false, auto: false,
    objectives: [
      { text: () => 'Wake a Dusk Hall', done: g => nB(g, 'duskhall') > 0 },
      { text: () => 'Wake a Quiet House', done: g => nB(g, 'quiethouse') > 0 },
      { text: g => `Train three Mutes (${Math.min(3, g.ms.mutes || 0)}/3)`, done: g => (g.ms.mutes || 0) >= 3 },
      { text: g => `Break the Pump Jacks behind the yard (${standing(g, 'jacks')} left)`, done: g => g.ms.jacks === 1 && !standing(g, 'jacks') },
    ],
    setup: g => {
      hush(g, SIDE.home);
      // Three Pump Jacks on the vents nearest the yard, a Watchpost by each, and a Flak Tower on the road out of the gate.
      const vs = g.vents.filter(v => !v.tap).sort((a, b) => Math.hypot(a.pos.x, a.pos.z) - Math.hypot(b.pos.x, b.pos.z)).slice(0, 3);
      const bs = vs.map(v => g.addBuilding('pumpjack', SIDE.home, v.pos.x, v.pos.z, true));
      vs.forEach(v => g.addBuilding('watchpost', SIDE.home, v.pos.x + 5, v.pos.z + 4, true));
      const [gx, gz] = roadPt(26, 6); g.addBuilding('flaktower', SIDE.home, gx, gz, true);
      (g as any)._b_jacks = bs.filter(Boolean); g.ms.jacks = 1;
    },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; s.mutes = Math.max(s.mutes || 0, nU(g, 'mute'));
      once(g, s, 'l1', s.t0 > 3, H5, 'THEY DIG GAS OUT OF OUR VENTS TO PAY FOR THE NEXT FIGHT. TAKE THE VENTS BACK. DO NOT LET THEM SEE YOU DO IT.');
      once(g, s, 'l2', nU(g, 'mute') > 0, H5, 'A MUTE MAKES NO SOUND AND NOBODY SEES IT. A FLAK TOWER, A SURVEYOR OR A SPOTLIT WATCHPOST CAN.');
      once(g, s, 'l3', standing(g, 'jacks') < 3, PIM, '(on the yard channel) Pump Jack two just fell over. Nobody was near it. Aggie, nobody was near it.', 'al');
      once(g, s, 'l4', standing(g, 'jacks') < 2, QM, '(on the yard channel) Put a Surveyor up. Charge it to the Veyl.', 'al');
      // The yard pays for an attack every four minutes from the Pump Jacks still standing.
      if (s.t0 > (s.next || 240)) { s.next = s.t0 + 240; const n = standing(g, 'jacks'); if (n) send(g, SIDE.home, ([] as Kind[]).concat(...Array(1 + n).fill(['linesman', 'linesman', 'breacher', 'longshot'])), 'w'); }
      if (standing(g, 'jacks') < 2 && !s.sv) { s.sv = 1; const [x, z] = homeOf(g, SIDE.home); const u = g.spawn('surveyor', SIDE.home, x, z + 6); u.order = { type: 'guard', x, z }; }
    },
    outro: 'The Pump Jacks are scrap and the vents are quiet. The yard will not attack again for a while.',
  }),
  job(21, 2, {
    name: 'Listening Post', side: 1, foe: 2, map: 2, diff: 1, dusk: DUSK, teaches: 'The Kiln, the Listener as a flying detector, the Bell, Gloam that dig in and wait',
    brief: 'The Gloam has dug Needlers into the causeway. A dug-in Needler cannot be seen or shot, and it stabs anything that walks over it. Wake a Kiln and fire a Listener: it flies, and every hidden body near it shows up. Fly it ahead of your fighters, kill the dug-in Gloam, then bring Bells up the causeway and break the Gloam camp at the end of it.',
    allow: V4, units: ['tender', 'cantor', 'lancer', 'tuner', 'mute', 'bell', 'listener'], raids: false, auto: false,
    objectives: [
      { text: () => 'Wake a Kiln', done: g => nB(g, 'kiln') > 0 },
      { text: () => 'Fire a Listener at the Kiln', done: g => nU(g, 'listener') > 0 },
      { text: g => `Kill the dug-in Gloam on the causeway (${left(g, 'dug')} left)`, done: g => g.ms.dug === 1 && !left(g, 'dug') },
      { text: g => `Fire two Bells (${Math.min(2, g.ms.bells || 0)}/2)`, done: g => (g.ms.bells || 0) >= 2 },
      { text: g => `Break the Gloam camp at the end of the causeway (${standing(g, 'camp')} left)`, done: g => !standing(g, 'camp') },
    ],
    setup: g => {
      hush(g, SIDE.home);
      const us: Unit[] = []; for (let i = 0; i < 8; i++) { const [x, z] = roadPt(ROAD.len * (.35 + i * .05), i % 2 ? 3 : -3); const u = g.spawn(vk('needler', 'snapper'), SIDE.home, x, z); u.order = { type: 'guard', x, z }; digIn(g, u); us.push(u); }
      track(g, 'dug', us); g.ms.dug = 1;
      const [cx, cz] = roadPt(ROAD.len * .2, 10); outpost(g, SIDE.home, cx, cz, ['sporesac', 'stinger', 'warren'], ['snapper', 'snapper', 'quillback', 'quillback'], 'camp');
    },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; s.bells = Math.max(s.bells || 0, nU(g, 'bell'));
      once(g, s, 'l1', s.t0 > 3, H5, 'THE GLOAM HAS DUG IN UNDER THE CAUSEWAY. WE CAN FEEL IT BREATHING. WE CANNOT SEE IT.');
      once(g, s, 'l2', nU(g, 'listener') > 0, H5, 'THE LISTENER HEARS THE ONES UNDER THE GROUND. FLY IT IN FRONT. WHAT IT HEARS, EVERYONE CAN SHOOT.');
      once(g, s, 'l3', nU(g, 'bell') > 0, H5, 'A BELL RINGS ONCE AND THE GROUND IN FRONT OF IT BREAKS. IT IS SLOW. KEEP IT BEHIND THE LANCERS.');
      once(g, s, 'l4', s.t0 > 200, MO, '(very quietly, from under the glass) ...left a bit... left a bit...', '');
      if (s.t0 > (s.next || 300) && standing(g, 'camp')) { s.next = s.t0 + 160; s.n = (s.n || 0) + 1; send(g, SIDE.home, ([] as Kind[]).concat(...Array(2 + s.n).fill(['snapper', 'snapper', 'quillback'])), 'w'); }
    },
    outro: 'The causeway is clear and the camp is down. Moss\'s voice came up through the glass for a second and then stopped.',
  }),
  job(22, 2, {
    name: 'Hold the Note', side: 1, foe: 2, map: 3, diff: 1, dusk: DAY, teaches: 'The Song Archive, the Warden, Choirmasters, Join and the Chord, the Conductor (G), Chorus Lead plans',
    brief: 'The crack is still open. A Warden standing near it can hold the Gloam back, but only while it is alive. The Song Archive lets the Reed Gate wake Wardens and the Brood Pit train Choirmasters. Walk two Choirmasters within 8 m of each other and press V on one of them: both stand still, and in ten seconds they join into a Chord, which hits everything around what it shoots. Keep a Warden by the crack for six minutes. The Conductor builds for you on this job (G). The Chorus Lead pitches plans: Z says yes.',
    allow: V5, units: ['tender', 'cantor', 'lancer', 'tuner', 'mute', 'bell', 'listener', 'choirmaster', 'warden'], raids: false, auto: true, cutIn: ['chord'],
    objectives: [
      { text: () => 'Wake a Song Archive', done: g => nB(g, 'songarchive') > 0 },
      { text: () => 'Train a Warden', done: g => nU(g, 'warden') > 0 },
      { text: () => 'Join two Choirmasters into a Chord (V, as a Choirmaster)', done: g => nU(g, 'chord') > 0 },
      { text: g => `Keep a Warden and a Chord by the crack (${mmss(360 - (g.ms.hold || 0))})`, done: g => (g.ms.hold || 0) >= 360 },
    ],
    setup: g => { hush(g, SIDE.home, 420); },
    tick: (g, s, dt) => {
      const c = roadPt(ROAD.len * .52, 34), w = g.own('warden', me(g)).some(u => near(u, c[0], c[1], 30)) && g.own('chord', me(g)).some(u => near(u, c[0], c[1], 30));
      held(s, 'hold', dt, w); s.t0 = (s.t0 || 0) + dt;
      once(g, s, 'l1', nU(g, 'warden') > 0, H5, 'TAKE THE WARDEN TO THE CRACK. STAY INSIDE ITS PINK RING. OUTSIDE IT, THE WARDEN CANNOT PROTECT YOU.');
      once(g, s, 'l2', nU(g, 'choirmaster') > 1, H5, 'TWO CHOIRMASTERS SINGING THE SAME NOTE BECOME ONE BODY. IT IS BIGGER THAN BOTH, AND IT CANNOT COME APART AGAIN.');
      once(g, s, 'l3', nU(g, 'chord') > 0, PB, '[FREE VERSION] TWO. NOW ONE. [WORDS LEFT THIS MONTH: 0]', 'al');
      if ((s.hold || 0) > 1 && !s.w1) { s.w1 = 1; send(g, SIDE.home, ['snapper', 'snapper', 'snapper', 'quillback', 'blister'], 'w', c); }
      if ((s.hold || 0) > 150 && !s.w2) { s.w2 = 1; send(g, SIDE.home, ['mulcher', 'snapper', 'snapper', 'snapper', 'quillback', 'quillback'], 'w', c); say(g, 'Watcher', 'A BIG ONE. IT HAS TUSKS. IT IS COMING FOR THE WARDEN.', 'al'); }
      if ((s.hold || 0) > 270 && !s.w3) { s.w3 = 1; send(g, SIDE.home, ['mulcher', 'snapper', 'snapper', 'snapper', 'snapper', 'blister', 'blister'], 'w', c); }
    },
    outro: 'The Warden and the Chord held the note for six minutes. Held Fifth says the Chorus will do this every night, forever.',
  }),
  job(23, 2, {
    name: 'Second Cap', side: 1, foe: 2, map: 430, diff: 1, dusk: .3, plan: 3, teaches: 'Scouting the biggest map as the Veyl: the scout order (H), Listeners as scouts, what is on record, reading a second base as a side that is short of fighters, and hitting it early',
    brief: 'The biggest map. The Gloam has stopped coming out of the crack, because it has rooted somewhere else, and the Chorus does not know where. Press H and your fastest idle body runs down a road nobody has tried. A Listener flies the same road and nothing on the ground can bite it. A Gloam building a scout has seen stays on the map, and the pause screen lists them and says what they mean. A second Mother Cap means the Gloam has spent its ore on growing and is short of fighters for now, and a new Cap has no guard yet. Find the new Cap and break it before it grows one. The Conductor builds for you (G).',
    allow: V5, units: ['tender', 'cantor', 'lancer', 'tuner', 'mute', 'bell', 'listener', 'choirmaster', 'warden'], raids: false, auto: true,
    objectives: [
      { text: () => 'Send a scout down a road (H)', done: g => g.ms.sent === 1 },
      { text: () => 'Find the Gloam', done: g => g.intel.knows(me(g)) },
      { text: g => `Get both Mother Caps on record (${Math.min(2, onRecord(g, isCap))}/2)`, done: g => onRecord(g, isCap) >= 2 },
      { text: () => 'Break the new Mother Cap before it grows a guard', done: g => g.ms.broke === 1 },
    ],
    setup: g => { hush(g, them(g)); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; const foe = them(g), found = g.intel.knows(me(g)), caps = hq(g, foe).length;
      if (scouting(g)) s.sent = 1;
      // The Gloam's plan is a second Cap early. If its own brain has not rooted one by the third minute, the job roots it on the nearest free field.
      if (!s.cap2 && s.t0 > 170) { s.cap2 = 1; const f = caps < 2 ? freeField(g, foe, 45, 160) : null; if (f) plant(g, foe, 'mothercap', f[0], f[1]); }
      s.most = Math.max(s.most || 0, caps); if (s.most >= 2 && caps < s.most && found) s.broke = 1;
      once(g, s, 'l1', s.t0 > 3, H5, 'THE CRACK IS QUIET. THEY DID NOT STOP. THEY WENT ROUND. WE DO NOT HEAR WHERE.');
      once(g, s, 'l2', !!s.sent, PB, '[FREE VERSION] [NO WORDS LEFT THIS MONTH. PLEASE POINT.]');
      once(g, s, 'l3', found, H5, 'THERE. NOW COUNT WHAT THEY HAVE GROWN.');
      once(g, s, 'l4', onRecord(g, isCap) >= 2, H5, 'TWO CAPS. EVERYTHING THEY HAD WENT INTO THE NEW ONE. IT HAS NO TEETH YET. GO NOW.', 'al');
      once(g, s, 'l5', s.t0 > 260, MO, '(faintly, from somewhere far off) ...not that field, that one\'s mine, I planted that...', '');
      once(g, s, 'l6', s.t0 > 150 && !s.sent && !found, H5, 'NOBODY WILL TELL US WHERE THEY ARE. PRESS H. SEND ONE TO LOOK.', 'al');
      if (s.t0 > (s.next || 420) && !s.broke) { s.next = s.t0 + 200; s.n = (s.n || 0) + 1; send(g, foe, ([] as Kind[]).concat(...Array(2 + s.n).fill(['snapper', 'snapper', 'snapper', 'quillback'])), 'w'); say(g, H5, 'THE NEW CAP HAS GROWN TEETH. THEY ARE ON THE ROAD.', 'al'); }
    },
    target: g => { const k = g.intel.known(me(g)).filter(b => g.isHQ(b)); return k[k.length - 1] || null; },
    fail: 'The Choir Stone is broken. The Gloam had two Caps feeding it and the Chorus never found the second.',
    outro: 'The new Cap is dead and the Gloam is back to one. Held Fifth now sends a Listener down every road each morning.',
  }),
  job(24, 2, {
    name: 'Sky Choir', side: 1, foe: 0, map: 20, diff: 1, dusk: DUSK, teaches: 'The Skyloft, Swifts against fliers, Prisms and Omens, the Ferry carrying fighters and unfolding a song field',
    brief: 'The Charter has put a drill on the island south of the road, where nobody can walk. Gadflies guard it. Wake a Skyloft and grow two Swifts, which only shoot fliers, to clear the sky. Then fire a Ferry at the Kiln: R takes on everyone within 4 m, V lets them out. Fly it to the island and press C to unfold it into a song field. With Far Singing, the Brood Pit sings new fighters in at the field nearest your army, and that can be the Ferry\'s. Sing four fighters in on the island and break the drill.',
    allow: V6, units: ['tender', 'cantor', 'lancer', 'tuner', 'mute', 'bell', 'listener', 'ferry', 'choirmaster', 'warden', 'swift', 'prism', 'omen'], raids: false, auto: false, cutIn: ['skychoir'],
    objectives: [
      { text: () => 'Wake a Skyloft', done: g => nB(g, 'skyloft') > 0 },
      { text: g => `Shoot down the Gadflies over the island (${left(g, 'sky')} left)`, done: g => g.ms.sky === 1 && !left(g, 'sky') },
      { text: () => 'Fly a Ferry to the island and unfold it (C)', done: g => !!g.ms.c_unfold_isle },
      { text: g => `Sing four fighters in on the island with Far Singing (${Math.min(4, g.ms.isleSung || 0)}/4)`, done: g => (g.ms.isleSung || 0) >= 4 },
      { text: g => `Break the Charter drill on the island (${standing(g, 'drill')} left)`, done: g => !standing(g, 'drill') },
    ],
    setup: g => {
      hush(g, SIDE.home);
      const [ix, iz] = ISLE; outpost(g, SIDE.home, ix, iz, ['pumpjack', 'watchpost'], ['linesman', 'linesman', 'longshot'], 'drill');
      const fl: Unit[] = []; for (let i = 0; i < 4; i++) { const u = g.spawn('gadfly', SIDE.home, ix + (i % 2) * 4 - 2, iz + Math.floor(i / 2) * 4 - 2); u.order = { type: 'guard', x: ix, z: iz }; fl.push(u); } track(g, 'sky', fl); g.ms.sky = 1;
    },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; castNear(g, s, 'unfold', ISLE, 20); farSung(g, s, ISLE);
      once(g, s, 'l1', s.t0 > 3, H5, 'THEY DRILL WHERE THEY THINK WE CANNOT GO. WE HAVE WINGS. WE FORGOT FOR A WHILE.');
      once(g, s, 'l2', nU(g, 'swift') > 0, H5, 'A SWIFT ONLY SHOOTS AT THINGS IN THE AIR. C ON A SWIFT LIFTS A GROUND BODY OFF ITS FEET FOR EIGHT SECONDS.');
      once(g, s, 'l3', nU(g, 'ferry') > 0, H5, 'AN UNFOLDED FERRY IS A RING OF ITS OWN. ANYTHING YOU SING INSIDE IT HEARS US.');
      once(g, s, 'l4', nU(g, 'omen') > 0, H5, 'AN OMEN PRESSED ON C SHOWS EVERY HIDDEN BODY NEAR WHERE YOU POINT. V LEAVES A STONE THAT HOLDS THE FIRST ONE TO STEP ON IT.');
      once(g, s, 'l5', standing(g, 'drill') < 2, QM, '(on the yard channel) The island drill was a write-off anyway. Raise a claim against the Chorus for flying.', 'al');
      // The yard sends fliers and a column every four minutes while the drill stands.
      if (s.t0 > (s.next || 300) && standing(g, 'drill')) { s.next = s.t0 + 240; s.n = (s.n || 0) + 1; send(g, SIDE.home, ([] as Kind[]).concat(...Array(1 + s.n).fill(['linesman', 'linesman', 'breacher', 'gadfly'])), 'w'); }
    },
    outro: 'The drill is in the sea and the Ferry is folding up again. Held Fifth wants to know what else the Chorus has forgotten.',
  }),
  job(25, 2, {
    name: 'Open Hands', side: 1, foe: 0, map: 10, diff: 0, dusk: DUSK, teaches: 'Walking and dashing with weapons locked, reading Watchpost fire lines',
    brief: 'Weapons are locked for this job. Walk a single Lancer down the road to the yard gate without firing a shot, and stand in front of the Headframe. Pim has bought the paid version of the phrasebook. Nobody on either side will shoot unless somebody starts it.',
    allow: [], units: [], raids: false, auto: false, noFire: true, noHq: true,
    objectives: [
      { text: () => 'Walk down the road to the yard', done: g => g.ms.gate === 1 },
      { text: g => `Stand in front of the Headframe (${Math.min(10, Math.floor(g.ms.stand || 0))}/10 s)`, done: g => (g.ms.stand || 0) >= 10 },
      { text: () => 'Let Pim play the warning', done: g => g.ms.heard === 1 },
    ],
    setup: g => { g.truce = true; hush(g, SIDE.home); for (const u of g.own(undefined, SIDE.out)) { u.alive = false; g.scene.remove(u.obj); } const [x, z] = roadPt(ROAD.len - 14, 0); const u = g.spawn('lancer', SIDE.out, x, z); u.order = { type: 'guard', x, z }; },
    tick: (g, s, dt) => {
      const b = body(g); s.t0 = (s.t0 || 0) + dt;
      once(g, s, 'l1', s.t0 > 2, H5, 'GO WITH OPEN HANDS. IF THEY SHOOT, YOU WILL COME BACK TO A NEW BODY. TRY NOT TO NEED ONE.');
      if (near(b, ROAD.x, ROAD.z, 26)) s.gate = 1;
      once(g, s, 'l2', !!s.gate, PIM, 'Don\'t shoot! Nobody shoot! Aggie, it\'s standing the way Nineteen stands!', 'al');
      if (s.gate) held(s, 'stand', dt, near(b, 0, 0, 16));
      if ((s.stand || 0) >= 10 && !s.talk) { s.talk = s.t0; say(g, PIM, 'I paid for the full phrasebook. Everybody put your guns down and listen to this.'); }
      if (s.talk && s.t0 > s.talk + 5 && !s.heard) { s.heard = 1; say(g, PB, '[PAID VERSION] PLAYING MESSAGE ONE OF ONE. RECEIVED THIRTY-ONE YEARS AGO.'); }
    },
    outro: 'The yard has stood down. Aggie heard the whole warning for the first time, thirty-one years late.',
    cutOut: ['warning', 'clause9queue'],
  }),
  job(26, 2, {
    name: 'Long Stride', side: 1, foe: 2, map: 1, diff: 1, dusk: .3, teaches: 'The Tuning Fork, Reedwalkers climbing cliffs, high ground, the Knell and its Toll',
    brief: 'The Gloam is coming up the canyon road to the crack in a long column. The ledge above the road is the only place that sees all of it. A body on high ground sees the road below, and nobody on the road can see it until they climb. Wake a Tuning Fork and fire a Reedwalker at the Kiln: it is tall enough to walk straight up the cliff. Hold the ledge top with it. Fire a Knell too. The mouse button rolls an orb that bursts on everything around where it stops. Roll one into the column.',
    allow: V7, units: ['tender', 'cantor', 'lancer', 'tuner', 'mute', 'bell', 'listener', 'ferry', 'choirmaster', 'warden', 'swift', 'prism', 'omen', 'reedwalker', 'knell'], raids: false, auto: false,
    objectives: [
      { text: () => 'Wake a Tuning Fork', done: g => nB(g, 'tuningfork') > 0 },
      { text: () => 'Walk a Reedwalker up onto the ledge', done: g => g.own('reedwalker', me(g)).some(u => near(u, LEDGE[0], LEDGE[1], 12) && TR.h(u.pos.x, u.pos.z) > 2) },
      { text: () => 'Roll a Knell\'s orb into the column (mouse button, as a Knell)', done: g => !!g.ms.c_toll },
      { text: g => `Hold the ledge while the column passes (${mmss(240 - (g.ms.hold || 0))})`, done: g => (g.ms.hold || 0) >= 240 },
    ],
    setup: g => { hush(g, SIDE.home); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; usedAb(g, s, 'toll');
      const up = g.own('reedwalker', me(g)).some(u => near(u, LEDGE[0], LEDGE[1], 12) && TR.h(u.pos.x, u.pos.z) > 2);
      if (up && !s.col) { s.col = 1; s.next = s.t0; say(g, 'Watcher', 'THE GLOAM ON THE CANYON ROAD. A LONG LINE OF THEM. THEY ARE GOING TO THE CRACK.', 'al'); }
      if (s.col) held(s, 'hold', dt, up);
      once(g, s, 'l1', s.t0 > 3, H5, 'FROM THE TOP OF THE LEDGE YOU CAN SEE THE WHOLE ROAD. FROM THE ROAD YOU CANNOT SEE THE LEDGE.');
      once(g, s, 'l2', nU(g, 'reedwalker') > 0, H5, 'THE REEDWALKER STEPS OVER CLIFFS THE REST OF US WALK ROUND. ITS BEAM SWEEPS A LINE ON THE GROUND.');
      once(g, s, 'l3', !!s.c_toll, MO, '(from under the glass) That one landed on my foot. I don\'t have feet any more. It still landed on it.', '');
      // The column: waves up the road every minute while the ledge is held. With nobody on the ledge, the Gloam comes for the Stone.
      if (s.col && (s.hold || 0) < 240 && s.t0 >= s.next) { s.next = s.t0 + 60; send(g, SIDE.home, ['snapper', 'snapper', 'snapper', 'quillback', 'quillback', 'blister', 'shellback' as Kind].map(k => vk(k, 'quillback')), 'w'); }
      if (!s.col && s.t0 > (s.late || 420)) { s.late = s.t0 + 180; s.n = (s.n || 0) + 1; send(g, SIDE.home, ([] as Kind[]).concat(...Array(2 + s.n).fill(['snapper', 'snapper', 'quillback', 'mulcher'])), 'w'); }
    },
    outro: 'The column broke up on the canyon road. The Reedwalker is still standing on the ledge, looking down at the crack.',
  }),
  job(27, 2, {
    name: 'The Last Verse', side: 1, foe: 2, map: 23, diff: 2, dusk: .3, teaches: 'Everything Veyl on a large map, the High Beacon, the Lyre and the Cantus, holding three Choir Stones at once, and one choice',
    brief: 'The Chorus is going to sing the crack shut. Wake a High Beacon and grow a Lyre or a Cantus at the Skyloft or the Choir Stone; nothing smaller lasts long enough. Raise a Choir Stone on each of the three marked spots around the crack. The song needs your voice too, so stand between the Stones and keep all three standing for three minutes while the Gloam attacks with everything it has.',
    allow: [...VEYL_ALL], units: VEYL_UNITS, raids: false, auto: true, clockLabel: 'The verse ends in',
    objectives: [
      { text: () => 'Wake a High Beacon and grow a Lyre or a Cantus', done: g => nB(g, 'highbeacon') > 0 && nU(g, 'lyre') + nU(g, 'cantus') > 0 },
      { text: g => `Raise a Choir Stone on each marked spot (${spots(g)}/3)`, done: g => (g.ms.raised || 0) > 0 },
      { text: g => g.ms.raised ? `Stand between the Stones and hold all three (${mmss(180 - (g.ms.hold || 0))})` : 'Stand between the Stones and hold all three', done: g => (g.ms.hold || 0) >= 180 },
      { text: g => g.ms.turn ? 'Stop singing: walk out from between the Stones' : 'Finish the verse', done: g => g.ms.out === 1 },
    ],
    setup: g => { hush(g, SIDE.home, 300); },
    tick: (g, s, dt) => {
      const c = roadPt(ROAD.len * .52, 34), b = body(g), inRing = near(b, c[0], c[1], 55), big = nB(g, 'highbeacon') > 0 && nU(g, 'lyre') + nU(g, 'cantus') > 0;
      if (big) s.big = 1;
      if (spots(g) >= 3 && s.big) s.raised = 1;
      if (s.raised && !s.turn) held(s, 'hold', dt, spots(g) >= 3 && inRing);
      s.t0 = (s.t0 || 0) + dt;
      once(g, s, 'l1', s.t0 > 3, H5, 'THREE STONES AROUND THE CRACK. EVERY VOICE WE HAVE. THEN THE GLASS CLOSES.');
      once(g, s, 'l1b', spots(g) >= 3 && !s.big, H5, 'THE STONES ARE UP, BUT THE SONG NEEDS A BIG VOICE OVER THEM. A LYRE OR A CANTUS. WE WAIT FOR IT.', 'al');
      once(g, s, 'l2', !!s.raised, QM, '(on the yard channel) The claim is impaired. Clause 9 is in the queue.', 'al');
      once(g, s, 'lr', !!s.raised && !s.turn && !!b && !inRing && (s.hold || 0) > 5, H5, 'THE SONG NEEDS YOUR VOICE. STAND BETWEEN THE STONES.', 'al');
      if (s.raised && !s.p) { s.p = 1; hush(g, SIDE.home, g.time + 20); }
      // The turn. The verse has a minute left, and Held Fifth says where the glass stops: nowhere. Staying finishes the verse and buries the yard.
      if ((s.hold || 0) >= 180 && !s.turn) { s.turn = 1; s.tt = 0; s.away = 0; say(g, H5, 'ONE MINUTE MORE. THEN ALL THE OPEN GROUND TURNS TO GLASS. ALL OF IT. THE YARD TOO.', 'al'); }
      if (s.turn === 1) {
        s.tt += dt;
        once(g, s, 'l4', s.tt > 6, PB, '[PAID VERSION] ...AND THE SMALL LOUD ONES [TRANSLATION: HUMANS] GO UNDER THE GLASS WITH THE REST.', 'al');
        once(g, s, 'l5', s.tt > 14, PIM, '(on the radio, faint) Nineteen? The ground by the fence has gone hard and shiny. Aggie wants to know if that\'s you.', 'al');
        once(g, s, 'l6', s.tt > 30, H5, 'STAY. HOLD THE NOTE. IT IS NEARLY DONE.', 'al');
        countdown(g, s, dt, 60);
        if (b && !inRing) s.away += dt; else s.away = 0;
        if (s.away >= 2) {
          s.turn = 2; s.out = 1; s.lose = 0; g.shake = 1; g.pipe.flash = 1;
          const st = g.ownB('choir', false, me(g)).sort((p, q) => Math.hypot(p.pos.x - b!.pos.x, p.pos.z - b!.pos.z) - Math.hypot(q.pos.x - b!.pos.x, q.pos.z - b!.pos.z))[0]; if (st && g.ownB('choir', false, me(g)).length > 1) g.damage(st, 1e7, null);
          say(g, H5, 'YOU HAVE LEFT THE SONG. COME BACK.', 'al');
        }
      }
    },
    outro: 'You walked out of the song, and the glass stopped short of the yard. Held Fifth did not follow you. The Gloam came up through the gap and took the nearest Stone, and your body with it.',
    fail: g => g.ms.clock !== undefined && g.ms.clock <= 1 ? 'The verse finished. The glass closed over the crack, the canyon and the yard. Aggie and Pim are under it.' : 'The Stones fell. The crack is still open.',
    cutOut: ['lastverse'],
  }),
];
/** The three marked spots around the crack for The Last Verse, and how many have a Choir Stone on them. */
const crackSpots = () => [-30, 0, 30].map(k => { const c = roadPt(ROAD.len * .52 + k, 34 + (k ? -14 : 16)); return c; });
const spots = (g: Game) => crackSpots().filter(([x, z]) => g.ownB('choir', true, me(g)).some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 16)).length;

// ================================================================ Act 3: Grow
// Eleven jobs, one new piece of the Gloam each: Buds and a second Cap (28), the Warren and Flux (29), Puffballs against fliers (30), digging in
// (31), the Old Growth and high ground in the lanes (32), the Elder Cap and the Rot Den (33), the Tusk Hollow, Keepers and Lobbers (34), Wing
// Spires and Drifters (35), scouting a hidden map (36), Deep Roots and the Ancient Cap (37), all of it (38).
const ACT3: Mission[] = [
  job(28, 3, {
    name: 'Rooted', side: 2, foe: 1, map: 13, diff: 0, dusk: .35, teaches: 'Grazers, the Mother Cap and its Buds, rooting buildings, the Bloom, a second Cap',
    brief: 'You wake up as a Gloam Grazer, and the Gloam talks to you in Moss\'s voice. A Grazer chews ore. Each Gloam building is a Grazer that puts down roots, so building costs a body. A Mother Cap ripens three Buds, one every seven seconds, and they all hatch at once. Your fighters run faster and heal on the Bloom. Root a second Mother Cap on another ore field: it is a second base, and it spreads Bloom of its own.',
    allow: ['sporesac', 'mothercap'], units: ['grazer', 'snapper'], raids: false, auto: false, cutIn: ['longshift'],
    objectives: [
      { text: g => `Chew 200 ore (${Math.min(200, Math.floor(banked(g)))}/200)`, done: g => banked(g) >= 200 },
      { text: () => 'Root a Spore Sac (press 2)', done: g => nB(g, 'sporesac') > 0 },
      { text: g => g.ms.used ? 'Let the Mother Cap ripen a new set of Buds' : 'Hatch the Buds on the Mother Cap (press E at the Cap)', done: g => g.ms.full === 1 },
      { text: g => `Root a Mother Cap on a second field (${Math.min(2, caps(g).length)}/2)`, done: g => caps(g).length >= 2 },
    ],
    // Snappers come from a Warren, which this job does not have yet, so the Gloam starts the player with four of its own.
    setup: g => { hush(g, SIDE.home); const [x, z] = homeOf(g, SIDE.out); for (let i = 0; i < 4; i++) { const u = g.spawn('snapper', SIDE.out, x - 6 + i * 2, z + 8); u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; } },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt;
      const cs = caps(g, true); if (cs.some(b => b.buds !== undefined && b.buds < 3)) s.used = 1; if (s.used && cs.some(b => (b.buds || 0) >= 3 && b.queue.length === 0)) s.full = 1;
      once(g, s, 'l1', s.t0 > 2, MO, 'Chewing is the same as drilling. Walk it to the Cap, same as the Headframe. You\'ll pick it up.');
      once(g, s, 'l2', s.t0 > 16, GL, 'MIND YOUR STEP. LIFT WITH YOUR LEGS. YOU HAVE SIX.');
      once(g, s, 'l3', !!s.full, MO, 'Everything hatches together down here. Nobody waits in a queue. I like it.');
      if (!s.w && s.t0 > 200) { s.w = 1; send(g, SIDE.home, ['cantor', 'cantor', 'lancer'], 'w'); say(g, MO, 'Three Veyl coming to burn us out. Snappers bite. Go on.', 'al'); }
      // Until the second Cap is up, the Chorus comes back every three minutes with more.
      if (s.w && caps(g).length < 2 && s.t0 > (s.next || 380)) { s.next = s.t0 + 180; s.n = (s.n || 0) + 1; send(g, SIDE.home, ([] as Kind[]).concat(...Array(1 + s.n).fill(['cantor', 'cantor', 'lancer'])), 'w'); }
    },
    outro: 'The Bloom reaches the canyon wall. Moss is still running his book, and you are on it.',
  }),
  job(29, 3, {
    name: 'Two to a Bud', side: 2, foe: 0, map: 3, diff: 1, dusk: NIGHT, charter: 'home', teaches: 'The Warren, Snappers, the Vent Bladder and Flux, Gloam upgrades, the Stinger Stalk',
    brief: 'Charter Security has landed. They wear the same Ironhold kit as Aggie\'s crew, in company grey, and the Quartermaster runs them. Three survey teams are mapping the Bloom. Grow a Warren so each Bud hatches two Snappers. Swell a Vent Bladder over a vent and send Grazers to carry the Flux home; Quick Legs at the Warren needs it. Then hunt all three teams down before the survey finishes.',
    allow: G2, units: ['grazer', 'snapper'], raids: false, auto: false, clockLabel: 'Survey done in',
    objectives: [
      { text: () => 'Grow a Warren', done: g => nB(g, 'warren') > 0 },
      { text: () => 'Swell a Vent Bladder over a vent', done: g => nB(g, 'ventbladder') > 0 },
      { text: g => `Carry 100 Flux home (${Math.min(100, Math.floor(g.ms.fluxIn || 0))}/100)`, done: g => (g.ms.fluxIn || 0) >= 100 },
      { text: () => 'Learn an upgrade (Fat Buds, Long Tongues or Quick Legs)', done: g => upped(g) },
      { text: g => `Wipe out the survey teams (${['s0', 's1', 's2'].filter(k => left(g, k)).length} left)`, done: g => !left(g, 's0') && !left(g, 's1') && !left(g, 's2') },
    ],
    setup: g => { hush(g, SIDE.home); const st = MAP.sites || []; [st[1], st[2], st[3]].forEach((p, i) => { if (p) outpost(g, SIDE.home, p[0], p[1], [], ['linesman', 'linesman', 'linesman', 'longshot'], 's' + i); }); },
    tick: (g, s, dt) => {
      countdown(g, s, dt, 900); s.t0 = (s.t0 || 0) + dt; fluxIn(g, s);
      once(g, s, 'l1', s.t0 > 3, QM, '(Charter Security channel) Survey teams, please log all biological liabilities.');
      once(g, s, 'l2', nB(g, 'warren') > 0, MO, 'Two Snappers to a Bud. The Charter would love you.');
      once(g, s, 'l3', s.t0 > 40, MO, 'Those aren\'t Aggie\'s lot. Their boots are too clean.');
      once(g, s, 'l4', nB(g, 'ventbladder') > 0, MO, 'The gas comes up into the bladder and the Grazers drink it. Don\'t ask me how it gets out again.');
    },
    outro: 'No survey team made it home. Charter Security answers to head office, not to Aggie, and head office wants the glass.',
    fail: 'The survey finished. Charter Security knows where the Bloom is now.',
  }),
  job(30, 3, {
    name: 'The Garden', side: 2, foe: 1, map: 8, diff: 1, teaches: 'The Quill Garden, Quillbacks, the Blister Bed, Blisters, the Puffball against fliers, Volatile Sap',
    brief: 'Capwood, at night. The Gloam grew this wood in the weeks since the canyon opened, and its caps stand taller than a Headframe. Held Fifth\'s Chorus is singing glass over the wood from three Choir Stones at the yard end, and Veyl Prisms fly over to burn the Bloom off. Grow a Quill Garden for Quillbacks, which shoot from range and hit fliers, and a Blister Bed for Blisters, which run in and burst. A Puffball shoots fliers out of the sky. Break the Ward Pylon first, then all three Stones.',
    allow: G3, units: ['grazer', 'snapper', 'quillback', 'blister'], raids: false, auto: false,
    objectives: [
      { text: () => 'Grow a Quill Garden', done: g => nB(g, 'quillgarden') > 0 },
      { text: () => 'Grow a Blister Bed', done: g => nB(g, 'blisterbed') > 0 },
      { text: () => 'Grow a Puffball', done: g => nB(g, 'puffball') > 0 },
      { text: g => g.ms.air ? `Shoot down the Prisms over the Bloom (${left(g, 'air')} left)` : 'Shoot down the Prisms over the Bloom', done: g => g.ms.air === 1 && !left(g, 'air') },
      { text: () => 'Break the Ward Pylon', done: g => !g.ownB('wardpylon', false, them(g)).length },
      { text: g => `Silence the Choir Stones (${hq(g, them(g)).length} left)`, done: g => !hq(g, them(g)).length },
    ],
    setup: g => { g.addBuilding('wardpylon', SIDE.home, -12, 6, true); g.addBuilding('choir', SIDE.home, -14, -14, true); g.addBuilding('choir', SIDE.home, 12, -22, true); hush(g, SIDE.home, 360); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt;
      once(g, s, 'l1', s.t0 > 4, H5, 'YOU ARE WITH THE GLOAM NOW. WE SAW YOU GO DOWN.', 'al');
      once(g, s, 'l2', nU(g, 'blister') > 0, MO, 'Fifty ore says you flinch when you send these at the Veyl.');
      once(g, s, 'l3', !g.ownB('wardpylon', false, them(g)).length, MO, 'You didn\'t flinch. I owe you fifty.');
      once(g, s, 'l4', hq(g, them(g)).length === 1, PB, 'THIS IS IMPOLITE OF YOU.');
      // Prisms over the Bloom from the fourth minute, and again every three minutes until a set of them is shot down.
      if (!(s.air === 1 && !left(g, 'air')) && s.t0 > (s.next || 240)) { s.next = s.t0 + 180; s.air = 1; s.n = (s.n || 0) + 1; send(g, SIDE.home, Array(2 + s.n).fill(vk('prism', 'lancer')), 'air', homeOf(g, me(g))); say(g, MO, 'Glass fliers. They burn whatever they hover over. Puffballs pop them.', 'al'); }
    },
    target: g => g.ownB('wardpylon', false, SIDE.home)[0] || null,
    outro: 'The three Stones have gone quiet. Held Fifth knew it was you the whole time.',
  }),
  job(31, 3, {
    name: 'Under the Road', side: 2, foe: 0, map: 10, diff: 1, dusk: NIGHT, charter: 'home', teaches: 'Dig In, unseen bodies, ambushes, the Charter\'s detectors',
    brief: 'A Charter Security column is going to walk up the road to burn the Bloom. Learn Dig In at the Mother Cap: then Ctrl puts a Gloam body under the ground, where nobody can see it unless a detector is near, but it cannot move. Dig six bodies into the middle of the road, let the column walk onto them, and break it. Kill the Surveyor first; it is a detector.',
    allow: G3, units: ['grazer', 'snapper', 'quillback', 'blister'], raids: false, auto: false,
    objectives: [
      { text: () => 'Learn Dig In at the Mother Cap', done: g => !!g.upOf(me(g)).gdig },
      { text: g => `Dig six bodies into the road (Ctrl) (${Math.min(6, dugOnRoad(g))}/6)`, done: g => dugOnRoad(g) >= 6 },
      { text: g => g.ms.col ? `Break the Charter column (${left(g, 'col')} left)` : 'Wait for the Charter column', done: g => g.ms.col === 1 && !left(g, 'col') },
    ],
    setup: g => { hush(g, SIDE.home); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt;
      once(g, s, 'l1', s.t0 > 3, MO, 'Old trick. Lie in the road, wait for boots. I did it on the bus once and it worked then too.');
      once(g, s, 'l2', dugOnRoad(g) > 0, GL, 'UNDER THE ROAD IT IS WARM AND DARK. WE CAN WAIT A LONG TIME.');
      // The column leaves the yard once six are dug in, or at the eighth minute either way. With a Surveyor over it, a dug-in body shows up.
      if (!s.col && (dugOnRoad(g) >= 6 || s.t0 > 480)) { s.col = 1; send(g, SIDE.home, ['breacher', 'breacher', 'linesman', 'linesman', 'linesman', 'linesman', 'patch', 'longshot', 'longshot', 'surveyor', 'dustbike', 'dustbike'], 'col'); say(g, QM, '(Charter Security channel) Column, proceed to the biological liability and remove it. Surveyor, look down.', 'al'); }
      once(g, s, 'l3', !!s.col && !g.units.some(u => u.alive && u.team === them(g) && u.kind === 'surveyor'), MO, 'Their Surveyor is down. Now they can\'t see us coming up out of the road.');
      if (s.col && left(g, 'col') && s.t0 > (s.next || s.t0 + 240)) { s.next = s.t0 + 240; send(g, SIDE.home, ['breacher', 'linesman', 'linesman', 'linesman', 'patch', 'surveyor'], 'col'); }
    },
    outro: 'The column went into the ground on the road and did not come out. The Charter will send a bigger one with more Surveyors.',
  }),
  job(32, 3, {
    name: 'Under the Caps', side: 2, foe: 0, map: 8, diff: 1, charter: 'home', teaches: 'The Old Growth and Hide; high ground for the Gloam: Quillbacks on a root shelf over a lane, out of sight from below; three lanes and a crew on each',
    brief: 'Charter Security has sold the fallen cap in Capwood to a buyer off-world, as building timber. Three cutting crews are coming from the yard end to saw it up, one down each lane, and each crew that reaches the cap starts cutting through its root pillars. Grow an Old Growth and learn Hide 1 there: every Gloam body on the ground then takes more to kill. Each side lane passes a root shelf. Quillbacks on top of a shelf shoot down into the lane, and nobody in the lane can see them until they climb the ramp. Put four Quillbacks up on a shelf, break each crew before it gets to the cap, and keep the fallen cap in one piece.',
    allow: G3, units: ['grazer', 'snapper', 'quillback', 'blister'], raids: false, auto: false, cutIn: ['timber'],
    objectives: [
      { text: () => 'Grow an Old Growth and learn Hide 1 there', done: g => nB(g, 'oldgrowth') > 0 && !!g.upOf(me(g)).garmor },
      { text: g => `Put four Quillbacks on top of a root shelf (${Math.min(4, onShelf(g))}/4)`, done: g => onShelf(g) >= 4 },
      { text: g => g.ms.crew ? `Stop the cutting crews (${Math.min(3, g.ms.broke || 0)}/3)` : 'Stop the cutting crews when they come', done: g => (g.ms.broke || 0) >= 3 },
      { text: g => `Keep the fallen cap in one piece (${capLeft(g)}%)`, done: g => (g.ms.broke || 0) >= 3 && capLeft(g) > 0 },
    ],
    setup: g => { hush(g, SIDE.home); pillars(g); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; const up = onShelf(g), [cx, cz] = capAt(), n = s.broke || 0;
      // One crew at a time: the middle lane first, then the north lane, then the south lane. The first leaves the yard at the fifth minute, or
      // 25 s after four Quillbacks are up on a shelf; each one after it 45 s after the last is broken.
      if (up >= 4 && !s.ready) s.ready = s.t0 + 25;
      if (!s.live && n < 3 && s.t0 > (s.next ?? Math.min(300, s.ready || 300))) {
        const lane = lanes()[n], crew: Kind[][] = [['breacher', 'linesman', 'linesman', 'linesman', 'dustbike', 'surveyor'], ['breacher', 'linesman', 'linesman', 'linesman', 'longshot', 'dustbike', 'surveyor'], ['breacher', 'breacher', 'linesman', 'linesman', 'linesman', 'longshot', 'patch', 'surveyor']];
        s.live = 1; s.crew = 1; sendOver(g, SIDE.home, crew[n], 'crew' + n, lane, [cx, cz]);
        say(g, QM, ['(Charter Security channel) Cutting crew one, middle lane. Bring back every length. Noted.', '(Charter Security channel) Crew two, take the north lane. Crew one has not reported back.', '(Charter Security channel) Crew three, south lane. Please report back.'][n], 'al');
      }
      if (s.live && !left(g, 'crew' + n)) { s.live = 0; s.broke = n + 1; s.next = s.t0 + 45; }
      // A crew at the cap cuts the root pillar nearest it, harder the more of them there are.
      const cutters = s.live ? leftNear(g, 'crew' + n, [cx, cz], 13) : 0;
      if (cutters) { const ps = pillars(g).filter(q => q.alive), w = (watched.get(g)?.['crew' + n] || []).filter(u => u.alive && near(u, cx, cz, 13)), mx = w.reduce((a, u) => a + u.pos.x, 0) / w.length, mz = w.reduce((a, u) => a + u.pos.z, 0) / w.length;
        const q = ps.sort((a, b) => Math.hypot(a.x - mx, a.z - mz) - Math.hypot(b.x - mx, b.z - mz))[0]; if (q) g.damageProp(q, 5 * cutters * dt, null); }
      if (pillars(g).length && capLeft(g) <= 0) s.lose = 1;
      once(g, s, 'l1', s.t0 > 3, MO, 'There\'s a root shelf by each side lane. Put the Quillbacks up top and let the crew walk past underneath.');
      once(g, s, 'l2', !!g.upOf(me(g)).garmor, MO, 'Hide. They need more bullets for each of us now, and bullets cost them money. I like that.');
      once(g, s, 'l3', up >= 4, GL, 'WE ARE ON THE SHELF. THEY ARE IN THE LANE. THEY HAVE NOT LOOKED UP.');
      once(g, s, 'l4', cutters > 0, GL, 'THEY ARE CUTTING THE CAP.', 'al');
      once(g, s, 'l5', n >= 3, MO, 'Not one length. I had three to one they\'d get it. Pay me nothing, I\'m used to it.');
    },
    fail: g => g.ms.lose && capLeft(g) <= 0 ? 'A crew cut through a root pillar and the fallen cap came down. The buyer is very pleased.' : 'The Mother Cap is burnt. The crews had the wood to themselves.',
    outro: 'All three crews are down in the lanes and the fallen cap is in one piece. The buyer has asked for a refund.',
  }),
  job(33, 3, {
    name: 'Elder', side: 2, foe: 1, map: 8, diff: 1, teaches: 'Ripening the Mother Cap into an Elder Cap, the Rot Den, Smothers and Rot Mind, Seeders, finding unseen Mutes',
    brief: 'The Chorus has Mutes in the Bloom, which nobody sees without a detector, and a Bell under the fallen cap on the middle lane. Ripen the Mother Cap into an Elder Cap (N at the Cap, with a Warren standing): that opens the second tier. Grow a Rot Den. A Smother spends energy on Rot Mind (E), which takes an enemy body for twelve seconds (not a huge one). Take the Bell with it. A Puffball, or a Drifter ripened into a Lookout Sac, shows the Mutes.',
    allow: G5, units: ['grazer', 'snapper', 'quillback', 'blister', 'keeper', 'smother', 'seeder'], raids: false, auto: false, cutIn: ['elder'],
    objectives: [
      { text: () => 'Ripen the Mother Cap into an Elder Cap (N at the Cap)', done: g => g.ownB('eldercap', true, me(g)).length > 0 },
      { text: () => 'Grow a Rot Den, a Smother and a Seeder', done: g => nB(g, 'rotden') > 0 && nU(g, 'smother') > 0 && nU(g, 'seeder') > 0 },
      { text: () => 'Take the Veyl Bell with Rot Mind (E, as a Smother)', done: g => !!g.ms.c_mind },
      { text: g => `Kill the Mutes in the Bloom (${left(g, 'mute')} left)`, done: g => !left(g, 'mute') },
    ],
    setup: g => {
      hush(g, SIDE.home);
      const [hx, hz] = homeOf(g, SIDE.out), mutes: Unit[] = []; for (let i = 0; i < 4; i++) { const u = g.spawn(vk('mute', 'cantor'), SIDE.home, hx + 24 * Math.cos(i * 1.6), hz + 24 * Math.sin(i * 1.6)); hide(u); u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; mutes.push(u); } track(g, 'mute', mutes);
      const c = capAt(), w = g.spawn(vk('bell', 'lancer'), SIDE.home, c[0], c[1]); w.order = { type: 'guard', x: c[0], z: c[1] };
    },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; usedAb(g, s, 'mind');
      once(g, s, 'l1', s.t0 > 3, MO, 'Something keeps cutting Grazers in half out there and I can\'t see what. I\'m not paying out on that.');
      once(g, s, 'l2', g.ownB('eldercap', true, me(g)).length > 0, GL, 'WE ARE OLDER NOW. OLDER THINGS GROW HERE.');
      once(g, s, 'l3', nU(g, 'seeder') > 0, MO, 'The Seeder throws husks. They bite once and fall over. Like my brother-in-law.');
      once(g, s, 'l4', !!s.c_mind, H5, 'THE BELL IS RINGING AT US. WHAT DID YOU DO TO IT.', 'al');
      // The Mutes go for the Grazers on the field from the third minute; the Chorus pushes every four minutes after the sixth.
      if (!s.hunt && s.t0 > 180) { s.hunt = 1; for (const u of watched.get(g)?.mute || []) if (u.alive) { const [x, z] = homeOf(g, me(g)); u.order = { type: 'raid', x, z }; } }
      if (s.t0 > (s.next || 360)) { s.next = s.t0 + 240; s.n = (s.n || 0) + 1; send(g, SIDE.home, ([] as Kind[]).concat(...Array(1 + s.n).fill(['cantor', 'cantor', 'lancer', 'lancer'])), 'w'); }
    },
    outro: 'The Mutes are dead and the Bell is rolling about with no idea what happened to it. The Gloam has grown its second tier.',
  }),
  job(34, 3, {
    name: 'What It Remembers', side: 2, foe: 1, map: 24, diff: 1, dusk: DAY, teaches: 'The Tusk Hollow, Mulchers and their charge, Keepers and Spore Pods, the Shell Pit and Lobbers, the Overgrowth (G), Swarm Lead plans',
    brief: 'First Stone, large. The oldest Veyl site on Tithe sits behind the yard end, past two old glass walls across the road. Your Cap is an Elder Cap already. A Keeper plants Spore Pods (E), which carry the Bloom with them; the Bloom has to reach the walls before anything can grow there. Grow a Tusk Hollow and send Mulchers through the walls. A Shell Pit grows Shellbacks, which ripen into Lobbers (R) once Lobber Ripening is learned. Then get a Mulcher to the First Stone. The Overgrowth builds for you on this job (G), and the Swarm Lead pitches plans.',
    allow: G6, units: [...GLOAM_UNITS.filter(k => !['gnatwing', 'bloater', 'hooksail', 'sower'].includes(k))], raids: false, auto: true,
    objectives: [
      { text: () => 'Plant a Spore Pod with a Keeper (E)', done: g => nB(g, 'sporepod') > 0 },
      { text: () => 'Grow a Tusk Hollow', done: g => nB(g, 'tuskhollow') > 0 },
      { text: () => 'Ripen a Shellback into a Lobber (R)', done: g => nU(g, 'lobber') > 0 },
      { text: g => `Break through the glass walls (${Math.min(6, propDown(g, 'Glass wall'))}/6 sections)`, done: g => propDown(g, 'Glass wall') >= 6 },
      { text: () => 'Get a Mulcher to the First Stone', done: g => g.ms.stone === 1 },
    ],
    setup: g => { hush(g, SIDE.home, 420); elder(g); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt;
      if (g.own('mulcher', me(g)).some(u => near(u, -40, -4, 16))) s.stone = 1;
      once(g, s, 'l1', nU(g, 'mulcher') > 0, MO, 'Swarm Lead here. Straight through the wall. Z for yes. Old habits.');
      once(g, s, 'l1b', nU(g, 'lobber') > 0, MO, 'The Lobber throws its sac over walls. Point at the spot and it lands there. Mostly.');
      once(g, s, 'l2', propDown(g, 'Glass wall') >= 3, GL, 'THE WALLS ARE OLD. THEY WERE SUNG OVER US. WE REMEMBER THE SINGING.');
      once(g, s, 'l3', !!s.stone, GL, 'THIS IS WHAT HAPPENED BEFORE THE GLASS.');
    },
    outro: 'At the First Stone the Gloam showed you what happened nine hundred years ago. The Gloam lived on the surface before the Veyl came.',
    cutOut: ['beforeglass'],
  }),
  job(35, 3, {
    name: 'Wings', side: 2, foe: 0, map: 20, diff: 1, dusk: DUSK, charter: 'home', teaches: 'The Wing Spire, Gnatwings and Bloaters, uprooting a Spore Sac into a Drifter, Belly Sacs and carrying bodies',
    brief: 'Charter Security has a drill on the island south of the road, with Gadflies over it. Your Cap is an Elder Cap already. Grow a Wing Spire for Gnatwings, which bite anything, and Bloaters, which only hit fliers. Clear the Gadflies. A Spore Sac can pull up its roots and float off as a Drifter (N at the Sac); with Belly Sacs learned at the Cap it takes on eight beds of bodies (E) and lets them out (C). Carry four bodies to the island and break the drill.',
    allow: G7, units: GLOAM_UNITS.filter(k => !['hooksail', 'sower'].includes(k)), raids: false, auto: false,
    objectives: [
      { text: () => 'Grow a Wing Spire', done: g => nB(g, 'wingspire') > 0 },
      { text: g => `Shoot down the Gadflies over the island (${left(g, 'sky')} left)`, done: g => g.ms.sky === 1 && !left(g, 'sky') },
      { text: () => 'Float a Spore Sac off as a Drifter and learn Belly Sacs', done: g => nU(g, 'drifter') > 0 && !!g.upOf(me(g)).gbelly },
      { text: () => 'Let four bodies out of a Drifter on the island (C)', done: g => !!g.ms.landed },
      { text: g => `Break the Charter drill on the island (${standing(g, 'drill')} left)`, done: g => !standing(g, 'drill') },
    ],
    setup: g => {
      hush(g, SIDE.home); elder(g);
      const [ix, iz] = ISLE; outpost(g, SIDE.home, ix, iz, ['pumpjack', 'watchpost'], ['linesman', 'linesman', 'longshot'], 'drill');
      const fl: Unit[] = []; for (let i = 0; i < 4; i++) { const u = g.spawn('gadfly', SIDE.home, ix + (i % 2) * 4 - 2, iz + Math.floor(i / 2) * 4 - 2); u.order = { type: 'guard', x: ix, z: iz }; fl.push(u); } track(g, 'sky', fl); g.ms.sky = 1;
    },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; castNear(g, s, 'drop', ISLE, 20);
      if (s.c_drop_isle && g.units.filter(u => u.alive && u.team === me(g) && !u.air && !u.inside && near(u, ISLE[0], ISLE[1], 20)).length >= 4) s.landed = 1;
      once(g, s, 'l1', s.t0 > 3, MO, 'An island. They put it on an island. Like that ever stopped anybody with wings.');
      once(g, s, 'l2', nU(g, 'drifter') > 0, GL, 'THE SAC LETS GO OF THE GROUND. THE WIND TAKES IT WHERE WE LOOK.');
      once(g, s, 'l3', !!s.landed, QM, '(Charter Security channel) Biological liability on the island. Raise a claim against the weather.', 'al');
      if (s.t0 > (s.next || 300) && standing(g, 'drill')) { s.next = s.t0 + 240; s.n = (s.n || 0) + 1; send(g, SIDE.home, ([] as Kind[]).concat(...Array(1 + s.n).fill(['linesman', 'linesman', 'breacher', 'gadfly'])), 'w'); }
    },
    outro: 'The drill is in the sea. Moss says he had money on the Drifter sinking, and it didn\'t, and he\'s not happy about it.',
  }),
  job(36, 3, {
    name: 'Behind the Wall', side: 2, foe: 0, map: 430, diff: 1, dusk: DUSK, charter: 'home', plan: 2, teaches: 'Scouting the biggest map as the Gloam: the scout order (H), Drifters as scouts, what is on record, reading towers and tech as a side that will attack late, and taking more ore fields while it waits',
    brief: 'The biggest map. Charter Security has packed up its drill camp and moved, and the Gloam does not know where. Press H and your fastest idle body runs down a road nobody has tried. A Drifter floats over the same ground and over the cliffs. A Charter building a scout has seen stays on the map, and the pause screen lists them and says what they mean. Towers and an Assay Office mean the Charter is staying behind its guns and saving for heavy machines. It will attack late, once, with everything. Do not run at the towers. Root two more Mother Caps on far fields while the Charter waits, hatch more than it can pay for, and be ready when the column comes. The Overgrowth builds for you (G).',
    allow: G7, units: GLOAM_UNITS.filter(k => !['hooksail', 'sower'].includes(k)), raids: false, auto: true,
    objectives: [
      { text: () => 'Send a scout down a road (H)', done: g => g.ms.sent === 1 },
      { text: () => 'Find the Charter camp', done: g => g.intel.knows(me(g)) },
      { text: g => `Get two Charter towers on record (${Math.min(2, onRecord(g, isTower))}/2)`, done: g => onRecord(g, isTower) >= 2 },
      { text: g => `Root two more Mother Caps while the Charter waits (${Math.min(3, g.hqs(me(g)).length)}/3)`, done: g => g.hqs(me(g)).length >= 3 },
      { text: g => g.ms.col ? `Break the Charter column (${left(g, 'col')} left)` : 'Break the Charter column when it comes', done: g => g.ms.col === 2 },
    ],
    setup: g => { hush(g, them(g)); elder(g); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; const foe = them(g), found = g.intel.knows(me(g)), caps = g.hqs(me(g)).length;
      if (scouting(g)) s.sent = 1;
      // The Charter's plan is towers and tech. If its own brain has not put two towers up by the second minute, the job does.
      if (!s.wall && s.t0 > 110) { s.wall = 1; const [x, z] = homeOf(g, foe); for (const [dx, dz] of [[12, 10], [-12, 10]]) if (g.buildings.filter(b => b.alive && b.team === foe && isTower(b.kind)).length < 2) plant(g, foe, 'watchpost', x + dx, z + dz); }
      if (caps >= 3 && !s.capsT) s.capsT = s.t0;
      if (!s.col && hq(g, foe).length && (s.t0 > 780 || (s.capsT && found && onRecord(g, isTower) >= 2 && s.t0 > s.capsT + 40))) { s.col = 1; s.next = s.t0 + 240; send(g, foe, ['gantry', 'gantry', 'breacher', 'breacher', 'breacher', 'linesman', 'linesman', 'linesman', 'linesman', 'linesman', 'linesman', 'patch'], 'col'); say(g, QM, '(Charter Security channel) Forecast complete. All assets are released to the road. Noted.', 'al'); }
      if (s.col === 1 && !left(g, 'col')) { s.col = 2; }
      if (s.col && s.t0 > s.next && s.col !== 2) { s.next = s.t0 + 240; send(g, foe, ['gantry', 'breacher', 'breacher', 'linesman', 'linesman', 'linesman', 'linesman'], 'col'); }
      once(g, s, 'l1', s.t0 > 3, MO, 'They\'ve packed up the drill camp. Charter Security never leaves a job. It moves it somewhere cheaper.');
      once(g, s, 'l2', !!s.sent, GL, 'ONE OF US WALKS. WHAT IT SEES, ALL OF US SEE.');
      once(g, s, 'l3', onRecord(g, isTower) >= 2, MO, 'Towers, and an Assay Office behind them. I know this plan. I used to file it. They sit, they save, and they send everything on one day.');
      once(g, s, 'l4', !!s.l3 && s.t0 > 8, GL, 'LET THEM SIT. WE GROW.');
      once(g, s, 'l5', s.col === 2, MO, 'That was a year of their budget. Twenty says the report blames the weather.');
      once(g, s, 'l6', s.t0 > 150 && !s.sent && !found, GL, 'WE DO NOT KNOW WHERE THEY ARE. PRESS H. ONE OF US GOES TO LOOK.', 'al');
    },
    fail: 'The Mother Cap is burnt. The Charter column arrived and the Gloam had one field to pay for the fight.',
    outro: 'There are three Caps where there was one, and the Charter\'s heavy column is scrap on the road. Moss lost his bet. The incident report blames you by name.',
  }),
  job(37, 3, {
    name: 'Deep Roots', side: 2, foe: 1, map: 1, diff: 1, dusk: .35, teaches: 'The Deep Root and Tunnel Roots, high ground, the Ancient Cap, Needlers',
    brief: 'The Chorus holds the ledge over the canyon road, and nobody climbs up it on foot. Your Cap is an Elder Cap already. Grow a Deep Root: it grows a Tunnel Root at any spot your side can see right now, and bodies walk in one end and out of the other. Fly a Gnatwing or a Drifter over the ledge so you can see it, grow a Tunnel Root on the top and send six bodies through. Then ripen the Cap into an Ancient Cap (it needs a Rot Den) and ripen two Quillbacks into Needlers at a Needle Den. Hold the ledge.',
    allow: G8, units: GLOAM_UNITS.filter(k => !['sower'].includes(k)), raids: false, auto: false,
    objectives: [
      { text: () => 'Grow a Deep Root', done: g => nB(g, 'deeproot') > 0 },
      { text: () => 'Grow a Tunnel Root on top of the ledge', done: g => g.ownB('tunnelroot', true, me(g)).some(b => near(b, LEDGE[0], LEDGE[1], 14) && TR.h(b.pos.x, b.pos.z) > 2) },
      { text: g => `Send six bodies through onto the ledge (${Math.min(6, onLedge(g))}/6)`, done: g => onLedge(g) >= 6 },
      { text: () => 'Ripen the Cap into an Ancient Cap', done: g => g.ownB('ancientcap', true, me(g)).length > 0 },
      { text: g => `Ripen two Quillbacks into Needlers (${Math.min(2, g.ms.needlers || 0)}/2)`, done: g => (g.ms.needlers || 0) >= 2 },
      { text: g => `Hold the ledge (${mmss(150 - (g.ms.hold || 0))})`, done: g => (g.ms.hold || 0) >= 150 },
    ],
    setup: g => { hush(g, SIDE.home); elder(g); const [lx, lz] = LEDGE; outpost(g, SIDE.home, lx, lz, [], ['lancer', 'lancer', 'lancer', 'cantor', 'cantor'], 'top'); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; s.needlers = Math.max(s.needlers || 0, nU(g, 'needler'));
      const hold = onLedge(g) >= 4 && (s.needlers || 0) >= 2 && g.ownB('ancientcap', true, me(g)).length > 0; held(s, 'hold', dt, hold);
      once(g, s, 'l1', s.t0 > 3, MO, 'Up there is where they shoot from. Down here is where we get shot. I\'d rather be up there.');
      once(g, s, 'l2', nB(g, 'deeproot') > 0, GL, 'UNDER THE ROCK THERE IS ALWAYS A WAY. WE KNOW ALL OF THEM.');
      once(g, s, 'l3', onLedge(g) > 0, H5, 'THE GLOAM IS ON THE LEDGE. IT CAME UP OUT OF THE ROCK. THAT IS NOT FAIR.', 'al');
      if (s.t0 > (s.next || 420)) { s.next = s.t0 + 180; s.n = (s.n || 0) + 1; send(g, SIDE.home, ([] as Kind[]).concat(...Array(1 + s.n).fill(['cantor', 'cantor', 'lancer', 'lancer'])), 'w'); }
    },
    outro: 'The ledge is Gloam now. The Chorus was watching the ramp the whole time, and six bodies came up through the rock behind it.',
  }),
  job(38, 3, {
    name: 'Spore Season', side: 2, foe: 0, map: 25, diff: 2, dusk: NIGHT, charter: 'home', teaches: 'Everything Gloam on a large map, the Tall Spire, Sowers and Hooksails',
    brief: 'Drill Site, large, at night. Charter Security has built a drill tower on the Glass Flats, and the hole under it goes deeper than any seam. Your Cap is an Elder Cap already. Ripen it into an Ancient Cap and grow a Hooksail, which drags bodies to it, or ripen a Wing Spire into a Tall Spire and a Bloater into a Sower, which drops Pups. Break the tower, then root a Mother Cap on the shaft so the Bloom reaches open sky.',
    allow: GLOAM_ALL, units: GLOAM_UNITS, raids: false, auto: true,
    objectives: [
      { text: () => 'Ripen the Cap into an Ancient Cap, then grow a Hooksail or a Sower', done: g => g.ownB('ancientcap', true, me(g)).length > 0 && nU(g, 'hooksail') + nU(g, 'sower') > 0 },
      { text: () => 'Break the Charter drill tower', done: g => !propUp(g, 'Drill tower') },
      { text: () => 'Root a Mother Cap by the shaft', done: g => g.ms.sky === 1 },
    ],
    setup: g => { hush(g, SIDE.home, 300); elder(g); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; const [tx, tz] = roadPt(ROAD.len * .3, -30);
      once(g, s, 'l1', s.t0 > 60, QM, 'Charge depth reached. Thank you for your patience.', 'al');
      once(g, s, 'l2', s.t0 > 80, MO, 'Go on. This one\'s even money and I\'m in for everything.');
      if (!propUp(g, 'Drill tower') && caps(g).some(b => Math.hypot(b.pos.x - tx, b.pos.z - tz) < 34) && g.ownB('ancientcap', true, me(g)).length > 0) s.sky = 1;
      once(g, s, 'l3', !propUp(g, 'Drill tower'), AL, 'The asset will be liquidated in line with Clause 9. Kind regards.', 'al');
      // Charter Security pushes at the Bloom every four minutes from the eighth.
      if (s.t0 > (s.next || 480)) { s.next = s.t0 + 240; s.n = (s.n || 0) + 1; send(g, SIDE.home, ([] as Kind[]).concat(...Array(1 + s.n).fill(['linesman', 'linesman', 'breacher', 'longshot', 'dustbike'])), 'w'); }
    },
    outro: 'The Bloom has open sky. Under the drill site there is a bomb big enough to crack the basin open. Clause 9 is the order to set it off.',
    cutOut: ['clause9'],
  }),
];
/** The player's Mother Caps, Elder Caps and Ancient Caps. */
const caps = (g: Game, builtOnly = false) => g.buildings.filter(b => b.alive && b.team === me(g) && (!builtOnly || b.built) && (b.kind === 'mothercap' || b.kind === 'eldercap' || b.kind === 'ancientcap'));
/** Starts the player's first Cap as an Elder Cap (the later Gloam jobs). */
const elder = (g: Game) => { const c = g.ownB('mothercap', true, me(g))[0]; if (c) g.rebuild(c, 'eldercap'); };
/** The player's bodies dug in on the middle of the road (from 30% to 70% of the way along it, within 10 m of it). */
const dugOnRoad = (g: Game) => g.units.filter(u => { if (!u.alive || u.team !== me(g) || !isDug(u)) return false; const dx = u.pos.x - ROAD.x, dz = u.pos.z - ROAD.z, a = dx * ROAD.dx + dz * ROAD.dz; return a > ROAD.len * .3 && a < ROAD.len * .7 && Math.abs(dx * ROAD.dz - dz * ROAD.dx) < 10; }).length;
/** The player's ground bodies on top of the ledge over the Switchback road. */
const onLedge = (g: Game) => g.units.filter(u => u.alive && u.team === me(g) && !u.air && !u.inside && near(u, LEDGE[0], LEDGE[1], 14) && TR.h(u.pos.x, u.pos.z) > 2).length;

// ================================================================ Act 4: Or Else
const ACT4: Mission[] = [
  job(39, 4, {
    name: 'Old Opening', side: 0, foe: 0, map: 21, diff: 1, dusk: NIGHT, charter: 'out', teaches: 'Anti-air: Flak Towers, Flak Kites and the Gantry\'s flak mode; the Surveyor as a flying detector; Ironhold against Ironhold',
    brief: 'Pim\'s receiver pulled your mind out of the Gloam and into a Rigger. Charter Security holds the old Veyl end of Switchback, and the Quartermaster runs it with the build orders you used in Act 1, plus Gadflies: gunships that hide in smoke. A Flak Tower shoots fliers and sees hidden ones near it. Flak Kites are fliers that only shoot fliers. A Gantry can press T to swap its cannons for flak. A Surveyor flies over the fight and sees hidden bodies around it. Shoot down the Charter\'s fliers, then break every Charter Headframe.',
    allow: IRON_ALL, units: IRON_UNITS, raids: false, auto: false, cutIn: ['receiver'],
    objectives: [
      { text: () => 'Build a Flak Tower', done: g => has(g, 'flaktower') },
      { text: () => 'Field a Flak Kite or a Surveyor (Hangar; a Surveyor needs a Lab Bay on it)', done: g => (g.ms.aa || 0) > 0 },
      { text: g => `Shoot down the Charter fliers (${Math.min(8, g.ms.down || 0)}/8)`, done: g => (g.ms.down || 0) >= 8 },
      { text: g => `Break every Charter Headframe (${hq(g, them(g)).length} standing)`, done: g => !hq(g, them(g)).length },
    ],
    // The Charter has Smoke Cloak from the start, and sends Gadflies (with a Hopper drop behind them) every two minutes until eight are down.
    setup: g => { g.upOf(them(g)).smoke = true; },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; s.aa = Math.max(s.aa || 0, nU(g, 'flakkite') + nU(g, 'surveyor'));
      if (s.t0 > (s.next ?? 150) && (s.sentA || 0) - left(g, 'air') < 8 && (s.down || 0) < 8) { s.next = s.t0 + 120; const n = (s.sentA || 0) < 4 ? 2 : 3; s.sentA = (s.sentA || 0) + n + 1; send(g, them(g), [...Array(n).fill('gadfly'), 'hopper'], 'air'); say(g, PIM, n === 2 ? 'Charter gunships coming up the canyon. Two, I think. They keep going see-through.' : 'More gunships. Three this time, and a Hopper behind them.', 'al'); }
      s.down = (s.sentA || 0) - left(g, 'air');
      once(g, s, 'l1', s.t0 > 3, AG, 'They\'re in grey, they\'re fresh, and the Quartermaster has your old build order. Open a different way this time.');
      once(g, s, 'l2', s.t0 > 40, QM, 'I have your opening on file, Nineteen. It was very efficient.', 'al');
      once(g, s, 'l2b', (s.down || 0) >= 8, PIM, 'Eight gunships down. The Charter has stopped sending them.');
      once(g, s, 'l3', hq(g, them(g)).length === 1, PIM, 'One Headframe left. Moss would have had a book on this.');
    },
    outro: 'Switchback is the crew\'s again. The Quartermaster lost to its own copy of your opening, and its gunships are scrap in the canyon.',
  }),
  job(40, 4, {
    name: 'Needle\'s Eye Road', side: 1, foe: 0, map: 0, diff: 1, dusk: DUSK, charter: 'home', teaches: 'The Warden as your own body, dropping the arch from the other side',
    brief: 'Charter Security is marching up the Needle\'s Eye road. Held Fifth\'s Chorus is holding it to protect the yard it planned to bury. Jump into a Warden, hold the road through three columns, and bring the arch down on one of them.',
    allow: [...VEYL_ALL, 'choir'], units: VEYL_UNITS, raids: false, auto: true,
    objectives: [
      { text: () => 'Jump into a Warden', done: g => g.ms.ward === 1 },
      { text: g => `Hold the road against three Charter columns (${Math.min(3, g.ms.done || 0)}/3)`, done: g => (g.ms.done || 0) >= 3 },
      { text: () => 'Bring down the Needle\'s Eye', done: g => !g.props.some(p => p.alive && p.name === 'Needle\'s Eye' && p.y0 > 0) },
    ],
    setup: g => { hush(g, SIDE.home); const [x, z] = roadPt(ROAD.len - 20, 2); g.spawn('warden', SIDE.out, x, z); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; const b = body(g); if (b && b.kind === 'warden') s.ward = 1;
      once(g, s, 'l1', s.t0 > 3, H5, 'WE WERE GOING TO BURY THEM. YOU KNOW THAT. NOW WE HOLD THEIR ROAD.');
      const waves: Kind[][] = [['linesman', 'linesman', 'linesman', 'breacher', 'patch'], ['breacher', 'breacher', 'linesman', 'linesman', 'linesman', 'longshot', 'patch'], ['gantry', 'breacher', 'breacher', 'linesman', 'linesman', 'linesman', 'linesman', 'patch']];
      const n = s.done || 0;
      if (!s.live && n < 3 && s.t0 > (s.next || 70)) { s.live = 1; send(g, SIDE.home, waves[n], 'col'); say(g, 'Watcher', 'GREY BOOTS ON THE ROAD. THEY WALK UNDER THE ARCH.', 'al'); }
      if (s.live && !left(g, 'col')) { s.live = 0; s.done = n + 1; s.next = s.t0 + 90; if (n === 0) say(g, PB, 'SECOND TIME YOU HAVE DROPPED THAT ARCH. STILL GOOD.'); }
      once(g, s, 'l2', (s.done || 0) >= 2, AG, '(on the yard channel) Thanks. Don\'t make it weird.');
    },
    outro: 'The road held. Held Fifth fought for the yard it meant to bury.',
  }),
  job(41, 4, {
    name: 'Rig Breakers', side: 2, foe: 0, map: 29, diff: 1, charter: 'home', props: 'rigs', teaches: 'Three objectives at once with the Swarm Lead',
    brief: 'The Slagworks, large. The old smelter has the only power line on Tithe that reaches the Drill Site, so Charter Security is arming the Deep Charge from here. Three arming rigs stand on far ore fields. Break all three before the charge is armed. The Swarm Lead (Moss) will pitch pushes. Split the swarm or move fast.',
    allow: GLOAM_ALL, units: GLOAM_UNITS, raids: false, auto: true, clockLabel: 'Charge armed in',
    objectives: [
      { text: g => `Break the Deep Charge rigs (${propUp(g, 'Deep Charge rig')} standing)`, done: g => !propUp(g, 'Deep Charge rig') },
    ],
    setup: g => { hush(g, SIDE.home, 360); },
    tick: (g, s, dt) => {
      countdown(g, s, dt, 1260); s.t0 = (s.t0 || 0) + dt; const up = propUp(g, 'Deep Charge rig');
      once(g, s, 'l1', s.t0 > 3, MO, 'Three rigs. I\'ve got you at four to one, same as day one.');
      once(g, s, 'l2', up === 1, QM, 'Rig two offline. Noted. Rig three, please carry on.', 'al');
      once(g, s, 'l3', up === 0, MO, 'That\'s the third rig. Come and see me before you go back up, Nineteen.');
    },
    outro: 'All three rigs are wrecked and the charge can\'t be armed from here. Moss is staying with the Gloam.',
    fail: 'The charge is armed.', cutOut: ['mossstays'],
  }),
  job(42, 4, {
    name: 'Common Ground', side: 0, foe: 0, map: 6, diff: 1, dusk: DUSK, charter: 'out', team: { n: 4, groups: [[0, 1], [2]], facs: [0, 1, 0, -1] },
    teaches: 'Fighting beside a bot ally on a four-start map: covering the ally\'s base, a shared enemy, two bases on the command view',
    brief: 'Crossing. Aggie\'s yard and Held Fifth\'s Chorus hold two starts next to each other on the crossroads, and Charter Security holds the start across from you. The Chorus is a bot ally: it builds and fights on its own, you cannot give it orders, and you see everything it sees. Charter Security goes for the Chorus first, because it is the smaller. When the Watcher calls, you have two minutes to get three fighters to the Choir Stone, or the Chorus gives up its start and leaves. Then break the Charter Headframes together. If the Chorus leaves or loses every Choir Stone, the job is lost.',
    allow: IRON_ALL, units: IRON_UNITS, raids: false, auto: false,
    objectives: [
      { text: g => !g.ms.a1 ? 'Wait for the Charter to move' : !g.ms.a1h ? `Get three fighters to the Choir Stone (${Math.max(0, Math.ceil(120 - (g.ms.a1c || 0)))} s)` : `See off the Charter attack on the Chorus (${left(g, 'a1')} left)`, done: g => g.ms.a1 === 1 && !!g.ms.a1h && !left(g, 'a1') },
      { text: g => `Break the Charter Headframes (${hq(g, SIDE.out).length} standing)`, done: g => !hq(g, SIDE.out).length },
    ],
    setup: g => { hush(g, SIDE.out, 600); },
    tick: (g, s, dt) => {
      s.t0 = (s.t0 || 0) + dt; const ally = allyTeam(g, 1);
      once(g, s, 'l1', s.t0 > 3, AG, 'Never thought I\'d share a fence with a Choir Stone. Don\'t shoot the glass people. They\'re ours today.');
      once(g, s, 'l2', s.t0 > 12, H5, 'WE ARE NEXT TO YOU. WE WILL SING WHERE WE ARE. COME IF WE CALL.', 'al');
      if (!s.a1 && s.t0 > 240 && ally >= 0) { s.a1 = 1; send(g, SIDE.out, ['breacher', 'breacher', 'linesman', 'linesman', 'linesman', 'linesman', 'patch', 'longshot', 'dustbike', 'dustbike'], 'a1', homeOf(g, ally)); say(g, 'Watcher', 'GREY BOOTS ON THE ROAD TO THE CHORUS. MANY OF THEM. WE CANNOT HOLD THEM ALONE.', 'al'); }
      answer(g, s, dt, 'a1', ally, 120);
      once(g, s, 'l3', s.a1 === 1 && !!s.a1h && !left(g, 'a1'), H5, 'THANK YOU. NOW WE GO TO THEM. TOGETHER.', 'al');
      if (s.a1 && s.a1h && !left(g, 'a1') && !s.go) { s.go = 1; hush(g, SIDE.out, g.time + 30); }
      // After the first attack the Charter hits the yard and the Chorus in turn, every four minutes.
      if (s.a1 && s.t0 > (s.next || 480)) { s.next = s.t0 + 240; s.n = (s.n || 0) + 1; const at = s.n % 2 && ally >= 0 ? homeOf(g, ally) : homeOf(g, me(g)); send(g, SIDE.out, ([] as Kind[]).concat(...Array(1 + s.n).fill(['breacher', 'linesman', 'linesman', 'longshot'])), 'w', at); }
      if (ally < 0 || !hq(g, ally).length) { s.allyDown = 1; s.lose = 1; }
    },
    target: g => hq(g, SIDE.out)[0] || null,
    outro: 'The Charter base on the crossroads is down. The yard and the Chorus stood on the same side of a fight, and nobody shot the wrong one.',
    fail: g => g.ms.alone ? 'Nobody from the yard came to the Choir Stone. The Chorus left the crossroads.' : g.ms.allyDown ? 'The Chorus lost its last Choir Stone. The yard is on its own.' : 'The yard fell.',
  }),
  job(43, 4, {
    name: 'Three Voices', side: 0, foe: 0, map: 7, diff: 2, dusk: NIGHT, charter: 'out', team: { n: 8, groups: [[0, 1, 7], [4]], facs: [0, 1, -1, -1, 0, -1, -1, 2] }, clockLabel: 'Order lands in',
    teaches: 'Three sides against one on an eight-start map, two bot allies, attacks on each base in turn, the clock', cutIn: ['threevoices'],
    brief: 'Wheel. The yard, the Chorus and the Gloam hold three starts next to each other: the Chorus on your left, the Gloam on your right. Charter Security holds the start across the hub with enough kit for three crews, and it will hit each of you in turn. Both allies are bots. When the Watcher or Moss calls, you have two and a half minutes to get three fighters to that base, or that ally gives up its start and leaves. Keep both allies standing, and break the Charter Headframes before the order lands in forty minutes.',
    allow: IRON_ALL, units: IRON_UNITS, raids: false, auto: false,
    objectives: [
      { text: g => `Hold off the Charter attack on each base (${Math.min(3, g.ms.held || 0)}/3)`, done: g => (g.ms.held || 0) >= 3 },
      { text: g => `Break the Charter Headframes (${hq(g, SIDE.out).length} standing)`, done: g => !hq(g, SIDE.out).length },
    ],
    setup: g => { hush(g, SIDE.out, 1e9); },
    tick: (g, s, dt) => {
      countdown(g, s, dt, 2400); s.t0 = (s.t0 || 0) + dt; const veyl = allyTeam(g, 1), gloam = allyTeam(g, 2);
      once(g, s, 'l1', s.t0 > 3, MO, 'All three of us on one side. I\'ve got no idea what odds to give on that.');
      once(g, s, 'l2', s.t0 > 10, H5, 'THE GLOAM ON ONE SIDE OF YOU AND US ON THE OTHER. DO NOT MIX US UP.', 'al');
      once(g, s, 'l3', s.t0 > 20, QM, '(Charter Security channel) Three liabilities in one place. That saves on travel.', 'al');
      // Three attacks, one at each base: the Chorus at four minutes, the Gloam at nine, the yard at fourteen. Each counts once it is seen off.
      const plan: [number, number, string, string][] = [[240, veyl, 'Watcher', 'GREY BOOTS ON THE ROAD TO THE CHORUS. COME.'], [540, gloam, MO, 'They\'re coming for the Cap. Get over here, I\'ve got money on us.'], [840, me(g), AG, 'They\'re coming up our road. Everyone back to the yard.']];
      plan.forEach(([at, t, who, line], i) => {
        const k = 'b' + i; if (!s[k] && s.t0 > at && t >= 0) { s[k] = 1; send(g, SIDE.out, ([] as Kind[]).concat(...Array(3 + i).fill(['breacher', 'linesman', 'linesman', 'longshot'])), k, homeOf(g, t)); say(g, who, line, 'al'); }
        if (t !== me(g)) answer(g, s, dt, k, t, 150); else s[k + 'h'] = 1;
        if (s[k] === 1 && s[k + 'h'] && !left(g, k)) { s[k] = 2; s.held = (s.held || 0) + 1; }
      });
      if ((s.held || 0) >= 3 && !s.go) { s.go = 1; hush(g, SIDE.out, g.time + 30); say(g, H5, 'THEY HAVE NOTHING LEFT ON THE ROAD. NOW WE GO TO THEM.', 'al'); }
      if (veyl < 0 || gloam < 0 || !hq(g, veyl).length || !hq(g, gloam).length) { s.allyDown = 1; s.lose = 1; }
    },
    target: g => hq(g, SIDE.out)[0] || null,
    outro: 'The Charter base on the Wheel is gone. The yard, the Chorus and the Gloam broke it together. Moss never did work out the odds.',
    fail: g => g.ms.alone ? 'Nobody from the yard came when an ally called. That ally left the Wheel, and the other two could not hold it.' : g.ms.allyDown ? 'One of your allies lost its last base. The other two could not hold the Wheel alone.' : g.ms.clock !== undefined && g.ms.clock <= 1 ? 'The order landed.' : 'The yard fell.',
  }),
  job(44, 4, {
    name: 'Fourteen Twenty', side: 0, foe: 0, map: 20, diff: 2, dusk: .62, charter: 'home', out: true, noHq: false, teaches: 'Everything, against the clock',
    brief: 'Needle\'s Eye, large, at sunset. Charter Security holds the yard, and the Quartermaster is inside the first Headframe, the one where you banked your first ore. The detonation order lands in forty minutes and nothing can stop it. Break that Headframe before it lands, so nobody is left to carry the order out.',
    allow: IRON_ALL, units: IRON_UNITS, raids: false, auto: false, clockLabel: 'Order lands in',
    objectives: [
      { text: () => 'Break the first Headframe', done: g => g.ms.first === 1 },
    ],
    setup: g => { hush(g, SIDE.home, 240); const h = g.ownB('headframe', false, SIDE.home)[0]; if (h) { h.maxHp *= 2; h.hp = h.maxHp; (g as any)._first = h; } },
    tick: (g, s, dt) => {
      countdown(g, s, dt, 2400); s.t0 = (s.t0 || 0) + dt;
      const h = (g as any)._first as Building | undefined; if (h && !h.alive) s.first = 1;
      once(g, s, 'l1', s.t0 > 3, QM, 'Liquidation is scheduled for fourteen twenty. I\'ve put the kettle on.', 'al');
      once(g, s, 'l2', s.t0 > 30, AG, 'That Headframe is where you banked your first pack. I poured its footings myself, so I know it can be broken. Go.');
      once(g, s, 'l2b', s.t0 > 600, QM, 'I don\'t want anything, Nineteen. I count things. Somebody else decides what the count is for.');
      once(g, s, 'l3', s.t0 > 900, H5, 'THE CHORUS IS ON THE NORTH RIDGE. WE SING FOR YOU NOW.');
      once(g, s, 'l4', s.t0 > 1200, MO, 'The swarm is on the road behind you. Don\'t look round, you won\'t like it.');
      once(g, s, 'l5', !!h && h.hp < h.maxHp * .3, QM, 'Closing balance requested. Please hold.', 'al');
      if (s.first && !s.bal) { s.bal = 1; say(g, QM, `Closing balance: ${Math.floor(STORY.oreTotal + g.stats.minedV).toLocaleString('en')} ore. Noted.`); }
    },
    target: g => (g as any)._first || null,
    outro: 'The first Headframe is down and nobody is left to carry out the order. In forty minutes head office will find out.',
    fail: 'The order landed.', cutOut: ['reserve', 'grows', 'invoice'],
  }),
];

// ================================================================ side jobs
const SIDES: Mission[] = [
  { name: 'Moss\'s Book', tag: 'Side job', act: 0, opens: 5, side: 0, foe: 1, out: false, map: 0, diff: 1, dusk: DAY, teaches: 'A skirmish on Moss\'s terms',
    brief: 'Moss has a bet on you: win the classic fight without a single Watchpost. Break all three Choir Stones. Watchposts are off the build menu for this one, so nobody can cheat.',
    allow: IRON_ALL.filter(k => k !== 'watchpost'), units: IRON_UNITS, raids: true, auto: false,
    objectives: [{ text: g => `Smash the Choir Stones without a Watchpost (${3 - g.stones().length}/3)`, done: g => !g.stones().length }],
    tick: (g, s, dt) => { s.t0 = (s.t0 || 0) + dt; once(g, s, 'l1', s.t0 > 3, MO, 'No Watchposts. Not one. Five to one says you crack and build one.'); },
    outro: 'Moss pays out. He says he knew you\'d do it, which is not what he said this morning.' },
  { name: 'Discord', tag: 'Side job', act: 0, opens: 22, side: 1, foe: 1, out: true, map: 3, diff: 1, dusk: .3, teaches: 'Veyl against Veyl',
    brief: 'A second Chorus wants to sing the yard under the glass right now, without waiting. Held Fifth disagrees. Silence every Choir Stone of the other Chorus.',
    allow: [...VEYL_ALL, 'choir'], units: VEYL_UNITS, raids: false, auto: true,
    objectives: [{ text: g => `Silence the other Chorus (${hq(g, them(g)).length} Stones left)`, done: g => !hq(g, them(g)).length }],
    tick: (g, s, dt) => { s.t0 = (s.t0 || 0) + dt; once(g, s, 'l1', s.t0 > 3, H5, 'THEY SING THE SAME SONG AS US, TOO SOON. STOP THEM.'); },
    outro: 'The other Chorus has stopped singing. The yard is still above the glass.' },
  { name: 'Rot', tag: 'Side job', act: 0, opens: 37, side: 2, foe: 2, out: true, map: 3, diff: 1, dusk: .4, teaches: 'Gloam against Gloam',
    brief: 'An older patch of Gloam is rooting on the same ore fields and biting your Grazers. Squash every one of its Mother Caps.',
    allow: GLOAM_ALL, units: GLOAM_UNITS, raids: false, auto: true,
    objectives: [{ text: g => `Squash the old Mother Caps (${hq(g, them(g)).length} left)`, done: g => !hq(g, them(g)).length }],
    tick: (g, s, dt) => { s.t0 = (s.t0 || 0) + dt; once(g, s, 'l1', s.t0 > 3, MO, 'This lot has been down there longer than we have. They smell like old socks.'); },
    outro: 'The old patch is mulch, and its ore fields are yours.' },
];

// ---------------------------------------------------------------- field guide
// The first time a story job puts a new kind of body on the player's side, the feed says what it does and which keys work it. The keys come
// from the kind's own abilities (as the body you drive), so a key that moves moves here too. Each kind gets its line once per job.
const ROLE: Partial<Record<Kind, string>> = {
  rigger: 'Drills ore with the mouse button and carries it to the Headframe. Builds with 2.', linesman: 'Rifle. Shoots ground and air.', breacher: 'Shotgun and a shield. Goes in first.',
  patch: 'Medic. Heals the bodies near it.', sapper: 'Lays Shaft Mines that blow up under enemy feet.', longshot: 'Sniper. Hits hard from far off, slowly.',
  dustbike: 'Fast bike with a gun. Raids and scouts.', piledriver: 'Artillery. Has to anchor to fire, and then cannot move.', gantry: 'Walker with heavy guns.',
  hopper: 'Flier that carries eight beds of bodies.', flakkite: 'Flier that shoots other fliers.', gadfly: 'Fast flier with guns.', surveyor: 'Flying detector: shows unseen bodies near it. No gun.',
  claimbarge: 'Huge flier. Takes over enemy buildings.',
  tender: 'Hums ore into its sling and carries it to the Choir Stone. Sings buildings up with 2.', cantor: 'Runs in and cuts.', lancer: 'Shoots from far off. Hits ground and air.',
  tuner: 'Caster with energy. Shoots ground bodies.', mute: 'Unseen blade. Nobody sees it without a detector.', choirmaster: 'Caster with energy. Burns enemy energy and cracks the air.',
  chord: 'Two Choirmasters joined. Its bolt hits everything around what it shoots.', warden: 'Huge. Slams the ground in front of it.', bell: 'Slow. Breaks the ground in front of it with one loud note.',
  reedwalker: 'Tall enough to walk up cliffs. Its beam sweeps a line on the ground.', knell: 'Rolls an orb that bursts on everything round where it stops.',
  listener: 'Flying detector: shows hidden and dug-in bodies near it.', ferry: 'Flier that carries eight beds of bodies and opens into a song field.',
  swift: 'Fast flier. Only shoots other fliers.', prism: 'Flier with a beam. Burns plated targets.', omen: 'Flier with energy. Shows hidden bodies and leaves traps.',
  lyre: 'Huge flier. Builds Shards that fly out and fight.', cantus: 'Huge flier. Hides every Veyl body under it.',
  grazer: 'Chews ore and carries it to the Cap. Roots into a building with 2; the building uses the Grazer up.', snapper: 'Small and fast. Two hatch from each Bud.',
  quillback: 'Shoots quills. Hits ground and air.', blister: 'Runs into a crowd and bursts.', mulcher: 'Huge. Tusks, and a charge that knocks bodies over.',
  keeper: 'Caster with energy. Plants Spore Pods that carry the Bloom, and mends.', shellback: 'Plated. Spits, and can dig in.', lobber: 'Throws a sac of bile over walls.',
  needler: 'Digs in and stabs anything that walks over it.', smother: 'Caster with energy. Chokes a spot, or takes an enemy body for a while.', seeder: 'Throws husks that bite once.',
  gnatwing: 'Flier. Bites ground and air.', bloater: 'Flier. Only hits other fliers.', sower: 'Huge flier. Drops Pups on the ground below.', hooksail: 'Flier with energy. Drags bodies to it.',
  drifter: 'A Spore Sac that floated off. With Belly Sacs it carries eight beds of bodies.', lookoutsac: 'Flying detector: shows dug-in and hidden bodies near it.',
};
const keyName = (k: string) => k === 'Mouse0' ? 'left click' : k === 'Mouse2' ? 'right click' : k === 'ControlLeft' ? 'Ctrl' : k.replace(/^Key/, '');
/** The keys a kind's abilities use, as a player reads them: "R Glass Wall, C Ward Hum". */
const keysOf = (k: Kind) => abilitiesOf(k).filter(a => a.hotkey).map(a => `${keyName(a.hotkey)} ${a.name}`).join(', ');
const guided = new WeakMap<Game, Set<string>>();
/** Says the field guide line for every kind on the player's side that has not had one yet this job. */
function guide(g: Game) {
  let seen = guided.get(g); if (!seen) { guided.set(g, seen = new Set()); for (const u of g.units) if (u.team === me(g)) seen.add(u.kind); for (const b of g.buildings) if (b.team === me(g)) seen.add(b.kind); return; }
  for (const u of g.units) { if (!u.alive || u.team !== me(g) || seen.has(u.kind)) continue; seen.add(u.kind); const r = ROLE[u.kind]; if (!r) continue; const ks = keysOf(u.kind); say(g, 'Field guide', `${UNIT[u.kind].name}: ${r}${ks ? ` Keys when you drive it: ${ks}.` : ''}`, 'in'); }
  for (const b of g.buildings) { if (!b.alive || b.team !== me(g) || seen.has(b.kind)) continue; seen.add(b.kind); say(g, 'Field guide', `${BLD[b.kind].name}: ${BLD[b.kind].blurb}.`, 'in'); }
}

/** The 44 story jobs in order, then the side jobs. `STORY_JOBS` story jobs make up the main campaign. */
export const MISSIONS: Mission[] = [...ACT1, ...ACT2, ...ACT3, ...ACT4, ...SIDES];
// An objective stays ticked once it is done. Without this a job could not finish when something done earlier was undone later: Tenders
// killed after the eighth was woken, a Bunkhouse burnt down, a Machine Shop lost in a raid. Timed holds keep their own clocks, so a
// hold that breaks still has to be held again. The first two seconds don't count, while the map and the set are still going up.
for (const m of MISSIONS) { const t = m.tick; m.tick = (g, s, dt) => { t?.(g, s, dt); if (Math.floor(g.time * 2) !== Math.floor((g.time - dt) * 2)) guide(g); }; }
for (const m of MISSIONS) m.objectives = m.objectives.map((o, i) => ({ text: o.text, done: (g: Game) => { const k = '_o' + i; if (g.ms[k]) return true; const d = !!o.done(g); if (d && g.time > 2) g.ms[k] = 1; return d; } }));
export const STORY_JOBS = ACT1.length + ACT2.length + ACT3.length + ACT4.length;
/** Saves count the jobs done as an index into the job list. A save from before the full-depth Act 1 (`st: 2`) counts on the old list of 24;
 *  one from before the full-depth Veyl and Gloam arcs (`st: 3`) on the list of 28; one from before the scouting and command jobs (`st: 4`)
 *  on the list of 38; one from before Cold Furnace and Under the Caps (`st: 5`) on the list of 42. Each is moved to the same next job on the new
 *  list, by name. The jobs added at `st: 5` that come before it open as if done; the two added at `st: 6` open as not done (see loadCamp). */
const LIST3 = ['First Shift', 'Payroll', 'Gas Money', 'Tools of the Trade', 'Night Shift', 'Core Sample', 'Heavy Metal', 'Ground Rules', 'Lamps', 'Air Freight', 'Off the Books', 'Ore Else',
  'Wrong Body', 'Brood', 'Salt Road', 'Old Friends', 'Hold the Note', 'Open Hands', 'The Last Verse', 'Rooted', 'Two to a Bud', 'The Garden', 'What It Remembers', 'Spore Season',
  'Old Opening', 'Needle\'s Eye Road', 'Rig Breakers', 'Fourteen Twenty'];
const NEW5 = ['Desk Job', 'Lost Property', 'Second Cap', 'Behind the Wall'];
/** The 42 story jobs of a `st: 5` save, in its order. */
const LIST5 = ['First Shift', 'Payroll', 'Gas Money', 'Tools of the Trade', 'Night Shift', 'Core Sample', 'Heavy Metal', 'Ground Rules', 'Lamps', 'Air Freight', 'Off the Books', 'Desk Job', 'Lost Property', 'Ore Else',
  'Wrong Body', 'Brood', 'Salt Road', 'Old Friends', 'Quiet Feet', 'Listening Post', 'Hold the Note', 'Second Cap', 'Sky Choir', 'Open Hands', 'Long Stride', 'The Last Verse',
  'Rooted', 'Two to a Bud', 'The Garden', 'Under the Road', 'Elder', 'What It Remembers', 'Wings', 'Behind the Wall', 'Deep Roots', 'Spore Season',
  'Old Opening', 'Needle\'s Eye Road', 'Rig Breakers', 'Common Ground', 'Three Voices', 'Fourteen Twenty'];
/** The jobs added at `st: 6`. A save from before them that has gone past where they sit keeps them as not done. */
const NEW6 = ['Cold Furnace', 'Under the Caps'];
/** The save version this build writes. */
export const SAVE_ST = 6;
export const fromOldSave = (camp: number, st = 3) => {
  const at = (n: string) => { const i = MISSIONS.findIndex(m => m.name === n); return i < 0 ? 0 : i; };
  if (st === 5) return camp >= LIST5.length ? STORY_JOBS : at(LIST5[camp]);
  if (st === 4) { const list4 = LIST5.filter(n => !NEW5.includes(n)); return camp >= list4.length ? STORY_JOBS : at(list4[camp]); }
  const c3 = st === 2 ? (camp < 8 ? [0, 1, 3, 4, 5, 6, 10, 11][camp] : camp + 4) : camp;
  return c3 >= LIST3.length ? STORY_JOBS : at(LIST3[c3]);
};
/** A save's story progress on this build: `camp` story jobs counted in order, less `skip`, the jobs before it that are open but not done (by
 *  name). A save from this version keeps both; an older one lands on the same next job, with the jobs added since that sit before it not done. */
export function loadCamp(camp: number, st: number, skip: unknown = []): { camp: number; skip: string[] } {
  if (st >= SAVE_ST) return { camp: Math.max(0, Math.min(STORY_JOBS, camp | 0)), skip: Array.isArray(skip) ? skip.filter((n): n is string => typeof n === 'string' && MISSIONS.some(m => m.name === n)) : [] };
  let c = Math.min(STORY_JOBS, fromOldSave(camp, st));
  while (c > 0 && NEW6.includes(MISSIONS[c - 1].name)) c--;   // a new job right before the next one is simply the next one
  return { camp: c, skip: NEW6.filter(n => MISSIONS.findIndex(m => m.name === n) < c) };
}
/** The story jobs a progress record counts as done, by name. */
export const doneJobs = (camp: number, skip: string[]) => MISSIONS.slice(0, STORY_JOBS).filter((m, i) => i < camp && !skip.includes(m.name)).map(m => m.name);
export const ACTS = [
  { n: 1, name: 'Dig', side: 'Ironhold Charter' }, { n: 2, name: 'Sing', side: 'Veyl Chorus' }, { n: 3, name: 'Grow', side: 'The Gloam' }, { n: 4, name: 'Or Else', side: 'All three' },
];
/** The two factions a job puts at each end of the map, as [yard end, outpost end]. */
export const missionSides = (m: Mission): [number, number] => m.out ? [m.foe, m.side] : [m.side, m.foe];
/** Charter grey for this job: the team at the named end, once the sides are set. */
export const charterTeam = (m: Mission | null) => !m || !m.charter ? -1 : m.charter === 'home' ? SIDE.home : SIDE.out;
void fac;

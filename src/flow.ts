// Match flow in first person (stage 13): the numbers on the scoreboard, pings and call-outs, the best moment of the match, the choice of
// the next body after a death, and the 3-2-1 at the start. This file holds the rules side and the data; src/flowshow.ts draws it.
//
// Nothing here changes a match nobody plays in. Every entry point returns at once unless a person is in the match (personIn), and none of
// it draws the seeded dice. The tallies are only counts kept beside the match: no rule reads them. Where the rules run (offline, or the
// match server and the page's own host for a Veyl or Gloam skirmish and split screen) the tallies are kept here and sent to the players in
// each snapshot ('fb'); a client only shows what it was sent. Per-match state lives in a WeakMap keyed by the Game.
//
// Pings and call-outs are a person's input. Online they go to the server as commands ('pg', 'co') like every other input, so the replay
// holds them; they change nothing in the match by themselves. A ping that sends the squad ("Go here", "Attack this") uses the squad
// orders that already exist (the middle mouse "send there" order 'M', and the command view's attack order 'a'), and only when the person
// leads the squad, so no bot does anything a person did not ask for.
import type * as THREE from 'three';
import type { Game } from './game';
import { UNIT, BLD, FACTION, SIDE, fac, isUnit, isFighter, type Unit, type Building } from './data';
import { isEnemy, isFriend, MATCH } from './core/sides';
import { KIT, chargedOf } from './kit';
import { meterOf, pidOf, kitState } from './kitplay';
import { sfx, placeNext } from './audio';
import * as T from './terrain';
import { eyeOf } from './moveplay';

/** Pings: the most a player may send in `win` seconds, how long a mark stays (s), how long an enemy body's mark follows it while it is
 *  seen (s), the gap (s) inside which a second tap makes the first a "Danger here", how far the crosshair is read (m), and how near to an
 *  ore seam (m) a ground ping has to land to mark the seam. */
export const PING = { most: 3, win: 5, life: 8, follow: 3, twice: .35, reach: 400, ore: 5, keep: 12, /** stage 15: an enemy body this many degrees or less off the crosshair (anywhere from its feet to its health bar) is marked rather than the ground or ore behind it */ near: 1 };
/** The call-out wheel's eight lines, in wheel order from the top, going round to the right. */
export const CALLS = ['Need healing', 'Group up', 'Attack', 'Defend', 'Charged move ready', 'Thanks', 'Fall back', 'On my way'] as const;
/** The line on the wheel that reads the charged-move meter. */
export const CALL_READY = 4;
/** How long (s) the call-out key is held before the wheel opens; a shorter press does nothing. */
export const WHEEL = { open: .15, dead: 38 };
/** Healing on the scoreboard: a driven body whose role is Support is given the healing done to its side's bodies within `reach` m of it. */
export const HEAL = { reach: 25 };
/** The best moment: the window the score is summed over (s), how long the replay runs (s), how much of it comes after the window's last
 *  kill (s), frames recorded a second, how near the camera (m) and how many bodies are recorded each frame, and the score: a kill, each point
 *  of damage, the extra for each kill beyond the first in the window, the multiplier for a weak-point kill and for a charged-move kill, and
 *  the size of a body (its health over `bigRef`, at most `bigMax` times) a kill is multiplied by. */
export const BEST = { win: 8, len: 9, after: 1.5, hz: 15, near: 70, most: 48, kill: 100, dmg: .4, multi: 80, weak: 1.5, charged: 1.6, bigRef: 120, bigMax: 3, least: 150 };
/** The 3-2-1 at the start: the seconds of each number, and how long "Go" stays. */
export const COUNT = { step: 1, go: .8 };
/** The 3-2-1's hold: a person's skirmish or story job (src/main.ts start, startVeyl, startStory, startSplit) does not tick while it counts
 *  (`left`: seconds of the count still to run, on the screen's own clock). A match nobody plays, the practice range, an online match and a
 *  replay never get one, so their clocks are untouched. Skipping the intro (introT set to 0, as the tests do) skips the hold as well. */
const HOLD = new WeakMap<Game, { left: number }>();
/** Starts the 3-2-1 hold for a match a person plays on this screen. */
export function holdMatch(g: Game) { if (!g.evq) HOLD.set(g, { left: 3 * COUNT.step }); }   // a local host's seat (g.net is the seat) holds too: src/main.ts never calls this for an online match
/** Runs the hold for one frame of `dt` real seconds; true while the match must not tick. */
export function holding(g: Game, dt: number): boolean {
  const h = HOLD.get(g); if (!h || h.left <= 0) return false; if (g.introT <= 0) { h.left = 0; return false; } if (!g.me || g.time <= 0) return false;   // one frame runs first, so the world is set up and drawn (and a local host's seat has its body from the host's first snapshot)
  h.left -= dt; return h.left > 0;
}
/** The hold of a match: seconds still to count (0 once it has run), or null for a match that never had one. */
export const holdOf = (g: Game): number | null => { const h = HOLD.get(g); return h ? Math.max(0, h.left) : null; };

/** One row's numbers. */
export interface Stat { k: number; d: number; dmg: number; heal: number; ore: number; bk: number }
const zero = (): Stat => ({ k: 0, d: 0, dmg: 0, heal: 0, ore: 0, bk: 0 });
/** One mark in the world. `kind`: 'foe' an enemy body, 'bld' a building, 'drop' a dropped gun, 'ground', 'ore' a seam. */
export type PingKind = 'foe' | 'bld' | 'drop' | 'ground' | 'ore';
export const PING_KINDS: PingKind[] = ['foe', 'bld', 'drop', 'ground', 'ore'];
export interface Ping { pid: number; name: string; kind: PingKind; x: number; z: number; tid: number; danger: boolean; at: number; seen: number; text: string }
/** What the crosshair is on, worked out for a ping. */
export interface PingAim { kind: PingKind; x: number; z: number; tid: number; text: string }
/** A body's pose in one recorded frame: id, kind, team, place (x, height with its flying height, z), facing, 1 while it lives, 1 while it
 *  walks, 1 while its gun flashes, its aim up or down, its swing (a blade or bite going) and what it is doing (its state). */
export type Pose = [number, string, number, number, number, number, number, number, number, number, number, number, string];
/** The view model in one recorded frame: each one showing (by its name in Game.vm), with every part of it in the order three.js walks it:
 *  shown or not, its place, turn and size under its parent (11 numbers a part), so its pose, recoil and flash come back as they were. */
export interface VmRec { k: string; n: Float32Array; ids: number[] }
/** One recorded frame: match time, camera place, turn (quaternion), field of view, the bodies near, and the view model. */
export interface Frame { t: number; p: [number, number, number]; q: [number, number, number, number]; fov: number; b: Pose[]; vm: VmRec[]; box: [number, number, number] }
/** Something drawn in the record (stage 14): a shot ('s', from `a` to `b`, with the streak's material and width), a hit landing ('h' at `a`)
 *  and a death ('d', body `id` at `a`). */
export interface Shown { t: number; k: 's' | 'h' | 'd'; a: [number, number, number]; b?: [number, number, number]; mat?: THREE.Material; w?: number; id?: number }
/** A hit or kill by the person's own body, for the best moment. */
export interface Ev { t: number; dmg: number; kill: number; what: string }
export interface Best { score: number; t0: number; t1: number; kills: number; kind: string; what: string; side: number; frames: Frame[]; shown: Shown[] }
interface State {
  p: Map<number, Stat>; t: Map<number, Stat>; meter: Map<number, number>; hp: WeakMap<Unit, number>; max: WeakMap<Unit, number>;
  pings: Ping[]; sent: number[]; last: Ping | null; srv: Map<number, number[]>;
  ev: Ev[]; frames: Frame[]; shown: Shown[]; best: Best | null; due: { at: number; score: number; t0: number; t1: number; kills: number; what: string } | null; recT: number; lastKind: string;
  wheel: { held: number; open: boolean; sel: number; mx: number; my: number }; swap: { list: Unit[]; sel: number; for: number };
}
const ST = new WeakMap<Game, State>();
function st(g: Game): State {
  let s = ST.get(g);
  if (!s) ST.set(g, s = { p: new Map(), t: new Map(), meter: new Map(), hp: new WeakMap(), max: new WeakMap(), pings: [], sent: [], last: null, srv: new Map(), ev: [], frames: [], shown: [], best: null, due: null, recT: 0, lastKind: '',
    wheel: { held: 0, open: false, sel: -1, mx: 0, my: 0 }, swap: { list: [], sel: 0, for: -1 } });
  return s;
}
const row = (m: Map<number, Stat>, k: number) => { let r = m.get(k); if (!r) m.set(k, r = zero()); return r; };

/** True when a person plays in this match: a side a person plays, or (online and on a host) a named player. A bot-only match gets false. */
export function personIn(g: Game): boolean { if (Object.keys(g.names || {}).length) return true; for (const h of g.human) if (h) return true; return false; }
/** True where the rules run (offline, or a server or host), false on a client. */
const rules = (g: Game) => !g.net;
/** True for show-only work: not on a server or host, and not when nothing is drawn. */
export const shows = (g: Game) => !g.evq && typeof document !== 'undefined';

// ---------------------------------------------------------------- the tallies (where the rules run)
/** The player a body counts for, or -1 for a body nobody drives. */
const whoOf = (g: Game, t: Unit | Building | null) => t && isUnit(t) ? pidOf(g, t) : -1;
/** Damage that landed (Game.damage, after every rule): `took` is what came off the target. */
export function flowDamage(g: Game, t: Unit | Building, took: number, from: Unit | Building | null) {
  if (!(took > 0) || !from || from.team === t.team || !rules(g) || !personIn(g)) return; const s = st(g), pid = whoOf(g, from);
  (pid >= 0 ? row(s.p, pid) : row(s.t, from.team)).dmg += took;
}
/** A body died (Game.killUnit). */
export function flowKill(g: Game, u: Unit, from: Unit | Building | null) {
  if (!rules(g) || !personIn(g)) return; const s = st(g), pu = whoOf(g, u); (pu >= 0 ? row(s.p, pu) : row(s.t, u.team)).d++;
  if (from && isEnemy(from.team, u.team)) { const pf = whoOf(g, from); (pf >= 0 ? row(s.p, pf) : row(s.t, from.team)).k++; }
}
/** A building is about to fall to `from`'s hit (Game.damage). */
export function flowBuilding(g: Game, b: Building, from: Unit | Building | null) {
  if (!from || !rules(g) || !personIn(g) || !isEnemy(from.team, b.team)) return; const s = st(g), pf = whoOf(g, from); (pf >= 0 ? row(s.p, pf) : row(s.t, from.team)).bk++;
}
/** Ore banked by a worker (Game.bank). */
export function flowOre(g: Game, u: Unit, n: number) { if (!(n > 0) || !rules(g) || !personIn(g)) return; const s = st(g), pid = whoOf(g, u); (pid >= 0 ? row(s.p, pid) : row(s.t, u.team)).ore += n; }
/** Each tick where the rules run: health that came back on any body is healing. It goes to a driven Support body of the same side close
 *  enough (the nearest, never the body itself), else to the side's own row if the body is nobody's; a driven body's own mend is not counted. */
export function flowTick(g: Game) {
  if (!rules(g) || !personIn(g)) return; const s = st(g); let healers: Unit[] | null = null;
  for (const u of g.units) {
    if (!u.alive) continue; const was = s.hp.get(u), wasMax = s.max.get(u); s.hp.set(u, u.hp); s.max.set(u, u.maxHp); if (was === undefined || wasMax !== u.maxHp || !(u.hp > was + 1e-6)) continue; const add = u.hp - was;   // a body whose most health changed (a form, an upgrade) is not healed
    if (!healers) healers = g.units.filter(h => h.alive && whoOf(g, h) >= 0 && KIT[h.kind]?.role === 'Support');
    let by: Unit | null = null, bd = HEAL.reach;
    for (const h of healers) { if (h.team !== u.team || h === u) continue; const d = Math.hypot(h.pos.x - u.pos.x, h.pos.z - u.pos.z); if (d <= bd) { bd = d; by = h; } }
    if (by) row(s.p, whoOf(g, by)).heal += add; else if (whoOf(g, u) < 0) row(s.t, u.team).heal += add;
  }
}
const r0 = (n: number) => Math.round(n);
/** What a snapshot carries ('fb'): each player's row and meter, and each side's row. */
export function flowSnap(g: Game): any {
  if (!personIn(g)) return undefined; const s = ST.get(g); if (!s) return undefined; const ks = kitState(g);
  return { p: [...s.p].map(([k, r]) => [k, r.k, r.d, r0(r.dmg), r0(r.heal), r0(r.ore), r.bk]), m: [...ks.meter].map(([k, v]) => [k, Math.round(v * 100)]), t: [...s.t].map(([k, r]) => [k, r.k, r.d, r0(r.dmg), r0(r.heal), r0(r.ore), r.bk]) };
}
/** A client takes in what the host sent. */
export function flowFromSnap(g: Game, fb: any) {
  if (!fb || typeof fb !== 'object') return; const s = st(g), rd = (a: any[]): Stat => ({ k: +a[1] || 0, d: +a[2] || 0, dmg: +a[3] || 0, heal: +a[4] || 0, ore: +a[5] || 0, bk: +a[6] || 0 });
  if (Array.isArray(fb.p)) { s.p.clear(); for (const a of fb.p) if (Array.isArray(a)) s.p.set(+a[0], rd(a)); }
  if (Array.isArray(fb.t)) { s.t.clear(); for (const a of fb.t) if (Array.isArray(a)) s.t.set(+a[0], rd(a)); }
  if (Array.isArray(fb.m)) { s.meter.clear(); for (const a of fb.m) if (Array.isArray(a)) s.meter.set(+a[0], (+a[1] || 0) / 100); }
}
/** A player's row (the tests read it). */
export const statOf = (g: Game, pid: number): Stat => ST.get(g)?.p.get(pid) || zero();
/** A side's row for its bodies nobody drives. */
export const teamStatOf = (g: Game, team: number): Stat => ST.get(g)?.t.get(team) || zero();

// ---------------------------------------------------------------- the scoreboard's rows
export interface BoardRow { pid: number; team: number; side: number; name: string; body: string; me: boolean; bot: boolean; s: Stat; meter: number; ping: number }
export interface Board { rows: BoardRow[]; clock: string; supply: { team: number; side: number; name: string; used: number; cap: number }[]; goal: string; side: number }
/** This screen's own player id: the seat's online, 0 offline. */
export const myPid = (g: Game) => g.net ? g.net.id : 0;
/** The teams in the match: the team list of a game with more than two sides, else home and out. */
export const teamsOf = (g: Game): number[] => MATCH.teams.length > 2 ? [...MATCH.teams] : [SIDE.home, SIDE.out];
const clockOf = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** Everything the scoreboard shows, from the match as it stands. `ping(pid)` gives a player's delay in ms (online), or -1. */
export function board(g: Game, ping: (pid: number) => number = () => -1): Board {
  const me = myPid(g), names = g.names || {}, persons = Object.keys(names).map(Number), rows: BoardRow[] = [];
  const bodyOf = (pid: number) => { const u = pid === me && g.me ? g.me : g.units.find(x => x.alive && x.pilot === pid); return u && u.alive ? UNIT[u.kind]?.name || u.kind : g.cmd?.on && pid === me ? 'From above' : 'Down'; };
  const meter = (pid: number) => { const own = pid === me ? meterOf(g, pid) : -1, sent = ST.get(g)?.meter.get(pid); return Math.round(((own >= 0 && !g.net ? own : sent ?? (own >= 0 ? own : 0))) * 100); };
  const pidTeam = (pid: number) => g.teams?.[pid] ?? (pid === me ? g.myTeam : SIDE.home);
  // offline the one person is this screen's player (id 0)
  const list = persons.length ? persons : [me];
  for (const pid of list) { const team = pidTeam(pid); rows.push({ pid, team, side: fac(team), name: names[pid] || (pid === me ? 'You' : 'Player'), body: bodyOf(pid), me: pid === me, bot: false, s: statOf(g, pid), meter: isFriend(team, g.myTeam) ? meter(pid) : -1, ping: g.net ? ping(pid) : -1 }); }
  for (const team of teamsOf(g)) { const n = FACTION[team]?.name || 'Side'; rows.push({ pid: -1, team, side: fac(team), name: team === g.myTeam ? `Your crew (bots)` : `${n} (bots)`, body: '', me: false, bot: true, s: teamStatOf(g, team), meter: -1, ping: -1 }); }
  rows.sort((a, b) => (isFriend(a.team, g.myTeam) ? 0 : 1) - (isFriend(b.team, g.myTeam) ? 0 : 1) || a.team - b.team || (a.bot ? 1 : 0) - (b.bot ? 1 : 0));
  // a match of one side against the same side would read "Veyl supply" twice, so the player's own side says "Your" and an enemy keeps its
  // short name only while no other team shares it
  const ts = teamsOf(g), short = (t: number) => FACTION[t]?.short || 'Side';
  const supply = ts.map(team => ({ team, side: fac(team), name: isFriend(team, g.myTeam) ? 'Your' : ts.filter(t => short(t) === short(team)).length > 1 ? 'Enemy' : short(team), used: g.supplyUsed(team), cap: Math.min(200, g.supplyCap(team)) }));
  const objs = g.dir?.objectives?.() || [], open = objs.find(o => !o.done), clockT = g.mission && g.ms?.clock !== undefined && g.ms.clock >= 0 ? g.ms.clock : g.time;
  return { rows, clock: clockOf(clockT), supply, goal: open ? open.text : objs.length ? 'Every objective done' : '', side: fac(g.myTeam) };
}

// ---------------------------------------------------------------- pings
/** Works out what the crosshair is on, from `eye` along `dir` (the same hit test the guns use, then drops, then the ground). */
export function aimPing(g: Game, eye: THREE.Vector3, dir: THREE.Vector3, me: Unit | null): PingAim {
  const hit = g.ray(eye, dir, PING.reach, -1, me);
  // a dropped gun in line with the crosshair, nearer than whatever the hit test found
  let drop: { id: number; x: number; z: number } | null = null, dd = hit ? hit.dist : PING.reach;
  for (const d of g.loot?.drops || []) { const ox = d.x - eye.x, oy = (T.h(d.x, d.z) + .4) - eye.y, oz = d.z - eye.z, along = ox * dir.x + oy * dir.y + oz * dir.z; if (along <= 0 || along > Math.min(dd, 80)) continue; const off = Math.sqrt(Math.max(0, ox * ox + oy * oy + oz * oz - along * along)); if (off < .6 + along * .03) { dd = along; drop = d; } }
  if (drop) return { kind: 'drop', x: drop.x, z: drop.z, tid: drop.id, text: 'Gun here' };
  // an enemy body just off the crosshair (PING.near degrees, from its feet up to its health bar) and nearer than whatever the look met is
  // the one meant (stage 15: aimed at a body's bar at 60 m the look went past it to the ore behind)
  if (!(hit?.unit && isEnemy(hit.unit.team, g.myTeam))) { const u = nearFoe(g, eye, dir, hit ? hit.dist : PING.reach); if (u) return { kind: 'foe', x: u.pos.x, z: u.pos.z, tid: u.id, text: `Enemy here: ${UNIT[u.kind]?.name || 'a body'}` }; }
  if (hit?.unit && isEnemy(hit.unit.team, g.myTeam)) return { kind: 'foe', x: hit.unit.pos.x, z: hit.unit.pos.z, tid: hit.unit.id, text: `Enemy here: ${UNIT[hit.unit.kind]?.name || 'a body'}` };
  if (hit?.b) return { kind: 'bld', x: hit.b.pos.x, z: hit.b.pos.z, tid: hit.b.id, text: isEnemy(hit.b.team, g.myTeam) ? `Attack this: ${BLD[hit.b.kind]?.name || 'building'}` : `Here: our ${BLD[hit.b.kind]?.name || 'building'}` };
  if (hit?.ore) { const i = g.ores.indexOf(hit.ore); return { kind: 'ore', x: hit.ore.pos.x, z: hit.ore.pos.z, tid: i, text: 'Ore here' }; }
  // the ground: the first point the look meets it, or as far as the look reaches
  let x = eye.x + dir.x * 40, z = eye.z + dir.z * 40; const far = hit ? hit.dist : PING.reach;
  if (hit?.unit) { x = hit.unit.pos.x; z = hit.unit.pos.z; } else for (let t = 0; t < far; t += .5) { const px = eye.x + dir.x * t, pz = eye.z + dir.z * t; if (eye.y + dir.y * t <= T.h(px, pz)) { x = px; z = pz; break; } if (t > 60) t += 1; }
  for (let i = 0; i < g.ores.length; i++) { const n = g.ores[i]; if (n.amount > 0 && Math.hypot(n.pos.x - x, n.pos.z - z) < PING.ore) return { kind: 'ore', x: n.pos.x, z: n.pos.z, tid: i, text: 'Ore here' }; }
  return { kind: 'ground', x, z, tid: 0, text: 'Go here' };
}
/** The enemy body (seen on this screen) closest to the look's line within PING.near degrees, nearer than `before` metres, else null. Each
 *  body is tried at five heights from its feet to just over its health bar. */
function nearFoe(g: Game, eye: THREE.Vector3, dir: THREE.Vector3, before: number): Unit | null {
  const lim = Math.cos(PING.near * Math.PI / 180); let best: Unit | null = null, bc = lim;
  for (const u of g.units) { if (!u.alive || !isEnemy(u.team, g.myTeam) || !u.obj?.visible) continue; const ox = u.pos.x - eye.x, oz = u.pos.z - eye.z, flat = Math.hypot(ox, oz); if (flat < 1 || flat > Math.min(before + 1.5, PING.reach)) continue;
    const y0 = (u.pos.y || 0) + (u.alt || 0), top = (UNIT[u.kind]?.headY ?? 2) + 1;
    for (let i = 0; i <= 4; i++) { const oy = y0 + top * i / 4 - eye.y, L = Math.hypot(flat, oy), c = (ox * dir.x + oy * dir.y + oz * dir.z) / L; if (c <= bc) continue;
      // and the ground does not stand between (seven points along the line to its middle)
      let hid = false; const my = y0 + top * .5 - eye.y; for (let k = 1; k < 8 && !hid; k++) { const t = k / 8; if (T.h(eye.x + ox * t, eye.z + oz * t) > eye.y + my * t + .3) hid = true; }
      if (!hid) { bc = c; best = u; } } }
  return best;
}
/** Whether a ping may go now (PING.most in PING.win seconds). `now` is the show clock. */
export function pingOK(g: Game, now = g.pipe.time) { const s = st(g); while (s.sent.length && now - s.sent[0] > PING.win) s.sent.shift(); return s.sent.length < PING.most; }
/** The words of a mark. */
const pingText = (a: { kind: PingKind; text: string }, danger: boolean) => danger ? 'Danger here' : a.text;
/** True when this screen's player leads its side's squad: the only person on the side, or the one the squad is following. */
export function leads(g: Game): boolean {
  const me = g.me; if (!me) return false; const on = Object.keys(g.names || {}).map(Number).filter(p => (g.teams?.[p] ?? SIDE.home) === me.team);
  if (on.length <= 1) return true; return g.army(me.team).some(u => u.order.type === 'follow' && u.order.lead === me);
}
/** The squad sent by a ping, with the orders that already exist: ground to the "send there" order, an enemy body or building to the attack order. */
function sendSquad(g: Game, a: PingAim) {
  const me = g.me; if (!me || !leads(g)) return false;
  if (a.kind === 'ground') { if (g.net) g.net.cmd('or', 'M', Math.round(a.x), Math.round(a.z)); else g.dir.order('M', a.x, a.z); return true; }
  if (a.kind === 'foe' || (a.kind === 'bld' && g.buildings.some(b => b.id === a.tid && isEnemy(b.team, me.team)))) {
    const ids = g.army(me.team).filter(u => u !== me && !u.pilot).map(u => u.id).slice(0, 80); if (!ids.length) return false;
    if (g.net) g.net.cmd('uo', 'a', Math.round(a.x * 10) / 10, Math.round(a.z * 10) / 10, a.tid, ids); else g.dir.command(me.team, ids, 'a', a.x, a.z, a.tid); return true;
  }
  return false;
}
/** A tap of the ping key: marks what is under the crosshair, or, a second tap inside PING.twice seconds, turns the last mark into "Danger
 *  here". Returns the mark, or null when the limit stopped it. */
export function flowPing(g: Game, eye: THREE.Vector3, dir: THREE.Vector3): Ping | null {
  const s = st(g), now = g.pipe.time, me = g.me;
  if (s.last && now - s.last.at < PING.twice && !s.last.danger) { const p = s.last; p.danger = true; p.text = 'Danger here'; if (g.net) g.net.cmd('pg', Math.round(p.x), Math.round(p.z), PING_KINDS.indexOf(p.kind), p.tid, 1); else said(g, p); return p; }
  if (!pingOK(g, now)) { if (shows(g)) sfx.deny(); return null; }
  const a = aimPing(g, eye, dir, me); s.sent.push(now);
  const p: Ping = { pid: myPid(g), name: g.names?.[myPid(g)] || 'You', kind: a.kind, x: a.x, z: a.z, tid: a.tid, danger: false, at: now, seen: now, text: pingText(a, false) };
  s.last = p; if (g.net) g.net.cmd('pg', Math.round(a.x), Math.round(a.z), PING_KINDS.indexOf(a.kind), a.tid, 0); else addPing(g, p);
  if (sendSquad(g, a)) p.text += ' (squad sent)';
  return p;
}
/** A mark joins the team's list: shown in the world and on the minimap, a line in the feed and a sound from where it is. */
function addPing(g: Game, p: Ping) { const s = st(g); s.pings = s.pings.filter(q => q.pid !== p.pid || q.kind !== p.kind || Math.hypot(q.x - p.x, q.z - p.z) > 3); s.pings.push(p); if (s.pings.length > PING.keep) s.pings.shift(); said(g, p); }
function said(g: Game, p: Ping) { if (!shows(g)) return; g.hud.feed(p.name, p.text, 'pg'); placeNext(p.x, T.h(p.x, p.z) + 1, p.z, 1); sfx.mark(p.danger); }
/** The server: a player's ping, checked (the same limit, and the numbers in range) and sent to the player's side as an event. */
export function serverPing(g: Game, pid: number, c: any[]) {
  const num = (i: number) => (typeof c[i] === 'number' && isFinite(c[i]) ? c[i] : 0), s = st(g), now = g.time, list = s.srv.get(pid) || [], danger = num(5) ? 1 : 0;
  while (list.length && now - list[0] > PING.win) list.shift(); if (!danger && list.length >= PING.most) return; if (!danger) list.push(now); s.srv.set(pid, list);
  const k = Math.max(0, Math.min(PING_KINDS.length - 1, num(3) | 0)); g.evq?.push(['pg', pid, Math.max(-400, Math.min(400, num(1))), Math.max(-400, Math.min(400, num(2))), k, num(4) | 0, danger]);
}
/** A client: a ping event from the server. Older servers send only the place. */
export function pingEvent(g: Game, e: any[]) {
  if ((g.teams[e[1]] ?? SIDE.home) !== g.myTeam) return; const s = st(g), kind = PING_KINDS[e[4] | 0] || 'ground', danger = !!e[6], tid = e[5] | 0;
  const mine = e[1] === myPid(g) && s.last && Math.hypot(s.last.x - e[2], s.last.z - e[3]) < 1.5 ? s.last : null;
  const unit = kind === 'foe' ? g.units.find(u => u.id === tid) : null, b = kind === 'bld' ? g.buildings.find(x => x.id === tid) : null;
  const text = danger ? 'Danger here' : kind === 'foe' ? `Enemy here${unit ? `: ${UNIT[unit.kind]?.name}` : ''}` : kind === 'bld' ? (b && isEnemy(b.team, g.myTeam) ? `Attack this: ${BLD[b.kind]?.name}` : `Here${b ? `: our ${BLD[b.kind]?.name}` : ''}`) : kind === 'drop' ? 'Gun here' : kind === 'ore' ? 'Ore here' : 'Go here';
  const p: Ping = mine || { pid: e[1], name: g.names[e[1]] || 'Ping', kind, x: e[2], z: e[3], tid, danger, at: g.pipe.time, seen: g.pipe.time, text };
  if (mine) { p.danger = danger; if (danger) p.text = 'Danger here'; const ex = s.pings.indexOf(p); if (ex >= 0) { said(g, p); return; } } addPing(g, p);
}
/** The marks showing now, each followed to its enemy body while that body is seen (PING.follow seconds after it was last seen it stays put). */
export function pingsNow(g: Game): Ping[] {
  const s = ST.get(g); if (!s) return []; const now = g.pipe.time;
  for (const p of s.pings) {
    if (p.kind === 'foe') { const u = g.units.find(x => x.id === p.tid && x.alive); if (u && (!g.fog || g.fog.sees(u.pos.x, u.pos.z)) && u.obj.visible !== false) { p.x = u.pos.x; p.z = u.pos.z; p.seen = now; } }
    else if (p.kind === 'bld' && !g.buildings.some(b => b.id === p.tid && b.alive)) p.at = -99;
    else if (p.kind === 'drop' && g.loot && !g.loot.drops.some(d => d.id === p.tid)) p.at = -99;
  }
  s.pings = s.pings.filter(p => now - p.at < PING.life && (p.kind !== 'foe' || now - p.seen < PING.follow)); return s.pings;
}

// ---------------------------------------------------------------- call-outs
/** The words a call-out line says. The charged-move line reads the real meter and says the percent when it is not full. */
export function callText(g: Game, i: number, pct = Math.round(meterOf(g, myPid(g)) * 100)): string {
  if (i !== CALL_READY) return CALLS[i] || '';
  const c = g.me ? chargedOf(g.me.kind) : null, name = c ? c.name : 'Charged move';
  return pct >= 100 ? `${name} ready` : `${name} at ${pct}%`;
}
/** Sends a call-out line: offline straight to the feed, online to the server, which sends it to the side. */
export function callOut(g: Game, i: number) {
  if (i < 0 || i >= CALLS.length) return ''; const pct = Math.round(meterOf(g, myPid(g)) * 100), text = callText(g, i, pct);
  if (g.net) g.net.cmd('co', i, pct); else if (shows(g)) { g.hud.feed(g.names?.[0] || 'You', text, 'co'); sfx.callout(); }
  return text;
}
/** The server: a call-out, checked, as an event for the player's side. */
export function serverCall(g: Game, pid: number, c: any[]) { const i = typeof c[1] === 'number' ? c[1] | 0 : -1, pct = typeof c[2] === 'number' ? Math.max(0, Math.min(100, c[2] | 0)) : 0; if (i >= 0 && i < CALLS.length) g.evq?.push(['co', pid, i, pct]); }
/** A client: a call-out event. */
export function callEvent(g: Game, e: any[]) {
  if ((g.teams[e[1]] ?? SIDE.home) !== g.myTeam) return; const i = e[2] | 0, pct = e[3] | 0, u = g.units.find(x => x.alive && x.pilot === e[1]);
  const c = u ? chargedOf(u.kind) : null, text = i === CALL_READY ? (pct >= 100 ? `${c ? c.name : 'Charged move'} ready` : `${c ? c.name : 'Charged move'} at ${pct}%`) : CALLS[i];
  if (!text) return; g.hud.feed(g.names[e[1]] || 'Crew', text, 'co'); if (u) { placeNext(u.pos.x, u.pos.y + 1.5, u.pos.z, 1); } sfx.callout();
}
/** The wheel's state for the HUD: whether it is open and which line is picked (-1 none). */
export const wheelOf = (g: Game) => { const s = ST.get(g); return s ? s.wheel : { held: 0, open: false, sel: -1, mx: 0, my: 0 }; };
/** The call-out key, each frame it matters: held past WHEEL.open the wheel opens and the mouse picks a line; let go, the picked line goes. */
export function wheelInput(g: Game, held: boolean, dx: number, dy: number, dt: number): string {
  const s = st(g), w = s.wheel;
  if (held) { w.held += dt; if (!w.open && w.held >= WHEEL.open) { w.open = true; w.sel = -1; w.mx = 0; w.my = 0; if (shows(g)) sfx.open(); } if (w.open) { w.mx += dx; w.my += dy; const L = Math.hypot(w.mx, w.my); if (L > WHEEL.dead) { const a = Math.atan2(w.mx, -w.my), i = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8; if (i !== w.sel && shows(g)) sfx.tick(); w.sel = i; if (L > 160) { w.mx *= 160 / L; w.my *= 160 / L; } } } return ''; }
  let out = ''; if (w.open && w.sel >= 0) out = callOut(g, w.sel); else if (w.open && shows(g)) sfx.close(); w.open = false; w.held = 0; w.sel = -1; return out;
}

// ---------------------------------------------------------------- the next body after a death
/** The bodies the death card offers: the squad's nearest first (fighters before workers, the same order the automatic pick uses). */
export function swapChoices(g: Game): Unit[] {
  const me = g.me; if (!me) return []; const s = st(g);
  if (s.swap.for !== me.id) { s.swap.for = me.id; s.swap.sel = 0;
    s.swap.list = g.mine().filter(u => u.alive && u !== me && (!g.net || !u.pilot || u.pilot === g.net.id)).sort((a, b) => (a.pos.distanceTo(me.pos) + (isFighter(a) ? 0 : 25)) - (b.pos.distanceTo(me.pos) + (isFighter(b) ? 0 : 25))).slice(0, 4); }
  s.swap.list = s.swap.list.filter(u => u.alive); if (s.swap.sel >= s.swap.list.length) s.swap.sel = 0; return s.swap.list;
}
export const swapSel = (g: Game) => ST.get(g)?.swap.sel ?? 0;
/** While the body is lost: the wheel or the number keys move the pick, and the use key or Space takes it at once. Returns the body to take
 *  now, or null (the caller takes it the way the automatic pick does). */
export function swapInput(g: Game, P: Set<string>, useKey: string): Unit | null {
  const list = swapChoices(g), s = st(g); if (!list.length) return null;
  if (g.wheel) { s.swap.sel = (s.swap.sel + (g.wheel > 0 ? 1 : list.length - 1)) % list.length; if (shows(g)) sfx.tick(); }
  for (let i = 0; i < list.length; i++) if (P.has('Digit' + (i + 1))) { s.swap.sel = i; if (shows(g)) sfx.tick(); }
  if (P.has(useKey) || P.has('Space')) { const u = list[s.swap.sel]; if (u && u.alive) return u; }
  return null;
}

// ---------------------------------------------------------------- the best moment
/** The person's own hit or kill (src/feel.ts logHit and Game.killUnit): kept for the best moment's score. */
export function bestHit(g: Game, amt: number) { if (g.evq || !(amt > 0)) return; const s = st(g); s.ev.push({ t: g.time, dmg: amt, kill: 0, what: '' }); trimEv(s, g.time); }
/** A kill by the person's own body: scored by size, weak point and the charged move. */
export function bestKill(g: Game, u: Unit, weak: boolean) {
  if (g.evq || !g.me) return; const s = st(g), me = g.me, pid = myPid(g), run = kitState(g).runs.some(r => r.pid === pid), c = chargedOf(me.kind);
  const big = Math.max(1, Math.min(BEST.bigMax, u.maxHp / BEST.bigRef)), w = big * (weak ? BEST.weak : 1) * (run ? BEST.charged : 1);
  s.ev.push({ t: g.time, dmg: 0, kill: w, what: run && c ? c.name : KIT[me.kind]?.main.name || UNIT[me.kind]?.name || '' }); s.lastKind = me.kind; trimEv(s, g.time); scoreNow(g, s);
}
const trimEv = (s: State, t: number) => { while (s.ev.length && s.ev[0].t < t - BEST.win - 1) s.ev.shift(); };
/** The score of a list of events inside one window: damage, kills by their weight, and the extra for each kill after the first. */
export function windowScore(ev: Ev[]): { score: number; kills: number } {
  let sc = 0, k = 0; for (const e of ev) { sc += e.dmg * BEST.dmg; if (e.kill > 0) { sc += BEST.kill * e.kill + BEST.multi * k; k++; } } return { score: sc, kills: k };
}
/** The best window in a whole list of events (the tests stage one): the window of BEST.win seconds ending at a kill with the highest score. */
export function bestWindow(ev: Ev[]): { score: number; t0: number; t1: number; kills: number } | null {
  let best: { score: number; t0: number; t1: number; kills: number } | null = null;
  for (const e of ev) { if (!(e.kill > 0)) continue; const w = ev.filter(x => x.t > e.t - BEST.win && x.t <= e.t), r = windowScore(w); if (!best || r.score > best.score) best = { score: r.score, t0: e.t - BEST.win, t1: e.t, kills: r.kills }; }
  return best;
}
/** At a kill: if the window ending now beats the best so far, the frames are kept a moment later (BEST.after s), so the replay shows what followed. */
function scoreNow(g: Game, s: State) {
  const w = s.ev.filter(x => x.t > g.time - BEST.win), r = windowScore(w); if (r.score < BEST.least || (s.best && r.score <= s.best.score) || (s.due && r.score <= s.due.score)) return;
  const what = [...w].reverse().find(e => e.kill > 0)?.what || ''; s.due = { at: g.time + BEST.after, score: r.score, t0: g.time - BEST.win, t1: g.time, kills: r.kills, what };
}
/** Every drawn frame of a person's match: one frame of the camera and the bodies near, BEST.hz times a second, the last BEST.len + 4 s kept. */
export function bestRecord(g: Game, cam: THREE.PerspectiveCamera) {
  if (!shows(g) || g.phase !== 'play' || !g.me || g.cmd.on || g.tab) return; const s = st(g);
  if (s.due && (g.time >= s.due.at || g.endT > 0)) keep(g, s);
  if (g.time - s.recT < 1 / BEST.hz) return; s.recT = g.time;
  const b: Pose[] = [], p = cam.position, R2 = BEST.near * BEST.near;
  for (const u of g.units) { if (!u.alive || u === g.me || u.inside || !u.obj.visible) continue; if ((u.pos.x - p.x) ** 2 + (u.pos.z - p.z) ** 2 > R2) continue;
    b.push([u.id, u.kind, u.team, +u.pos.x.toFixed(2), +(u.pos.y + (u.alt || 0)).toFixed(2), +u.pos.z.toFixed(2), +u.obj.rotation.y.toFixed(3), 1, u.moving ? 1 : 0, u.flashT > 0 ? 1 : 0, +(u.pitch || 0).toFixed(2), +(u.swing || 0).toFixed(2), u.state]); if (b.length >= BEST.most) break; }
  // the view model: each one showing, where it sits under the camera, and its flash
  const vm: VmRec[] = []; for (const k in g.vm) { const o = g.vm[k]; if (!o.visible) continue; const parts: THREE.Object3D[] = []; o.traverse(x => { parts.push(x); }); const n = new Float32Array(parts.length * 11);
    parts.forEach((x, i) => { const j = i * 11; n[j] = x.visible ? 1 : 0; n[j + 1] = x.position.x; n[j + 2] = x.position.y; n[j + 3] = x.position.z; n[j + 4] = x.quaternion.x; n[j + 5] = x.quaternion.y; n[j + 6] = x.quaternion.z; n[j + 7] = x.quaternion.w; n[j + 8] = x.scale.x; n[j + 9] = x.scale.y; n[j + 10] = x.scale.z; }); vm.push({ k, n, ids: parts.map(x => x.id) }); }
  const bx = g.vmBox;
  s.frames.push({ t: g.time, p: [p.x, p.y, p.z], q: [cam.quaternion.x, cam.quaternion.y, cam.quaternion.z, cam.quaternion.w], fov: cam.fov, b, vm, box: bx ? [bx.scale.x, bx.position.x, bx.position.y] : [1, 0, 0] });
  while (s.frames.length && s.frames[0].t < g.time - BEST.len - 4) s.frames.shift();
  while (s.shown.length && s.shown[0].t < g.time - BEST.len - 4) s.shown.shift();
}
/** Whether a point is near enough the camera's last recorded place to be kept in the record. */
const nearRec = (s: State, x: number, z: number) => { const f = s.frames[s.frames.length - 1]; return !!f && (x - f.p[0]) ** 2 + (z - f.p[2]) ** 2 < BEST.near * BEST.near; };
/** A shot's streak was drawn (Game.tracer): kept for the best moment replay when it is near the camera. Show only. */
export function bestShot(g: Game, a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material, w: number) {
  if (!shows(g) || g.phase !== 'play') return; const s = ST.get(g); if (!s || !(nearRec(s, a.x, a.z) || nearRec(s, b.x, b.z))) return;
  s.shown.push({ t: g.time, k: 's', a: [a.x, a.y, a.z], b: [b.x, b.y, b.z], mat, w });
}
/** A hit landed on a body or a building (Game.damage), or a body died (Game.killUnit): kept for the replay when near the camera. */
export function bestMark(g: Game, t: Unit | Building, died: boolean) {
  if (!shows(g) || g.phase !== 'play') return; const s = ST.get(g); if (!s || !nearRec(s, t.pos.x, t.pos.z)) return;
  const y = isUnit(t) ? t.pos.y + (t.alt || 0) + (UNIT[t.kind]?.bodyY ?? 1) : (BLD[t.kind]?.h ?? 4) * .5;
  s.shown.push({ t: g.time, k: died ? 'd' : 'h', a: [t.pos.x, y, t.pos.z], id: t.id });
}
function keep(g: Game, s: State) {
  const d = s.due!; s.due = null; const t1 = Math.min(g.time, d.t1 + BEST.after), t0 = t1 - BEST.len, frames = s.frames.filter(f => f.t >= t0 && f.t <= t1);
  if (frames.length < BEST.hz) return; s.best = { score: d.score, t0, t1, kills: d.kills, kind: s.lastKind || g.me?.kind || '', what: d.what, side: fac(g.myTeam), frames: frames.map(f => ({ ...f, b: f.b.map(x => [...x] as Pose), vm: f.vm.map(v => ({ k: v.k, n: v.n.slice(), ids: v.ids.slice() })) })), shown: s.shown.filter(e => e.t >= t0 && e.t <= t1) };
}
/** The best moment kept so far, or null (a match with no kill worth it has none). */
export function bestOf(g: Game): Best | null { const s = ST.get(g); if (!s) return null; if (s.due) keep(g, s); return s.best; }
/** For the tests: puts a staged event into the record. */
export function stageEvent(g: Game, e: Ev) { const s = st(g); s.ev.push(e); }
export const eventsOf = (g: Game) => ST.get(g)?.ev || [];
/** For the tests and pictures: turns the driven body's view to look at a point, from its real eye. */
export function faceAt(g: Game, x: number, y: number, z: number) { const me = g.me; if (!me) return; const ey = me.pos.y + eyeOf(g, me) + (me.alt || 0); g.yaw = Math.atan2(x - me.pos.x, z - me.pos.z); g.pitch = Math.atan2(y - ey, Math.hypot(x - me.pos.x, z - me.pos.z)); g.mdx = g.mdy = 0; }
/** For the tests: open flat ground away from buildings, rocks and seams, near (x, z) if it can. */
export function openGround(g: Game, x0: number, z0: number): [number, number] {
  for (let r = 0; r < 300; r += 6) for (let a = 0; a < 6.28; a += .5) { const x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r;
    if (!g.buildings.some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 110) || g.buildings.some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 30) || g.props.some(p => p.alive && Math.hypot(p.x - x, p.z - z) < p.r + 26) || g.ores.some(n => Math.hypot(n.pos.x - x, n.pos.z - z) < 20)) continue;
    let flat = true; for (let k = -24; k <= 24 && flat; k += 4) for (let j = -24; j <= 24 && flat; j += 8) if (T.h(x + j, z + k) !== 0) flat = false; if (flat) return [x, z]; }
  return [x0, z0];
}

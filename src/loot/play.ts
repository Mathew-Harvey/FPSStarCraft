// Guns that drop from kills, inside a match: the drops on the ground, the two found guns each player carries and which gun is drawn, the
// override layer that hands the drawn gun's numbers to the rest of the game, what each trick does, and the rack at the barracks.
// Rules only: no DOM and no meshes (src/loot/show.ts draws all of it). The match server, a replay and the browser all run this file.
//
// Nothing here runs in a match no person plays in. Every entry point returns at once unless a body a person drives made the kill, carries a
// gun or stands at a barracks, and the match's state (g.loot) is only made the first time one does. Drops never use the seeded dice or
// Math.random: each one is rollDrop's own hash of the match seed, the victim's id and the killer's own kill count, so the server, the
// players' browsers and a replay all agree on it.
import * as THREE from 'three';
import type { Game } from '../game';
import { UNIT, BLD, FACTION, fac, isUnit, isWorker, type Unit, type Building } from '../data';
import { isEnemy } from '../core/sides';
import { hasTag } from '../core/combat';
import { costOf } from '../core/econ';
import { unitRule, type Weapon } from '../core/registry';
import { DRIVE_WEAK } from '../weak';
import { KINDS, STYLE } from '../sides/table';
import { makeItem, rollDrop, canHold, holdable, isValidCode, codeParts, GRADES, DROP_WORD, FAMILY_NAME, STOCK, BURST_GAP, type Item, type GunItem, type Family, type TrickId } from './items';
import { addItem, scrap as scrapItem, takeOff, gunId, emptyRack, RACK, sideOfCode, type Rack, type RackItem, type Result } from './rack';
import type { RackSave } from './save';

// ---------------------------------------------------------------- dials

/** Every number of the drop and pick-up rules. */
export const LOOT = {
  /** Seconds a drop from a kill lies on the ground before it fades, and the most of them on the ground at once (the oldest goes first). */
  life: 45, cap: 14,
  /** Seconds the guns a player was carrying lie where their body died (these have their own timer and do not count toward the cap). */
  deathLife: 90,
  /** How near (m) a drop must be to be looked at and taken, and the extra the server allows for the two ends seeing a body a little apart. */
  reach: 4, slack: 2,
  /** Seconds a swap of guns takes (the view model lowers and comes back up, src/gunplay.ts vmPose reads g.drawT). */
  drawT: .35,
  /** Chance that a kill drops a family the killer's own body can use (the rest of the time, any family of the killer's side). */
  holdOdds: .85,
  /** A victim that cost less than this (ore and Flux) drops nothing: Pups, Husks, Shaft Mines, a Tuner's copies. */
  minCost: 1,
  /** How near (m) to a barracks of your own side (one of `barracks`, finished and standing) you must be to use its rack. */
  rackReach: 5, barracks: ['bunkhouse', 'broodpit', 'mothercap', 'eldercap', 'ancientcap'],   // the first three are each side's own (Ironhold, Veyl, Gloam); a Mother Cap's later forms count
  /** Ore a gun on the rack pays when scrapped inside a match, by grade (Issue to One-off): offline, and online where the match lets racked guns
   *  in (see GunRule). Scrapped from the menu's Rack screen, between matches, a gun pays nothing (there is no ore outside a match). */
  scrapOre: [5, 10, 20, 35, 60],
  /** Bring two: how many racked guns a player brings into a match (into found slots 2 and 3, when their side's first barracks stands). */
  bring: 2,
  /** In a ranked match no racked gun comes in; a player may still rack guns they found, at most this many in one match. */
  rankedPuts: 1,
  /** Rack commands online (put, take, scrap): a body may send this many at once, and gets this many more a second (netgame.ts allow). */
  rackCmd: { cap: 4, perSec: .5 },
  /** Online, a pick-up or a gun taken off the rack shows in its slot at once; if the server has not agreed within this many seconds of game
   *  time, the slot goes back to what the server says. */
  guessT: 1.2,
  /** Burn: the hit's share is dealt over `burnT` seconds in `burnTicks` ticks. */
  burnT: 3, burnTicks: 6,
  /** Pierce looks this far (m) past the body it went through; Skip bounces a shot on for this far. */
  pierceReach: 25, skipReach: 30,
  /** How hard each found gun family hits a building, as a share of its hit on a body (the stock guns' SHOT.bld / SHOT.body). */
  bldK: { rifle: .57, burst: .57, scatter: 1, long: .24, pistol: .5 } as Record<string, number>,
  /** The Long Rifle family goes through up to this many more bodies, each for this share of the one before (as the stock Long Rifle does). */
  longThrough: 2, longFall: .7,
};
/** The player id of the one person in a match played on this machine with no server. */
export const OFFLINE_PID = 1;
/** Which stock body's aim, recoil, sights and view model each Ironhold gun family borrows. */
export const FAMILY_KIND: Record<string, string> = { rifle: 'linesman', burst: 'linesman', scatter: 'breacher', long: 'longshot', pistol: 'patch' };
/** Which view model (Game.vm) each family's found gun is drawn with: the burst rifle uses the rifle's. */
export const FAMILY_VM: Record<string, string> = { rifle: 'rifle', burst: 'rifle', scatter: 'scatter', long: 'long', pistol: 'pistol' };
/** Each Ironhold body's own gun as a family, for comparing a drop with it on the pick-up card. */
export const KIND_FAMILY: Record<string, Family> = { linesman: 'rifle', breacher: 'scatter', longshot: 'long', patch: 'pistol', sapper: 'rifle' };

// ---------------------------------------------------------------- state

export interface Drop { id: number; code: number; x: number; z: number; /** seconds left */ t: number; /** a dead player's own gun (90 s, larger dot) */ big: boolean; /** game time it landed */ at: number }
export interface Carry {
  /** The two found guns (0 for an empty slot): keys 2 and 3. */ slots: [number, number];
  /** Which is drawn: 0 the body's own gun (key 1), 1 or 2 a found gun. */ drawn: 0 | 1 | 2;
  /** Rounds in each gun's magazine: the stock gun's, then each found gun's. Kept on the player's own machine. */ ammo: [number, number, number];
  /** Kills made by this player's own hands this match (the drop hash counts them). */ kills: number;
  /** Whether this player has been told what a drop is for. */ told: boolean;
  /** For each found slot, the rack id of the gun when it was brought in from the rack ('' for a gun found or taken down in this match). A brought
   *  gun never leaves the rack: it does not fall when the body dies, and putting it back only empties the hand. Online browsers see '1'. */ brought: [string, string];
  /** Rack ids taken down or scrapped in this match (each id once), and guns racked in this match (ranked caps it, LOOT.rankedPuts). */ used: string[]; puts: number;
}
/** What racked guns may do in a match. 'bring': two come in with the first barracks, and the rack at the barracks takes guns down and scraps
 *  them for ore (offline, co-op, and an unranked versus lobby with Brought guns on). 'off': an unranked versus lobby with Brought guns off:
 *  guns can go on the rack, none come off it. 'ranked': as 'off', and at most LOOT.rankedPuts guns racked in the match. */
export type GunRule = 'bring' | 'off' | 'ranked';
/** A gun brought in from the rack: its rack id and code. */
export interface Brought { id: string; code: number }
/** What the rack at the barracks changed, for whoever keeps the rack (the match server): a gun put on it (a brought one only goes back), taken
 *  down, or scrapped. Set per match with setRackHook. */
export type RackHook = (pid: number, op: 'put' | 'take' | 'scrap', code: number, id: string) => void;
const RACK_HOOKS = new WeakMap<Game, RackHook>();
export function setRackHook(g: Game, fn: RackHook | null) { if (fn) RACK_HOOKS.set(g, fn); else RACK_HOOKS.delete(g); }
interface Burn { t: Unit | Building; left: number; ticks: number; next: number; code: number }
/** The rack a match reaches through g.loot.rack: the player's saved guns. Stage 3's save layer plugs in here (savedRack). */
export interface LootRack {
  list(): RackItem[]; cap: number;
  /** Racks a gun. '' when it worked, else why not. */ add(code: number): string;
  /** Takes a gun off the rack: its code, or 0. */ take(id: string): number;
  /** Scraps a gun on the rack: its code, or 0. */ scrap(id: string): number;
  /** False when what is racked lasts only while the page is open (and `note` says why). */ persistent: boolean; note?: string;
}
export interface LootState {
  seed: number; next: number; drops: Drop[]; carry: Record<number, Carry>;
  /** Goes up whenever the drops or the carried guns change: the wire resends the list when it moves. */ ver: number;
  burns: Burn[]; inTrick: boolean;
  /** The rest of a burst still to fire, and the time to the next round. */ burstLeft: number; burstT: number;
  rack: LootRack | null;
  /** Whether this browser has had its first loot snapshot (drops already on the ground then make no landing sound). */ seen: boolean;
  /** The rack panel: open or not, which card is picked, and a scrap waiting for its second press. */ rackOpen: boolean; rackSel: number; scrapArm: string;
  /** What each side was last sent (the version) and when. */ sent: Record<string, number>; sentT: Record<string, number>;
  /** Pick-ups this browser has asked the server for and not seen answered (drop id -> game time). */ asked: Record<number, number>;
  /** The code a claim is reported with while a burn ticks (the gun that set it alight), else 0. */ claim: number;
  /** The drop the player on this machine is looking at (0 none), for the card; and the rack panel's last word. */ look: number; note: string;
  /** Guns still to bring in, by player, until that player's side has a barracks standing (see lootBring). */ bring: Record<number, Brought[]>;
  /** A slot this browser shows ahead of the server (a pick-up or a gun taken off the rack): put back if the server does not agree in time. */
  guess: { slot: number; code: number; t: number; drop: number; id: string } | null;
  /** On the player's own machine: guns picked up this match by grade (Issue to One-off), and guns racked; the career close reads them. */ found: number[]; racked: number;
  /** The most guns brought in from the rack the player on this machine has had in hand at once this match (bring two). */ got: number;
}

/** The match's loot, made the first time it is needed. */
export function lootOf(g: Game): LootState {
  return g.loot || (g.loot = { seed: (g.lootSeed || (Date.now() & 0x7fffffff) || 1) >>> 0, next: 1, drops: [], carry: {}, ver: 1, burns: [], inTrick: false, burstLeft: 0, burstT: 0, rack: null, seen: false,
    rackOpen: false, rackSel: 0, scrapArm: '', sent: {}, sentT: {}, asked: {}, claim: 0, look: 0, note: '', bring: {}, guess: null, found: [0, 0, 0, 0, 0], racked: 0, got: 0 });
}
export function carryOf(L: LootState, pid: number): Carry { return L.carry[pid] || (L.carry[pid] = { slots: [0, 0], drawn: 0, ammo: [0, 0, 0], kills: 0, told: false, brought: ['', ''], used: [], puts: 0 }); }
/** The side a player is on: the server's table online, else this screen's own side. */
const teamOfPid = (g: Game, pid: number) => g.teams[pid] ?? g.myTeam;
/** Guns a player brings into this match: they go into found slots 2 and 3 when the player's side first has a barracks standing (lootTick).
 *  Only called when a person plays and the match's rule is 'bring', so a match nobody plays in never makes loot state here. */
export function lootBring(g: Game, pid: number, list: Brought[]) {
  if (g.lootRule !== 'bring') return; const ok = list.filter(b => b && isValidCode(b.code) && typeof b.id === 'string' && b.id).slice(0, LOOT.bring * RACK.sides);   // every side's marks: issue() hands over the side played if (!ok.length) return;
  lootOf(g).bring[pid] = ok.map(b => ({ id: b.id, code: b.code >>> 0 }));
}
/** A barracks of this side (one of LOOT.barracks) that is finished and standing. */
const barracksUp = (g: Game, team: number) => g.buildings.find(b => b.alive && b.built && b.team === team && LOOT.barracks.includes(b.kind)) || null;
function issue(g: Game, L: LootState, pid: number, b: Building) {
  const list = L.bring[pid].filter(x => sideOfCode(x.code) === fac(b.team)).slice(0, LOOT.bring); delete L.bring[pid]; const c = carryOf(L, pid); let n = 0;
  for (const x of list) { if (c.used.includes(x.id) || c.brought.includes(x.id)) continue; const s: number = !c.slots[0] ? 0 : !c.slots[1] ? 1 : -1; if (s !== 0 && s !== 1) break;
    c.slots[s] = x.code; c.brought[s] = x.id; const it = itemOf(x.code); c.ammo[s + 1] = it.kind === 'gun' ? it.mag : 0; n++; }
  if (!n) return; L.ver++; if (pid === myPid(g)) L.got = Math.max(L.got, n);
  const name = BLD[b.kind as keyof typeof BLD]?.name || 'barracks';
  tell(g, pid, b.team, `${n > 1 ? 'Your two guns from the rack are' : 'Your gun from the rack is'} signed out at the ${name}: key${n > 1 ? 's 2 and 3' : ' 2'}. They stay on the rack whatever happens.`);
}
/** The player on this machine: the server's id for them online, OFFLINE_PID with no server. */
export const myPid = (g: Game) => g.net ? g.net.id : OFFLINE_PID;
/** The person driving this body, or 0: on the server a piloted body, offline the player's own body while a person drives it. */
export function pidOf(g: Game, u: Unit): number { return u.pilot || (u === g.me && !g.net && g.driven(u) && !g.cmd?.on ? OFFLINE_PID : 0); }
const pidFor = (g: Game, u: Unit) => u === g.me ? myPid(g) : u.pilot;

/** Every item made from a code, kept: the maker is pure, so one copy serves every match. */
const ITEMS = new Map<number, Item>();
export function itemOf(code: number): Item { let it = ITEMS.get(code); if (!it) { it = makeItem(code); ITEMS.set(code, it); } return it; }

// ---------------------------------------------------------------- the override layer

/** The found gun a body has drawn and can use, or null (the body's own gun: key 1, a wrong-hands gun, or no loot in this match at all). */
export function heldItem(g: Game, u: Unit | null = g.me): Item | null {
  const L = g.loot; if (!L || !u) return null; const c = L.carry[pidFor(g, u)]; if (!c || !c.drawn) return null;
  const code = c.slots[c.drawn - 1]; if (!code) return null; const it = itemOf(code); return canHold(u.kind, it) ? it : null;
}
/** The drawn found gun's code, or 0 for the body's own gun. */
export const heldCode = (g: Game, u: Unit | null = g.me) => heldItem(g, u)?.code ?? 0;
const WEAPONS = new Map<number, Weapon>();
/** A found Ironhold gun as the game's Weapon (name, magazine, time between pulls, reload, weak point). */
export function gunWeapon(it: GunItem): Weapon { let w = WEAPONS.get(it.code); if (!w) WEAPONS.set(it.code, w = { name: it.name, mag: it.mag, cd: it.cd + (it.burst - 1) * BURST_GAP, reload: it.reload, crit: it.crit }); return w; }
/** The gun in the hands: the drawn found gun's numbers, or the body's own gun (always the body's own in a match with no loot). */
export function heldGun(g: Game): Weapon | null {
  const me = g.me; if (!me) return null; const it = heldItem(g); if (it && it.kind === 'gun') return gunWeapon(it);
  const own = unitRule(me.kind).gun; return own || null;
}
/** The body kind whose aim, sights and recoil the drawn gun uses: a found gun borrows its family's stock body, else the body's own kind. */
export function viewKind(g: Game): string { const me = g.me; if (!me) return ''; const it = heldItem(g); return it && it.kind === 'gun' ? FAMILY_KIND[it.family] : me.kind; }
/** Degrees of view the drawn found gun takes off when aimed, or -1 for the body's own. */
export function heldZoom(g: Game): number { const it = heldItem(g); if (it && it.kind === 'gun') return it.zoom; const r = g.me && KINDS[g.me.kind]; return r ? STYLE[r.style].zoom : -1; }

// ---------------------------------------------------------------- drops

/** Things only the screen cares about, set by src/loot/show.ts in the browser: a drop landed (for its sound). */
export const LOOT_SHOW: { landed?: (g: Game, d: Drop) => void; /** the server did not agree with a slot shown ahead of it */ refused?: (g: Game) => void;
  /** a found Ironhold gun's trick went off at `at` (toward `to`), for its look (src/loot/gunfx.ts trickFx) */ trick?: (g: Game, id: TrickId, at: THREE.Vector3, to: THREE.Vector3 | null, u?: Unit | Building) => void;
  /** the tracer width a found Ironhold gun's trick line is sent with (src/loot/gunkit.ts ironW), or 0 for the plain one */ trickW?: (it: Item, id: TrickId) => number } = {};
/** The width a trick's line is drawn with: its own look for an Ironhold gun, else the plain line's. */
const trickW = (it: Item, id: TrickId, plain: number) => LOOT_SHOW.trickW?.(it, id) || plain;

export function addDrop(g: Game, L: LootState, code: number, x: number, z: number, big: boolean): Drop {
  const d: Drop = { id: L.next++, code, x, z, t: big ? LOOT.deathLife : LOOT.life, big, at: g.time }; L.drops.push(d);
  const small = L.drops.filter(o => !o.big);
  if (small.length > LOOT.cap) { const old = small.reduce((a, b) => a.at <= b.at ? a : b); L.drops.splice(L.drops.indexOf(old), 1); }
  L.ver++; LOOT_SHOW.landed?.(g, d); return d;
}
/** A body died. A person's body drops the guns its player carried; a kill by a person's own hands drops one gun (offline or on the server;
 *  a browser in an online match is sent the server's drops instead). Kill tricks (Paymaster, Quick) pay out here. */
export function lootKill(g: Game, u: Unit, from: Unit | Building | null) {
  if (!g.net && g.loot) { const dp = u.pilot || (u === g.me && g.human[u.team] ? OFFLINE_PID : 0); if (dp) deathDrop(g, g.loot, dp, u); }   // the player's own body, driven or watched from above
  if (!from || !isUnit(from) || from.team === u.team || !isEnemy(from.team, u.team)) return;
  if (g.net) { if (from === g.me && g.loot) killPerks(g, from, u); return; }
  const pid = pidOf(g, from); if (!pid) return;
  const L = lootOf(g), c = carryOf(L, pid); killPerks(g, from, u);
  if (g.unpaid.has(u)) return; const [o, f] = costOf(u.kind); if (o + f < LOOT.minCost) return;
  c.kills++;
  const code = rollDrop({ matchSeed: L.seed, victimId: u.id, killCount: c.kills, victimCost: o + f, minute: g.time / 60, weak: false, streak: 0, side: fac(from.team) as 0 | 1 | 2, dropEvery: 1, hold: holdable(from.kind), holdOdds: LOOT.holdOdds });
  if (!isValidCode(code)) return;
  addDrop(g, L, code, u.pos.x, u.pos.z, false);
  if (!c.told) { c.told = true; const b = BLD[LOOT.barracks[fac(from.team)] as keyof typeof BLD]?.name || 'barracks', word = DROP_WORD[fac(from.team)];
    tell(g, pid, from.team, `${word === 'Gun' ? 'That one dropped a gun' : `That one dropped a ${word}`}. Take it to the ${b} and rack it to keep it.`); }
}
function tell(g: Game, pid: number, team: number, text: string) { if (g.evq) g.feedTo = pid; g.feed(FACTION[team].voice, text, 'in', team); if (g.evq) g.feedTo = 0; }
/** A player's body died: the guns found this match fall for LOOT.deathLife seconds; a brought gun goes back to the rack (it never left it). */
function deathDrop(g: Game, L: LootState, pid: number, u: Unit) {
  const c = L.carry[pid]; if (!c) return;
  c.slots.forEach((code, i) => { if (code && !c.brought[i]) addDrop(g, L, code, u.pos.x + (i ? .7 : -.7), u.pos.z, true); });
  c.slots = [0, 0]; c.brought = ['', '']; c.drawn = 0; c.ammo[1] = c.ammo[2] = 0; L.ver++;
}
/** Paymaster banks ore where the world is kept (offline, or the server); Quick refills the magazine on the killer's own machine. */
function killPerks(g: Game, from: Unit, u: Unit) {
  const it = heldItem(g, from); if (!it) return;
  for (const t of it.tricks) {
    if ((t.id === 'paymaster' || t.id === 'quick') && from === g.me) LOOT_SHOW.trick?.(g, t.id, new THREE.Vector3(u.pos.x, UNIT[u.kind].bodyY, u.pos.z), null);
    if (t.id === 'paymaster' && !g.net) { g.purse[from.team] = (g.purse[from.team] || 0) + t.strength; if (from === g.me) g.hud.damage(new THREE.Vector3(from.pos.x, 2.4, from.pos.z), `+${t.strength} ORE`, 'shield'); }
    if (t.id === 'quick' && from === g.me && it.kind === 'gun') { if (g.reloadT > 0) g.cancelReload(); g.ammo = Math.min(it.mag, g.ammo + Math.ceil(it.mag * t.strength)); }
  }
}
/** Once a tick: drops fade, burns tick. */
export function lootTick(g: Game, dt: number) {
  const L = g.loot; if (!L) return;
  // bring two: a player's racked guns come in once their side has a barracks standing (where the world is kept: offline or the server)
  if (!g.net) for (const p in L.bring) { const b = barracksUp(g, teamOfPid(g, +p)); if (b) issue(g, L, +p, b); }
  for (let i = L.drops.length - 1; i >= 0; i--) { const d = L.drops[i]; d.t -= dt; if (d.t <= 0 && !g.net) { L.drops.splice(i, 1); L.ver++; } }
  if (L.burns.length && g.me && g.me.alive) for (let i = L.burns.length - 1; i >= 0; i--) {
    const b = L.burns[i]; if (!b.t.alive) { L.burns.splice(i, 1); continue; } if (g.time < b.next) continue;
    const amt = b.left / b.ticks; b.left -= amt; b.ticks--; b.next = g.time + LOOT.burnT / LOOT.burnTicks;
    L.inTrick = true; L.claim = b.code; try { g.damage(b.t, amt, g.me, false); } finally { L.inTrick = false; L.claim = 0; }
    if (b.ticks <= 0) L.burns.splice(i, 1);
  } else if (L.burns.length) L.burns.length = 0;
}

// ---------------------------------------------------------------- taking, drawing, racking (the server's checks, also run offline)

/** Takes a drop: into the first free slot, or in place of the drawn found gun (the gun in slot 2 when the body's own is drawn) when both are
 *  full; the gun it replaces falls where the body stands. Returns '' when it worked, else why not (the server counts these). */
export function pickUp(g: Game, pid: number, u: Unit, dropId: number): string {
  const L = g.loot; if (!L || !u.alive) return 'no drop'; const i = L.drops.findIndex(d => d.id === dropId); if (i < 0) return 'gone';
  const d = L.drops[i]; if (Math.hypot(d.x - u.pos.x, d.z - u.pos.z) > LOOT.reach + LOOT.slack) return 'far';
  const c = carryOf(L, pid); L.drops.splice(i, 1);
  let s = !c.slots[0] ? 0 : !c.slots[1] ? 1 : -1;
  // both hands full: the gun it replaces falls here, unless it was brought from the rack (then it only goes back to the rack)
  if (s < 0) { s = c.drawn === 2 ? 1 : 0; if (!c.brought[s]) addDrop(g, L, c.slots[s], u.pos.x + Math.sin(u.yaw) * .9, u.pos.z + Math.cos(u.yaw) * .9, false); }
  c.slots[s] = d.code; c.brought[s] = ''; const it = itemOf(d.code); c.ammo[s + 1] = it.kind === 'gun' ? it.mag : 0; L.ver++;
  return '';
}
/** Draws a gun: 0 the body's own, 1 or 2 a found gun that is there and that this body can hold. Returns '' when it worked. */
export function drawSlot(g: Game, pid: number, u: Unit, slot: number): string {
  const L = g.loot; if (!L) return slot ? 'empty' : ''; const c = carryOf(L, pid);
  if (slot !== 0 && slot !== 1 && slot !== 2) return 'no slot';
  if (slot) { const code = c.slots[slot - 1]; if (!code) return 'empty'; if (!canHold(u.kind, itemOf(code))) return 'wrong hands'; }
  c.drawn = slot as 0 | 1 | 2; return '';
}
/** The barracks of this body's own side it is standing at (within LOOT.rackReach of its walls), or null. */
export function barracksAt(g: Game, u: Unit): Building | null {
  for (const b of g.buildings) if (b.alive && b.built && b.team === u.team && LOOT.barracks.includes(b.kind) && g.distToBox(b, u.pos.x, u.pos.z) <= LOOT.rackReach) return b;
  return null;
}
/** Hands a carried gun over to the rack (it leaves the player's slots). Needs the body at its own side's barracks; in a ranked match, at most
 *  LOOT.rankedPuts in the match. A brought gun only goes back (it is still on the rack). `room` false: the rack is full, refused. Returns the
 *  code, or 0. */
export function rackPut(g: Game, pid: number, u: Unit, slot: number, room = true): number {
  const L = g.loot; if (!L || (slot !== 1 && slot !== 2) || !barracksAt(g, u)) return 0; const c = carryOf(L, pid), code = c.slots[slot - 1]; if (!code) return 0;
  const back = c.brought[slot - 1]; if (!back && (!room || (g.lootRule === 'ranked' && c.puts >= LOOT.rankedPuts))) return 0;
  if (!back) c.puts++;
  c.slots[slot - 1] = 0; c.brought[slot - 1] = ''; c.ammo[slot] = 0; if (c.drawn === slot) c.drawn = 0; L.ver++; return code;
}
/** Why a gun on the rack cannot come down into the hands now ('' when it can): the match's rule, the barracks, a free hand, and the gun itself
 *  (a valid code, not already brought in or taken down in this match). Runs offline and on the server; a browser online asks the server. */
export function rackTakeWhy(g: Game, pid: number, u: Unit, code: number, id: string): string {
  if (g.lootRule !== 'bring') return g.lootRule === 'ranked' ? 'ranked' : 'off'; if (!barracksAt(g, u)) return 'far'; if (!isValidCode(code) || !id) return 'no gun';
  const L = lootOf(g), c = carryOf(L, pid); if (c.used.includes(id) || c.brought.includes(id)) return 'in use'; if (c.slots[0] && c.slots[1]) return 'hands full';
  return '';
}
/** Takes a gun down off the rack into the first free hand. '' when it worked, else why not. The rack itself is changed by its keeper. */
export function rackTake(g: Game, pid: number, u: Unit, code: number, id: string): string {
  const why = rackTakeWhy(g, pid, u, code, id); if (why) return why; const L = lootOf(g), c = carryOf(L, pid), s = !c.slots[0] ? 0 : 1;
  c.slots[s] = code >>> 0; c.brought[s] = ''; const it = itemOf(code); c.ammo[s + 1] = it.kind === 'gun' ? it.mag : 0; c.used.push(id); L.ver++; return '';
}
/** Scraps a gun on the rack for ore (LOOT.scrapOre by grade), paid to the player's side. Same rules as taking one down, but no free hand needed. */
export function rackScrap(g: Game, pid: number, u: Unit, code: number, id: string): string {
  if (g.lootRule !== 'bring') return g.lootRule === 'ranked' ? 'ranked' : 'off'; if (!barracksAt(g, u)) return 'far'; if (!isValidCode(code) || !id) return 'no gun';
  const c = carryOf(lootOf(g), pid); if (c.used.includes(id) || c.brought.includes(id)) return 'in use';
  c.used.push(id); g.purse[u.team] = (g.purse[u.team] || 0) + scrapPay(code); return '';
}

// ---------------------------------------------------------------- the player on this machine

/** Draws a slot for the player on this machine: the magazine of the gun put away is kept, the new one's comes back, a reload stops, and the
 *  gun takes LOOT.drawT to come up. Online the server is told. */
export function localDraw(g: Game, slot: number): boolean {
  const me = g.me; if (!me) return false; const L = lootOf(g), c = carryOf(L, myPid(g)), was = c.drawn; if (slot === was) return false;
  if (drawSlot(g, myPid(g), me, slot)) return false;
  c.ammo[was] = g.ammo;
  const it = heldItem(g); g.ammo = c.ammo[slot];
  if (it && it.kind === 'gun') g.ammo = Math.min(g.ammo, it.mag);
  g.cancelReload(); L.burstLeft = 0; g.drawT = LOOT.drawT; g.fireCd = Math.max(g.fireCd, LOOT.drawT * .8); g.ads = Math.min(g.ads, .2);
  g.net?.cmd('lw', slot); return true;
}
/** A new body for the player on this machine: its own gun's magazine is full; a found gun stays drawn if these hands can hold it. */
export function lootPossess(g: Game) {
  const L = g.loot, me = g.me; if (!L || !me) return; const c = L.carry[myPid(g)]; if (!c) return; L.burstLeft = 0;
  c.ammo[0] = g.ammo;
  if (c.drawn && !canHold(me.kind, itemOf(c.slots[c.drawn - 1]))) { c.drawn = 0; g.net?.cmd('lw', 0); }
  if (c.drawn) { const it = itemOf(c.slots[c.drawn - 1]); g.ammo = it.kind === 'gun' ? Math.min(it.mag, c.ammo[c.drawn]) : g.ammo; }
}
/** The drop the player is looking at within LOOT.reach, or null: the nearest one close to the line of sight, or one right underfoot. */
export function lookedDrop(g: Game, eye: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }): Drop | null {
  const L = g.loot, me = g.me; if (!L || !me || !L.drops.length) return null; let best: Drop | null = null, bs = 1e9;
  for (const d of L.drops) {
    const fx = d.x - me.pos.x, fz = d.z - me.pos.z, flat = Math.hypot(fx, fz); if (flat > LOOT.reach) continue;
    const ox = d.x - eye.x, oy = (me.pos.y || 0) + .5 - eye.y, oz = d.z - eye.z, along = ox * dir.x + oy * dir.y + oz * dir.z;
    const off = Math.sqrt(Math.max(0, ox * ox + oy * oy + oz * oz - along * along)), score = flat < 1.1 ? off * .3 : along > 0 && off < .45 + along * .12 ? off : 1e9;
    if (score < bs) { bs = score; best = d; }
  }
  return best;
}
/** Whether the wheel changes guns (the player carries a found gun and the body is a soldier) rather than lifting the view. */
export function wheelGuns(g: Game) { const L = g.loot, me = g.me; if (!L || !me || isWorker(me.kind)) return false; const c = L.carry[myPid(g)]; return !!c && !!(c.slots[0] || c.slots[1]); }

// ---------------------------------------------------------------- what a hit does

/** A hit by the player's own body, before it lands: a found gun's Plate Cut and Shield Cut. A Tuning or Graft is a weapon of its own
 *  (src/sides/drive.ts deals its hits and plays its tricks), so it is left alone here. Runs where the hit starts (offline, or the player's own
 *  browser online), never on the server, and never on a trick's own damage. */
export function lootShape(g: Game, t: Unit | Building, amt: number, crit: boolean): number {
  const L = g.loot; if (!L || L.inTrick) return amt; const it = heldItem(g); if (!it) return amt;
  if (it.kind !== 'gun') return amt; void crit;
  for (const tr of it.tricks) {
    if (tr.id === 'platecut' && (hasTag(t, 'plated') || ((isUnit(t) ? (UNIT[t.kind] as any).armour : (BLD[t.kind] as any).armour) || 0) > 0)) amt *= 1 + tr.strength;
    if (tr.id === 'shieldcut' && isUnit(t) && t.shield > 0 && fac(t.team) === 1) { const sh = Math.min(t.shield, amt * tr.strength); amt = sh + Math.max(0, amt - sh / tr.strength); }
  }
  return amt;
}
/** After a hit by the player's own body has been shaped: Pierce, Blast, Arc, Burn and (offline) Leech. Their damage goes through Game.damage
 *  like any hit, so online each one is a claim the server checks. */
export function lootHit(g: Game, t: Unit | Building, amt: number) {
  const L = g.loot, me = g.me; if (!L || L.inTrick || !me) return; const it = heldItem(g); if (!it || !it.tricks.length || !t.alive) return;
  L.inTrick = true;
  try {
    for (const tr of it.tricks) {
      const s = tr.strength;
      if (tr.id === 'pierce' && isUnit(t)) {
        // on along the line from the shooter through the body it hit, from just past that body's far side
        const D = new THREE.Vector3(t.pos.x - me.pos.x, 0, t.pos.z - me.pos.z); if (D.lengthSq() < 1e-6) D.set(Math.sin(g.yaw), 0, Math.cos(g.yaw)); D.normalize();
        const o = new THREE.Vector3(t.pos.x, UNIT[t.kind].bodyY + (t.pos.y || 0) + (t.alt || 0), t.pos.z).addScaledVector(D, UNIT[t.kind].rad + .25);
        const h = g.ray(o, D, LOOT.pierceReach, -1, t);
        if (h?.unit && h.unit !== me && isEnemy(me.team, h.unit.team)) { g.damage(h.unit, amt * s, me, false); const e = o.clone().addScaledVector(D, h.dist); g.tracer(o, e, undefined, trickW(it, 'pierce', .05)); LOOT_SHOW.trick?.(g, 'pierce', o, e); }
      }
      if (tr.id === 'blast') { const n = 2.5; for (const o of g.units) if (o.alive && o !== t && isEnemy(me.team, o.team) && Math.hypot(o.pos.x - t.pos.x, o.pos.z - t.pos.z) <= n + UNIT[o.kind].rad) g.damage(o, amt * s, me, false); g.fx?.blastAt?.(t.pos, n * .6); LOOT_SHOW.trick?.(g, 'blast', new THREE.Vector3(t.pos.x, (t.pos.y || 0) + .3, t.pos.z), null); }
      if (tr.id === 'arc') {
        let best: Unit | null = null, bd = 6; for (const o of g.units) { if (!o.alive || o === t || !isEnemy(me.team, o.team) || o.inside) continue; const d = Math.hypot(o.pos.x - t.pos.x, o.pos.z - t.pos.z); if (d < bd) { bd = d; best = o; } }
        if (best) { g.damage(best, amt * s, me, false); const a = new THREE.Vector3(t.pos.x, isUnit(t) ? UNIT[t.kind].bodyY : 1.5, t.pos.z), b = new THREE.Vector3(best.pos.x, UNIT[best.kind].bodyY, best.pos.z); g.tracer(a, b, undefined, trickW(it, 'arc', .06)); LOOT_SHOW.trick?.(g, 'arc', a, b); }
      }
      if (tr.id === 'burn') { const was = L.burns.find(b => b.t === t); const add = amt * s; if (was) { was.left = Math.max(was.left, add); was.ticks = LOOT.burnTicks; was.code = it.code; } else L.burns.push({ t, left: add, ticks: LOOT.burnTicks, next: g.time + LOOT.burnT / LOOT.burnTicks, code: it.code }); LOOT_SHOW.trick?.(g, 'burn', new THREE.Vector3(t.pos.x, isUnit(t) ? UNIT[t.kind].bodyY : 1.5, t.pos.z), null, t); }
      if (tr.id === 'leech' && !g.net && me.alive) me.hp = Math.min(me.maxHp, me.hp + amt * s);
      if (tr.id === 'leech' || tr.id === 'shieldcut' || tr.id === 'platecut') LOOT_SHOW.trick?.(g, tr.id, new THREE.Vector3(t.pos.x, isUnit(t) ? UNIT[t.kind].bodyY : 1.5, t.pos.z), null);
    }
  } finally { L.inTrick = false; }
}
/** A shot from the drawn gun that met the ground or a wall: with Skip it bounces once, off the ground upward or off a wall back across,
 *  and keeps the trick's share of its damage. `dmg` is what the shot would have done to a body. */
export function lootMiss(g: Game, end: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, dmg: number, wall: { x: number; z: number } | null) {
  const L = g.loot, me = g.me; if (!L || L.inTrick || !me) return; const it = heldItem(g); const tr = it?.tricks.find(x => x.id === 'skip'); if (!tr) return;
  const o = new THREE.Vector3(end.x, Math.max(.15, end.y) + .05, end.z), v = new THREE.Vector3(d.x, d.y, d.z);
  if (wall) { const nx = end.x - wall.x, nz = end.z - wall.z, l = Math.hypot(nx, nz) || 1, k = (v.x * nx + v.z * nz) / l; v.x -= 2 * k * nx / l; v.z -= 2 * k * nz / l; }
  else v.y = Math.abs(v.y) * .6 + .02;
  v.normalize(); o.addScaledVector(v, .1);
  const h = g.ray(o, v, LOOT.skipReach, -1, me), e2 = o.clone().addScaledVector(v, h ? h.dist : LOOT.skipReach);
  g.tracer(o, e2, undefined, trickW(it!, 'skip', .04)); LOOT_SHOW.trick?.(g, 'skip', o, e2);
  if (h?.unit && isEnemy(me.team, h.unit.team)) { L.inTrick = true; try { g.damage(h.unit, dmg * tr.strength, me, false); } finally { L.inTrick = false; } }
}
/** After the server lets a claim stand: Leech heals the body that made it, by the gun the claim names, and a Tuning's Choir Mend gives its
 *  shield back. Offline the driven attack does the mending itself (src/sides/drive.ts). */
export function lootLeech(g: Game, u: Unit, amt: number, code: number) {
  if (!code || !g.loot) return; const c = g.loot.carry[u.pilot]; if (!c || !c.slots.includes(code)) return; const it = itemOf(code), tr = it.tricks.find(t => t.id === 'leech'), md = it.tricks.find(t => t.id === 'mend');
  if (tr && u.alive) u.hp = Math.min(u.maxHp, u.hp + amt * tr.strength);
  if (md && u.alive) u.shield = Math.min(u.maxShield, u.shield + amt * md.strength);
}

/** A Tuning or Graft on a body with no attack of its own in src/sides/table.ts (none are left: every holder has a row there): its speed
 *  cuts the wait the body's own attack set this frame. */
export function lootRate(g: Game, before: number) {
  const it = heldItem(g); if (!it || it.kind === 'gun' || g.fireCd <= before) return; g.fireCd = before + (g.fireCd - before) / it.rate;
}

// ---------------------------------------------------------------- the wire

/** The loot part of one side's snapshot: the drops (when they changed, or every two seconds) and the guns each of the side's players carries. */
export function lootSnap(g: Game, key: string, friend: (team: number) => boolean): any {
  const L = g.loot; if (!L) return undefined;
  const out: any = { v: L.ver, c: {} as Record<number, number[]> };
  if (L.sent[key] !== L.ver || g.time - (L.sentT[key] ?? -9) > 2) { L.sent[key] = L.ver; L.sentT[key] = g.time; out.d = L.drops.map(d => [d.id, d.code, Math.round(d.x * 10), Math.round(d.z * 10), Math.ceil(d.t), d.big ? 1 : 0]); }
  for (const p in L.carry) { const pid = +p, team = g.teams[pid]; if (team === undefined || !friend(team)) continue; const c = L.carry[pid]; out.c[pid] = c.brought[0] || c.brought[1] ? [c.slots[0], c.slots[1], c.drawn, c.brought[0] ? 1 : 0, c.brought[1] ? 1 : 0] : [c.slots[0], c.slots[1], c.drawn]; }
  return out;
}
/** A browser in an online match takes the server's word on the drops and on what it carries. Its own drawn slot and magazines stay its own. */
export function lootApply(g: Game, s: any) {
  if (!s || typeof s !== 'object') return; const L = lootOf(g);
  if (Array.isArray(s.d)) {
    const had = new Map(L.drops.map(d => [d.id, d])), now: Drop[] = [], first = !L.seen;
    for (const r of s.d) { if (!Array.isArray(r) || !isValidCode(r[1])) continue; if (L.guess && L.guess.drop === r[0] && g.time - L.guess.t < LOOT.guessT) continue;   // taken here, not yet on the server's list
      const o = had.get(r[0]); if (o) { o.t = r[4]; now.push(o); continue; }
      const d: Drop = { id: r[0], code: r[1] >>> 0, x: r[2] / 10, z: r[3] / 10, t: r[4], big: !!r[5], at: g.time }; now.push(d); if (!first) LOOT_SHOW.landed?.(g, d); }
    L.drops = now; L.seen = true; for (const id in L.asked) if (!now.some(d => d.id === +id) || g.time - L.asked[id] > 1.5) delete L.asked[id];
  }
  const mine = s.c?.[myPid(g)];
  if (Array.isArray(mine)) { const c = carryOf(L, myPid(g)), was = [...c.slots], G = L.guess;
    for (let i = 0; i < 2; i++) c.brought[i] = mine[3 + i] ? '1' : ''; L.got = Math.max(L.got, (mine[3] ? 1 : 0) + (mine[4] ? 1 : 0));
    // a slot shown ahead of the server: kept until the server agrees, or put back when it has not in LOOT.guessT
    if (G) { const code = isValidCode(mine[G.slot]) ? mine[G.slot] >>> 0 : 0;
      if (code === G.code) { L.guess = null; if (G.drop) L.found[Math.max(0, GRADES.findIndex(x => x.id === codeParts(code).grade))]++; }
      else if (g.time - G.t >= LOOT.guessT) { L.guess = null; if (G.id) c.used = c.used.filter(x => x !== G.id); LOOT_SHOW.refused?.(g); } }
    for (let i = 0; i < 2; i++) { const code = isValidCode(mine[i]) ? mine[i] >>> 0 : 0; if (L.guess && L.guess.slot === i) continue; if (code !== was[i]) { c.slots[i] = code; const it = code ? itemOf(code) : null; c.ammo[i + 1] = it && it.kind === 'gun' ? it.mag : 0;
      if (!c.drawn && code && !was[0] && !was[1] && g.me && !isWorker(g.me.kind) && canHold(g.me.kind, it!)) { c.ammo[0] = g.ammo; c.drawn = (i + 1) as 1 | 2; g.ammo = c.ammo[i + 1]; g.drawT = LOOT.drawT; g.net?.cmd('lw', c.drawn); continue; }   // the first found gun comes straight up, as offline
      if (c.drawn === i + 1) { c.drawn = 0; g.ammo = c.ammo[0] || g.ammo; if (code && g.me && canHold(g.me.kind, it!)) { c.drawn = (i + 1) as 1 | 2; g.ammo = c.ammo[i + 1]; } g.net?.cmd('lw', c.drawn); } } }
  }
  L.ver = typeof s.v === 'number' ? s.v : L.ver;
}
/** A loot command from a player, on the server: 'lp' take a drop, 'lw' draw a slot, 'lk' hand a gun to the rack (['lk', slot, room]: room 0
 *  when the player's rack is full), 'lt' take a racked gun down and 'ls' scrap one (['lt' or 'ls', rack id, code]: the match fills in the code
 *  from the rack the server keeps, src/match.ts, so a browser never names its own gun). Each is checked here; the rack's keeper is told. */
export const lootDropped: Record<string, number> = {};
export function lootCmd(g: Game, pid: number, unit: Unit | null, c: any[]) {
  const n = (i: number) => typeof c[i] === 'number' && isFinite(c[i]) ? c[i] : -1, no = (why: string) => { lootDropped[c[0] + ' ' + why] = (lootDropped[c[0] + ' ' + why] || 0) + 1; };
  if (!unit || !unit.alive) return no('no body');
  if (c[0] === 'lp') { const why = pickUp(g, pid, unit, n(1)); if (why) no(why); }
  else if (c[0] === 'lw') { const why = drawSlot(g, pid, unit, n(1)); if (why) no(why); }
  else if (c[0] === 'lk') { const L = lootOf(g), cr = carryOf(L, pid), s = n(1), back = s === 1 || s === 2 ? cr.brought[s - 1] : ''; const code = rackPut(g, pid, unit, s, c.length < 3 || !!c[2]); if (!code) return no('refused'); RACK_HOOKS.get(g)?.(pid, 'put', code, back); }
  else if (c[0] === 'lt' || c[0] === 'ls') { const id = typeof c[1] === 'string' ? c[1].slice(0, RACK.idMax) : '', code = n(2) >>> 0;
    const why = c[0] === 'lt' ? rackTake(g, pid, unit, code, id) : rackScrap(g, pid, unit, code, id); if (why) return no(why); RACK_HOOKS.get(g)?.(pid, c[0] === 'lt' ? 'take' : 'scrap', code, id); }
}
/** Whether a claim's gun is one this player carries and the claiming body can hold (0, the body's own gun, always is). */
export function claimGun(g: Game, unit: Unit, code: number): boolean {
  if (!code) return true; const c = g.loot?.carry[unit.pilot]; return !!c && c.slots.includes(code) && isValidCode(code) && canHold(unit.kind, itemOf(code));
}

// ---------------------------------------------------------------- the rack

/** The part of the rack this player's side uses in a match (Ironhold guns, Veyl Tunings or Gloam Grafts): the rack panel shows only these. */
export const sideRack = (g: Game, items: RackItem[]) => { const sd = fac(g.me ? g.me.team : g.myTeam); return items.filter(i => sideOfCode(i.code) === sd); };
/** A rack kept by the match server, seen from a browser in an online match: the list is the server's copy (src/net.ts keeps it); putting,
 *  taking and scrapping are asked of the server by the rack panel (src/loot/input.ts), so these only answer. */
export function serverRack(items: () => RackItem[]): LootRack {
  return { cap: RACK.cap, persistent: true, list: items, add: () => '', take: id => items().find(x => x.id === id)?.code ?? 0, scrap: id => items().find(x => x.id === id)?.code ?? 0 };
}
const rackOf = (r: Rack, now: () => number) => {
  let rack = r; const self: LootRack & { rack: () => Rack } = {
    cap: RACK.cap, persistent: false, rack: () => rack,
    list: () => rack.items,
    add(code) { const at = now(), res = addItem(rack, { code, id: gunId(code, at, rack.items.length), at, from: 'match' }); if (res.ok) rack = res.rack; return res.ok ? '' : (res as any).why || 'refused'; },
    take(id) { const it = rack.items.find(x => x.id === id); if (!it) return 0; const res = takeOff(rack, id, now()); if (res.ok) rack = res.rack; return res.ok ? it.code : 0; },
    scrap(id) { const it = rack.items.find(x => x.id === id); if (!it) return 0; const res = scrapItem(rack, id); if (res.ok) rack = res.rack; return res.ok ? it.code : 0; },
  };
  return self;
};
/** A rack kept only in memory (tests, and a page that has no save yet). */
export function memoryRack(r: Rack = emptyRack(), now = () => Date.now()): LootRack { return rackOf(r, now); }
/** A rack that saves through the save layer (src/loot/save.ts): every change goes through RackSave.change, which saves it soon after. */
export function savedRack(save: RackSave, persistent: boolean, note = ''): LootRack {
  const now = () => Date.now(), run = (fn: (r: Rack) => Result) => save.change(fn);
  return {
    cap: RACK.cap, persistent, note, list: () => save.rack.items,
    add(code) { const at = now(), res = run(r => addItem(r, { code, id: gunId(code, at, r.items.length), at, from: 'match' }, at)); return res.ok ? '' : (res as any).why || 'refused'; },
    take(id) { const it = save.rack.items.find(x => x.id === id); if (!it) return 0; const res = run(r => takeOff(r, id, now())); return res.ok ? it.code : 0; },
    scrap(id) { const it = save.rack.items.find(x => x.id === id); if (!it) return 0; const res = run(r => scrapItem(r, id, now())); return res.ok ? it.code : 0; },
  };
}
/** Ore a scrapped gun pays (offline). */
export const scrapPay = (code: number) => LOOT.scrapOre[Math.max(0, GRADES.findIndex(x => x.id === codeParts(code).grade))] || 0;
/** Words for a family on a card ('Rifle', 'Burst Rifle', ...). */
export const familyWord = (f: Family) => FAMILY_NAME[f];
export { STOCK };

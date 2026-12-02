// The kit in play (stage 9a): the Fixed ability keys, the new driven-only abilities, the charged move and its meter. The table is src/kit.ts;
// the looks and the HUD row are src/kitshow.ts.
//
// Keys. In the Fixed set (src/keys.ts) C, E and Q are slots, not actions: each frame the press is handed to what the body's slot holds (the
// key its drive code reads, an ability, or a new ability), and the keys the body's abilities used to sit on do nothing by themselves, so one
// key does one thing. Left Alt is the body's movement. In the Classic set nothing here touches a key except the charged move's own key.
//
// Rules. The new abilities and the charged moves are ordinary abilities to src/core/ability.ts (found through EXTRA_AB, never listed in
// abilitiesOf, so no bot brain, autocast or command card ever sees them), so online the client asks ('ab'), the server checks and casts, and
// every screen that can see the caster plays its look. They may only be cast by a body somebody drives. Their damage is dealt where the rules
// run (the host, or the match server), never claimed by a client, so src/net-arms.ts needs no new rows.
//
// The meter is kept where the rules run, per player (a pilot id online, 0 offline), from damage that has already passed the server's checks.
// A client keeps its own copy for the HUD from what it sees of its own hits; the server's is the one that counts.
//
// Nothing here runs for a match nobody plays: every entry point returns at once without a driven body, and no dice are used.
import * as THREE from 'three';
import type { Game } from './game';
import type { Unit, Building } from './data';
import { UNIT, isUnit } from './data';
import { EXTRA_AB, useAbility, whyNot, abilityOf, type AbilityDef, type Target } from './core/ability';
import { addHitFilter, type Hit } from './core/registry';
import { addStatus } from './core/status';
import { isEnemy } from './core/sides';
import { costOf } from './core/econ';
import { sfx } from './audio';
import { fixedKeys, chargeId } from './keys';
import { KIT, NEW, METER, CHARGE_K, chargedOf, dpsOf, fillDealt, fillTook, fillTime, oldKeys, pulseAt, pulseFrom, type PulseFrom, type Slot, type Charged, type NewAbility } from './kit';
import { showKit, showCharged, KITSHOW, unslotted } from './kitshow';
import { lookedDrop, barracksAt } from './loot/play';

/** Fixed keys: Tab held this long (s) opens the swap wheel; a shorter tap is the last body. */
export const KIT_TAB = .2;
/** Fixed keys: F is the one use key. With a friend under the crosshair and a gun on the ground or the rack in reach as well, the use wins
 *  (and the prompt says which). */
export function useWins(g: Game, me: Unit, eye: THREE.Vector3, dir: THREE.Vector3): boolean { return !!g.loot && (!!lookedDrop(g, eye, dir) || !!barracksAt(g, me)); }

// ---------------------------------------------------------------- per match state
interface Run { u: Unit; c: Charged; pid: number; go: number; end: number; next: number; fired: boolean; /** where the body stood and the way it aimed when the move started, and how many pulses have gone (stage 15: 'ahead' pulses walk along that line) */ from: PulseFrom; n: number; /** where the last pulse landed (for the tests) */ last?: [number, number] }
interface Blast { u: Unit; x: number; z: number; at: number; dmg: number; r: number }
export interface KitState {
  /** The charged-move meter of each player (0 to 1). */ meter: Map<number, number>;
  /** When each player last dealt or took a hit. */ fight: Map<number, number>;
  runs: Run[]; blasts: Blast[]; buffed: Set<Unit>;
  // this screen's own keys
  alt: boolean; boostT: number; bx: number; bz: number; cDown: number; rx: number; ry: number; pick: number; full: boolean; dead: boolean; flash: number;
  /** The game time each slot (c, e, move, main, q) was last used on this screen: read by the practice range's lessons (src/range.ts). */ used: Record<string, number>;
}
const KS = new WeakMap<Game, KitState>();
export function kitState(g: Game): KitState {
  let s = KS.get(g); if (!s) KS.set(g, s = { meter: new Map(), fight: new Map(), runs: [], blasts: [], buffed: new Set(), alt: false, boostT: 0, bx: 0, bz: 0, cDown: -1, rx: 0, ry: 0, pick: -1, full: false, dead: false, flash: 0, used: {} });
  return s;
}
/** Timed effects on a body from the kit: guard [until, share], mark [until, share, team], heal [until, per second], veil [until, share
 *  of its hits it heals], pace [until, share]. Only bodies a kit has touched carry one. */
interface Buffs { g?: [number, number]; m?: [number, number, number]; h?: [number, number]; v?: [number, number]; p?: [number, number] }
const buffsOf = (g: Game, u: Unit): Buffs => { const b = (u as any).kit || ((u as any).kit = {}); kitState(g).buffed.add(u); return b; };

/** On the host, while a player's ability ask is cast: how much earlier (s) a thrown charge bursts, the time since the player threw it on their
 *  screen (src/netgame.ts abilityAsk, src/rewind.ts leadFor). Never set in a match nobody plays online. */
export const KIT_LEAD = new WeakMap<Game, number>();
/** Which player a body belongs to: its pilot online, 0 for this screen's own body offline, -1 for a body nobody drives. */
export function pidOf(g: Game, u: Unit): number { return u.pilot ? u.pilot : u === g.me && g.me ? (g.net ? g.net.id : 0) : -1; }
const worthOf = (kind: string) => { const c = costOf(kind as any); return c[0] + c[1]; };
/** A player's meter, 0 to 1. */
export const meterOf = (g: Game, pid: number) => KS.get(g)?.meter.get(pid) ?? 0;
/** Whether charged moves are on in this match (a versus host can switch them off: Rules.charged). */
export const chargedOn = (g: Game) => !g.kitOff;
function addMeter(g: Game, pid: number, v: number) { const s = kitState(g); s.meter.set(pid, Math.max(0, Math.min(1, (s.meter.get(pid) ?? 0) + v))); }
function mulMeter(g: Game, pid: number, k: number) { const s = kitState(g), m = s.meter.get(pid); if (m) s.meter.set(pid, m * k); }

// ---------------------------------------------------------------- the meter
/** Every hit that lands where the rules run: fills the meter of the player who dealt it and of the player who took it, and heals a veiled
 *  body by its share. Game.damage calls this only when a driven body is on one end. */
export function kitFeed(g: Game, t: Unit | Building, took: number, from: Unit | Building | null) {
  if (!(took > 0) || !from || from.team === t.team || !chargedOn(g)) return;
  const s = kitState(g);
  if (isUnit(from)) { const pid = pidOf(g, from); if (pid >= 0) { if (!s.runs.some(r => r.pid === pid)) addMeter(g, pid, took * fillDealt(from.kind, worthOf(from.kind))); s.fight.set(pid, g.time);
    const v = (from as any).kit?.v as Buffs['v']; if (v && v[0] > g.time && from.alive) from.hp = Math.min(from.maxHp, from.hp + took * v[1]); } }
  if (isUnit(t)) { const pid = pidOf(g, t); if (pid >= 0) { addMeter(g, pid, took * fillTook(t.kind, t.maxHp + (t.maxShield || 0))); s.fight.set(pid, g.time); if (t.hp <= 0) mulMeter(g, pid, METER.death); } }
}
/** The same for this screen's own copy on a client (the death card's record calls it, src/feel.ts). `out` true for a hit this body dealt. */
export function kitSeen(g: Game, out: boolean, amt: number) {
  const me = g.me; if (!g.net || !me || !(amt > 0) || !chargedOn(g)) return; const pid = g.net.id, s = kitState(g);
  if (out) { if (!s.runs.length) addMeter(g, pid, amt * fillDealt(me.kind, worthOf(me.kind))); } else addMeter(g, pid, amt * fillTook(me.kind, me.maxHp + (me.maxShield || 0)));
  s.fight.set(pid, g.time);
}
/** A player changed bodies (not after a death): a quarter of the meter goes. */
export function kitSwap(g: Game, pid: number) { if (pid >= 0) mulMeter(g, pid, METER.swap); }

// ---------------------------------------------------------------- the abilities
const DEFS = new Map<string, AbilityDef>();
const driven = (g: Game, u: Unit) => !!u.pilot || (u === g.me && !!g.me);
/** The point a new ability is aimed at: what the crosshair is on within reach, else the ground under it, else `far` metres ahead. */
export function kitAim(g: Game, eye: THREE.Vector3, dir: THREE.Vector3, look: Hit | null, far: number): Target {
  const o = look && (look.unit || look.b); if (o && look!.dist <= far + 2) return { x: o.pos.x, z: o.pos.z, id: o.id };
  const d = look ? Math.min(look.dist, far) : dir.y < -.02 ? Math.min(far, -eye.y / dir.y) : far; return { x: eye.x + dir.x * d, z: eye.z + dir.z * d };
}
const near = (g: Game, x: number, z: number, r: number, f: (u: Unit) => boolean) => g.units.filter(u => u.alive && !u.inside && f(u) && Math.hypot(u.pos.x - x, u.pos.z - z) <= r + UNIT[u.kind].rad);
const foeTo = (u: Unit) => (o: Unit) => isEnemy(o.team, u.team);
const friendTo = (u: Unit) => (o: Unit) => o.team === u.team;
function newDef(id: string, a: NewAbility): AbilityDef {
  const target = a.verb === 'mark' || a.verb === 'blast' || a.verb === 'spot' ? 'point' : 'self';
  return { key: 'k_' + id, name: a.name, hotkey: '', energy: a.energy, cd: a.cd, cast: 0, range: a.range, target, blurb: a.blurb,
    can: (g, u) => driven(g, u),
    effect: (g, u, t) => {
      const now = g.time;
      if (a.verb === 'guard') { const b = buffsOf(g, u); b.g = [now + a.t, a.k]; }
      else if (a.verb === 'haste') { const b = buffsOf(g, u); b.p = [now + a.t, a.k]; }
      else if (a.verb === 'heal') { const b = buffsOf(g, u); b.h = [now + a.t, a.k * u.maxHp / a.t]; }
      else if (a.verb === 'aid') { for (const o of near(g, u.pos.x, u.pos.z, a.r, friendTo(u))) o.hp = Math.min(o.maxHp, o.hp + a.k * o.maxHp); }
      else if (a.verb === 'blast') kitState(g).blasts.push({ u, x: t.x, z: t.z, at: now + a.t - (KIT_LEAD.get(g) ?? 0), dmg: a.dmg, r: a.r });
      else if (a.verb === 'mark' || a.verb === 'spot') {
        let o = t.id ? g.units.find(x => x.id === t.id && x.alive) || null : null; if (o && !isEnemy(o.team, u.team)) o = null;
        if (!o && a.r) o = near(g, t.x, t.z, a.r, foeTo(u)).sort((p, q) => Math.hypot(p.pos.x - t.x, p.pos.z - t.z) - Math.hypot(q.pos.x - t.x, q.pos.z - t.z))[0] || null;
        if (o) { buffsOf(g, o).m = [now + a.t, a.k, u.team]; addStatus(o, 'revealed', a.t); }
      }
    },
    show: (g, u, t) => { if (a.verb === 'haste' && u === g.me) buffsOf(g, u).p = [g.time + a.t, a.k]; showKit(g, u, id, a, t); } };
}
function chargedDef(c: Charged): AbilityDef {
  return { key: 'q', name: c.name, hotkey: '', energy: 0, cd: 1, cast: 0, range: 0, target: 'self', blurb: c.blurb,
    can: (g, u) => driven(g, u) && chargedOn(g) && meterOf(g, pidOf(g, u)) >= 1,
    effect: (g, u) => { const pid = pidOf(g, u), s = kitState(g); s.meter.set(pid, 0); const go = g.time + c.wind; s.runs.push({ u, c, pid, go, end: go + c.t, next: go, fired: false, from: pulseFrom(u), n: 0 }); },
    show: (g, u) => { if (u === g.me && c.kind === 'veil') buffsOf(g, u).p = [g.time + c.wind + c.t, c.k]; showCharged(g, u, c); } };
}
// The new abilities and the charged moves are found by key for any body whose kit holds them, and for no other.
EXTRA_AB.of = (kind: string, key: string) => {
  const r = KIT[kind]; if (!r) return null;
  if (key === 'q') { const c = chargedOf(kind)!, k = 'q:' + r.side + r.role; let d = DEFS.get(k); if (!d) DEFS.set(k, d = chargedDef(c)); return d; }
  if (!key.startsWith('k_')) return null; const id = key.slice(2);
  if (![r.main, r.second, r.c, r.e, r.move].some(s => s.kit === id) || !NEW[id]) return null;
  let d = DEFS.get(key); if (!d) DEFS.set(key, d = newDef(id, NEW[id])); return d;
};

// Guard and mark change a hit. A body the kit never touched has no `kit` and the hit passes as it was.
addHitFilter((g, t, amt, from) => {
  const b = (t as any).kit as Buffs | undefined; if (!b) return amt; const now = g.time;
  if (b.g && b.g[0] > now) amt *= 1 - b.g[1];
  if (b.m && b.m[0] > now && from && from.team === b.m[2]) amt *= 1 + b.m[1];
  return amt;
});
/** Extra speed from the kit (Game.pace). 1 for every body it never touched. */
export function kitPace(g: Game, u: Unit) { const p = (u as any).kit?.p as Buffs['p']; return p && p[0] > g.time ? 1 + p[1] : 1; }

// ---------------------------------------------------------------- every frame
/** Where the rules run: blasts going off, charged moves running, heals ticking, the meter filling with time in a fight. On a client: this
 *  screen's own meter copy and its full cue. */
export function kitTick(g: Game, dt: number) {
  const s = KS.get(g); if (!s) return; const now = g.time, me = g.me;
  if (me) { const pid = pidOf(g, me), m = meterOf(g, pid);
    if (!me.alive && !s.dead) { s.dead = true; if (g.net) mulMeter(g, pid, METER.death); } if (me.alive) s.dead = false;
    const full = m >= 1 && chargedOn(g); if (full && !s.full && g.evq === null) { sfx.open(); s.flash = 1; } s.full = full; s.flash = Math.max(0, s.flash - dt); }
  // the time share of the fill, for every player in a fight
  for (const [pid, t] of s.fight) if (now - t < METER.fightT && (!g.net || (me && pid === g.net.id))) { const b = me && pidOf(g, me) === pid ? me : g.units.find(u => u.pilot === pid && u.alive); addMeter(g, pid, fillTime(b ? b.kind : '') * dt); }
  if (g.net) { for (let i = s.runs.length - 1; i >= 0; i--) if (now > s.runs[i].end + .2) s.runs.splice(i, 1); return; }
  for (let i = s.blasts.length - 1; i >= 0; i--) { const b = s.blasts[i]; if (now < b.at) continue; s.blasts.splice(i, 1); hurtAround(g, b.u, b.x, b.z, b.r, b.dmg, 0, 0); }
  for (const u of s.buffed) { const b = (u as any).kit as Buffs; if (!u.alive) { s.buffed.delete(u); continue; } if (b.h && b.h[0] > now) u.hp = Math.min(u.maxHp, u.hp + b.h[1] * dt); }
  for (let i = s.runs.length - 1; i >= 0; i--) { const r = s.runs[i]; if (!r.u.alive || now > r.end + 1e-6 && r.fired) { s.runs.splice(i, 1); continue; } if (now >= r.go) runStep(g, r, dt); }
}
/** Damage to every enemy within `r` of a spot (units, then buildings at half), with a slow or a root. Returns how many it hit. A charged
 *  move hits what is under it even from a body whose gun cannot (a flier's drop on the ground): g.kitHit skips the canHit test. */
function hurtAround(g: Game, u: Unit, x: number, z: number, r: number, dmg: number, slow: number, root: number, air = true) {
  if (!u.alive && !u.hp) return 0; let n = 0;
  for (const o of near(g, x, z, r, foeTo(u))) { if (!air && o.air) continue; g.kitHit = true; g.damage(o, dmg, u); g.kitHit = false; n++; if (slow) addStatus(o, 'slow', 1, slow); if (root) addStatus(o, 'root', root); }
  for (const b of g.buildings) if (b.alive && isEnemy(b.team, u.team) && g.distToBox(b, x, z) < r) { g.damage(b, dmg * .5, u); n++; }
  return n;
}
function runStep(g: Game, r: Run, dt: number) {
  const c = r.c, u = r.u, now = g.time, dps = dpsOf(u.kind, worthOf(u.kind)) * CHARGE_K.worth;
  if (!r.fired) { r.fired = true;
    if (c.kind === 'ring') { hurtAround(g, u, u.pos.x, u.pos.z, c.r, c.dmg * dps, c.slow, c.root); r.end = now; return; }
    if (c.kind === 'guard') { buffsOf(g, u).g = [now + c.t, c.k]; for (const o of near(g, u.pos.x, u.pos.z, c.r, friendTo(u))) if (o !== u) { const b = buffsOf(g, o); if (!b.g || b.g[0] < now + c.t) b.g = [now + c.t, c.k2]; } return; }
    if (c.kind === 'shield') { for (const o of near(g, u.pos.x, u.pos.z, c.r, friendTo(u))) addStatus(o, 'shielded', c.t, c.k * o.maxHp); return; }
    if (c.kind === 'veil') { addStatus(u, 'unseen', c.t); const b = buffsOf(g, u); b.p = [now + c.t, c.k]; b.v = [now + c.t, c.k2]; return; }
  }
  if (c.kind === 'heal') { for (const o of near(g, u.pos.x, u.pos.z, c.r, friendTo(u))) o.hp = Math.min(o.maxHp, o.hp + c.k * o.maxHp * dt); if (c.slow && now >= r.next) { r.next = now + .5; for (const o of near(g, u.pos.x, u.pos.z, c.r, foeTo(u))) addStatus(o, 'slow', .6, c.slow); } return; }
  while ((c.kind === 'pulses' || c.kind === 'zap') && now >= r.next && r.next <= r.end + 1e-6) {
    r.next += c.every; const amt = c.dmg * dps * c.every;
    if (c.kind === 'zap') { const o = near(g, u.pos.x, u.pos.z, c.r, foeTo(u)).sort((p, q) => Math.hypot(p.pos.x - u.pos.x, p.pos.z - u.pos.z) - Math.hypot(q.pos.x - u.pos.x, q.pos.z - u.pos.z))[0]; if (o) { g.kitHit = true; g.damage(o, amt, u); g.kitHit = false; } continue; }
    const [x, z] = pulseAt(u, c, r.from, r.n++); r.last = [x, z]; hurtAround(g, u, x, z, c.r, amt, c.slow, 0, c.at !== 'below');
  }
}

// ---------------------------------------------------------------- the keys
/** Start of Game.updatePlayer, Fixed keys: Left Alt for a body whose movement is not the dash (a flier's boost runs here, the body's own
 *  movement ability is handed over later, in kitKeys). */
export function kitEarly(g: Game, P: Set<string>, dt: number) {
  const me = g.me!, s = kitState(g), r = KIT[me.kind];
  if (s.boostT > 0) { s.boostT -= dt; const a = NEW[r?.move.kit || ''] || NEW.i_thrust, v = a.k * dt; me.pos.x += s.bx * v; me.pos.z += s.bz * v; me.moving = true; g.collide(me, me.pos.x, me.pos.z); }
  if (!fixedKeys() || !r || r.move.code === 'AltLeft') return;
  s.alt = P.has('AltLeft'); P.delete('AltLeft');
  if (s.alt && r.move.kit) { s.alt = false; const a = NEW[r.move.kit], key = 'k_' + r.move.kit; if ((me.abCd?.[key] ?? 0) > 0) { sfx.deny(); return; } (me.abCd || (me.abCd = {}))[key] = a.cd;
    s.boostT = a.t; s.bx = Math.sin(g.yaw); s.bz = Math.cos(g.yaw); sfx.dash(.8); showKit(g, me, r.move.kit, a, { x: me.pos.x, z: me.pos.z }); }
}
/** Before the body's own drive code: the charged move's key in both sets, and in Fixed the C and E slots, the hold-C radial, the movement
 *  hand-over and a new main. `mdx`, `mdy`: this frame's mouse movement, for the radial. */
export function kitKeys(g: Game, P: Set<string>, K: Set<string>, eye: THREE.Vector3, dir: THREE.Vector3, look: Hit | null) {
  const me = g.me!, r = KIT[me.kind], s = kitState(g);
  if (P.has(chargeId())) { P.delete(chargeId()); if (castCharged(g)) s.used.q = g.time; }
  if (!fixedKeys() || !r) return;
  let c = P.has('KeyC'); const e = P.has('KeyE'); P.delete('KeyC'); P.delete('KeyE'); P.delete('KeyQ');
  for (const k of oldKeys(me.kind)) P.delete(k);
  // hold C: the radial of every ability the body has (only a body with three or more). A quick tap is ability one.
  if (radialOf(me.kind).length >= 3) {
    if (c) { s.cDown = g.time; s.rx = s.ry = 0; s.pick = -1; c = false; }
    if (s.cDown >= 0) { const held = g.time - s.cDown, list = radialOf(me.kind);
      if (K.has('KeyC') && held >= KITSHOW.radialT) { s.rx += g.mdx; s.ry += g.mdy; const d = Math.hypot(s.rx, s.ry); s.pick = d > 24 ? Math.round(((Math.atan2(s.rx, -s.ry) / (Math.PI * 2)) + 1) % 1 * list.length) % list.length : -1; }
      else if (!K.has('KeyC')) { const p = s.pick; s.cDown = -1; s.pick = -1; if (held < KITSHOW.radialT) c = true; else if (p >= 0 && fireSlot(g, list[p], P, eye, dir, look)) s.used[p === 0 ? 'c' : p === 1 ? 'e' : 'x'] = g.time; } } }
  if (c && fireSlot(g, r.c, P, eye, dir, look)) s.used.c = g.time;
  if (e && fireSlot(g, r.e, P, eye, dir, look)) s.used.e = g.time;
  if (s.alt) { s.alt = false; if (fireSlot(g, r.move, P, eye, dir, look)) s.used.move = g.time; }
  if (r.main.kit && P.has('Mouse0')) { P.delete('Mouse0'); if (fireSlot(g, r.main, P, eye, dir, look)) s.used.main = g.time; }
}
/** The radial's items: ability one, ability two, then the extras, as slots. */
export function radialOf(kind: string): Slot[] { const r = KIT[kind]; if (!r) return []; return [r.c, r.e, ...(r.extra || []).map(k => ({ name: abilityOf(kind, k)?.name || k, ab: k, was: abilityOf(kind, k)?.hotkey || '' })), ...unslotted(kind)]; }
/** Whether the radial is open on this screen, and which item is picked (-1 none). */
export function radialNow(g: Game): { open: boolean; pick: number } { const s = KS.get(g); if (!s || s.cDown < 0 || !g.me || radialOf(g.me.kind).length < 3 || !g.keys.has('KeyC')) return { open: false, pick: -1 }; return { open: g.time - s.cDown >= KITSHOW.radialT, pick: s.pick }; }

/** Presses one slot: hands its key to the drive code, or casts its ability. */
function fireSlot(g: Game, sl: Slot, P: Set<string>, eye: THREE.Vector3, dir: THREE.Vector3, look: Hit | null): boolean {
  // an ability is cast here (a client then shows its wait at once); only a move the drive code runs itself (no ability) is handed its old key
  if (sl.code && !sl.ab && !sl.kit && !/^Mouse/.test(sl.code)) { P.add(sl.code); return true; }
  const key = sl.kit ? 'k_' + sl.kit : sl.ab; if (!key) return false; return cast(g, key, eye, dir, look);
}
const WORDS: Record<string, string> = { energy: 'not enough energy yet', cooldown: 'not ready yet', range: 'too far', target: 'not a good target for that', refused: 'not here', busy: 'still busy', 'cannot act': 'not right now', aim: 'aim at the ground', inside: 'not from in here', dead: 'not now' };
function cast(g: Game, key: string, eye: THREE.Vector3, dir: THREE.Vector3, look: Hit | null) {
  const me = g.me!, a = abilityOf(me.kind, key); if (!a) return false;
  const t = a.target === 'self' ? { x: me.pos.x, z: me.pos.z } : kitAim(g, eye, dir, look, a.range || 30);
  // a client asks its own copy too (research and the purse come with each snapshot), so a cast the server would refuse is turned down here
  // with the reason instead of shown as going; energy and being busy are left to the server, whose numbers this copy may not have yet
  const w0 = whyNot(g, me, key, t), why = g.net ? ((me.abCd?.[key] ?? 0) > 0 ? 'cooldown' : w0 === 'energy' || w0 === 'busy' ? '' : w0) : w0;
  if (why) { sfx.deny(); g.hud.damage(new THREE.Vector3(me.pos.x + dir.x * 2.5, eye.y, me.pos.z + dir.z * 2.5), `${a.name}: ${WORDS[why] || why}`, 'kobad'); return false; }
  useAbility(g, me, key, t); if (g.net) (me.abCd || (me.abCd = {}))[key] = a.cd;   // a client shows the wait at once; the server keeps the real one
  return true;
}
/** The charged move's key: casts it when the meter is full (on a client, this screen's copy; the server checks its own). */
function castCharged(g: Game): boolean {
  const me = g.me!, c = chargedOf(me.kind); if (!c) return false;
  if (!chargedOn(g)) { sfx.deny(); g.feed('Signal', 'Charged moves are off in this match.', 'al'); return false; }
  const pid = pidOf(g, me); if (meterOf(g, pid) < 1) { sfx.deny(); g.hud.damage(new THREE.Vector3(me.pos.x, (me.pos.y || 0) + UNIT[me.kind].headY + .6, me.pos.z), `${c.name}: ${Math.floor(meterOf(g, pid) * 100)}%`, 'kobad'); return false; }
  if (g.net) { kitState(g).meter.set(pid, 0); useAbility(g, me, 'q'); return true; }
  if (!useAbility(g, me, 'q')) { sfx.deny(); return false; } return true;
}

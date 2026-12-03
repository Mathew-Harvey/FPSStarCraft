// The driven Veyl and Gloam fighters' weapons in first person: the left and right mouse buttons and R for every kind in src/sides/table.ts.
// Runs only for the body a person drives, on the machine that drives it (offline, or that player's own browser online; never on the match
// server, which checks the hits, src/net-arms.ts). Every hit goes through Game.damage, so online each one is a claim. Bots never come here.
// The kind's old drive code still runs for its other keys (abilities on C, V, E, X and the like): game.ts calls it after this with the mouse
// buttons and R taken out, and with any ability that sat on right mouse handed over from its new key (table.ts MOVED).
// Per-match state lives in a WeakMap keyed by the Game. Spread uses the seeded dice through src/gunplay.ts spreadDir, as the guns do (a
// recorded match with a player in it plays back the same); everything for show is in show.ts.
import * as THREE from 'three';
import type { Game } from '../game';
import { UNIT, type Unit, type Building, isUnit } from '../data';
import type { Hit } from '../core/registry';
import { isEnemy } from '../core/sides';
import { canHit } from '../core/combat';
import { abilityKeyText } from '../kitshow';
import { KIT } from '../kit';
import { keyText, fk } from '../keys';
import { KINDS, STYLE, RES, BEAM, BOLT, PULSE, CHAIN, LUNGE, POUNCE, SLAM, GLAND, THROW, MOVED, meleeOf, type Style, type MeleeDial } from './table';
import { standY, coverBetween } from '../cover';
import { arcStep, type Throw } from '../arc';
import { STOCK, sideStats, type TuneItem } from '../loot/items';
import { heldItem } from '../loot/play';
import { abilitiesOf } from '../core/ability';
import { cone, spreadDir, punch } from '../gunplay';
import { leap, leaping, moveState } from '../moveplay';
import { airK } from '../factions/veyl/units';
import { gMul } from '../factions/gloam/kit';
import { isDug } from '../factions/gloam/roster';
import { h as groundH } from '../terrain';

/** What show.ts hangs here: sounds, view model kicks and marks for each thing the weapon does. Left empty on the server and in tests. */
export type SideEvent = 'use' | 'true' | 'sour' | 'early' | 'rush' | 'chain' | 'charge' | 'ventGo' | 'ventGood' | 'ventBad' | 'over' | 'dry' | 'lunge' | 'pounce' | 'land' | 'tick' | 'miss' | 'hit' | 'weak' | 'splash' | 'clack';
export const SIDE_SHOW: { ev?: (g: Game, e: SideEvent, k: number, at?: THREE.Vector3, to?: THREE.Vector3) => void; glob?: (g: Game, p: Shot) => void } = {};

/** A thrown quill or glob in the air. */
export interface Shot { from: THREE.Vector3; p: THREE.Vector3; v: THREE.Vector3; t: number; hit: number; weak: number; splash: number; splashK: number; style: Style; ripe: boolean; obj?: THREE.Object3D | null }
interface State {
  /** Resonance (Veyl) 0 to 1 and more; lockout left; the vent's time gone (-1: no vent); a good vent's ring lasts until; when last used. */ heat: number; lock: number; vent: number; ventFrom: number; ring: number; used: number;
  /** The gland (Gloam) 1 full to 0; the rest an empty gland has left; dry until it is half full again; when it last spat. */ gland: number; rest: number; dry: boolean; spat: number;
  /** A charge being held (bolt, slam, pounce) and how long; the wait before the next use. */ charge: number; held: number; holding: boolean; gap: number;
  /** The beam's lock on one body (its id) and how far it has built; the pulse's chimes on one body. */ lockId: number; lockK: number; tick: number; chimeId: number; chimes: number;
  /** A chain: the next swing in it (0, 1, 2), when the last one landed and when its window opens; a swing winding up (time it lands, its share). */ step: number; struck: number; openAt: number; wind: number; windK: number; windStep: number;
  /** Lunge and pounce: wait, a leap under way, its charge, its peak height, a flier's dash time left. */ moveCd: number; leapOn: boolean; leapC: number; peak: number; dash: number; dashX: number; dashZ: number;
  /** Thrown things in the air; echoes waiting to sound. */ shots: Shot[]; echoes: { t: number; to: Unit | Building; amt: number }[];
  /** For the HUD and the view model: what happened last and when, the last hit's place. */ last: SideEvent; lastT: number; frenzy: number;
  /** Close fighting's pull (table.ts MELEE): time left, speed (m/s) and way of the step, the view's turn left to make (radians, yaw and
   *  pitch), and how many pulls this body has made (for tests). */ pullT: number; pullV: number; pullX: number; pullZ: number; turnY: number; turnP: number; pulls: number;
}
const STATE = new WeakMap<Game, State>();
const fresh = (): State => ({ heat: 0, lock: 0, vent: -1, ventFrom: 0, ring: -9, used: -9, gland: 1, rest: 0, dry: false, spat: -9, charge: 0, held: 0, holding: false, gap: 0, lockId: 0, lockK: 0, tick: 0, chimeId: 0, chimes: 0,
  step: 0, struck: -9, openAt: -9, wind: -1, windK: 1, windStep: 0, moveCd: 0, leapOn: false, leapC: 0, peak: 0, dash: 0, dashX: 0, dashZ: 0, shots: [], echoes: [], last: 'use', lastT: -9, frenzy: 0, pullT: 0, pullV: 0, pullX: 0, pullZ: 0, turnY: 0, turnP: 0, pulls: 0 });
/** The weapon state of the driven body (for the HUD, show.ts and tests). */
export const sideState = (g: Game) => { let s = STATE.get(g); if (!s) STATE.set(g, s = fresh()); return s; };
/** A new body: cold, full, nothing charging. */
export function resetSide(g: Game) { const s = STATE.get(g); if (s) for (const q of s.shots) q.obj?.parent?.remove(q.obj); STATE.delete(g); }

/** The Tuning or Graft in this body's hands, or its family's stock (what the body has with nothing drawn). */
export function sideItem(g: Game): TuneItem | null {
  const me = g.me; if (!me) return null; const r = KINDS[me.kind]; if (!r) return null; const it = heldItem(g);
  return it && it.kind !== 'gun' && it.family === r.family ? it : STOCK[r.family] as TuneItem;
}
const STATS = new Map<string, ReturnType<typeof sideStats>>();
/** The numbers this body's weapon has now (its hit, wait, pool, vent, window, spread, weak point, reach), item included. */
export function statsNow(g: Game) { const it = sideItem(g)!, k = g.me!.kind + ':' + it.code; let s = STATS.get(k); if (!s) STATS.set(k, s = sideStats(it, g.me!.kind)); return s; }
const trick = (it: TuneItem, id: string) => it.tricks.find(t => t.id === id)?.strength || 0;
const foe = (me: Unit, o: { team: number }) => isEnemy(me.team, o.team);
const V = () => new THREE.Vector3();
const yOf = (t: Unit | Building) => isUnit(t) ? (t.alt || 0) + t.pos.y + UNIT[t.kind].bodyY : Math.min(t.h * .5, 3);

/** What a hit by this body is worth before the target: the side's research (the Veyl song and air levels, the Gloam lines). */
function sideMul(g: Game, me: Unit) { return STYLE[KINDS[me.kind].style].side === 1 ? g.vMul(me.team) * (UNIT[me.kind].air ? airK(g, me.team) : 1) : gMul(g, me.team, me.kind); }
/** True when the body's attack can be used now: not venting, not locked out, not resting a dry gland, not in a leap. */
function ready(g: Game, s: State) { return s.vent < 0 && s.lock <= 0 && s.rest <= 0 && !s.dry && !s.leapOn && s.gap <= 0; }

// ---------------------------------------------------------------- a hit
/** Deals one hit: the weak point (this attack's own multiplier, the item's and the tricks'), the ring of a good vent, and the tricks that
 *  ride on a hit. Returns what it dealt. `weakK` is the attack's weak point multiplier for this hit (0: this hit cannot be a weak point hit). */
function strike(g: Game, me: Unit, t: Unit | Building, amt: number, weak: boolean, weakK: number, top = false, quiet = false): number {
  if (!t.alive || !foe(me, t) || (isUnit(t) && !canHit(me, t))) return 0;
  const it = sideItem(g)!, side = STYLE[KINDS[me.kind].style].side, s = sideState(g);
  const crit = weak && weakK > 0; let k = crit ? weakK + trick(it, 'brightedge') + trick(it, 'eyebite') : 1;
  if (side === 1 && g.time < s.ring) k *= RES.ringK;
  if (isUnit(t) && t.hp < t.maxHp * .5) k *= 1 + trick(it, 'softspot');
  const pk = trick(it, 'pack'); if (pk) { let n = 0; for (const o of g.units) if (n < 3 && o.alive && o !== me && o.team === me.team && STYLE[KINDS[o.kind]?.style]?.side === 2 && Math.hypot(o.pos.x - me.pos.x, o.pos.z - me.pos.z) < 8) n++; k *= 1 + n * pk; }
  const dmg = amt * k * sideMul(g, me), was = t.alive; g.damage(t, dmg, me, crit);
  const md = trick(it, 'mend'); if (md && !g.net && me.alive) me.shield = Math.min(me.maxShield, me.shield + dmg * md);   // online the server does this (loot/play.ts lootLeech)
  if (!quiet) { g.hud.hitmark(crit, was && !t.alive); SIDE_SHOW.ev?.(g, crit ? 'weak' : 'hit', crit ? 1 : 0, V().set(t.pos.x, yOf(t), t.pos.z)); }
  if (crit && trick(it, 'sustain')) s.heat = Math.max(0, s.heat - trick(it, 'sustain'));
  if (was && !t.alive) { s.heat = Math.max(0, s.heat - trick(it, 'ringout')); s.gland = Math.min(1, s.gland + trick(it, 'gorge')); s.moveCd = Math.max(0, s.moveCd - trick(it, 'gorge') * POUNCE.cd); }
  if (top && trick(it, 'echo')) s.echoes.push({ t: g.time + .25, to: t, amt: amt * trick(it, 'echo') });
  const sm = trick(it, 'secondmouth'); if (sm && (crit || top)) { let best: Unit | null = null, bd = 5; for (const o of g.units) { if (!o.alive || o === t || !foe(me, o) || o.inside) continue; const d = Math.hypot(o.pos.x - t.pos.x, o.pos.z - t.pos.z); if (d < bd) { bd = d; best = o; } } if (best) { g.damage(best, amt * sm * sideMul(g, me), me); g.tracer(V().set(t.pos.x, yOf(t), t.pos.z), V().set(best.pos.x, yOf(best), best.pos.z), undefined, .06); } }
  return dmg;
}
/** Everything of the enemy within `r` of a spot, hit for `amt` each (a splash, a slam, an overtone). */
function splash(g: Game, me: Unit, x: number, z: number, r: number, amt: number, skip: Unit | Building | null, cap = 10) {
  let n = 0; const bld = KINDS[me.kind].bld ?? .5;
  for (const o of g.units) { if (n >= cap) break; if (!o.alive || o === skip || !foe(me, o) || o.inside || !canHit(me, o) || Math.hypot(o.pos.x - x, o.pos.z - z) > r + UNIT[o.kind].rad) continue; strike(g, me, o, amt, false, 0, false, true); n++; }
  for (const b of g.buildings) { if (n >= cap) break; if (!b.alive || b === skip || !foe(me, b) || g.distToBox(b, x, z) > r * .7) continue; strike(g, me, b, amt * bld, false, 0, false, true); n++; }
  return n;
}
/** The enemy the crosshair is on, if it is within `reach`. */
const lookFoe = (me: Unit, look: Hit | null, reach: number) => look && look.dist <= reach ? (look.unit && foe(me, look.unit) ? look.unit : look.b && foe(me, look.b) ? look.b : null) : null;

// ---------------------------------------------------------------- heat and gland
function heatUp(g: Game, s: State, x: number) {
  const it = sideItem(g)!; s.heat += x / it.pool; s.used = g.time;
  if (s.heat >= 1) { s.heat = 1; s.lock = RES.over * (1 - trick(it, 'coldglass')); s.charge = 0; s.holding = false; s.last = 'over'; s.lastT = g.time; SIDE_SHOW.ev?.(g, 'over', 1); }
}
function spend(g: Game, s: State, x: number) {
  const it = sideItem(g)!; s.gland -= x / it.pool; s.spat = g.time;
  if (s.gland <= 0) { s.gland = 0; s.rest = GLAND.rest; s.dry = true; s.last = 'dry'; s.lastT = g.time; SIDE_SHOW.ev?.(g, 'dry', 1); }
}
/** Once a frame: heat cools, the lockout and the vent run, the gland refills. */
function pools(g: Game, s: State, dt: number, P: Set<string>) {
  const me = g.me!, S = STYLE[KINDS[me.kind].style], it = sideItem(g)!, win = 1 + trick(it, 'widewin');
  if (S.pool === 'heat') {
    if (s.lock > 0) { s.lock -= dt; s.heat = Math.max(RES.overTo, s.heat - (1 - RES.overTo) * dt / RES.over); if (s.lock <= 0) { s.lock = 0; s.heat = Math.min(s.heat, RES.overTo); } }
    else if (s.vent >= 0) {
      s.vent += dt; const T = it.vent, p = s.vent / T; s.heat = s.ventFrom * Math.max(0, 1 - p);
      if (P.has('KeyR') && s.vent > .05) {
        const mid = (RES.win[0] + RES.win[1]) / 2, half = (RES.win[1] - RES.win[0]) / 2 * it.win * win;
        if (Math.abs(p - mid) <= half) { s.heat = 0; s.vent = -1; s.ring = g.time + RES.ringT; s.last = 'ventGood'; s.lastT = g.time; SIDE_SHOW.ev?.(g, 'ventGood', 1);
          const ov = trick(it, 'overtone'); if (ov) { const n = splash(g, me, me.pos.x, me.pos.z, 4, statsNow(g).hit * S.top * ov, null); if (n) g.hud.hitmark(false); g.warn(me.pos.x, me.pos.z, 4, .4); } }
        else { s.vent = -1; s.heat = Math.max(s.heat, RES.crack); s.lock = RES.crackT; s.last = 'ventBad'; s.lastT = g.time; SIDE_SHOW.ev?.(g, 'ventBad', 1); }
      } else if (p >= 1) { s.vent = -1; s.heat = 0; }
    } else {
      if (P.has('KeyR') && s.heat > .04) { s.vent = 0; s.ventFrom = s.heat; s.charge = 0; s.holding = false; s.wind = -1; s.last = 'ventGo'; s.lastT = g.time; SIDE_SHOW.ev?.(g, 'ventGo', 1); }
      else if (g.time - s.used > RES.wait) s.heat = Math.max(0, s.heat - RES.cool * (1 + trick(it, 'coldglass')) * dt);
    }
  } else if (S.pool === 'gland') {
    const still = g.ads > .8 && !me.moving, root = trick(it, 'deeproot');
    if (root && still) s.gland = Math.min(1, s.gland + root * dt);
    if (s.rest > 0) { s.rest -= dt; if (s.rest <= 0) s.rest = 0; }
    else if (g.time - s.spat > GLAND.wait) s.gland = Math.min(1, s.gland + dt / it.vent);
    if (s.dry && s.gland >= GLAND.wet) s.dry = false;
  }
}

// ---------------------------------------------------------------- the driven attack
/** One frame of the driven Veyl or Gloam fighter's weapon. Returns the key set to hand the kind's old drive code (mouse buttons and R
 *  taken out, a moved ability's key handed over under its old name). */
export function sideDrive(g: Game, dt: number, P: Set<string>, eye: THREE.Vector3, dir: THREE.Vector3, look: Hit | null): Set<string> {
  const me = g.me!, r = KINDS[me.kind], S = STYLE[r.style], s = sideState(g), it = sideItem(g)!, st = statsNow(g);
  s.gap = Math.max(0, s.gap - dt); s.moveCd = Math.max(0, s.moveCd - dt);
  pools(g, s, dt, P);
  for (let i = s.echoes.length - 1; i >= 0; i--) { const e = s.echoes[i]; if (g.time < e.t) continue; s.echoes.splice(i, 1); if (e.to.alive) { strike(g, me, e.to, e.amt, false, 0, false, true); SIDE_SHOW.ev?.(g, 'chain', 3, V().set(e.to.pos.x, yOf(e.to), e.to.pos.z)); } }
  flyShots(g, s, dt); pullStep(g, s, dt);
  switch (r.style) {
    case 'beam': beam(g, s, dt, eye, dir, st, it); break;
    case 'bolt': bolt(g, s, dt, eye, dir, st, it, look); break;
    case 'pulse': pulse(g, s, eye, dir, st); break;
    case 'blade': case 'bite': case 'tusk': chain(g, s, dt, P, eye, dir, look, st, it); break;
    case 'slam': slam(g, s, dt, eye, dir, look, st, it); break;
    case 'quill': case 'spit': case 'lob': thrown(g, s, eye, dir, st, it); break;
    case 'spine': spines(g, s, dir, look, st, it); break;
  }
  if (r.style === 'blade') lunge(g, s, dt, P, dir, look, st, it);
  if (r.style === 'bite') pounce(g, s, dt, eye, dir, look, st, it);
  // the key set for the old drive: no mouse buttons and no R, except what the style hands on (the Mulcher's charge stays on right mouse)
  const out = new Set<string>(); for (const k of P) if (k !== 'Mouse0' && !(k === 'Mouse2' && S.rmb !== 'charge') && !(k === 'KeyR' && S.pool === 'heat')) out.add(k);
  const m = MOVED[me.kind]; if (m) { out.delete(m.from); if (P.has(m.to)) { out.delete(m.to); out.add(m.from); } }
  return out;
}

/** Beam: ticks while held. On one body the lock builds and the beam narrows; off it the lock falls away. */
function beam(g: Game, s: State, dt: number, eye: THREE.Vector3, dir: THREE.Vector3, st: ReturnType<typeof sideStats>, it: TuneItem) {
  const me = g.me!, on = g.lmb && ready(g, s);
  s.tick = Math.max(0, s.tick - dt);
  if (!on) { s.lockK = Math.max(0, s.lockK - BEAM.off * dt); return; }
  if (s.tick > 0) return; s.tick += st.every;
  const c = Math.max(0, cone(g)) * (1 - (1 - BEAM.tight) * s.lockK), d = spreadDir(dir, c, V()), hit = g.ray(eye, d, st.reach, -1, me), end = V().copy(eye).addScaledVector(d, hit ? hit.dist : st.reach);
  const t = hit && (hit.unit && foe(me, hit.unit) ? hit.unit : hit.b && foe(me, hit.b) ? hit.b : null), muzzle = V().copy(eye).addScaledVector(dir, 1).setY(eye.y - .35);
  const build = st.every / BEAM.lockT * (1 + (BEAM.focusK - 1) * g.ads) * (1 + trick(it, 'pitch') * g.ads);
  if (t && t.id === s.lockId) s.lockK = Math.min(1, s.lockK + build); else { s.lockK = t ? build : Math.max(0, s.lockK - BEAM.off * st.every); s.lockId = t ? t.id : 0; }
  g.tracer(muzzle, end, beamMat2(s.lockK), .04 + .1 * s.lockK);
  heatUp(g, s, STYLE.beam.cost);
  punch(g); SIDE_SHOW.ev?.(g, 'tick', s.lockK, muzzle, end);
  if (!t) { g.impact(eye, d, hit, end, 2); s.last = 'miss'; s.lastT = g.time; return; }
  const full = s.lockK >= 1, amt = st.hit * (BEAM.lo + (1 - BEAM.lo) * s.lockK);
  strike(g, me, t, amt, !!hit!.head, st.crit, full && (g.time - s.lastT > .5 || s.last !== 'true'), true);
  if (full) { s.last = 'true'; s.lastT = g.time; } else { s.last = 'hit'; s.lastT = g.time; }
  g.hud.hitmark(!!hit!.head);
  if (KINDS[me.kind].splash) splash(g, me, end.x, end.z, KINDS[me.kind].splash!, amt * .5, t, 6);
  if (full && trick(it, 'through') && isUnit(t)) through(g, me, t, d, amt * trick(it, 'through'));
}
/** A shot going on through a body to the next one in line (Through-tone). */
function through(g: Game, me: Unit, t: Unit, d: THREE.Vector3, amt: number) {
  const o = V().set(t.pos.x, yOf(t), t.pos.z).addScaledVector(d, UNIT[t.kind].rad + .3), h = g.ray(o, d, 14, -1, t);
  if (h?.unit && foe(me, h.unit)) { strike(g, me, h.unit, amt, false, 0, false, true); g.tracer(o, V().copy(o).addScaledVector(d, h.dist), beamMat2(1), .05); }
}
const BEAM_MATS: THREE.MeshBasicMaterial[] = [];
/** The beam's colour: cool teal off the lock, near white once it has locked. Five steps, made once. */
function beamMat2(k: number) { if (!BEAM_MATS.length) for (let i = 0; i < 5; i++) BEAM_MATS.push(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3fe0d0).lerp(new THREE.Color(0xf4fffd), i / 4), depthWrite: false })); return BEAM_MATS[Math.min(4, Math.round(k * 4))]; }

/** Bolt: hold to charge; let go in the window just after full charge for a true note. */
function bolt(g: Game, s: State, dt: number, eye: THREE.Vector3, dir: THREE.Vector3, st: ReturnType<typeof sideStats>, it: TuneItem, look: Hit | null) {
  void look; const T = BOLT.chargeT * st.every / STYLE.bolt.every, win = st.win * (1 + trick(it, 'widewin')) + BOLT.focusWin * g.ads;
  if (!s.holding) { if (g.lmb && ready(g, s)) { s.holding = true; s.held = 0; s.charge = 0; SIDE_SHOW.ev?.(g, 'charge', 0); } return; }
  if (s.vent >= 0 || s.lock > 0) { s.holding = false; return; }
  s.held += dt * (1 + trick(it, 'pitch') * g.ads); s.charge = Math.min(1, s.held / T);
  const late = s.held > T + win + BOLT.auto; if (g.lmb && !late) return;
  // let go (or held too long): what kind of note it is
  s.holding = false; const c = s.charge, inWin = s.held >= T && s.held <= T + win, sour = s.held > T + win;
  const k = inWin ? 1 : sour ? BOLT.sour : BOLT.early[0] + (BOLT.early[1] - BOLT.early[0]) * c, ev: SideEvent = inWin ? 'true' : sour ? 'sour' : 'early';
  s.gap = BOLT.gap * st.every / STYLE.bolt.every; heatUp(g, s, STYLE.bolt.cost * (inWin ? BOLT.trueHeat : 1)); s.last = ev; s.lastT = g.time;
  const me = g.me!, d = spreadDir(dir, Math.max(0, cone(g)) * (inWin ? .5 : 1), V()), hit = g.ray(eye, d, st.reach, -1, me), end = V().copy(eye).addScaledVector(d, hit ? hit.dist : st.reach), muzzle = V().copy(eye).addScaledVector(dir, 1).setY(eye.y - .35);
  g.tracer(muzzle, end, beamMat2(inWin ? 1 : sour ? 0 : .5), inWin ? .16 : .07); punch(g); g.recoil = 1; me.swing = 1; SIDE_SHOW.ev?.(g, ev, c, muzzle, end);
  const t = hit && (hit.unit && foe(me, hit.unit) ? hit.unit : hit.b && foe(me, hit.b) ? hit.b : null);
  if (!t) { g.impact(eye, d, hit, end, 4); return; }
  strike(g, me, t, st.hit * k, !!hit!.head, inWin ? st.crit * (STYLE.bolt.weakHi! / STYLE.bolt.weak) : st.crit, inWin);
  if (inWin && trick(it, 'through') && isUnit(t)) through(g, me, t, d, st.hit * trick(it, 'through'));
}

/** Pulse: paired bolts on a held button; hits in a row on one body add chimes. */
function pulse(g: Game, s: State, eye: THREE.Vector3, dir: THREE.Vector3, st: ReturnType<typeof sideStats>) {
  if (!g.lmb || !ready(g, s)) return; const me = g.me!; s.gap = st.every; heatUp(g, s, STYLE.pulse.cost);
  const d = spreadDir(dir, Math.max(0, cone(g)), V()), hit = g.ray(eye, d, st.reach, -1, me), end = V().copy(eye).addScaledVector(d, hit ? hit.dist : st.reach);
  const side = V().set(Math.cos(g.yaw), 0, -Math.sin(g.yaw)).multiplyScalar(.22), m1 = V().copy(eye).addScaledVector(dir, .9).setY(eye.y - .3).add(side), m2 = V().copy(m1).addScaledVector(side, -2);
  g.tracer(m1, end, beamMat2(s.chimes / PULSE.max), .045); g.tracer(m2, end, beamMat2(s.chimes / PULSE.max), .045); punch(g); g.recoil = .6; SIDE_SHOW.ev?.(g, 'use', s.chimes / PULSE.max, m1, end);
  const t = hit && (hit.unit && foe(me, hit.unit) ? hit.unit : hit.b && foe(me, hit.b) ? hit.b : null);
  if (!t) { s.chimes = 0; s.chimeId = 0; g.impact(eye, d, hit, end, 3); s.last = 'miss'; s.lastT = g.time; return; }
  if (t.id === s.chimeId) s.chimes = Math.min(PULSE.max, s.chimes + 1); else { s.chimeId = t.id; s.chimes = 0; }
  strike(g, me, t, st.hit * (1 + PULSE.per * s.chimes), !!hit!.head, st.crit, s.chimes >= PULSE.max); s.last = s.chimes >= PULSE.max ? 'true' : 'hit'; s.lastT = g.time;
}

/** A chain of swings, bites or tusk sweeps: press in the window after a strike for the next in the chain. */
function chain(g: Game, s: State, dt: number, P: Set<string>, eye: THREE.Vector3, dir: THREE.Vector3, look: Hit | null, st: ReturnType<typeof sideStats>, it: TuneItem) {
  const me = g.me!, sty = KINDS[me.kind].style as 'blade' | 'bite' | 'tusk', C = CHAIN[sty], since = g.time - s.openAt, w1 = C.open * it.win * (1 + trick(it, 'widewin'));
  // a swing winding up lands when its time comes
  if (s.wind >= 0) { s.wind -= dt; if (s.wind < 0) land(g, s, eye, dir, look, st, it, sty); return; }
  if (since > w1 + .05 && s.step) s.step = 0;   // the window went by: the chain starts again
  const press = P.has('Mouse0');
  if (!press && !(g.lmb && since > w1)) return;   // a held button keeps swinging at the plain pace (a new chain each time); a press can catch the window
  if (s.leapOn) return;
  // pressed during the wait after a landed swing: a rushed swing, the chain starts again and waits longer
  if (press && s.step > 0 && s.gap > 0) { s.step = 0; s.gap += C.rush; s.last = 'rush'; s.lastT = g.time; SIDE_SHOW.ev?.(g, 'rush', 1); return; }
  if (!ready(g, s)) return;
  const step = s.step > 0 && since <= w1 ? s.step : 0;
  s.windStep = step; s.windK = C.mul[step]; s.wind = C.wind * (sty === 'tusk' ? 1 : 1 / it.rate); me.swing = 1; SIDE_SHOW.ev?.(g, 'use', step);
  pullStart(g, s, eye, dir, st.reach);   // the step toward a body in the cone (table.ts MELEE)
  if (STYLE[sty].pool === 'heat') heatUp(g, s, STYLE[sty].cost * (step === 2 ? 2 : 1));
}
/** A swing (or bite, or sweep) landing: the crosshair's body can take a weak point hit; everything else in the arc takes the plain hit. */
function land(g: Game, s: State, eye: THREE.Vector3, dir: THREE.Vector3, look: Hit | null, st: ReturnType<typeof sideStats>, it: TuneItem, sty: 'blade' | 'bite' | 'tusk') {
  const me = g.me!, C = CHAIN[sty], reach = st.reach, step = s.windStep, k = s.windK, fin = step === 2, cap = STYLE[sty].n; void look;
  const h = g.ray(eye, dir, reach + 1.5, -1, me), main = lookFoe(me, h, reach + 1.5);
  let n = 0, any = false; const done = new Set<number>();
  if (main) { strike(g, me, main, st.hit * k, !!h?.head, st.crit, fin); done.add(main.id); n++; any = true; }
  const wide = fin && sty === 'bite' && trick(it, 'wideburst') ? 2 : 0;
  for (const u of g.units) {
    if (n >= cap) break; if (!u.alive || done.has(u.id) || !foe(me, u) || u.inside || !canHit(me, u)) continue;
    const dx = u.pos.x - me.pos.x, dz = u.pos.z - me.pos.z, d = Math.hypot(dx, dz); if (d > reach + wide + UNIT[u.kind].rad || (dx * dir.x + dz * dir.z) / (d || 1) < C.cone * (fin ? .7 : 1)) continue;
    strike(g, me, u, st.hit * k, false, 0, fin, any); done.add(u.id); n++; any = true;
  }
  if (!main) for (const b of g.buildings) { if (n >= cap) break; if (!b.alive || !foe(me, b) || g.distToBox(b, me.pos.x, me.pos.z) > reach - .2) continue; const dx = b.pos.x - me.pos.x, dz = b.pos.z - me.pos.z; if (dx * dir.x + dz * dir.z < 0) continue; strike(g, me, b, st.hit * k * (KINDS[me.kind].bld ?? .6), false, 0); n++; any = true; }
  s.struck = g.time; s.gap = st.every * (1 - Math.min(.5, trick(it, 'frenzy') * step)); s.openAt = g.time + s.gap; s.step = any ? (step + 1) % 3 : 0; g.jaw = 1;
  s.last = fin && any ? 'true' : any ? 'chain' : 'miss'; s.lastT = g.time; SIDE_SHOW.ev?.(g, any ? 'chain' : 'miss', step + 1, V().copy(eye).addScaledVector(dir, 1.6));
  // nothing of the enemy hit, but the stroke met cover, rock, a building or the ground within reach: a spark or a dirt mark and a clack
  if (!any) { const gd = dir.y < -.05 ? (eye.y - groundH(eye.x, eye.z)) / -dir.y : 1e9, hd = h ? h.dist : 1e9, d = Math.min(hd, gd); if (d <= reach + .3) SIDE_SHOW.ev?.(g, 'clack', hd <= gd ? 1 : 0, V().copy(eye).addScaledVector(dir, d), dir); }
  if (any) g.shake = Math.max(g.shake, .12 + step * .08);
}

// ---------------------------------------------------------------- close fighting's pull
/** Where a swing starting now would pull the body: the enemy in the cone (MELEE.cone degrees of the crosshair, within reach + MELEE.extra),
 *  the step toward it (metres, along dx, dz on the ground: shortened at a ledge or low cover, 0 when it is already close) and the turn of the
 *  view toward the point it will hit (radians, at most MELEE.turn degrees each way). Null with nothing in the cone, or when the body may not
 *  be pulled (crouched and still, in the air, a kind with no pull). Pure: it moves nothing. Exported for the tests. */
export function pullAim(g: Game, me: Unit, eye: THREE.Vector3, dir: THREE.Vector3, reach: number, M: MeleeDial | null = meleeOf(me.kind)): { t: Unit; step: number; dx: number; dz: number; yaw: number; pitch: number } | null {
  if (!M || M.pull <= 0 || me.air || leaping(g) || moveState(g).air || g.footY > .05 || (g.crouchK > .5 && !me.moving)) return null;
  const cosMax = Math.cos(M.cone * Math.PI / 180), v = V(); let best: Unit | null = null, bc = cosMax, bd = 0;
  for (const u of g.units) {
    if (!u.alive || !foe(me, u) || u.inside || !canHit(me, u)) continue;
    const d = Math.hypot(u.pos.x - me.pos.x, u.pos.z - me.pos.z) - UNIT[u.kind].rad; if (d > reach + M.extra) continue;
    v.set(u.pos.x - eye.x, yOf(u) - eye.y, u.pos.z - eye.z); const l = v.length() || 1, c = v.dot(dir) / l; if (c < bc) continue; bc = c; best = u; bd = d;
  }
  if (!best) return null;
  // the body must be the first thing on the line from the eye to it: no cover, wall, rock or other body in between
  const to = V().set(best.pos.x - eye.x, yOf(best) - eye.y, best.pos.z - eye.z), tl = to.length() || 1; to.divideScalar(tl);
  const h = g.ray(eye, to, tl + 1, -1, me); if (!h || h.unit !== best) return null;
  const hx = best.pos.x - me.pos.x, hz = best.pos.z - me.pos.z, hl = Math.hypot(hx, hz) || 1, dx = hx / hl, dz = hz / hl;
  // the step: up to MELEE.pull, stopping MELEE.gap short of the body's edge; cut short before any ground that drops or rises like a ledge
  let step = Math.max(0, Math.min(M.pull, bd - M.gap)); const y0 = standY(g, me.pos.x, me.pos.z);
  for (let k = .25; k <= step + 1e-6; k += .25) { const x = me.pos.x + dx * k, z = me.pos.z + dz * k; if (Math.abs(standY(g, x, z) - y0) > PULL_LEDGE) { step = Math.max(0, k - .25); break; } }
  if (step > 0 && g.cover && coverBetween(g, me.pos.x, y0 + .3, me.pos.z, me.pos.x + dx * (step + UNIT[me.kind].rad), y0 + .3, me.pos.z + dz * (step + UNIT[me.kind].rad))) step = 0;
  // the turn toward the hit point, at most MELEE.turn each way
  const lim = M.turn * Math.PI / 180, wantY = Math.atan2(to.x, to.z), wantP = Math.asin(Math.max(-1, Math.min(1, to.y))), haveY = Math.atan2(dir.x, dir.z), haveP = Math.asin(Math.max(-1, Math.min(1, dir.y)));
  let dy = wantY - haveY; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
  return { t: best, step, dx, dz, yaw: Math.max(-lim, Math.min(lim, dy)), pitch: Math.max(-lim, Math.min(lim, wantP - haveP)) };
}
/** A rise or drop of the ground (m) that the pull will not step over: the step stops before it. */
export const PULL_LEDGE = .45;
/** A swing starts: the pull, if anything is in the cone. */
function pullStart(g: Game, s: State, eye: THREE.Vector3, dir: THREE.Vector3, reach: number) {
  const me = g.me!, M = meleeOf(me.kind), a = pullAim(g, me, eye, dir, reach, M); if (!a || !M) return;
  s.pullT = M.pullT; s.pullV = a.step / M.pullT; s.pullX = a.dx; s.pullZ = a.dz; s.turnY = a.yaw; s.turnP = a.pitch; s.pulls++;
}
/** One frame of the pull: the body steps on (through Game.collide, so it never goes into a wall, rock or building) and the view turns. */
function pullStep(g: Game, s: State, dt: number) {
  if (s.pullT <= 0) return; const me = g.me!, M = meleeOf(me.kind), T = M ? M.pullT : .12, k = Math.min(dt, s.pullT) / T; s.pullT -= dt;
  if (s.pullV > 0 && !me.air) { const x0 = me.pos.x, z0 = me.pos.z, y0 = standY(g, x0, z0), v = s.pullV * k * T;
    me.pos.x += s.pullX * v; me.pos.z += s.pullZ * v; g.collide(me, me.pos.x, me.pos.z); me.moving = true;
    if (Math.abs(standY(g, me.pos.x, me.pos.z) - y0) > PULL_LEDGE) { me.pos.x = x0; me.pos.z = z0; s.pullV = 0; } }
  g.yaw += s.turnY * k; g.pitch = Math.max(-1.45, Math.min(1.45, g.pitch + s.turnP * k)); me.yaw = g.yaw; me.pitch = g.pitch;
  if (s.pullT <= 0) s.pullT = 0;
}

/** The blade's lunge on right mouse: a quick dash forward that ends in a strike worth more, with the higher weak point. */
function lunge(g: Game, s: State, dt: number, P: Set<string>, dir: THREE.Vector3, look: Hit | null, st: ReturnType<typeof sideStats>, it: TuneItem) {
  const me = g.me!;
  if (s.leapOn) {
    s.dash -= dt; if (me.air && s.dash > .1) { const v = LUNGE.dist / LUNGE.t * dt; me.pos.x += s.dashX * v; me.pos.z += s.dashZ * v; g.collide(me, me.pos.x, me.pos.z); me.moving = true; }
    const t = lookFoe(me, look, 2.4 + UNIT[me.kind].rad) || nearFront(g, me, dir, 2.2);
    if (t || (!leaping(g) && s.dash <= 0)) { s.leapOn = false; if (t) { const h = look && (look.unit === t || look.b === t) ? look : null; strike(g, me, t, st.hit * LUNGE.mul, !!h?.head, st.crit * (STYLE.blade.weakHi! / STYLE.blade.weak), true); s.last = 'true'; s.lastT = g.time; s.struck = s.openAt = g.time; s.step = 1; SIDE_SHOW.ev?.(g, 'land', 1); } }
    return;
  }
  if (!P.has('Mouse2')) return; if (s.moveCd > 0 || !ready(g, s)) { if (P.has('Mouse2')) SIDE_SHOW.ev?.(g, 'rush', 0); return; }
  const l = Math.hypot(dir.x, dir.z) || 1, v = LUNGE.dist / LUNGE.t; s.moveCd = LUNGE.cd / Math.max(.5, it.pool); s.leapOn = true; s.dash = LUNGE.t + .1; heatUp(g, s, LUNGE.heat);
  if (me.air) { s.dashX = dir.x / l; s.dashZ = dir.z / l; } else leap(g, dir.x / l * v, dir.z / l * v, 3);
  me.swing = 1; s.last = 'lunge'; s.lastT = g.time; SIDE_SHOW.ev?.(g, 'lunge', 1);
}
/** The nearest enemy body in front of the body within `r`. */
function nearFront(g: Game, me: Unit, dir: THREE.Vector3, r: number): Unit | null {
  let best: Unit | null = null, bd = r; for (const u of g.units) { if (!u.alive || !foe(me, u) || u.inside || !canHit(me, u)) continue; const dx = u.pos.x - me.pos.x, dz = u.pos.z - me.pos.z, d = Math.hypot(dx, dz) - UNIT[u.kind].rad; if (d > bd || (dx * dir.x + dz * dir.z) < 0) continue; bd = d; best = u; } return best;
}

/** The pounce on right mouse: held, it charges; let go, the body leaps by the charge and bites as it comes down. Coming down on a body
 *  from above with the crosshair on its weak point is worth the higher weak point. */
function pounce(g: Game, s: State, dt: number, eye: THREE.Vector3, dir: THREE.Vector3, look: Hit | null, st: ReturnType<typeof sideStats>, it: TuneItem) {
  const me = g.me!;
  if (s.leapOn) {
    if (me.air) { s.dash -= dt; me.pos.x += s.dashX * dt; me.pos.z += s.dashZ * dt; g.collide(me, me.pos.x, me.pos.z); me.moving = true; }
    s.peak = Math.max(s.peak, g.footY); const falling = me.air ? s.dash < .2 : moveState(g).vy < 0 || !leaping(g);
    const t = falling ? (lookFoe(me, look, POUNCE.reach + 1) || nearFront(g, me, dir, POUNCE.reach)) : null;
    if (t || (me.air ? s.dash <= 0 : !leaping(g))) {
      s.leapOn = false; const ripe = 1 + trick(it, 'ripe'), k = (POUNCE.mul0 + POUNCE.mul1 * s.leapC) * ripe;
      if (t) { const h = look && (look.unit === t || look.b === t) ? look : null, wy = isUnit(t) ? (t.alt || 0) + t.pos.y + UNIT[t.kind].headY : 0, above = eye.y >= wy + POUNCE.above;
        strike(g, me, t, st.hit * k, !!h?.head, above ? st.crit * (STYLE.bite.weakHi! / STYLE.bite.weak) : st.crit, true); s.last = 'true'; s.lastT = g.time; s.struck = s.openAt = g.time; s.step = 1; g.jaw = 1; }
      else { s.last = 'miss'; s.lastT = g.time; }
      SIDE_SHOW.ev?.(g, 'land', t ? 1 : 0, V().copy(me.pos)); g.shake = Math.max(g.shake, .3);
    }
    return;
  }
  if (g.rmb && s.moveCd <= 0 && s.wind < 0) { if (!s.holding) { s.holding = true; s.held = 0; SIDE_SHOW.ev?.(g, 'charge', 0); } s.held += dt; s.charge = Math.min(1, s.held / POUNCE.chargeT); return; }
  if (!s.holding) return; s.holding = false; const c = s.charge; s.charge = 0;
  const l = Math.hypot(dir.x, dir.z) || 1, dist = (POUNCE.d0 + POUNCE.d1 * c) * (1 + trick(it, 'longleap')), up = POUNCE.up * (.6 + .4 * c), air = 2 * up / 22, v = dist / Math.max(.25, air);
  s.leapOn = true; s.leapC = c; s.peak = 0; s.moveCd = POUNCE.cd / it.pool;
  if (me.air) { s.dash = .4; s.dashX = dir.x / l * dist / .4; s.dashZ = dir.z / l * dist / .4; } else leap(g, dir.x / l * v, dir.z / l * v, up);
  s.last = 'pounce'; s.lastT = g.time; SIDE_SHOW.ev?.(g, 'pounce', c);
}

/** Where a slam lands: 3.4 m ahead of the Warden; for the Reedwalker, on the enemy the crosshair is on, else where it meets the ground
 *  (the arc guide shows the same spot, src/sides/show.ts). */
export function slamAt(g: Game, me: Unit, dir: THREE.Vector3, look: Hit | null, reach: number): THREE.Vector3 {
  if (me.kind === 'warden') return V().set(me.pos.x + Math.sin(g.yaw) * 3.4, 0, me.pos.z + Math.cos(g.yaw) * 3.4);
  const lu = look?.unit && foe(me, look.unit) && look.dist <= reach ? look.unit : null; if (lu) return V().set(lu.pos.x, 0, lu.pos.z);
  const p = V(); if (!g.groundPoint(p, reach)) p.set(me.pos.x + dir.x * Math.min(14, reach), 0, me.pos.z + dir.z * Math.min(14, reach)); return p;
}
/** Slam: hold to wind up a blast at the ground ahead (the Warden) or where the crosshair meets the ground (the Reedwalker). */
function slam(g: Game, s: State, dt: number, eye: THREE.Vector3, dir: THREE.Vector3, look: Hit | null, st: ReturnType<typeof sideStats>, it: TuneItem) {
  const me = g.me!, win = st.win * (1 + trick(it, 'widewin')) + BOLT.focusWin * g.ads, T = SLAM.chargeT / it.rate;
  const at = () => slamAt(g, me, dir, look, st.reach);
  if (!s.holding) { if (g.lmb && ready(g, s)) { s.holding = true; s.held = 0; s.charge = 0; SIDE_SHOW.ev?.(g, 'charge', 0); pullStart(g, s, eye, dir, 3.4); } return; }
  if (s.vent >= 0 || s.lock > 0) { s.holding = false; return; }
  s.held += dt * (1 + trick(it, 'pitch') * g.ads); s.charge = Math.min(1, s.held / T);
  const p = at(), R0 = me.kind === 'warden' ? 4.6 : 3.2; if (Math.floor(s.held * 8) !== Math.floor((s.held - dt) * 8)) g.warn(p.x, p.z, R0 * (s.held >= T && s.held <= T + win ? SLAM.wide : 1), .2);
  if (g.lmb && s.held <= T + win + SLAM.auto) return;
  s.holding = false; const inWin = s.held >= T && s.held <= T + win, sour = s.held > T + win, c = s.charge;
  const k = inWin ? SLAM.true : sour ? SLAM.sour : SLAM.early[0] + (SLAM.early[1] - SLAM.early[0]) * c, rad = R0 * (inWin ? SLAM.wide : 1), ev: SideEvent = inWin ? 'true' : sour ? 'sour' : 'early';
  s.gap = SLAM.gap; heatUp(g, s, STYLE.slam.cost); s.last = ev; s.lastT = g.time; me.swing = 1; g.recoil = 1; g.shake = Math.max(g.shake, .4 + (inWin ? .3 : 0));
  // the body the crosshair is on, inside the blast, can take the weak point
  const main = look && look.unit && foe(me, look.unit) && Math.hypot(look.unit.pos.x - p.x, look.unit.pos.z - p.z) <= rad + UNIT[look.unit.kind].rad ? look.unit : null;
  if (main) strike(g, me, main, st.hit * k, !!look!.head, st.crit, inWin);
  const n = splash(g, me, p.x, p.z, rad, st.hit * k, main, STYLE.slam.n - (main ? 1 : 0)); if (n || main) g.hud.hitmark(!!look?.head && !!main);
  if (inWin && trick(it, 'echo') && (main || n)) s.echoes.push({ t: g.time + .25, to: main || nearFront(g, me, dir, rad + 4) || me, amt: st.hit * trick(it, 'echo') });
  g.net?.cmd('xx', Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10, rad); g.warn(p.x, p.z, rad, .35);
  SIDE_SHOW.ev?.(g, ev, c, V().set(p.x, .3, p.z));
}

/** Quills, spit and lobbed globs: thrown along an arc from the mouth, each spit spends gland. On the beat it costs less and flies true. */
function thrown(g: Game, s: State, eye: THREE.Vector3, dir: THREE.Vector3, st: ReturnType<typeof sideStats>, it: TuneItem) {
  if (!g.lmb || !ready(g, s)) return; const me = g.me!, sty = KINDS[me.kind].style as 'quill' | 'spit' | 'lob', S = STYLE[sty], Th = THROW[sty];
  const since = (g.time - s.spat) / st.every, wk = it.win * (1 + trick(it, 'widewin')), b0 = GLAND.beat[0], b1 = b0 + (GLAND.beat[1] - b0) * wk;
  const beat = since >= b0 && since <= b1, quick = since < b0, ripe = s.gland >= .9;
  spend(g, s, S.cost * (beat ? GLAND.cleanK : quick ? GLAND.quickK : 1)); s.gap = st.every * (quick ? 1 - Math.min(.4, trick(it, 'frenzy') * 2) : 1);
  const d = spreadDir(dir, beat ? 0 : Math.max(0, cone(g)), V()), sp = throwSpeed(it, sty), from = throwFrom(eye, dir);
  const shot: Shot = { from: from.clone(), p: from, v: d.multiplyScalar(sp).setY(d.y + Th.up), t: 0, hit: st.hit * (ripe ? 1 + trick(it, 'ripe') : 1) * (quick ? GLAND.thin : 1), weak: st.crit, splash: Th.splash + (trick(it, 'wideburst') ? 2 : 0), splashK: Th.splashK * (1 + trick(it, 'wideburst')), style: sty, ripe };
  s.shots.push(shot); SIDE_SHOW.glob?.(g, shot); punch(g); g.recoil = .7; g.jaw = 1; me.swing = 1;
  s.last = beat ? 'true' : quick ? 'rush' : 'use'; s.lastT = g.time; SIDE_SHOW.ev?.(g, beat ? 'true' : 'use', s.gland, from);
}
/** Where a thrown quill or glob leaves the body: 0.7 m ahead of the eye along the look, 0.25 m under it. */
const throwFrom = (eye: THREE.Vector3, dir: THREE.Vector3) => V().copy(eye).addScaledVector(dir, .7).setY(eye.y - .25);
/** How fast it leaves (m/s): the style's speed, and more with the Long Leap trick. */
const throwSpeed = (it: TuneItem, sty: 'quill' | 'spit' | 'lob') => THROW[sty].speed * (1 + trick(it, 'longleap'));
/** The next quill or glob the driven Gloam thrower would throw, dead along the look (the arc guide's shot, src/sides/show.ts; a spit off the
 *  beat also has its spread, which no guide can show). Null for a body that throws nothing. */
export function sideThrows(g: Game, eye: THREE.Vector3, dir: THREE.Vector3): Throw[] | null {
  const me = g.me; if (!me || !KINDS[me.kind]) return null; const sty = KINDS[me.kind].style; if (sty !== 'quill' && sty !== 'spit' && sty !== 'lob') return null;
  const it = sideItem(g)!; const v = V().copy(dir).multiplyScalar(throwSpeed(it, sty)); v.y += THROW[sty].up; return [{ from: throwFrom(eye, dir), v, grav: THROW[sty].grav, floor: 'ground' }];
}
/** Moves thrown things on; a thing that meets a body, a building, scenery or the ground lands there. */
function flyShots(g: Game, s: State, dt: number) {
  const me = g.me!; if (!s.shots.length) return;
  for (let i = s.shots.length - 1; i >= 0; i--) {
    const q = s.shots[i], Th = THROW[q.style as 'quill' | 'spit' | 'lob']; q.t += dt; const a = q.p.clone(); arcStep(q.p, q.v, Th.grav, dt);   /* the same step as the arc guide (src/arc.ts) */
    const seg = V().subVectors(q.p, a), len = seg.length(); if (len < 1e-4) continue; seg.divideScalar(len);
    // an ore seam's ball in the ray (the 2.1 m ball the drill aims at, not a solid thing) does not stop a throw (stage 15: a lob thrown by a
    // body standing at a seam met that ball at the mouth and burst there, so a body 20 m off took nothing); the step is under a metre long
    const h0 = g.ray(a, seg, len, -1, me), h = h0 && h0.ore ? null : h0, ground = q.p.y <= groundH(q.p.x, q.p.z) + .02;
    if (!h && !ground && q.t < 4) continue;
    s.shots.splice(i, 1); q.obj?.parent?.remove(q.obj);
    const end = h ? V().copy(a).addScaledVector(seg, h.dist) : q.p.clone(); if (!h) end.y = Math.max(groundH(end.x, end.z), end.y);
    if (q.style === 'quill') g.tracer(q.from, end, QUILL, .035);   // a quill flies nearly flat: one streak from the mouth to where it lands
    const t = h && (h.unit && foe(me, h.unit) ? h.unit : h.b && foe(me, h.b) ? h.b : null);
    if (t) strike(g, me, t, q.hit, !!h!.head, q.weak, q.ripe); else if (h) g.impact(a, seg, h, end, 3);
    if (q.splash > 0) { const n = splash(g, me, end.x, end.z, q.splash, q.hit * q.splashK, t, STYLE[q.style].n - 1); if (n && !t) g.hud.hitmark(false); }
    SIDE_SHOW.ev?.(g, 'splash', t ? 1 : 0, end, seg);
  }
}
const QUILL = new THREE.MeshBasicMaterial({ color: 0xe9dab2 });

/** The Needler's spines: from under the ground, a line along where it looks; every body on the line is hit. Spends gland. */
function spines(g: Game, s: State, dir: THREE.Vector3, look: Hit | null, st: ReturnType<typeof sideStats>, it: TuneItem) {
  const me = g.me!; if (!g.lmb || !ready(g, s)) return;
  if (!isDug(me)) { if (g.time - s.lastT > 1) { g.feed('Needler', 'I fire only from under the ground. Press Ctrl to dig in.', 'al'); s.lastT = g.time; } return; }
  const since = (g.time - s.spat) / st.every, wk = it.win * (1 + trick(it, 'widewin')), beat = since >= GLAND.beat[0] && since <= GLAND.beat[0] + (GLAND.beat[1] - GLAND.beat[0]) * wk, quick = since < GLAND.beat[0];
  spend(g, s, STYLE.spine.cost * (beat ? GLAND.cleanK : quick ? GLAND.quickK : 1)); s.gap = st.every;
  const fx = dir.x / (Math.hypot(dir.x, dir.z) || 1), fz = dir.z / (Math.hypot(dir.x, dir.z) || 1), len = st.reach, wid = 1.3; let n = 0;
  for (const o of g.units) { if (n >= STYLE.spine.n) break; if (!o.alive || !foe(me, o) || o.air || o.inside) continue; const dx = o.pos.x - me.pos.x, dz = o.pos.z - me.pos.z, along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx); if (along < 0 || along > len + UNIT[o.kind].rad || side > wid + UNIT[o.kind].rad) continue;
    strike(g, me, o, st.hit * (s.gland >= .9 ? 1 + trick(it, 'ripe') : 1) * (quick ? GLAND.thin : 1), look?.unit === o && !!look.head, st.crit, beat, n > 0); n++; }
  for (const b of g.buildings) { if (!b.alive || !foe(me, b)) continue; for (let k = 1; k <= len; k += 1.5) if (g.distToBox(b, me.pos.x + fx * k, me.pos.z + fz * k) < .6) { strike(g, me, b, st.hit * (KINDS[me.kind].bld ?? .6), false, 0, false, true); n++; break; } }
  g.tracer(V().set(me.pos.x + fx, .2, me.pos.z + fz), V().set(me.pos.x + fx * len, .5, me.pos.z + fz * len), QUILL, .16); me.swing = 1; g.recoil = .8;
  s.last = beat ? 'true' : 'use'; s.lastT = g.time; SIDE_SHOW.ev?.(g, beat ? 'true' : 'use', s.gland, V().set(me.pos.x + fx * len * .5, .3, me.pos.z + fz * len * .5));
}

/** For the HUD's weapon line: the weapon's name, its state in a few words, and its keys. */
export function sideLine(g: Game): { n: string; l: string } {
  const me = g.me!, r = KINDS[me.kind], S = STYLE[r.style], s = sideState(g), it = sideItem(g)!, name = it.grade === 'stock' ? KIT[me.kind]?.main.name || S.name : it.name;
  const rmb = (KIT[me.kind]?.second.name || (S.rmb === 'focus' ? 'Focus' : S.rmb === 'brace' ? 'Brace' : S.rmb === 'lunge' ? 'Lunge' : S.rmb === 'pounce' ? 'Pounce' : 'Charge')) + (S.rmb === 'pounce' ? ' (hold)' : ''), moved = MOVED[me.kind];
  const n = S.pool === 'heat' ? (s.lock > 0 ? '<small>Overheated</small>' : s.vent >= 0 ? `<small>Venting · ${keyText(fk('KeyR'))}</small>` : `${Math.round(s.heat * 100)}<small>% heat</small>`)
    : S.pool === 'gland' ? (s.rest > 0 || s.dry ? '<small>Gland resting</small>' : `${Math.round(s.gland * 100)}<small>% gland</small>`) : s.leapOn ? '<small>Leaping</small>' : s.moveCd > 0 ? `<small>${rmb} ${s.moveCd.toFixed(1)}s</small>` : '<small>Ready</small>';
  const ab = moved ? abilitiesOf(me.kind).find(a => { const h = a.hotkey.startsWith('Mouse') || a.hotkey.startsWith('Key') ? a.hotkey : 'Key' + a.hotkey; return h === moved.from; }) : null;
  const l = `${name}${s.step ? ` · <b style="color:var(--yel)">chain ${s.step + 1}</b>` : ''} · <span class="k">RMB</span> ${rmb}${S.pool === 'heat' ? ` · <span class="k">${keyText(fk('KeyR'))}</span> Vent` : ''}${moved && ab ? ` · <span class="k">${abilityKeyText(me.kind, ab.key, ab.hotkey)}</span> ${ab.name}` : ''}`;
  return { n, l };
}

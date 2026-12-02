// Hearing and feeling the fight in first person (stage 8b): footsteps for every body near the ear, the walls the ear hears through,
// the driven body's state cues (a Veyl shield breaking and growing back, Ironhold plate down to half, a Gloam hide splitting and
// regrowing), the low health dulling, and the death card with the last ten seconds of damage in and out.
//
// Everything here is for show. It never changes health, positions or any number a rule reads, and it never draws the seeded dice
// (R in src/gfx.ts): what little chance it needs is Math.random. On the match server and in a headless run (g.evq set) every entry
// returns at once. Per-match state lives in a WeakMap keyed by the Game.
import type { Game } from './game';
import { UNIT, fac, isUnit, type Unit, type Building } from './data';
import { BLD } from './data';
import { unitRule, bldRule } from './core/registry';
import { sfx, placeNext, setDull, setWalls } from './audio';
import * as T from './terrain';
import { coverBetween } from './cover';
import { KINDS } from './sides/table';
import { LOW } from './hitfx';
import { heldItem } from './loot/play';
import { kitSeen } from './kitplay';
import { bestHit } from './flow';
import { OPT } from './options';

/** The death card and its damage record: seconds of damage kept, the most hits kept, how long the card shows at most (s, it also goes
 *  when the next body is taken), and how long the line on the minimap from the body to its killer stays (s). */
export const RING = { secs: 10, max: 400 };
export const CARD = { secs: 4, line: 4 };
/** After a death (stage 14): the screen noise lasts `noise` seconds at most (it fades out over them), then the camera turns to face the
 *  killer over `turn` seconds, eased, and holds on it until the next body is taken; it sinks `sink` metres as it turns, as a body falling.
 *  Space or the use key takes the next body at once. */
/** The red screen edge of low health (stage 14): its strength at LOW.at (rising to 1 at none left), how much of it the pulse takes away at
 *  the bottom of each beat, and the beat's length (s). */
export const LOW_RED = { base: .85, pulse: .3, period: 1.6 };
export const DEATH = { noise: .4, turn: .8, sink: .5 };
/** Footsteps: how far off (m) other bodies' steps are listened for, how loud a friend's are against an enemy's, how loud the driven
 *  body's own are, and the most steps started in one frame. */
export const STEPS = { reach: 20, friend: .6, own: .5, perFrame: 6 };
/** State cues: how long (s) after the driven body's hit a target's break still counts as the shooter's, how long the crosshair mark
 *  shows (s), and the share of health where Ironhold plate and a Gloam hide give way. */
export const CUE = { mine: .5, mark: .4, half: .5 };
/** The death camera's view of its killer (stage 15): when ground, rock, a building or cover stands on the line from the camera to the killer,
 *  the camera rises in `step` metre tries up to `lift` metres until the line is clear (or the limit is reached), moving `rate` of the way
 *  per second (eased). The killer's tag ("KILLER · name · n m") keeps its middle `edgeX` and `edgeY` HUD pixels (of 1600 x 900) from the
 *  screen's sides when it is pinned there. */
export const DEATH_VIEW = { lift: 3, step: .5, rate: 4, edgeX: 190, edgeY: 70 };

/** One hit in the record: when (match time), `out` true for damage the driven body dealt, the other body's id, kind, side and the
 *  player's name if a person drove it, whether it was a weak point, and what did it. */
export interface HitRec { t: number; out: boolean; amt: number; id: number; kind: string; side: number; name: string; weak: boolean; what: string; x: number; z: number }
/** What the death card says, worked out once at the moment of death. */
export interface DeathCard {
  /** When it was made (the show clock, s), the body that died (id) and where. */ at: number; me: number; x: number; z: number;
  /** The killer: kind name, side, the player's name online, what it used, how far, whether it was a weak-point hit. */ kind: string; side: number; name: string; what: string; dist: number; weak: boolean;
  /** Damage dealt to and taken from the killer in the last RING.secs, and the three biggest sources of damage taken. */ dealt: number; took: number; top: [string, number][];
  /** Where the killer was, and whether the line on the minimap goes all the way to it (it does only if it could be seen). */ kx: number; kz: number; line: boolean;
  /** The killer's id, to follow it while the camera turns (0: not known). */ kid: number;
  /** The card's lines, in plain words. */ lines: string[];
}
interface State {
  log: HitRec[]; card: DeathCard | null;
  /** The driven body's guard (shield for a Veyl body, health otherwise) last frame, whether it was growing, and when it last fell. */ gid: number; gv: number; grow: boolean; gFall: number;
  /** Bodies the driven body hit lately: when, and their shield and health then (for the shooter's break mark). */ mine: Map<Unit, { t: number; sh: number; hp: number }>;
  /** Each body's half step of its walk last frame. */ ph: WeakMap<Unit, number>;
  /** How dark the screen edge is for low health (0 none), and the shooter's break mark: until when (show clock) and whose side. */ low: number; /** The red edge of low health (0 none to 1). */ red: number; markT: number; markSide: number;
  /** The driven body's own break flash: until when, and its side. */ flashT: number; flashSide: number;
  /** The death camera's last view (deathCam). */ dv: { yaw: number; pitch: number; k: number; face: number; facePitch: number; lift: number; want: number; at: number; lt: number; clear: boolean };
  /** This game's wall check, made once (src/audio.ts keeps its answers per check). */ wall: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean;
}
const ST = new WeakMap<Game, State>();
const st = (g: Game): State => { let s = ST.get(g); if (!s) ST.set(g, s = { log: [], card: null, gid: -1, gv: 0, grow: false, gFall: -9, mine: new Map(), ph: new WeakMap(), low: 0, red: 0, markT: -9, markSide: 0, flashT: -9, flashSide: 0, dv: { yaw: 0, pitch: 0, k: 0, face: 0, facePitch: 0, lift: 0, want: 0, at: -1, lt: 0, clear: true }, wall: (ax, ay, az, bx, by, bz) => wallBetween(g, ax, ay, az, bx, by, bz) }); return s; };
const sideOf = (t: Unit | Building) => fac(t.team);
const kindName = (t: Unit | Building) => isUnit(t) ? UNIT[t.kind]?.name || t.kind : BLD[(t as Building).kind]?.name || (t as Building).kind;
/** A plain word for a body's attack: the gun's name for an Ironhold gun, the style's word for a Veyl or Gloam weapon. */
const STYLE_WORD: Record<string, string> = { bolt: 'bolt', blade: 'blades', beam: 'beam', slam: 'slam', pulse: 'pulse', bite: 'bite', tusk: 'tusks', quill: 'quill', spine: 'spines', spit: 'spit', lob: 'acid sac' };
export function attackOf(t: Unit | Building | null, blast = false): string {
  if (!t) return blast ? 'blast' : 'hit'; if (blast) return 'blast';
  if (!isUnit(t)) return (bldRule((t as Building).kind) as any).gun?.name?.toLowerCase() || 'guns';
  const k = KINDS[t.kind]; if (k) return STYLE_WORD[k.style] || 'attack';
  const gun = unitRule(t.kind).gun as any; return gun?.name ? String(gun.name).toLowerCase() : 'attack';
}
const an = (w: string) => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
const off = (g: Game) => !!g.evq;

/** The driven body's weapon is a blade, a slam, a bite or a tusk (a landed hit of one holds the frame: src/hitfx.ts FREEZE). */
const MELEE = new Set(['blade', 'slam', 'bite', 'tusk']);
export const meleeKind = (g: Game) => { const me = g.me, k = me ? KINDS[me.kind] : null; return !!k && MELEE.has(k.style) && !(g.loot && heldItem(g)?.kind === 'gun'); };

// ---------------------------------------------------------------- the record of damage in and out
/** Notes one hit for the death card: `out` true for damage the driven body dealt to `other`, false for damage it took from `other`
 *  (null when nothing is known of who). Fed from the same places the floating numbers come from, and online from the server's echo. */
export function logHit(g: Game, out: boolean, other: Unit | Building | null, amt: number, weak = false, kind = '', what = '') {
  kitSeen(g, out, amt);   // a client's own copy of the charged-move meter (src/kitplay.ts)
  if (off(g) || !(amt > 0)) return; const s = st(g), t = g.time;
  if (out) bestHit(g, amt);   // the best moment's score (src/flow.ts)
  const name = other && isUnit(other) && other.pilot ? g.names?.[other.pilot] || '' : '';
  s.log.push({ t, out, amt, id: other ? other.id : 0, kind: other ? kindName(other) : kind || 'something', side: other ? sideOf(other) : -1, name, weak, what: what || attackOf(other, g.blastD > 0), x: other ? other.pos.x : 0, z: other ? other.pos.z : 0 });
  trim(s, t);
}
const trim = (s: State, t: number) => { let i = 0; while (i < s.log.length && (s.log[i].t < t - RING.secs || s.log.length - i > RING.max)) i++; if (i) s.log.splice(0, i); };
/** The record as it stands (the last RING.secs of match time), for the card and the tests. */
export const hitLog = (g: Game) => { const s = ST.get(g); if (!s) return []; trim(s, g.time); return s.log; };

// ---------------------------------------------------------------- the death card
/** The driven body has died: works out the card from the record. `from` is what killed it, if anything is known. */
export function onDeath(g: Game, me: Unit, from: Unit | Building | null) {
  if (off(g)) return; const s = st(g), log = hitLog(g), t = g.time;
  const last = [...log].reverse().find(r => !r.out && (!from || r.id === from.id)) || [...log].reverse().find(r => !r.out) || null;
  const kx = from ? from.pos.x : last ? last.x : me.pos.x, kz = from ? from.pos.z : last ? last.z : me.pos.z, dist = Math.hypot(kx - me.pos.x, kz - me.pos.z);
  const id = from ? from.id : last ? last.id : -1, kind = from ? kindName(from) : last ? last.kind : '', side = from ? sideOf(from) : last ? last.side : -1;
  const name = from && isUnit(from) && from.pilot ? g.names?.[from.pilot] || '' : last?.name || '';
  const what = last && (!from || last.id === from.id) ? last.what : attackOf(from), weak = !!last && last.weak && t - last.t < .35;
  let dealt = 0, took = 0; const by = new Map<string, number>();
  for (const r of log) { if (r.id === id && id > 0) { if (r.out) dealt += r.amt; else took += r.amt; } if (!r.out) { const k = r.name ? `${r.name} (${r.kind})` : r.kind; by.set(k, (by.get(k) || 0) + r.amt); } }
  const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => [k, Math.round(v)] as [string, number]);
  // The line on the minimap goes to the killer only if the player's side could see it there; otherwise only the way the hit came from.
  const line = !!from && (g.fog ? g.fog.sees(kx, kz) || dist < 25 : true);
  const lines: string[] = [];
  if (!kind) lines.push('Body lost.');
  else lines.push(`Killed by ${name ? `${name} (${an(kind)})` : an(kind)}${name ? ` with ${/s$/.test(what) ? 'its' : 'a'} ${what}` : `'s ${what}`}${dist >= 1 ? ` from ${Math.round(dist)} m` : ''}.${weak ? ' A weak-point hit.' : ''}`);
  lines.push(id > 0 ? `You dealt ${Math.round(dealt)}, took ${Math.round(took)}.` : `You took ${Math.round(log.filter(r => !r.out).reduce((a, r) => a + r.amt, 0))} in the last ${RING.secs} s.`);
  if (top.length) lines.push('Most damage: ' + top.map(([k, v]) => `${k} ${v}`).join(' · '));
  s.card = { at: g.pipe.time, me: me.id, x: me.pos.x, z: me.pos.z, kind, side, name, what, dist, weak, dealt, took, top, kx, kz, kid: Math.max(0, id), line, lines };
}
/** The death card while it shows (CARD.secs at most, and only until the next body is taken), else null. */
export function deathCard(g: Game): DeathCard | null {
  const s = ST.get(g), c = s?.card; if (!c) return null; const live = g.pipe.time - c.at < CARD.secs && !!g.me && g.me.id === c.me && !g.cmd.on;
  return live ? c : null;
}
/** The card of the death the screen is showing now (the body still lost, the card made for it), else null. */
const lostCard = (g: Game) => { const c = ST.get(g)?.card, me = g.me; return c && me && !me.alive && me.id === c.me && g.staticT > 0 && g.pipe.time - c.at < CARD.secs ? c : null; };
/** How strong the screen noise is while the body is lost (src/game.ts render: pipe.static): full at first, gone after DEATH.noise seconds of
 *  a death; full for the other short waits (online, a body someone else took). */
export function lostStatic(g: Game) { const c = lostCard(g); return c ? .85 * Math.max(0, 1 - (g.pipe.time - c.at) / DEATH.noise) : .85; }
/** Where the killer is now (its body if it still stands, else where it was), and the height of its middle. */
function killerAt(g: Game, c: DeathCard): [number, number, number] {
  const u = c.kid ? g.units.find(o => o.id === c.kid && o.alive) : null; if (u) return [u.pos.x, (u.pos.y || 0) + (u.alt || 0) + (UNIT[u.kind]?.bodyY ?? 1), u.pos.z];
  const b = c.kid ? g.buildings.find(o => o.id === c.kid && o.alive) : null; if (b) return [b.pos.x, (b.pos.y || 0) + (b.alt || 0) + (b.h || 3) * .5, b.pos.z];
  return [c.kx, T.h(c.kx, c.kz) + 1, c.kz];
}
const ease = (x: number) => { const a = Math.max(0, Math.min(1, x)); return a * a * (3 - 2 * a); };
/** After the first person camera is placed (src/game.ts render): while the body is lost, the camera turns from where the body was looking to
 *  face its killer (DEATH), for show. Returns the view it set, or null when it did nothing. */
export function deathCam(g: Game, cam: { position: { x: number; y: number; z: number }; rotation: { set: (x: number, y: number, z: number, o: string) => unknown } }) {
  if (off(g)) return null; const c = lostCard(g); if (!c || g.cmd.on) return null;
  const k = ease((g.pipe.time - c.at - DEATH.noise) / DEATH.turn), DV = st(g).dv; cam.position.y -= DEATH.sink * k;
  const [x, y, z] = killerAt(g, c), kb = c.kid ? g.buildings.find(o => o.id === c.kid) || null : null;
  // the camera rises (up to DEATH_VIEW.lift m, eased) when the straight line to the killer is blocked, to the first height that sees it
  if (DV.at !== c.at) { DV.at = c.at; DV.lift = 0; DV.want = 0; DV.lt = g.pipe.time; }
  { const V = DEATH_VIEW, cx = cam.position.x, cy = cam.position.y, cz = cam.position.z; let want = V.lift, clear = false;
    for (let h = 0; h <= V.lift + 1e-6; h += V.step) if (!wallBetween(g, cx, cy + h, cz, x, y, z, kb)) { want = h; clear = true; break; }
    const dt = Math.max(0, Math.min(.1, g.pipe.time - DV.lt)); DV.lt = g.pipe.time; DV.want = want; DV.clear = clear;
    DV.lift += (want - DV.lift) * Math.min(1, dt * V.rate); cam.position.y += DV.lift; }
  const dx = x - cam.position.x, dz = z - cam.position.z, face = Math.hypot(dx, dz) > .5 ? Math.atan2(dx, dz) : g.yaw, fp = Math.atan2(y - cam.position.y, Math.hypot(dx, dz) || 1);
  let d = face - g.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  DV.yaw = g.yaw + d * k; DV.pitch = g.pitch + (Math.max(-.6, Math.min(.6, fp)) - g.pitch) * k; DV.k = k; DV.face = face; DV.facePitch = fp;
  cam.rotation.set(DV.pitch, DV.yaw + Math.PI, 0, 'YXZ'); return DV;
}
/** The tag drawn over the killer while the body is lost (src/hud.ts killTag): where to point it (the killer's middle, raised a little), its
 *  side (for the colour), its kind's name and how far it is from where the body died (m). Null when the body is not lost or the killer is not known. */
export function deathTag(g: Game): { x: number; y: number; z: number; side: number; name: string; dist: number } | null {
  if (off(g)) return null; const c = lostCard(g); if (!c || g.cmd.on || !c.kind) return null; const [x, y, z] = killerAt(g, c);
  return { x, y: y + .6, z, side: Math.max(0, c.side), name: c.kind, dist: Math.round(Math.hypot(x - c.x, z - c.z)) };
}
/** The death camera's last view (for tests): its yaw and pitch, how far through the turn, and the yaw that faces the killer. */
export const deathView = (g: Game) => ({ ...st(g).dv });
/** The minimap's line from where the body died to its killer, while it lasts (CARD.line seconds), else null. */
export function deathLine(g: Game): DeathCard | null { const c = ST.get(g)?.card; return c && g.pipe.time - c.at < CARD.line ? c : null; }

// ---------------------------------------------------------------- walls between the ear and a sound
/** True when ground, a rock, a building or a piece of cover stands between two points. The game's own sight and terrain checks, no
 *  dice. The last metre and a half before the source is left out, so what a sound comes from (a wall it hits) does not hide it. `skip`: a
 *  building left out (the killer itself, when the death camera looks for it). */
export function wallBetween(g: Game, ax: number, ay: number, az: number, bx: number, by: number, bz: number, skip: Building | null = null) {
  const dx = bx - ax, dz = bz - az, dy = by - ay, L = Math.hypot(dx, dz); if (L < 2) return false;
  const e = (L - 1.5) / L, ex = ax + dx * e, ey = ay + dy * e, ez = az + dz * e;
  // the ground: seven points along the line, and a rise of more than 0.4 m over it
  for (let i = 1; i < 8; i++) { const t = i / 8 * e; if (T.h(ax + dx * t, az + dz * t) > ay + dy * t + .4) return true; }
  // rocks and other solid scenery: across the line and taller than it there
  for (const p of g.spires) {
    if (!p.alive) continue; const t = Math.max(0, Math.min(e, ((p.x - ax) * dx + (p.z - az) * dz) / (L * L))), cx = ax + dx * t - p.x, cz = az + dz * t - p.z;
    if (cx * cx + cz * cz < p.r * p.r * .7 && ay + dy * t < p.y0 + p.h) return true;
  }
  // buildings: the line through the box of one, under its roof
  for (const b of g.buildings) {
    if (!b.alive || b.air || b === skip) continue; let t0 = 0, t1 = e; const lo = [b.pos.x - b.hx, b.pos.z - b.hz], hi = [b.pos.x + b.hx, b.pos.z + b.hz], o = [ax, az], d = [dx, dz];
    for (let k = 0; k < 2 && t0 <= t1; k++) { if (Math.abs(d[k]) < 1e-6) { if (o[k] < lo[k] || o[k] > hi[k]) t1 = -1; continue; } let a = (lo[k] - o[k]) / d[k], c = (hi[k] - o[k]) / d[k]; if (a > c) { const q = a; a = c; c = q; } t0 = Math.max(t0, a); t1 = Math.min(t1, c); }
    if (t0 <= t1 && ay + dy * (t0 + t1) / 2 < b.pos.y + (b.alt || 0) + b.h) return true;
  }
  return !!g.cover && !!coverBetween(g, ax, ay, az, ex, ey, ez);
}

// ---------------------------------------------------------------- footsteps
/** The weight a body's steps are heard with: 0 light, 1 ordinary, 2 heavy (the kind's own `step` rule, as the old step sound used). */
const weightOf = (kind: string) => { const s = unitRule(kind).step; return s === 0 ? 0 : s === undefined ? 1 : Math.min(2, s); };
/** One of the driven body's own steps. `gait` 0 walking, 1 sprinting, 2 crouched, 3 landing, 4 a slide's scrape, 5 pushing off. `k`
 *  scales it (a landing's speed). Quieter than anybody else's (STEPS.own). */
export function ownStep(g: Game, me: Unit, gait: number, k = 1) { if (off(g)) return; sfx.stepAt(STEPS.own * k, sideOf(me), weightOf(me.kind), gait); }
/** Everybody else's steps: each body on the ground near the ear steps each time its walk passes a half stride (the same phase its legs
 *  are posed from), an enemy to STEPS.reach metres, a friend at STEPS.friend of that level. Fliers hum instead (src/sound-abilities.ts). */
function steps(g: Game, s: State, me: Unit) {
  let n = 0; const R2 = STEPS.reach * STEPS.reach;
  for (const u of g.units) {
    if (!u.alive || u === me || u.air || u.inside) continue; const d2 = (u.pos.x - me.pos.x) ** 2 + (u.pos.z - me.pos.z) ** 2;
    const ph = Math.floor(u.phase / Math.PI), was = s.ph.get(u); s.ph.set(u, ph); if (d2 > R2 || was === undefined || was === ph || !u.moving || n >= STEPS.perFrame) continue;
    n++; const friend = u.team === me.team; placeNext(u.pos.x, u.pos.y + .1, u.pos.z, 1); sfx.stepAt(friend ? STEPS.friend : 1, sideOf(u), weightOf(u.kind), 0);
  }
}

// ---------------------------------------------------------------- each frame
/** Every first-person frame (game.render): the ear's walls, footsteps, the driven body's state cues, low health and the shooter's marks. */
export function tickFeel(g: Game) {
  if (off(g) || g.noRender) return; const s = st(g), me = g.me, fp = !!me && !g.cmd.on && g.phase === 'play';
  setWalls(fp ? s.wall : null);
  if (!fp || !me) { s.low = 0; s.red = 0; setDull(0); return; }
  if (me.alive && g.staticT <= 0) steps(g, s, me);
  // the driven body's guard: its shield for a Veyl body that has one, its health otherwise
  const side = sideOf(me), shield = side === 1 && me.maxShield > 0, v = shield ? me.shield : me.hp, max = shield ? me.maxShield : me.maxHp;
  if (s.gid !== me.id || !me.alive) { s.gid = me.alive ? me.id : -1; s.gv = v; s.grow = false; }
  else {
    const broke = shield ? s.gv > 0 && v <= 0 : s.gv >= max * CUE.half && v < max * CUE.half;
    if (broke) { sfx.guard(side, 0); s.flashT = g.pipe.time + .35; s.flashSide = side; }
    if (v < s.gv - 1e-3) { s.grow = false; s.gFall = g.time; }
    else if (v > s.gv + 1e-3 && !s.grow && v < max) { s.grow = true; sfx.guard(side, 1); }   // it has started to grow back
    else if (v >= max) s.grow = false;
    s.gv = v;
  }
  // low health: the screen edge darkens and the mix dulls, more the lower it goes; both clear as health comes back
  const k = me.alive && g.staticT <= 0 ? me.hp / Math.max(1, me.maxHp) : 1, deep = k < LOW.at ? 1 - k / LOW.at : 0;
  s.low = deep > 0 ? .45 + .55 * deep : 0; setDull(deep > 0 ? .3 + .7 * deep : 0);
  // and a red edge under LOW.at (stage 14), stronger the lower it goes, pulsing slowly (steady with Reduce motion); a Veyl body's shield does
  // not hide it, as it goes by the hull. The HUD scales it by the Screen flash option (src/hud.ts).
  s.red = deep > 0 ? (LOW_RED.base + (1 - LOW_RED.base) * deep) * (OPT.calm ? 1 : 1 - LOW_RED.pulse * (.5 + .5 * Math.cos(g.pipe.time * Math.PI * 2 / LOW_RED.period))) : 0;
  // the shooter's mark: a body the driven body hit lately whose guard just gave way
  for (const [u, m] of s.mine) {
    if (g.time - m.t > CUE.mine * 2 || !u.alive) { s.mine.delete(u); continue; }
    const us = sideOf(u), sh = us === 1 && u.maxShield > 0, broke = sh ? m.sh > 0 && u.shield <= 0 : m.hp >= u.maxHp * CUE.half && u.hp < u.maxHp * CUE.half;
    if (broke && g.time - m.t <= CUE.mine) { s.markT = g.pipe.time + CUE.mark; s.markSide = us; sfx.guard(us, 2); s.mine.delete(u); continue; }
    m.sh = u.shield; m.hp = u.hp;
  }
}
/** The driven body has just hit `u` (src/hitfx.ts hit): watched for a moment in case its guard gives way. Called before the damage lands. */
export function noteMine(g: Game, u: Unit) { if (off(g)) return; const s = st(g), m = s.mine.get(u); if (m) m.t = g.time; else s.mine.set(u, { t: g.time, sh: u.shield, hp: u.hp }); }
/** What the HUD draws from this module each frame: the low health edge (0 to 1), the shooter's break mark (`mark` the target's side, or -1
 *  for none, and `markK` how much of it is left, 1 to 0) and the driven body's own break flash (`flash` its side or -1, and `flashK`). */
export function feelHud(g: Game) {
  const s = ST.get(g); if (!s) return { low: 0, red: 0, mark: -1, markK: 0, flash: -1, flashK: 0 }; const t = g.pipe.time;
  return { low: s.low, red: s.red, mark: t < s.markT ? s.markSide : -1, markK: Math.max(0, (s.markT - t) / CUE.mark), flash: t < s.flashT ? s.flashSide : -1, flashK: Math.max(0, (s.flashT - t) / .35) };
}

// for tests and pictures: the death camera's view and the dials
if (typeof window !== 'undefined') (window as any).__feel = { deathView, deathTag, wallBetween, feelHud, DEATH, DEATH_VIEW, LOW_RED, CARD, deathAt: (g: Game) => ST.get(g)?.card?.at ?? -1 };

// The kit's looks and sounds (stage 9a), for show only: the new abilities' marks, the charged moves' wind-up and run, and the HUD's icon row
// and radial. Nothing here changes a rule or uses the seeded dice (the little shake in the drawn icons comes from a hash of the icon's name).
// On the match server and in headless runs every entry returns at once (g.evq set, or no DOM), as src/hitfx.ts does.
import * as THREE from 'three';
import type { Game } from './game';
import type { Unit } from './data';
import { UNIT } from './data';
import { sfx } from './audio';
import { keyText, fk, fixedKeys, chargeId } from './keys';
import { KIT, NEW, FAMILY, chargedOf, pulseAt, pulseFrom, type PulseFrom, type Charged, type NewAbility, type Slot, type Verb } from './kit';
import { M } from './gfx';
import { flashLamp } from './light';
import { FIRE, TEAL, SICK } from './core/lamps';
import * as T from './terrain';
import { abilitiesOf, type Target } from './core/ability';
import { shownKey } from './sides/table';

/** Dials: how long C is held before the radial opens (s); the icon size in the row (px); how far away the charged move's sound carries (m). */
export const KITSHOW = { radialT: .25, icon: 40, iconQ: 54, hear: 160, column: 16,
  /** For the tests: the last charged move this screen saw start (when, whose, how loud it came out here) and how many it has seen. */
  seen: new WeakMap<Game, { n: number; t: number; kind: string; by: number; v: number; name: string }>(),
  /** For the tests (stage 15): each charged pulse this screen set off as a blast, by the body's id: where it went off (x, z) in order. */
  pulses: new WeakMap<Game, Map<number, [number, number][]>>() };
const off = (g: Game) => !!g.evq || g.noRender || typeof document === 'undefined';

// ---------------------------------------------------------------- marks in the world
interface Mark { m: THREE.Mesh; t: number; life: number; grow: number; s0: number; follow: Unit | null; y: number; spin: number }
interface View { u: Unit; c: Charged; go: number; end: number; next: number; done: boolean; /** the line its pulses walk along, and how many have gone (as the rules: kit.ts pulseAt) */ from: PulseFrom; n: number }
interface ShowState { marks: Mark[]; views: View[] }
const SS = new WeakMap<Game, ShowState>();
const RING = new THREE.RingGeometry(.86, 1, 40), COL = new THREE.CylinderGeometry(.5, .8, 1, 16, 1, true), DOME = new THREE.SphereGeometry(1, 20, 12);
const mats = new Map<number, THREE.MeshBasicMaterial>();
/** Plain blending, not added light: an added glow vanished against the bright desert. */
function matOf(col: number) { let m = mats.get(col); if (!m) mats.set(col, m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .7, depthWrite: false, side: THREE.DoubleSide })); return m; }
function mark(g: Game, geo: THREE.BufferGeometry, col: number, x: number, y: number, z: number, s0: number, grow: number, life: number, follow: Unit | null = null, flat = true) {
  let S = SS.get(g); if (!S) SS.set(g, S = { marks: [], views: [] });
  let k = S.marks.find(q => q.t <= 0); if (!k) { if (S.marks.length >= 48) return; const m = new THREE.Mesh(geo, matOf(col).clone()); m.renderOrder = 5; m.frustumCulled = false; g.scene.add(m); k = { m, t: 0, life: 1, grow: 0, s0: 1, follow: null, y: 0, spin: 0 }; S.marks.push(k); }
  k.m.geometry = geo; (k.m.material as THREE.MeshBasicMaterial).color.setHex(col);
  // columns and domes draw their outer face only: a camera inside one (the driver, or the other half of a split screen) sees the scene untinted
  (k.m.material as THREE.MeshBasicMaterial).side = geo === RING ? THREE.DoubleSide : THREE.FrontSide; k.m.position.set(x, y, z); k.m.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0); k.t = k.life = life; k.grow = grow; k.s0 = s0; k.follow = follow; k.y = y; k.spin = flat ? 0 : 1; k.m.visible = true; k.m.scale.setScalar(s0);
  return k;
}
const fam = (u: Unit) => FAMILY[(KIT[u.kind]?.side ?? 0) as 0 | 1 | 2];
/** A new ability goes off (every screen that can see the caster). */
export function showKit(g: Game, u: Unit, id: string, a: NewAbility, t: Target) {
  if (off(g)) return; const col = fam(u).col, x = u.pos.x, z = u.pos.z, y0 = (u.pos.y || 0) + .08, v = g.vol(u.pos, 60);
  switch (a.verb) {
    case 'guard': mark(g, DOME, col, x, (u.pos.y || 0) + UNIT[u.kind].bodyY, z, UNIT[u.kind].rad * 2.2, .2, a.t, u, false); sfx.clang(v * .6); break;
    case 'heal': case 'aid': mark(g, RING, 0x9dff9a, x, y0, z, .5, a.verb === 'aid' ? a.r : 2, .8, u); sfx.blip(); break;
    case 'haste': mark(g, RING, col, x, y0, z, 1.2, 1.5, .4, u); sfx.dash(v); break;
    case 'boost': mark(g, RING, col, x, (u.pos.y || 0) + (u.alt || 0) + 1, z, 1, 2, .35, null, false); break;
    case 'blast': mark(g, DOME, col, t.x, .5, t.z, .35, 0, a.t); later(g, a.t, () => { mark(g, RING, col, t.x, .1, t.z, .5, a.r, .45); sfx.boom(g.vol(new THREE.Vector3(t.x, 0, t.z), 80) * .7); }); sfx.throw(); break;
    case 'mark': case 'spot': mark(g, COL, col, t.x, 3, t.z, 1, 0, a.verb === 'spot' ? .8 : 1.2, null, false); sfx.tick(); break;
    default: break;
  }
  void id;
}
const timers = new WeakMap<Game, { at: number; f: () => void }[]>();
function later(g: Game, s: number, f: () => void) { let L = timers.get(g); if (!L) timers.set(g, L = []); L.push({ at: g.time + s, f }); }

/** A charged move starts (every screen that can see the body): a loud sound placed at the body, a column of the family's colour over it, a ring
 *  closing in on the ground for the wind-up and the move's name over its head. Then the run plays on this screen in step with the rules. */
export function showCharged(g: Game, u: Unit, c: Charged) {
  if (off(g)) return; const F = fam(u), side = KIT[u.kind]?.side ?? 0, p = u.pos, v = g.vol(p, KITSHOW.hear);
  sfx.charge(Math.max(.35, v)); g.vol(p, KITSHOW.hear); sfx.boom(v * .7); g.vol(p, KITSHOW.hear); if (side === 0) sfx.alarm(); else if (side === 1) sfx.chain(); else sfx.hatch();
  const rec = KITSHOW.seen.get(g) || { n: 0, t: 0, kind: '', by: 0, v: 0, name: '' }; rec.n++; rec.t = g.time; rec.kind = u.kind; rec.by = u.id; rec.v = v; rec.name = c.name; KITSHOW.seen.set(g, rec);
  // the column is for everyone else: from inside it the driver's own view would be all one colour (the ring and the name still show)
  if (u !== g.me) mark(g, COL, F.col, p.x, (p.y || 0) + KITSHOW.column / 2, p.z, 1, 0, c.wind + .3, u, false)?.m.scale.set(1.4, KITSHOW.column, 1.4);
  mark(g, RING, F.col, p.x, (p.y || 0) + .1, p.z, 6, -5, c.wind, u);
  g.hud.damage(new THREE.Vector3(p.x, (p.y || 0) + UNIT[u.kind].headY + 1.2, p.z), `${F.name.toUpperCase()}: ${c.name.toUpperCase()}`, 'ko');
  let S = SS.get(g); if (!S) SS.set(g, S = { marks: [], views: [] }); const go = g.time + c.wind; S.views.push({ u, c, go, end: go + c.t, next: go, done: false, from: pulseFrom(u), n: 0 });
  // stage 14: from 25 m off, a ring on the ground round the body and a slim column of the family's colour over it stay up through the whole
  // run, so the hold reads as well as the start (the driver's own view gets the screen edge and the name card instead: chargedHud)
  const all = c.wind + Math.max(.6, c.t);
  if (u !== g.me) { mark(g, COL, F.col, p.x, (p.y || 0) + CHARGED_SHOW.column / 2, p.z, 1, 0, all, u, false)?.m.scale.set(CHARGED_SHOW.colW, CHARGED_SHOW.column, CHARGED_SHOW.colW); mark(g, RING, F.col, p.x, (p.y || 0) + .12, p.z, CHARGED_SHOW.ring, 0, all, u); }
  else mark(g, RING, F.col, p.x, (p.y || 0) + .12, p.z, CHARGED_SHOW.ring, 0, all, u);
}
/** The charged move's hold (stage 14): the column over a body in its run (m tall and wide), the ring round its feet (m), and for the driver
 *  the screen edge's strength in the wind-up and in the run, and how fast it pulses (beats a second). */
export const CHARGED_SHOW = { column: 9, colW: 1, ring: 2.4, windEdge: 1, runEdge: .7, beat: 1.6, /** once the move is over its card stays this long, saying Done (s; a ring is over at once) */ after: 1.5 };
/** What the driver's own screen shows of its charged move (src/hud.ts): the family and move names, the family's colour, whether it is still
 *  winding up, how much of the wind-up or run is left (1 to 0) and the seconds left, the screen edge's strength now; null when none runs. */
export function chargedHud(g: Game): { fam: string; name: string; css: string; wind: boolean; done: boolean; left: number; secs: number; edge: number } | null {
  if (off(g) || !g.me) return null; const S = SS.get(g); if (!S) return null; const w = S.views.find(v => v.u === g.me && v.u.alive && g.time <= v.end + CHARGED_SHOW.after); if (!w) return null;
  const F = fam(w.u), wind = g.time < w.go, c = w.c, left = wind ? (w.go - g.time) / Math.max(.01, c.wind) : c.t && g.time < w.end ? (w.end - g.time) / c.t : 0, beat = .75 + .25 * Math.cos(g.pipe.time * Math.PI * 2 * CHARGED_SHOW.beat);
  return { fam: F.name, name: c.name, css: F.css, wind, done: !wind && g.time >= w.end, left: Math.max(0, Math.min(1, left)), secs: Math.max(0, wind ? w.go - g.time : w.end - g.time), edge: (wind ? CHARGED_SHOW.windEdge : g.time < w.end ? CHARGED_SHOW.runEdge * Math.max(.4, left) : CHARGED_SHOW.runEdge * Math.max(0, 1 - (g.time - w.end) / CHARGED_SHOW.after)) * beat };
}
/** Every frame on a screen that draws: the marks fade and grow, the charged moves' runs play. */
export function kitView(g: Game, dt: number) {
  if (off(g)) return; const S = SS.get(g), L = timers.get(g);
  if (L) for (let i = L.length - 1; i >= 0; i--) if (g.time >= L[i].at) { const f = L[i].f; L.splice(i, 1); f(); }
  if (!S) return;
  for (const k of S.marks) if (k.t > 0) { k.t -= dt; const f = 1 - k.t / k.life; if (k.follow) k.m.position.set(k.follow.pos.x, k.m.position.y, k.follow.pos.z); const s = Math.max(.05, k.s0 + k.grow * f); if (k.spin) k.m.scale.set(s, k.m.scale.y, s); else k.m.scale.setScalar(s); (k.m.material as THREE.MeshBasicMaterial).opacity = .75 * Math.min(1, k.t * 3); if (k.t <= 0) k.m.visible = false; }
  for (let i = S.views.length - 1; i >= 0; i--) { const w = S.views[i], c = w.c, u = w.u, col = fam(u).col; if (g.time < w.go) continue; if (!u.alive || g.time > w.end + CHARGED_SHOW.after + .1) { S.views.splice(i, 1); continue; }
    if (!w.done) { w.done = true; const v = g.vol(u.pos, KITSHOW.hear);
      if (c.kind === 'ring') { mark(g, RING, col, u.pos.x, .15, u.pos.z, 1, c.r, .6); sfx.boom(v); }
      else if (c.kind === 'guard' || c.kind === 'shield') { mark(g, DOME, col, u.pos.x, UNIT[u.kind].bodyY, u.pos.z, c.kind === 'guard' ? UNIT[u.kind].rad * 2.6 : c.r, 0, c.t, u, false); sfx.clang(v); }
      else if (c.kind === 'heal') { mark(g, RING, 0x9dff9a, u.pos.x, .12, u.pos.z, c.r, 0, c.t, u); sfx.blip(); }
      else if (c.kind === 'veil') { mark(g, DOME, col, u.pos.x, UNIT[u.kind].bodyY, u.pos.z, UNIT[u.kind].rad * 3, 2, .5); } }
    while ((c.kind === 'pulses' || c.kind === 'zap') && g.time >= w.next && w.next <= w.end + 1e-6) { w.next += c.every;
      if (c.kind === 'zap') { const o = g.units.filter(x => x.alive && x.team !== u.team && Math.hypot(x.pos.x - u.pos.x, x.pos.z - u.pos.z) < c.r).sort((a, b) => Math.hypot(a.pos.x - u.pos.x, a.pos.z - u.pos.z) - Math.hypot(b.pos.x - u.pos.x, b.pos.z - u.pos.z))[0]; if (o) mark(g, COL, col, o.pos.x, 1.5, o.pos.z, .5, 0, .2, null, false); continue; }
      const [x, z] = pulseAt(u, c, w.from, w.n++);
      // a wave round the body stays a ring on the ground; shells and spores landing ahead or below go off as a real blast (stage 15)
      if (c.at === 'self') { mark(g, RING, col, x, .12, z, .4, c.r, .4); if (Math.random() < .7) sfx.boom(g.vol(new THREE.Vector3(x, 0, z), 90) * .5); }
      else { pulseBurst(g, KIT[u.kind]?.side ?? 0, x, z, c.r); let R = KITSHOW.pulses.get(g); if (!R) KITSHOW.pulses.set(g, R = new Map()); const l = R.get(u.id) || []; if (w.n === 1) l.length = 0; l.push([x, z]); R.set(u.id, l); } }
  }
}

/** How a charged move's pulse goes off (stage 15): the grenade's blast drawn again (src/game.ts explode: fire and smoke, thrown chips, the
 *  inked flash, a scorch, a lamp flash and the bang), made from the show's own pool helpers (src/hitfx.ts) so it draws no seeded dice.
 *  `flash` and `scorch` are times the blast's radius, `chips` and `puffs` how many, `shake` how hard a blast at the camera shakes it. */
export const PULSE_FX = { flash: 1.1, scorch: 1.2, chips: 6, puffs: 5, shake: .45, hear: 120 };
/** One pulse going off at x, z with radius r, in the side's look: Ironhold fire and soot, Veyl light and crystal, Gloam acid. */
function pulseBurst(g: Game, side: number, x: number, z: number, r: number) {
  if (off(g)) return; const fx = g.fx, P = PULSE_FX, y = T.h(x, z), rr = (a: number, b: number) => a + Math.random() * (b - a);
  const hot = side === 2 ? M.gGlow : side === 1 ? M.cyan : M.fireD, body = side === 2 ? M.gS : side === 1 ? M.teal : M.fire, smoke = side === 2 ? M.gGlow : side === 1 ? M.indigoL : M.soot, chip = side === 2 ? M.gH : side === 1 ? M.crys : M.rock;
  const p = new THREE.Vector3(x, y + .6, z);
  for (let i = 0; i < P.puffs; i++) { const a = i / P.puffs * 6.283 + rr(-.3, .3), s = rr(1.2, 2.2); fx.puff(p, r * .5, body, Math.cos(a) * s, rr(1, 2), Math.sin(a) * s, .55); }
  for (let i = 0; i < 3; i++) fx.puff(p, r * .4, hot, rr(-1, 1), rr(1.4, 2.4), rr(-1, 1), .4);
  for (let i = 0; i < 4; i++) fx.puff(new THREE.Vector3(x + rr(-1, 1), y + 1.1, z + rr(-1, 1)), r * .55, smoke, rr(-.8, .8), rr(1.2, 2), rr(-.8, .8), 1.1);
  for (let i = 0; i < P.chips; i++) fx.bit(p, .26, chip, rr(-5, 5), rr(4, 8), rr(-5, 5), 1.2);
  fx.star(new THREE.Vector3(x, y + 1, z), r * P.flash * .5, side === 2 ? 3 : side === 1 ? 2 : 1, .16);
  if (side === 2) fx.splat(x, z, r * .5); else fx.decal(x, z, r * P.scorch, side === 1 ? 3 : 0, 30);
  flashLamp(x, y + 1.4, z, r * 4 + 8, side === 2 ? SICK : side === 1 ? TEAL : FIRE, .45);
  const v = g.vol(p, P.hear); g.shake = Math.max(g.shake, Math.min(1, g.vol(p)) * P.shake); g.vol(p, P.hear); sfx.boom(v * .8);
}

// ---------------------------------------------------------------- icons, drawn by hand
/** The drawings: each a list of strokes, each stroke points on a grid of 0 to 10. */
const SHAPES: Record<string, number[][][]> = {
  nade: [[[5, 2], [7, 3], [8, 5.5], [7, 8], [5, 9], [3, 8], [2, 5.5], [3, 3], [5, 2]], [[5, 2], [5, .8]], [[5, .8], [7.4, 1.4]]],
  shield: [[[5, 1], [8.6, 2.4], [8.2, 6], [5, 9.2], [1.8, 6], [1.4, 2.4], [5, 1]], [[5, 3], [5, 7.2]]],
  cross: [[[5, 1.5], [5, 8.5]], [[1.5, 5], [8.5, 5]]],
  bolt: [[[6, 1], [3, 5.4], [5.4, 5.4], [4, 9]], [[4, 9], [7.2, 4.4], [4.8, 4.4], [6, 1]]],
  eye: [[[1, 5], [3, 3], [5, 2.6], [7, 3], [9, 5], [7, 7], [5, 7.4], [3, 7], [1, 5]], [[5, 4], [6, 5], [5, 6], [4, 5], [5, 4]]],
  dash: [[[1.5, 2], [5, 5], [1.5, 8]], [[5, 2], [8.5, 5], [5, 8]]],
  ring: [[[5, 1.5], [8, 3], [8.5, 6], [6.5, 8.4], [3.5, 8.4], [1.5, 6], [2, 3], [5, 1.5]], [[5, 4.5], [5, 5.5]]],
  mine: [[[1.5, 7.5], [3, 4.5], [5, 3.8], [7, 4.5], [8.5, 7.5], [1.5, 7.5]], [[5, 3.8], [5, 1.6]], [[2.6, 3], [3.4, 4]], [[7.4, 3], [6.6, 4]]],
  blast: [[[5, .8], [6, 3.8], [9.2, 3.4], [6.8, 5.6], [8.4, 8.8], [5, 7], [1.6, 8.8], [3.2, 5.6], [.8, 3.4], [4, 3.8], [5, .8]]],
  target: [[[5, 2], [7.6, 3.4], [8, 6], [6.4, 7.8], [3.6, 7.8], [2, 6], [2.4, 3.4], [5, 2]], [[5, .5], [5, 3.5]], [[5, 6.5], [5, 9.5]], [[.5, 5], [3.5, 5]], [[6.5, 5], [9.5, 5]]],
  wing: [[[1, 7], [3, 3.5], [6, 2], [9, 2.4], [7, 4.6], [8.4, 5], [5.6, 6.6], [6.4, 7.2], [1, 7]]],
  drop: [[[5, 1.2], [7.6, 5.4], [7.6, 7], [6.2, 8.6], [3.8, 8.6], [2.4, 7], [2.4, 5.4], [5, 1.2]]],
  note: [[[4, 8], [4, 2], [8, 1.2], [8, 7]], [[4, 8], [2.6, 8.6], [1.8, 7.8], [2.6, 7], [4, 7.4]], [[8, 7], [6.6, 7.6], [5.8, 6.8], [6.6, 6], [8, 6.4]]],
  anchor: [[[5, 1.2], [5, 8.6]], [[3, 3], [7, 3]], [[1.6, 6], [3, 8.2], [5, 8.6], [7, 8.2], [8.4, 6]]],
  cloak: [[[5, 1.2], [8, 3.6], [8.6, 9], [5, 7.6], [1.4, 9], [2, 3.6], [5, 1.2]], [[3.6, 4.6], [6.4, 4.6]]],
  swap: [[[1.5, 3.5], [8, 3.5]], [[6, 1.6], [8, 3.5], [6, 5.4]], [[8.5, 6.5], [2, 6.5]], [[4, 4.6], [2, 6.5], [4, 8.4]]],
  dig: [[[5, 1], [5, 6.4]], [[2.8, 4.4], [5, 6.6], [7.2, 4.4]], [[1, 8.4], [9, 8.4]], [[2.4, 9.6], [7.6, 9.6]]],
  wall: [[[1, 2.5], [9, 2.5], [9, 8.5], [1, 8.5], [1, 2.5]], [[1, 5.5], [9, 5.5]], [[5, 2.5], [5, 5.5]], [[3, 5.5], [3, 8.5]], [[7, 5.5], [7, 8.5]]],
  clock: [[[5, 1.5], [8, 3], [8.5, 6], [6.5, 8.4], [3.5, 8.4], [1.5, 6], [2, 3], [5, 1.5]], [[5, 5], [5, 2.8]], [[5, 5], [6.8, 6]]],
  claw: [[[2, 1.5], [3.4, 5], [2.4, 8.6]], [[5, 1.2], [5.6, 5], [5, 8.8]], [[8, 1.5], [7, 5], [7.8, 8.6]]],
  spore: [[[5, 3.4], [6.6, 5], [5, 6.6], [3.4, 5], [5, 3.4]], [[2, 2], [2.6, 2.6]], [[8, 2], [7.4, 2.6]], [[2, 8], [2.6, 7.4]], [[8, 8], [7.4, 7.4]], [[5, .8], [5, 1.8]], [[5, 8.2], [5, 9.2]]],
  star: [[[5, .5], [6.3, 3.6], [9.6, 3.8], [7, 6], [8, 9.4], [5, 7.6], [2, 9.4], [3, 6], [.4, 3.8], [3.7, 3.6], [5, .5]]],
  hand: [[[2.6, 9], [2.6, 4.6], [3.6, 2], [3.6, 5]], [[3.6, 5], [5, 1.2], [5, 5]], [[5, 5], [6.4, 1.8], [6.4, 5.2]], [[6.4, 5.2], [7.8, 3.4], [7.6, 7], [6, 9]]],
  box: [[[1.5, 3], [8.5, 3], [8.5, 8.5], [1.5, 8.5], [1.5, 3]], [[1.5, 3], [3.5, 1], [10, 1], [8.5, 3]], [[5, 3], [5, 8.5]]],
};
/** Which drawing each ability gets: by its ability key, else by words in its name, else by what it does. */
const BY_AB: Record<string, string> = { overtime: 'clock', flak: 'swap', ground: 'swap', ghillie: 'cloak', tranq: 'target', pulse: 'cross', painkiller: 'cross', mine: 'mine', satchel: 'nade', kick: 'dash', anchor: 'anchor', lift: 'anchor', afterburn: 'dash', land: 'dig', takeoff: 'wing',
  cloak: 'cloak', stake: 'target', jam: 'bolt', foreclose: 'box', relocate: 'swap', rush: 'dash', skip: 'dash', step: 'dash', hum: 'ring', wall: 'wall', drain: 'drop', shatter: 'blast', settle: 'anchor', unfold: 'box', load: 'box', lift2: 'wing',
  burn: 'blast', reveal: 'eye', stone: 'note', gather: 'hand', hold: 'hand', lownote: 'note', dig: 'dig', ripen: 'spore', bile: 'drop', mend: 'cross', pod: 'spore', mind: 'eye', drink: 'drop', board: 'box', drop: 'box', root: 'anchor', doors: 'box', toll: 'ring', fling: 'spore', choke: 'spore', reel: 'hand', burst: 'blast',
  deep: 'blast', voice: 'note', join: 'hand', seed: 'spore', flare: 'star', shrill: 'note' };
const BY_NAME: [RegExp, string][] = [[/grenade|pack|chime|pod/i, 'nade'], [/stomp|whirl|fan|note|slam/i, 'blast'], [/dash|rush|skip|step/i, 'dash'], [/held/i, 'note'], [/rifle|gun|bolt|beam|pulse|cannon|shell|rocket|spout|carbine|pistol|quill|spit|lob|spine/i, 'target'], [/blade|bite|tusk|chew|snap|lunge|pounce|charge/i, 'claw'], [/aim|scope|focus|brace|kick|bash/i, 'eye'], [/drill|sing/i, 'bolt'], [/drop pup|send/i, 'spore']];
const BY_VERB: Record<Verb, string> = { guard: 'shield', mark: 'target', blast: 'nade', heal: 'cross', haste: 'dash', aid: 'cross', spot: 'eye', look: 'eye', boost: 'wing' };
export function iconName(s: Slot): string { if (s.kit) return BY_VERB[NEW[s.kit].verb]; if (s.ab && BY_AB[s.ab]) return BY_AB[s.ab]; for (const [re, n] of BY_NAME) if (re.test(s.name)) return n; return 'ring'; }
/** A small number from a name, for the hand's shake (no dice). */
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return () => { h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h >>> 0) % 1000) / 1000 - .5; }; }
const ICONS = new Map<string, string>();
/** The icon of one drawing in one colour, as a picture (made once and kept). Strokes swell in the middle and taper at the ends like the
 *  hand-lettering kit's pen (src/skins.ts), with a dark under-stroke so it reads on any ground. */
export function iconUrl(shape: string, col: string, size = 64): string {
  const k = shape + col + size; let u = ICONS.get(k); if (u) return u; if (typeof document === 'undefined') return '';
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const x = cv.getContext('2d')!, j = hash(k), s = size / 10.6, o = size * .03;
  for (const [ink, w] of [['#140d12', .19], [col, .1]] as [string, number][]) for (const st of SHAPES[shape] || SHAPES.ring) {
    const pts = st.map(([px, py]) => [(px + .3) * s + j() * size * .02, (py + .3) * s + j() * size * .02]);
    x.strokeStyle = ink; x.lineCap = 'round'; x.lineJoin = 'round';
    for (let i = 0; i < pts.length - 1; i++) { const t = (i + .5) / Math.max(1, pts.length - 1), sw = size * w * (.62 + .38 * Math.sin(Math.PI * Math.min(1, t * 1.1))); x.lineWidth = sw; x.beginPath(); x.moveTo(pts[i][0] + (ink === col ? 0 : o * .3), pts[i][1] + (ink === col ? 0 : o)); x.lineTo(pts[i + 1][0] + (ink === col ? 0 : o * .3), pts[i + 1][1] + (ink === col ? 0 : o)); x.stroke(); }
  }
  u = cv.toDataURL(); ICONS.set(k, u); return u;
}

// ---------------------------------------------------------------- the HUD row
/** The key text for whatever a body's drive code reads under `code` (a key stage 5 moved an ability to): with the Fixed keys the key of the
 *  slot that holds it, else the code's own key. */
export function slotLabel(kind: string, code: string): string {
  const r = KIT[kind]; if (r && fixedKeys()) for (const s of ['c', 'e', 'move'] as const) if (r[s].code === code) return keyText(fk(s === 'c' ? 'KeyC' : s === 'e' ? 'KeyE' : 'AltLeft'));
  return keyText(fk(code));
}
/** Abilities a body has that no slot of its kit row names (one a later stage or a test defines): they sit in the row after the slots and on
 *  the hold-C radial, so nothing a body can do is out of reach in first person. */
export function unslotted(kind: string): Slot[] {
  const r = KIT[kind]; if (!r) return []; const used = new Set<string>([r.main, r.second, r.c, r.e, r.move].map(s => s.ab || '').concat(r.extra || []));
  return abilitiesOf(kind).filter(a => !used.has(a.key)).map(a => ({ name: a.name, ab: a.key, was: a.hotkey }));
}
export interface RowCell { slot: 'c' | 'e' | 'move' | 'q' | 'x'; key: string; name: string; icon: string; wait: number; num: string; why: string; ready: boolean }
/** The key a slot shows: the Fixed key (as moved in Options), or in Classic the key the thing sat on before ('' when it has none there). */
function keyFor(kind: string, slot: 'c' | 'e' | 'move' | 'q', s: Slot | null): string {
  if (slot === 'q') return keyText(fk(chargeId()));
  if (fixedKeys()) return keyText(fk(slot === 'c' ? 'KeyC' : slot === 'e' ? 'KeyE' : 'AltLeft'));
  const w = s?.was || ''; void kind; return w ? keyText(fk(w)) : '';
}
/** A key as the HUD writes it, with the two mouse buttons as Click and Right click. */
const keyWords = (code: string) => code === 'Mouse0' ? 'Click' : code === 'Mouse2' || code === 'RMB' ? 'Right click' : keyText(fk(code));
/** An ability's old hotkey ('C', 'KeyC', 'Mouse2', 'RMB') as a key code. */
const codeOf = (hotkey: string) => hotkey === 'RMB' ? 'Mouse2' : hotkey.length === 1 ? 'Key' + hotkey : hotkey;
/** The key the kit row shows for one of a body's abilities (`key`: its key in src/core/ability.ts; `hotkey`: the key it had before), in the
 *  key set in use. Every prompt that names an ability's key reads it here, so the prompt and the row always name the same key: the slot's key
 *  when a slot holds it (Click and Right click for the two mouse slots), "hold C" in Fixed for one on the hold-C radial, else its old key (where stage 5 moved it, src/sides/table.ts MOVED). */
export function abilityKeyText(kind: string, key: string, hotkey: string): string {
  const r = KIT[kind];
  if (r) { if (r.main.ab === key) return 'Click'; if (r.second.ab === key) return 'Right click';
    for (const slot of ['c', 'e', 'move'] as const) if (r[slot].ab === key) return keyFor(kind, slot, r[slot]) || keyWords(codeOf(hotkey));
    if (fixedKeys()) return 'hold ' + keyText(fk('KeyC')); }
  return keyWords(shownKey(kind, codeOf(hotkey)));
}
/** The words under the ammo count for the driven body's own weapon, built from its kit row (src/kit.ts) for every body: the main slot's name
 *  (the body's weapon), then the right mouse slot with its name, and `rmbNow` (a few words on its state, such as a wait) after it. */
export function kitLine(kind: string, rmbNow = '', extra = ''): string {
  const r = KIT[kind]; if (!r) return '';
  return `${r.main.name}${extra} · <span class="k">RMB</span> ${r.second.name}${rmbNow ? ' ' + rmbNow : ''}`;
}
/** The weapon line of an Ironhold body holding its own gun: the kit's words, with what the Breacher's shield, the Gantry's salvo and the
 *  Rivet Pistol's mending add. */
export function ironLine(g: Game): string {
  const k = g.me?.kind || '';
  if (k === 'breacher') return kitLine(k, g.brace ? 'raised: click to bash' : '') + (g.payback > .3 ? ' · <b style="color:var(--yel)">Payback ' + Math.round(g.payback * 80) + '%</b>' : '');
  if (k === 'gantry') return kitLine(k, g.salvoCd > 0 ? Math.ceil(g.salvoCd) + 's' : 'ready');
  if (k === 'patch') return kitLine(k, '', ' · shoot friends to mend them');
  return kitLine(k);
}
/** The cells of the row for the driven body: ability one, ability two, the movement, the charged move. `cd` gives a key's wait now and its
 *  full wait; `why` says why a cast would be refused now ('' when it would go); `meter` is the charged move's fill. */
/** `codeWait`: the wait of a slot the body's own drive code runs (a grenade, the Veyl second move, the dash), by the key that code reads. */
export function kitRow(kind: string, cd: (key: string) => [number, number], why: (key: string) => string, meter: number, codeWait?: (code: string) => [number, number]): RowCell[] {
  const r = KIT[kind]; if (!r) return []; const out: RowCell[] = [], side = r.side;
  for (const slot of ['c', 'e', 'move'] as const) { const s = r[slot], key = keyFor(kind, slot, s); if (!key) continue; const ak = s.kit ? 'k_' + s.kit : s.ab || '', [w, full] = ak ? cd(ak) : s.code && codeWait ? codeWait(s.code) : [0, 0], y = ak ? why(ak) : '';
    out.push({ slot, key, name: s.name, icon: iconName(s), wait: full > 0 ? Math.min(1, w / full) : 0, num: w > 0 ? Math.ceil(w).toString() : y === 'energy' ? 'energy' : '', why: y, ready: !y && w <= 0 }); }
  for (const s of unslotted(kind)) { const ak = s.ab!, [w, full] = cd(ak), y = why(ak);
    out.push({ slot: 'x', key: fixedKeys() ? 'hold ' + keyText(fk('KeyC')) : keyText(fk(s.was.startsWith('Key') || s.was.startsWith('Mouse') ? s.was : 'Key' + s.was)), name: s.name, icon: iconName(s), wait: full > 0 ? Math.min(1, w / full) : 0, num: w > 0 ? Math.ceil(w).toString() : '', why: y, ready: !y && w <= 0 }); }
  const c = chargedOf(kind)!; out.push({ slot: 'q', key: keyFor(kind, 'q', null), name: c.name, icon: 'star', wait: 1 - meter, num: meter >= 1 ? '' : Math.floor(meter * 100) + '%', why: meter >= 1 ? '' : 'charging', ready: meter >= 1 });
  void side; return out;
}
/** The row's HTML. */
export function rowHtml(kind: string, cells: RowCell[], flash: boolean): string {
  const F = FAMILY[(KIT[kind]?.side ?? 0) as 0 | 1 | 2];
  return cells.map(c => { const q = c.slot === 'q', col = c.ready ? (q ? F.css : '#ffe27a') : '#a89aa0', px = q ? KITSHOW.iconQ : KITSHOW.icon;
    return `<div class="kc${q ? ' kq' : ''}${c.ready ? ' on' : ' off'}${q && c.ready && flash ? ' pulse' : ''}" data-slot="${c.slot}" title="${c.name}${c.why ? ' · ' + c.why : ''}" style="--cd:${c.wait.toFixed(2)}${q ? ';--fam:' + F.css : ''}">`
      + `<img alt="" src="${iconUrl(c.icon, col, 64)}" width="${px - 8}" height="${px - 8}"><span class="k">${c.key}</span>${c.num ? `<em>${c.num}</em>` : ''}<b>${c.name}${c.why && c.why !== 'charging' ? ` <i>${c.why}</i>` : ''}</b></div>`; }).join('');
}
/** The radial's HTML (hold C on a body with three or more abilities). */
export function radialHtml(items: Slot[], pick: number): string {
  return items.map((s, i) => { const a = i / items.length * Math.PI * 2, x = Math.sin(a) * 70, y = -Math.cos(a) * 70;
    return `<div class="kr${i === pick ? ' on' : ''}" style="transform:translate(${x.toFixed(0)}px,${y.toFixed(0)}px)"><img alt="" src="${iconUrl(iconName(s), i === pick ? '#ffe27a' : '#e8dcd0', 64)}" width="34" height="34"><b>${s.name}</b></div>`; }).join('');
}

// How the driven body moves on foot: speed that builds up and dies away over a few hundredths of a second, jump, crouch, slide, and a climb
// over low rocks. Only the body a person drives on the ground uses this (fliers keep their own keys, src/core/air.ts; bots walk with
// Game.moveTo), so it never changes a match nobody plays in. A jump lifts the body by Game.footY, which the camera, the eye the guns shoot
// from and the body's own hit shapes (Game.ray) all add on; the body's terrain height (pos.y) and its flying height (alt) are left alone, so
// bots, the net snapshot and the terrain's cliff check (terrain.ts block) never see it.
// Per-match state lives in a WeakMap keyed by the Game.
import { fixedKeys } from './keys';
import { KIT } from './kit';
import * as T from './terrain';
import { UNIT, type Unit } from './data';
import { abilitiesOf } from './core/ability';
import type { Game } from './game';
import { sfx } from './audio';
import { land } from './gunplay';
import { moveOf } from './sides/table';
import { ownStep } from './feel';
import { seatPace } from './seats';

/** Every dial for moving on foot. */
export const MOVE = {
  /** Jump: the height of the top of the jump (m), gravity (m/s²), and how much of the ground's steering is left in the air. */
  jump: 1.1, grav: 22, airCtl: .6,
  /** Seconds to reach full speed from a stand, and to stop from full speed. */
  accT: .08, decT: .08,
  /** Sprint is this times walking; strafing while sprinting keeps this much of it; aimed walking is this times walking. */
  sprint: 1.5, sprintSide: .9, ads: .55,
  /** Crouched: the eye is this much lower (a share of its height: 0.38 leaves 0.62), walking speed is this times as fast, and it takes this
   *  long (s) to get down or up. */
  crouchDrop: .38, crouchSp: .5, crouchT: .12,
  /** Slide (crouch while sprinting): how long (s), its starting speed as a multiple of sprint speed, the share of that it has left at the
   *  end, how fast it can be steered (rad/s), and the wait before the next (s). */
  slideT: .7, slideK: 1.5, slideEnd: .45, slideTurn: 1.2, slideCd: 1,
  /** Climb: the tallest thing that can be climbed over (m above the feet), how far ahead it is looked for (m), and how long it takes (s). */
  climbH: 1.2, climbReach: .9, climbT: .35,
};
/** How far a crouch lowers the eye and the body's hit shapes: their heights are multiplied by 1 - CROUCH_K. */
export const CROUCH_K = MOVE.crouchDrop;

interface State {
  /** Velocity along the ground (m/s) and up (m/s); in the air or not. */ vx: number; vz: number; vy: number; air: boolean;
  /** Slide time left, the wait before the next, its direction and starting speed. */ slideT: number; slideCd: number; sdx: number; sdz: number; sv: number;
  /** A climb under way: time gone, from and to, how high it lifts. */ climbT: number; x0: number; z0: number; x1: number; z1: number; ch: number;
  /** The body's speed as a share of its walking speed, for the spread. */ k: number;
  /** A leap under way (a pounce or a lunge, src/sides/drive.ts): the body keeps the speed it was thrown with until it lands. */ leap: boolean;
}
const STATE = new WeakMap<Game, State>();
const st = (g: Game) => { let s = STATE.get(g); if (!s) STATE.set(g, s = { vx: 0, vz: 0, vy: 0, air: false, slideT: 0, slideCd: 0, sdx: 0, sdz: 0, sv: 0, climbT: -1, x0: 0, z0: 0, x1: 0, z1: 0, ch: 0, k: 0, leap: false }); return s; };
/** A new body: standing, still, on the ground. */
export function resetMove(g: Game) { STATE.delete(g); g.footY = 0; g.crouchK = 0; }
/** The ground under the body dropped away (it walked off a perch or a wall top, or the piece broke, src/cover.ts): its feet are now `f` m
 *  over the ground and it falls from there under gravity, landing as from a jump. */
export function fallFrom(g: Game, f: number) { const s = st(g); g.footY = f; if (!s.air) { s.air = true; s.vy = 0; } }
/** Throws the driven body: `vx`, `vz` along the ground and `vy` up (m/s). It keeps that speed, with no steering, until it lands. */
export function leap(g: Game, vx: number, vz: number, vy: number) { const s = st(g); s.vx = vx; s.vz = vz; s.vy = vy; s.air = true; s.leap = true; s.slideT = 0; s.climbT = -1; }
/** True while a leap is in the air. */
export const leaping = (g: Game) => !!STATE.get(g)?.leap;
/** The driven body's speed over the ground as a share of its walking speed (0 standing still). */
export const moveK = (g: Game) => STATE.get(g)?.k ?? 0;
/** Is the body sliding, climbing or in the air (for tests and the HUD). */
export const moveState = (g: Game) => { const s = st(g); return { air: s.air, slide: s.slideT > 0, climb: s.climbT >= 0, vx: s.vx, vz: s.vz, vy: s.vy }; };
/** The crouch keys: Left Ctrl, and the mouse's side button as a second key. A body whose own ability is on Ctrl (a Gloam body's Dig In)
 *  crouches on the second key only. */
const ctrlFree = (kind: string) => (fixedKeys() && KIT[kind]?.move.ab === 'dig') || !abilitiesOf(kind).some(a => a.hotkey === 'ControlLeft');   // Fixed keys: digging is on Left Alt, so Ctrl crouches
export const crouchHeld = (K: Set<string>, kind = '') => (K.has('ControlLeft') && ctrlFree(kind)) || K.has('Mouse3');
const crouchHit = (P: Set<string>, kind: string) => (P.has('ControlLeft') && ctrlFree(kind)) || P.has('Mouse3');
/** Height of the eye above the feet for the driven body, with the crouch and the jump. */
export const eyeOf = (g: Game, u: Unit) => UNIT[u.kind].eye * (1 - CROUCH_K * g.crouchK) + g.footY;

/** A solid rock low enough to climb over, straight ahead of the body within reach, and a clear spot on its far side; or null. */
function climbable(g: Game, me: Unit, dx: number, dz: number) {
  const r = UNIT[me.kind].rad * .75, y = me.pos.y;
  for (const p of g.spires) {
    if (!p.alive || p.h - y > MOVE.climbH || p.h - y < .25) continue;
    const ox = p.x - me.pos.x, oz = p.z - me.pos.z, along = ox * dx + oz * dz, off = Math.abs(ox * dz - oz * dx);
    if (along < 0 || off > p.r * .8 || along - p.r - r > MOVE.climbReach) continue;
    // land on the far side, clear of the rock by a hand's width
    const far = along + p.r + r + .25, x1 = me.pos.x + dx * far, z1 = me.pos.z + dz * far;
    if (Math.abs(T.h(x1, z1) - y) > T.STEP) continue;
    if (g.spires.some(q => q !== p && q.alive && Math.hypot(q.x - x1, q.z - z1) < q.r + r)) continue;
    if (g.buildings.some(b => b.alive && !b.air && Math.abs(x1 - b.pos.x) < b.hx + r && Math.abs(z1 - b.pos.z) < b.hz + r)) continue;
    return { x1, z1, h: p.h - y + .15 };
  }
  return null;
}

/** One frame of the driven body on foot. `fx`, `fz` are the move keys (right and forward, -1 to 1), `sprint` whether the sprint key is
 *  being used, `aiming` whether the gun is up. Moves the body, keeps the bob going, and sets Game.footY and Game.crouchK. */
export function moveBody(g: Game, me: Unit, fx: number, fz: number, sprint: boolean, aiming: boolean, P: Set<string>, K: Set<string>, dt: number) {
  const s = st(g), M = MOVE, walk = me.speed * g.pace(me), sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), mv = moveOf(UNIT[me.kind].team, me.kind);   // the side's and kind's jump (src/sides/table.ts)
  s.slideCd = Math.max(0, s.slideCd - dt);
  // a climb carries the body over the rock and sets it down on the far side; nothing else moves it meanwhile
  if (s.climbT >= 0) {
    s.climbT += dt; const t = Math.min(1, s.climbT / M.climbT), e = t * t * (3 - 2 * t);
    me.pos.x = s.x0 + (s.x1 - s.x0) * e; me.pos.z = s.z0 + (s.z1 - s.z0) * e; g.footY = s.ch * Math.sin(Math.PI * t);
    if (t >= 1) { s.climbT = -1; g.footY = 0; s.vx = s.vz = 0; g.collide(me, me.pos.x, me.pos.z); land(g, 3); }
    me.moving = true; s.k = .5; return;
  }
  // crouch: held down, or kept down through a slide
  const wantDown = crouchHeld(K, me.kind) || s.slideT > 0;
  g.crouchK = Math.max(0, Math.min(1, g.crouchK + (wantDown ? 1 : -1) * dt / M.crouchT));
  const down = g.crouchK > .5;
  // the slide starts when crouch is pressed at a sprint on the ground
  if (crouchHit(P, me.kind) && sprint && !s.air && s.slideCd <= 0 && s.slideT <= 0) {
    const l = Math.hypot(s.vx, s.vz); s.sdx = l > .5 ? s.vx / l : sn; s.sdz = l > .5 ? s.vz / l : cs; s.sv = walk * M.sprint * M.slideK; s.slideT = M.slideT; sfx.dash(.5); ownStep(g, me, 4);   // the slide's scrape (src/feel.ts)
  }
  // jump, or climb over a low rock straight ahead when walking into it
  if (P.has('Space') && !s.air && !g.brace) {
    const c = K.has('KeyW') ? climbable(g, me, sn, cs) : null;
    if (c) { s.climbT = 0; s.x0 = me.pos.x; s.z0 = me.pos.z; s.x1 = c.x1; s.z1 = c.z1; s.ch = c.h; s.slideT = 0; ownStep(g, me, 5); me.moving = true; return; }
    s.vy = Math.sqrt(2 * M.grav * mv.jump); s.air = true; ownStep(g, me, 5);   // pushing off, in the side's own step (src/feel.ts)
    if (s.slideT > 0) { s.slideT = 0; s.slideCd = M.slideCd; }   // jumping out of a slide keeps its speed but ends it
  }
  // the velocity the keys ask for
  let tx = 0, tz = 0; const l = Math.hypot(fx, fz);
  if (l) { const sp = walk * (sprint && !down ? M.sprint * (fx ? M.sprintSide : 1) : aiming ? M.ads : 1) * (down ? M.crouchSp : 1) / l; tx = (sn * fz - cs * fx) * sp; tz = (cs * fz + sn * fx) * sp; }
  if (s.leap) { /* a leap keeps the speed it was thrown with */ }
  else if (s.slideT > 0) {
    // the slide: its own speed, dying away, steered a little toward where the body looks
    s.slideT -= dt; const u = 1 - Math.max(0, s.slideT) / M.slideT, v = s.sv * (1 - (1 - M.slideEnd) * u);
    const want = Math.atan2(sn, cs), have = Math.atan2(s.sdx, s.sdz); let d = want - have; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    const a = have + Math.max(-M.slideTurn * dt, Math.min(M.slideTurn * dt, d)); s.sdx = Math.sin(a); s.sdz = Math.cos(a); s.vx = s.sdx * v; s.vz = s.sdz * v;
    if (s.slideT <= 0) { s.slideT = 0; s.slideCd = M.slideCd; }
  } else {
    // speed builds up to what the keys ask for in accT seconds and dies away in decT; in the air only airCtl of that steering is left
    // a vehicle (src/seats.ts) takes its own time to get going and to stop, and stops faster when the keys ask for the other way (its brake)
    const sp0 = seatPace(me.kind, !!l && tx * s.vx + tz * s.vz < 0), aT = sp0 ? sp0.accT : M.accT, dT = sp0 ? sp0.decT : M.decT;
    const top = Math.max(walk, Math.hypot(tx, tz), Math.hypot(s.vx, s.vz)), rate = top / (l ? aT : dT) * (s.air ? mv.air : 1) * dt;
    const ex = tx - s.vx, ez = tz - s.vz, el = Math.hypot(ex, ez); if (el <= rate) { s.vx = tx; s.vz = tz; } else { s.vx += ex / el * rate; s.vz += ez / el * rate; }
  }
  // in the air: up and down under gravity, landing dips the view and the gun
  if (s.air) {
    // on the way down: a Veyl body holding Space floats down slowly; a heavy Gloam body drops faster (the side's MOVE row)
    const gr = M.grav * (s.vy < 0 && (mv.fall > 1 || K.has('Space')) ? mv.fall : 1);
    g.footY += s.vy * dt - .5 * gr * dt * dt; s.vy -= gr * dt;
    if (g.footY <= 0) { g.footY = 0; s.air = false; land(g, -s.vy); if (-s.vy > 2.5) ownStep(g, me, 3, Math.min(1.4, -s.vy / 7)); /* the landing's thud */ s.vy = 0; if (s.leap) { s.leap = false; s.vx *= .3; s.vz *= .3; } }
  }
  const sp = Math.hypot(s.vx, s.vz);
  if (sp > 1e-4) {
    const x0 = me.pos.x, z0 = me.pos.z; me.pos.x += s.vx * dt; me.pos.z += s.vz * dt; g.collide(me, me.pos.x, me.pos.z);
    // walking into something: keep only the speed that really moved the body
    const mx = (me.pos.x - x0) / dt, mz = (me.pos.z - z0) / dt, ml = Math.hypot(mx, mz); if (ml < sp - .05) { const k = ml / sp; s.vx *= k; s.vz *= k; }
  }
  s.k = Math.hypot(s.vx, s.vz) / Math.max(.1, walk); me.moving = s.k > .08;
  if (me.moving && !s.air && s.slideT <= 0) g.bob += dt * (sprint ? 13 : 9.5) * Math.min(1, s.k);
}

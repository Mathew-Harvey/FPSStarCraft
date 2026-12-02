// The camera from above, and holding the right button to steer (stage D of the command view design). For feel only: nothing here changes
// a match except the orders steering gives, which go through Command.issue the same as a right click.
//
//  - pan(): the arrow keys and the screen edge. The edge is a 6 px band that ramps up toward the very edge, the speed eases in and out over
//    .12 s, and Options has a speed for it (PREF.pan, .6 to 1.6).
//  - follow(): V follows the picked crew. The view eases at 4 a second to their middle, pushed 12% toward where their order is taking them.
//    Any pan, edge scroll, middle drag or jump key turns it off, and a chip by the picked block says it is on. Lifting out of a body offline
//    picks that body and follows it, so the first second from above is "my hero, from above".
//  - kick(): a blast in view pushes the camera a little and it settles in .25 s.
//  - steer(): right button held with bodies picked and no order waiting: the order is given again when the spot under the cursor has moved
//    more than 2 m, four times a second at most. Shift is not read while steering.
import * as THREE from 'three';
import type { Game } from '../game';
import type { Command } from '../command';
import { ck } from '../keys';
import { MAP } from '../data';
import { SW } from './switch';
import { PREF } from './prefs';
import { mark } from './orders';
import { rng } from './rng';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const TMP = new THREE.Vector3();

// ---------------------------------------------------------------- pan
const vel = [0, 0]; let edge: [number, number] | null = null, panned = false;
/** The way the screen edge is scrolling now, for the cursor (null when it is not). */
export const panDir = () => edge;
export function pan(g: Game, C: Command, dt: number) {
  const K = g.keys, W = g.hud.W, H = g.hud.H, band = 6;
  let ex = 0, ez = 0;
  // the edge: nothing 6 px in, full speed at the very edge
  if (C.cx < band) ex -= (band - C.cx) / band; if (C.cx > W - band) ex += (C.cx - (W - band)) / band;
  if (C.cy < band) ez -= (band - C.cy) / band; if (C.cy > H - band) ez += (C.cy - (H - band)) / band;
  ex = clamp(ex, -1, 1); ez = clamp(ez, -1, 1); edge = ex || ez ? [ex, ez] : null;
  let px = ex, pz = ez; if (K.has(ck('panL'))) px = -1; if (K.has(ck('panR'))) px = 1; if (K.has(ck('panU'))) pz = -1; if (K.has(ck('panD'))) pz = 1;
  const k = 1 - Math.exp(-dt / .12), sp = C.h * 1.9 * clamp(PREF.pan ?? 1, .6, 1.6);
  vel[0] += (px * sp - vel[0]) * k; vel[1] += (pz * sp - vel[1]) * k;
  if (Math.abs(vel[0]) < 1e-3 && !px) vel[0] = 0; if (Math.abs(vel[1]) < 1e-3 && !pz) vel[1] = 0;
  C.focus.x += vel[0] * dt; C.focus.z += vel[1] * dt;
  if (px || pz) panned = true;
}

// ---------------------------------------------------------------- follow
export const FOLLOW = { on: false };
let fx = NaN, fz = NaN, chip: HTMLElement | null = null, chipOn = false;
function showChip(on: boolean) {
  if (on === chipOn || typeof document === 'undefined') return; chipOn = on;
  if (!chip) {
    chip = document.createElement('div'); chip.className = 'td-follow'; chip.innerHTML = '<span class="k">V</span> Following';
    const s = document.createElement('style'); s.textContent = `.td-follow{position:absolute;left:24px;bottom:158px;z-index:3;display:none;align-items:center;gap:6px;height:28px;padding:0 10px 0 4px;background:rgba(14,13,20,.9);border:2px solid var(--ink);border-radius:5px;box-shadow:inset 0 0 0 2px var(--cyan),2px 2px 0 var(--ink);font-family:var(--display);font-size:15px;text-transform:uppercase;color:var(--paper);pointer-events:none}
.td-follow.on{display:flex}.td-follow .k{font-size:12px;padding:0 4px;border-width:2px;box-shadow:none;background:var(--yel);color:var(--ink);border:2px solid var(--ink);border-radius:3px}`; document.head.appendChild(s);
    (document.getElementById('cmdUI') || document.body).appendChild(chip);
  }
  chip.classList.toggle('on', on); const k = ck('follow').replace(/^Key|^Digit/, ''); const kk = chip.querySelector('.k'); if (kk && kk.textContent !== k) kk.textContent = k;
}
/** Once a frame from above, after the input. `wheel` is the frame's wheel, which may move the view by itself without stopping the follow. */
export function follow(g: Game, C: Command, dt: number, P: Set<string>, wheel: number) {
  if (!C.on || C.map || !SW.follow) { showChip(false); if (!C.on) FOLLOW.on = false; fx = NaN; return; }
  if (P.has(ck('follow'))) { P.delete(ck('follow')); FOLLOW.on = !FOLLOW.on && C.sel.size > 0; }
  // anything else moving the view turns it off: a pan, the middle button, a jump key or a click on the round map
  const moved = !isNaN(fx) && (Math.abs(C.focus.x - fx) > .02 || Math.abs(C.focus.z - fz) > .02);
  if (FOLLOW.on && (panned || g.mmb || (moved && !wheel) || !C.sel.size)) FOLLOW.on = false;
  panned = false;
  if (FOLLOW.on) {
    let x = 0, z = 0, tx = 0, tz = 0, nt = 0; for (const u of C.sel) { x += u.pos.x; z += u.pos.z; const s = C.cur.get(u); if (s) { const [a, b] = s.k === 'a' ? C.where(s) : [s.x, s.z]; tx += a; tz += b; nt++; } }
    const n = C.sel.size; x /= n; z /= n; if (nt) { x += (tx / nt - x) * .12; z += (tz / nt - z) * .12; }
    const k = 1 - Math.exp(-4 * dt); C.focus.x += (x - C.focus.x) * k; C.focus.z += (z - C.focus.z) * k;
    const [ox, oz] = MAP.mid!, dx = C.focus.x - ox, dz = C.focus.z - oz, d = Math.hypot(dx, dz), lim = MAP.rad! * 1.025; if (d > lim) { C.focus.x = ox + dx / d * lim; C.focus.z = oz + dz / d * lim; }
  }
  fx = C.focus.x; fz = C.focus.z;
  showChip(FOLLOW.on);
}
/** End of Command.lift(): offline, the body just left is picked and followed. */
export function lifted(g: Game, C: Command) {
  const me = g.me; if (!SW.follow || g.net || !me || !me.alive || C.zt >= .9 || !C.mine(me)) return;
  C.sel.add(me); FOLLOW.on = true; fx = NaN;
}

// ---------------------------------------------------------------- kick
let kickA = 0, kickT = 1, kx = 0, kz = 0, lastT = -1;
/** A blast at x, z of this strength (about 1 for a grenade) pushes the camera, if it is in view. Called by juice.ts. */
export function bump(g: Game, C: Command, x: number, z: number, strength: number) {
  if (!SW.kick || !C.on || C.map) return;
  const s = [0, 0]; if (!C.screen(x, 0, z, s) || s[0] < -50 || s[0] > g.hud.W + 50 || s[1] < -50 || s[1] > g.hud.H + 50) return;
  const a = clamp(strength, 0, 1.5) * .35 * (C.h / 16); if (a < kickA * (1 - kickT / .25)) return;
  const r = rng(); kickA = a; kickT = 0; const ang = r() * Math.PI * 2; kx = Math.cos(ang); kz = Math.sin(ang);
}
/** Command.view(), before the camera is moved there: adds what is left of the kick to where it is going. */
export function kick(g: Game, C: Command, pos: THREE.Vector3) {
  const t = g.pipe.time, dt = lastT < 0 ? 0 : clamp(t - lastT, 0, .1); lastT = t;
  if (kickT >= .25 || !kickA) return; kickT += dt; const e = Math.max(0, 1 - kickT / .25), k = kickA * e * e * Math.cos(kickT * 40);
  // mostly a push down the line of sight, a little to one side
  TMP.copy(C.focus).sub(pos).normalize(); pos.addScaledVector(TMP, k * 2.2); pos.x += kx * k * .5; pos.z += kz * k * .5;
}

// ---------------------------------------------------------------- hold to steer
let armed = false, sx = 0, sz = 0, sT = 0;
/** Inside Command.input(), just before a right click on the ground is read (P still holds this frame's press). */
export function steer(g: Game, C: Command, dt: number, P: Set<string>) {
  if (!SW.steer) return; sT -= dt;
  if (P.has('Mouse2')) { armed = C.sel.size > 0; sT = .25; if (C.ground(C.cx, C.cy, TMP)) { sx = TMP.x; sz = TMP.z; } return; }
  if (!g.rmb || !armed || !C.sel.size || C.aim || C.map) { armed = false; return; }
  if (sT > 0 || !C.ground(C.cx, C.cy, TMP) || Math.hypot(TMP.x - sx, TMP.z - sz) < 2) return;
  sT = .25; sx = TMP.x; sz = TMP.z;
  C.issue({ k: 'm', x: sx, z: sz, id: 0, n: C.sel.size, t: 0 }, false);
  mark(g, C, 'steer', sx, sz);
}
/** True while the right button is steering (the cursor and the bench read it). */
export const steering = () => armed;

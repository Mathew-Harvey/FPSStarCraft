// How the first person view sits for bodies that are not a soldier's height (stage 9b): the camera of a low body is raised and its field of
// view widened, its view model pulled down and out to the sides so the middle of the screen is clear; a tall body looks a little down by
// default and sees where the crosshair meets the ground. The Breacher's shield is drawn smaller at rest.
// Show only, and only for the body a person drives: the shot still leaves from the body's real eye (Game.updatePlayer), its hit shapes are
// where they were, and nothing here runs on the match server or in a headless run (g.evq set, g.noRender, or no DOM). No dice are thrown.
import * as THREE from 'three';
import type { Game } from './game';
import { UNIT } from './data';
import { seatHum, seatCue } from './audio';

const off = (g: Game) => !!g.evq || g.noRender || typeof window === 'undefined';

// ---------------------------------------------------------------- low and tall bodies
/** A body whose eye is under `under` metres is low: its drawn camera is raised to at least `eye` metres over its feet and its field of view
 *  is `fov` degrees (across the screen) wider. A body whose eye is over `over` metres is tall: it starts looking `pitch` radians down, and a
 *  faint ring shows where the crosshair meets the ground, out to `cue` metres. */
export const BODY_CAM = { under: 1.0, eye: .95, fov: 6, over: 3, pitch: -.07, cue: 40 };
/** True for a low body (eye under BODY_CAM.under). */
export const isLow = (kind: string) => (UNIT[kind as keyof typeof UNIT]?.eye ?? 2) < BODY_CAM.under && !UNIT[kind as keyof typeof UNIT]?.air;
/** True for a tall body (eye over BODY_CAM.over). */
export const isTall = (kind: string) => (UNIT[kind as keyof typeof UNIT]?.eye ?? 0) > BODY_CAM.over;
/** Metres the drawn camera sits above the body's real eye (0 for most bodies). The shot does not move with it. */
export const camLift = (kind: string) => isLow(kind) ? Math.max(0, BODY_CAM.eye - UNIT[kind as keyof typeof UNIT].eye) : 0;
/** Degrees (across the screen) added to the body's field of view: a low body's, or a seat's own (SEAT below). */
export const fovAdd = (kind: string) => isLow(kind) ? BODY_CAM.fov : SEAT[kind]?.fov || 0;
/** The pitch a newly driven body starts at (radians; below 0 looks down). */
export const startPitch = (kind: string) => isTall(kind) ? BODY_CAM.pitch : 0;

// ---------------------------------------------------------------- the view model's fit
/** How each view model is moved after its body's own view has posed it, so it stays out of the middle of the screen. Metres in front of the
 *  camera (x right, y up, z toward the eye). `y` lowers the whole view model; `x` pulls its two jaws or arms (children named L and R) apart;
 *  `mid` lowers everything else on it (the pieces between the jaws: a quill rack, a sac, a snout) and `midZ` pushes them away from the eye;
 *  `dx` moves the whole view model sideways (right is up from 0); `s` scales it about its own centre. `ads` is how much of the fit is kept while aiming or braced (0: none of it, the
 *  view model comes back up to where its body's view put it). Gloam rows are keyed by kind; the Breacher's shield by 'shield'. */
export interface Fit { y?: number; dx?: number; x?: number; mid?: number; midZ?: number; s?: number; ads?: number }
export const VM_FIT: Record<string, Fit> = {
  // the fliers' bladder (or the Hooksail's sails and tail line) along the top of the view: lifted out of the way
  bloater: { mid: -.3 }, sower: { mid: -.3 }, drifter: { mid: -.3 }, hooksail: { mid: -.3 },
  // the Husk's dry pod lip overhead; the Mulcher's tusks and the Shellback's jaw plates, wider apart and lower
  husk: { mid: -.2 }, mulcher: { x: .06, y: .03 }, shellback: { y: .05, x: .04 },
  // the Quillback's snout and the Grazer's sacs down the middle, lower; the Seeder's sling arm and the Gnatwing's wing edges, higher
  quillback: { mid: .06, y: .03, x: .03 }, grazer: { y: .05, x: .04 }, seeder: { mid: -.06 }, gnatwing: { mid: -.05 },
  // the Breacher: the shield smaller and down at the bottom left, the scattergun lower and further right; both come back up when braced
  shield: { y: .16, s: .8, dx: -.03, ads: 0 }, scatter: { y: .14, dx: .08, s: .85, ads: 0 },
};
const FIT0 = new WeakMap<THREE.Object3D, THREE.Vector3>();
/** Where a child sat before any fit, kept once. */
const base = (o: THREE.Object3D) => { let p = FIT0.get(o); if (!p) FIT0.set(o, p = o.position.clone()); return p; };
function applyFit(v: THREE.Object3D, f: Fit, k: number) {
  if (f.y) v.position.y -= f.y * k; if (f.dx) v.position.x += f.dx * k;
  if (f.s && f.s !== 1) { const s0 = v.userData.fitS0 ??= v.scale.x; v.scale.setScalar(s0 * (1 + (f.s - 1) * k)); }
  if (!f.x && !f.mid && !f.midZ) return;   // only the Gloam rows move the pieces on the view model; a gun's own view moves its parts
  for (const c of v.children) {
    if (c.userData.kit) continue; const p0 = base(c);
    if (c.name === 'L' || c.name === 'R') c.position.set(p0.x + (c.name === 'L' ? -1 : 1) * (f.x || 0) * k, p0.y, p0.z);
    else if (c.name !== 'flash') c.position.set(p0.x, p0.y - (f.mid || 0) * k, p0.z - (f.midZ || 0) * k);
  }
}
/** After the body's own view has posed its view model: the fit above. Called from Game.render's view-model block, before the side's own
 *  motion (src/sides/show.ts sideView), so the pieces that follow the view model follow the fitted one. */
export function fitView(g: Game) {
  if (off(g)) return; const me = g.me; if (!me) return; const vm = g.vm;
  const gv = vm['g_' + me.kind]; if (gv?.visible) { const f = VM_FIT[me.kind]; if (f) applyFit(gv, f, 1 - (1 - (f.ads ?? 1)) * g.ads); }
  if (me.kind === 'breacher' && vm.shield?.visible) { const f = VM_FIT.shield; if (f) applyFit(vm.shield, f, 1 - (1 - (f.ads ?? 0)) * g.ads); }
  if (me.kind === 'breacher' && vm.scatter?.visible) { const f = VM_FIT.scatter; if (f) applyFit(vm.scatter, f, 1 - (1 - (f.ads ?? 0)) * g.ads); }
}


// ---------------------------------------------------------------- seats (vehicles and fliers)
/** One seat: how a vehicle or flier feels from inside. Angles in radians unless named.
 *  frame: the frame piece at the screen's edges (built the first time it is needed, in the side's style): 'struts' (Ironhold ground: two
 *    bolted struts at the bottom corners), 'cowl' (Ironhold air: the canopy's frame, see canopy() below),
 *    'lens' (Veyl: thin crystal ribs in the four corners), 'membrane' (Gloam: veined skin edges in the bottom corners).
 *  lift: metres added to the drawn camera's height. fov: degrees added across the screen. lean: roll per radian a second of turning (and the
 *    most it rolls is `leanMax`); surge: pitch per m/s² of speeding up (nose up) or braking (nose down). bob: a flier's hover bob (m) and its
 *    speed (`bobF`, cycles a second). climb: a flier's view pitch per m/s of climbing (diving pitches it down), at most `climbMax`.
 *  turn: the most the view turns a second (radians; 0 = as fast as the mouse). accT / decT: seconds to reach top speed and to stop (the top
 *    speed itself is the body's own, never changed). brake: how much faster it stops when the keys ask for the other way.
 *  hum: the engine sound's kind and its base pitch (Hz). */
export interface Seat { frame: 'struts' | 'cowl' | 'lens' | 'membrane'; lift: number; fov: number; lean: number; leanMax: number; surge: number; bob: number; bobF: number; climb: number; climbMax: number; turn: number; accT: number; decT: number; brake: number; hum: 'engine' | 'hover' | 'wing'; hz: number }
const ground = (o: Partial<Seat>): Seat => ({ frame: 'struts', lift: 0, fov: 0, lean: .025, leanMax: .05, surge: .004, bob: 0, bobF: 0, climb: 0, climbMax: 0, turn: 0, accT: .3, decT: .35, brake: 2.2, hum: 'engine', hz: 55, ...o });
const air = (side: 0 | 1 | 2, o: Partial<Seat>): Seat => ({ frame: side === 0 ? 'cowl' : side === 1 ? 'lens' : 'membrane', lift: 0, fov: 0, lean: .05, leanMax: .1, surge: .003, bob: .05, bobF: .5, climb: .012, climbMax: .07, turn: 0, accT: .35, decT: .45, brake: 1.8, hum: side === 2 ? 'wing' : 'hover', hz: side === 1 ? 90 : 70, ...o });
export const SEAT: Record<string, Seat> = {
  // Ironhold on the ground: the bike leans hard and gets going at once; the walkers and the Gantry sway and turn slowly
  dustbike: ground({ lean: .06, leanMax: .12, surge: .008, accT: .2, decT: .3, fov: 4, hz: 80 }),
  piledriver: ground({ lift: .1, lean: .015, leanMax: .03, accT: .5, decT: .5, turn: 2.6, hz: 40 }),
  gantry: ground({ lean: .012, leanMax: .03, surge: .006, accT: .45, decT: .5, turn: 3, hz: 42 }),
  gantryflak: ground({ lean: .012, leanMax: .03, surge: .006, accT: .45, decT: .5, turn: 3, hz: 44 }),
  flakwalker: ground({ lean: .02, leanMax: .04, accT: .35, decT: .4, hz: 50 }),
  hauldrone: ground({ lean: .03, leanMax: .06, accT: .25, decT: .3, hum: 'hover', hz: 75, bob: .02, bobF: .8 }),
  // Ironhold in the air: the kite and the gadfly are nimble; the hopper and surveyor drift; the claim barge is a slow, heavy deck
  hopper: air(0, { lift: .1, accT: .5, decT: .6, lean: .04, bob: .06 }), flakkite: air(0, { accT: .25, decT: .3, lean: .08, leanMax: .14, fov: 4, hz: 85 }),
  gadfly: air(0, { accT: .3, decT: .35, lean: .06, hz: 95 }), surveyor: air(0, { accT: .55, decT: .6, lean: .03, bob: .08, bobF: .35 }),
  claimbarge: air(0, { lift: .3, accT: .9, decT: 1, lean: .015, leanMax: .03, bob: .1, bobF: .25, turn: 1.8, climb: .006, climbMax: .04, hz: 38 }),
  // the Veyl fliers glide: little lean, a slow sway, and they hang in the air when they stop
  listener: air(1, { accT: .3, decT: .5, lean: .03, bobF: .4 }), ferry: air(1, { accT: .55, decT: .7, lean: .02, bob: .07, bobF: .3 }),
  swift: air(1, { accT: .18, decT: .3, lean: .07, leanMax: .13, fov: 4, hz: 120 }), prism: air(1, { accT: .45, decT: .55, lean: .025 }),
  omen: air(1, { accT: .3, decT: .4, lean: .05 }), lyre: air(1, { lift: .2, accT: .7, decT: .8, lean: .015, bob: .09, bobF: .25, turn: 2.4, hz: 60 }),
  shard: air(1, { accT: .12, decT: .2, lean: .09, leanMax: .16, bob: .03, bobF: 1.1, fov: 6, hz: 150 }), cantus: air(1, { lift: .3, accT: .8, decT: .9, lean: .012, bob: .08, bobF: .2, turn: 2, hz: 50 }),
  // the Gloam fliers bob as they beat or float: the gnatwing flits, the sacs wallow
  gnatwing: air(2, { accT: .15, decT: .25, lean: .08, leanMax: .14, bob: .04, bobF: 1.4, fov: 4, hz: 160 }), bloater: air(2, { lift: .15, accT: .6, decT: .7, lean: .03, bob: .09, bobF: .3, hum: 'hover', hz: 45 }),
  sower: air(2, { accT: .7, decT: .8, lean: .025, bob: .1, bobF: .25, hum: 'hover', hz: 40 }), hooksail: air(2, { accT: .35, decT: .45, lean: .07, bob: .05, bobF: .6, hz: 110 }),
  drifter: air(2, { lift: .2, accT: .9, decT: 1.1, lean: .02, bob: .12, bobF: .2, hum: 'hover', hz: 36 }), lookoutsac: air(2, { accT: .8, decT: .9, lean: .02, bob: .1, bobF: .22, hum: 'hover', hz: 42 }),
};
/** The seat of a kind, or null for a body on foot. */
export const seatOf = (kind: string): Seat | null => SEAT[kind] || null;

interface SeatState { vx: number; vz: number; ax: number; az: number; px: number; pz: number; fwd: number; turnV: number; lean: number; nod: number; climbV: number; pitchV: number; alt: number; yaw: number; kind: string; frame: THREE.Group | null; mark: THREE.Group | null; braking: number }
const SEATS = new WeakMap<Game, SeatState>();
const seatSt = (g: Game) => { let s = SEATS.get(g); if (!s) SEATS.set(g, s = { vx: 0, vz: 0, ax: 0, az: 0, px: 0, pz: 0, fwd: 0, turnV: 0, lean: 0, nod: 0, climbV: 0, pitchV: 0, alt: 0, yaw: g.yaw, kind: '', frame: null, mark: null, braking: 0 }); return s; };

/** The mouse's turn this frame for the driven body, held to the seat's turn rate (a heavy vehicle swings round slowly). Driven only. */
export function turnCap(g: Game, d: number, dt: number) { const me = g.me, s = me ? SEAT[me.kind] : null; if (!s || !s.turn || dt <= 0) return d; const m = s.turn * dt; return Math.max(-m, Math.min(m, d)); }
/** How fast a vehicle on the ground gets up to speed and stops (src/moveplay.ts reads these over its own MOVE dials); `against` is true when
 *  the keys ask for the other way from where it is going (the brake). Null for a body on foot. */
export function seatPace(kind: string, against: boolean): { accT: number; decT: number } | null { const s = SEAT[kind]; if (!s || UNIT[kind as keyof typeof UNIT]?.air) return null; return { accT: against ? s.decT / s.brake : s.accT, decT: s.decT }; }
/** A flier the player drives, moved along the ground plane by the keys: speed that builds over the seat's accT and dies over its decT, up to
 *  the same top speed it always had (its speed, x 1.5 sprinting, x 0.55 aimed). Driven only; Game.updatePlayer calls it. */
export function flyMove(g: Game, me: { pos: THREE.Vector3; speed: number; moving: boolean; kind: string }, fx: number, fz: number, sprint: boolean, aiming: boolean, dt: number) {
  const st = seatSt(g), s = SEAT[me.kind], sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), l = Math.hypot(fx, fz), top = me.speed * g.pace(me as any) * (sprint ? 1.5 : aiming ? .55 : 1);
  let tx = 0, tz = 0; if (l) { tx = (sn * fz - cs * fx) / l * top; tz = (cs * fz + sn * fx) / l * top; }
  if (!s) { st.vx = tx; st.vz = tz; } else {
    const against = l > 0 && tx * st.vx + tz * st.vz < 0, T = l ? (against ? s.decT / s.brake : s.accT) : s.decT, rate = Math.max(top, Math.hypot(st.vx, st.vz)) / Math.max(.01, T) * dt;
    const ex = tx - st.vx, ez = tz - st.vz, el = Math.hypot(ex, ez); if (el <= rate) { st.vx = tx; st.vz = tz; } else { st.vx += ex / el * rate; st.vz += ez / el * rate; }
    st.braking = against ? 1 : Math.max(0, st.braking - dt * 4);
  }
  const v = Math.hypot(st.vx, st.vz); if (v < 1e-3) { st.vx = st.vz = 0; return; }
  me.pos.x += st.vx * dt; me.pos.z += st.vz * dt; me.moving = true; g.bob += dt * (sprint ? 13 : 9.5) * Math.min(1, v / Math.max(.1, me.speed)); g.collide(me as any, me.pos.x, me.pos.z);
}
/** A new body: the seat's motion starts at rest. */
export function resetSeat(g: Game) { const s = SEATS.get(g); if (s) { s.vx = s.vz = s.ax = s.az = s.turnV = s.lean = s.nod = s.climbV = s.pitchV = 0; s.kind = ''; } }

/** Called by the camera block once the first person camera is placed (after the body's own view): a seat's lean into turns and on speeding
 *  up, its hover bob, a flier's pitch with its climb and dive, the frame piece at the screen's edges, the height mark under 6 m, the hum. */
export function seatCam(g: Game, cam: THREE.PerspectiveCamera, dt: number) {
  if (off(g)) return; const me = g.me, s = me && me.alive ? SEAT[me.kind] : null, st = seatSt(g); tallCue(g);
  if (!s || !me || g.cmd.on || g.tab) { if (st.frame) st.frame.visible = false; if (st.mark) st.mark.visible = false; if (st.kind) { seatSound(g, null, 0); st.kind = ''; } return; }
  if (st.kind !== me.kind && st.kind !== me.kind + ':') { st.kind = me.kind; st.yaw = g.yaw; st.alt = me.alt || 0; st.lean = st.nod = st.climbV = st.pitchV = 0; }
  const h = Math.max(1e-3, Math.min(dt, .1));
  // how fast it turns, speeds up and climbs, eased so a frame's jitter does not shake the view
  let dy = g.yaw - st.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; st.yaw = g.yaw; st.turnV += (dy / h - st.turnV) * Math.min(1, h * 8);
  if (st.kind !== me.kind + ':') { st.kind = me.kind + ':'; st.px = me.pos.x; st.pz = me.pos.z; st.fwd = 0; }
  const vx = me.air ? st.vx : (me.pos.x - st.px) / h, vz = me.air ? st.vz : (me.pos.z - st.pz) / h; st.px = me.pos.x; st.pz = me.pos.z;
  const fwd = vx * Math.sin(g.yaw) + vz * Math.cos(g.yaw), acc = (fwd - st.fwd) / h; st.fwd = fwd;
  const alt = me.alt || 0, climb = (alt - st.alt) / h; st.alt = alt; st.climbV += (climb - st.climbV) * Math.min(1, h * 6);
  st.lean += (Math.max(-s.leanMax, Math.min(s.leanMax, -st.turnV * s.lean)) - st.lean) * Math.min(1, h * 6);
  st.nod += (Math.max(-.05, Math.min(.05, acc * s.surge)) - st.nod) * Math.min(1, h * 5);
  st.pitchV += (Math.max(-s.climbMax, Math.min(s.climbMax, st.climbV * s.climb)) - st.pitchV) * Math.min(1, h * 5);
  cam.position.y += s.lift + (s.bob ? Math.sin(g.time * Math.PI * 2 * s.bobF) * s.bob : 0);
  cam.rotation.z += st.lean; cam.rotation.x += st.nod + st.pitchV;
  seatFrame(g, me.kind, s, cam); heightMark(g, me, cam);
  seatSound(g, s, Math.hypot(vx, vz) / Math.max(.5, me.speed));
}
/** A tall body: a faint ring on the ground where the crosshair meets it, out to BODY_CAM.cue metres, drawn the same size on screen at any
 *  distance, so a body that looks down from 4 to 6 m up can judge how far off the ground under its aim is. */
const CUE = new WeakMap<Game, THREE.Mesh>();
function tallCue(g: Game) {
  const me = g.me, on = !!me && me.alive && isTall(me.kind) && !g.cmd.on && !g.tab; let m = CUE.get(g);
  if (!on) { if (m) m.visible = false; return; }
  const p = new THREE.Vector3(); if (!g.groundPoint(p, BODY_CAM.cue)) { if (m) m.visible = false; return; }
  if (!m) { const geo = new THREE.RingGeometry(.8, 1, 28); geo.rotateX(-Math.PI / 2); m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .3, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 6; g.scene.add(m); CUE.set(g, m); }
  const d = p.distanceTo(g.cam.position); p.y = Math.max(p.y, 0); m.position.set(p.x, p.y + .05, p.z); m.scale.setScalar(Math.max(.3, d * .025)); m.visible = true; (m.material as THREE.MeshBasicMaterial).opacity = .32 * Math.min(1, (BODY_CAM.cue - d) / 8);
}
/** The seat's angles now (for tests and pictures): roll, nose (speeding up), the climb's pitch. */
export const seatTilt = (g: Game) => { const s = SEATS.get(g); return s ? { lean: s.lean, nod: s.nod, climb: s.pitchV } : { lean: 0, nod: 0, climb: 0 }; };
/** The hum: one loop that follows the seat's speed (src/audio.ts seatHum), faded out on foot; a scrape or a puff when it brakes. */
function seatSound(g: Game, s: Seat | null, k: number) { seatHum(s ? s.hum : 'none', k, s?.hz, g.time); const st = seatSt(g); if (s && st.braking >= 1 && !st.ax) { st.ax = 1; seatCue(s.hum === 'engine' ? 'brake' : 'lift', .7); } else if (st.braking < .5) st.ax = 0; }

// the frame pieces, one per seat style, made the first time they are needed and hung on the camera (camera metres: x right, y up, -z ahead)
const FRAME_MATS: Record<string, THREE.Material[]> = {};
function frameMats(style: Seat['frame']) {
  // unlit colours: the frame is drawn in the view model's pass, which has no lamps of its own (a lit material came out black)
  return FRAME_MATS[style] ||= style === 'struts' || style === 'cowl' ? [new THREE.MeshBasicMaterial({ color: 0x55504a }), new THREE.MeshBasicMaterial({ color: 0xc8923a })]
    : style === 'lens' ? [new THREE.MeshBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: .55, depthWrite: false }), new THREE.MeshBasicMaterial({ color: 0x3fe0d0 })]
    : [new THREE.MeshBasicMaterial({ color: 0x56692a }), new THREE.MeshBasicMaterial({ color: 0xb8f04a })];
}
function buildFrame(style: Seat['frame']): THREE.Group {
  const g = new THREE.Group(), [a, b] = frameMats(style), z = -.5, box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, rz = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.z = rz; g.add(o); return o; };
  for (const sx of [-1, 1]) {
    if (style === 'struts') { box(.04, .3, .03, a, sx * .43, -.3, sx * .5); box(.025, .025, .035, b, sx * .4, -.22); box(.025, .025, .035, b, sx * .47, -.36); }
    else if (style === 'cowl') { if (sx > 0) canopy(g, z); }
    else if (style === 'lens') { box(.012, .26, .012, a, sx * .45, .2, -sx * .5); box(.012, .26, .012, a, sx * .45, -.22, sx * .5); box(.02, .02, .02, b, sx * .41, .28, 0); }
    else { const c = new THREE.Mesh(new THREE.CircleGeometry(.15, 10, sx < 0 ? 0 : Math.PI / 2, Math.PI / 2), a); c.position.set(sx * .6, -.337, z); g.add(c);   /* a quarter of skin reaching in from each bottom corner (up and right on the left, up and left on the right) */
      for (let i = 0; i < 3; i++) box(.006, .1 + i * .03, .006, b, sx * (.38 + i * .03), -.27 - i * .015, sx * (.6 + i * .25)); }
  }
  g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.renderOrder = m.renderOrder || 18; m.frustumCulled = false; } });   // the canopy sets its own (ink under paint under rivets)
  return g;
}
/** Ironhold air's frame (stage 15): the canopy's own frame drawn the way the rest of the game is drawn: two curved bows that come down from
 *  the top of the screen and leave by its sides, a gusset where each meets the top, a thin riveted sill along the bottom right, each in
 *  Ironhold yellow worn down to the metal, with an ink edge round it, a lighter edge along its inner side and pale steel rivets. The bottom left (the kit row and the health bar)
 *  and the middle of the screen are left clear: nothing comes nearer the middle than 0.33 m across (the sill's end at the bottom edge).
 *  Laid out in the frame's own metres at z, for a 68 degree view at 16:9 (the screen runs -0.6 to 0.6 across and -0.337 to 0.337 up). */
export const CANOPY = {
  /** the two bows: from the top edge (top), through bend, out at the side (out), at width w0 at the top to w1 at the side */
  bow: { top: [.47, .36], bend: [.555, .19], out: [.64, -.04], w0: .03, w1: .021, rivets: 4 },
  /** the sill along the bottom right, from the right edge (from) to the bottom edge (to) */
  sill: { from: [.64, -.3], bend: [.48, -.318], to: [.33, -.36], w0: .026, w1: .018, rivets: 3 },
  /** the ink edge (m added to each side), the lighter inner edge (its width) and a rivet's size */
  ink: .0045, edge: .0045, rivet: .0062,
  /** colours: the worn Ironhold yellow, its chips down to bare metal, the scratches, brighter flecks of paint, the inner edge, the rivets, the ink */
  col: { paint: '#a8843f', chip: '#77706a', scratch: '#3a2c1c', fleck: '#d8ab4c', edge: 0xf0cf78, rivet: 0xd9cfbb, ink: 0x17100e },
};
let CANOPY_MATS: THREE.Material[] | null = null;
/** The worn paint: a small hand-drawn sheet (chips to bare metal, scratches, flecks of the old yellow, a light hatching), repeated along
 *  each piece. Show only, so it uses Math.random. Without a page (no document) the paint is a plain colour. */
function canopyMats(): THREE.Material[] {
  if (CANOPY_MATS) return CANOPY_MATS; const C = CANOPY.col; let map: THREE.Texture | null = null;
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    if (x) { const R = Math.random; x.fillStyle = C.paint; x.fillRect(0, 0, 256, 256);
      x.fillStyle = C.chip; for (let i = 0; i < 46; i++) { const cx = R() * 256, cy = R() * 256, r = 2 + R() * 7; x.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, q = r * (.5 + R() * .7); x.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } x.fill(); }
      x.fillStyle = C.fleck; for (let i = 0; i < 18; i++) x.fillRect(R() * 256, R() * 256, 2 + R() * 6, 1 + R() * 3);
      x.strokeStyle = C.scratch; x.lineCap = 'round'; for (let i = 0; i < 34; i++) { x.globalAlpha = .25 + R() * .3; x.lineWidth = .8 + R(); const ax = R() * 256, ay = R() * 256, l = 6 + R() * 22, a = R() * Math.PI; x.beginPath(); x.moveTo(ax, ay); x.lineTo(ax + Math.cos(a) * l, ay + Math.sin(a) * l); x.stroke(); }
      x.globalAlpha = .1; x.lineWidth = 1.2; for (let i = -256; i < 256; i += 9) { x.beginPath(); x.moveTo(i, 256); x.lineTo(i + 256, 0); x.stroke(); } x.globalAlpha = 1;
      map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(5, 5); } }
  // unlit, as every frame piece is (the view model's pass has no lamps of its own)
  return CANOPY_MATS = [map ? new THREE.MeshBasicMaterial({ map }) : new THREE.MeshBasicMaterial({ color: C.paint }), new THREE.MeshBasicMaterial({ color: C.edge }), new THREE.MeshBasicMaterial({ color: C.rivet }), new THREE.MeshBasicMaterial({ color: C.ink })];
}
/** A point on the curve from a through b to c at t (0 to 1), and its direction there. */
const bez = (a: number[], b: number[], c: number[], t: number) => { const u = 1 - t; return { x: u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], y: u * u * a[1] + 2 * u * t * b[1] + t * t * c[1], dx: 2 * u * (b[0] - a[0]) + 2 * t * (c[0] - b[0]), dy: 2 * u * (b[1] - a[1]) + 2 * t * (c[1] - b[1]) }; };
/** A strip along the curve a-b-c, `w0` wide at a and `w1` at c, moved `off` to its left (+) or right, at depth z, mirrored across if mx < 0. */
function strip(a: number[], b: number[], c: number[], w0: number, w1: number, off: number, mx: number, z: number, m: THREE.Material, order: number): THREE.Mesh {
  const L: THREE.Vector2[] = [], Rr: THREE.Vector2[] = [], n = 18;
  for (let i = 0; i <= n; i++) { const t = i / n, p = bez(a, b, c, t), l = Math.hypot(p.dx, p.dy) || 1, nx = -p.dy / l, ny = p.dx / l, w = (w0 + (w1 - w0) * t) / 2, ox = p.x + nx * off, oy = p.y + ny * off;
    L.push(new THREE.Vector2((ox + nx * w) * mx, oy + ny * w)); Rr.push(new THREE.Vector2((ox - nx * w) * mx, oy - ny * w)); }
  const sh = new THREE.Shape([...L, ...Rr.reverse()]), o = new THREE.Mesh(new THREE.ShapeGeometry(sh), m); o.position.z = z; o.renderOrder = order; return o;
}
function canopy(g: THREE.Group, z: number) {
  const [paint, edge, rivet, ink] = canopyMats(), C = CANOPY, add = (o: THREE.Mesh) => { g.add(o); return o; };
  const piece = (P: { w0: number; w1: number; rivets: number }, a: number[], b: number[], c: number[], mx: number, inner: number) => {
    add(strip(a, b, c, P.w0 + C.ink * 2, P.w1 + C.ink * 2, 0, mx, z - .002, ink, 17));
    add(strip(a, b, c, P.w0, P.w1, 0, mx, z, paint, 18));
    add(strip(a, b, c, C.edge, C.edge, inner * ((P.w0 + P.w1) / 4 - C.edge / 2), mx, z + .001, edge, 19));   // the lighter edge on the side toward the middle
    for (let i = 0; i < P.rivets; i++) { const p = bez(a, b, c, (i + .7) / (P.rivets + .4)), q = new THREE.Vector3(p.x * mx, p.y, z + .002);
      const r0 = add(new THREE.Mesh(new THREE.CircleGeometry(C.rivet + C.ink * .7, 10), ink)); r0.position.copy(q); r0.renderOrder = 19;
      const r1 = add(new THREE.Mesh(new THREE.CircleGeometry(C.rivet, 10), rivet)); r1.position.copy(q).setZ(z + .003); r1.renderOrder = 20; }
  };
  const B = C.bow, S = C.sill;
  for (const mx of [-1, 1]) {
    piece(B, B.top, B.bend, B.out, mx, -1);
    // the gusset where the bow meets the top edge: a small plate in the corner side of it, with one rivet
    const gx = B.top[0] + .04, gy = .337, gs = new THREE.Shape([new THREE.Vector2(B.top[0] * mx, gy + .02), new THREE.Vector2((gx + .07) * mx, gy + .02), new THREE.Vector2(gx * mx, gy - .06)]);
    const gi = add(new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2((B.top[0] - C.ink) * mx, gy + .03), new THREE.Vector2((gx + .07 + C.ink * 2) * mx, gy + .03), new THREE.Vector2(gx * mx, gy - .06 - C.ink * 2.2)])), ink)); gi.position.z = z - .002; gi.renderOrder = 17;
    const gp = add(new THREE.Mesh(new THREE.ShapeGeometry(gs), paint)); gp.position.z = z; gp.renderOrder = 18;
    const gr = add(new THREE.Mesh(new THREE.CircleGeometry(C.rivet, 10), rivet)); gr.position.set((gx + .02) * mx, gy - .005, z + .003); gr.renderOrder = 20;
  }
  piece(S, S.from, S.bend, S.to, 1, -1);
}
function seatFrame(g: Game, kind: string, s: Seat, cam: THREE.PerspectiveCamera) {
  const st = seatSt(g); if (!st.frame || st.frame.userData.style !== s.frame) { st.frame?.parent?.remove(st.frame); st.frame = buildFrame(s.frame); st.frame.userData.style = s.frame; const mask = g.vmBox?.children[0]?.layers.mask ?? cam.layers.mask; st.frame.traverse(o => { o.layers.mask = mask; }); cam.add(st.frame); }
  void kind; st.frame.visible = !g.cmd.on && (g.cmd.z ?? 0) < .015;
  // the frame keeps to the screen's edges at any field of view and screen shape: stretched across by the width the camera sees at its depth
  const k = Math.tan(cam.fov * Math.PI / 360) / Math.tan(34 * Math.PI / 180) /* the pieces are laid out for a 68 degree view, 16:9 */; st.frame.scale.set(k * cam.aspect / (16 / 9), k, 1);
}
/** A flier under 6 m over the ground: a small mark at the right edge of the screen, a bar with a tick that sinks as the ground comes up. */
function heightMark(g: Game, me: { air?: boolean; alt?: number }, cam: THREE.PerspectiveCamera) {
  const st = seatSt(g), h = me.air ? (me.alt || 0) : 99;
  if (h >= 6) { if (st.mark) st.mark.visible = false; return; }
  if (!st.mark) { const m = st.mark = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55, depthTest: false, depthWrite: false }), tick = new THREE.MeshBasicMaterial({ color: 0xffe35a, depthTest: false, depthWrite: false });
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(.004, .16), mat); m.add(bar); const t = new THREE.Mesh(new THREE.PlaneGeometry(.022, .006), tick); t.name = 'tick'; m.add(t); const f = new THREE.Mesh(new THREE.PlaneGeometry(.026, .004), mat); f.position.y = -.08; m.add(f);
    m.traverse(o => { const x = o as THREE.Mesh; if (x.isMesh) { x.renderOrder = 40; x.frustumCulled = false; } o.layers.mask = g.vmBox?.children[0]?.layers.mask ?? cam.layers.mask; }); cam.add(m); }
  const k = Math.tan(cam.fov * Math.PI / 360) * .5, w = k * cam.aspect; st.mark.position.set(w * .9, 0, -.5); st.mark.visible = true; st.mark.getObjectByName('tick')!.position.y = -.08 + .16 * Math.max(0, h) / 6;
}

// for tests and pictures
if (typeof window !== 'undefined') (window as any).__seats = { VM_FIT, BODY_CAM, SEAT, seatTilt };

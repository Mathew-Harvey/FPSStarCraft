// How the driven Veyl and Gloam weapons look and sound: the view model's own motion (wind-up, release, recovery, the chain's swings, the
// pounce's crouch), the heat glow and the gland's swell on the view model, the crosshair that shows charge, heat, pressure and spread, the
// trails and impact marks, the thrown globs and the brace's arc guide, and every sound, built from the game's own sound kit (src/audio.ts).
// All of it is for show: it runs only where a person looks (never on the match server or in a headless run: g.evq set, g.noRender, or no
// DOM), uses Math.random and never the seeded dice, and makes its meshes the first time they are needed.
import * as THREE from 'three';
import type { Game } from '../game';
import { kit, sfx } from '../audio';
import { KINDS, STYLE, RES, BOLT, SLAM, CHAIN, GLAND, THROW, POUNCE, PULSE } from './table';
import { SIDE_SHOW, sideState, sideItem, statsNow, type SideEvent, type Shot } from './drive';
import { cone, conePx } from '../gunplay';
import { h as groundH } from '../terrain';
import { FAMILY_SHOW, kitFrame, isGround, type Phase, type Piece } from './kit3d';
import type { SideFamily } from './table';

const off = (g: Game) => !!g.evq || g.noRender || typeof window === 'undefined';
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** When each kind of event last happened, for the view model's kicks (seconds of game time). */
const LAST = new WeakMap<Game, Record<string, number>>();
const lastOf = (g: Game) => { let m = LAST.get(g); if (!m) LAST.set(g, m = {}); return m; };

// ---------------------------------------------------------------- sounds
// Nobody has listened to these yet: they are put together from the kit's own takes and tones by reading what each one is.
/** Plays one weapon sound. `k` is the event's number (charge, chain step, gland, chimes). */
function sound(g: Game, e: SideEvent, k: number) {
  const me = g.me; if (!me) return; const sty = KINDS[me.kind].style, veyl = STYLE[sty].side === 1, S = kit.S, ok = kit.ready();
  if (!ok) {   // the synthesised set, until the samples have decoded
    if (e === 'use' || e === 'true' || e === 'early' || e === 'sour') (veyl ? sfx.zap(e === 'true' ? 1 : .6) : sty === 'bite' || sty === 'tusk' ? sfx.bite(.8) : sfx.spit(.8));
    else if (e === 'chain') sfx.slash(.6); else if (e === 'over' || e === 'ventBad' || e === 'dry' || e === 'rush') sfx.deny(); else if (e === 'ventGood') sfx.crit(); else if (e === 'lunge' || e === 'pounce') sfx.dash(.8); else if (e === 'splash') sfx.splat(.5);
    return;
  }
  switch (e) {
    case 'charge': if (sty === 'bolt') { kit.swell(BOLT.chargeT, 500, 1900, .1, 0, 2, .9); kit.pure(440, 880, BOLT.chargeT, .05); } else if (sty === 'slam') { kit.sub(45, 110, SLAM.chargeT, .3); kit.swell(SLAM.chargeT, 200, 700, .1, 0, 1, .9); } else { S('inflate', .3, { rate: 1.3 }); kit.sub(60, 120, POUNCE.chargeT, .2); } break;
    case 'tick': if (Math.random() < .5) kit.pure(900 + k * 600, 900 + k * 640, .09, .025 + k * .02); if (k >= 1 && Math.random() < .15) S('shimmer', .12, { rate: 1.4 }); break;
    case 'true':
      if (sty === 'bolt') { S('veyl_shot', .7, { rate: .9 }); kit.bell(880, .6, .22); kit.bell(1320, .4, .1, .02); }
      else if (sty === 'slam') { S('slam', .7, { rate: .8 }); kit.bell(196, 1.1, .3); kit.sub(90, 30, .6, .5); }
      else if (sty === 'pulse') { kit.chime(1760, .25, .12); }
      else if (sty === 'quill' || sty === 'spit' || sty === 'lob' || sty === 'spine') { S(sty === 'quill' ? 'swish' : 'pour', .32, { rate: sty === 'quill' ? 1.6 : 1.3 }); kit.sub(110, 60, .08, .22); S('pop', .2, { rate: .8 }); }
      else if (sty === 'blade') { kit.bell(660, .45, .18); }
      break;
    case 'early': S('veyl_shot', .4, { rate: 1.25 }); if (sty === 'slam') kit.sub(120, 50, .25, .25); break;
    case 'sour': S('veyl_shot', .35, { rate: .7 }); kit.pure(440, 300, .3, .1); S('glass', .14, { rate: .7 }); if (sty === 'slam') kit.sub(80, 40, .3, .25); break;
    case 'use':
      if (sty === 'pulse') { S('veyl_shot', .3, { rate: 1.45 + k * .1, jit: .02 }); kit.pure(1320 * (1 + k * .25), 1300 * (1 + k * .25), .06, .04); }
      else if (sty === 'blade') { S('swish', .4, { rate: .9 + k * .18 }); S('slice', .22, { rate: .8 + k * .1 }); }
      else if (sty === 'bite') { S('squelch', .25, { rate: 1.2 + k * .15 }); }
      else if (sty === 'tusk') { S('whoosh', .45, { rate: .6 + k * .1 }); }
      else if (sty === 'quill') { S('swish', .3, { rate: 1.7 }); S('thrust', .12, { rate: 1.5 }); }
      else if (sty === 'spit') { S('goo', .3, { rate: 1.2 }); kit.swell(.16, 900, 300, .12); }
      else if (sty === 'lob') { S('goo', .38, { rate: .8 }); kit.sub(90, 50, .18, .25); }
      else if (sty === 'spine') { S('crunch', .3, { rate: 1.3 }); S('slide', .2, { rate: 1.2 }); }
      if (!veyl && k < .2) S('suck', .12, { rate: .8 });   // a near-empty gland sucks air
      break;
    case 'chain': if (sty === 'blade') { S('slice', .4, { rate: 1 + k * .12 }); S('crystal', .2 + k * .06, { rate: 1.1 + k * .1 }); } else { S('crunch', .35 + k * .08, { rate: 1.25 - k * .15 }); S('punch', .3, { rate: 1.1 }); } if (k >= 3) kit.sub(110, 40, .25, .35); break;
    case 'rush': S('ui_off', .25, { rate: .8 }); break;
    case 'lunge': S('whoosh', .55, { rate: 1.1 }); S('shimmer', .2, { rate: 1.6 }); break;
    case 'pounce': S('whoosh', .45, { rate: .7 + k * .2 }); S('squelch', .2, { rate: 1.5 }); break;
    case 'land': S('punch_heavy', .5 * (k ? 1 : .6), { rate: .9 }); kit.sub(100, 35, .3, .4); break;
    case 'ventGo': kit.swell(RES.t, 3200, 700, .13, 0, .7, .2); S('field', .12, { rate: 1.3 }); break;
    case 'ventGood': kit.chime(1046, .55, .22); kit.chime(1568, .45, .12, .05); S('shimmer', .3, { rate: 1.2 }); break;
    case 'ventBad': S('glass', .45, { rate: .6 }); kit.pure(320, 140, .35, .18); kit.swell(.4, 1500, 300, .14); break;
    case 'over': kit.swell(.9, 1400, 180, .3, 0, .9, .1); kit.pure(240, 90, .7, .16); S('crack', .25, { rate: .8 }); break;
    case 'dry': S('suck', .4, { rate: .6 }); kit.swell(.5, 500, 140, .2); break;
    case 'hit': S(veyl ? 'tink' : 'squelch', veyl ? .12 : .16, { rate: veyl ? 1.6 : 1.3 }); break;
    case 'weak': S(veyl ? 'crystal' : 'crunch', .28, { rate: veyl ? 1.5 : 1.1 }); kit.pure(veyl ? 1980 : 700, veyl ? 2100 : 500, .1, .08); break;
    case 'splash': S('splash', .3, { rate: sty === 'lob' ? .8 : 1.2 }); S('goo', .25, { rate: .7 }); break;
    default: break;
  }
}

/** Which of the weapon's events each attack family has a sound of its own for (the rest share hit, weak, over, vent and land). For the
 *  tests' table check: every style must have at least its use, its hit, its weak point and its pool or move sounds. */
export const SIDE_SOUNDS: Record<string, SideEvent[]> = {
  beam: ['tick', 'hit', 'weak', 'over', 'ventGo', 'ventGood', 'ventBad'], bolt: ['charge', 'true', 'early', 'sour', 'hit', 'weak', 'over', 'ventGo', 'ventGood', 'ventBad'],
  pulse: ['use', 'true', 'hit', 'weak', 'over', 'ventGo', 'ventGood', 'ventBad'], blade: ['use', 'chain', 'rush', 'lunge', 'land', 'true', 'hit', 'weak', 'over', 'ventGood', 'ventBad'],
  slam: ['charge', 'true', 'early', 'sour', 'hit', 'weak', 'over', 'ventGood', 'ventBad'], bite: ['use', 'chain', 'rush', 'charge', 'pounce', 'land', 'hit', 'weak'],
  tusk: ['use', 'chain', 'rush', 'hit', 'weak'], quill: ['use', 'true', 'splash', 'dry', 'hit', 'weak'], spine: ['use', 'true', 'dry', 'hit', 'weak'],
  spit: ['use', 'true', 'splash', 'dry', 'hit', 'weak'], lob: ['use', 'true', 'splash', 'dry', 'hit', 'weak'],
};

// ---------------------------------------------------------------- marks in the world
const C_V = 0x8ff2ff, C_G = 0xd8ff6a;
function mark(g: Game, e: SideEvent, k: number, at?: THREE.Vector3, to?: THREE.Vector3) {
  const me = g.me, fx = g.fx as any; if (!me || !fx || !at) return; const sty = KINDS[me.kind].style, veyl = STYLE[sty].side === 1;
  const up = new THREE.Vector3(0, 1, 0);
  if (e === 'tick' && to) { if (k >= 1 && Math.random() < .5) fx.spray(to, up, 1, 5, 4, .9, .016); if (Math.random() < .25) fx.star(to, .2 + k * .2, 2, .06); }
  if (e === 'true' && to && sty === 'bolt') { fx.star(to, .7, 5, .14); fx.spray(to, up, 8, 2, 9, .8, .02); fx.ring(to.x, to.z, 1.2, C_V, .35); }
  if (e === 'sour' && to) fx.spray(to, up, 3, 9, 4, 1, .015);
  if ((e === 'true' || e === 'early' || e === 'sour') && sty === 'slam') { fx.ring(at.x, at.z, e === 'true' ? 5.5 : 3.5, e === 'sour' ? 0xb58cff : C_V, .5); fx.dust(at.x, at.z, e === 'true' ? 3 : 2, 10); if (e === 'true') fx.ring(at.x, at.z, 3, 0xffffff, .3); }
  if (e === 'use' && to && sty === 'pulse' && k >= 1) fx.star(to, .3, 2, .05);
  if (e === 'chain' && at) { if (veyl) fx.spray(at, up, 4 + k * 2, 2, 6, 1.2, .018); else fx.splat(at.x, at.z, .25 + k * .1); if (k >= 3) fx.star(at, .6, veyl ? 5 : 3, .1); }
  if (e === 'land' && at) { fx.ring(at.x, at.z, 2.2, veyl ? C_V : C_G, .3); if (!veyl) fx.splat(at.x, at.z, .5); }
  if (e === 'splash' && at) { if (sty === 'quill') { if (to) fx.spray(at, to.clone().negate(), 3, 6, 4, .5, .012); } else { fx.splat(at.x, at.z, sty === 'lob' ? .9 : .5); fx.ring(at.x, at.z, THROW[sty as 'spit' | 'lob'].splash * 1.1, C_G, .3); fx.spray(at, up, 6, 3, 5, 1.1, .02); } }
  if (e === 'weak' && at) fx.star(at, .5, veyl ? 5 : 3, .1);
  if (e === 'ventGood') fx.ring(me.pos.x, me.pos.z, 2.5, C_V, .4);
}
function onEvent(g: Game, e: SideEvent, k: number, at?: THREE.Vector3, to?: THREE.Vector3) {
  if (off(g)) return; try { lastOf(g)[e] = g.time; if (e === 'use' || e === 'chain') lastOf(g)['step' + Math.round(k)] = g.time; sound(g, e, k); mark(g, e, k, at, to); kitEvent(g, e, k, at, to); } catch { /* a fault in show never stops the game */ }
}
SIDE_SHOW.ev = onEvent;
/** The family's own stroke or shot and its own marks (src/sides/kit3d.ts), on the weapon's events. */
const famShow = (g: Game) => { const it = sideItem(g); return it ? FAMILY_SHOW[it.family as SideFamily] || null : null; };
function kitEvent(g: Game, e: SideEvent, k: number, at?: THREE.Vector3, to?: THREE.Vector3) {
  const F = famShow(g), me = g.me; if (!F || !me) return; const sty = KINDS[me.kind].style, rel = e === 'true' || e === 'early' || e === 'sour';
  if (e === 'hit' || e === 'weak') { if (at) F.mark(g, at, true); return; }
  if (e === 'splash') { if (at && !k) F.mark(g, at, false); return; }
  if (!at) return;
  if ((sty === 'beam' && e === 'tick') || (sty === 'bolt' && rel) || (sty === 'pulse' && e === 'use')) { if (!to) return; F.shot(g, at, to, sty === 'bolt' ? (e === 'true' ? 1 : 0) : k); if (isGround(to) && (sty !== 'beam' || Math.random() < .3)) F.mark(g, to, false); }
  else if (sty === 'slam' && rel) { F.shot(g, at, at, e === 'true' ? 1 : 0); F.mark(g, at, false); }
  else if ((sty === 'blade' || sty === 'bite' || sty === 'tusk') && (e === 'chain' || e === 'miss')) { F.shot(g, g.cam.position.clone(), at, k - 1); if (e === 'miss') F.mark(g, new THREE.Vector3(at.x, groundH(at.x, at.z), at.z), false); }
  else if (sty === 'spine' && (e === 'use' || e === 'true')) { const f = new THREE.Vector3(Math.sin(g.yaw), 0, Math.cos(g.yaw)); g.cam.getWorldDirection(f); f.y = 0; F.shot(g, at, at.clone().add(f.normalize()), k); }
  else if ((sty === 'quill' || sty === 'spit' || sty === 'lob') && (e === 'use' || e === 'true') && sty !== 'quill') F.shot(g, at, at, k);
}

// ---------------------------------------------------------------- thrown globs and the arc guide
const GLOB = new WeakMap<Game, { pool: THREE.Mesh[]; guide: THREE.Points | null; pos: Float32Array | null }>();
const gs = (g: Game) => { let s = GLOB.get(g); if (!s) GLOB.set(g, s = { pool: [], guide: null, pos: null }); return s; };
let GLOB_GEO: THREE.SphereGeometry | null = null; const GLOB_MAT: Record<string, THREE.MeshBasicMaterial> = {};
SIDE_SHOW.glob = (g: Game, q: Shot) => {
  if (off(g)) return; const F = famShow(g); if (F?.fly) { const o = F.fly(g, q.p); g.scene.add(o); q.obj = o; return; }
  if (q.style === 'quill') return; GLOB_GEO ||= new THREE.SphereGeometry(1, 8, 6);
  const mat = GLOB_MAT[q.style] ||= new THREE.MeshBasicMaterial({ color: q.style === 'lob' ? 0x9fd23a : 0xc8ff3c });
  const m = new THREE.Mesh(GLOB_GEO, mat); m.scale.setScalar(q.style === 'lob' ? .22 : .14); m.position.copy(q.p); g.scene.add(m); q.obj = m;
};
/** Once a drawn frame: the globs follow their shots, and a braced spitter sees where its next one will land. */
export function sideFrame(g: Game, dt: number) {
  if (off(g)) return; const me = g.me, S = gs(g); kitFrame(g, dt); hidePieces(g);
  const s = me && KINDS[me.kind] ? sideState(g) : null;
  if (s) for (const q of s.shots) if (q.obj) { q.obj.position.copy(q.p); const st = q.obj.userData.step; if (st) st(q.v, dt); else if (Math.random() < .3) g.puff(q.p, 1, .12, undefined, .2, .1, .3); }
  const sty = me && KINDS[me.kind] ? KINDS[me.kind].style : null, show = !!me && me.alive && !g.cmd.on && (sty === 'spit' || sty === 'lob' || sty === 'quill' || sty === 'spine') && g.ads > .3;
  if (!show) { if (S.guide) S.guide.visible = false; return; }
  if (!S.guide) { S.pos = new Float32Array(40 * 3); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(S.pos, 3)); S.guide = new THREE.Points(geo, new THREE.PointsMaterial({ color: C_G, size: .16, sizeAttenuation: true, transparent: true, opacity: .85, depthWrite: false })); S.guide.frustumCulled = false; g.scene.add(S.guide); }
  const P = S.pos!, cam = g.cam, d = new THREE.Vector3(); cam.getWorldDirection(d); let n = 0;
  if (sty === 'spine') { const fx = d.x / (Math.hypot(d.x, d.z) || 1), fz = d.z / (Math.hypot(d.x, d.z) || 1), len = statsNow(g).reach; for (let i = 0; i < 40 && i * .4 < len; i++) { const x = me!.pos.x + fx * (1 + i * .4), z = me!.pos.z + fz * (1 + i * .4); P[n * 3] = x; P[n * 3 + 1] = groundH(x, z) + .08; P[n * 3 + 2] = z; n++; } }
  else {
    const Th = THROW[sty as 'quill' | 'spit' | 'lob'], it = sideItem(g)!, sp = Th.speed * (1 + (it.tricks.find(t => t.id === 'longleap')?.strength || 0)), p = cam.position.clone().addScaledVector(d, .7), v = d.multiplyScalar(sp), step = sty === 'quill' ? .03 : .06;
    p.y -= .25; for (let i = 0; i < 40; i++) { for (let j = 0; j < 2; j++) { v.y -= Th.grav * step / 2; p.addScaledVector(v, step / 2); } P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z; n++; if (p.y <= groundH(p.x, p.z)) break; }
  }
  for (let i = n; i < 40; i++) { P[i * 3] = P[(n - 1) * 3]; P[i * 3 + 1] = P[(n - 1) * 3 + 1]; P[i * 3 + 2] = P[(n - 1) * 3 + 2]; }
  S.guide.geometry.attributes.position.needsUpdate = true; S.guide.visible = true;
  (S.guide.material as THREE.PointsMaterial).opacity = s && s.rest > 0 || s.dry ? .25 : .85;
}

// ---------------------------------------------------------------- the view model
const GLOW = new WeakMap<THREE.Object3D, { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; at: THREE.Vector3; /** The view model's own size against a 0.6 m one: the glow is sized to it. */ k: number }>();
let GLOW_GEO: THREE.SphereGeometry | null = null;
/** The view model the kind's view put up this frame. */
function activeVm(g: Game): THREE.Object3D | null {
  const me = g.me!, vm = g.vm as Record<string, THREE.Object3D>;
  for (const k in vm) if (k.startsWith(`v_${me.kind}_`) && vm[k].visible) return vm[k];
  if (vm['g_' + me.kind]?.visible) return vm['g_' + me.kind]; if (vm.veyl?.visible) return vm.veyl; return null;
}
/** The glow on the view model: where its tip is (worked out once from its box) and a small bright ball there. */
function glowOf(v: THREE.Object3D, veyl: boolean) {
  let o = GLOW.get(v); if (o) return o; GLOW_GEO ||= new THREE.SphereGeometry(1, 12, 8);
  // On a Gloam view model the sac sits on the right jaw (userData.R) where it does not cover the middle of the view; on a Veyl one, at the tip.
  const host: THREE.Object3D = !veyl && v.userData?.R ? v.userData.R : v;
  host.updateMatrixWorld(true); const wb = new THREE.Box3().setFromObject(host, true), ws = host.getWorldScale(new THREE.Vector3()).x || 1;
  if (wb.isEmpty()) wb.setFromCenterAndSize(host.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(.3, .3, .3).multiplyScalar(ws));
  const size = wb.getSize(new THREE.Vector3()).length() / ws, wc = wb.getCenter(new THREE.Vector3()), h = wb.max.y - wb.min.y;
  // the spot in the world (the top of the box, at its middle), then in the host's own frame
  const at = host.worldToLocal(new THREE.Vector3(wc.x, veyl ? wb.max.y - h * .15 : wb.max.y - h * .2, wc.z));
  const mat = new THREE.MeshBasicMaterial({ color: veyl ? 0x8ff2ff : 0xb8f04a, transparent: true, opacity: .8, depthTest: false, depthWrite: false });
  const m = new THREE.Mesh(GLOW_GEO, mat); m.renderOrder = 30; m.position.copy(at); m.frustumCulled = false; m.layers.mask = v.layers.mask; host.add(m); GLOW.set(v, o = { m, mat, at, k: size / .6 }); return o;
}
const HOT = new THREE.Color(0xff6a2a), COOL = new THREE.Color(0x8ff2ff), WHITE = new THREE.Color(0xf6fffe), GREEN = new THREE.Color(0xb8f04a), GREY = new THREE.Color(0x6b6b52), TMPC = new THREE.Color();
const kick = (g: Game, e: string, len: number) => { const t = lastOf(g)[e]; if (t === undefined) return 0; const a = (g.time - t) / len; return a < 0 || a > 1 ? 0 : 1 - a; };
/** After the kind's own view has posed its view model: the weapon's own motion and glow on top, read from the weapon's state. */
export function sideView(g: Game, dt: number) {
  if (off(g)) return; const me = g.me; if (!me || !KINDS[me.kind]) return; void dt;
  const v = activeVm(g); if (!v) return; const sty = KINDS[me.kind].style, S = STYLE[sty], s = sideState(g), veyl = S.side === 1, p = v.position, r = v.rotation;
  // the hold of a charge: pulled back and tipped up, trembling inside the window, drooping once it sours
  if (s.holding) {
    const c = s.charge, T = sty === 'bolt' ? BOLT.chargeT : sty === 'slam' ? SLAM.chargeT : POUNCE.chargeT, inWin = sty !== 'bite' && s.held >= T && s.held <= T + (sty === 'bolt' ? BOLT.win : SLAM.win), sour = sty !== 'bite' && s.held > T + (sty === 'bolt' ? BOLT.win : SLAM.win);
    if (sty === 'bite') { p.y -= .06 * c; r.x += .3 * c; p.z += .04 * c; }
    else { p.z += .06 * c; r.x += .22 * c - (sour ? .3 : 0); p.y -= sour ? .04 : 0; if (inWin) { p.x += rnd(-.004, .004); p.y += rnd(-.004, .004); } }
  }
  // the release: a shove forward that settles
  const rel = Math.max(kick(g, 'true', .25) * 1.4, kick(g, 'early', .2), kick(g, 'sour', .3) * .6, sty === 'pulse' || sty === 'quill' || sty === 'spit' || sty === 'lob' ? kick(g, 'use', .14) * .6 : 0);
  p.z -= .07 * rel; r.x -= .08 * rel;
  // the chain: three swings, each its own way (right to left, back left to right, then down from overhead), the wind-up before each
  if (sty === 'blade' || sty === 'bite' || sty === 'tusk') {
    const C = CHAIN[sty], wind = s.wind >= 0 ? 1 - s.wind / C.wind : 0, st = s.wind >= 0 ? s.windStep : -1;
    for (let i = 0; i < 3; i++) { const k = kick(g, 'step' + i, .32); if (!k && st !== i) continue; const sw = st === i ? -wind * .4 : k;
      if (sty === 'blade') { if (i === 0) { r.z += .9 * sw; r.y += .5 * sw; p.x -= .12 * sw; } else if (i === 1) { r.z -= .9 * sw; r.y -= .5 * sw; p.x += .12 * sw; } else { r.x -= 1.1 * sw; p.y += .1 * sw * (st === i ? -1 : 1); } }
      else { p.z -= .14 * sw; r.x -= .25 * sw * (i + 1) / 2; } }
    if (sty === 'blade' && s.leapOn) { p.z -= .12; r.x -= .3; }
    if (sty === 'bite' && s.leapOn) { r.x += .35; p.y -= .05; }
  }
  if (kick(g, 'rush', .25)) { p.x += rnd(-.01, .01); r.z += .1 * kick(g, 'rush', .25); }
  // the glow: heat (cool teal, white when locked and ringing, orange to red as it fills, out while venting) or the gland (swells as it fills, greys when dry)
  const o = glowOf(v, veyl); let sc = .02, a = .8;
  if (S.pool === 'heat') {
    const h = Math.min(1, s.heat), ring = g.time < s.ring;
    TMPC.copy(COOL).lerp(HOT, Math.max(0, h - .3) / .7); if (ring) TMPC.lerp(WHITE, .6); if (s.lock > 0) TMPC.copy(HOT).multiplyScalar(.6 + .4 * Math.abs(Math.sin(g.time * 14)));
    sc = .012 + .03 * h + (ring ? .01 : 0) + (sty === 'beam' ? .015 * s.lockK : 0) + (s.holding ? .02 * s.charge : 0); a = s.vent >= 0 ? .25 + .3 * Math.abs(Math.sin(g.time * 20)) : .85;
  } else if (S.pool === 'gland') {
    TMPC.copy(GREY).lerp(GREEN, s.rest > 0 || s.dry ? 0 : s.gland); sc = .015 + .04 * s.gland; a = s.rest > 0 || s.dry ? .4 : .75;
  } else { TMPC.copy(GREEN).lerp(WHITE, s.charge); sc = s.holding ? .01 + .035 * s.charge : .008; a = s.holding ? .8 : .35; }
  o.mat.color.copy(TMPC); o.mat.opacity = a; o.m.scale.setScalar(sc * o.k * (veyl ? 1 : .6) * (1 + .08 * Math.sin(g.time * 9))); o.m.visible = true;
  familyPiece(g, v, veyl, dt);
}

// ---------------------------------------------------------------- the family's own piece on the view model (src/sides/kit3d.ts)
interface Held { key: string; P: Piece; hold: THREE.Group; p0: THREE.Vector3; r0: THREE.Euler; drawAt: number; swapAt: number; seen: number; rmb: number; px: number; pz: number }
const HELD = new WeakMap<THREE.Object3D, Held>(), HELDS = new WeakMap<Game, Held[]>();
/** Puts the piece in front of the view model, on the camera, in camera metres: the spot is worked out once from the view model's own box in the
 *  camera's frame and kept inside the weapon's corner of the view (so an odd box never puts it on the eye), and the piece then follows the view
 *  model's own motion (its position and turn against where they were). */
function placePiece(g: Game, v: THREE.Object3D, root: THREE.Object3D, veyl: boolean): { hold: THREE.Group; p0: THREE.Vector3; r0: THREE.Euler } {
  g.cam.updateMatrixWorld(true); v.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.cam.matrixWorld).invert(), box = new THREE.Box3(), M4 = new THREE.Matrix4(); let mask = v.layers.mask;
  v.traverse(c => { const m = c as THREE.Mesh; if (!m.isMesh || !m.geometry || m.userData.kit || (m.material as THREE.Material)?.depthTest === false) return; mask = m.layers.mask; m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox!.clone().applyMatrix4(M4.multiplyMatrices(inv, m.matrixWorld))); });
  if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(.2, -.2, -.5), new THREE.Vector3(.2, .2, .3));
  const c = box.getCenter(new THREE.Vector3()), cl = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
  // the pieces are built about 0.3 m ahead of their root: the root sits that far behind the front of the view model
  // a Veyl piece sits at the hand (the right, low); a Gloam one between the jaws, low
  const at = new THREE.Vector3(veyl ? cl(c.x, .14, .3) : cl(c.x, -.04, .04), veyl ? cl(box.max.y - (box.max.y - box.min.y) * .2, -.3, -.12) : cl(c.y, -.34, -.26), cl(box.min.z + .24, -.45, -.1));
  const hold = new THREE.Group(); hold.position.copy(at); hold.scale.setScalar(veyl ? .5 : .45); hold.add(root); g.cam.add(hold);
  hold.traverse(o => { o.layers.mask = mask; o.userData.kit = true; const m = o as THREE.Mesh; if (m.isMesh) { m.frustumCulled = false; m.renderOrder = 20; } });
  hold.userData.at = at.clone(); return { hold, p0: v.position.clone(), r0: v.rotation.clone() };
}
/** Hides the pieces of view models not shown this frame (another body, a gun drawn, the command view). Called once a drawn frame. */
function hidePieces(g: Game) { for (const o of HELDS.get(g) || []) o.hold.visible = g.time - o.seen < .05; }
function familyPiece(g: Game, v: THREE.Object3D, veyl: boolean, dt: number) {
  const me = g.me!, it = sideItem(g); if (!it) return; const fam = it.family as SideFamily, F = FAMILY_SHOW[fam]; if (!F) return; const key = `${fam}:${it.code}:${it.grade}:${it.maker}`, t = g.time;
  let o = HELD.get(v);
  if (!o || o.key !== key) { const swapped = !!o; if (o) { o.hold.parent?.remove(o.hold); const l = HELDS.get(g); if (l) l.splice(l.indexOf(o), 1); } const P = F.piece(me.kind, it), pl = placePiece(g, v, P.root, veyl);
    o = { key, P, ...pl, drawAt: t, swapAt: swapped ? t : -9, seen: t, rmb: 0, px: me.pos.x, pz: me.pos.z }; HELD.set(v, o); let l = HELDS.get(g); if (!l) HELDS.set(g, l = []); l.push(o); }
  // follow the view model's own motion
  o.hold.position.copy(o.hold.userData.at).add(v.position).sub(o.p0); o.hold.rotation.set(v.rotation.x - o.r0.x, v.rotation.y - o.r0.y, v.rotation.z - o.r0.z); o.hold.visible = true;
  if (t - o.seen > .3) o.drawAt = t;   // drawn again after being put away
  o.seen = t; const s = sideState(g), sty = KINDS[me.kind].style, C = (CHAIN as any)[sty], L = lastOf(g);
  o.rmb += ((g.rmb ? 1 : 0) - o.rmb) * Math.min(1, dt * 10);
  const mv = Math.hypot(me.pos.x - o.px, me.pos.z - o.pz) / Math.max(dt, 1e-3); o.px = me.pos.x; o.pz = me.pos.z;
  let step = s.wind >= 0 ? s.windStep : 0, best = -1; for (let i = 0; i < 3; i++) { const x = L['step' + i]; if (s.wind < 0 && x !== undefined && x > best) { best = x; step = i; } }
  const rel = Math.max(kick(g, 'true', .25), kick(g, 'early', .2), kick(g, 'sour', .25), kick(g, 'use', .2), kick(g, 'chain', .25), kick(g, 'tick', .12), kick(g, 'land', .3));
  const A: Phase = { t, dt, draw: Math.min(1, (t - o.drawAt) / .45), swap: Math.max(0, 1 - (t - o.swapAt) / .45), wind: C && s.wind >= 0 ? 1 - s.wind / C.wind : 0, rel,
    rec: Math.max(0, Math.max(kick(g, 'true', .6), kick(g, 'use', .5), kick(g, 'chain', .6)) - rel), rmb: o.rmb, vent: s.vent >= 0 ? Math.min(1, s.vent / (it.vent || 1)) : -1,
    rest: s.rest > 0 || s.dry ? 1 : 0, good: Math.max(kick(g, 'true', .35), kick(g, 'ventGood', .5), kick(g, 'weak', .3)), miss: Math.max(kick(g, 'sour', .4), kick(g, 'ventBad', .5), kick(g, 'miss', .3), kick(g, 'rush', .3), kick(g, 'early', .3), kick(g, 'over', .6)),
    heat: Math.min(1, s.heat), gland: s.gland, charge: s.charge, step, moving: mv > 1 ? 1 : 0 };
  F.anim(o.P, A);
}

// ---------------------------------------------------------------- the crosshair
/** The crosshair of a driven Veyl or Gloam fighter, as SVG (HUD pixels, centred on 0,0): its own shape for its style, showing its spread,
 *  its charge and timing window, its heat (an arc that fills and goes red, with the vent's window and marker) or its gland (a sac that
 *  empties), its chain and its lock. The HUD puts it in place of the plain crosshair (src/hud.ts). */
export function sideCross(g: Game, fov: number, H: number): string {
  const me = g.me; if (!me || !KINDS[me.kind]) return ''; const sty = KINDS[me.kind].style, S = STYLE[sty], s = sideState(g), st = statsNow(g), it = sideItem(g)!;
  const c = cone(g), r = Math.max(5, c >= 0 ? conePx(c, fov, H) : 5), W = '#fff', INK = '#0e0d14', on = (x: boolean) => x ? '#ffe35a' : W, f = (x: number) => x.toFixed(1);
  const parts: string[] = [];
  const line = (x1: number, y1: number, x2: number, y2: number, col = W, w = 2.5) => parts.push(`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${INK}" stroke-width="${w + 3}" stroke-linecap="round"/><line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`);
  const circ = (cx: number, cy: number, rr: number, col = W, w = 2, fill = 'none', dash = '') => parts.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rr)}" fill="${fill}" stroke="${INK}" stroke-width="${w + 3}"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rr)}" fill="${fill}" stroke="${col}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
  const arc = (rr: number, a0: number, a1: number, col: string, w = 4) => { if (a1 - a0 < .01) return; const p0 = [Math.sin(a0) * rr, -Math.cos(a0) * rr], p1 = [Math.sin(a1) * rr, -Math.cos(a1) * rr], big = a1 - a0 > Math.PI ? 1 : 0; parts.push(`<path d="M${f(p0[0])} ${f(p0[1])} A${rr} ${rr} 0 ${big} 1 ${f(p1[0])} ${f(p1[1])}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`); };
  const pips = (n: number, lit: number, y: number, col: string) => { for (let i = 0; i < n; i++) circ((i - (n - 1) / 2) * 10, y, 3, i < lit ? col : '#555', 1.5, i < lit ? col : 'none'); };
  // the pool: an arc under the crosshair for heat, from left round to right; a sac on the right for the gland
  if (S.pool === 'heat') {
    const R0 = 40, A0 = Math.PI * .62, A1 = Math.PI * 1.38, h = Math.min(1, s.heat), col = s.lock > 0 ? '#ff4a2a' : h > .75 ? '#ff8a3a' : g.time < s.ring ? '#f4fffd' : '#5ff0e0';
    arc(R0, A0, A1, 'rgba(14,13,20,.6)', 7); arc(R0, A0, A0 + (A1 - A0) * h, col, 4);
    if (s.vent >= 0) { const T = it.vent, pv = s.vent / T, mid = (RES.win[0] + RES.win[1]) / 2, half = (RES.win[1] - RES.win[0]) / 2 * it.win * (1 + (it.tricks.find(t => t.id === 'widewin')?.strength || 0));
      arc(R0 + 9, A0 + (A1 - A0) * (mid - half), A0 + (A1 - A0) * (mid + half), '#ffe35a', 5); const a = A0 + (A1 - A0) * pv; line(Math.sin(a) * (R0 + 2), -Math.cos(a) * (R0 + 2), Math.sin(a) * (R0 + 15), -Math.cos(a) * (R0 + 15), W, 2.5); }
  } else if (S.pool === 'gland') {
    const gl = s.gland, x = 44, top = -20, hh = 40, col = s.rest > 0 || s.dry ? '#8a8a6a' : gl < .25 ? '#e0a03a' : '#b8f04a';
    parts.push(`<rect x="${x - 6}" y="${top - 3}" width="12" height="${hh + 6}" rx="6" fill="rgba(14,13,20,.6)" stroke="${INK}" stroke-width="2"/><rect x="${x - 4}" y="${f(top + hh * (1 - gl))}" width="8" height="${f(hh * gl)}" rx="4" fill="${col}"/>`);
    // the beat: a dot that lights while a spit now would be on the beat
    const since = (g.time - s.spat) / st.every, wk = it.win * (1 + (it.tricks.find(t => t.id === 'widewin')?.strength || 0)), beat = since >= GLAND.beat[0] && since <= GLAND.beat[0] + (GLAND.beat[1] - GLAND.beat[0]) * wk;
    circ(x, top - 12, 4, beat ? '#ffe35a' : '#555', 1.5, beat ? '#ffe35a' : 'none');
  }
  switch (sty) {
    case 'beam': { const k = s.lockK, rr = r * (1 - .7 * k) + 3; circ(0, 0, rr, k >= 1 ? '#f4fffd' : '#5ff0e0', 1.8, 'none', k >= 1 ? '' : '3 4'); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, o = rr + 10 - 6 * k; line(Math.cos(a) * o, Math.sin(a) * o, Math.cos(a) * (o + 6), Math.sin(a) * (o + 6), k >= 1 ? '#ffe35a' : W, 2); } circ(0, 0, 1.6, W, 1, W); break; }
    case 'bolt': { const T = BOLT.chargeT * st.every / STYLE.bolt.every, win = st.win, inWin = s.holding && s.held >= T && s.held <= T + win, sour = s.holding && s.held > T + win, gap = r + 4 + 14 * (1 - s.charge), col = sour ? '#ff6a4a' : inWin ? '#ffe35a' : W;
      line(-gap, -9, -gap - 4, 0, col, 2.5); line(-gap - 4, 0, -gap, 9, col, 2.5); line(gap, -9, gap + 4, 0, col, 2.5); line(gap + 4, 0, gap, 9, col, 2.5); circ(0, 0, 1.6, W, 1, W);
      // the charge bar with its window: fill to full, the window a bright band just past it
      const bw = 44, y = 16, tot = T + win + BOLT.auto, x0 = -bw / 2, at = (t: number) => x0 + bw * Math.min(1, t / tot);
      parts.push(`<rect x="${x0}" y="${y}" width="${bw}" height="4" fill="rgba(14,13,20,.6)"/><rect x="${f(at(T))}" y="${y - 2}" width="${f(at(T + win) - at(T))}" height="8" fill="#ffe35a"/>`); if (s.holding) parts.push(`<rect x="${x0}" y="${y}" width="${f(at(s.held) - x0)}" height="4" fill="${col}"/>`); break; }
    case 'pulse': { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; circ(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5), 2.2, W, 1.5, W); } pips(PULSE.max, s.chimes, 15, '#ffe35a'); break; }
    case 'blade': case 'bite': case 'tusk': {
      const C = CHAIN[sty], since = g.time - s.openAt, w1 = C.open * it.win, open = s.step > 0 && s.gap <= 0 && since <= w1, early = s.step > 0 && s.gap > 0;
      if (sty === 'blade') { parts.push(`<path d="M-16 6 Q0 -12 16 6" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M-16 6 Q0 -12 16 6" fill="none" stroke="${on(open)}" stroke-width="3" stroke-linecap="round"/>`); }
      else { const sh = open ? 4 : 9; line(-sh - 8, -10, -sh, 2, on(open), 3); line(sh + 8, -10, sh, 2, on(open), 3); if (sty === 'tusk') { line(-sh - 8, 10, -sh, 4, on(open), 2); line(sh + 8, 10, sh, 4, on(open), 2); } }
      circ(0, 0, 1.6, W, 1, W); pips(3, s.step, 16, early ? '#888' : open ? '#ffe35a' : W);
      if (sty === 'bite' && s.holding) { const cc = 2 * Math.PI * 22; circ(0, 0, 22, '#b8f04a', 3, 'none', `${f(cc * s.charge)} ${f(cc)}`); }
      if ((sty === 'blade' || sty === 'bite') && s.moveCd <= 0 && !s.leapOn) circ(0, -24, 2.5, sty === 'blade' ? '#5ff0e0' : '#b8f04a', 1.5, sty === 'blade' ? '#5ff0e0' : '#b8f04a');
      break; }
    case 'slam': { const T = SLAM.chargeT / it.rate, inWin = s.holding && s.held >= T && s.held <= T + st.win, sour = s.holding && s.held > T + st.win, col = sour ? '#ff6a4a' : inWin ? '#ffe35a' : W;
      line(-14, -6, 0, 6, col, 3); line(14, -6, 0, 6, col, 3); if (s.holding) { const cc = 2 * Math.PI * 20; circ(0, 0, 20, col, 3, 'none', `${f(cc * s.charge)} ${f(cc)}`); } break; }
    case 'quill': { line(0, -r - 10, 0, -r - 3, W, 2); line(0, r + 3, 0, r + 10, W, 2); line(-r - 6, 0, -r - 2, 0, W, 2); line(r + 2, 0, r + 6, 0, W, 2); circ(0, 0, 1.5, W, 1, W); break; }
    case 'spit': circ(0, 0, r + 4, W, 2); circ(0, 0, 1.6, W, 1, W); break;
    case 'lob': circ(0, 0, r + 4, W, 2); circ(0, 0, r + 9, W, 1.2, 'none', '4 4'); circ(0, 0, 1.6, W, 1, W); break;
    case 'spine': line(-18, 4, 18, 4, W, 2.5); line(-6, -4, 0, 4, W, 2); line(6, -4, 0, 4, W, 2); break;
  }
  return parts.join('');
}

// The ten Veyl and Gloam item families in three dimensions, one block each: the piece each family puts on the driven body's own view model
// (shaped by the family, sized and placed by that body's model, changed by its maker, with a band of its grade's colour), its own animation set
// (draw, idle, wind-up, release, recovery, right mouse in and out, vent or gland rest, a hit in the window or a missed one, a swap), the
// stroke or shot it sends (with its own flight motion and trail), and its own mark and burst where it lands, on a body and on the ground.
// For show only: show.ts calls in here only where a person looks (never on the match server or headless), with Math.random, never the
// seeded dice; every mesh is made the first time it is needed. Nothing here reads or changes the match.
// The table at the foot (FAMILY_SHOW) names each family's functions; test/sides.ts checks that every family has all of them and that no two
// families share one.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Game } from '../game';
import { L_VM, toonMaterial, heldMaterial } from '../gfx';
import { h as groundH } from '../terrain';
import type { SideFamily } from './table';
import { GRADES, MAKERS, gradeIndex, type TuneItem } from '../loot/items';

// ---------------------------------------------------------------- shared helpers (every family's own functions use these, none shares a builder)
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const GEO: Record<string, THREE.BufferGeometry> = {};
const geo = <T extends THREE.BufferGeometry>(k: string, make: () => T): T => (GEO[k] ||= make()) as T;
const MATS: Record<string, THREE.Material> = {};
/** A solid part in the hand (the toon look of the view model). */
const solid = (color: string, emis = .3) => (MATS['s' + color + emis] ||= heldMaterial(toonMaterial(null, { color, emis, hatch: 0 }))) as THREE.Material;
/** A glowing part, in the hand or in the world. */
const glowM = (color: number, a = .85, add = true) => (MATS['g' + color + a + add] ||= new THREE.MeshBasicMaterial({ color, transparent: true, opacity: a, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide }));
/** A material of its own (it fades on its own). */
const fadeM = (color: number, a = .9, add = false) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: a, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide });
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const onVm = (o: THREE.Object3D) => { o.traverse(c => { c.layers.set(L_VM); (c as THREE.Mesh).frustumCulled = false; (c as THREE.Mesh).renderOrder = 20; }); return o; };
/** Which maker (0, 1, 2; -1 for the body's own stock) and the grade's colour. */
export function makerOf(it: TuneItem): { mk: number; grade: string; gi: number } {
  const side = it.side as 1 | 2, mk = it.grade === 'stock' ? -1 : MAKERS[side].indexOf(it.maker), gi = it.grade === 'stock' ? -1 : gradeIndex(it.grade);
  return { mk, gi, grade: gi >= 0 ? GRADES[gi].color : '#9a9a94' };
}
/** The grade band: a thin ring of the grade's colour (brighter grades glow). */
function band(color: string, r: number, gi: number) { const o = mesh(geo('band', () => new THREE.TorusGeometry(1, .14, 6, 20)), solid(color, .5 + .1 * Math.max(0, gi))); return S(o, r); }   // S: the animations put parts back to this scale

/** What an animation reads, worked out once a frame by show.ts from the weapon's state. Each number is 0 to 1. */
export interface Phase {
  t: number; dt: number; /** draw: 0 just drawn, 1 settled (also after a swap of item). */ draw: number; /** a swap of item a moment ago. */ swap: number;
  wind: number; /** release kick. */ rel: number; /** recovery after a release. */ rec: number; rmb: number; /** vent progress, -1 when not venting. */ vent: number;
  rest: number; good: number; miss: number; heat: number; gland: number; charge: number; step: number; moving: number;
}
/** A family's piece: its root (added to the body's view model) and its parts, which its animation moves. */
export interface Piece { root: THREE.Group; p: Record<string, THREE.Object3D>; base: Record<string, THREE.Vector3>; mk: number }
const piece = (parts: Record<string, THREE.Object3D>, mk: number): Piece => {
  const root = new THREE.Group(); for (const k in parts) if (!parts[k].parent) root.add(parts[k]);
  if (mk < 0 && parts.extra) parts.extra.visible = false;   // the body's own stock piece has no maker's mark
  const base: Record<string, THREE.Vector3> = {}; for (const k in parts) base[k] = parts[k].position.clone(); return { root, p: parts, base, mk };
};
const back = (P: Piece) => { for (const k in P.p) { P.p[k].position.copy(P.base[k]); P.p[k].rotation.set(0, 0, 0); P.p[k].scale.setScalar(P.p[k].userData.s ?? 1); } };
const S = (o: THREE.Object3D, s: number) => { o.scale.setScalar(s); o.userData.s = s; return o; };

// ---------------------------------------------------------------- strokes and shots in the world: one live list per game
interface Live { o: THREE.Object3D; t: number; life: number; step: (l: Live, dt: number) => boolean; v?: THREE.Vector3; data?: any }
const LIVE = new WeakMap<Game, Live[]>();
const lives = (g: Game) => { let a = LIVE.get(g); if (!a) LIVE.set(g, a = []); return a; };
function spawn(g: Game, o: THREE.Object3D, life: number, step: Live['step'], data?: any): Live { const l: Live = { o, t: 0, life, step, data }; g.scene.add(o); const a = lives(g); a.push(l); if (a.length > 160) { const x = a.shift()!; x.o.parent?.remove(x.o); } return l; }
/** Moves every stroke, shot and mark on, and drops the finished ones. show.ts calls it once a drawn frame. */
export function kitFrame(g: Game, dt: number) {
  const a = LIVE.get(g); if (!a) return;
  for (let i = a.length - 1; i >= 0; i--) { const l = a[i]; l.t += dt; if (l.t >= l.life || !l.step(l, dt)) { l.o.parent?.remove(l.o); l.o.traverse(c => { const m = (c as THREE.Mesh).material as THREE.Material; if (m && (m as any).userData?.own) m.dispose(); }); a.splice(i, 1); } }
}
const own = (m: THREE.Material) => { m.userData.own = true; return m; };
const fade = (l: Live, from = .6) => { const k = l.t / l.life, a = k < from ? 1 : 1 - (k - from) / (1 - from); l.o.traverse(c => { const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial; if (m && m.userData?.own) m.opacity = (m.userData.a ?? 1) * a; }); };
const ownFade = (color: number, a = .9, add = false) => { const m = fadeM(color, a, add); m.userData.own = true; m.userData.a = a; return m; };
/** A mark lying flat on the ground (rotated by `yaw`), fading out over its life. */
const flat = (g: Game, o: THREE.Object3D, x: number, z: number, yaw: number, life: number) => { o.position.set(x, groundH(x, z) + .04, z); o.rotation.y = yaw; spawn(g, o, life, l => { fade(l, .7); return true; }); };
const isGround = (p: THREE.Vector3) => p.y - groundH(p.x, p.z) < .25;
/** A trail of fading specks behind a moving thing. */
function trailDot(g: Game, p: THREE.Vector3, color: number, size: number, life: number, rise = 0) {
  const o = mesh(geo('speck', () => new THREE.IcosahedronGeometry(1, 0)), ownFade(color, .8, true)); o.position.copy(p); o.scale.setScalar(size);
  spawn(g, o, life, (l, dt) => { fade(l, .2); o.scale.multiplyScalar(1 - dt * 2); o.position.y += rise * dt; return true; });
}
const dirOf = (a: THREE.Vector3, b: THREE.Vector3) => b.clone().sub(a).normalize();
const lookAlong = (o: THREE.Object3D, d: THREE.Vector3) => o.quaternion.setFromUnitVectors(V3(0, 0, 1), d.clone().normalize());

// ================================================================ VEYL
// ---------------------------------------------------------------- Edge (Cantor, Mute): a singing blade along the forearm
function edgePiece(kind: string, it: TuneItem): Piece {
  const { mk, grade, gi } = makerOf(it), long = kind === 'mute' ? 1.25 : 1, c = mk === 0 ? '#9fe8ff' : mk === 1 ? '#c8b4ff' : '#e8fbff';
  const blade = mesh(geo('edgeBlade', () => { const g = new THREE.OctahedronGeometry(1, 0); g.scale(.05, .02, .42); return g; }), solid(c, .55), 0, .02, -.3 * long); S(blade, long);
  const guard = mesh(geo('edgeGuard', () => new THREE.BoxGeometry(.14, .02, .03)), solid('#4a3b7a', .2), 0, 0, -.05);
  // the maker: Low Choir a heavy back spine, Quick Choir two thin fins, Still Choir a long ringed tang
  const extra = mk === 0 ? mesh(geo('edgeSpine', () => new THREE.BoxGeometry(.02, .05, .5)), solid('#6f5fb0', .2), 0, .04, -.28) : mk === 1 ? mesh(geo('edgeFins', () => { const g = new THREE.ConeGeometry(.02, .16, 3); g.rotateX(Math.PI / 2); return g; }), solid('#c8b4ff', .5), .05, 0, -.18) : mesh(geo('edgeTang', () => new THREE.TorusGeometry(.03, .008, 5, 10)), solid('#ffffff', .6), 0, 0, -.62 * long);
  const gb = band(grade, .045, gi); gb.position.set(0, 0, -.08);
  return piece({ blade, guard, extra, gb }, mk);
}
function edgeAnim(P: Piece, A: Phase) {
  back(P); const { blade, guard, extra } = P.p, sw = A.wind > 0 ? -A.wind : A.rel;
  P.root.position.y = -.25 * (1 - A.draw) + .01 * Math.sin(A.t * 1.6); P.root.rotation.z = -.6 * (1 - A.draw) - .5 * A.swap;
  blade.rotation.z = sw * (A.step === 1 ? -1.1 : A.step === 2 ? 0 : 1.1); blade.rotation.x = A.step === 2 ? -sw * 1.2 : 0; blade.position.z -= .06 * A.rec;
  extra.rotation.z = blade.rotation.z; extra.rotation.x = blade.rotation.x; guard.rotation.z = blade.rotation.z * .5;
  if (A.good > 0) blade.scale.setScalar((blade.userData.s ?? 1) * (1 + .25 * A.good)); if (A.miss > 0) blade.position.x += .02 * Math.sin(A.t * 70) * A.miss;
  if (A.vent >= 0) { blade.rotation.y = A.vent * 6.28; } P.root.position.x = .03 * A.rmb;   // right mouse: the lunge stance pulls the blade in line
}
function edgeShot(g: Game, at: THREE.Vector3, to: THREE.Vector3, k: number) {
  // a crescent of light swept across the front, its side by the chain step
  const o = mesh(geo('edgeArc', () => new THREE.TorusGeometry(.9, .05, 4, 24, Math.PI * .8)), ownFade(0xbff6ff, .9, true)); const d = dirOf(at, to); o.position.copy(to); lookAlong(o, d); o.rotateZ(k === 2 ? Math.PI / 2 : k === 1 ? Math.PI : 0);
  spawn(g, o, .18, (l, dt) => { o.rotateOnAxis(V3(0, 0, 1), (k === 1 ? -1 : 1) * dt * 14); fade(l, .3); return true; });
}
function edgeMark(g: Game, p: THREE.Vector3, body: boolean) {
  if (body) { const fx = g.fx as any; fx.spray(p, V3(0, 1, 0), 8, 2, 7, 1, .016); fx.star(p, .5, 5, .1); return; }
  const o = new THREE.Group(); for (const r of [.7, -.7]) { const s = mesh(geo('edgeCut', () => new THREE.PlaneGeometry(.06, .9)), ownFade(0x6ad8ff, .8)); s.rotation.x = -Math.PI / 2; s.rotation.z = r; o.add(s); } flat(g, o, p.x, p.z, rnd(0, 3), 6);
}

// ---------------------------------------------------------------- Reed (Prism, Omen, Chord, Cantus): a lens on a reed tube that pours a beam
function reedPiece(kind: string, it: TuneItem): Piece {
  const { mk, grade, gi } = makerOf(it), big = kind === 'cantus' ? 1.2 : kind === 'chord' ? 1.1 : 1;
  const tube = mesh(geo('reedTube', () => { const g = new THREE.CylinderGeometry(.025, .035, .36, 8); g.rotateX(Math.PI / 2); return g; }), solid('#5b4aa0', .25), 0, 0, -.2); S(tube, big);
  const lens = mesh(geo('reedLens', () => new THREE.CircleGeometry(.055, 16)), glowM(0x9ffff0, .8), 0, 0, -.4 * big);
  const rim = mesh(geo('reedRim', () => new THREE.TorusGeometry(.06, .01, 6, 18)), solid('#e8fbff', .6), 0, 0, -.4 * big);
  // maker: Low Choir a wide second lens, Quick Choir three short vanes, Still Choir a long sight rail
  const extra = mk === 0 ? mesh(geo('reedLens2', () => new THREE.TorusGeometry(.085, .008, 5, 18)), solid('#9fe8ff', .5), 0, 0, -.34 * big) : mk === 1 ? mesh(geo('reedVanes', () => new THREE.ConeGeometry(.06, .05, 3)), solid('#c8b4ff', .5), 0, 0, -.12) : mesh(geo('reedRail', () => new THREE.BoxGeometry(.01, .01, .4)), solid('#ffffff', .6), 0, .045, -.2);
  const gb = band(grade, .038, gi); gb.position.set(0, 0, -.05);
  return piece({ tube, lens, rim, extra, gb }, mk);
}
function reedAnim(P: Piece, A: Phase) {
  back(P); const { lens, rim, extra, tube } = P.p;
  P.root.position.y = -.2 * (1 - A.draw) + .006 * Math.sin(A.t * 2.2); P.root.rotation.y = .8 * A.swap;
  lens.scale.setScalar(1 + .4 * A.heat + .5 * A.rel); (lens as THREE.Mesh).rotation.z = A.t * (1 + 6 * A.rel);
  rim.rotation.z = -A.t * 2; extra.rotation.z = A.t * (A.rmb > .5 ? 4 : 1); tube.position.z += .03 * A.rel - .04 * A.rmb;   // right mouse: Focus draws the tube in to the eye
  if (A.vent >= 0) { lens.scale.setScalar(1 + A.vent * .8); rim.rotation.x = A.vent * 3; } if (A.miss > 0) rim.position.y = .01 * Math.sin(A.t * 60);
  if (A.good > 0) extra.scale.setScalar(1 + A.good * .6);
}
function reedShot(g: Game, at: THREE.Vector3, to: THREE.Vector3, k: number) {
  // the beam: three rings that run down it from the lens to where it lands, faster as the lock builds
  const d = dirOf(at, to), len = at.distanceTo(to);
  for (let i = 0; i < 3; i++) { const o = mesh(geo('reedRing', () => new THREE.TorusGeometry(.12, .015, 4, 14)), ownFade(k >= 1 ? 0xf4fffd : 0x5ff0e0, .85, true)); lookAlong(o, d); o.position.copy(at);
    spawn(g, o, .14, l => { o.position.copy(at).addScaledVector(d, len * Math.min(1, (l.t / l.life) * (1 + i * .3))); o.scale.setScalar(1 - .5 * l.t / l.life); fade(l, .5); return true; }); }
}
function reedMark(g: Game, p: THREE.Vector3, body: boolean) {
  if (body) { (g.fx as any).spray(p, V3(0, 1, 0), 2, 2, 3, 1.2, .012); return; }
  if (Math.random() < .3) { const o = mesh(geo('reedScorch', () => new THREE.CircleGeometry(.35, 10)), ownFade(0x1a3a44, .55)); o.rotation.x = -Math.PI / 2; flat(g, o, p.x + rnd(-.1, .1), p.z + rnd(-.1, .1), 0, 4); }
}

// ---------------------------------------------------------------- Bow (Lancer, Tuner, Bell): two crystal limbs and a string of light
function bowPiece(kind: string, it: TuneItem): Piece {
  const { mk, grade, gi } = makerOf(it), w = kind === 'bell' ? .8 : kind === 'tuner' ? .9 : 1.1;
  const limbs = mesh(geo('bowLimbs', () => new THREE.TorusGeometry(.18, .012, 5, 24, Math.PI * .8)), solid('#9fe8ff', .5), 0, 0, -.32); limbs.rotation.z = Math.PI * .1; S(limbs, w);
  const string = mesh(geo('bowString', () => new THREE.BoxGeometry(.004, .3, .004)), glowM(0xf4fffd, .9), 0, 0, -.28); S(string, w);
  const nock = mesh(geo('bowNock', () => { const g = new THREE.OctahedronGeometry(.025, 0); g.scale(1, 1, 3); return g; }), glowM(0x8ff2ff, .9), 0, 0, -.3);
  // maker: Low Choir a heavy grip, Quick Choir a pair of short horns, Still Choir a sight ring
  const extra = mk === 0 ? mesh(geo('bowGrip', () => new THREE.BoxGeometry(.04, .09, .05)), solid('#4a3b7a', .2), 0, 0, -.33) : mk === 1 ? mesh(geo('bowHorn', () => new THREE.ConeGeometry(.015, .08, 4)), solid('#c8b4ff', .5), 0, .17, -.32) : mesh(geo('bowSight', () => new THREE.TorusGeometry(.03, .005, 5, 12)), solid('#ffffff', .6), 0, .06, -.38);
  const gb = band(grade, .03, gi); gb.position.set(0, -.04, -.33);
  return piece({ limbs, string, nock, extra, gb }, mk);
}
function bowAnim(P: Piece, A: Phase) {
  back(P); const { limbs, string, nock } = P.p, pull = A.charge;
  P.root.position.y = -.22 * (1 - A.draw) + .004 * Math.sin(A.t * 1.3); P.root.rotation.z = -1.2 * A.swap;
  string.position.z += .1 * pull; nock.position.z += .1 * pull; limbs.scale.set((limbs.userData.s ?? 1) * (1 - .12 * pull), limbs.userData.s ?? 1, 1);
  if (A.charge >= 1) nock.scale.setScalar(1 + .3 * Math.sin(A.t * 40));   // the window is open: the nock trembles bright
  nock.visible = A.rel < .5; string.rotation.z = .3 * A.rel * Math.sin(A.t * 50);   // a released string hums
  P.root.rotation.x = .15 * A.rmb; if (A.good > 0) limbs.scale.setScalar((limbs.userData.s ?? 1) * (1 + .15 * A.good)); if (A.miss > 0) limbs.rotation.z += -.3 * A.miss;
  if (A.vent >= 0) string.scale.set(1, 1 - .6 * Math.sin(A.vent * Math.PI), 1);
}
function bowShot(g: Game, at: THREE.Vector3, to: THREE.Vector3, k: number) {
  // the charged bolt: a long crystal that flies, turning, with sparks behind
  const o = mesh(geo('bowBolt', () => { const g = new THREE.OctahedronGeometry(.08, 0); g.scale(.6, .6, 4); return g; }), ownFade(k >= 1 ? 0xf4fffd : 0x8ff2ff, .95, true)); const d = dirOf(at, to), len = at.distanceTo(to); lookAlong(o, d); o.position.copy(at);
  spawn(g, o, Math.max(.05, len / 160), l => { const f = l.t / l.life; o.position.copy(at).addScaledVector(d, len * f); o.rotateZ(.6); if (Math.random() < .8) trailDot(g, o.position, 0x9ffff0, .04, .25); return true; });
}
function bowMark(g: Game, p: THREE.Vector3, body: boolean) {
  const fx = g.fx as any; if (body) { fx.star(p, .7, 5, .14); fx.spray(p, V3(0, 1, 0), 10, 2, 9, .7, .02); return; }
  const o = mesh(geo('bowStar', () => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .12 : .5, a = i / 10 * Math.PI * 2; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(r, 0); } return new THREE.ShapeGeometry(s); }), ownFade(0x6ad8ff, .7)); o.rotation.x = -Math.PI / 2; flat(g, o, p.x, p.z, rnd(0, 3), 7);
}

// ---------------------------------------------------------------- Chime (Warden, Reedwalker): a bell and its clapper
function chimePiece(kind: string, it: TuneItem): Piece {
  const { mk, grade, gi } = makerOf(it), big = kind === 'warden' ? 1.3 : 1;
  // the bell (stage 15): a turned shape with a rounded crown, a waist and a flared lip, closed and with a wall, in a deep violet with a pale lip
  // ring (it was an open pale cone, which read as a stand-in at the bottom of the screen)
  const bell = mesh(geo('chimeBellT', () => new THREE.LatheGeometry([[0, .075], [.028, .072], [.044, .058], [.05, .03], [.054, 0], [.066, -.036], [.095, -.062], [.112, -.07], [.106, -.074], [.088, -.064], [.058, -.04], [.044, -.004], [.038, .03], [.024, .052], [0, .056]].map(([x, y]) => new THREE.Vector2(x, y)), 16)), solid('#7a5cc4', .3), 0, 0, -.34); S(bell, big);
  bell.add(mesh(geo('chimeLip', () => { const g = new THREE.TorusGeometry(.109, .007, 5, 24); g.rotateX(Math.PI / 2); return g; }), solid('#ece0ff', .5), 0, -.071, 0));
  const clap = mesh(geo('chimeClap', () => new THREE.SphereGeometry(.025, 8, 6)), glowM(0xf4fffd, .9), 0, -.06, -.34);
  const hang = mesh(geo('chimeHang', () => new THREE.TorusGeometry(.03, .008, 5, 12)), solid('#4a3b7a', .2), 0, .08 * big, -.34);
  // maker: Low Choir a second, wider bell, Quick Choir three small bells, Still Choir a long stem
  const extra = mk === 0 ? mesh(geo('chimeBell2', () => new THREE.CylinderGeometry(.11, .15, .03, 14, 1, true)), solid('#9fe8ff', .5), 0, -.08, -.34) : mk === 1 ? mesh(geo('chimeTiny', () => new THREE.ConeGeometry(.025, .04, 8, 1, true)), solid('#ffffff', .6), .09, 0, -.3) : mesh(geo('chimeStem', () => new THREE.CylinderGeometry(.006, .006, .2, 5)), solid('#ffffff', .6), 0, .18, -.34);
  const gb = band(grade, .05, gi); gb.position.set(0, .05, -.34); gb.rotation.x = Math.PI / 2;
  return piece({ bell, clap, hang, extra, gb }, mk);
}
function chimeAnim(P: Piece, A: Phase) {
  back(P); const { bell, clap, extra } = P.p;
  P.root.position.y = -.25 * (1 - A.draw) + .01 * Math.sin(A.t * .9); P.root.rotation.x = -.8 * A.swap;
  P.root.position.y += .08 * A.charge - .12 * A.rel; bell.rotation.x = -.5 * A.charge + .8 * A.rel;   // wind-up raises the bell, the slam brings it down
  clap.position.x = .03 * Math.sin(A.t * (A.charge >= 1 ? 30 : 3)); extra.rotation.y = A.t * .5;
  if (A.good > 0) bell.scale.setScalar((bell.userData.s ?? 1) * (1 + .3 * A.good)); if (A.miss > 0) bell.rotation.z = .3 * Math.sin(A.t * 40) * A.miss;
  if (A.vent >= 0) clap.scale.setScalar(1 + 2 * Math.sin(A.vent * Math.PI)); P.root.position.z = .04 * A.rmb;
}
function chimeShot(g: Game, at: THREE.Vector3, _to: THREE.Vector3, k: number) {
  // the slam wave: a ring that rolls out along the ground with crystal shards standing up behind it
  const R = k >= 1 ? 5.5 : 3.5, o = new THREE.Group(), ring = mesh(geo('chimeWave', () => { const g = new THREE.TorusGeometry(1, .08, 5, 36); g.rotateX(Math.PI / 2); return g; }), ownFade(k >= 1 ? 0xf4fffd : 0xb58cff, .9, true)); o.add(ring);
  o.position.set(at.x, groundH(at.x, at.z) + .15, at.z); spawn(g, o, .5, (l) => { const f = l.t / l.life; ring.scale.setScalar(.3 + R * f); ring.position.y = .3 * Math.sin(f * Math.PI); fade(l, .4); return true; });
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28 + rnd(-.2, .2), s = mesh(geo('chimeShard', () => new THREE.ConeGeometry(.12, .7, 4)), ownFade(0x9fe8ff, .9)); const r = R * rnd(.5, .9), x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r; s.position.set(x, groundH(x, z) - .4, z);
    spawn(g, s, .9, l => { const f = l.t / l.life; s.position.y = groundH(x, z) - .4 + .7 * Math.sin(Math.min(1, f * 2) * Math.PI / 2) - (f > .6 ? (f - .6) * 1.5 : 0); fade(l, .6); return true; }); }
}
function chimeMark(g: Game, p: THREE.Vector3, body: boolean) {
  if (body) { (g.fx as any).spray(p, V3(0, 1, 0), 6, 9, 5, .9, .02); return; }
  const o = mesh(geo('chimeCrack', () => new THREE.RingGeometry(.8, 1, 24, 1, 0, Math.PI * 1.6)), ownFade(0x3a2f5a, .6)); o.rotation.x = -Math.PI / 2; flat(g, o, p.x, p.z, rnd(0, 6), 9);
}

// ---------------------------------------------------------------- Pipe (Swift, Shard): two pipes side by side
function pipePiece(kind: string, it: TuneItem): Piece {
  const { mk, grade, gi } = makerOf(it), sm = kind === 'shard' ? .75 : 1;
  const mkPipe = (x: number) => { const o = mesh(geo('pipeTube', () => { const g = new THREE.CylinderGeometry(.018, .022, .3, 8, 1, true); g.rotateX(Math.PI / 2); return g; }), solid('#9fe8ff', .45), x, 0, -.25); return S(o, sm); };
  const left = mkPipe(-.035), right = mkPipe(.035), tipL = mesh(geo('pipeTip', () => new THREE.SphereGeometry(.018, 8, 6)), glowM(0x8ff2ff, .9), -.035, 0, -.41), tipR = mesh(geo('pipeTip', () => new THREE.SphereGeometry(.018, 8, 6)), glowM(0x8ff2ff, .9), .035, 0, -.41);
  // maker: Low Choir a thick yoke, Quick Choir a third short pipe, Still Choir a long shroud
  const extra = mk === 0 ? mesh(geo('pipeYoke', () => new THREE.BoxGeometry(.12, .03, .04)), solid('#4a3b7a', .2), 0, 0, -.2) : mk === 1 ? mesh(geo('pipeThird', () => { const g = new THREE.CylinderGeometry(.012, .012, .16, 6); g.rotateX(Math.PI / 2); return g; }), solid('#c8b4ff', .5), 0, .035, -.2) : mesh(geo('pipeShroud', () => { const g = new THREE.CylinderGeometry(.06, .06, .12, 10, 1, true); g.rotateX(Math.PI / 2); return g; }), solid('#e8fbff', .4), 0, 0, -.36);
  const gb = band(grade, .03, gi); gb.position.set(0, -.03, -.15);
  return piece({ left, right, tipL, tipR, extra, gb }, mk);
}
function pipeAnim(P: Piece, A: Phase) {
  back(P); const { left, right, tipL, tipR, extra } = P.p, odd = Math.floor(A.t * 12) % 2;
  P.root.position.y = -.2 * (1 - A.draw) + .005 * Math.sin(A.t * 3); P.root.rotation.z = 1.4 * A.swap;
  left.position.z += .03 * A.rel * (odd ? 1 : 0); right.position.z += .03 * A.rel * (odd ? 0 : 1);   // the pipes kick in turn
  tipL.scale.setScalar(1 + A.heat + (A.rel * (odd ? 1.5 : 0))); tipR.scale.setScalar(1 + A.heat + (A.rel * (odd ? 0 : 1.5)));
  P.root.rotation.z += .2 * A.rmb; extra.rotation.z = A.t * (1 + A.charge * 8);
  if (A.vent >= 0) { left.position.x -= .02 * Math.sin(A.vent * Math.PI); right.position.x += .02 * Math.sin(A.vent * Math.PI); }
  if (A.good > 0) extra.scale.setScalar(1 + .4 * A.good); if (A.miss > 0) P.root.rotation.x = .1 * A.miss;
}
function pipeShot(g: Game, at: THREE.Vector3, to: THREE.Vector3, k: number) {
  // the paired pulse: two small orbs that braid round each other on the way
  const d = dirOf(at, to), len = at.distanceTo(to), side = V3().crossVectors(d, V3(0, 1, 0)).normalize(), up = V3().crossVectors(side, d);
  for (const ph of [0, Math.PI]) { const o = mesh(geo('pipeOrb', () => new THREE.IcosahedronGeometry(.06, 1)), ownFade(k > .5 ? 0xffe35a : 0x8ff2ff, .95, true));
    spawn(g, o, Math.max(.05, len / 120), l => { const f = l.t / l.life, a = f * 12 + ph; o.position.copy(at).addScaledVector(d, len * f).addScaledVector(side, Math.cos(a) * .12).addScaledVector(up, Math.sin(a) * .12); if (Math.random() < .5) trailDot(g, o.position, 0x5ff0e0, .025, .15); return true; }); }
}
function pipeMark(g: Game, p: THREE.Vector3, body: boolean) {
  if (body) { (g.fx as any).spray(p, V3(0, 1, 0), 3, 2, 4, 1, .014); return; }
  if (Math.random() < .5) { const o = new THREE.Group(); for (const x of [-.12, .12]) { const c = mesh(geo('pipeDot', () => new THREE.CircleGeometry(.08, 8)), ownFade(0x2a6a7a, .7)); c.rotation.x = -Math.PI / 2; c.position.x = x; o.add(c); } flat(g, o, p.x, p.z, rnd(0, 3), 5); }
}

// ================================================================ GLOAM
// ---------------------------------------------------------------- Fang (Snapper, Pup, Husk, Gnatwing): fang caps on the jaws
function fangPiece(kind: string, it: TuneItem): Piece {
  const { mk, grade, gi } = makerOf(it), sz = kind === 'pup' ? .7 : kind === 'gnatwing' ? .8 : kind === 'husk' ? .9 : 1;
  const mkFang = (x: number) => { const o = mesh(geo('fangCap', () => { const g = new THREE.ConeGeometry(.03, .14, 5); g.rotateX(Math.PI * .6); return g; }), solid('#f2ead2', .3), x, -.05, -.32); return S(o, sz); };
  const fl = mkFang(-.07), fr = mkFang(.07);
  // maker: Old Brood one long hooked fang each side, Young Brood a row of small teeth, Deep Brood a ridge of bony plates
  const extra = mk === 0 ? mesh(geo('fangHook', () => new THREE.TorusGeometry(.05, .01, 4, 10, Math.PI)), solid('#e6d9b0', .3), 0, -.08, -.32) : mk === 1 ? mesh(geo('fangRow', () => new THREE.ConeGeometry(.012, .04, 4)), solid('#ffffff', .4), 0, -.06, -.3) : mesh(geo('fangPlate', () => new THREE.BoxGeometry(.16, .02, .04)), solid('#6b5a3a', .2), 0, -.02, -.28);
  const gb = band(grade, .03, gi); gb.position.set(0, -.07, -.27); gb.rotation.x = Math.PI / 2;
  return piece({ fl, fr, extra, gb }, mk);
}
function fangAnim(P: Piece, A: Phase) {
  back(P); const { fl, fr, extra } = P.p, open = Math.max(A.wind, A.charge * .8, .1 * (1 + Math.sin(A.t * 2))), shut = A.rel;
  P.root.position.y = -.2 * (1 - A.draw) + .008 * Math.sin(A.t * 4) * (A.moving ? 2 : 1); P.root.rotation.x = .6 * A.swap;
  fl.rotation.z = .5 * open - .3 * shut; fr.rotation.z = -.5 * open + .3 * shut; fl.position.x -= .03 * open; fr.position.x += .03 * open;
  P.root.position.z = -.05 * A.charge + .04 * A.rec; P.root.rotation.x += -.3 * A.rmb * A.charge;   // the pounce crouch: lowered, jaws wide
  if (A.good > 0) extra.scale.setScalar(1 + .4 * A.good); if (A.miss > 0) P.root.rotation.z = .2 * Math.sin(A.t * 30) * A.miss;
}
function fangShot(g: Game, _from: THREE.Vector3, at: THREE.Vector3, k: number) {
  // two curved jaws of light that snap shut where the bite lands
  for (const s of [1, -1]) { const o = mesh(geo('fangJaw', () => new THREE.TorusGeometry(.4, .04, 4, 12, Math.PI * .7)), ownFade(k >= 3 ? 0xffe35a : 0xd8ff6a, .9, true)); o.position.copy(at); o.rotation.set(0, g.yaw, s > 0 ? .4 : Math.PI - .4);
    spawn(g, o, .16, l => { const f = l.t / l.life; o.rotation.z = (s > 0 ? .4 : Math.PI - .4) + s * f * 1.3; fade(l, .4); return true; }); }
}
function fangMark(g: Game, p: THREE.Vector3, body: boolean) {
  if (body) { const fx = g.fx as any; fx.spray(p, V3(0, 1, 0), 7, 3, 6, .6, .03); return; }
  const o = new THREE.Group(); for (let i = 0; i < 8; i++) { const a = (i % 4) / 3 * 1.6 - .8, r = i < 4 ? .35 : -.35; const c = mesh(geo('fangDot', () => new THREE.CircleGeometry(.05, 6)), ownFade(0x3a2a18, .7)); c.rotation.x = -Math.PI / 2; c.position.set(Math.sin(a) * .35, 0, r * Math.cos(a)); o.add(c); } flat(g, o, p.x, p.z, g.yaw, 8);
}

// ---------------------------------------------------------------- Tusk (Mulcher): a pair of great curved tusks
function tuskPiece(_kind: string, it: TuneItem): Piece {
  const { mk, grade, gi } = makerOf(it);
  const mkTusk = (s: number) => { const o = mesh(geo('tuskHorn', () => new THREE.TorusGeometry(.14, .025, 5, 12, Math.PI * .7)), solid('#efe4c4', .3), s * .12, -.12, -.36); o.rotation.set(0, s > 0 ? 0 : Math.PI, -.4); return o; };
  const tl = mkTusk(-1), tr = mkTusk(1);
  // maker: Old Brood ringed bases, Young Brood forked tips, Deep Brood a heavy brow plate
  const extra = mk === 0 ? mesh(geo('tuskRing', () => new THREE.TorusGeometry(.04, .012, 5, 10)), solid('#8a6a3a', .2), 0, -.12, -.3) : mk === 1 ? mesh(geo('tuskFork', () => new THREE.ConeGeometry(.015, .07, 4)), solid('#ffffff', .4), 0, -.04, -.42) : mesh(geo('tuskBrow', () => new THREE.BoxGeometry(.26, .03, .08)), solid('#5a4a30', .2), 0, -.03, -.3);
  const gb = band(grade, .035, gi); gb.position.set(0, -.12, -.28); gb.rotation.x = Math.PI / 2;
  return piece({ tl, tr, extra, gb }, mk);
}
function tuskAnim(P: Piece, A: Phase) {
  back(P); const { tl, tr, extra } = P.p, sweep = A.wind > 0 ? -A.wind : A.rel, dirn = A.step === 1 ? -1 : 1;
  P.root.position.y = -.3 * (1 - A.draw) + .012 * Math.sin(A.t * 1.2) * (A.moving ? 2.5 : 1); P.root.rotation.y = -.9 * A.swap;
  P.root.rotation.y += dirn * .6 * sweep; P.root.rotation.x = A.step === 2 ? -.5 * sweep : 0;   // each sweep goes its own way; the third comes down
  tl.rotation.z = -.4 + .2 * Math.sin(A.t * 1.5); tr.rotation.z = -.4 - .2 * Math.sin(A.t * 1.5); P.root.position.z = -.08 * A.rmb;   // the charge: head down
  if (A.good > 0) { tl.scale.setScalar(1 + .2 * A.good); tr.scale.setScalar(1 + .2 * A.good); } if (A.miss > 0) extra.rotation.z = .4 * A.miss;
}
function tuskShot(g: Game, _from: THREE.Vector3, at: THREE.Vector3, k: number) {
  // a wide, low sweep of dust and bone colour along the ground in front
  const o = mesh(geo('tuskSweep', () => { const g = new THREE.RingGeometry(1.6, 2.6, 20, 1, -Math.PI * .45, Math.PI * .9); g.rotateX(-Math.PI / 2); return g; }), ownFade(0xefe4c4, .6, false)); o.position.set(at.x, groundH(at.x, at.z) + .5, at.z); o.rotation.y = g.yaw - Math.PI / 2;
  spawn(g, o, .22, (l, dt) => { o.rotation.y += (k === 2 ? -1 : 1) * dt * 7; fade(l, .3); return true; }); (g.fx as any).dust(at.x, at.z, 1.6, 6);
}
function tuskMark(g: Game, p: THREE.Vector3, body: boolean) {
  if (body) { const fx = g.fx as any; fx.spray(p, V3(0, 1, 0), 9, 7, 5, 1.1, .035); fx.dust(p.x, p.z, .8, 3); return; }
  const o = mesh(geo('tuskGouge', () => new THREE.PlaneGeometry(.25, 2.2)), ownFade(0x3a2a18, .55)); o.rotation.x = -Math.PI / 2; flat(g, o, p.x, p.z, g.yaw + Math.PI / 2, 9);
}

// ---------------------------------------------------------------- Quill (Quillback, Needler): a rack of quills on the back of the throat
function quillPiece(kind: string, it: TuneItem): Piece {
  const { mk, grade, gi } = makerOf(it), n = kind === 'needler' ? 7 : 5, rack = new THREE.Group(); rack.position.set(0, .02, -.3);
  for (let i = 0; i < n; i++) { const q = mesh(geo('quillSpike', () => { const g = new THREE.ConeGeometry(.008, .2, 4); g.rotateX(-Math.PI / 2); return g; }), solid('#e9dab2', .3), (i - (n - 1) / 2) * .025, Math.abs(i - (n - 1) / 2) * -.01, 0); q.rotation.z = (i - (n - 1) / 2) * .12; rack.add(q); }
  // maker: Old Brood dark banded quills (a thick collar), Young Brood fletched tips, Deep Brood a long spine down the middle
  const extra = mk === 0 ? mesh(geo('quillCollar', () => new THREE.TorusGeometry(.06, .015, 5, 12)), solid('#5a4a30', .2), 0, .02, -.22) : mk === 1 ? mesh(geo('quillFletch', () => new THREE.PlaneGeometry(.06, .03)), solid('#b8f04a', .5), 0, .06, -.2) : mesh(geo('quillLong', () => { const g = new THREE.ConeGeometry(.01, .34, 4); g.rotateX(-Math.PI / 2); return g; }), solid('#ffffff', .4), 0, .05, -.36);
  const gb = band(grade, .03, gi); gb.position.set(0, .02, -.2);
  return piece({ rack, extra, gb }, mk);
}
function quillAnim(P: Piece, A: Phase) {
  back(P); const { rack, extra } = P.p;
  P.root.position.y = -.2 * (1 - A.draw) + .005 * Math.sin(A.t * 2.5); P.root.rotation.z = .9 * A.swap;
  rack.scale.setScalar(.6 + .4 * A.gland); rack.rotation.x = -.4 * A.rmb + .3 * A.rel;   // braced: the quills rise and fan; a throw snaps them back
  rack.children.forEach((q, i) => { q.position.z = (A.rel > 0 && i === Math.floor(A.t * 30) % rack.children.length) ? .05 * A.rel : 0; });
  if (A.rest > 0) rack.rotation.x += .5; if (A.good > 0) extra.scale.setScalar(1 + .5 * A.good); if (A.miss > 0) rack.rotation.y = .3 * Math.sin(A.t * 40) * A.miss;
}
function quillShot(g: Game, at: THREE.Vector3, to: THREE.Vector3, _k: number) {
  // the Needler's spines: a row of bone spikes that burst out of the ground along the line and sink back
  const d = dirOf(at, to); d.y = 0; d.normalize(); const len = Math.max(2, at.distanceTo(to) * 2);
  for (let i = 0; i < 10; i++) { const x = at.x + d.x * (i / 9 - .5) * len, z = at.z + d.z * (i / 9 - .5) * len, s = mesh(geo('quillSpine', () => new THREE.ConeGeometry(.12, 1.1, 5)), ownFade(0xe9dab2, .95)); s.rotation.z = rnd(-.25, .25); s.position.set(x, groundH(x, z) - 1, z);
    spawn(g, s, .7, l => { const f = Math.max(0, l.t - i * .03) / l.life; s.position.y = groundH(x, z) - 1 + 1.2 * Math.sin(Math.min(1, f * 3) * Math.PI / 2) - (f > .5 ? (f - .5) * 2 : 0); fade(l, .6); return true; }); }
}
/** A quill in flight: a shaft with a dark tip and pale fletching, nose along its path. */
function quillFly(g: Game, p: THREE.Vector3): THREE.Object3D {
  const o = new THREE.Group(); o.add(mesh(geo('quillShaft', () => { const g = new THREE.CylinderGeometry(.012, .012, .5, 5); g.rotateX(Math.PI / 2); return g; }), glowM(0xe9dab2, 1, false)), mesh(geo('quillTip', () => { const g = new THREE.ConeGeometry(.025, .1, 5); g.rotateX(Math.PI / 2); return g; }), glowM(0x3a2a18, 1, false), 0, 0, .3), mesh(geo('quillVanes', () => { const a = new THREE.PlaneGeometry(.14, .07); a.rotateY(Math.PI / 2); const b = a.clone(); b.rotateZ(Math.PI / 2); return mergeGeometries([a, b])!; }), glowM(0xb8f04a, .9, false), 0, 0, -.2)); o.position.copy(p);   // two vanes crossed along the shaft, edge-on from behind
  // flight: nose along the path, turning slowly round its length, a thin pale trail
  o.userData.step = (v: THREE.Vector3, dt: number, k = 1) => { if (v.lengthSq() > 1e-6) lookAlong(o, v); o.rotateZ(dt * 9); if (Math.random() < .6 * k) trailDot(g, o.position, 0xe9dab2, .02, .2); }; return o;
}
function quillMark(g: Game, p: THREE.Vector3, body: boolean) {
  if (body) { (g.fx as any).spray(p, V3(0, 1, 0), 5, 6, 5, .5, .016); return; }
  const o = quillFly(g, V3()); o.rotation.x = -1.1; o.rotation.y = g.yaw; o.position.set(p.x, groundH(p.x, p.z) + .15, p.z); spawn(g, o, 8, () => true);   // a quill stays stuck where it fell
}

// ---------------------------------------------------------------- Gland (Keeper, Shellback): a throat sac that swells as it fills
function glandPiece(kind: string, it: TuneItem): Piece {
  const { mk, grade, gi } = makerOf(it), big = kind === 'shellback' ? 1.15 : 1;
  const sac = mesh(geo('glandSac', () => new THREE.SphereGeometry(.07, 12, 8)), solid('#b8f04a', .55), 0, -.09, -.3); S(sac, big);
  const spout = mesh(geo('glandSpout', () => { const g = new THREE.CylinderGeometry(.012, .02, .08, 6); g.rotateX(Math.PI / 2); return g; }), solid('#6b8a2a', .3), 0, -.07, -.38);
  // maker: Old Brood a dark veined sac (a ring of veins), Young Brood two small bladders, Deep Brood a hanging second sac
  const extra = mk === 0 ? mesh(geo('glandVein', () => new THREE.TorusGeometry(.075, .006, 4, 16)), solid('#3a5a1a', .2), 0, -.09, -.3) : mk === 1 ? mesh(geo('glandBlad', () => new THREE.SphereGeometry(.03, 8, 6)), solid('#d8ff6a', .5), .07, -.06, -.28) : mesh(geo('glandLow', () => new THREE.SphereGeometry(.05, 10, 8)), solid('#9fd23a', .45), 0, -.17, -.3);
  const gb = band(grade, .03, gi); gb.position.set(0, -.07, -.35);
  return piece({ sac, spout, extra, gb }, mk);
}
function glandAnim(P: Piece, A: Phase) {
  back(P); const { sac, spout, extra } = P.p, s0 = sac.userData.s ?? 1;
  P.root.position.y = -.2 * (1 - A.draw) + .006 * Math.sin(A.t * 1.8); P.root.rotation.x = -.7 * A.swap;
  sac.scale.set(s0 * (.6 + .5 * A.gland), s0 * (.6 + .5 * A.gland) * (1 + .05 * Math.sin(A.t * 3)), s0 * (.6 + .5 * A.gland));   // the sac swells with the gland
  sac.scale.multiplyScalar(1 - .25 * A.rel); spout.position.z -= .03 * A.rel; spout.rotation.x = .3 * A.rmb;   // braced: the spout lifts to the arc
  if (A.rest > 0) { sac.position.y -= .02; sac.scale.multiplyScalar(.8 + .05 * Math.sin(A.t * 10)); } if (A.good > 0) extra.scale.setScalar(1 + .5 * A.good); if (A.miss > 0) spout.rotation.z = .5 * A.miss;
}
/** A glob of spit in flight: a wobbling, dripping ball. */
function glandFly(g: Game, p: THREE.Vector3): THREE.Object3D { const o = mesh(geo('glandGlob', () => new THREE.SphereGeometry(.14, 10, 8)), glowM(0xc8ff3c, .95, false)); o.position.copy(p);
  // flight: wobbling as it goes, dripping
  let t = 0; o.userData.step = (_v: THREE.Vector3, dt: number, k = 1) => { t += dt; o.scale.set(1 + .15 * Math.sin(t * 25), 1 - .12 * Math.sin(t * 25), 1 + .1 * Math.cos(t * 19)); if (Math.random() < .35 * k * k) trailDot(g, o.position, 0x9fd23a, .04, .4, -3); }; return o; }
function glandShot(g: Game, at: THREE.Vector3, _to: THREE.Vector3, _k: number) { for (let i = 0; i < 4; i++) trailDot(g, at.clone().add(V3(rnd(-.1, .1), rnd(-.1, .1), rnd(-.1, .1))), 0xc8ff3c, .05, .3, -1); }
function glandMark(g: Game, p: THREE.Vector3, body: boolean) {
  const fx = g.fx as any; if (body) { fx.spray(p, V3(0, 1, 0), 10, 3, 4, 1.2, .03); return; }
  const o = new THREE.Group(), c = mesh(geo('glandSplat', () => new THREE.CircleGeometry(.6, 12)), ownFade(0x7aa82a, .75)); c.rotation.x = -Math.PI / 2; o.add(c);
  for (let i = 0; i < 5; i++) { const b = mesh(geo('glandDrop', () => new THREE.CircleGeometry(.12, 8)), ownFade(0x9fd23a, .8)); b.rotation.x = -Math.PI / 2; const a = rnd(0, 6.28); b.position.set(Math.cos(a) * .75, .01, Math.sin(a) * .75); o.add(b); } flat(g, o, p.x, p.z, rnd(0, 6), 10);
}

// ---------------------------------------------------------------- Sac (Lobber, Bloater): a big lumpy sac on the back with a mouth tube
function sacPiece(kind: string, it: TuneItem): Piece {
  const { mk, grade, gi } = makerOf(it), big = kind === 'bloater' ? 1.2 : 1;
  const sac = mesh(geo('sacBag', () => new THREE.DodecahedronGeometry(.1, 1)), solid('#9fd23a', .45), .12, -.05, -.26); S(sac, big);
  const tube = mesh(geo('sacTube', () => new THREE.TorusGeometry(.08, .014, 5, 12, Math.PI)), solid('#6b8a2a', .3), .06, -.02, -.32); tube.rotation.y = Math.PI / 2;
  // maker: Old Brood knobbed lumps, Young Brood a ring of small pods, Deep Brood a double sac
  const extra = mk === 0 ? mesh(geo('sacKnob', () => new THREE.SphereGeometry(.03, 6, 5)), solid('#5a7a1a', .2), .17, .03, -.24) : mk === 1 ? mesh(geo('sacPods', () => new THREE.TorusGeometry(.06, .015, 4, 8)), solid('#d8ff6a', .5), .12, -.05, -.2) : mesh(geo('sacTwin', () => new THREE.DodecahedronGeometry(.07, 0)), solid('#7aa82a', .4), .05, -.12, -.24);
  const gb = band(grade, .035, gi); gb.position.set(.12, -.05, -.18);
  return piece({ sac, tube, extra, gb }, mk);
}
function sacAnim(P: Piece, A: Phase) {
  back(P); const { sac, tube, extra } = P.p, s0 = sac.userData.s ?? 1;
  P.root.position.y = -.25 * (1 - A.draw) + .01 * Math.sin(A.t * 1.1); P.root.rotation.y = .8 * A.swap;
  sac.rotation.y = A.t * .3; sac.scale.setScalar(s0 * (.7 + .4 * A.gland) * (1 - .3 * A.rel)); tube.rotation.z = -.6 * A.rmb - .4 * A.rel;   // the lob heaves the sac and kicks the tube up
  P.root.position.y += .03 * A.rec; if (A.rest > 0) sac.rotation.z = .2 * Math.sin(A.t * 6); if (A.good > 0) extra.scale.setScalar(1 + .6 * A.good); if (A.miss > 0) tube.rotation.x = .4 * A.miss;
}
/** A lobbed glob in flight: big, lumpy and turning, with smoke behind. */
function sacFly(g: Game, p: THREE.Vector3): THREE.Object3D { const o = mesh(geo('sacGlob', () => new THREE.DodecahedronGeometry(.22, 0)), glowM(0x9fd23a, .95, false)); o.position.copy(p);
  // flight: tumbling end over end, smoke rising behind (`k`: 0 near the thrower's eye, 1 from 5 m on: no smoke close to the eye)
  o.userData.step = (_v: THREE.Vector3, dt: number, k = 1) => { o.rotation.x += dt * 5; o.rotation.z += dt * 3; if (Math.random() < .5 * k * k) trailDot(g, o.position, 0x6b8a2a, .1, .7, .8); }; return o; }
function sacShot(g: Game, at: THREE.Vector3, _to: THREE.Vector3, _k: number) { for (let i = 0; i < 3; i++) trailDot(g, at.clone().add(V3(rnd(-.2, .2), 0, rnd(-.2, .2))), 0x6b8a2a, .12, .6, 1); }
function sacMark(g: Game, p: THREE.Vector3, body: boolean) {
  const fx = g.fx as any; if (body) { fx.spray(p, V3(0, 1, 0), 14, 3, 6, 1.4, .035); fx.ring(p.x, p.z, 2.4, 0xd8ff6a, .3); return; }
  const o = new THREE.Group(), c = mesh(geo('sacPool', () => new THREE.CircleGeometry(1.2, 14)), ownFade(0x5a7a1a, .7)); c.rotation.x = -Math.PI / 2; o.add(c);
  for (let i = 0; i < 6; i++) { const b = mesh(geo('sacBubble', () => new THREE.TorusGeometry(.1, .02, 4, 10)), ownFade(0xd8ff6a, .8)); b.rotation.x = -Math.PI / 2; b.position.set(rnd(-.8, .8), .03, rnd(-.8, .8)); o.add(b); }
  flat(g, o, p.x, p.z, rnd(0, 6), 12); fx.ring(p.x, p.z, 2.4, 0xd8ff6a, .3);
}

// ---------------------------------------------------------------- the table
/** Every family's own functions. piece: the view model piece; anim: its animation set; shot: its stroke or the burst it throws; fly: the thing in
 *  flight for thrown families (the others' shot flies itself); mark: its mark and burst, on a body (body true) or on the ground. */
export interface FamilyShow { piece: (kind: string, it: TuneItem) => Piece; anim: (P: Piece, A: Phase) => void; shot: (g: Game, at: THREE.Vector3, to: THREE.Vector3, k: number) => void; fly: ((g: Game, p: THREE.Vector3) => THREE.Object3D) | null; mark: (g: Game, p: THREE.Vector3, body: boolean) => void }
export const FAMILY_SHOW: Record<SideFamily, FamilyShow> = {
  edge: { piece: edgePiece, anim: edgeAnim, shot: edgeShot, fly: null, mark: edgeMark },
  reed: { piece: reedPiece, anim: reedAnim, shot: reedShot, fly: null, mark: reedMark },
  bow: { piece: bowPiece, anim: bowAnim, shot: bowShot, fly: null, mark: bowMark },
  chime: { piece: chimePiece, anim: chimeAnim, shot: chimeShot, fly: null, mark: chimeMark },
  pipe: { piece: pipePiece, anim: pipeAnim, shot: pipeShot, fly: null, mark: pipeMark },
  fang: { piece: fangPiece, anim: fangAnim, shot: fangShot, fly: null, mark: fangMark },
  tusk: { piece: tuskPiece, anim: tuskAnim, shot: tuskShot, fly: null, mark: tuskMark },
  quill: { piece: quillPiece, anim: quillAnim, shot: quillShot, fly: quillFly, mark: quillMark },
  gland: { piece: glandPiece, anim: glandAnim, shot: glandShot, fly: glandFly, mark: glandMark },
  sac: { piece: sacPiece, anim: sacAnim, shot: sacShot, fly: sacFly, mark: sacMark },
};
export { isGround, onVm };

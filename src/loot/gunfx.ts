// How a found Ironhold gun's shots look: each family's round in flight, its muzzle flash, its spent cases and what it leaves where it lands,
// tinted by the gun's maker, and the tricks drawn each in their own way. Ironhold's driven attacks (the Sapper's carbine, the Pile Driver, the
// fliers' guns, the Gantry's cannon and flak, the Stake Gun, the Claim Barge) get a round and a landing of their own here too.
// A shot's look travels on the wire as its tracer width (src/loot/gunkit.ts IRON_W), so another player's screen and a replay draw it alike.
//
// All for show: every entry point returns at once on the match server or in a headless run, uses Math.random only, and makes its meshes the
// first time they are needed inside offDice (src/gfx.ts), so a match nobody plays in never makes any of it.
import * as THREE from 'three';
import type { Game } from '../game';
import { M, offDice, toonMaterial, L_FX, TX } from '../gfx';
import { h as groundH } from '../terrain';
import { sfx } from '../audio';
import { IRON_TRACE, type ShotFx } from '../shotfx';
import { lathe, hard, ring as ringGeo, blob } from '../sculpt';
import { styleOfW, ironW, DRIVEN_HOOK, gunRecipe, MAKER_TINT, MAKER_IDS, IRON_FAMS, type IronFam } from './gunkit';
import { LOOT_SHOW } from './play';
import { roundMesh } from './gunmesh';
import type { TrickId } from './items';

const live = (g: Game) => !g.evq && !g.noRender && typeof document !== 'undefined';
const rr = (a: number, b: number) => a + Math.random() * (b - a);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const T1 = V(), T2 = V(), T3 = V(), UP = V(0, 1, 0), ZF = V(0, 0, 1);
const hex = (c: string) => parseInt(c.slice(1), 16);
/** Spark colours of src/hitfx.ts spray(): 0 hot yellow, 1 orange, 2 cyan, 3 acid, 4 red, 5 white, 6 pale dust, 7 dirt, 8 oil, 9 violet, 10 wood. */
const SURF_SPARK: Record<string, number> = { metal: 0, rock: 6, dirt: 7, crystal: 5, flesh: 3, wood: 10, ooze: 9, plant: 7 };

/** Every dial of the looks. */
export const GUN_FX = {
  /** speed (m/s), bright head length (m) and width (m) of each family's round */
  rifle: { speed: 430, len: 3.2, w: .02 }, rifleTracer: { speed: 380, len: 8, w: .045, every: 4 }, burst: { speed: 540, len: .9, w: .018 },
  scatter: { speed: 520, len: 1.1, w: .011 }, long: { speed: 1100, len: 14, w: .05, ringEvery: 2.6 }, pistol: { speed: 170, len: .5, w: .03 },
  /** seconds a pistol rivet stays stuck where it landed, and a stake */ rivetLife: 9, stakeLife: 5,
  /** how far (m) the scattergun's wad flies before it drops */ wad: 7,
};

// ---------------------------------------------------------------- per-match pools
interface Mover { m: THREE.Object3D; a: THREE.Vector3; b: THREE.Vector3; t: number; dur: number; arc: number; spin: number; kind: string; on: boolean; v: THREE.Vector3; fall: boolean; life: number; tail: string }
interface Ring3 { m: THREE.Mesh; t: number; life: number; r: number; on: boolean }
interface Stuck { m: THREE.Object3D; t: number; kind: string; on: boolean }
interface Case { m: THREE.Object3D; v: THREE.Vector3; spin: THREE.Vector3; t: number; bounced: boolean; kind: IronFam; on: boolean }
interface Bolt { segs: THREE.Mesh[]; t: number; life: number; a: THREE.Vector3; b: THREE.Vector3; on: boolean }
interface FxState { movers: Mover[]; rings: Ring3[]; stuck: Stuck[]; cases: Case[]; bolts: Bolt[]; burns: { u: { pos: THREE.Vector3; alive: boolean }; t: number; y: number }[] }
const STATES = new WeakMap<Game, FxState>();
/** Whether this match has made any of these looks yet (the gunart test: a match nobody plays in makes none). */
export const fxMade = (g: Game) => STATES.has(g);
const stOf = (g: Game) => { let s = STATES.get(g); if (!s) STATES.set(g, s = { movers: [], rings: [], stuck: [], cases: [], bolts: [], burns: [] }); return s; };

// ---------------------------------------------------------------- materials and meshes, made on first use
const MAT: Record<string, THREE.Material> = {};
const mat = (k: string, make: () => THREE.Material) => MAT[k] || (MAT[k] = offDice(make));
const glowMat = (c: number, op = 1) => mat('g' + c + op, () => new THREE.MeshBasicMaterial({ color: c, transparent: op < 1, opacity: op, depthWrite: false, side: THREE.DoubleSide }));
const brass = () => mat('brass', () => toonMaterial(TX.yellowP, { color: '#a8803c', hatch: .3, shine: .6 }));
const copper = () => mat('copper', () => toonMaterial(TX.yellowP, { color: '#b0603a', hatch: .3, shine: .5 }));
const steelCase = () => mat('steelcase', () => toonMaterial(TX.steel, { color: '#9aa0ae', hatch: .3, shine: .5 }));
const wood = () => mat('wood', () => toonMaterial(TX.door, { color: '#a87648', hatch: .6 }));
/** A spent case of each family: rifle bottleneck brass, burst short steel, scattergun red hull, long rifle long brass, pistol copper rivet case. */
export const CASES: Record<IronFam, () => THREE.Object3D> = {
  rifle: () => new THREE.Mesh(lathe(hard([[0, -.024], [.0055, -.024], [.0055, .008], [.0035, .014], [.0028, .024], [0, .024]]), 8), brass()),
  burst: () => new THREE.Mesh(lathe(hard([[0, -.014], [.006, -.014], [.006, .01], [.0045, .014], [0, .014]]), 8), steelCase()),
  scatter: () => roundMesh('scatter'),
  long: () => new THREE.Mesh(lathe(hard([[0, -.04], [.0075, -.04], [.0075, .016], [.0045, .026], [.0038, .04], [0, .04]]), 8), brass()),
  pistol: () => new THREE.Mesh(lathe(hard([[0, -.011], [.0075, -.011], [.0075, -.008], [.0058, -.007], [.0058, .011], [0, .011]]), 8), copper()),
};
const MOVER_MAKE: Record<string, () => THREE.Object3D> = {
  dart: () => { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.ConeGeometry(.014, .07, 5), glowMat(0xdff4ff)); c.rotation.x = -Math.PI / 2; g.add(c); for (const a of [0, 2.09, 4.19]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(.02, .04), glowMat(0x7fb6ff)); f.position.set(Math.cos(a) * .012, Math.sin(a) * .012, .03); f.rotation.z = a; g.add(f); } return g; },
  slug: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.SphereGeometry(.03, 8, 6), glowMat(0xffa040))); const core = new THREE.Mesh(new THREE.SphereGeometry(.018, 8, 6), glowMat(0xfff2c0)); g.add(core); return g; },
  wad: () => new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .008, 8), mat('wadm', () => toonMaterial(null, { color: '#d8cfb0', hatch: .4 }))),
  pile: () => { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .9, 8), M.steelD); b.rotation.x = Math.PI / 2; g.add(b); const t = new THREE.Mesh(new THREE.ConeGeometry(.06, .25, 8), M.steelD); t.rotation.x = -Math.PI / 2; t.position.z = -.55; g.add(t); return g; },
  shell: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.SphereGeometry(.16, 10, 8), M.steelD)); const b = new THREE.Mesh(new THREE.TorusGeometry(.16, .03, 5, 14), glowMat(0xff8a2a)); g.add(b); return g; },
  stake: () => { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .7, 6), wood()); b.rotation.x = Math.PI / 2; g.add(b); const t = new THREE.Mesh(new THREE.ConeGeometry(.03, .15, 6), M.steelD); t.rotation.x = -Math.PI / 2; t.position.z = -.42; g.add(t); return g; },
  mote: () => new THREE.Mesh(new THREE.SphereGeometry(.05, 6, 5), glowMat(0x8ef05a)),
  coin: () => { const c = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .012, 12), mat('coin', () => toonMaterial(null, { color: '#ffd24a', emis: .6, hatch: 0 }))); return c; },
  rivet: () => { const g = new THREE.Group(); const h = new THREE.Mesh(new THREE.SphereGeometry(.022, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), copper()); h.rotation.x = Math.PI / 2; g.add(h); const s = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .03, 6), copper()); s.rotation.x = Math.PI / 2; s.position.z = -.012; g.add(s); return g; },
  flak: () => new THREE.Mesh(blob(1, 1, 1), M.soot),
};
function makeObj(kind: string) { return offDice(() => { const o = MOVER_MAKE[kind](); o.traverse(x => x.layers.set(L_FX)); return o; }); }

function mover(g: Game, kind: string, a: THREE.Vector3, b: THREE.Vector3, speed: number, o: { arc?: number; spin?: number; tail?: string } = {}) {
  const S = stOf(g); let m = S.movers.find(x => !x.on && x.kind === kind);
  if (!m) { if (S.movers.length > 60) return null; const obj = makeObj(kind); g.scene.add(obj); m = { m: obj, a: V(), b: V(), t: 0, dur: 1, arc: 0, spin: 0, kind, on: false, v: V(), fall: false, life: 0, tail: '' }; S.movers.push(m); }
  m.a.copy(a); m.b.copy(b); m.t = 0; m.dur = Math.max(.02, a.distanceTo(b) / speed); m.arc = o.arc || 0; m.spin = o.spin || 0; m.on = true; m.fall = false; m.tail = o.tail || ''; m.m.visible = true; m.m.position.copy(a);
  return m;
}
function stick(g: Game, kind: string, p: THREE.Vector3, d: THREE.Vector3) {
  const S = stOf(g); let s = S.stuck.find(x => !x.on && x.kind === kind); if (!s) { if (S.stuck.length > 40) s = S.stuck.filter(x => x.kind === kind).sort((a, b) => b.t - a.t)[0]; if (!s) { const obj = makeObj(kind); g.scene.add(obj); s = { m: obj, t: 0, kind, on: false }; S.stuck.push(s); } }
  s.on = true; s.t = 0; s.m.visible = true; s.m.position.copy(p).addScaledVector(d, -.01); s.m.quaternion.setFromUnitVectors(ZF, T3.copy(d).negate()); s.m.scale.setScalar(1);
}
/** A ring in the air, facing along `n`, growing to radius `r` over `life` seconds and fading. */
function ring3(g: Game, p: THREE.Vector3, n: THREE.Vector3, r: number, col: number, life: number) {
  const S = stOf(g); let q = S.rings.find(x => !x.on);
  if (!q) { if (S.rings.length > 24) q = S.rings.reduce((a, b) => a.t > b.t ? a : b); else { const m = offDice(() => new THREE.Mesh(ringGeo(.5, .06, .4, 20), new THREE.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, side: THREE.DoubleSide }))); m.layers.set(L_FX); g.scene.add(m); q = { m, t: 0, life, r, on: false }; S.rings.push(q); } }
  q.on = true; q.t = 0; q.life = life; q.r = r; q.m.position.copy(p); q.m.quaternion.setFromUnitVectors(ZF, n); (q.m.material as THREE.MeshBasicMaterial).color.setHex(col); q.m.visible = true; q.m.scale.setScalar(.01);
}
/** A jagged line of light from a to b that flickers for `life` seconds (the Arc trick's jump). */
function zigzag(g: Game, a: THREE.Vector3, b: THREE.Vector3, life: number) {
  const S = stOf(g); let z = S.bolts.find(x => !x.on);
  if (!z) { if (S.bolts.length > 6) return; const segs: THREE.Mesh[] = []; offDice(() => { for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), glowMat(i % 2 ? 0xdffcff : 0x7fe8ff)); m.layers.set(L_FX); g.scene.add(m); segs.push(m); } }); z = { segs, t: 0, life, a: V(), b: V(), on: false }; S.bolts.push(z); }
  z.on = true; z.t = 0; z.life = life; z.a.copy(a); z.b.copy(b); layZig(z);
}
function layZig(z: Bolt) {
  const n = z.segs.length, pts: THREE.Vector3[] = []; for (let i = 0; i <= n; i++) { const p = V().lerpVectors(z.a, z.b, i / n); if (i && i < n) p.add(T1.set(rr(-.35, .35), rr(-.35, .35), rr(-.35, .35))); pts.push(p); }
  for (let i = 0; i < n; i++) { const m = z.segs[i], A = pts[i], B = pts[i + 1], L = A.distanceTo(B); m.position.lerpVectors(A, B, .5); m.quaternion.setFromUnitVectors(UP, T2.subVectors(B, A).normalize()); m.scale.set(.035, L, .035); m.visible = true; }
}
/** Once a drawn frame, from src/loot/show.ts: everything in flight moves on, cases fall and ring, rings grow, stuck rivets fade. */
export function gunFxTick(g: Game, dt: number) {
  if (!live(g)) return; const S = STATES.get(g); if (!S) return;
  for (const m of S.movers) {
    if (!m.on) continue; m.t += dt;
    if (m.fall) { m.v.y -= 9.8 * dt; m.m.position.addScaledVector(m.v, dt); m.m.rotation.x += dt * 9; if (m.m.position.y < Math.max(0, groundH(m.m.position.x, m.m.position.z)) || m.t > m.life) { m.on = false; m.m.visible = false; } continue; }
    const k = Math.min(1, m.t / m.dur); m.m.position.lerpVectors(m.a, m.b, k); if (m.arc) m.m.position.y += Math.sin(k * Math.PI) * m.arc;
    T1.copy(m.b).sub(m.a); if (m.arc) T1.y += Math.cos(k * Math.PI) * m.arc * Math.PI; if (T1.lengthSq() > 1e-6) m.m.quaternion.setFromUnitVectors(ZF, T1.normalize().negate());
    if (m.spin) m.m.rotateZ(m.spin * m.t);
    if (m.tail === 'smoke' && Math.random() < .5) g.fx.puff(m.m.position, .18, M.smoke, 0, .3, 0, .5);
    if (k >= 1) {
      if (m.kind === 'wad') { m.fall = true; m.v.copy(T1.set(m.b.x - m.a.x, 0, m.b.z - m.a.z).normalize().multiplyScalar(3)); m.v.y = 1; m.life = m.t + 1.2; continue; }
      if (m.kind === 'shell') { g.fx.ring(m.b.x, m.b.z, 3, 0xff8a2a, .5); g.fx.star(T1.copy(m.b).setY(m.b.y + .6), .6, 1, .12); }
      if (m.kind === 'coin') { m.fall = true; m.v.set(rr(-.5, .5), 2.5, rr(-.5, .5)); m.life = m.t + .9; continue; }
      m.on = false; m.m.visible = false;
    }
  }
  for (const c of S.cases) {
    if (!c.on) continue; c.t += dt; c.v.y -= 9.8 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt;
    const gy = Math.max(0, groundH(c.m.position.x, c.m.position.z)) + .01;
    if (c.m.position.y < gy) { c.m.position.y = gy; if (!c.bounced) { c.bounced = true; c.v.multiplyScalar(.3); c.v.y = Math.abs(c.v.y) + .6; c.spin.multiplyScalar(.4); sfx.brass(0, c.kind === 'scatter' ? 2 : c.kind === 'long' ? 1 : 0); } else { c.v.set(0, 0, 0); c.spin.set(0, 0, 0); } }
    if (c.t > 3.5) { c.on = false; c.m.visible = false; }
  }
  for (const q of S.rings) { if (!q.on) continue; q.t += dt; const k = q.t / q.life; if (k >= 1) { q.on = false; q.m.visible = false; continue; } q.m.scale.setScalar(.05 + q.r * 2 * (1 - (1 - k) * (1 - k))); (q.m.material as THREE.MeshBasicMaterial).opacity = .7 * (1 - k); }
  for (const s of S.stuck) { if (!s.on) continue; s.t += dt; const life = s.kind === 'stake' ? GUN_FX.stakeLife : GUN_FX.rivetLife; if (s.t > life) { s.on = false; s.m.visible = false; } else if (s.t > life - 1) s.m.scale.setScalar(Math.max(.01, life - s.t)); }
  for (const z of S.bolts) { if (!z.on) continue; z.t += dt; if (z.t >= z.life) { z.on = false; for (const m of z.segs) m.visible = false; } else if (Math.random() < .5) layZig(z); }
  for (let i = S.burns.length - 1; i >= 0; i--) { const b = S.burns[i]; b.t -= dt; if (b.t <= 0 || !b.u.alive) { S.burns.splice(i, 1); continue; } if (Math.random() < dt * 9) g.fx.puff(T1.set(b.u.pos.x + rr(-.3, .3), b.y + rr(-.3, .4), b.u.pos.z + rr(-.3, .3)), rr(.1, .2), Math.random() < .5 ? M.fire : M.fireD, rr(-.2, .2), rr(.8, 1.6), rr(-.2, .2), .45); }
}

// ---------------------------------------------------------------- cases
/** A spent case flies out of the port to the right and up, lands, bounces once and rings. `right` and `fwd` are the gun's sideways and forward. */
export function ejectCase(g: Game, fam: IronFam, at: THREE.Vector3, right: THREE.Vector3, fwd: THREE.Vector3) {
  if (!live(g)) return; const S = stOf(g); let c = S.cases.find(x => !x.on && x.kind === fam);
  if (!c) { if (S.cases.filter(x => x.kind === fam).length > 14) c = S.cases.filter(x => x.kind === fam).reduce((a, b) => a.t > b.t ? a : b); else { const o = offDice(() => CASES[fam]()); g.scene.add(o); c = { m: o, v: V(), spin: V(), t: 0, bounced: false, kind: fam, on: false }; S.cases.push(c); } }
  const side = fam === 'pistol' ? 1.2 : fam === 'scatter' ? 1.8 : fam === 'long' ? 1.5 : 2.4, up = fam === 'pistol' ? 3 : fam === 'long' ? 1.4 : 2;
  c.on = true; c.t = 0; c.bounced = false; c.m.visible = true; c.m.position.copy(at); c.m.rotation.set(rr(0, 6), rr(0, 6), 0);
  c.v.copy(right).multiplyScalar(side * rr(.8, 1.2)).addScaledVector(fwd, rr(-.6, .1)); c.v.y += up * rr(.8, 1.2); c.spin.set(rr(-20, 20), rr(-20, 20), rr(-20, 20));
}

// ---------------------------------------------------------------- muzzle flashes
const FLASH_INK = () => glowMat(0x0d0c13), FLASH_MID = () => glowMat(0xffa62e), FLASH_HOT = () => glowMat(0xfff6c0);
const starGeo = (n: number, inner: number, outer: number, sx = 1, sy = 1, jag = .2) => { const s = new THREE.Shape(); for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, d = (i % 2 ? inner : outer) * (1 + (Math.random() - .5) * jag); const x = Math.cos(a) * d * sx, y = Math.sin(a) * d * sy; i ? s.lineTo(x, y) : s.moveTo(x, y); } return new THREE.ShapeGeometry(s); };
const layered = (grp: THREE.Group, geo: THREE.BufferGeometry, k: number, z = 0, rz = 0) => { for (const [m, s, dz] of [[FLASH_INK(), 1.25, -.002], [FLASH_MID(), 1, 0], [FLASH_HOT(), .5, .002]] as [THREE.Material, number, number][]) { const o = new THREE.Mesh(geo, m); o.scale.set(k * s, k * s, 1); o.position.z = z + dz; o.rotation.z = rz; grp.add(o); } };
/** Each family's muzzle flash, as two or three inked shapes facing the eye (one shown per shot), plus a spike along the barrel where it has one. */
export const FLASH: Record<IronFam, (s: number) => THREE.Group[]> = {
  // rifle: a four-point cross with a long spike forward
  rifle: s => [0, 1, 2].map(v => { const g = new THREE.Group(); layered(g, starGeo(4, .12, .55 + v * .08, 1, 1, .3), .1 * s, 0, v * .4); const sp = new THREE.Mesh(new THREE.ConeGeometry(.012 * s, .12 * s, 4), FLASH_HOT()); sp.rotation.x = -Math.PI / 2; sp.position.z = -.06 * s; g.add(sp); return g; }),
  // burst: three prongs fanned out of the three ports
  burst: s => [0, 1].map(v => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + Math.PI / 2 + v * .3; const p = new THREE.Group(); layered(p, starGeo(3, .06, .32, 1.6, .5, .25), .08 * s); p.position.set(Math.cos(a) * .02 * s, Math.sin(a) * .02 * s, 0); p.rotation.z = a; g.add(p); } return g; }),
  // scattergun: a wide flat fan with a ring of smoke round it
  scatter: s => [0, 1, 2].map(v => { const g = new THREE.Group(); layered(g, starGeo(10 + v, .22, .5, 1.5, .75, .4), .14 * s); const r = new THREE.Mesh(new THREE.TorusGeometry(.07 * s, .012 * s, 5, 16), glowMat(0x8a8078, .8)); r.position.z = -.03 * s; g.add(r); return g; }),
  // long rifle: a long narrow cone forward and the brake's two side jets
  long: s => [0, 1].map(v => { const g = new THREE.Group(); layered(g, starGeo(5, .14, .4, .8, 1.1, .3), .09 * s, 0, v * .6); const c = new THREE.Mesh(new THREE.ConeGeometry(.03 * s, .3 * s, 6), FLASH_MID()); c.rotation.x = -Math.PI / 2; c.position.z = -.15 * s; g.add(c); for (const sx of [-1, 1]) { const j = new THREE.Group(); layered(j, starGeo(3, .08, .3, 1.8, .45, .2), .07 * s); j.position.x = sx * .06 * s; j.position.z = .02 * s; g.add(j); } return g; }),
  // rivet pistol: a small round puff with a hot ring
  pistol: s => [0, 1, 2].map(v => { const g = new THREE.Group(); layered(g, starGeo(9, .3, .42, 1, 1, .5), .07 * s, 0, v); const r = new THREE.Mesh(new THREE.RingGeometry(.02 * s, .028 * s, 14), FLASH_HOT()); g.add(r); return g; }),
};
/** Builds the flash for a view model at its muzzle: returns the group that is shown for a shot (its children are the shapes). */
export function buildFlash(fam: IronFam, parent: THREE.Object3D, s = 1): THREE.Group {
  return offDice(() => { const f = new THREE.Group(); f.name = 'flash'; const shapes = FLASH[fam](s); for (const v of shapes) { v.visible = false; f.add(v); } f.traverse(o => o.layers.set(L_FX)); f.visible = false; f.userData.shapes = shapes; parent.add(f); return f; });
}
/** A new shot: show one of the flash's shapes (not the last one). */
export function pickFlash(f: THREE.Object3D) { const v = f.userData.shapes as THREE.Object3D[]; if (!v) return; let n = Math.floor(Math.random() * v.length); if (n === f.userData.pick && v.length > 1) n = (n + 1) % v.length; f.userData.pick = n; v.forEach((c, i) => c.visible = i === n); f.rotation.z = rr(-.3, .3); }

// ---------------------------------------------------------------- rounds in flight
type Draw = (fx: ShotFx, g: Game, a: THREE.Vector3, b: THREE.Vector3, mk: number, mine: boolean) => void;
const tint = (mk: number, k = 1) => { const c = new THREE.Color(MAKER_TINT[mk] || '#ffffff'); if (k !== 1) c.lerp(new THREE.Color(1, 1, 1), 1 - k); return c.getHex(); };
const dirOf = (a: THREE.Vector3, b: THREE.Vector3) => V().subVectors(b, a).normalize();
/** Each family's round. The rifle's every fourth round is a bright tracer (sent as its own look). */
export const PROJ: Record<IronFam | 'rifleTracer', Draw> = {
  rifle: (fx, _g, a, b, mk) => { const P = GUN_FX.rifle; fx.streak(a, b, { w: P.w, col: tint(mk, .7), speed: P.speed, len: P.len, hot: .6, taper: .25 }); },
  rifleTracer: (fx, _g, a, b, mk) => { const P = GUN_FX.rifleTracer; fx.streak(a, b, { w: P.w, col: mk === 1 ? 0xff7a5a : 0xff5a2a, speed: P.speed, len: P.len, hot: 1, taper: .45, tip: .5 }); fx.streak(a, b, { mode: 1, w: .006, col: 0xffc8a0, life: .12, alpha: .35, hot: 0, taper: 1, tip: 0 }); },
  burst: (fx, g, a, b, mk) => { const P = GUN_FX.burst; fx.streak(a, b, { w: P.w, col: mk === 0 ? 0xc8dcff : mk === 1 ? 0xeaf4ff : 0xd8f0c0, speed: P.speed, len: P.len, hot: 1, taper: .1, tip: .6, ink: 0x10203a }); mover(g, 'dart', a, b, P.speed); },
  scatter: (fx, _g, a, b, mk) => { const P = GUN_FX.scatter; fx.streak(a, b, { w: P.w, col: tint(mk, .55), speed: P.speed * rr(.85, 1.1), len: P.len, hot: .7, taper: .5, tip: .2 }); },
  long: (fx, g, a, b, mk) => {
    const P = GUN_FX.long, d = dirOf(a, b), L = a.distanceTo(b);
    fx.streak(a, b, { w: P.w, col: tint(mk, .8), speed: P.speed, len: P.len, hot: 1, taper: .2, tip: .8 });
    fx.streak(a, b, { mode: 2, w: .03, col: 0xdcd6cc, ink: 0x8c8478, life: .7, alpha: .5, hot: 0, taper: 1, tip: 0 });
    // the pressure trail: rings of shoved air along the round's line, the nearest first
    for (let s = 1.2; s < Math.min(L, 60); s += P.ringEvery) ring3(g, T1.copy(a).addScaledVector(d, s), d, .12 + s * .004, 0xf4efe4, .35 + s * .004);
  },
  pistol: (fx, g, a, b) => { const P = GUN_FX.pistol; fx.streak(a, b, { w: P.w, col: 0xffa040, speed: P.speed, len: P.len, hot: 1, taper: .7, tip: .2 }); mover(g, 'slug', a, b, P.speed); },
};
/** The tricks that draw a line: Arc's jump, Pierce's needle through the body, Skip's bounce. */
const TRICK_LINE: Record<string, Draw> = {
  arc: (_fx, g, a, b) => { zigzag(g, a, b, .22); g.fx.star(a, .14, 2, .08); g.fx.star(b, .18, 2, .1); },
  pierce: (fx, g, a, b) => { fx.streak(a, b, { mode: 1, w: .012, col: 0xffffff, life: .18, hot: 1, taper: 1, tip: 0, ink: 0x30303a }); g.fx.spray(a, dirOf(a, b), 6, 5, 9, .2, .014); },
  skip: (fx, g, a, b) => { fx.streak(a, b, { w: .022, col: 0xb8e8ff, speed: 300, len: 2, hot: 1, taper: .3 }); g.fx.star(a, .12, 5, .07); g.fx.spray(a, UP, 5, 5, 5, .5, .016); },
};
/** Ironhold's driven attacks, each with a round of its own. */
const DRIVEN: Record<string, Draw> = {
  // Sapper's carbine: a thin quick grey-green line
  sapper: (fx, _g, a, b) => fx.streak(a, b, { w: .016, col: 0xc8e0a0, speed: 460, len: 2.4, hot: .4, taper: .3 }),
  // Pile Driver's pile gun: an iron pile you can see fly, with a smoke line behind it
  piledriver: (fx, g, a, b) => { mover(g, 'pile', a, b, 150); fx.streak(a, b, { mode: 2, w: .05, col: 0xb8b0a4, ink: 0x6a645c, life: .9, alpha: .55, hot: 0, taper: 1, tip: 0 }); },
  // the anchored Pile Driver's shell: a lobbed ball on an arc, trailing smoke
  piledriverset: (_fx, g, a, b) => { mover(g, 'shell', a, b, 34, { arc: Math.min(9, a.distanceTo(b) * .35), tail: 'smoke' }); },
  // Flak Kite: two grey lines side by side, ending in a small black puff
  flakkite: (fx, g, a, b) => { const s = T2.crossVectors(dirOf(a, b), UP).normalize().multiplyScalar(.16); for (const k of [-1, 1]) fx.streak(V().copy(a).addScaledVector(s, k), V().copy(b).addScaledVector(s, k), { w: .02, col: 0xd0d0c8, speed: 380, len: 2, hot: .3, taper: .4 }); flakPuff(g, b, .6); },
  // Flak Walker: two short staggered orange dashes
  flakwalker: (fx, _g, a, b) => { fx.streak(a, b, { w: .03, col: 0xff9a40, speed: 300, len: .8, hot: .8, taper: .6 }); fx.streak(a, b, { w: .03, col: 0xffc060, speed: 240, len: .6, hot: .8, taper: .6 }); },
  // Gadfly: a dotted red sting
  gadfly: (fx, _g, a, b) => { for (let i = 0; i < 4; i++) fx.streak(a, b, { w: .022, col: 0xff4a3a, speed: 260 - i * 18, len: .35, hot: .8, taper: .8, tip: .1 }); },
  // Stake Gun: a sharpened stake thrown end over end
  staketurret: (_fx, g, a, b) => { mover(g, 'stake', a, b, 95, { spin: 0 }); },
  // Claim Barge: a heavy pale blue line with a glow round it
  claimbarge: (fx, _g, a, b) => { fx.streak(a, b, { w: .045, col: 0xa8d8ff, speed: 340, len: 3, hot: 1, taper: .3, ink: 0x10203a }); fx.streak(a, b, { mode: 1, w: .1, col: 0x4a8ae6, life: .1, alpha: .25, hot: 0, taper: 1, tip: 0 }); },
  // Gantry flak gun: a fat grey shell that bursts in the air where it ends, black cloud and shrapnel
  gantryflak: (fx, g, a, b) => { fx.streak(a, b, { w: .055, col: 0xbab4a8, speed: 420, len: 2.5, hot: .2, taper: .5 }); flakPuff(g, b, 1.2); },
  // Gantry autocannon: a hot orange round with a white head and a long glow
  gantry: (fx, _g, a, b) => { fx.streak(a, b, { w: .07, col: 0xff7a1a, speed: 620, len: 6, hot: 1, taper: .2, tip: .7 }); fx.streak(a, b, { mode: 1, w: .02, col: 0xffb060, life: .14, alpha: .4, hot: 0, taper: 1, tip: 0 }); },
};
function flakPuff(g: Game, p: THREE.Vector3, k: number) {
  const m = mover(g, 'flak', p, p, 1); if (m) { m.m.scale.setScalar(.01); m.on = false; m.m.visible = false; }
  for (let i = 0; i < 4; i++) g.fx.puff(T1.copy(p).add(T2.set(rr(-.3, .3), rr(-.2, .3), rr(-.3, .3)).multiplyScalar(k)), .35 * k, M.soot, rr(-.4, .4), rr(.1, .5), rr(-.4, .4), .9);
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; g.fx.spray(p, T2.set(Math.cos(a), rr(-.3, .4), Math.sin(a)), 1, 1, 10 * k, .1, .018); }
  g.fx.star(p, .3 * k, 1, .08);
}
IRON_TRACE.draw = (fx, a, b, w, mine) => {
  const s = styleOfW(w); if (!s) return false; const g = fx.g;
  const draw = (PROJ as Record<string, Draw>)[s.style] || TRICK_LINE[s.style] || DRIVEN[s.style]; if (!draw) return false;
  draw(fx, g, a, b, s.mk, mine); return true;
};

// ---------------------------------------------------------------- where a round lands
type Impact = (g: Game, p: THREE.Vector3, d: THREE.Vector3, surf: string, mk: number, n: THREE.Vector3) => void;
const normalOf = (d: THREE.Vector3, p: THREE.Vector3) => p.y < .25 ? V(0, 1, 0) : V(-d.x, Math.max(0, -d.y), -d.z).normalize();
/** Each family's mark where its round lands, on top of the surface's own (src/hitfx.ts surface). */
export const IMPACT: Record<IronFam, Impact> = {
  // rifle: a small star and a short fan of sparks or dust in the maker's tint
  rifle: (g, p, _d, surf, mk, n) => { g.fx.star(p, .1, mk === 0 ? 1 : 5, .06); g.fx.spray(p, n, 4, SURF_SPARK[surf] ?? 6, 6, .5, .016); },
  // burst rifle: three white pinpricks in a tight triangle
  burst: (g, p, _d, _s, _mk, n) => { for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; g.fx.spray(T1.copy(p).add(T2.set(Math.cos(a) * .06, Math.sin(a) * .06, 0)), n, 1, 5, 3.5, .25, .012); } g.fx.star(p, .07, 5, .05); },
  // scattergun: a pellet's small chip
  scatter: (g, p, _d, surf, _mk, n) => { g.fx.spray(p, n, 2, SURF_SPARK[surf] ?? 6, 4, .7, .012); },
  // long rifle: a shock ring off the face, a tall plume and a hard white star
  long: (g, p, d, surf, _mk, n) => { ring3(g, p, n, .55, 0xfff6e0, .3); g.fx.star(p, .22, 5, .09); for (let i = 0; i < 3; i++) g.fx.puff(T1.copy(p).addScaledVector(n, .1 + i * .15), .22 + i * .08, surf === 'dirt' ? M.dust : M.smoke, n.x * .5, 1.2 + i * .4, n.z * .5, .6); g.fx.spray(p, d, 5, SURF_SPARK[surf] ?? 6, 8, .25, .02); },
  // rivet pistol: the rivet stays stuck where it lands, with an orange spit of sparks
  pistol: (g, p, d, _s, _mk, n) => { stick(g, 'rivet', p, d); g.fx.spray(p, n, 3, 1, 4, .6, .016); },
};
/** A found gun's round has landed on the world (not a body): its family's own mark. */
export function gunImpact(g: Game, fam: IronFam, p: THREE.Vector3, d: THREE.Vector3, surf: string, mk: number) { if (!live(g)) return; IMPACT[fam](g, p, d, surf, mk, normalOf(d, p)); }
/** A found gun's round has hit a body: the family's mark, smaller, at the hit. */
export function gunHitBody(g: Game, fam: IronFam, p: THREE.Vector3, d: THREE.Vector3, mk: number) { if (!live(g)) return; const n = V(-d.x, -d.y, -d.z); if (fam === 'pistol') { g.fx.spray(p, n, 3, 1, 4, .6, .016); return; } if (fam === 'long') { ring3(g, p, d, .4, 0xfff6e0, .25); g.fx.spray(p, d, 6, 4, 7, .3, .02); return; } IMPACT[fam](g, p, d, 'flesh', mk, n); }
/** The scattergun's wad and the cloud of smoke in the cone, once a shot. */
export function scatterCloud(g: Game, a: THREE.Vector3, d: THREE.Vector3) {
  if (!live(g)) return; mover(g, 'wad', a, T1.copy(a).addScaledVector(d, GUN_FX.wad).setY(a.y - .5), 60, { spin: 0 });
  for (let i = 0; i < 4; i++) g.fx.puff(T2.copy(a).addScaledVector(d, .3 + i * .45), .12 + i * .07, M.smoke, d.x * (1.6 - i * .3) + rr(-.3, .3), .3 + rr(0, .3), d.z * (1.6 - i * .3) + rr(-.3, .3), .5 + i * .1);
}
/** A driven attack's landing, each its own. */
const DRIVEN_IMPACT: Record<string, Impact> = {
  sapper: (g, p, _d, surf, _mk, n) => { g.fx.puff(p, .14, surf === 'dirt' ? M.dust : M.smoke, n.x * .4, .8, n.z * .4, .35); g.fx.spray(p, n, 2, 6, 4, .5, .014); },
  piledriver: (g, p, _d, _s, _mk, n) => { g.fx.ring(p.x, p.z, 1.6, 0xd8b890, .4); for (let i = 0; i < 5; i++) g.fx.bit(p, .12, M.rock, rr(-3, 3), rr(3, 6), rr(-3, 3), 1); g.fx.star(p, .3, 6, .08); ring3(g, p, n, .7, 0xe0c8a0, .3); },
  piledriverset: () => { /* the shell lands on its own (gunFxTick), when it gets there */ },
  flakkite: (g, p, _d, _s, _mk, n) => { g.fx.spray(p, n, 4, 0, 6, .6, .014); },
  flakwalker: (g, p, _d, surf, _mk, n) => { for (let i = 0; i < 3; i++) g.fx.puff(T1.copy(p).add(T2.set(rr(-.2, .2), .05, rr(-.2, .2))), .1, surf === 'dirt' ? M.dust : M.smoke, 0, 1.4, 0, .3); g.fx.spray(p, n, 2, 1, 5, .4, .014); },
  gadfly: (g, p, _d, _s, _mk, n) => { g.fx.star(p, .09, 4, .06); g.fx.spray(p, n, 3, 4, 5, .4, .014); },
  staketurret: (g, p, d) => { stick(g, 'stake', p, d); g.fx.puff(p, .15, M.dust, 0, .6, 0, .4); },
  claimbarge: (g, p, _d, _s, _mk, n) => { g.fx.star(p, .16, 5, .07); g.fx.spray(p, n, 5, 2, 6, .5, .016); ring3(g, p, n, .35, 0x8ac8ff, .25); },
  gantryflak: (g, p, _d, _s, _mk, n) => { g.fx.spray(p, n, 3, 1, 6, .7, .016); },
  gantry: (g, p, _d, _s, _mk, n) => { ring3(g, p, n, .9, 0xffa040, .3); g.fx.star(p, .35, 1, .09); g.fx.spray(p, n, 6, 1, 8, .6, .02); },
};
/** A driven attack's round has landed (src/factions/ironhold/kit.ts driveGun and the Gantry's and Pile Driver's own guns). */
export function drivenImpact(g: Game, kind: string, p: THREE.Vector3, d: THREE.Vector3, surf = 'dirt') { if (!live(g)) return; const f = DRIVEN_IMPACT[kind]; if (f) f(g, p, d, surf, 0, normalOf(d, p)); }
/** Which driven kinds have a look of their own here (the audit list in the stage 6 report and test/gunart.ts read it). */
export const DRIVEN_KINDS = Object.keys(DRIVEN);
export const DRIVEN_TABLES = { proj: DRIVEN, impact: DRIVEN_IMPACT };

// ---------------------------------------------------------------- the tricks
/** Each trick's own look where it happens. Arc, Pierce and Skip draw their line through IRON_TRACE (their tracer width); these add the rest. */
export const TRICK_FX: Partial<Record<TrickId, (g: Game, at: THREE.Vector3, to: THREE.Vector3 | null) => void>> = {
  arc: (g, at) => g.fx.spray(at, UP, 6, 2, 6, .9, .014),
  pierce: (g, at, to) => { if (to) g.fx.spray(at, dirOf(at, to), 5, 5, 8, .15, .014); },
  skip: (g, at) => g.fx.star(at, .1, 5, .06),
  blast: (g, at) => { g.fx.ring(at.x, at.z, 2.5 * .9, 0xff8a2a, .35); g.fx.star(T1.copy(at).setY(at.y + .4), .45, 1, .1); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.fx.spray(at, T2.set(Math.cos(a), .2, Math.sin(a)), 1, 1, 9, .1, .02); } },
  burn: (g, at) => { g.fx.puff(at, .2, M.fire, 0, 1.2, 0, .5); },
  leech: (g, at) => { const me = g.me; if (!me) return; const to = V(me.pos.x, 1.2 + (me.pos.y || 0), me.pos.z); for (let i = 0; i < 4; i++) mover(g, 'mote', T1.copy(at).add(T2.set(rr(-.3, .3), rr(-.2, .4), rr(-.3, .3))), to, rr(9, 14), { arc: rr(.3, .9) }); },
  quick: (g) => { const me = g.me; if (!me) return; g.fx.ring(me.pos.x, me.pos.z, .9, 0x7fd0ff, .35); },
  shieldcut: (g, at) => { g.fx.spray(at, UP, 7, 9, 6, 1, .02); g.fx.star(at, .14, 9 as number, .07); },
  platecut: (g, at) => { for (let i = 0; i < 3; i++) g.fx.bit(at, .06, M.steelD, rr(-2, 2), rr(2, 4), rr(-2, 2), .8); g.fx.spray(at, UP, 4, 0, 6, .8, .014); },
  paymaster: (g, at) => { mover(g, 'coin', at, T1.copy(at).setY(at.y + 1.6), 4, { spin: 6 }); },
};
/** A trick went off: its look (show only). For Burn, the body smoulders for the burn's three seconds. */
export function trickFx(g: Game, id: TrickId, at: THREE.Vector3, to: THREE.Vector3 | null = null, u?: { pos: THREE.Vector3; alive: boolean }, y = 1) {
  if (!live(g)) return; TRICK_FX[id]?.(g, at, to); if (id === 'burn' && u) { const S = stOf(g), was = S.burns.find(b => b.u === u); if (was) was.t = 3; else S.burns.push({ u, t: 3, y }); }
}

// the rules (src/loot/play.ts) tell the screen when a trick goes off, and ask which line to send for it
LOOT_SHOW.trick = (g, id, at, to, u) => trickFx(g, id, at, to, u, u ? at.y : 1);
LOOT_SHOW.trickW = (it, id) => it.kind === 'gun' && IRON_FAMS.includes(it.family as IronFam) && (id === 'arc' || id === 'pierce' || id === 'skip') ? ironW(id, Math.max(0, MAKER_IDS.indexOf(gunRecipe(it.code).maker))) : 0;
DRIVEN_HOOK.impact = (g, kind, p, d, surf) => drivenImpact(g, kind, V(p.x, p.y, p.z), V(d.x, d.y, d.z), surf);

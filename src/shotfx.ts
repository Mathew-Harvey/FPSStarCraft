// What a shot looks like on its way: the bullet streak that travels from the muzzle to where the shot lands, the smoke line a heavy round
// leaves, the crack of a round going past the player's head, the brass and smoke off the player's own gun, the muzzle flash shapes, and the
// bullet holes left on the ground, rocks, props and walls.
//
// Everything in this file is for show. It never reads or changes anything the rules use, uses Math.random only (never the seeded dice),
// builds its meshes on dice of its own (offDice), and does nothing at all on the match server or in a headless run.
import * as THREE from 'three';
import { V3, M, L_FX, offDice, tracerMat, toonMaterial, TX } from './gfx';
import { sfx } from './audio';
import type { Game } from './game';
import type { HitFx } from './hitfx';

/** Ironhold: the hook src/loot/gunfx.ts sets to draw a tracer whose width names a look of its own (src/loot/gunkit.ts IRON_W). Returns true
 *  when it drew the shot. Set on a screen that draws; empty on the server, so nothing here runs there. */
export const IRON_TRACE: { draw?: (fx: ShotFx, a: THREE.Vector3, b: THREE.Vector3, w: number, mine: boolean) => boolean } = {};

/** The dials. Every number a person might want to tune is here. */
/** The spent case's material: a dull brass that takes the light like the ground does and never glows (the gold it used blooms into a bright slab
 *  at arm's length). Made the first time a case flies, on dice of its own, so a match nobody plays in never makes it. */
let BRASS: THREE.Material | null = null;
const brassMat = () => BRASS || (BRASS = offDice(() => toonMaterial(TX.yellowP, { color: '#8a6a34', hatch: .3 })));
export const SHOT_FX = {
  /** The spent case's width in metres (a rifle case is about a centimetre across; the Long Rifle's is 1.4 times that). */
  brass: .0085,
  /** How fast an ordinary bullet streak travels, and a heavy round (Long Rifle, cannon, any tracer at least `heavyW` wide), in m/s. */
  speed: 350, fast: 900, heavyW: .13,
  /** Length of the bright streak in metres, and the narrowest its bright middle is drawn on screen in pixels (ink is added round it). */
  len: 6, lenFast: 10, minPx: 3.4,
  /** How many streaks can be in the air at once. When full, the oldest is reused. */
  cap: 48,
  /** How long a beam (any tracer that is not a bullet) shows, and how long a heavy round's smoke line lingers, in seconds. */
  beam: .16, smoke: .4,
  /** A shot passing the player's head: how near it must come to be heard, how near to make the view flinch, and the shortest gap between two. */
  whizR: 2.2, flinchR: .8, whizGap: .07,
  /** Bullet holes: how many at once (the oldest is reused) and how long each stays, in seconds. */
  marks: 160, markLife: 30,
  /** The player's own gun: how fast it cools between shots (shots per second), and how hot before a wisp of smoke shows. */
  cool: 2.5, smokeAt: 5,
  /** How far off a wall or a rock still slaps the shot's echo back, in metres. */
  echoR: 12,
  /** Muzzle flash: its size against the old one, and how much smaller it gets when aimed down the sights. */
  flash: .34, flashAds: .45,
};

// ---------------------------------------------------------------- the streak shader
// One flat ribbon from tail (uA) to head (uB), turned to face the camera about its own line. The middle is the shot's colour going white
// at the head, the edges are ink, and the tail fades out: an inked comic streak. It keeps at least `minPx` pixels wide at any range.
const VS = `uniform vec3 uA, uB; uniform float uW, uPx, uMin, uTaper, uTip; varying float vU, vS, vHalf;
void main() {
  vec3 L = uB - uA; vec3 P = position.x > 1. ? uB + (length(L) > 1e-4 ? normalize(L) : vec3(0.)) * uTip : mix(uA, uB, position.x);
  vec4 va = viewMatrix * vec4(uA, 1.), vb = viewMatrix * vec4(uB, 1.), vp = viewMatrix * vec4(P, 1.);
  vec3 dir = vb.xyz - va.xyz; dir = length(dir) > 1e-5 ? normalize(dir) : vec3(0., 1., 0.);
  vec3 side = cross(dir, normalize(vp.xyz)); side = length(side) > 1e-5 ? normalize(side) : vec3(1., 0., 0.);
  // uPx is a metre per pixel at 1 m away: the line is never under minPx pixels wide, plus a pixel and a half of ink each side
  float px = -vp.z * uPx, core = max(uW, px * uMin * .5) * mix(uTaper, 1., position.x), w = core + px * 1.5;
  vp.xyz += side * position.y * w;
  gl_Position = projectionMatrix * vp; vU = position.x; vS = position.y; vHalf = w / max(px, 1e-6);
}`;
const FS = `uniform vec3 uCol, uInk; uniform float uAlpha, uHot; varying float vU, vS, vHalf;
void main() {
  // the tail runs warm (orange), the head white-hot, the middle line hotter than the sides
  float s = abs(vS), edge = (1. - s) * vHalf, u = min(vU, 1.); vec3 c = mix(uCol * mix(vec3(1., .62, .3), vec3(1.), u), vec3(1.), uHot * (1. - smoothstep(.0, .6, s)) * u * u);
  c = edge < 1.5 ? uInk : c;
  gl_FragColor = vec4(c, uAlpha * mix(.1, 1., vU));
}`;
/** A ribbon: two rows of three points, along x from 0 (tail) to 1 (head), across y from -1 to 1, and a point just past the head. */
function ribbonGeo() {
  const g = new THREE.BufferGeometry(), p: number[] = [];
  for (const x of [0, 1]) for (const y of [-1, 0, 1]) p.push(x, y, 0); p.push(1.07, 0, 0);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex([0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5, 3, 6, 4, 4, 6, 5]); return g;
}
const INK = new THREE.Color(0x1a1210);

/** One streak in the pool. mode 0 travels from a to b, 1 is a beam drawn whole that fades, 2 is a smoke line that lingers and fades. */
interface Streak { m: THREE.Mesh; u: Record<string, THREE.IUniform>; a: THREE.Vector3; b: THREE.Vector3; len: number; t: number; speed: number; sl: number; life: number; mode: number; on: boolean; done: boolean; born: number }
/** One bullet hole: where it is, how big, and when it was made. */
interface Mark { p: THREE.Vector3; q: THREE.Quaternion; s: number; t: number; on: boolean }

const T1 = V3(), T2 = V3(), T3 = V3(), T4 = V3(), Z = V3(0, 0, 1), Q = new THREE.Quaternion(), S = V3(), MX = new THREE.Matrix4(), C1 = new THREE.Color();
const rr = (a: number, b: number) => a + Math.random() * (b - a);

/** The surfaces a hole can be left on, and its colours: the rim (scuffed paint, dust, chipped glass) and the hole itself. */
export const MARK_COL: Record<string, [number, number]> = { dirt: [0x6b4528, 0x1e1412], rock: [0x8a6248, 0x1e1412], metal: [0xd8d0bc, 0x15131a], crystal: [0xbff6ff, 0x24406a], plant: [0x55702c, 0x1d2410], flesh: [0x7da030, 0x203010], wood: [0xc89a62, 0x2a1a12], ooze: [0x9a7ad8, 0x2a1a40] };

export class ShotFx {
  private streaks: Streak[] = [];
  private marks: Mark[] = []; private markI = 0; private rim!: THREE.InstancedMesh; private hole!: THREE.InstancedMesh; private markDirty = false;
  /** When the last crack of a round going past was played, and the player's gun's heat. */
  private whizT = -9; private heat = 0; private brassT = -9; private tailT = -9; private echoT = -9; private echoK = 0; private lastShotT = -9;
  /** Debug for pictures: `flash` keeps the last muzzle flash showing, `freeze` stops the streaks where they are. */
  dbg = { flash: false, freeze: false };
  /** How many streaks are in the air, and how many were asked for, for tests. */
  get live() { let n = 0; for (const s of this.streaks) if (s.on) n++; return n; }
  get cap() { return this.streaks.length; }
  get markCount() { let n = 0; for (const m of this.marks) if (m.on) n++; return n; }
  /** How many cracks of a round going past have been played, for tests. */
  whizzes = 0;

  constructor(public g: Game, private fx: HitFx) {
    if (g.evq) return;
    offDice(() => {
      const geo = ribbonGeo();
      for (let i = 0; i < SHOT_FX.cap; i++) {
        const u = { uA: { value: V3() }, uB: { value: V3() }, uW: { value: .05 }, uPx: { value: .002 }, uMin: { value: SHOT_FX.minPx }, uTip: { value: 0 }, uTaper: { value: .35 }, uCol: { value: new THREE.Color(1, 1, 1) }, uInk: { value: INK.clone() }, uAlpha: { value: 1 }, uHot: { value: 1 } };
        const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
        const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.visible = false; m.layers.set(L_FX); m.renderOrder = 6; g.scene.add(m);
        this.streaks.push({ m, u, a: V3(), b: V3(), len: 0, t: 0, speed: 0, sl: 0, life: 0, mode: 0, on: false, done: false, born: 0 });
      }
      // the holes: a rim and a hole, each one instanced mesh for the whole pool, so 160 marks are two draws
      const N = SHOT_FX.marks, mk = (geo: THREE.BufferGeometry, off: number, op: number) => { const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: off, polygonOffsetUnits: off, side: THREE.DoubleSide }); const m = new THREE.InstancedMesh(geo, mat, N); m.frustumCulled = false; m.layers.set(L_FX); m.renderOrder = 2; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < N; i++) { m.setMatrixAt(i, MX.makeScale(0, 0, 0)); m.setColorAt(i, C1.setHex(0)); } g.scene.add(m); return m; };
      this.rim = mk(holeGeo(11, .5, .34, 7), -4, .9); this.hole = mk(holeGeo(9, .3, .2, 3), -6, 1);
      for (let i = 0; i < N; i++) this.marks.push({ p: V3(), q: new THREE.Quaternion(), s: 1, t: 0, on: false });
    });
  }
  private off() { return !!this.g.evq || this.g.noRender || !this.streaks.length; }
  /** The player looking out of a body in first person. */
  private fp() { const g = this.g; return !!g.me && g.me.alive && !g.cmd.on && !g.tab && g.phase !== 'menu' && g.phase !== 'cut' && g.staticT <= 0; }
  /** True if this shot came out of the player's own gun this tick: it starts beside the camera while one of the view model flashes is lit. */
  own(a: THREE.Vector3) {
    const g = this.g; if (!this.fp() || a.distanceToSquared(g.cam.position) > 16) return false;
    for (const k in g.vm) { const d = g.vm[k].userData; if (d.flash?.visible || d.flashL?.visible) return true; } return false;
  }

  // ------------------------------------------------------------ streaks
  private take(): Streak { let best = this.streaks[0], bt = -1; for (const s of this.streaks) { if (!s.on) return s; const k = s.mode ? s.t / s.life : s.t * s.speed / (s.len + s.sl); if (k > bt) { bt = k; best = s; } } return best; }
  /** A tracer, as Game.tracer asks for it. Bullets (tracerMat) travel; anything else is a beam drawn whole for a moment. */
  tracer(a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material, w: number) {
    if (this.off()) return; const g = this.g, len = a.distanceTo(b); if (len < .1) return;
    // Ironhold: a found gun's family, a trick's line or a driven attack has a look of its own, named by the tracer's width (src/loot/gunfx.ts)
    if (mat === tracerMat && IRON_TRACE.draw) { const mine = this.own(a); if (IRON_TRACE.draw(this, a, b, w, mine)) { if (!mine) this.passBy(a, b, len, 400); else this.ownTail(); return; } }
    const bullet = mat === tracerMat, heavy = bullet && w >= SHOT_FX.heavyW, mine = this.own(a), s = this.take();
    s.on = true; s.done = false; s.t = 0; s.a.copy(a); s.b.copy(b); s.len = len; s.born = g.time; s.mode = bullet ? 0 : 1; s.speed = heavy ? SHOT_FX.fast : SHOT_FX.speed; s.sl = Math.min(len, heavy ? SHOT_FX.lenFast : SHOT_FX.len); s.life = SHOT_FX.beam;
    colourOf(mat, s.u.uCol.value as THREE.Color); s.u.uW.value = bullet ? w * (heavy ? .7 : 1) : w * .8; s.u.uAlpha.value = 1; s.u.uHot.value = bullet ? 1 : .5; s.u.uTaper.value = bullet ? .3 : 1; s.u.uTip.value = bullet ? .3 : 0; (s.u.uInk.value as THREE.Color).copy(INK);
    this.place(s, 0); s.m.visible = true;
    if (heavy) { const q = this.take(); q.on = true; q.done = false; q.t = 0; q.a.copy(a); q.b.copy(b); q.len = len; q.mode = 2; q.life = SHOT_FX.smoke; q.speed = s.speed; q.sl = len; (q.u.uCol.value as THREE.Color).setRGB(.86, .82, .76); (q.u.uInk.value as THREE.Color).setRGB(.55, .5, .46); q.u.uW.value = .025; q.u.uHot.value = 0; q.u.uTaper.value = 1; q.u.uTip.value = 0; q.u.uAlpha.value = .55; this.place(q, 0); q.m.visible = false; }
    if (mine) this.ownShot(a, b, w, bullet); else this.passBy(a, b, len, bullet ? s.speed : 0);
  }
  // ------------------------------------------------------------ Ironhold looks (src/loot/gunfx.ts draws with these)
  /** One streak from the pool, set up by the caller: `mode` 0 travels from a to b at `speed` with a bright head `len` long, 1 is a line drawn
   *  whole that fades over `life` seconds, 2 is a smoke line. Colours are 0xRRGGBB. Returns false on a screen that draws nothing. */
  streak(a: THREE.Vector3, b: THREE.Vector3, o: { mode?: number; w: number; col: number; ink?: number; speed?: number; len?: number; life?: number; hot?: number; taper?: number; tip?: number; alpha?: number }) {
    if (this.off()) return false; const L = a.distanceTo(b); if (L < .05) return false; const s = this.take(), mode = o.mode || 0;
    s.on = true; s.done = false; s.t = 0; s.a.copy(a); s.b.copy(b); s.len = L; s.born = this.g.time; s.mode = mode; s.speed = o.speed || SHOT_FX.speed; s.sl = mode === 0 ? Math.min(L, o.len ?? SHOT_FX.len) : L; s.life = o.life ?? SHOT_FX.beam;
    (s.u.uCol.value as THREE.Color).setHex(o.col); (s.u.uInk.value as THREE.Color).setHex(o.ink ?? 0x1a1210); s.u.uW.value = o.w; s.u.uAlpha.value = o.alpha ?? 1; s.u.uHot.value = o.hot ?? 1; s.u.uTaper.value = o.taper ?? .3; s.u.uTip.value = o.tip ?? .3;
    this.place(s, 0); s.m.visible = mode !== 2; return true;
  }
  /** The heat, smoke wisp and echo of the player's own shot, for a look drawn in src/loot/gunfx.ts (its own brass is drawn there too). */
  private ownTail() { const g = this.g; if (g.time - this.tailT > .04) { this.tailT = g.time; this.heat += 1; sfx.tail(this.echo(), 0); } }
  /** A round going on off a metal plate: a short hot streak away from the hit along `dir`, and now and then the whine of it. */
  ricochet(p: THREE.Vector3, dir: THREE.Vector3) {
    if (this.off()) return; const s = this.take(), L = rr(5, 11);
    s.on = true; s.done = false; s.t = 0; s.a.copy(p); s.b.copy(p).addScaledVector(dir, L); s.b.y += rr(0, 1.5); s.len = s.a.distanceTo(s.b); s.mode = 0; s.speed = 160; s.sl = 1.6; s.born = this.g.time;
    (s.u.uCol.value as THREE.Color).setHex(0xffd066); (s.u.uInk.value as THREE.Color).copy(INK); s.u.uW.value = .025; s.u.uAlpha.value = 1; s.u.uHot.value = 1; s.u.uTaper.value = .2; s.u.uTip.value = .15; this.place(s, 0); s.m.visible = true;
    if (Math.random() < .4) { const v = this.g.vol(p); if (v > .05) sfx.whine(v); }
  }
  /** Lays a streak along its line for how far it has gone. */
  private place(s: Streak, dt: number) {
    const A = s.u.uA.value as THREE.Vector3, B = s.u.uB.value as THREE.Vector3, mat = s.m.material as THREE.ShaderMaterial;
    // A bullet streak is drawn solid and writes depth, so the picture's own ink pass outlines it and the far air does not wash it out.
    // A beam or a smoke line fades, so it is see-through and writes none.
    mat.transparent = s.mode !== 0; mat.depthWrite = s.mode === 0;
    if (s.mode === 0) {
      const head = Math.min(s.len, Math.max(s.t * s.speed, Math.min(s.len, s.sl))), tail = Math.max(0, head - s.sl);
      A.lerpVectors(s.a, s.b, tail / s.len); B.lerpVectors(s.a, s.b, head / s.len);
    } else { A.copy(s.a); B.copy(s.b); const k = Math.max(0, 1 - s.t / s.life); s.u.uAlpha.value = s.mode === 2 ? .55 * k : Math.min(1, k * 1.6); }
    // the line keeps a few pixels wide, worked out from the camera's lens
    const c = this.g.cam; s.u.uPx.value = 2 * Math.tan(c.fov * Math.PI / 360) / Math.max(200, this.g.pipe.h); void dt;
  }
  update(dt: number) {
    if (this.off() || dt <= 0) return; if (this.dbg.freeze) dt = 0;
    for (const s of this.streaks) {
      if (!s.on) continue;
      // a streak is always drawn at least once: it is put away on the update after the one in which it finished
      if (s.done) { s.on = false; s.m.visible = false; continue; }
      // a round fired this tick is first drawn from the muzzle, so the player's own streak is seen leaving the gun before it runs into the sights
      if (s.mode !== 0 || s.born !== this.g.time) s.t += dt;
      if (s.mode === 0) { if (s.t * s.speed - s.sl >= s.len) s.done = true; }
      else if (s.mode === 2) { s.m.visible = true; if (s.t >= s.life) s.done = true; }
      else if (s.t >= s.life) s.done = true;
      if (dt) this.place(s, dt);
    }
    this.heat = Math.max(0, this.heat - dt * SHOT_FX.cool);
    // the holes fade over their last three seconds
    const now = this.g.time; let dirty = this.markDirty;
    for (let i = 0; i < this.marks.length; i++) { const m = this.marks[i]; if (!m.on) continue; const left = SHOT_FX.markLife - (now - m.t); if (left <= 0) { m.on = false; this.rim.setMatrixAt(i, MX.makeScale(0, 0, 0)); this.hole.setMatrixAt(i, MX); dirty = true; } else if (left < 3) { this.setMark(i, left / 3); dirty = true; } }
    if (dirty) { this.rim.instanceMatrix.needsUpdate = this.hole.instanceMatrix.needsUpdate = true; if (this.rim.instanceColor) this.rim.instanceColor.needsUpdate = true; if (this.hole.instanceColor) this.hole.instanceColor.needsUpdate = true; this.markDirty = false; }
  }

  // ------------------------------------------------------------ a round going past the player
  /** Crack and hiss when a shot that is not the player's own goes by within `whizR` of the camera; a flinch of the view inside `flinchR`. */
  private passBy(a: THREE.Vector3, b: THREE.Vector3, len: number, speed: number) {
    const g = this.g; if (!this.fp()) return; const c = g.cam.position;
    T1.subVectors(b, a); const k = Math.max(0, Math.min(1, T2.subVectors(c, a).dot(T1) / (len * len)));
    if (k <= 0) return;   // it started beside the camera and went away: not a pass
    T3.copy(a).addScaledVector(T1, k); const d = T3.distanceTo(c); if (d > SHOT_FX.whizR) return;
    if (g.time - this.whizT < SHOT_FX.whizGap && g.time >= this.whizT) return; this.whizT = g.time; this.whizzes++;
    // which side it went by: the camera's right, from the way the player faces
    const ry = g.yaw, rx = -Math.cos(ry), rz = Math.sin(ry), side = ((T3.x - c.x) * rx + (T3.z - c.z) * rz) / Math.max(.3, d);
    const near = 1 - d / SHOT_FX.whizR, at = speed > 0 ? Math.min(.25, k * len / speed) : 0;
    sfx.whiz(.35 + near * .65, Math.max(-1, Math.min(1, side)), near, at);
    if (d < SHOT_FX.flinchR) this.fx.nudge(-side * (1 - d / SHOT_FX.flinchR) * 1.4, (1 - d / SHOT_FX.flinchR) * .8);
  }

  // ------------------------------------------------------------ the player's own gun
  /** Brass, smoke, the dust ring of a heavy round and the shot's echo off the walls round the player. */
  private ownShot(a: THREE.Vector3, b: THREE.Vector3, w: number, bullet: boolean) {
    const g = this.g, me = g.me!, kind = me.kind, first = this.lastShotT !== g.time; this.lastShotT = g.time; if (!first || !bullet) return;   // a scattergun's pellets are one shot
    const fx = this.fx, scatter = kind === 'breacher', long = kind === 'longshot', cannon = kind === 'gantry';
    const fw = T1.subVectors(b, a).normalize(), rx = -Math.cos(g.yaw), rz = Math.sin(g.yaw);
    this.heat += 1;
    // a wisp of smoke off the muzzle once the barrel is hot, a cloud off the scattergun every time
    T2.copy(a).addScaledVector(fw, .25);
    if (scatter) { fx.puff(T2, .32, M.smoke, fw.x * 1.6, .5, fw.z * 1.6, .55); fx.puff(T2, .22, M.smoke, fw.x * 2.4 + rx * .5, .7, fw.z * 2.4 + rz * .5, .45); }
    else if (this.heat > SHOT_FX.smokeAt && Math.random() < .45) fx.puff(T2, .09 + Math.min(.08, this.heat * .006), M.smoke, fw.x * .3, .8, fw.z * .3, .9);
    // the Long Rifle (and the cannon) kick a ring of dust up off the ground in front
    if (long || cannon) { const x = a.x + fw.x * 2, z = a.z + fw.z * 2; fx.ring(x, z, long ? 2.4 : 3.2, 0xe8c99a, .38); for (let i = 0; i < 5; i++) { const t = i / 5 * 6.28; fx.puff(T3.set(x + Math.cos(t) * .6, .15, z + Math.sin(t) * .6), .26, M.dust, Math.cos(t) * 2.2, .35, Math.sin(t) * 2.2, .5); } }
    // brass out to the right: it arcs, lands and rings
    if (!scatter && !cannon && g.time - this.brassT > .045) { this.brassT = g.time; T3.copy(a).addScaledVector(fw, -.4); T3.x += rx * .06; T3.z += rz * .06; T3.y += .03; const br = fx.bit(T3, 1, brassMat(), rx * rr(2, 3.2) + fw.x * rr(-.4, .3), rr(2, 3), rz * rr(2, 3.2) + fw.z * rr(-.4, .3), .9); if (br) { const s = long ? SHOT_FX.brass * 1.4 : SHOT_FX.brass; br.m.scale.set(s, s, s * 2.6); } sfx.brass(rr(.38, .5), long ? 1 : 0); }
    if (scatter) sfx.brass(.62, 2);   // the spent shell off the pump
    // the shot's tail: a slap off a wall or rock close by, a long roll over open ground
    if (g.time - this.tailT > .04) { this.tailT = g.time; sfx.tail(this.echo(), scatter ? 1 : long ? 2 : cannon ? 3 : kind === 'patch' ? 4 : 0); }
    void w;
  }
  /** How close the nearest wall, building or big rock is, 0 (nothing within `echoR`) to 1 (right beside the player). Worked out at most every 0.3 s. */
  echo() {
    const g = this.g, me = g.me; if (!me) return 0; if (g.time - this.echoT < .3 && g.time >= this.echoT) return this.echoK; this.echoT = g.time;
    const R = SHOT_FX.echoR, x = me.pos.x, z = me.pos.z; let d = R;
    for (const b of g.buildings) { if (!b.alive || b.h < 1.6 || Math.abs(b.pos.x - x) > R + b.hx || Math.abs(b.pos.z - z) > R + b.hz) continue; d = Math.min(d, g.distToBox(b, x, z)); }
    for (const p of g.props) { if (!p.alive || p.h < 1.6 || p.dress || Math.abs(p.x - x) > R + p.r) continue; d = Math.min(d, Math.max(0, Math.hypot(p.x - x, p.z - z) - p.r)); }
    return this.echoK = Math.max(0, 1 - d / R);
  }

  // ------------------------------------------------------------ bullet holes
  /** Leaves a hole at `p` facing out along `n` (a unit vector), for `kind` of surface, `size` metres across. */
  mark(p: THREE.Vector3, n: THREE.Vector3, kind: string, size: number) {
    if (this.off()) return; const i = this.markI = (this.markI + 1) % this.marks.length, m = this.marks[i];
    m.on = true; m.t = this.g.time; m.s = size * rr(.8, 1.2); m.p.copy(p).addScaledVector(n, .015 + Math.random() * .01);
    m.q.setFromUnitVectors(Z, n); Q.setFromAxisAngle(Z, rr(0, 6.28)); m.q.multiply(Q);
    const col = MARK_COL[kind] || MARK_COL.dirt; this.rim.setColorAt(i, C1.setHex(col[0])); this.hole.setColorAt(i, C1.setHex(col[1]));
    this.setMark(i, 1); this.markDirty = true;
  }
  private setMark(i: number, k: number) { const m = this.marks[i], s = Math.max(.001, m.s * k); MX.compose(m.p, m.q, S.set(s, s, s)); this.rim.setMatrixAt(i, MX); this.hole.setMatrixAt(i, MX); }

  // ------------------------------------------------------------ the view model flash
  /** Every frame before drawing: picks one of the inked flash shapes for each shot, turns it, and shrinks it when aimed down the sights. */
  flashes() {
    const g = this.g; if (this.off()) return;
    for (const k in g.vm) for (const f of [g.vm[k].userData.flash, g.vm[k].userData.flashL] as (THREE.Object3D | undefined)[]) {
      if (!f || !f.userData.kind) continue;
      if (!f.userData.variants) { for (const c of f.children) c.visible = false; const [ink, mid, hot] = f.userData.mats; f.userData.variants = flashShapes(f, f.userData.s, f.userData.kind, ink, mid, hot); }
      const v = f.userData.variants as THREE.Object3D[];
      if (this.dbg.flash && f.userData.shown) f.visible = true;
      if (!f.visible) continue;
      // a new shot turns the flash (the gun sets a fresh angle each shot): show a different shape from last time
      if (f.userData.rot !== f.rotation.z) { f.userData.rot = f.rotation.z; let n = Math.floor(Math.random() * v.length); if (n === f.userData.pick) n = (n + 1) % v.length; f.userData.pick = n; f.userData.shown = true; }
      for (let i = 0; i < v.length; i++) v[i].visible = i === f.userData.pick;
      f.scale.setScalar(1 - g.ads * SHOT_FX.flashAds);
    }
  }
}

/** The colour a tracer's material is drawn in, whatever kind of material it is. */
function colourOf(mat: THREE.Material, out: THREE.Color) {
  const m = mat as any; if (m.color) return out.copy(m.color); const u = m.uniforms?.uColor?.value; if (u && u.isColor) return out.copy(u); return out.setRGB(1, .95, .66);
}
/** A ragged hole: a ring of `n` points between two radii, with a few long cracks. Made on its own fixed dice so it is the same every time. */
function holeGeo(n: number, r0: number, r1: number, cracks: number) {
  let q = 777 + n; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
  const pos: number[] = [0, 0, 0], idx: number[] = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, d = (i % Math.max(1, Math.round(n / cracks)) === 0 ? r0 : r1) * (.8 + r() * .4); pos.push(Math.cos(a) * d, Math.sin(a) * d, 0); idx.push(0, i + 1, (i + 1) % n + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}

// ---------------------------------------------------------------- muzzle flash shapes
/** Builds the inked flash shapes for one gun's view model: four different stars (black ink behind, orange, a white-hot middle), only one
 *  shown per shot. `kind` shapes them: a rifle's is small and spiky, the scattergun's wide and short, the Long Rifle's long and narrow with
 *  side vents. Built on dice of its own. */
export function flashShapes(parent: THREE.Object3D, s: number, kind: 'rifle' | 'scatter' | 'long' | 'pistol' | 'cannon', ink: THREE.Material, mid: THREE.Material, hot: THREE.Material) {
  return offDice(() => {
    const out: THREE.Object3D[] = []; let q = 91 + kind.length * 7; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
    for (let v = 0; v < 4; v++) {
      const grp = new THREE.Group(); grp.rotation.z = v * 1.3; parent.add(grp); out.push(grp);
      const n = kind === 'scatter' ? 9 + v : kind === 'long' ? 4 + (v % 2) * 2 : 5 + v, w = kind === 'scatter' ? 1.5 : kind === 'long' ? .75 : 1, h = kind === 'scatter' ? .7 : kind === 'long' ? 1.25 : 1;
      const pts: [number, number][] = []; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * Math.PI * 2 + (r() - .5) * .25, d = i % 2 ? .22 + r() * .08 : .62 + r() * .4; pts.push([Math.cos(a) * d * w, Math.sin(a) * d * h]); }
      const shape = new THREE.Shape(); pts.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y)); const geo = new THREE.ShapeGeometry(shape);
      const add = (mat: THREE.Material, k: number, z: number, rot: number) => { const m = new THREE.Mesh(geo, mat); m.scale.set(k * s, k * s, 1); m.position.z = z * s; m.rotation.z = rot; m.layers.set(L_FX); grp.add(m); };
      const k = SHOT_FX.flash; add(ink, .32 * k, -.012, 0); add(mid, .26 * k, 0, 0); add(hot, .14 * k, .012, .4);
      if (kind === 'long') for (const sx of [-1, 1]) { const vent = new THREE.Mesh(geo, mid); vent.scale.set(.3 * k * s, .14 * k * s, 1); vent.position.set(sx * .34 * k * s, 0, .006 * s); vent.layers.set(L_FX); grp.add(vent); }
    }
    return out;
  });
}

// The fight reads and lands from above (stage E of the command view design). From above the game kept its hit words and numbers off
// (game.ts gates them with !cmd.on, so a word on every fall did not bury the fight), and HitFx cut its sparks and stars past 120 m of the
// camera, which is where the far stops sit. This puts back what helps a commander read the fight, sized for the height:
//  - a white hit flash on bodies in view (HitFx does it up to 120 m; beyond, this does, twelve a frame at most);
//  - a comic star on a hit over 8% of the body's health or every third small one, at max(.5 m, 10 px), for the far stops (HitFx draws its
//    own up close): yellow on a foe, red on one of ours, teal on a shield;
//  - damage numbers summed per body over .35 s: hits by the picked crew or by an ability (any caster, 1.2 s after it goes off) yellow 20 px,
//    hits on ours red 16 px, crits 26 px, each with a 3 px ink edge, fourteen at most;
//  - "KO!" (or the kind's own word) at 26 px on a body that falls in view, red for ours, merged by the HUD into "KO! ×3", and a ring burst;
//  - the words for blasts and falling buildings at 30 px, and a small camera kick (cam.ts);
//  - tracers at least 2.5 px wide;
//  - a blast's light as a pool round it (Command.blastK, read by Game.explode).
// For show only. It wraps g.fx.hit, g.fx.kill, g.explode and g.killBuilding the first time the view from above draws: the old one runs
// first, every time, and this only adds to it while the view is up and the frame is drawn. The stars are one instanced mesh made then,
// inside offDice. Chance comes from rng.ts, never Math.random.
import * as THREE from 'three';
import type { Game } from '../game';
import type { Command } from '../command';
import { offDice, L_FX, PRE_DRAW, V3, M } from '../gfx';
import { UNIT, Unit, Building, fac } from '../data';
import { unitRule } from '../core/registry';
import { abilityOf } from '../core/ability';
import { isEnemy } from '../core/sides';
import { SW } from './switch';
import { bump } from './cam';
import { fallen } from './fallen';
import { budget } from './budget';
import { nightK } from './small';

let G: Game | null = null, C: Command | null = null, on = false, frameT = -1;
const TMP = V3(), S2 = [0, 0];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** HUD pixels a metre near the middle of the view. */
const pxm = () => 900 / (2 * C!.h);
function inView(x: number, y: number, z: number, m = 30) { const W = G!.hud.W, H = G!.hud.H; return C!.screen(x, y, z, S2) && S2[0] > -m && S2[0] < W + m && S2[1] > -m && S2[1] < H + m; }
/** Can the player see this body from above: in view, and for a foe inside the crew's sight. */
function seen(u: Unit) { const g = G!; if (u.inside) return false; if (isEnemy(u.team, g.myTeam) && !g.fog.sees(u.pos.x, u.pos.z)) return false; return inView(u.pos.x, UNIT[u.kind].bodyY, u.pos.z); }
const camFlat = (x: number, z: number) => { const c = G!.cam.position; return Math.hypot(x - c.x, z - c.z); };

// ---------------------------------------------------------------- words and numbers, through the HUD's own floating text
let STYLE = false;
function style() {
  if (STYLE || typeof document === 'undefined') return; STYLE = true; const s = document.createElement('style'); s.id = 'tdJuice';
  // numbers carry a 3 px ink edge drawn under the fill (L4), so a red number on our crew reads on orange ground
  s.textContent = '.fl.td-dy{color:#ffc21a}.fl.td-dr{color:#ff6a55}.fl.td-dc{color:#ffe56a}.fl.td-w{color:var(--yel)}.fl.td-wb{color:var(--red)}'
    + '.fl.td-dy,.fl.td-dr,.fl.td-dc{-webkit-text-stroke:3px #0e0d14;paint-order:stroke fill}';
  document.head.appendChild(s);
}
/** One float, at `px` HUD pixels on screen whatever the height (the HUD scales a float down by its distance; this undoes that). */
function say(pos: THREE.Vector3, text: string, cls: string, px: number) {
  const hud = G!.hud as any, fl = hud.floats as { el: HTMLElement }[], n = fl.length, last = fl[n - 1];
  G!.hud.damage(pos, text, cls);
  const f = fl[fl.length - 1]; if (!f || f === last) return false;   // merged onto a word already up
  const far = clamp(15 / Math.max(1, G!.cam.position.distanceTo(pos)), .3, 1); f.el.style.fontSize = (Math.max(13, px) / far).toFixed(1) + 'px';
  return true;
}
interface Sum { u: Unit; amt: number; t: number; crit: boolean; cls: string; px: number }
const SUMS = new Map<Unit, Sum>(); const NUMS: number[] = [];   // when each number now up was put up
function flush(s: Sum) {
  SUMS.delete(s.u); const t = G!.pipe.time; while (NUMS.length && t - NUMS[0] > .8) NUMS.shift(); if (NUMS.length >= 14 || s.amt < .5) return;
  const st = UNIT[s.u.kind]; TMP.set(s.u.pos.x, st.headY + .4, s.u.pos.z);
  if (say(TMP, (s.crit ? 'CRIT ' : '') + Math.max(1, Math.round(s.amt)), s.crit ? 'td-dc' : s.cls, s.crit ? 26 : s.px)) NUMS.push(t);
}

// ---------------------------------------------------------------- stars for the far stops
const NS = 24; let stars: THREE.Mesh | null = null, sg: THREE.InstancedBufferGeometry | null = null, sA: THREE.InstancedBufferAttribute | null = null, sB: THREE.InstancedBufferAttribute | null = null;
const SL: { x: number; y: number; z: number; s: number; t: number; c: number[]; rot: number }[] = []; let starRot = 0;
const COL = { foe: [1, .76, .1], ours: [1, .3, .23], shield: [.3, .95, .9] };
function makeStars(g: Game) {
  offDice(() => {
    const q = new THREE.PlaneGeometry(2, 2); sg = new THREE.InstancedBufferGeometry(); sg.index = q.index; sg.setAttribute('position', q.getAttribute('position'));
    sA = new THREE.InstancedBufferAttribute(new Float32Array(NS * 4), 4); sB = new THREE.InstancedBufferAttribute(new Float32Array(NS * 4), 4); sA.setUsage(THREE.DynamicDrawUsage); sB.setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute('iA', sA); sg.setAttribute('iB', sB); sg.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
      vertexShader: `attribute vec4 iA; attribute vec4 iB; varying vec2 vL; varying vec4 vB;
        void main(){ vB=iB; vL=position.xy; vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
          vec3 w=iA.xyz+(r*position.x+u*position.y)*iA.w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `varying vec2 vL; varying vec4 vB;
        void main(){ float a=atan(vL.y,vL.x)+vB.w, r=length(vL);
          // seven uneven points, the way a pen draws one
          float k=fract(a/6.2832*7.), pt=abs(k-.5)*2., e=.46+.5*pow(pt,2.2)*(.8+.2*sin(floor(a/6.2832*7.)*2.7));
          float px=fwidth(r); float fillC=1.-smoothstep(e*.78-px,e*.78+px,r), ink=1.-smoothstep(e-px,e+px,r), core=1.-smoothstep(e*.36-px,e*.36+px,r);
          if(ink<.01) discard; vec3 c=mix(vec3(.055,.05,.08),vB.rgb,fillC); c=mix(c,vec3(1.,.98,.9),core);
          gl_FragColor=vec4(c,ink); }` });
    stars = new THREE.Mesh(sg, m); stars.frustumCulled = false; stars.renderOrder = 44; stars.layers.set(L_FX); g.scene.add(stars);
  });
}
function star(x: number, y: number, z: number, c: number[]) { if (SL.length >= NS) SL.shift(); starRot += 2.39996; SL.push({ x, y, z, s: Math.max(.5, 10 / pxm()) * .5, t: 0, c, rot: starRot }); }
function drawStars(dt: number) {
  if (!stars) return; let n = 0;
  for (let i = SL.length - 1; i >= 0; i--) { SL[i].t += dt; if (SL[i].t > .14) SL.splice(i, 1); }
  for (const s of SL) { const k = s.t / .14, sc = s.s * (k < .3 ? .5 + k / .3 * .9 : 1.4 - (k - .3) * .9); sA!.setXYZW(n, s.x, s.y, s.z, sc); sB!.setXYZW(n, s.c[0], s.c[1], s.c[2], s.rot); n++; }
  sg!.instanceCount = n; stars.visible = n > 0; sA!.needsUpdate = sB!.needsUpdate = true;
}

// ---------------------------------------------------------------- the wraps
let flashes = 0, small = 0;
/** L4: when each body's last ability goes off (its wind-up start, and the end of it). Stamped by a wrap on g.useAbility, and, for the bots'
 *  casts (they call core useAbility, not g.useAbility), by a cooldown seen to jump up between two frames from above. */
const CASTT = new WeakMap<Unit, [number, number]>(), CDS = new WeakMap<Unit, Record<string, number>>();
function stamp(u: Unit, key: string) { const a = abilityOf(u.kind, key); if (a) { const t = G!.time; CASTT.set(u, [t, t + (a.cast || 0)]); } }
function watchCasts(g: Game) {
  for (const u of g.units) {
    const cd = u.abCd; if (!u.alive || !cd) continue; let p = CDS.get(u); if (!p) CDS.set(u, p = {});
    for (const k in cd) { const v = cd[k], was = p[k]; if (was !== undefined && v > was + .01) stamp(u, k); p[k] = v; }
  }
}
/** Did this body's ability go off in the last 1.2 s (or is it going off)? */
function cast(from: Unit | Building): boolean { const c = CASTT.get(from as Unit); return !!c && G!.time >= c[0] && G!.time < c[1] + 1.2; }
function onHit(u: Unit, amt: number, from: Unit | Building | null, crit: boolean, shielded: boolean) {
  const g = G!, Cm = C!; if (!u.alive || !seen(u)) return;
  const ours = u.team === g.myTeam, frac = amt / Math.max(1, u.maxHp), st = UNIT[u.kind];
  // up close HitFx draws its own flash and star; past its reach this does both
  if (camFlat(u.pos.x, u.pos.z) > 120) {
    if (flashes < 12) { flashes++; g.fx.flash(u.obj, .07); }
    if (frac > .08 || crit || ++small % 3 === 0) star(u.pos.x, st.bodyY, u.pos.z, shielded ? COL.shield : ours ? COL.ours : COL.foe);
  }
  const by = !!from && ((Cm.sel as Set<any>).has(from) || cast(from)); if (!by && !ours) return;
  let s = SUMS.get(u); if (!s) SUMS.set(u, s = { u, amt: 0, t: g.pipe.time, crit: false, cls: ours ? 'td-dr' : 'td-dy', px: ours ? 16 : 20 }); s.amt += amt; s.crit = s.crit || crit;
}
function onKill(u: Unit) {
  const g = G!, s = SUMS.get(u); if (s) flush(s); if (!seen(u)) return;
  const st = UNIT[u.kind], ours = u.team === g.myTeam; TMP.set(u.pos.x, st.headY + .4, u.pos.z);
  say(TMP, unitRule(u.kind).koWord || 'KO!', ours ? 'kobad' : 'ko', 26);
  g.fx.ring(u.pos.x, u.pos.z, Math.max(1.2, st.rad * 3), ours ? 0xff4b3a : 0xffc21a, .4);
}
function onBlast(p: THREE.Vector3, team: number, radius: number, mode: boolean | number) {
  const g = G!; if (!inView(p.x, 0, p.z, 0) || !g.fog.sees(p.x, p.z)) return;
  const veyl = !!mode, acid = mode === 2; TMP.set(p.x, 2.2, p.z);
  say(TMP, acid ? 'SPLORCH!' : veyl ? 'WHUMM!' : 'BOOM!', team === g.myTeam || (team < 0 && !veyl) ? 'ko' : 'kobad', 30);
  bump(g, C!, p.x, p.z, radius / 5.5);
}
function onFall(b: Building) {
  const g = G!; if (!inView(b.pos.x, 0, b.pos.z, 0) || (isEnemy(b.team, g.myTeam) && !C!.known(b))) return;
  const veyl = fac(b.team) !== 0, tall = b.h > Math.max(b.hx, b.hz) * 1.9; TMP.set(b.pos.x, b.h * .6, b.pos.z);
  say(TMP, tall ? 'TIMBERRR!' : veyl ? 'KRA-KOOM!' : 'CRUNCH!', b.team === g.myTeam ? 'kobad' : 'ko', 30);
  bump(g, C!, b.pos.x, b.pos.z, 1.2);
}
const live = () => on && !!SW.juice && !!G && !G.noRender && !G.evq && G.cmd.on && !G.cmd.map;

// ---------------------------------------------------------------- a blast sized for the height (stage L1, __oreTop.blast)
// Game.explode sizes its smoke, burst, scorch and crater for first person; the near stop shows only 19 m top to bottom, so one grenade
// buried a quarter of the screen and left a black star (40 s) and a ring of orange rocks (150 s). While the view is up the four calls get
// smaller arguments (the old function still runs, so it rolls the same dice), and a pass before each draw shortens what is left over:
// smoke gone at three quarters of its life, scorch gone after 12 s, a crater a bare blot (no rocks) gone after 20 s, the scorch paint
// softened. The pools' own clocks are left alone, so which pool slot is reused, and whether a new crater has to be made (three.js draws
// a UUID from Math.random for it), is the same as with the view down. Everything is put back the frame the view lands.
// Sizes follow the view being up, not the frame being drawn: a scorch made on a skipped frame stays on screen for seconds.
const upB = () => on && !!SW.blast && !!G && !G.evq && G.cmd.on && !G.cmd.map;
// Round 3 (stage N1, __oreTop.blot3): the blots were still the biggest shapes on the ground in a fight, so they go sooner (scorch 8 s,
// crater 12 s) and lighter: #8a7068, tuned from the design's #6a5048, which measured 34% under the ground against the 25% asked (stageN/log-n5.txt; #8a7068 is 22 to 24%); with the key at 0 the stage L numbers (12 s, 20 s, #5a4038) come back.
const SCORCH_TOP = new THREE.Color(0x8a7068), SCORCH_L = new THREE.Color(0x5a4038), SCORCH0 = new THREE.Color(); let scorchSet = false;
(globalThis as any).__oreBlot = SCORCH_TOP;   // for the bench: the paint can be tried live
const HELD = new Set<{ m: THREE.Object3D; t: number }>(), CR_S = new WeakMap<THREE.Object3D, THREE.Vector3>();
let SC_AGE = 8, CR_AGE = 12; const FADE = 2;
/** Stage Y (Small 9): at most this many blots at once from above; by night the paint goes this way, by .45 at full night. */
const BLOT_MAX = 6, BLOT_NIGHT = new THREE.Color(0xc8b8ae), AGES: number[] = [];
function leftovers(g: Game) {
  const a = upB(), sc = M.scorch?.uniforms?.uColor?.value as THREE.Color | undefined, k3 = SW.blot3 !== 0 ? 1 : 0;
  SC_AGE = k3 ? 8 : 12; CR_AGE = k3 ? 12 : 20;
  const y = a && !!SW.small;   // stage Y (Small 9): by night lighter, as if at 55%; fading over the second half of their time; six at most
  if (sc) { if (a && !scorchSet) { SCORCH0.copy(sc); scorchSet = true; } if (a) { sc.copy(k3 ? SCORCH_TOP : SCORCH_L); if (y) sc.lerp(BLOT_NIGHT, .45 * nightK()); } else if (!a && scorchSet) { sc.copy(SCORCH0); scorchSet = false; } }
  if (!a) {
    if (HELD.size) for (const h of HELD) {
      if (h.t <= 0) continue; const m = h.m; m.visible = true;
      if ('s' in h) { if (h.t >= 4) { const s = (h as any).s; m.scale.set(s, s, 1); } }
      else { for (const c of m.children) c.visible = true; const s0 = CR_S.get(m); if (s0) m.scale.copy(s0); }
    }
    HELD.clear(); return;
  }
  // smoke and fire puffs: drawn on three quarters of their clock (the game sets their size again every frame, so nothing to put back)
  for (const f of g.puffs) if (f.t > 0) { const k = (1 - f.t / f.life) / .75; if (k >= 1) f.m.scale.setScalar(.001); else { const s = f.s * (.4 + k) * (1 - k * k); f.m.scale.set(s, s, s); } }
  // stage Y: the newest six blots (scorch and crater alike) stay, older ones go first
  let cut = Infinity; if (y) { AGES.length = 0; for (const s of g.scorch) if (s.t > 0 && 40 - s.t < SC_AGE) AGES.push(40 - s.t); for (const c of g.craters) if (c.t > 0 && 150 - c.t < CR_AGE) AGES.push(150 - c.t); if (AGES.length > BLOT_MAX) { AGES.sort((p, q) => p - q); cut = AGES[BLOT_MAX - 1]; } }
  const fadeS = y ? SC_AGE / 2 : FADE, fadeC = y ? CR_AGE / 2 : FADE;
  for (const s of g.scorch) if (s.t > 0) {
    const age = 40 - s.t; HELD.add(s); if (age >= SC_AGE || age > cut) { s.m.visible = false; continue; }
    s.m.visible = true; const k = Math.min(1, (SC_AGE - age) / fadeS, s.t / 4) * s.s; s.m.scale.set(k, k, 1);
  }
  for (const c of g.craters) if (c.t > 0) {
    const age = 150 - c.t, m = c.m; HELD.add(c); for (let i = 1; i < m.children.length; i++) m.children[i].visible = false;
    if (age < CR_AGE - Math.max(FADE, fadeC)) { let s0 = CR_S.get(m); if (!s0) CR_S.set(m, s0 = new THREE.Vector3()); s0.copy(m.scale); }
    if (age >= CR_AGE || age > cut) { m.visible = false; continue; }
    m.visible = true; const s0 = CR_S.get(m); if (s0 && age > CR_AGE - fadeC) m.scale.copy(s0).multiplyScalar(Math.max(.001, (CR_AGE - age) / fadeC));
  }
}
function attach(g: Game) {
  // HitFx grows its stars with distance so they read across the yard in first person; from above that made one star cover a squad.
  // While the view is up the growth is undone, so a star is about .6 m (and never under 10 px: see star() for the far stops).
  const st0 = (g.fx as any).star.bind(g.fx);
  (g.fx as any).star = (p: THREE.Vector3, size: number, col: number, life?: number) => {
    if (live()) { const f = Math.max(1, g.cam.position.distanceTo(p) / 13) ** .75; size = Math.min(size * f, Math.max(size * 1.5, 5 / pxm())) / f; }
    st0(p, size, col, life);
  };
  const fx = g.fx as any, hit = fx.hit.bind(fx), kill = fx.kill.bind(fx), G2 = g as any, ex = G2.explode.bind(g), kb = G2.killBuilding.bind(g);
  // ours runs inside offDice: the HUD's floating words jitter with Math.random, and a first flash makes a white copy of a material
  fx.hit = (u: Unit, amt: number, from: any, crit = false, sh = false) => { hit(u, amt, from, crit, sh); if (live()) offDice(() => onHit(u, amt, from, crit, sh)); };
  fx.kill = (u: Unit, from: any) => { kill(u, from); if (live()) offDice(() => onKill(u)); if (on && !g.evq && g.cmd.on && !g.cmd.map) fallen(g, u); };
  G2.explode = (p: THREE.Vector3, team: number, dmg: number, radius: number, from: any, mode: any = false) => { ex(p, team, dmg, radius, from, mode); if (live()) offDice(() => onBlast(p, team, radius, mode)); };
  G2.killBuilding = (b: Building) => { const was = b.alive; kb(b); if (was && live()) offDice(() => onFall(b)); };
  // L4: an ability's hits are yellow whoever cast it; the wrap only notes the time, the rule runs as before
  const ua = G2.useAbility.bind(g); G2.useAbility = (u: Unit, key: string, t?: any) => { const ok = ua(u, key, t); if (ok && on) stamp(u, key); return ok; };
  // L1: a blast's smoke, burst, scorch and crater sized for the height (see upB above)
  const pf = G2.puff.bind(g), pw = G2.pow.bind(g), sa = G2.scorchAt.bind(g), cr = G2.crater.bind(g);
  G2.puff = (p: THREE.Vector3, n: number, size: number, mat?: THREE.Material, up?: number, spread?: number, life?: number) => pf(p, n, upB() ? size * .6 : size, mat, up, spread, life);
  G2.pow = (p: THREE.Vector3, size: number, mode?: number) => pw(p, upB() ? size * .55 : size, mode);
  G2.scorchAt = (p: THREE.Vector3, size: number) => sa(p, upB() ? size * .5 : size);
  G2.crater = (p: { x: number; z: number }, r: number) => cr(p, upB() ? r * .6 : r);
  PRE_DRAW.push(() => leftovers(g));
  // tracers at least 2.5 px wide from above (the octahedron is a metre across at scale 1)
  PRE_DRAW.push(() => { if (!live()) return; const w = 2.5 / pxm(); for (const t of g.tracers) if (t.t > 0 && t.m.visible && t.m.scale.x < w) { t.m.scale.x = t.m.scale.z = w; } });
}

/** Once a frame from Command.view(), after the look. `s` is how far the view is up. */
export function juice(g: Game, Cm: Command, s: number) {
  if (s >= .5) budget(g, Cm, s);   // the draw budget (budget.ts) hooks the renderer the first time the view is up
  if (s < .5 || !SW.juice) { on = false; if (stars) stars.visible = false; SUMS.clear(); SL.length = 0; frameT = -1; return; }
  if (!G) { G = g; C = Cm; style(); attach(g); makeStars(g); }
  on = true; const t = g.pipe.time, dt = frameT < 0 ? 0 : clamp(t - frameT, 0, .1); frameT = t; flashes = 0;
  watchCasts(g);
  for (const s of [...SUMS.values()]) if (!s.u.alive || t - s.t >= .35) offDice(() => flush(s));
  drawStars(dt);
}

// The picture from above (stage A of the command view design). Called once a frame at the end of Command.view(), after the hour has been
// set (pipe.setSky) and before the lamps and the draw. It sets, by how far the view is up:
//  - SHARED.uTop, which turns on the command block in the toon shader (gfx.ts): the ground squeezed into a quiet band of tone, bodies lifted,
//    lit from the top and given a hard rim fixed to the camera;
//  - the key light pulled toward a high stage light on the camera's side, so shadows are short and fall behind the bodies;
//  - no cloud shadows; the ink rule for a high view remapped so inner lines come back at the near stops; a little more vignette;
//  - which materials are bodies (uFig 1) and buildings (.5);
//  - up to four light pools: the fights in view, the picked crew, or the middle of the view when nothing is going on.
//
// Nothing here is read by the rules. Nothing is made here: it only writes numbers into objects that already exist.
import * as THREE from 'three';
import type { Game } from '../game';
import type { Command } from '../command';
import { SHARED, PRE_DRAW, M } from '../gfx';
import type { Pipeline } from '../gfx';
import { KEYDIR, ENV } from '../light';
import { LOD } from '../meshes';
import { isEnemy } from '../core/sides';
import { isWorker } from '../data';
import { SW } from './switch';
import { see, unsee } from './see';
// Stage M bench keys (see the uTopM uniform in gfx.ts)
(() => { for (const [k, v] of Object.entries({ floor: 1, base: 1, baseQ: 1 })) if (SW[k] === undefined) SW[k] = v; })();
if (SW.lightU === undefined) SW.lightU = 1;   // stage U bench key: lights that dim at night (uTopU in gfx.ts)
if (SW.warm === undefined) SW.warm = 1;   // stage W bench key: a warm pool on the picked crew at night (uTopW in gfx.ts)
if (SW.warmFight === undefined) SW.warmFight = 1;   // stage Z bench key: the fight is the warm place at night (0: as at stage W)

/** The stage light from above: high, from the camera's side and a little to the left. */
const STAGE = new THREE.Vector3(-.40, .80, .45).normalize();
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Whether look() ran since the last draw, and whether anything it set is still standing. */
let stamped = false, active = false, pipeSet: Pipeline | null = null, lastT = -1;
/** Stage W: how far into the night it is for the warm pool, 0 by day, 1 by night (0 with the `warm` key off). Set by look(). */
let nightW = 0;
const DEF = { midPx: LOD.midPx, shadowLv: LOD.shadowLv };
// Any draw that look() did not prepare (first person, the menu, a cut scene) gets the plain picture back, on that same frame.
PRE_DRAW.unshift(() => { if (!stamped && active) reset(); stamped = false; });
function reset() {
  active = false; SHARED.uTop.value = 0; SHARED.uTopFogX.value.z = 0; for (const p of SHARED.uTopP.value) p.w = 0; for (const p of POOL) { p.w = 0; p.h = 0; } SHARED.uTopW.value.set(0, 0, 0, 0); unsee();
  if (pipeSet) { pipeSet.farInk = -1; pipeSet.topVig = 0; }
  LOD.far = -1; LOD.midPx = DEF.midPx; LOD.shadowLv = DEF.shadowLv; gov = -1;
}

// ---------------------------------------------------------------- which materials are bodies and buildings
// Materials are shared per kind, so this is a few dozen writes in all. A body's own painted skin carries userData.fig; the shared kit
// materials (M.*) are left alone, because set dressing wears them too. A building's worn copies are its own, but share their uniform
// objects with the kit material they were copied from, so each gets a uFig of its own.
const DONE = new WeakSet<THREE.Object3D>(); let walkT = 0, KIT: Set<THREE.Material> | null = null;
function tag(o: THREE.Object3D, v: number, body: boolean) {
  o.traverse(x => {
    const ms = (x as THREE.Mesh).material; if (!ms) return;
    for (const m of (Array.isArray(ms) ? ms : [ms]) as THREE.ShaderMaterial[]) {
      const u = m.uniforms; if (!u || !u.uFig || KIT!.has(m)) continue;
      if (body && !m.userData?.fig) continue;
      if (u.uFig.value !== v) u.uFig = { value: v };
    }
  });
}
function tagAll(g: Game, dt: number) {
  if (!KIT) KIT = new Set(Object.values(M));
  walkT -= dt; const again = walkT <= 0; if (again) walkT = 2;   // now and then again: levels and tints arrive after spawn
  for (const u of g.units) if (u.alive && (again || !DONE.has(u.obj))) { DONE.add(u.obj); tag(u.obj, 1, true); }
  for (const b of g.buildings) if (b.alive && (again || !DONE.has(b.obj))) { DONE.add(b.obj); tag(b.obj, .5, false); }
}

// ---------------------------------------------------------------- light pools
// h: how much of the pool is the picked crew's warm pool by night (stage W); eased with the rest, so a pool that is handed on cools
type Pool = { x: number; z: number; r: number; w: number; h: number };
/** Stage Z numbers (bench handle `__oreZ` for tuning): fight warmth with own bodies in it, watched only; a fight pool's extra weight by
 *  night; the idle pool's extra weight by night and its warmth. */
const ZK = { own: .8, watch: .5, w: .25, idle: .5, idleH: 1 };
(globalThis as any).__oreZ = ZK;
const POOL: Pool[] = [0, 1, 2, 3].map(() => ({ x: 0, z: 0, r: 1, w: 0, h: 0 }));
const WANT: Pool[] = [], CL: { x: number; z: number; n: number; sx: number; sz: number; far: number; own: number; m: { x: number; z: number }[] }[] = [];
function pools(g: Game, C: Command) {
  WANT.length = 0; CL.length = 0;
  const T = g.myTeam, fx = C.focus.x, fz = C.focus.z, reach = C.h * 3 + 20;
  // the fights: bodies the player can see that were hit in the last 2.5 s or have a live target, gathered greedily into clusters 14 m across
  for (const u of g.units) {
    if (!u.alive || u.inside || !u.obj.visible) continue;
    if (Math.abs(u.pos.x - fx) > reach || Math.abs(u.pos.z - fz) > reach) continue;
    if (isEnemy(u.team, T) && !g.fog.sees(u.pos.x, u.pos.z)) continue;
    const t = u.target as any; if (!(g.time - u.lastHit < 2.5 || (t && t.alive && !isWorker(u.kind)))) continue;
    let c = CL.find(q => Math.hypot(q.x - u.pos.x, q.z - u.pos.z) < 7);
    if (!c) { c = { x: u.pos.x, z: u.pos.z, n: 0, sx: 0, sz: 0, far: 0, own: 0, m: [] }; CL.push(c); }
    if (u.team === T) c.own = 1;
    c.n++; c.sx += u.pos.x; c.sz += u.pos.z; c.x = c.sx / c.n; c.z = c.sz / c.n; c.m.push(u.pos);
  }
  CL.sort((a, b) => b.n - a.n);
  // stage Z1, Z3 (bench key `warmFight`): by night a fight's pool is warm lamplight too, .8 warm with the player's own bodies in it and .5
  // for a fight the player only watches, and a quarter stronger, so the ground lift and the warm key on the bodies rise together
  const zF = SW.warmFight ? 1 : 0, wF = 1 + ZK.w * nightW * zF;
  for (const c of CL.slice(0, 3)) { let s = 0; for (const p of c.m) s = Math.max(s, Math.hypot(p.x - c.x, p.z - c.z)); WANT.push({ x: c.x, z: c.z, r: 10 + Math.min(14, s), w: wF, h: zF * (c.own ? ZK.own : ZK.watch) }); }
  // the picked crew
  // stage W1: by night the picked crew's pool (or a picked building's) is let up to .85, so it shows on the dark ground (.45 by day)
  const wP = .45 + .4 * nightW;
  // W4: a crew that stands in one of the fights' pools keeps only some of the warmth, so a fight at night reads as it did
  // (stage Z2: with `warmFight` on the crew keeps all of it, since the fight's pool is now warm as well)
  const warmAt = (x: number, z: number) => !zF && WANT.some(f => Math.hypot(f.x - x, f.z - z) < f.r) ? .4 : 1;
  if (C.sel.size) { let x = 0, z = 0; for (const u of C.sel) { x += u.pos.x; z += u.pos.z; } const n = C.sel.size; WANT.push({ x: x / n, z: z / n, r: 8 + 1.5 * Math.sqrt(n), w: wP, h: warmAt(x / n, z / n) }); }
  else if (C.selB) WANT.push({ x: C.selB.pos.x, z: C.selB.pos.z, r: Math.max(C.selB.hx, C.selB.hz) + 8, w: wP, h: warmAt(C.selB.pos.x, C.selB.pos.z) });
  // nothing going on: a soft pool where the view looks, so the screen is never evenly dim
  // (stage Z4: by night it is let up to .85 and warm, as strong as a picked crew's pool, so it shows on the dark ground; .35 and cold by day)
  if (!WANT.length) WANT.push({ x: fx, z: fz, r: C.h * .9, w: .35 + ZK.idle * nightW * zF, h: ZK.idleH * zF });
}
function easePools(dt: number) {
  // stage Y (Small 11, bench key `small`): every pool at nothing is the first frame after the view opened (reset() zeroes them, and from
  // above there is always at least the soft pool where the view looks), so the pools start at their strength instead of easing up from dark
  const fresh = !!SW.small && POOL.every(p => p.w < .02);
  const k = fresh ? 1 : 1 - Math.exp(-4 * dt), used = new Set<Pool>();
  for (const w of WANT.slice(0, 4)) {
    let best: Pool | null = null, bd = 1e9;
    for (const p of POOL) { if (used.has(p) || p.w < .02) continue; const d = Math.hypot(p.x - w.x, p.z - w.z); if (d < Math.max(p.r, w.r) && d < bd) { bd = d; best = p; } }
    if (!best) { best = POOL.find(p => !used.has(p) && p.w < .02) || POOL.find(p => !used.has(p))!; if (best.w < .02) { best.x = w.x; best.z = w.z; best.r = w.r; } }
    used.add(best); best.x += (w.x - best.x) * k; best.z += (w.z - best.z) * k; best.r += (w.r - best.r) * k; best.w += (w.w - best.w) * k; best.h += (w.h - best.h) * k;
  }
  for (const p of POOL) if (!used.has(p)) { p.w += (0 - p.w) * k; p.h += (0 - p.h) * k; }
  SHARED.uTopP.value.forEach((v, i) => { const p = POOL[i]; v.set(p.x, p.z, p.r, p.w); });
  // stage W2, W3: how warm each pool is (the shader's warm tone on the ground, warm key on the bodies): the crew's pool, by night only
  const W = SHARED.uTopW.value; W.set(POOL[0].h, POOL[1].h, POOL[2].h, POOL[3].h).multiplyScalar(nightW);
}

// ---------------------------------------------------------------- the level of detail from above (stage B)
/** The pixel line for the middle model while above, moved by a governor: more than 40 bodies on the middle model last frame raises it
 *  (the farthest fall back to the far crowd first), under 28 lowers it again. Shadows come from the far model up here. -1 while not above. */
let gov = -1;
function levels() {
  if (!SW.lod) { LOD.midPx = DEF.midPx; LOD.shadowLv = DEF.shadowLv; gov = -1; return; }
  if (gov < 0) gov = 34; else if (LOD.counts[1] > 40) gov = Math.min(DEF.midPx, gov + 6); else if (LOD.counts[1] < 28) gov = Math.max(34, gov - 6);
  LOD.midPx = gov; LOD.shadowLv = 2;
}

/** Sets the picture from above. `s` is how far the view is up, 0 to 1, eased the same way as the camera. */
export function look(g: Game, C: Command, s: number) {
  stamped = true; active = true;
  const P = ((g.pipe as any).base ?? g.pipe) as Pipeline; pipeSet = P;
  const t = g.pipe.time, dt = lastT < 0 ? 0 : clamp(t - lastT, 0, .1); lastT = t;
  const k = clamp(s * SW.look, 0, 1.5), far = clamp((C.h - 9) / 33, 0, 1);
  // the ink rule for a high view: inner lines back at the near stops, the night lift only from high up; side marks follow it (meshes.ts)
  // building rings and body discs (meshes.ts reads LOD.far) stay off through the mid stop (19.7 m) and are full by 42 m
  LOD.far = SW.look || SW.cam ? clamp((C.h - 16) / 26, 0, 1) : -1;
  if (s >= .5) levels(); else { LOD.midPx = DEF.midPx; LOD.shadowLv = DEF.shadowLv; gov = -1; }
  SHARED.uTop.value = k; SHARED.uTopFogX.value.w = SW.seen ?? 1;   // stage K5: ground seen before greyed (bench key `seen`)
  SHARED.uTopM.value.set(SW.floor ?? 1, SW.base ?? 1); SHARED.uTopQ.value = SW.baseQ ?? 1;   // stage Q: bases under the crew (bench key `baseQ`)   // stage M bench keys: `floor` the grey floor under dark paint (M1), `base` creep and buildings quieted (M2, M3)
  SHARED.uTopU.value = SW.lightU ?? 1;   // stage U: pad, roof and dome lights dim by night (bench key `lightU`)
  if (k <= 0) { P.farInk = -1; P.topVig = 0; return; }
  KEYDIR.lerp(STAGE, Math.min(1, .65 * k)).normalize();   // setSky rebuilds KEYDIR every frame, so nothing needs putting back
  SHARED.uCloudK.value *= Math.max(0, 1 - k);
  nightW = clamp((ENV.stars - .2) / .6, 0, 1) * (SW.warm ?? 1);   // stage W: full from the last of dusk (stars .8) on
  SHARED.uTopG.value = 1 + .8 * ENV.stars;   // the squeezed ground is let up a little by night, so it stays a tone and not a hole
  P.farInk = far; P.topVig = .22 * Math.min(1, k);
  tagAll(g, dt); pools(g, C); easePools(dt); see(g, C, dt);   // stage R: buildings that let the crew show through (see.ts)
}

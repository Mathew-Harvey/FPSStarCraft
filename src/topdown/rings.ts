// Rings under bodies from above (stage C of strategy-arpg/gap-round1.md), in place of the one flat green selection ring:
//   - picked: four inked arcs (a 3 px colour band in a 2 px ink line), radius 1.35 body radii and never under 9 px, turning 20 degrees
//     a second, popping from 1.35 times down to size in .12 s when picked; paper for fighters, green for workers;
//   - pointed at, ours: one thin full ring, paper at 70%;
//   - pointed at, a foe, with fighters picked: a pink ring with four ticks pointing in (a foe pointed at otherwise: a thin pink ring);
//   - a picked building: the same four arcs as a rounded rectangle on its footprint, half-sizes hx + .8 by hz + .8;
//   - a wind-up (u.cast running): an arc filling round the feet, ours yellow, foes pink.
// The old ring (u.ring) is hidden while the view is up, from a PRE_DRAW hook, so game.ts is not edited.
import type { Game } from '../game';
import { UNIT, isWorker } from '../data';
import { abilityOf } from '../core/ability';
import { isEnemy } from '../core/sides';
import { PRE_DRAW } from '../gfx';
import { hiddenW } from './see';
import { smallOn } from './small';
import { Marks, MK, makeMarks, rgb } from './marks';
import { SW } from './prefs';
import { AIRV, airMid } from './air';
import * as THREE from 'three';
import type { Unit } from '../data';

export const RING = { r: 1.35, minPx: 9, turn: 20 * Math.PI / 180, pop: 1.35, popT: .12, pad: .8, hotA: .7, y: .07, /** stage Y: a hidden body's ring over the buildings */ yA: .6 };
const PAPER = rgb(0xf4ead2), GRN = rgb(0x8be04e), MAG = rgb(0xff4f9a), YEL = rgb(0xffc21a);

let M: Marks | null = null, M2: Marks | null = null, G: Game | null = null, live = false;
/** What the last frame drew, for the browser tests: picked rings, pointed-at rings, wind-up arcs. */
const LAST = (globalThis as any).__oreRings = { sel: 0, hot: 0, wind: 0, fly: [] as number[][], /** stage Y: rings drawn again over buildings */ over: 0 };
const since = new Map<number, number>(), AM = new THREE.Vector3();

/** Draws the rings for this frame (called from Command.show while the view is up), or hides them. */
export function rings(g: Game, on: boolean) {
  G = g; const C = g.cmd; live = on && !C.map && !!SW.rings;
  if (!live) { M?.hide(); M2?.hide(); if (!on) since.clear(); LAST.sel = LAST.hot = LAST.wind = 0; return; }
  if (!M) { M = makeMarks(g.scene, 400, 3, true); PRE_DRAW.push(hideOld); }
  const pxm = g.hud.H / (2 * C.h), mpp = 1 / pxm, now = g.pipe.time, spin = now * RING.turn, y = RING.y;
  const yOn = smallOn(); YR.length = 0;
  M.begin(mpp * 8); LAST.sel = LAST.hot = LAST.wind = 0; LAST.fly.length = 0;
  // a flier's ring floats at its body (src/topdown/air.ts): `ry` is its height, `rk` keeps it the size on screen a ring on the ground
  // would be, `rr` caps its radius; a small dot stays on the ground under it
  const cp = g.cam.position; let rx = 0, ry = y, rz = 0, rk = 1, fly = false;
  const at = (u: Unit) => { const m = airMid(u, AM, g); fly = !!m; if (!m) { rx = u.pos.x; ry = y; rz = u.pos.z; rk = 1; return; } rx = m.x; ry = m.y; rz = m.z; LAST.fly.push([u.id, rx, ry, rz]);
    rk = Math.hypot(cp.x - rx, cp.y - ry, cp.z - rz) / Math.max(1e-3, Math.hypot(cp.x - u.pos.x, cp.y - y, cp.z - u.pos.z)); };
  const rr = (u: Unit, r: number) => fly ? Math.min(Math.max(RING.minPx * mpp, AIRV.ringMax), r) * rk : r;
  const dot = (u: Unit, col: number[]) => { if (fly) M!.add(MK.Thin, u.pos.x, y, u.pos.z, AIRV.dotPx * mpp, AIRV.dotPx * mpp, 0, 0, col, AIRV.dotA); };
  // picked
  for (const id of [...since.keys()]) if (![...C.sel].some(u => u.id === id)) since.delete(id);
  for (const u of C.sel) {
    if (!u.alive || u.inside || !u.obj.visible) continue; if (!since.has(u.id)) since.set(u.id, now);
    const t = Math.min(1, (now - since.get(u.id)!) / RING.popT), pop = 1 + (RING.pop - 1) * (1 - t) * (1 - t);
    at(u); const r = rr(u, Math.max(RING.minPx * mpp, UNIT[u.kind].rad * RING.r)) * pop, c = isWorker(u.kind) ? GRN : PAPER;
    M.add(MK.Sel, rx, ry, rz, r, r, spin + u.id * .7, 0, c); dot(u, c); LAST.sel++;
    if (yOn && !fly) { const w = hiddenW(u.id); if (w > 0) { YR.push([rx, ry, rz, r, spin + u.id * .7, c, w]); } }
  }
  if (C.selB && C.selB.alive) { const b = C.selB; M.add(MK.Rect, b.pos.x, y, b.pos.z, b.hx + RING.pad, b.hz + RING.pad, 0, 0, PAPER); }
  // pointed at
  const hot = C.hot, foe = C.hotFoe;
  if (hot && !C.sel.has(hot)) { at(hot); const r = rr(hot, Math.max(RING.minPx * mpp, UNIT[hot.kind].rad * RING.r)); M.add(MK.Thin, rx, ry, rz, r, r, 0, 0, PAPER, RING.hotA); dot(hot, PAPER); LAST.hot++; }
  if (foe && !hot) {
    at(foe); const r = rr(foe, Math.max(RING.minPx * mpp, UNIT[foe.kind].rad * RING.r)) * 1.08, fighters = [...C.sel].some(u => !isWorker(u.kind));
    if (fighters) M.add(MK.Tick, rx, ry, rz, r, r, Math.PI / 4 - spin * .5, 0, MAG); else M.add(MK.Thin, rx, ry, rz, r, r, 0, 0, MAG, RING.hotA); dot(foe, MAG); LAST.hot++;
  }
  // wind-ups, ours and the foes' that can be seen
  for (const u of g.units) {
    const c = u.cast; if (!c || !u.alive || u.inside || !u.obj.visible) continue; const a = abilityOf(u.kind, c.key); if (!a || a.cast <= 0) continue;
    at(u); const f = Math.max(0, Math.min(1, 1 - c.t / a.cast)), r = rr(u, Math.max((RING.minPx + 4) * mpp, UNIT[u.kind].rad * RING.r + 4 * mpp)) + (fly ? 4 * mpp * rk : 0);
    M.add(MK.Wind, rx, ry, rz, r, r, 0, f, isEnemy(u.team, g.myTeam) ? MAG : YEL); LAST.wind++;
  }
  M.end();
  // stage Y (Small 7, bench key `small`): the picked ring of a body a building hides (see.ts listed it) is drawn once more over the
  // buildings at 60%, so it still shows through the dots; one more set of marks with no depth test, made on first need inside offDice
  LAST.over = YR.length;
  if (YR.length) { if (!M2) M2 = makeMarks(g.scene, 16, 4, false); M2.begin(mpp * 8); for (const q of YR) M2.add(MK.Sel, q[0], q[1], q[2], q[3], q[3], q[4], 0, q[5], RING.yA * q[6]); M2.end(); } else M2?.hide();
  YR.length = 0;
}
const YR: [number, number, number, number, number, number[], number][] = [];

/** While the new rings are up, the old flat green ones stay hidden. */
function hideOld() { const g = G; if (!g || !live || !g.cmd.on) return; for (const u of g.units) if (u.ring.visible) u.ring.visible = false; }

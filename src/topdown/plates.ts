// Plates: the slim health bars and names over bodies seen from above (stage C of strategy-arpg/gap-round1.md), in place of the HUD's
// 64 px command-view bars. One canvas over the yard, under the belt and the cursor, drawn each frame:
//   - a bar as wide as the body on screen (22 to 60 px), 5 px tall (4 px from high up), a 1 px ink edge on a dark backing;
//     ours green, foes pink, allies blue; a 2 px teal shield strip on top, a 2 px violet energy strip under (own side only);
//   - lost health shows white for a quarter second, then drains, so every hit reads;
//   - only for bodies picked, pointed at, hurt or in a fight: a full-health idle body has none;
//   - from high up (more than 40 m of half-height) each becomes a 3 px pip row, for hurt or picked bodies only;
//   - a name in condensed capitals over the bar for the body pointed at, a lone picked body, and bodies other players drive (theirs in
//     yellow); status words ("Stunned") in the same canvas.
// Building bars stay the HUD's own.
import * as THREE from 'three';
import type { Game } from '../game';
import { UNIT, Unit } from '../data';
import { isFriend } from '../core/sides';
import { statusWords } from '../hud';
import { hin } from './belt';
import { SW } from './prefs';
import { buildingChips } from './labels';
import { airScreen } from './air';
import { shieldBlink } from './hits';

const V = new THREE.Vector3();
/** The numbers, in HUD pixels. */
export const PLATE = { wMin: 22, wMax: 48, wK: 1.6, h: 5, hFar: 4, farH: 30, pipH: 40, pipW: [8, 20] as [number, number], pip: 3, up: 6, max: 160, white: .25, drain: 1.6, name: 13, status: 12, /** a bar more than half under a nearer one steps up this far, twice at most */ step: 7, /** a name on another body's bar steps up */ nameStep: 8 };
const COL = { us: '#8be04e', foe: '#ff4f9a', ally: '#5ab4ff', shield: '#35e0c8', energy: '#b98bff', white: '#fff6e0', back: 'rgba(14,13,20,.7)', ink: '#0e0d14', paper: '#f4ead2', yel: '#ffc21a', bad: '#ff8a7a', good: '#35e0c8' };

interface Trail { shown: number; white: number; t: number; seen: number }
let cv: HTMLCanvasElement | null = null, cx: CanvasRenderingContext2D | null = null, drew = false;
const trail = new Map<number, Trail>();
/** What the last frame drew, for the browser tests (which used to count the HUD's bar elements): side, an energy strip, status words. */
const LAST: { id: number; side: 'us' | 'ally' | 'foe'; en: boolean; st: string; x?: number; y?: number }[] = (globalThis as any).__orePlates = [];
let frame = 0;

function canvas(g: Game): CanvasRenderingContext2D | null {
  if (cx && cv && cv.isConnected) return cx;
  const h = hin(g.hud), ui = h.$('cmdUI'); if (!ui) return null;
  cv = document.createElement('canvas'); cv.className = 'td-plates'; cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none';
  ui.insertBefore(cv, ui.firstChild); cx = cv.getContext('2d'); return cx;
}
function clear() { if (cv && drew) { cx!.setTransform(1, 0, 0, 1, 0, 0); cx!.clearRect(0, 0, cv.width, cv.height); drew = false; } if (cv && !cv.hidden) cv.hidden = true; }

/** Who gets a bar, and how it is drawn. */
type Want = { u: Unit; x: number; y: number; w: number; pip: boolean; name: string; nameCol: string; d: number; dy: number };

/** Draws the plates. Returns true when it drew (the HUD then skips its own unit bars and status tags). */
export function plates(g: Game, cam: THREE.Camera, dt: number): boolean {
  const C = g.cmd; if (!C.on || C.map || !SW.plates) { clear(); return false; }
  const ctx = canvas(g); if (!ctx || !cv) return false; const h = hin(g.hud), W = h.W, H = h.H, k = h.scale * (window.devicePixelRatio || 1);
  const bw = Math.round(W * k), bh = Math.round(H * k);
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
  if (cv.hidden) cv.hidden = false;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, bw, bh); ctx.setTransform(k, 0, 0, k, 0, 0); drew = true; frame++;
  const pxm = H / (2 * C.h), pipOnly = C.h > PLATE.pipH, barH = C.h > PLATE.farH ? PLATE.hFar : PLATE.h, me = g.me, lone = C.sel.size === 1 ? [...C.sel][0] : null;
  const list: Want[] = [], words: { s: string; x: number; y: number; col: string; px: number; pr: number; id: number }[] = [];
  for (const u of g.units) {
    if (!u.alive || u.inside || !u.obj.visible) continue;
    const sel = C.sel.has(u), hot = u === C.hot || u === C.hotFoe, hurt = u.hp < u.maxHp - .01 || u.shield < u.maxShield - .01;
    const fight = g.time - u.lastHit < 3 || (!!u.target && (u.target as any).alive && (u.target as any).team !== u.team);
    const driven = !!u.pilot && u !== me && !!g.names[u.pilot];
    if (pipOnly ? !(sel || hurt || hot) : !(sel || hot || hurt || fight || driven)) continue;
    const fl = airScreen(u, cam, W, H, g);   // a flier from above: its bar sits on the top of its body as drawn (src/topdown/air.ts)
    V.set(u.pos.x, u.pos.y + UNIT[u.kind].headY, u.pos.z).project(cam); if (!fl && (V.z > 1 || V.z < -1 || Math.abs(V.x) > 1.05 || Math.abs(V.y) > 1.05)) continue;
    if (fl && (fl[0] < -.025 * W || fl[0] > 1.025 * W || fl[1] < -.025 * H || fl[1] > 1.025 * H)) continue;
    const x = fl ? fl[0] : (V.x * .5 + .5) * W, y = fl ? fl[1] : (-V.y * .5 + .5) * H;
    const w = pipOnly ? Math.max(PLATE.pipW[0], Math.min(PLATE.pipW[1], UNIT[u.kind].rad * PLATE.wK * pxm)) : Math.max(PLATE.wMin, Math.min(PLATE.wMax, UNIT[u.kind].rad * PLATE.wK * pxm));
    const name = driven ? g.names[u.pilot] : (hot || u === lone) && !pipOnly ? UNIT[u.kind].name : '';
    list.push({ u, x, y, w, pip: pipOnly, name, nameCol: driven ? COL.yel : COL.paper, d: V.z, dy: 0 });
    if (list.length >= PLATE.max) break;
  }
  // from high up, a crowd's pips would stack into one slab: the most hurt keep theirs, and a pip that would cover more than half of one
  // already kept is left out
  if (pipOnly && list.length > 1) {
    list.sort((a, b) => a.u.hp / a.u.maxHp - b.u.hp / b.u.maxHp); const kept: Want[] = [];
    for (const p of list) if (!kept.some(q => Math.abs(q.x - p.x) < (q.w + p.w) * .25 && Math.abs(q.y - p.y) < PLATE.pip + 2)) kept.push(p);
    list.length = 0; list.push(...kept);
  }
  // a bar more than half under a nearer one steps up, twice at most: the nearest are placed first
  if (!pipOnly && list.length > 1) {
    list.sort((a, b) => a.d - b.d); const placed: number[][] = [];
    for (const p of list) {
      const w = Math.round(p.w), x0 = p.x - w / 2 - 1, hh = barH + 2 + 6;
      for (let k = 0; k < 3; k++) {
        const y0 = p.y + p.dy - PLATE.up - barH - 4, half = (w + 2) * hh * .5;
        if (k === 2 || !placed.some(q => Math.max(0, Math.min(x0 + w + 2, q[2]) - Math.max(x0, q[0])) * Math.max(0, Math.min(y0 + hh, q[3]) - Math.max(y0, q[1])) > half)) { placed.push([x0, y0, x0 + w + 2, y0 + hh]); break; }
        p.dy -= PLATE.step;
      }
    }
  }
  // nearest last, so its bar sits on top
  list.sort((a, b) => b.d - a.d);
  const myT = g.myTeam; LAST.length = 0; const bars: [number, number, number, number][] = [], own: number[] = [];
  for (const p of list) {
    const u = p.u, f = Math.max(0, Math.min(1, u.hp / u.maxHp)); let t = trail.get(u.id);
    if (!t) { t = { shown: f, white: f, t: 0, seen: frame }; trail.set(u.id, t); }
    if (f < t.shown - 1e-4) { if (t.t <= 0) t.white = Math.max(t.white, t.shown); t.t = PLATE.white; }
    t.shown = f; t.seen = frame;
    if (t.t > 0) t.t -= dt; else t.white = Math.max(f, t.white - dt * PLATE.drain);
    if (t.white < f) t.white = f;
    const col = u.team === myT ? COL.us : isFriend(u.team, myT) ? COL.ally : COL.foe;
    const w = Math.round(p.w), hh = p.pip ? PLATE.pip : barH, x0 = Math.round(p.x - w / 2), y0 = Math.round(p.y + p.dy - PLATE.up - hh);
    // ink edge and backing
    ctx.fillStyle = COL.ink; ctx.fillRect(x0 - 1, y0 - 1, w + 2, hh + 2);
    ctx.fillStyle = COL.back; ctx.fillRect(x0, y0, w, hh);
    if (t.white > f) { ctx.fillStyle = COL.white; ctx.fillRect(x0, y0, Math.round(w * t.white), hh); }
    ctx.fillStyle = col; ctx.fillRect(x0, y0, Math.max(f > 0 ? 1 : 0, Math.round(w * f)), hh);
    let top = y0 - 1; const bar = [x0 - 1, y0 - 1, x0 + w + 1, y0 + hh + 1]; bars.push(bar as [number, number, number, number]); own.push(u.id);
    if (!p.pip) {
      // a light line along the top of the fill: the bar reads as a lit strip, not a flat block
      ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(x0, y0, Math.round(w * f), 1);
      if (u.maxShield > 0 && u.shield > 0) { ctx.fillStyle = COL.ink; ctx.fillRect(x0 - 1, y0 - 4, w + 2, 3); ctx.fillStyle = shieldBlink(u) ? COL.white : COL.shield /* stage S3: a shielded hit blinks the strip (hits.ts) */; ctx.fillRect(x0, y0 - 3, Math.round(w * Math.min(1, u.shield / u.maxShield)), 2); top = y0 - 4; bar[1] = y0 - 4; }
      if ((u.maxEnergy || 0) > 0 && u.team === myT) { bar[3] = y0 + hh + 4; ctx.fillStyle = COL.ink; ctx.fillRect(x0 - 1, y0 + hh + 1, w + 2, 3); ctx.fillStyle = COL.energy; ctx.fillRect(x0, y0 + hh + 1, Math.round(w * Math.min(1, (u.energy || 0) / u.maxEnergy!)), 2); }
    }
    const sw = !p.pip && u.status?.length ? statusWords(u) : null;
    LAST.push({ id: u.id, side: u.team === myT ? 'us' : isFriend(u.team, myT) ? 'ally' : 'foe', en: !p.pip && (u.maxEnergy || 0) > 0 && u.team === myT, st: sw ? sw[0] : '', x: p.x, y: y0 + hh });
    if (p.name) { words.push({ s: p.name.toUpperCase(), x: p.x, y: top - 3, col: p.nameCol, px: PLATE.name, pr: u === C.hot || u === C.hotFoe ? 0 : 1, id: u.id }); top -= PLATE.name + 1; }
    if (sw) words.push({ s: sw[0].toUpperCase(), x: p.x, y: top - 3, col: sw[1] === 'bad' ? COL.bad : sw[1] === 'good' ? COL.good : COL.paper, px: PLATE.status, pr: 2, id: u.id });
  }
  // the words last, the body pointed at first: one that would land on another already written is left out
  words.sort((a, b) => a.pr - b.pr); const put: number[][] = [];
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  for (const w of words) {
    ctx.font = `700 ${w.px}px "Barlow Condensed","Arial Narrow",sans-serif`; (ctx as any).letterSpacing = '.06em';
    // a word that would land on another word, or on another body's bar, steps up 8 px, twice at most, and is otherwise left out
    const hw = ctx.measureText(w.s).width / 2 + 2, hit = (r: number[]) => put.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]) || bars.some((q, i) => own[i] !== w.id && r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
    let y = w.y, r = [w.x - hw, y - w.px, w.x + hw, y + 2], k = 0;
    while (hit(r) && k < 2) { k++; y -= PLATE.nameStep; r = [w.x - hw, y - w.px, w.x + hw, y + 2]; }
    if (hit(r)) continue; put.push(r);
    text(ctx, w.s, w.x, y, w.col);
  }
  // the building chips, on the same canvas (src/topdown/labels.ts): the HUD's wide signs are off while the plates draw
  if (SW.chips) buildingChips(ctx, g, cam, C, bars); else ((globalThis as any).__oreChips || []).length = 0;
  if (frame % 120 === 0) for (const [id, t] of trail) if (frame - t.seen > 120) trail.delete(id);
  return true;
}
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, col: string) {
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 4; ctx.strokeText(s, x, y); ctx.fillStyle = col; ctx.fillText(s, x, y);
}

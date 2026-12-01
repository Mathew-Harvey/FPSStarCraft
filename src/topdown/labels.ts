// Building chips from above (stage J2 of strategy-arpg/gap-round2.md), in place of the HUD's wide first-person signs ("WORKERS 8/6 · FULL",
// "BREACHER 24%"), which were about 430 px wide at every zoom and sat on the squad. Drawn on the plates' canvas, after the bars:
//   - a queue: a cyan bar 44 x 5 px over the roof in the same ink edge as a body's bar, the portrait of what is being made at its left
//     end, "+N" after it when more wait; from high up (more than 40 m of half-height) a row of 3 px cyan pips only;
//   - workers at a home building: nothing when the base is full (the belt says so); short or over, one small chip with a pick, "−4" in
//     yellow or "+1" in red; the full words only while that building is picked or pointed at;
//   - a picked building's name.
// No chip is wider than 110 px or taller than 18 px, and a chip that would land on a body's bar moves up 8 px.
import * as THREE from 'three';
import type { Game } from '../game';
import type { Command } from '../command';
import { UNIT, BLD, FACTION, Building } from '../data';
import { hin } from './belt';

export const CHIP = { barW: 44, barH: 5, face: 18, plus: 11, word: 12, name: 13, maxW: 110, maxH: 18, up: 8, pipH: 40, gap: 3 };
const COL = { ink: '#0e0d14', back: 'rgba(14,13,20,.82)', cyan: '#7ef0ff', yel: '#ffc21a', red: '#ff5a4a', paper: '#f4ead2', dim: 'rgba(126,240,255,.28)' };
const FONT = '"Barlow Condensed","Arial Narrow",sans-serif';
const V = new THREE.Vector3(), P = new THREE.Vector3();
/** What the last frame drew, for the bench and tests: [x, y, w, h, what] in HUD pixels. */
const LAST: [number, number, number, number, string][] = (globalThis as any).__oreChips = [];
const faces = new Map<string, HTMLImageElement>();
function face(url: string) { let im = faces.get(url); if (!im) { im = new Image(); im.src = url; faces.set(url, im); } return im.complete && im.naturalWidth ? im : null; }

type Box = [number, number, number, number];
const hits = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** Draws the building chips. `bars` are the body bars drawn this frame ([x0, y0, x1, y1], HUD pixels), which a chip steps over. */
export function buildingChips(ctx: CanvasRenderingContext2D, g: Game, cam: THREE.Camera, C: Command, bars: Box[] = []) {
  LAST.length = 0;
  const h = hin(g.hud), W = h.W, H = h.H, side = g.myTeam, hqKind = FACTION[side]?.hq, high = C.h > CHIP.pipH;
  // the home building under the cursor, for the full workers line
  let point: Building | null = null; if (C.ground(C.cx, C.cy, P)) for (const b of g.buildings) if (b.alive && b.team === side && b.kind === hqKind && Math.abs(P.x - b.pos.x) < b.hx + 1.2 && Math.abs(P.z - b.pos.z) < b.hz + 1.2) { point = b; break; }
  const put: Box[] = [];
  for (const b of g.buildings as Building[]) {
    if (!b.alive || !b.built || b.team !== side || !b.obj.visible) continue;
    const q = b.kind !== 'mothercap' ? b.queue : [], hq = b.kind === hqKind, picked = C.selB === b, pointed = point === b;
    const sat = hq ? h.saturation(g, b) : null, short = !!sat && (sat.cls === 'short' || sat.cls === 'over');
    if (!q.length && !short && !picked) continue;
    V.set(b.pos.x, b.h + .6, b.pos.z).project(cam); if (V.z > 1 || V.z < -1 || Math.abs(V.x) > 1.02 || Math.abs(V.y) > 1.02) continue;
    const x = (V.x * .5 + .5) * W; let y = (-V.y * .5 + .5) * H;
    // a row is laid out bottom up from the roof; each row steps over body bars and chips already drawn
    const row = (w: number, hh: number, draw: (x0: number, y0: number) => void, what: string) => {
      w = Math.min(CHIP.maxW, w); hh = Math.min(CHIP.maxH, hh);
      let x0 = Math.round(x - w / 2), y0 = Math.round(y - hh);
      for (let k = 0; k < 3; k++) { const r: Box = [x0 - 1, y0 - 1, x0 + w + 1, y0 + hh + 1]; if (!bars.some(a => hits(a, r)) && !put.some(a => hits(a, r))) break; y0 -= CHIP.up; }
      put.push([x0 - 1, y0 - 1, x0 + w + 1, y0 + hh + 1]); LAST.push([x0, y0, w, hh, what]);
      ctx.save(); ctx.beginPath(); ctx.rect(x0 - 2, y0 - 2, w + 4, hh + 4); ctx.clip(); draw(x0, y0); ctx.restore();
      y = y0 - CHIP.gap;
    };
    ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    // workers
    if (sat && short) {
      const over = sat.cls === 'over', full = picked || pointed;
      const s = full ? `Workers ${sat.n}/${sat.want} · ${sat.word}` : over ? `+${sat.n - sat.most}` : `−${sat.want - sat.n}`;
      const px = full ? CHIP.name : CHIP.word; ctx.font = `700 ${px}px ${FONT}`; (ctx as any).letterSpacing = '.04em';
      const tw = ctx.measureText(full ? s.toUpperCase() : s).width, w = Math.ceil(tw + 18 + 6), hh = px + 4;
      row(w, hh, (x0, y0) => {
        ctx.fillStyle = COL.ink; ctx.fillRect(x0 - 1, y0 - 1, w + 2, hh + 2); ctx.fillStyle = COL.back; ctx.fillRect(x0, y0, w, hh);
        pick(ctx, x0 + 8, y0 + hh / 2, over ? COL.red : COL.yel);
        ctx.textAlign = 'left'; text(ctx, full ? s.toUpperCase() : s, x0 + 16, y0 + hh - 3, over ? COL.red : COL.yel);
      }, 'workers');
    }
    // the queue
    if (q.length) {
      const e = q[0], f = Math.max(0, Math.min(1, 1 - e.t / UNIT[e.kind].time)), more = q.length - 1;
      if (high) {
        const n = Math.min(5, q.length), w = n * 6 - 1;
        row(w, 3, (x0, y0) => { for (let i = 0; i < n; i++) { ctx.fillStyle = COL.ink; ctx.fillRect(x0 + i * 6 - 1, y0 - 1, 7, 5); ctx.fillStyle = i ? COL.dim : COL.cyan; ctx.fillRect(x0 + i * 6, y0, 5, 3); } }, 'pips');
      } else {
        ctx.font = `700 ${CHIP.plus}px ${FONT}`; (ctx as any).letterSpacing = '0px'; const ps = more ? '+' + more : '', pw = ps ? Math.ceil(ctx.measureText(ps).width) + 4 : 0;
        const w = CHIP.face + 3 + CHIP.barW + 1 + pw, hh = CHIP.face;
        row(w, hh, (x0, y0) => {
          const im = face(h.portraits[e.kind] || '');
          ctx.fillStyle = COL.ink; ctx.fillRect(x0, y0, CHIP.face, CHIP.face); ctx.fillStyle = '#2b2740'; ctx.fillRect(x0 + 1, y0 + 1, CHIP.face - 2, CHIP.face - 2);
          // the portrait is a full figure: its head and shoulders fill the little square
          if (im) { const sw = im.naturalWidth * .56, sh = sw; ctx.drawImage(im, (im.naturalWidth - sw) / 2, im.naturalHeight * .04, sw, sh, x0 + 1, y0 + 1, CHIP.face - 2, CHIP.face - 2); }
          const bx = x0 + CHIP.face + 3, by = y0 + Math.round((hh - CHIP.barH) / 2);
          ctx.fillStyle = COL.ink; ctx.fillRect(bx - 1, by - 1, CHIP.barW + 2, CHIP.barH + 2); ctx.fillStyle = 'rgba(14,13,20,.7)'; ctx.fillRect(bx, by, CHIP.barW, CHIP.barH);
          ctx.fillStyle = COL.cyan; ctx.fillRect(bx, by, Math.round(CHIP.barW * f), CHIP.barH); ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(bx, by, Math.round(CHIP.barW * f), 1);
          if (ps) { ctx.font = `700 ${CHIP.plus}px ${FONT}`; ctx.textAlign = 'left'; text(ctx, ps, bx + CHIP.barW + 4, by + CHIP.barH + 3, COL.cyan); }
        }, 'queue');
      }
    }
    // a picked building's name
    if (picked) {
      const s = BLD[b.kind].name.toUpperCase(); ctx.font = `700 ${CHIP.name}px ${FONT}`; (ctx as any).letterSpacing = '.06em';
      const w = Math.ceil(ctx.measureText(s).width) + 4, hh = CHIP.name + 3;
      row(w, hh, (x0, y0) => { ctx.textAlign = 'center'; text(ctx, s, x0 + w / 2, y0 + hh - 2, COL.paper); }, 'name');
    }
  }
}
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, col: string) { ctx.strokeStyle = COL.ink; ctx.lineWidth = 3.5; ctx.strokeText(s, x, y); ctx.fillStyle = col; ctx.fillText(s, x, y); }
/** A small pick, inked: a curved head over a slanted handle. */
function pick(ctx: CanvasRenderingContext2D, x: number, y: number, col: string) {
  ctx.lineCap = 'round';
  for (const [w, c] of [[3.6, COL.ink], [1.6, col]] as [number, string][]) {
    ctx.strokeStyle = c; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x - 3.5, y + 4.5); ctx.lineTo(x + 2, y - 2.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 4.5, y - 2); ctx.quadraticCurveTo(x + .5, y - 6.5, x + 5, y - .5); ctx.stroke();
  }
}

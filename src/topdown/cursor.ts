// The cursor from above says what a click would do (stage D). The game draws its own cursor (#ccur, the mouse stays captured), and this
// puts one of a dozen small ink drawings on it, 28 px, a 3 px ink line round a paper or coloured fill:
//   the arrow; a bracket over one of ours; a red crossed reticle over a foe when fighters are picked; a pick over ore when workers are
//   picked; a wrench over a hurt or unfinished building of ours when workers are picked; while an order waits for a spot, a red reticle
//   (attack), green chevrons (move), two arrows (patrol), a cyan target (ability) or a flag (rally); a red slash where the click would be
//   refused; and an arrow pointing the way while the screen edge is scrolling.
// Only the class of one element changes, and only when the shape does.
import type { Game } from '../game';
import type { Command } from '../command';
import { isWorker } from '../data';
import { SW } from './switch';
import { panDir } from './cam';

const INK = '#0e0d14', PAPER = '#f4ead2', RED = '#ff4b3a', GRN = '#8cf05a', CYAN = '#7ef0ff', YEL = '#ffc21a';
const svg = (body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32' width='32' height='32' stroke-linejoin='round' stroke-linecap='round'>${body}</svg>`)}")`;
/** A line drawn twice: a wide ink line, then the colour on top. */
const ln = (d: string, c: string, w = 3) => `<path d='${d}' fill='none' stroke='${INK}' stroke-width='${w + 3}'/><path d='${d}' fill='none' stroke='${c}' stroke-width='${w}'/>`;
const sh = (d: string, c: string) => `<path d='${d}' fill='${c}' stroke='${INK}' stroke-width='3'/>`;
const reticle = (c: string) => ln('M16 4 A12 12 0 1 1 15.9 4', c, 2.5) + ln('M16 1 V10 M16 22 V31 M1 16 H10 M22 16 H31', c, 2.5) + `<circle cx='16' cy='16' r='2.2' fill='${c}' stroke='${INK}' stroke-width='1.5'/>`;
/** [image, hot spot x, hot spot y] in 28 px. */
const SHAPES: Record<string, [string, number, number]> = {
  arrow: [svg(sh('M4 3 L4 25 L10 19.5 L14.5 28 L19 26 L14.8 17.6 L22.5 17.2 Z', PAPER)), 3, 3],
  own: [svg(ln('M5 11 V5 H11 M21 5 H27 V11 M27 21 V27 H21 M11 27 H5 V21', PAPER)), 14, 14],
  foe: [svg(reticle(RED) + ln('M9 9 L23 23 M23 9 L9 23', RED, 2)), 14, 14],
  atk: [svg(reticle(RED)), 14, 14],
  ore: [svg(ln('M6 11 Q16 2 27 9', YEL, 3.5) + ln('M16 7 L9 28', PAPER, 3)), 14, 14],
  fix: [svg(ln('M8 26 L19 15', PAPER, 4) + sh('M18 6 A6 6 0 1 0 26 14 L22 14 L20 10 L22 6 Z', YEL)), 14, 14],
  move: [svg(ln('M7 6 L16 14 L25 6 M7 15 L16 23 L25 15', GRN, 3.5)), 14, 14],
  patrol: [svg(ln('M5 11 H25 M20 6 L25 11 L20 16', CYAN, 3) + ln('M27 22 H7 M12 17 L7 22 L12 27', CYAN, 3)), 14, 14],
  ab: [svg(ln('M16 3 A13 13 0 1 1 15.9 3', CYAN, 2.5) + ln('M16 9 A7 7 0 1 1 15.9 9', CYAN, 2.5) + `<circle cx='16' cy='16' r='2.6' fill='${CYAN}' stroke='${INK}' stroke-width='1.5'/>`), 14, 14],
  rally: [svg(ln('M8 29 V4', PAPER, 3) + sh('M9 4 L26 9.5 L9 15 Z', YEL)), 6, 25],
  deny: [svg(ln('M16 4 A12 12 0 1 1 15.9 4 M7.5 7.5 L24.5 24.5', RED, 3.5)), 14, 14],
  edge: [svg(sh('M16 2 L28 16 L21 16 L21 29 L11 29 L11 16 L4 16 Z', PAPER)), 14, 14],
};
const CSS = `.ccur.td-on>i{display:none}.ccur>b.td-cur{display:none;position:absolute;width:28px;height:28px;background:no-repeat center/28px 28px;pointer-events:none;transform-origin:14px 14px;filter:drop-shadow(1px 2px 0 rgba(14,13,20,.6))}
.ccur.td-on>b.td-cur{display:block}
${Object.entries(SHAPES).map(([k, [img, x, y]]) => `.td-cur.c-${k}{background-image:${img};left:-${x}px;top:-${y}px}`).join('\n')}
.td-cur.c-edge{transform:rotate(var(--a,0deg))}`;

let el: HTMLElement | null = null, curEl: HTMLElement | null = null, was = '', wasA = '';
function setup() {
  if (el || typeof document === 'undefined' || typeof document.getElementById !== 'function') return !!el;
  const c = document.getElementById('ccur'); if (!c) return false;
  const s = document.createElement('style'); s.id = 'tdCurStyle'; s.textContent = CSS; document.head.appendChild(s);
  const b = document.createElement('b'); b.className = 'td-cur c-arrow'; c.appendChild(b); el = b; curEl = c; return true;
}

/** What the cursor should be, from what is picked, what is waiting for a click and what is under it. */
function state(g: Game, C: Command): string {
  if (C.map) return 'arrow';
  const pd = panDir(); if (pd) { wasA = (Math.atan2(pd[0], -pd[1]) * 180 / Math.PI).toFixed(0) + 'deg'; return 'edge'; }
  if (C.cy > g.hud.H - 104 || C.miniPt?.(C.cx, C.cy)) return 'arrow';   // over the belt or the round map
  const aim = C.aim as any;
  if (aim) {
    if (aim.k === 'attack') return 'atk'; if (aim.k === 'move') return 'move'; if (aim.k === 'patrol') return 'patrol'; if (aim.k === 'ab') return 'ab'; if (aim.k === 'rally') return 'rally';
    if (aim.k === 'stake') return C.fits ? 'arrow' : 'deny';
    if (aim.k === 'gather') return C.hover().k === 'o' ? 'ore' : 'deny';
    if (aim.k === 'board') { const p = C.hover(); return p.k === 'carrier' ? 'own' : 'deny'; }
    return 'arrow';
  }
  const h = C.hover();
  if (h.k === 'own') return 'own';
  let fighters = false, workers = false; for (const u of C.sel) { if (isWorker(u.kind)) workers = true; else fighters = true; }
  if (h.k === 'a') return fighters ? 'foe' : 'arrow';
  if (h.k === 'o') return workers ? 'ore' : 'arrow';
  if (h.k === 'b') return workers ? 'fix' : 'arrow';
  if (!C.sel.size && C.selB && h.k === 'ground') return g.sells(C.selB) ? 'rally' : 'arrow';
  return 'arrow';
}
/** Once a frame from above, after the input: sets the shape. */
export function cursor(g: Game, C: Command) {
  if (!setup()) return;
  const on = !!SW.cursor && C.on; if (!on) { if (was) { curEl!.classList.remove('td-on'); was = ''; } return; }
  const s = state(g, C);
  if (s !== was) { if (!was) curEl!.classList.add('td-on'); el!.className = 'td-cur c-' + s; was = s; }
  if (s === 'edge') el!.style.setProperty('--a', wasA);
}

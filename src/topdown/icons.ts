// Ink icons for the belt's slots: original drawings made with a pen from code, once, on 2D canvases (no three.js, no shared dice).
// Each picture is built from closed shapes and brush strokes. A shape is inked the way a comic inker does it: a firm outline that gets
// heavier on the side away from the light (light comes from the top left), a flat fill, a shade crescent on the lower right with a few
// hatch lines in it, and a thin light edge on the top left. Brush strokes taper at both ends. Every wobble comes from a small private
// generator seeded by the icon's name, so an icon looks the same each time it is drawn.

type P = [number, number]; type Poly = P[];
export const INK = '#0e0d14', PAPER = '#f4ead2';
const YEL = '#ffc21a', RED = '#ff4b3a', GRN = '#8be04e', CYAN = '#7ef0ff', ORE = '#b8f58c', WOOD = '#a9733f', STEEL = '#d9d4c6', VIO = '#c58bff';

// ------------------------------------------------------------ the pen
let seed = 1;
const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const jit = (a: number) => (rnd() * 2 - 1) * a;
const hashOf = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const shade = (hex: string, k: number) => { const n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255, m = (v: number, w: number) => Math.round(v * (1 - k) + w * k);
  return `rgb(${m(r, 30)},${m(g, 22)},${m(b, 40)})`; };

/** A circle as points. */
const circ = (cx: number, cy: number, r: number, n = 30, ry = r): Poly => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * ry] as P; });
/** A rounded box as points. */
function rbox(x0: number, y0: number, x1: number, y1: number, r: number): Poly {
  const out: Poly = [], c = [[x1 - r, y0 + r, -Math.PI / 2], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, Math.PI / 2], [x0 + r, y0 + r, Math.PI]];
  for (const [cx, cy, a0] of c) for (let i = 0; i <= 4; i++) { const a = a0 + i / 4 * Math.PI / 2; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}
/** A capsule (a rounded stick) from a to b, `w` wide. */
function stick(ax: number, ay: number, bx: number, by: number, w: number): Poly {
  const a = Math.atan2(by - ay, bx - ax), r = w / 2, out: Poly = [];
  for (let i = 0; i <= 6; i++) { const t = a + Math.PI / 2 + i / 6 * Math.PI; out.push([ax + Math.cos(t) * r, ay + Math.sin(t) * r]); }
  for (let i = 0; i <= 6; i++) { const t = a - Math.PI / 2 + i / 6 * Math.PI; out.push([bx + Math.cos(t) * r, by + Math.sin(t) * r]); }
  return out;
}
/** Turns, scales and moves points (turn first, about the origin). */
const tf = (pts: Poly, x = 0, y = 0, a = 0, s = 1): Poly => { const c = Math.cos(a), si = Math.sin(a); return pts.map(([px, py]) => [x + (px * c - py * si) * s, y + (px * si + py * c) * s] as P); };
/** Rounds the corners of a closed outline (Chaikin). */
function soft(pts: Poly, it = 2): Poly { let p = pts; for (let k = 0; k < it; k++) { const q: Poly = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; q.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } p = q; } return p; }
/** A hand's wobble on every point. */
const shake = (pts: Poly, a = .7): Poly => pts.map(([x, y]) => [x + jit(a), y + jit(a)] as P);
function trace(c: CanvasRenderingContext2D, pts: Poly, closed = true) { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); if (closed) c.closePath(); }
const area = (pts: Poly) => { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

/** Points along a smooth curve through `pts` (Catmull-Rom), about every 2 units. */
function curve(pts: Poly): Poly {
  if (pts.length < 3) { const [a, b] = pts, n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)); return Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n] as P); }
  const out: Poly = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)], n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        .5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]); }
  }
  out.push(pts[pts.length - 1]); return out;
}
/** A brush stroke: thick in the middle, tapering to a point at each end (`taper` is the share of width left at the tips). */
function brush(c: CanvasRenderingContext2D, pts: Poly, w: number, col = INK, taper = .25, smooth = true) {
  const p = smooth ? curve(pts) : pts, n = p.length; if (n < 2) return;
  const L: Poly = [], Rr: Poly = []; let tot = 0; const d = [0]; for (let i = 1; i < n; i++) { tot += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); d.push(tot); }
  const wob = rnd() * 6;
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, t = d[i] / (tot || 1);
    const hw = w / 2 * (taper + (1 - taper) * Math.pow(Math.sin(Math.PI * t), .55)) * (.9 + .2 * Math.sin(wob + t * 9));
    L.push([p[i][0] - dy / l * hw, p[i][1] + dx / l * hw]); Rr.push([p[i][0] + dy / l * hw, p[i][1] - dx / l * hw]);
  }
  c.fillStyle = col; trace(c, [...L, ...Rr.reverse()]); c.fill();
}
interface Part { pts: Poly; fill: string; flat?: boolean; hatch?: number }
/** Inks a group of shapes as one figure: outline (heavier on the shadow side), fill, shade crescent with hatching, light edge. */
function figure(c: CanvasRenderingContext2D, parts: Part[], W = 8.5) {
  parts = parts.map(p => ({ ...p, pts: shake(p.pts, .55) }));
  c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = W;
  for (const p of parts) { trace(c, p.pts); c.stroke(); }
  // line weight: the edges that face away from the light get a second, wider pass, laid as tapered runs
  for (const p of parts) {
    const pts = p.pts, s = Math.sign(area(pts)) || 1, n = pts.length; let run: Poly = [];
    const flush = () => { if (run.length > 2) brush(c, run, W * 1.75, INK, .3, false); run = []; };
    for (let i = 0; i <= n; i++) { const a = pts[i % n], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = s * dy / l, ny = -s * dx / l;
      if (nx * .55 + ny * .83 > .3) { if (!run.length) run.push(a); run.push(b); } else flush(); }
    flush();
  }
  for (const p of parts) {
    c.save(); trace(c, p.pts); c.clip();
    if (p.flat) { c.fillStyle = p.fill; c.fill(); c.restore(); continue; }
    c.fillStyle = shade(p.fill, .42); c.fillRect(-20, -20, 170, 170);
    // hatching in the shade
    c.strokeStyle = 'rgba(14,13,20,.55)'; c.lineWidth = 1.6; const hs = p.hatch ?? 5;
    if (hs) for (let x = -130; x < 130; x += hs) { c.beginPath(); c.moveTo(x + jit(.6), 128 + jit(.6)); c.lineTo(x + 128 + jit(.6), jit(.6)); c.stroke(); }
    c.fillStyle = p.fill; trace(c, tf(p.pts, -4.2, -5.2)); c.fill();
    c.strokeStyle = 'rgba(255,250,235,.75)'; c.lineWidth = 2.4; trace(c, tf(p.pts, 3.4, 3.8)); c.stroke();
    c.restore();
  }
}
/** A dot of ink (a rivet, a nail head). */
const dot = (c: CanvasRenderingContext2D, x: number, y: number, r: number, col = INK) => { c.fillStyle = col; trace(c, shake(circ(x, y, r, 10), .25)); c.fill(); };

// ------------------------------------------------------------ the pictures, on a 128 square
type Draw = (c: CanvasRenderingContext2D) => void;
function sword(c: CanvasRenderingContext2D, a: number, grip: string) {
  // drawn along its own up axis, then turned; the origin sits a third of the way down the blade, where the two cross
  const T = (pts: Poly) => tf(pts.map(([x, y]) => [x, y + 10] as P), 64, 64, a, 1.12);
  const blade: Poly = [[0, -62], [7, -50], [6.5, 4], [-6.5, 4], [-7, -50]];
  figure(c, [{ pts: T(rbox(-5, 12, 5, 32, 3)), fill: grip }, { pts: T(circ(0, 38, 6.5, 16)), fill: YEL }]);
  figure(c, [{ pts: T(blade), fill: STEEL, hatch: 4 }]);
  figure(c, [{ pts: T(soft([[-19, 4], [19, 4], [22, 8], [19, 12], [-19, 12], [-22, 8]], 1)), fill: YEL }], 7.5);
  brush(c, T([[0, -48], [0, -20], [0, 0]]), 2.6, INK, .2);
}
/** A thick curved arrow round (cx, cy), from angle a0 to a1 (either way round), with its head at a1. */
function arcArrow(cx: number, cy: number, r: number, w: number, a0: number, a1: number): Poly {
  const o: Poly = [], i: Poly = [], n = 16, sg = Math.sign(a1 - a0);
  for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; o.push([cx + Math.cos(a) * (r + w / 2), cy + Math.sin(a) * (r + w / 2)]); i.push([cx + Math.cos(a) * (r - w / 2), cy + Math.sin(a) * (r - w / 2)]); }
  const a = a1, tx = -Math.sin(a) * sg, ty = Math.cos(a) * sg, ex = cx + Math.cos(a) * r, ey = cy + Math.sin(a) * r;
  return [...o, [ex + Math.cos(a) * w * 1.2, ey + Math.sin(a) * w * 1.2], [ex + tx * w * 1.6, ey + ty * w * 1.6], [ex - Math.cos(a) * w * 1.2, ey - Math.sin(a) * w * 1.2], ...i.reverse()];
}
/** Points in a tool's own frame (its handle runs down local +y from the origin) put at the end of a handle from (ax, ay) to (bx, by). */
const onHandle = (pts: Poly, ax: number, ay: number, bx: number, by: number) => tf(pts, bx, by, Math.atan2(by - ay, bx - ax) + Math.PI / 2);
const PICS: Record<string, Draw> = {
  // crossed blades
  attack: c => { sword(c, -Math.PI / 4, '#6b3a2a'); sword(c, Math.PI / 4, '#6b3a2a'); },
  // two boot prints, walking
  move: c => {
    const sole: Poly = soft([[-10, -30], [3, -33], [14, -27], [16, -10], [13, 4], [9, 12], [-6, 12], [-12, 3], [-15, -13]], 2), heel = soft(rbox(-11, 18, 10, 34, 7), 1);
    for (const [x, y, a] of [[40, 84, -.2], [84, 50, .14]] as number[][]) {
      figure(c, [{ pts: tf(sole, x, y, a, 1.02), fill: PAPER, hatch: 6 }, { pts: tf(heel, x, y, a, 1.02), fill: PAPER, hatch: 6 }], 7.5);
      for (const ty of [-21, -11, -1]) brush(c, tf([[-8, ty], [1, ty - 1.5], [10, ty]], x, y, a), 3.4, INK, .35);
      brush(c, tf([[-6, 26], [7, 26]], x, y, a), 3.2, INK, .35);
    }
    for (const [x0, y0] of [[22, 122], [12, 108]]) brush(c, [[x0 + 10, y0 - 6], [x0 - 4, y0 - 4]], 4, GRN, .2);
  },
  // a raised hand
  stop: c => {
    const parts: Part[] = [
      { pts: soft(rbox(42, 60, 86, 104, 14), 1), fill: PAPER },
      { pts: stick(50, 24, 50, 66, 12), fill: PAPER }, { pts: stick(62, 17, 62, 64, 12.5), fill: PAPER },
      { pts: stick(74, 21, 74, 64, 12), fill: PAPER }, { pts: stick(86, 34, 84, 68, 10.5), fill: PAPER },
      { pts: stick(28, 62, 46, 86, 12.5), fill: PAPER }];
    figure(c, parts, 8);
    for (const x of [56, 68, 80]) brush(c, [[x, 58], [x + .5, 68]], 2.6, INK, .2);
    brush(c, [[48, 92], [60, 97], [74, 92]], 2.6, INK, .25);
    for (const [x0, y0, x1, y1] of [[40, 18, 32, 8], [62, 6, 62, -4], [86, 18, 94, 8]]) brush(c, [[x0, y0], [x1, y1]], 5, YEL, .25);
  },
  // a shield
  hold: c => {
    const half: Poly = []; for (let i = 0; i <= 10; i++) { const t = i / 10; half.push([64 + 38 * t, 20 + 4 * t * t]); }
    for (let i = 1; i <= 10; i++) { const t = i / 10; half.push([102 - 2 * t * t, 24 + 40 * t]); }
    for (let i = 1; i <= 14; i++) { const t = i / 14, a = t * Math.PI / 2; half.push([64 + 36 * Math.cos(a), 64 + 50 * Math.sin(a)]); }
    const full: Poly = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [128 - x, y] as P)];
    figure(c, [{ pts: full, fill: PAPER }]);
    c.save(); trace(c, full); c.clip(); c.fillStyle = CYAN; c.fillRect(55, 0, 18, 128); c.fillStyle = shade(CYAN, .42); c.fillRect(67, 0, 6, 128); c.restore();
    brush(c, [[55, 24], [55, 64], [56, 108]], 3, INK, .3); brush(c, [[73, 24], [73, 64], [72, 108]], 3, INK, .3);
    trace(c, shake(full.map(([x, y]) => [64 + (x - 64) * .8, 22 + (y - 20) * .82] as P), .4)); c.strokeStyle = INK; c.lineWidth = 2.2; c.stroke();
    for (const [x, y] of [[36, 32], [92, 32], [38, 62], [90, 62]]) dot(c, x, y, 2.8);
  },
  // two arrows, out and back
  patrol: c => {
    figure(c, [{ pts: arcArrow(64, 70, 34, 13, Math.PI * 1.08, Math.PI * 1.86), fill: PAPER }]);
    figure(c, [{ pts: arcArrow(64, 58, 34, 13, Math.PI * .08, Math.PI * .86), fill: CYAN }]);
  },
  // a pick, and a lump of ore
  gather: c => {
    const H = [32, 106, 78, 42] as const;
    figure(c, [{ pts: stick(H[0], H[1], H[2], H[3], 10), fill: WOOD }]);
    const top: Poly = [], bot: Poly = []; for (let i = 0; i <= 18; i++) { const t = i / 18, x = -48 + 96 * t, s2 = Math.sin(t * Math.PI), y = 6 - 20 * s2; top.push([x, y]); bot.push([x, y + 2 + 12 * s2]); }
    figure(c, [{ pts: onHandle([...top, ...bot.reverse()], ...H), fill: STEEL, hatch: 4 }]);
    figure(c, [{ pts: onHandle(rbox(-8, -12, 8, 6, 3), ...H), fill: '#6b5a4a' }], 6.5);
    figure(c, [{ pts: [[94, 94], [106, 86], [118, 98], [112, 116], [96, 113]], fill: ORE }], 6.5);
    brush(c, [[99, 98], [106, 92]], 2.6, '#fffbe6', .3);
  },
  // a hammer
  build: c => {
    const H = [30, 108, 76, 48] as const;
    figure(c, [{ pts: stick(H[0], H[1], H[2], H[3], 11), fill: WOOD }]);
    figure(c, [{ pts: stick(32, 105, 44, 89, 13.5), fill: YEL, hatch: 0 }], 7);
    // the head: a striking face on one side, a split claw curling back on the other
    figure(c, [{ pts: onHandle(soft([[4, -12], [24, -18], [38, -12], [44, 0], [38, -4], [26, -6], [10, 0], [4, 2]], 1), ...H), fill: STEEL, hatch: 4 },
      { pts: onHandle(rbox(-30, -12, 8, 6, 3), ...H), fill: STEEL, hatch: 4 }, { pts: onHandle(rbox(-38, -15, -26, 9, 3), ...H), fill: STEEL, hatch: 4 }]);
    brush(c, onHandle([[28, -10], [40, -4]], ...H), 2.4, INK, .3);
  },
  // a flag on a pole
  rally: c => {
    figure(c, [{ pts: stick(38, 22, 38, 110, 7.5), fill: PAPER }]);
    const fl: Poly = []; for (let i = 0; i <= 12; i++) { const t = i / 12; fl.push([40 + t * 62, 26 + Math.sin(t * Math.PI * 1.6) * 6]); } for (let i = 12; i >= 0; i--) { const t = i / 12; fl.push([40 + t * 62 - t * 2, 62 + Math.sin(t * Math.PI * 1.6 + .5) * 6 - t * 6]); }
    figure(c, [{ pts: fl, fill: YEL }]);
    figure(c, [{ pts: circ(38, 20, 6.5, 14), fill: PAPER }], 6);
    brush(c, [[20, 112], [38, 110], [58, 112]], 5, INK, .2);
  },
  // a door, with an arrow going in
  board: c => {
    figure(c, [{ pts: rbox(48, 18, 104, 112, 4), fill: PAPER }]);
    figure(c, [{ pts: rbox(58, 28, 94, 112, 3), fill: '#2a2230', flat: true }], 5);
    const ar: Poly = [[12, 60], [50, 60], [50, 48], [74, 68], [50, 88], [50, 76], [12, 76]];
    figure(c, [{ pts: ar, fill: CYAN }], 7.5);
  },
  // an open door, with an arrow coming out
  unload: c => {
    figure(c, [{ pts: rbox(22, 18, 78, 112, 4), fill: PAPER }]);
    figure(c, [{ pts: rbox(32, 28, 68, 112, 3), fill: '#2a2230', flat: true }], 5);
    figure(c, [{ pts: [[68, 28], [86, 20], [86, 116], [68, 112]], fill: WOOD }], 7);
    const ar: Poly = [[52, 64], [92, 64], [92, 52], [118, 72], [92, 92], [92, 80], [52, 80]];
    figure(c, [{ pts: ar, fill: GRN }], 7.5);
  },
  // a turn-back arrow: back to what they were doing
  release: c => { figure(c, [{ pts: arcArrow(66, 64, 30, 15, Math.PI * .42, -Math.PI * 1.02), fill: YEL }]); },
  // a cross: take the last one off
  cancel: c => {
    figure(c, [{ pts: stick(34, 34, 94, 94, 18), fill: RED }]);
    figure(c, [{ pts: stick(94, 34, 34, 94, 18), fill: RED }]);
  },
  back: c => { figure(c, [{ pts: [[14, 64], [54, 26], [54, 48], [112, 48], [112, 80], [54, 80], [54, 102]], fill: PAPER }]); },
  // a cog and an arrow up: research
  research: c => {
    const g: Poly = []; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, tooth = Math.floor(i / 2.5) % 2 === 0; g.push([58 + Math.cos(a) * (tooth ? 42 : 33), 68 + Math.sin(a) * (tooth ? 42 : 33)]); }
    figure(c, [{ pts: g, fill: STEEL, hatch: 4 }]);
    figure(c, [{ pts: circ(58, 68, 13, 18), fill: '#2a2230', flat: true }], 6);
    figure(c, [{ pts: [[100, 18], [124, 48], [110, 48], [110, 84], [90, 84], [90, 48], [76, 48]], fill: YEL }], 7.5);
  },
  // a burst star: a building's own command
  bact: c => {
    const s: Poly = []; for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 22 + jit(3) : 46 + jit(5); s.push([64 + Math.cos(a) * r, 66 + Math.sin(a) * r]); }
    figure(c, [{ pts: s, fill: YEL }]);
    figure(c, [{ pts: soft(circ(64, 66, 14, 12), 1), fill: PAPER }], 6);
  },
  // the build list
  buildMenu: c => { PICS.build(c); },

  // ---- abilities drawn by name
  // a stopwatch with a bolt: work harder for a while
  overtime: c => {
    figure(c, [{ pts: rbox(54, 6, 74, 20, 3), fill: STEEL }], 6);
    figure(c, [{ pts: circ(60, 70, 42, 36), fill: PAPER }]);
    trace(c, shake(circ(60, 70, 32, 30), .4)); c.strokeStyle = INK; c.lineWidth = 2; c.stroke();
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; brush(c, [[60 + Math.cos(a) * 28, 70 + Math.sin(a) * 28], [60 + Math.cos(a) * 33, 70 + Math.sin(a) * 33]], 3.4, INK, .4); }
    brush(c, [[60, 70], [60, 46]], 5, INK, .5); brush(c, [[60, 70], [76, 78]], 5, INK, .5); dot(c, 60, 70, 4.5);
    figure(c, [{ pts: [[104, 30], [84, 68], [98, 68], [86, 110], [122, 58], [106, 58], [118, 30]], fill: YEL }], 7);
  },
  // a flare going up with its burst
  flare: c => {
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; brush(c, [[76 + Math.cos(a) * 18, 40 + Math.sin(a) * 18], [76 + Math.cos(a) * 36, 40 + Math.sin(a) * 36]], 6, i % 2 ? YEL : RED, .2); }
    figure(c, [{ pts: soft(circ(76, 40, 15, 10), 1), fill: '#fff4c4' }], 6);
    figure(c, [{ pts: stick(28, 112, 56, 66, 11), fill: RED }]);
    for (const [x, y] of [[44, 92], [50, 80]]) dot(c, x, y, 2.4, PAPER);
  },
  // a cloud of smoke
  cloak: c => {
    const parts: Part[] = [[40, 74, 24], [64, 58, 28], [90, 72, 24], [70, 86, 26], [44, 92, 18], [98, 92, 16]].map(([x, y, r]) => ({ pts: circ(x, y, r, 24), fill: '#cfc8d6' }));
    figure(c, parts, 8);
    for (const [x0, y0, x1, y1] of [[50, 60, 60, 52], [76, 52, 88, 58], [58, 84, 70, 80]]) brush(c, [[x0, y0], [(x0 + x1) / 2, Math.min(y0, y1) - 4], [x1, y1]], 2.6, INK, .2);
  },
  // a needle: painkiller
  painkiller: c => {
    figure(c, [{ pts: stick(26, 104, 36, 94, 5), fill: STEEL }], 5);
    figure(c, [{ pts: tf(rbox(-12, -36, 12, 26, 4), 70, 58, Math.PI / 4), fill: '#e8f6ff' }]);
    c.save(); trace(c, tf(rbox(-12, -36, 12, 26, 4), 70, 58, Math.PI / 4)); c.clip(); c.fillStyle = GRN; trace(c, tf([[-12, -4], [12, -8], [12, 26], [-12, 26]], 70, 58, Math.PI / 4)); c.fill(); c.restore();
    figure(c, [{ pts: tf(rbox(-17, -44, 17, -36, 2), 70, 58, Math.PI / 4), fill: STEEL }], 6);
    figure(c, [{ pts: tf(rbox(-3, -64, 3, -44, 1.5), 70, 58, Math.PI / 4), fill: STEEL }], 5);
    brush(c, tf([[0, 26], [0, 46]], 70, 58, Math.PI / 4), 3.4, INK, .2);
    for (const t of [-20, -8, 4, 16]) brush(c, tf([[-12, t], [-4, t]], 70, 58, Math.PI / 4), 2.4, INK, .3);
  },
  // a satchel with a lit fuse
  satchel: c => {
    figure(c, [{ pts: soft(rbox(20, 48, 102, 112, 10), 1), fill: '#9b7a4a' }]);
    figure(c, [{ pts: soft([[20, 52], [102, 52], [96, 78], [26, 78]], 1), fill: '#b8955e' }], 7);
    figure(c, [{ pts: rbox(54, 66, 68, 86, 3), fill: YEL }], 5);
    brush(c, [[80, 48], [88, 30], [100, 24]], 4, INK, .4);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; brush(c, [[102 + Math.cos(a) * 5, 20 + Math.sin(a) * 5], [102 + Math.cos(a) * 15, 20 + Math.sin(a) * 15]], 4, i % 2 ? YEL : RED, .2); }
  },
  // a green cross: patch and mend
  pulse: c => {
    figure(c, [{ pts: [[48, 16], [80, 16], [80, 48], [112, 48], [112, 80], [80, 80], [80, 112], [48, 112], [48, 80], [16, 80], [16, 48], [48, 48]], fill: GRN }]);
    for (const [x0, y0, x1, y1] of [[100, 22, 108, 12], [112, 30, 122, 26], [20, 106, 10, 116]]) brush(c, [[x0, y0], [x1, y1]], 5, PAPER, .25);
  },
  // crossed-out radio waves
  jam: c => {
    figure(c, [{ pts: stick(64, 112, 64, 58, 9), fill: STEEL }]);
    figure(c, [{ pts: circ(64, 52, 9, 14), fill: PAPER }], 6);
    for (const r of [22, 36]) for (const s of [-1, 1]) brush(c, [[64 + s * r * .7, 52 - r * .7], [64 + s * r, 52], [64 + s * r * .7, 52 + r * .7]], 6, VIO, .25);
    figure(c, [{ pts: stick(22, 22, 106, 98, 10), fill: RED }]);
  },
};
// Kinds of ability that share a picture.
const SAME: Record<string, string> = { mend: 'pulse', patch: 'pulse', drink: 'pulse', ghillie: 'cloak', cloud: 'cloak', smoke: 'cloak', tranq: 'painkiller', voice: 'jam', mine: 'satchel', deep: 'satchel', kick: 'overtime', rush: 'overtime', burn: 'overtime', reveal: 'flare', toll: 'flare' };

/** The orders the belt draws a picture for, by button id. */
export const ORDER_PIC = (id: string) => id.startsWith('up:') ? 'research' : id.startsWith('ba:') ? 'bact' : id;
/** Whether there is a drawn picture for this name (an order id, or an ability's key). */
export const hasPic = (k: string) => !!PICS[SAME[k] || k];

const made = new Map<string, string>();
/** The picture for a name, as an image address (a PNG drawn on first use and kept). '' when there is no such picture. */
export function icon(k: string): string {
  const key = SAME[k] || k; if (!PICS[key]) return ''; const got = made.get(key); if (got !== undefined) return got;
  if (typeof document === 'undefined') return '';
  const url = render(key).toDataURL('image/png'); made.set(key, url); return url;
}
function render(key: string) { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d')!; seed = hashOf(key); PICS[key](c); return cv; }

/** The small badge on the corner of an ability slot that has no picture of its own: how it is aimed. */
export function aimMark(kind: 'self' | 'point' | 'area' | 'body'): string {
  const key = 'mark:' + kind, got = made.get(key); if (got !== undefined) return got; if (typeof document === 'undefined') return '';
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d')!; seed = hashOf(key);
  c.scale(.5, .5);
  figure(c, [{ pts: circ(64, 64, 52, 30), fill: '#2a2230', flat: true }], 10);
  if (kind === 'self') { trace(c, shake(circ(64, 64, 30, 26), .5)); c.strokeStyle = CYAN; c.lineWidth = 9; c.stroke(); dot(c, 64, 64, 10, PAPER); }
  else if (kind === 'area') { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; brush(c, [[64 + Math.cos(a) * 16, 64 + Math.sin(a) * 16], [64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40]], 9, YEL, .25); } dot(c, 64, 64, 11, PAPER); }
  else if (kind === 'point') { brush(c, [[30, 98], [84, 44]], 11, PAPER, .5); c.fillStyle = PAPER; trace(c, [[98, 30], [92, 66], [62, 36]]); c.fill(); }
  else { trace(c, shake(circ(64, 64, 30, 26), .4)); c.strokeStyle = RED; c.lineWidth = 7; c.stroke(); for (const [x0, y0, x1, y1] of [[64, 18, 64, 44], [64, 84, 64, 110], [18, 64, 44, 64], [84, 64, 110, 64]]) brush(c, [[x0, y0], [x1, y1]], 8, RED, .4); }
  const url = cv.toDataURL('image/png'); made.set(key, url); return url;
}

/** Every picture on one sheet, for looking at them close up (the bench draws it). */
export function sheet(scale = 1): HTMLCanvasElement {
  const names = Object.keys(PICS), cols = 6, cell = 128 * scale + 16, cv = document.createElement('canvas'); cv.width = cols * cell; cv.height = Math.ceil(names.length / cols) * (cell + 18) + 8;
  const c = cv.getContext('2d')!; c.fillStyle = '#1b1720'; c.fillRect(0, 0, cv.width, cv.height);
  names.forEach((n, i) => { const x = (i % cols) * cell + 8, y = Math.floor(i / cols) * (cell + 18) + 8, im = render(n);
    c.fillStyle = '#2a2230'; c.fillRect(x, y, 128 * scale, 128 * scale); c.drawImage(im, x, y, 128 * scale, 128 * scale); c.fillStyle = '#a59fb3'; c.font = '700 13px sans-serif'; c.fillText(n, x, y + 128 * scale + 14); });
  return cv;
}

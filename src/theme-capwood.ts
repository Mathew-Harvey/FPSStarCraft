// Capwood in its own look (theme.ts 'capwood'): a Gloam mushroom forest at night. Pale trunks as tall as a depot, caps the size of a yard, the gills
// under them glowing teal, violet and amber so the ground beneath lies in pools of light. The plain map's rock spires grow into giant mushrooms,
// its buttes into knolls of root with mushrooms on them, the far mesas into colossal ones on the skyline, and the ground nobody walks on (MapDef.bars)
// into walls of trunks and roots between the lanes. Over the paths the roots arch; spore pools glow in the clearings; fireflies wander about.
// Landmark: a giant mushroom that fell across the middle lane long ago. Its stem lies over the road on two root pillars (the plain map's arch),
// its cap stands on its rim beside the road with the gills toward it, glowing amber. None of the dressing is solid or a target.
import * as THREE from 'three';
import { M, mk, beam, SHARED, L_FX, setLayer } from './gfx';
import { MAP, ROAD, OUTPOST, NORTH_PATH, roadPt } from './data';
import { lathe, crag, boulder, plate, rrect, blob, tube, nub } from './sculpt';
import { defineArt, paintLater, board, scrawl, pen, tone, nicks, hatch, INK, R, paint, type Kit, type Dice } from './theme-kit';
import { TER, h as groundH } from './terrain';
type P3 = [number, number, number];
type C3 = [number, number, number];
const H2 = Math.PI / 2;
/** The three colours the gills glow, as lamp colours, and the pool of light each throws on the ground. */
const GLOW: { mat: string; cap: string; lamp: C3; pool: C3 }[] = [
  { mat: 'cwGillT', cap: 'cwCapT', lamp: [.35, 1, .85], pool: [.14, .62, .52] },
  { mat: 'cwGillV', cap: 'cwCapV', lamp: [.75, .45, 1], pool: [.46, .22, .66] },
  { mat: 'cwGillA', cap: 'cwCapA', lamp: [1, .66, .28], pool: [.66, .38, .1] },
];
/** Past this many metres from the camera the stems, roots, caps and gills are drawn the quick way (CHEAP in the toon shader). */
const FAR = 60;

paintLater(S => {
  // the pale trunk: long fibres running up it, bruised violet low down where the mist sits, a few old scars drawn in ink
  S('cwStem', paint('#d8cfbd', (g, s) => {
    for (let i = 0; i < 90; i++) { const x = R(0, s), w = R(2, 7); g.globalAlpha = R(.15, .45); pen(g, [[x, s], [x + R(-8, 8), s * .5], [x + R(-10, 10), 0]], w, R(0, 1) < .55 ? '#a89c8e' : '#f4eee2', .6); }
    g.globalAlpha = 1; const gr = g.createLinearGradient(0, s, 0, s * .45); gr.addColorStop(0, 'rgba(84,52,108,.75)'); gr.addColorStop(1, 'rgba(84,52,108,0)'); g.fillStyle = gr; g.fillRect(0, s * .45, s, s * .55);
    for (let i = 0; i < 9; i++) { const x = R(.05, .95) * s, y = R(.1, .9) * s, l = R(20, 60); pen(g, [[x, y], [x + R(-6, 6), y + l * .5], [x + R(-4, 4), y + l]], R(3, 5), INK, .8); }
    for (let i = 0; i < 4; i++) hatch(g, R(.05, .7) * s, R(.2, .9) * s, s * R(.15, .3), -1.2, 5, s * .04, s * .008, '#5a4a60');
    nicks(g, s, 12, '#6a5a6a', 40, 3);
  }, { blot: 20 }), { hatch: .8, cheap: FAR });
  // the caps: dark on top, streaks running out from the crown, pale warts, an inked rim with a thin light lip
  const capT = (base: string, spot: string) => paint(base, (g, s) => {
    for (let i = 0; i < 60; i++) { const x = R(0, s); g.globalAlpha = R(.2, .5); pen(g, [[x, s], [x + R(-4, 4), s * R(.2, .6)]], R(3, 9), R(0, 1) < .5 ? tone(base, .62) : tone(base, 1.35), .9); }
    g.globalAlpha = 1; for (let i = 0; i < 26; i++) { const x = R(0, s), y = R(.1, .8) * s, r = R(5, 16); g.fillStyle = spot; g.beginPath(); g.ellipse(x, y, r * 1.2, r, R(0, 3), 0, 7); g.fill(); pen(g, [[x - r, y + r * .6], [x + r, y + r * .7]], 2.5, INK, .5); }
    g.fillStyle = tone(base, .45); g.fillRect(0, s * .9, s, s * .1); pen(g, [[0, s * .9], [s, s * .9]], 6, INK, .1); pen(g, [[0, s * .965], [s, s * .965]], 4, tone(base, 1.9), .1);
    for (let i = 0; i < 5; i++) hatch(g, R(0, .8) * s, R(.4, .85) * s, s * R(.2, .35), -1.0, 5, s * .05, s * .01);
  }, { blot: 30 });
  S('cwCapT', capT('#2f8a86', '#c8f0e0'), { hatch: .9, emis: .07, cheap: FAR });
  S('cwCapV', capT('#7a46b0', '#e6d0f4'), { hatch: .9, emis: .07, cheap: FAR });
  S('cwCapA', capT('#c8621c', '#f6dcae'), { hatch: .9, emis: .07, cheap: FAR });
  // the gills: fine lines running out to the rim on a lit ground, brighter toward the rim, dark where they meet the stem
  const gill = (base: string) => paint(base, (g, s) => {
    const gr = g.createLinearGradient(0, s, 0, 0); gr.addColorStop(0, tone(base, 1.25)); gr.addColorStop(.7, base); gr.addColorStop(1, tone(base, .45)); g.fillStyle = gr; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 64; i++) { const x = (i + R(0, .4)) / 64 * s; g.globalAlpha = R(.35, .7); pen(g, [[x, s], [x + R(-2, 2), 0]], R(2, 4), tone(base, .5), .3); }
    g.globalAlpha = 1; for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(255,255,240,.6)'; g.beginPath(); g.arc(R(0, s), R(.2, 1) * s, R(1.5, 4), 0, 7); g.fill(); }
  }, { blot: 0 });
  S('cwGillT', gill('#24a08a'), { emis: .38, hatch: .4, fog: .0024, side: THREE.DoubleSide, cheap: FAR });
  S('cwGillV', gill('#7448b8'), { emis: .38, hatch: .4, fog: .0024, side: THREE.DoubleSide, cheap: FAR });
  S('cwGillA', gill('#c0741e'), { emis: .38, hatch: .4, fog: .0024, side: THREE.DoubleSide, cheap: FAR });
  // root bark: dark violet brown, knotted, with pale lichen
  S('cwRoot', paint('#4c3848', (g, s) => {
    for (let i = 0; i < 70; i++) { const y = R(0, s); g.globalAlpha = R(.2, .5); pen(g, [[0, y], [s * .5, y + R(-10, 10)], [s, y + R(-6, 6)]], R(3, 8), R(0, 1) < .5 ? '#2a1e2a' : '#7a6070', .5); }
    g.globalAlpha = 1; for (let i = 0; i < 14; i++) { const x = R(0, s), y = R(0, s), r = R(6, 14); pen(g, [[x - r, y], [x, y - r * .7], [x + r, y], [x, y + r * .7], [x - r, y]], 3.5, INK, .2); }
    for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(150,200,170,${R(.25, .55)})`; g.beginPath(); g.arc(R(0, s), R(0, s), R(4, 12), 0, 7); g.fill(); }
    nicks(g, s, 16, '#8a7488', 40, 3);
  }, { blot: 30 }), { cheap: FAR });
  // mossy stone for the boulders: grey stone, teal moss sitting on top
  S('cwMoss', paint('#5a5a66', (g, s) => {
    for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(${R(0, 1) < .5 ? '40,40,52' : '120,120,136'},${R(.2, .4)})`; g.beginPath(); g.arc(R(0, s), R(0, s), R(10, 40), 0, 7); g.fill(); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${R(40, 70)},${R(110, 150)},${R(100, 130)},${R(.4, .8)})`; g.beginPath(); g.arc(R(0, s), R(0, s * .45), R(8, 26), 0, 7); g.fill(); }
    nicks(g, s, 14, INK, 50, 3);
  }, { blot: 40 }));
  // the spore pools: glowing slime, brighter at the heart
  S('cwSpore', paint('#7ff5d8', (g, s) => { for (let i = 0; i < 24; i++) { g.fillStyle = `rgba(230,255,248,${R(.2, .5)})`; g.beginPath(); g.arc(R(0, s), R(0, s), R(6, 30), 0, 7); g.fill(); } for (let i = 0; i < 14; i++) { g.strokeStyle = 'rgba(30,110,100,.5)'; g.lineWidth = 3; g.beginPath(); g.arc(R(0, s), R(0, s), R(10, 40), 0, 7); g.stroke(); } }, { blot: 0 }), { emis: .9, hatch: .1, fog: .002 });
  S('cwSporeV', paint('#c9a0ff', (g, s) => { for (let i = 0; i < 24; i++) { g.fillStyle = `rgba(250,240,255,${R(.2, .5)})`; g.beginPath(); g.arc(R(0, s), R(0, s), R(6, 30), 0, 7); g.fill(); } }, { blot: 0 }), { emis: .9, hatch: .1, fog: .002 });
  // the Gloam's lantern pods and their wayboards
  S('cwPod', paint('#ffd27a', (g, s) => { for (let i = 0; i < 8; i++) pen(g, [[i / 8 * s, 0], [i / 8 * s + R(-6, 6), s]], 4, '#c07a2a', .3); }, { blot: 0 }), { emis: .95, hatch: .1, fog: .002 });
  S('cwBoard1', board(2.4, (g, w, h) => { scrawl(g, 'FALLEN CAP', w * .5, h * .36, h * .36, '#f0e2b8', .18, 1, w * .8); pen(g, [[w * .2, h * .74], [w * .8, h * .74], [w * .72, h * .64]], 9, '#f0e2b8', .2); pen(g, [[w * .8, h * .74], [w * .72, h * .84]], 9, '#f0e2b8', .2); }, '#4a3a40'));
  S('cwBoard2', board(2.2, (g, w, h) => { scrawl(g, 'MIND THE SPORES', w * .5, h * .38, h * .26, '#bff6e6', .17, 1.2, w * .86); scrawl(g, 'BREATHE THROUGH CLOTH', w * .5, h * .74, h * .15, '#f0e2b8', .16, 1.3, w * .82); }, '#3a3446'));
  S('cwBoard3', board(2.0, (g, w, h) => { scrawl(g, 'NO FIRES', w * .5, h * .36, h * .34, '#ffb36a', .18, 1, w * .8); scrawl(g, 'THE CAPS BURN', w * .5, h * .74, h * .18, '#f0e2b8', .16, 1.3, w * .8); }, '#45383a'));
});

// ---------------------------------------------------------------- the parts every mushroom is made of, in unit size, scaled where they stand
// The stems are made thin (a twentieth of a metre round, a metre tall) and scaled out where they stand, so the tube's rounded ends stay flat
// when the stem is stretched up.
const SR = .05, STEM = [0, 1, 2, 3].map(i => { const b = [.0, .18, .32, .5][i] * SR; return tube([[0, 0, 0], [b * .1, .3, 0], [b * .45, .66, 0], [b, 1, 0]], [2.1, 1.25, 1.02, .96, .92, .98].map(r => r * SR), -6, 1, false, 3); });
const STEM_LO = lathe([[1.6, 0], [1.05, .1], [.95, .5], [.9, 1]], 5);
const CAP_LO = lathe([[1, -.04], [.9, .25], [.55, .5], [0, .6]], 6), GILL_LO = lathe([[1, -.03], [.4, .08], [.05, .16]], 6);
const STEM_TIP = [0, .18, .32, .5];
const CAP = lathe([[1, -.04], [1.04, .05], [.96, .2], [.8, .36], [.56, .49], [.28, .57], [0, .6]], 10);
const CAP_TALL = lathe([[1, -.04], [1.03, .06], [.94, .26], [.74, .52], [.46, .74], [.2, .84], [0, .86]], 10);
const GILL = lathe([[1.01, -.03], [.6, .05], [.18, .14], [.05, .16]], 10);
const CAP_BIG = lathe([[1, -.04], [1.03, .03], [1.02, .1], [.96, .2], [.8, .36], [.56, .49], [.28, .57], [0, .6]], 44), GILL_BIG = lathe([[1.01, -.03], [.8, .02], [.5, .08], [.18, .14], [.05, .16]], 44);
const SKIRT = lathe([[.6, 0], [1.25, -.32], [1.3, -.38]], 9);
const ROOT = [0, 1, 2].map(i => tube([[0, .45, 0], [.5, .4 + i * .05, 0], [1.1, .12, .05 * i], [1.7, -.15, 0]], [.5, .32, .18, .06], -3, 1, false, 3));
/** The mossy lumps: a few low stones made once and used again, so the forest floor does not cost a new hundred-sided stone each time. Each draw
 *  still rolls the dice a stone of the shared kind would roll, so the rest of the forest lands where it did. */
const LUMP_ROLLS = (() => { let n = 0; boulder(() => { n++; return .5; }); return n; })();
const LUMPS = [0, 1, 2, 3].map(i => { let s = 17 + i * 31; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647); const g = new THREE.SphereGeometry(.5, 6, 4), p = g.attributes.position as THREE.BufferAttribute, by = new Map<string, number>();
  for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), key = Math.round(x * 90) + ',' + Math.round(y * 90) + ',' + Math.round(z * 90); let j = by.get(key); if (j === undefined) by.set(key, j = .78 + rnd() * .44); p.setXYZ(k, x * j, Math.max(-.32, y * j), z * j); }
  g.computeVertexNormals(); return g; });
function lump(D: Dice) { let f = 0; for (let i = 0; i < LUMP_ROLLS; i++) { const v = D(); if (!i) f = v; } return LUMPS[Math.min(3, Math.floor(f * 4))]; }
/** One mushroom: a stem `H` tall and `rs` thick, a cap `rc` round on top, in glow colour `c` (0 teal, 1 violet, 2 amber). Built in g's frame at
 *  x, y, z; returns where the gills hang, for a lamp. */
function shroom(g: THREE.Object3D, x: number, y: number, z: number, H: number, rs: number, rc: number, c: number, D: Dice, o: { tall?: boolean; skirt?: boolean; roots?: number; spots?: number } = {}): P3 {
  const lo = H < 3, v = Math.floor(D(0, 4)), ry = D(0, 6.28), tip = lo ? 0 : STEM_TIP[v] * rs, tx = x + Math.cos(-ry) * tip, tz = z + Math.sin(-ry) * tip, G = GLOW[c];
  if (lo) mk(STEM_LO, M.cwStem, [x, y, z], [rs, H, rs], 0, g); else mk(STEM[v], M.cwStem, [x, y, z], [rs / SR, H, rs / SR], [0, ry, 0], g);
  const lean = D(-.12, .12), hc = o.tall ? rc * .7 : rc * .55, top: P3 = [tx, y + H - hc * .12, tz];
  mk(lo ? CAP_LO : o.tall ? CAP_TALL : CAP, M[G.cap], top, [rc, hc / (o.tall ? .86 : .6), rc], [lean, D(0, 6.28), D(-.12, .12)], g);
  mk(lo ? GILL_LO : GILL, M[G.mat], [top[0], top[1] - .02, top[2]], [rc * .985, hc, rc * .985], [lean, 0, 0], g);
  if (o.skirt) mk(SKIRT, M.cwStem, [x + (tx - x) * .7, y + H * .72, z + (tz - z) * .7], [rs, rs, rs], 0, g);
  for (let i = 0, n = o.roots === undefined ? 4 : o.roots; i < n; i++) { const a = i / n * 6.28 + D(-.4, .4), s = rs * D(1.4, 2.2), sy = s * D(.7, 1.1); if (H > 5 && (i < 2 || (i < 3 && H > 14))) mk(ROOT[i % 3], M.cwRoot, [x, y, z], [s, sy, s], [0, a, 0], g); }   // the small ones need no roots you could see
  for (let i = 0, n = o.spots === undefined ? Math.min(2, Math.round(rc * .3)) : o.spots; i < n; i++) { const a = D(0, 6.28), d = D(.25, .8) * rc; mk(nub(1, .45, 1, undefined, '', 5, 4), M.cwStem, [top[0] + Math.cos(a) * d, top[1] + hc * (1 - d / rc) * .95 + .05, top[2] + Math.sin(a) * d], [rc * D(.07, .13), rc * .05, rc * D(.07, .13)], [0, D(0, 3), 0], g); }
  return [top[0], top[1] - hc * .2, top[2]];
}
/** A little clump of glowing mushrooms, knee to waist high: what grows round the spore pools and along the paths. */
function clump(g: THREE.Object3D, D: Dice, n: number, c: number, sc = 1) {
  for (let i = 0; i < n; i++) { const a = D(0, 6.28), d = D(0, 1.4) * sc, H = D(.4, 1.3) * sc; shroom(g, Math.cos(a) * d, 0, Math.sin(a) * d, H, H * .09, H * D(.35, .6), (c + (i % 5 === 4 ? 1 : 0)) % 3, D, { roots: 0, spots: 0, tall: D() < .4 }); }
}
/** A spore pool: a shallow puddle of glowing slime with a crust round its edge and mushrooms round it. */
function pool(g: THREE.Object3D, D: Dice, r: number, c: number) {
  mk(blob(r * 2, .12, r * 1.6), c === 1 ? M.cwSporeV : M.cwSpore, [0, .02, 0], 0, [0, D(0, 3), 0], g);
  for (let i = 0; i < 3; i++) mk(blob(r * D(.5, .9), .1, r * D(.4, .7)), c === 1 ? M.cwSporeV : M.cwSpore, [D(-r, r), .03, D(-r, r) * .8], 0, [0, D(0, 3), 0], g);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + D(-.2, .2); mk(lump(D), M.cwMoss, [Math.cos(a) * r * 1.05, .05, Math.sin(a) * r * .85], [D(.4, .9), D(.2, .4), D(.4, .9)], [0, D(0, 3), 0], g); }
  for (let i = 0; i < 2; i++) { const a = D(0, 6.28), cg = new THREE.Group(); cg.position.set(Math.cos(a) * r * 1.2, 0, Math.sin(a) * r); g.add(cg); clump(cg, D, 2 + Math.floor(D(0, 2)), c); }
}
/** A root arch over a path: two great roots grown up out of the ground either side and knotted together overhead, moss and glowing pods hanging. */
function rootArch(g: THREE.Object3D, D: Dice, span: number, c: number, k: Kit) {
  const hh = D(7, 9.5), w = span / 2;
  for (const sz of [-1, 1]) { const b = D(-1, 1); mk(tube([[b, -.4, sz * (w + 2.4)], [b * .6, 2.6, sz * (w + .8)], [0, hh - 1.6, sz * w * .55], [0, hh, sz * .4]], [1.25, .95, .75, .6], -7, 1, false, 8), M.cwRoot, 0, 0, 0, g);
    mk(tube([[b + 1, -.3, sz * (w + 3.4)], [b + .5, 1.8, sz * (w + 1.2)], [.4, hh - 3, sz * w * .7], [.2, hh - .6, sz * 1.5]], [.6, .45, .35, .25], -5, 1, false, 6), M.cwRoot, 0, 0, 0, g);
    for (let i = 0; i < 4; i++) { const a = D(0, 6.28); mk(ROOT[i % 3], M.cwRoot, [b, 0, sz * (w + 2)], [D(2, 3.2), D(1.6, 2.4), D(2, 3.2)], [0, a, 0], g); } }
  mk(blob(2.2, 1.6, 2.4), M.cwRoot, [0, hh - .2, 0], 0, [D(-.3, .3), D(0, 3), 0], g);
  for (let i = 0; i < 7; i++) { const z = D(-w * .6, w * .6), y0 = hh - 1 - Math.abs(z) / w * 2.5, l = D(1.2, 3); beam([0, y0, z], [D(-.2, .2), y0 - l, z + D(-.2, .2)], .03, M.cwRoot, g); mk(nub(1, 1.3, 1), M.cwPod, [0, y0 - l - .18, z], [.3, .3, .3], 0, g); }
  shroom(g, .8, hh - .2, D(-1, 1), 1.4, .16, D(1.6, 2.4), c, D, { roots: 0, spots: 2 });
  k.lamp(g, [0, hh - 3.2, 0], 13, GLOW[c].lamp, .9);
}
/** A Gloam lantern pod on a crooked pole, and a wayboard under it. */
function lantern(g: THREE.Object3D, k: Kit, D: Dice, board?: THREE.Material) {
  mk(tube([[0, 0, 0], [.1, 1.6, 0], [-.1, 3.2, 0], [.4, 3.9, 0], [1.1, 3.8, 0]], [.12, .1, .09, .07, .06], 6, 1, false, 8), M.cwRoot, 0, 0, 0, g);
  beam([1.1, 3.8, 0], [1.1, 3.2, 0], .015, M.nD, g); mk(nub(1, 1.4, 1), M.cwPod, [1.1, 2.95, 0], [.32, .32, .32], 0, g);
  for (let i = 0; i < 3; i++) mk(lump(D), M.cwMoss, [D(-.4, .4), .08, D(-.4, .4)], [D(.25, .4), D(.15, .25), D(.25, .4)], 0, g);
  if (board) mk(plate(rrect(1.5, .66, .04), .07, .02), board, [0, 1.5, .14], 0, [0, 0, D(-.08, .08)], g);
  k.lamp(g, [1.1, 2.9, 0], 10, [1, .72, .36], 1.05);
}
/** The fallen giant: its stem, root plate and cap, built in the landmark's own frame (x along the road, the stem lying across it). `y` is how high
 *  the stem crosses the road: on the arch's root pillars, or lying on the ground where there is no arch. */
function fallen(g: THREE.Object3D, D: Dice, y: number) {
  const rs = 3.3, path: P3[] = [[-.6, Math.max(2.6, y - 4), -30], [-.3, y - 1, -14], [0, y, 0], [.4, y - .5, 10], [.6, y - 1.4, 14.5]];
  mk(tube(path, [4.2, 3.6, rs, rs * .92, rs * .86], 14, 1, false, 16), M.cwStem, 0, 0, 0, g);
  // the root plate torn up at the far end: a disc of roots standing on edge, clods of earth caught in it
  const rp = new THREE.Group(); rp.position.set(-.6, Math.max(2.6, y - 4), -31); g.add(rp);
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28 + D(-.15, .15), l = D(6, 9.5); mk(tube([[0, 0, 0], [Math.cos(a) * l * .45, Math.sin(a) * l * .45, -D(.5, 1.5)], [Math.cos(a) * l, Math.sin(a) * l, -D(1, 3)]], [1.1, .6, .12], 7, 1, false, 6), M.cwRoot, 0, 0, 0, rp); }
  for (let i = 0; i < 8; i++) { const a = D(0, 6.28), d = D(1, 5); mk(lump(D), M.cwMoss, [Math.cos(a) * d, Math.sin(a) * d, -D(.5, 2)], [D(1.2, 2.4), D(1, 2), D(1.2, 2.4)], [D(0, 3), D(0, 3), 0], rp); }
  mk(blob(7, 7, 3), M.cwRoot, [0, 0, -1], 0, 0, rp);
  // the cap, stood on its rim beside the road with the gills toward it
  const cp = new THREE.Group(); cp.position.set(.6, y - 2, 21); cp.rotation.set(1.25, D(-.1, .1), D(-.08, .08)); g.add(cp);
  const rc = 16; mk(CAP_BIG, M.cwCapA, [0, 0, 0], [rc, rc * .55, rc], 0, cp); mk(GILL_BIG, M.cwGillA, [0, -.05, 0], [rc * .985, rc * .55, rc * .985], 0, cp);
  for (let i = 0; i < 18; i++) { const a = D(0, 6.28), d = D(.25, .85) * rc; mk(nub(1, .45, 1), M.cwStem, [Math.cos(a) * d, rc * .55 * (1 - d / rc) * .95 + .1, Math.sin(a) * d], [D(1, 2), .8, D(1, 2)], [0, D(0, 3), 0], cp); }
  mk(lathe([[2.9, -6], [2.7, -2], [3, 0], [0, .5]], 12), M.cwStem, [0, 0, 0], 0, 0, cp);   // the broken stump of stem still in the cap
  // shelf fungi up the stem's sides, and glowing strands hanging off it over the road
  for (let i = 0; i < 14; i++) { const t = D(.08, .95), z = -30 + t * 44.5, yy = y - 1.6 + Math.sin(t * 3) * .6, sx = D() < .5 ? -1 : 1; const sg = new THREE.Group(); sg.position.set(sx * (rs + .1), yy + D(-1.5, 1.5), z); sg.rotation.set(0, sx > 0 ? 0 : Math.PI, D(-.2, .2)); g.add(sg);
    const r = D(.7, 1.6); mk(lathe([[0, 0], [r, -.06], [r * 1.02, .04], [r * .6, .2], [0, .26]], 10, Math.PI, 1), M.cwCapT, [r * .1, 0, 0], 0, [0, H2, 0], sg); mk(lathe([[r, -.06], [0, -.02]], 10, Math.PI, 1), M.cwGillT, [r * .1, -.01, 0], 0, [0, H2, 0], sg); }
  for (let i = 0; i < 16; i++) { const z = D(-7, 8), x = D(-1.8, 1.8), y0 = y - rs * .8, l = D(1.5, 5); beam([x, y0, z], [x + D(-.3, .3), y0 - l, z + D(-.3, .3)], .04, M.cwRoot, g); mk(nub(1, 1.4, 1), i % 3 ? M.cwPod : M.cwSpore, [x, y0 - l - .2, z], [.32, .32, .32], 0, g); }
  // small mushrooms that grew on the fallen stem since
  for (let i = 0; i < 7; i++) { const t = D(.05, .9), z = -30 + t * 44, yy = y + rs * .85 - Math.abs(z) * .03; shroom(g, D(-1, 1), yy - .3, z, D(1.2, 3), D(.12, .25), D(1, 2.4), i % 3, D, { roots: 0, spots: 2 }); }
}
// The fireflies: one cloud of points that wander round their homes and pulse, drawn without ink in the effects layer.
const FLY = { uT: { value: 0 } };
function fireflies(at: number[][], n: number, D: Dice) {
  const pos: number[] = [], ph: number[] = [];
  for (let i = 0; i < n; i++) { const [x, z] = at[i % at.length], a = D(0, 6.28), d = D(0, 14); pos.push(x + Math.cos(a) * d, D(.8, 6), z + Math.sin(a) * d); ph.push(D(0, 100), D(.5, 1.4), D(0, 1) < .3 ? 1 : 0); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('ph', new THREE.Float32BufferAttribute(ph, 3));
  const mat = new THREE.ShaderMaterial({ uniforms: { uT: FLY.uT, uPx: SHARED.uPx }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 ph; uniform float uT,uPx; varying float vA; varying float vK;
      void main(){ float t=uT*ph.y+ph.x; vec3 p=position+vec3(sin(t*.7)*2.4+sin(t*1.9)*.6,sin(t*1.3)*.9,cos(t*.6)*2.4+cos(t*2.3)*.5); vec4 mv=modelViewMatrix*vec4(p,1.);
        vA=pow(max(0.,sin(t*2.1+ph.x)),3.); vK=ph.z; gl_Position=projectionMatrix*mv; gl_PointSize=clamp((2.+5.*vA)*uPx*70./-mv.z,1.,24.); }`,
    fragmentShader: `varying float vA; varying float vK; void main(){ vec2 d=gl_PointCoord-.5; float r=length(d); if(r>.5) discard; float f=smoothstep(.5,0.,r); vec3 c=mix(vec3(.85,1.,.45),vec3(.5,1.,.92),vK); gl_FragColor=vec4(c*(f*f*1.6),f*(.25+.75*vA)); }` });
  const p = new THREE.Points(geo, mat); p.frustumCulled = false; p.renderOrder = 5; setLayer(p, L_FX); return p;
}
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);

defineArt('capwood', {
  far: ['mesa'], tile: 40,
  rockTx: 'cwMoss',
  swap: { rockB: 'cwMoss' },
  shapes: {
    // a rock spire grows into a giant mushroom as tall as two depots, gills glowing in one of the three colours
    spire: (g, a, D) => { const H = a.h * D(1.7, 2.3), rs = a.ww * .34, rc = a.h * D(.42, .6); const c = Math.floor(D(0, 3)); shroom(g, a.x, 0, a.z, H, rs, rc, c, D, { skirt: D() < .45, roots: 5, tall: D() < .25 });
      if (D() < .25) { const b = D(0, 6.28), d = a.ww * D(.9, 1.4); shroom(g, a.x + Math.cos(b) * d, 0, a.z + Math.sin(b) * d, H * D(.3, .5), rs * .5, rc * .45, (c + 1) % 3, D, { roots: 3 }); } },
    // a butte grows into a knoll of root and earth with a stand of mushrooms on it
    butte: (g, a, D) => { mk(crag(a.r * .62, a.r, a.h * .6, 11, () => D(), 4), M.mesa, [a.x, a.h * .3 - .5, a.z], 0, [0, D(0, 3), 0], g);
      for (let i = 0; i < 6; i++) { const b = D(0, 6.28), d = a.r * D(.95, 1.15); if (i % 2 === 0) mk(ROOT[i % 3], M.cwRoot, [a.x + Math.cos(b) * a.r * .5, a.h * .45, a.z + Math.sin(b) * a.r * .5], [d, a.h * .5, d], [0, -b, 0], g); }
      for (let i = 0; i < 4; i++) { const b = D(0, 6.28), d = i ? a.r * D(.2, .5) : 0, H = a.h * (i ? D(.7, 1.1) : D(1.3, 1.6)); shroom(g, a.x + Math.cos(b) * d, a.h * .58, a.z + Math.sin(b) * d, H, a.r * (i ? .07 : .1), a.r * (i ? D(.35, .5) : .78), (i + Math.floor(D(0, 3))) % 3, D, { skirt: !i, roots: 3 }); } },
    // the far mesas grow into colossal mushrooms on the skyline, on hills of their own roots
    mesa: (g, a, D) => { mk(crag(a.top * .7, a.r, a.h * .35, a.sides + 4, () => D(), 3), M.mesa, [a.x, a.h * .17 - 1, a.z], 0, [0, a.ry, 0], g);
      const n = a.cap ? 2 : 1; for (let i = 0; i < n; i++) { const b = D(0, 6.28), d = i ? a.r * .45 : 0; shroom(g, a.x + Math.cos(b) * d, a.h * .3, a.z + Math.sin(b) * d, a.h * (i ? D(.8, 1.1) : D(1.4, 2.1)), a.r * (i ? .08 : .12), a.r * (i ? .55 : D(.9, 1.15)), Math.floor(D(0, 3)), D, { roots: 5, skirt: !i, tall: D() < .3 }); } },
    // a boulder keeps its place: the same stone, mossy, sometimes with a few small mushrooms growing on it
    rock: (g, a, D) => { mk(lump(D), M.cwMoss, [a.x, a.sc * .25, a.z], [a.sc * 1.15, a.sc * D(.6, 1), a.sc * D(.8, 1.3)], [0, D(0, 3), 0], g); if (a.sc > .9 && a.i % 3 === 0) { const cg = new THREE.Group(); cg.position.set(a.x + a.sc * .5, a.sc * .4, a.z); g.add(cg); clump(cg, D, 3, a.i % 3, .7); } },
    // a crystal growth is a stand of glowing mushrooms instead
    crystal: (g, a, D) => { const cg = new THREE.Group(); cg.position.set(a.x, 0, a.z); g.add(cg); clump(cg, D, 3 + Math.min(2, a.n || 3), Math.floor(D(0, 3)), 1.6); },
    // the arch's legs: pillars of root grown up round the fallen stem
    archLeg: (g, a, D) => { const z = a.side * 8.5;
      mk(tube([[0, -.5, z + a.side * 1.5], [.3, 4, z + a.side * .4], [-.2, 8.5, z], [0, 11.5, z * .9]], [2.9, 2.4, 2.2, 2.6], 12, 1, false, 10), M.cwRoot, 0, 0, 0, g);
      for (let i = 0; i < 6; i++) { const b = i / 6 * 6.28 + D(-.3, .3); mk(tube([[Math.cos(b) * 1.8, 11, z + Math.sin(b) * 1.8], [Math.cos(b) * 3, 6, z + Math.sin(b) * 3], [Math.cos(b) * 4.2, 1.5, z + Math.sin(b) * 4.4], [Math.cos(b) * 5.4, -.4, z + Math.sin(b) * 5.6]], [.7, .55, .45, .2], 7, 1, false, 8), M.cwRoot, 0, 0, 0, g); }
      for (let i = 0; i < 4; i++) mk(lump(D), M.cwMoss, [D(-3, 3), .3, z + a.side * D(2, 4)], [D(1, 2.2), D(.6, 1.2), D(1, 2.2)], [0, D(0, 3), 0], g);
      const cg = new THREE.Group(); cg.position.set(D(-2, 2), 0, z + a.side * 3.5); g.add(cg); clump(cg, D, 6, a.side > 0 ? 2 : 0, 1.4); },
    // the lintel: the fallen giant itself, its stem lying over the road on the root pillars
    archTop: (g, a, D) => fallen(g, D, 13.2),
  },
  mark: (k, at) => {
    const D = k.D, ang = Math.atan2(ROAD.dz, ROAD.dx);
    if (MAP.arch) { const [x, z] = roadPt(MAP.arch, 0); k.keep(x, z, 13); for (const s of [-1, 1]) { const [px, pz] = roadPt(MAP.arch, s * 21); k.keep(px, pz, 15); } SHARED.uGlw.value[0].set(x, z, 26, 9); SHARED.uGlc.value[0].set(.5, .3, .1); SHARED.uGlwN.value = 1; return; }
    // no arch on this map: the fallen giant lies on the ground beside the middle of the road
    // it lies along the road, so its whole length (from the root plate to the far rim of the cap, 55 m) has to be clear
    for (const off of [26, -26, 32, -32, 38, -38, 46, -46]) for (const ds of [0, 10, -10, 20, -20, 32, -32]) { const s = ROAD.len * .5 + ds, [x, z] = roadPt(s, off); if (![-30, -22, -14, -6, 2, 10, 18, 24].every(t => { const [px, pz] = roadPt(s + t, off); return k.open(px, pz, 6.5, { high: true }); })) continue;
      MAP.mark = [x, z]; for (const t of [-30, -18, -6, 6, 18]) { const [px, pz] = roadPt(s + t, off); k.keep(px, pz, 8); } k.put(x, z, -ang + H2 + (off > 0 ? Math.PI : 0), 0, g => fallen(g, D, 3.6)); SHARED.uGlw.value[0].set(x, z, 26, 9); SHARED.uGlc.value[0].set(.5, .3, .1); SHARED.uGlwN.value = 1; return; }
  },
  dress: k => {
    const D = k.D, K = MAP.k || 1, L = ROAD.len, ang = Math.atan2(ROAD.dz, ROAD.dx), glw = SHARED.uGlw.value, glc = SHARED.uGlc.value;
    const glow = (x: number, z: number, r: number, c: C3, q = 6) => { const n = SHARED.uGlwN.value; if (n >= 12) return; glw[n].set(x, z, r, q); glc[n].set(...c); SHARED.uGlwN.value = n + 1; };
    if (MAP.arch) { const [lx, lz] = roadPt(MAP.arch, 0); const g = new THREE.Group(); g.position.set(lx, 6, lz); k.lamp(g, [0, 0, 0], 22, [1, .62, .26], 1.2); const [cx, cz] = roadPt(MAP.arch, 16); const g2 = new THREE.Group(); g2.position.set(cx, 8, cz); k.lamp(g2, [0, 0, 0], 20, [1, .6, .25], 1.1); }
    else if (MAP.mark) { const g = new THREE.Group(); g.position.set(MAP.mark[0], 7, MAP.mark[1]); k.lamp(g, [0, 0, 0], 22, [1, .62, .26], 1.2); }
    // the walls of trunks between the lanes: a pale trunk every five metres or so along the ground nobody walks on, caps at every height
    // making a roof over it, the roots of each tangled into the next
    const walls = TER.bars.filter(b => b.kind === 'wood'); let wi = 0;
    for (const B of walls) { const len = Math.hypot(B.bx - B.ax, B.bz - B.az), n = Math.max(2, Math.round(len / 5)), ux = (B.bx - B.ax) / len, uz = (B.bz - B.az) / len;
      k.put(B.ax, B.az, 0, 0, g => { let px = 0, pz = 0;
        for (let i = 0; i <= n; i++) { const t = i / n, j = D(-1, 1) * B.r * .3, x = (B.bx - B.ax) * t - uz * j, z = (B.bz - B.az) * t + ux * j, big = (wi++ % 4) === 0, H = big ? D(24, 32) : D(13, 22), rs = big ? D(1.6, 2) : D(1, 1.5), c = Math.floor(D(0, 3));
          const top = shroom(g, x, -.2, z, H, rs, big ? D(4.8, 6.2) : D(3.4, 4.6), c, D, { skirt: big && D() < .6, roots: big ? 3 : 2, spots: big ? 1 : 0, tall: D() < .2 }); if (big && wi % 3 === 0) k.lamp(g, top, 15, GLOW[c].lamp, .8);
          if (i) { mk(tube([[px, .5, pz], [(px + x) / 2 + D(-.6, .6), D(.9, 1.8), (pz + z) / 2 + D(-.6, .6)], [x, .4, z]], [.7, .9, .7], -5, 1, false, 4), M.cwRoot, 0, 0, 0, g); if (D() < .25) mk(lump(D), M.cwMoss, [(px + x) / 2 + D(-1, 1), .2, (pz + z) / 2 + D(-1, 1)], [D(1.4, 2.4), D(.8, 1.4), D(1.4, 2.4)], [0, D(0, 3), 0], g); }
          if (D() < .12) { const cg = new THREE.Group(); const sd = D() < .5 ? -1 : 1; cg.position.set(x - uz * sd * B.r * .9, 0, z + ux * sd * B.r * .9); g.add(cg); clump(cg, D, 3, c, .9); }
          px = x; pz = z; } }); }
    // root arches over the paths: over the road every so often, and over the north lane
    { let n = 0; for (let s = 22; s < L - 14; s += D(56, 72)) { if (MAP.arch && Math.abs(s - MAP.arch) < 22) continue; const [x, z] = roadPt(s, 0), [ax, az] = roadPt(s, 10.5), [bx, bz] = roadPt(s, -10.5); if (!k.open(ax, az, 2.4, { road: true }) || !k.open(bx, bz, 2.4, { road: true })) continue; n++;
        k.put(x, z, -ang, 0, g => rootArch(g, D, 19, n % 3, k)); } }
    { let px = OUTPOST.x, pz = OUTPOST.z; const pts = [...NORTH_PATH, [0, 0]]; for (let i = 0; i < pts.length; i++) { const [qx, qz] = pts[i], l = Math.hypot(qx - px, qz - pz), ux = (qx - px) / l, uz = (qz - pz) / l;
        for (let s = 16; s < l - 16; s += 64) { const x = px + ux * s, z = pz + uz * s, ok = [-1, 1].every(sd => k.open(x - uz * sd * 11, z + ux * sd * 11, 2.4, { road: true }) || k.open(x - uz * sd * 12.5, z + ux * sd * 12.5, 2.4)); if (!ok || Math.hypot(x, z) < 60) continue; k.put(x, z, -Math.atan2(uz, ux), 0, g => rootArch(g, D, 20, (i + 1) % 3, k)); }
        px = qx; pz = qz; } }
    // pools of light on the ground, each under a glowing cap: a giant stands at the edge of the ore fields, the road and the north lane, and
    // its gills light the ground round its foot and out over the path. There is no light on the floor of this wood that does not come from a cap.
    const capPool = (x: number, z: number, c: number, r: number) => { if (!k.open(x, z, 2.2, { road: true })) return false; k.put(x, z, 0, 2.2, g => { const H = D(9, 14), top = shroom(g, 0, 0, 0, H, D(.9, 1.2), D(5, 6.5), c, D, { roots: 3, spots: 2 }); k.lamp(g, top, 12, GLOW[c].lamp, .6); }); glow(x, z, r, GLOW[c].pool, 8); return true; };
    for (const [i, f] of (MAP.sites || [MAP.exp]).entries()) for (let t = 0; t < 10; t++) { const a = D(0, 6.28), d = D(17, 22); if (capPool(f[0] + Math.cos(a) * d, f[1] + Math.sin(a) * d, i % 2, 22)) break; }
    { let i = 0; for (let s = 22; s < L - 6; s += 80) { const sd = i % 2 ? 1 : -1; for (const off of [10.5, 12.5, 14.5]) { const [x, z] = roadPt(s, sd * off); if (capPool(x, z, (i + 2) % 3, 16)) break; } i++; } }
    { let px = OUTPOST.x, pz = OUTPOST.z, i = 0; for (const [qx, qz] of [...NORTH_PATH, [0, 0]]) { const l = Math.hypot(qx - px, qz - pz), ux = (qx - px) / l, uz = (qz - pz) / l; for (let s = 24; s < l - 10; s += 95) { const sd = i % 2 ? 1 : -1; for (const off of [8, 10, 12]) if (capPool(px + ux * s - uz * sd * off, pz + uz * s + ux * sd * off, i % 3, 16)) break; i++; } px = qx; pz = qz; } }
    for (let i = 0; i < SHARED.uGlwN.value; i++) { const q = glw[i]; if (q.z > 20) continue; for (let t = 0; t < 12; t++) { const a = D(0, 6.28), d = D(6, 12), x = q.x + Math.cos(a) * d, z = q.y + Math.sin(a) * d; if (!k.open(x, z, 2.6, { road: true })) continue;
        const c = GLOW.findIndex(G => Math.abs(G.pool[0] - glc[i].x) < .01) ; k.put(x, z, D(0, 6.28), 3, g => pool(g, D, D(1.3, 2.2), Math.max(0, c))); break; } }
    { let n = 0; for (const s of MAP.sites || []) for (let t = 0; t < 30 && n < 24; t++) { const a = D(0, 6.28), d = D(26, 34), x = s[0] + Math.cos(a) * d, z = s[1] + Math.sin(a) * d; if (!k.open(x, z, 2.6)) continue; n++; k.put(x, z, D(0, 6.28), 3, g => pool(g, D, D(1.4, 2.4), n % 2)); if (n % 2 === 0) break; } }
    // giant mushrooms out in the open ground away from the lanes, so there is no corner of the wood without them
    { let n = 0; for (let i = 0; i < 400 && n < Math.round(7 * K); i++) { const x = D(-170, 170) * K + (MAP.mid || [0, 0])[0], z = D(-140, 140) * K + (MAP.mid || [0, 0])[1], r = D(2.6, 4); if (!k.open(x, z, r + 1.5)) continue; n++;
        k.put(x, z, 0, r, g => { const c = Math.floor(D(0, 3)), H = D(11, 22); const top = shroom(g, 0, 0, 0, H, D(.9, 1.4), D(4, 7.5), c, D, { skirt: D() < .4, roots: 4 }); if (n % 4 === 0) k.lamp(g, top, 14, GLOW[c].lamp, .75); }); } }
    // little clumps along the roads and round the yards and fields
    k.around('road', Math.round(8 * K), 1.6, (g, i) => clump(g, D, 3 + (i % 2), i % 3));
    k.around('site', Math.round(5 * K), 1.6, (g, i) => clump(g, D, 4, (i + 1) % 3, 1.2));
    k.around('yard', Math.round(6 * K), 1.4, (g, i) => clump(g, D, 3, (i + 2) % 3));
    // the Gloam's lantern pods and wayboards by the yards and along the road
    { let n = 0; for (let s = 12; s < L - 8 && n < 6; s += D(22, 34)) { const sd = n % 2 ? 1 : -1, [x, z] = roadPt(s, sd * 6.8), [tx, tz] = roadPt(s, 0); if (!k.open(x, z, 1, { road: true })) continue; n++;
        k.put(x, z, face(x, z, tx, tz), 1, g => lantern(g, k, D, n === 1 ? M.cwBoard1 : n === 3 ? M.cwBoard2 : n === 5 ? M.cwBoard3 : undefined)); } }
    k.around('yard', 5, 1, (g, i) => lantern(g, k, D, i === 1 ? M.cwBoard2 : i === 3 ? M.cwBoard3 : undefined));
    // fireflies, over the paths and the clearings
    { const homes: number[][] = []; for (let s = 10; s < L; s += 14) homes.push(roadPt(s, D(-8, 8))); for (const q of NORTH_PATH) homes.push(q); for (const s of MAP.sites || []) homes.push(s);
      const swarm = fireflies(homes, Math.round(300 * Math.min(1.6, K)), D); k.moving(0, 0, 0, 0, g => { g.position.y = 0; g.add(swarm); return t => { FLY.uT.value = t; }; }); }
  },
});

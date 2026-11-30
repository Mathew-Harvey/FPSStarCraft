// Switchback in its own look (theme.ts 'storm'): a canyon in a storm. Wet slate, teal grey, dark red rock, yellow lamps, white lightning.
// A flood channel runs across the road (painted into the ground, theme-art.ts sets where), and the old bridge beside the ford has gone with it.
// Props: flood markers, sandbag walls, stores under tarps, storm lamps on poles, notices. Landmark: the broken bridge over the flood channel.
// None of it is solid or a target.
import * as THREE from 'three';
import { M, mk, beam } from './gfx';
import { MAP, ROAD, roadPt } from './data';
import { lathe, hard, rbox, slab, crag, boulder, plate, rrect, blob, tube } from './sculpt';
import { defineArt, paintLater, paper, board, scrawl, pen, tone, INK, R, paint, type Kit, type Dice } from './theme-kit';
import { skin } from './skins';
type P3 = [number, number, number];
const H2 = Math.PI / 2, LAMP: P3 = [1, .78, .4];

paintLater(S => {
  const teal = '#4f6f72', slate = '#3d4650', cream = '#e6e0c8', yel = '#e3b43a', red = '#b23a2a';
  S('stIron', skin('#2f3a40', { kind: 'band', wear: 1.3, metal: '#8a9aa0', hatch: 2 }));
  S('stYel', skin(yel, { kind: 'band', wear: 1.5, metal: '#6a6a60' }));
  // canvas: patched teal tarp, a stencilled word, dark where the rain has soaked it
  S('stTarp', paint(teal, (g, s) => {
    for (let i = 0; i < 5; i++) { const x = R(0, s * .8), y = R(0, s * .8), w = R(.12, .26) * s, h = R(.1, .22) * s; g.fillStyle = tone(teal, R(.75, 1.2)); g.fillRect(x, y, w, h); g.setLineDash([9, 7]); pen(g, [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], 3, tone(teal, .5), .05); g.setLineDash([]); }
    for (let i = 0; i < 7; i++) { const x = R(0, s); const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, 'rgba(10,24,28,0)'); gr.addColorStop(1, 'rgba(10,24,28,.45)'); g.fillStyle = gr; g.fillRect(x, 0, R(20, 70), s); }
    g.globalAlpha = .7; scrawl(g, 'DRY STORES', s * .5, s * .46, s * .12, cream, .17, 1, s * .8); g.globalAlpha = 1;
    for (const t of [.25, .75]) pen(g, [[0, s * t], [s, s * t + R(-8, 8)]], 4, tone(teal, .45), .2);
  }));
  S('stSack', paint('#8c7a5a', (g, s) => { for (let i = 0; i < 70; i++) { const y = R(0, s); pen(g, [[0, y], [s, y + R(-4, 4)]], R(1, 3), tone('#8c7a5a', R(.6, 1.25)), .3); } for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(30,26,20,.35)'; g.beginPath(); g.arc(R(0, s), R(s * .5, s), R(10, 40), 0, 7); g.fill(); } pen(g, [[0, s * .5], [s, s * .5]], 6, INK, .15); }));
  S('stCrate', skin('#6b5a44', { kind: 'box', wear: 1.2, metal: '#9a8a70', post: (g, s) => { pen(g, [[20, 20], [s - 20, s - 20]], 9, tone('#6b5a44', .6)); g.globalAlpha = .8; scrawl(g, 'KEEP DRY', s * .5, s * .32, s * .1, cream, .16, 1, s * .7); g.globalAlpha = 1; } }));
  // the flood marker: white post, a red band every half metre, the metres in black, scum up to where the last flood reached
  S('stFlood', paint('#e8e6dc', (g, s) => {
    for (let i = 0; i < 8; i++) { const y = s - (i + .5) / 8 * s; if (i % 2) { g.fillStyle = red; g.fillRect(0, y - s / 16, s, s / 8); } }
    for (let i = 1; i <= 3; i++) { const y = s - i / 4 * s; pen(g, [[0, y], [s * .45, y]], 7); scrawl(g, `${i}`, s * .72, y, s * .12, INK, .2, 1); }
    const wl = s * R(.38, .5); g.fillStyle = 'rgba(60,70,60,.55)'; g.fillRect(0, wl, s, s - wl); pen(g, Array.from({ length: 9 }, (_, i) => [i / 8 * s, wl + R(-6, 6)]), 5, '#3a4436', .2);
  }, { blot: 10 }));
  S('stPost1', paper(cream, (g, s) => {
    g.fillStyle = red; g.fillRect(0, s * .05, s, s * .2); scrawl(g, 'FLOOD', s * .5, s * .15, s * .13, cream, .18, 1, s * .8);
    // a stick crew climbing a ladder out of the wavy water
    for (let i = 0; i < 6; i++) pen(g, [[s * .2, s * (.36 + i * .08)], [s * .4, s * (.36 + i * .08)]], 4);
    pen(g, [[s * .2, s * .32], [s * .2, s * .82]], 5); pen(g, [[s * .4, s * .32], [s * .4, s * .82]], 5);
    g.fillStyle = INK; g.beginPath(); g.arc(s * .3, s * .38, s * .03, 0, 7); g.fill(); pen(g, [[s * .3, s * .41], [s * .3, s * .52], [s * .24, s * .6]], 5); pen(g, [[s * .3, s * .45], [s * .38, s * .4]], 4);
    g.fillStyle = '#4f7f8a'; g.beginPath(); g.moveTo(0, s * .74); for (let i = 0; i <= 8; i++) g.quadraticCurveTo((i - .5) / 8 * s, s * (.7 + (i % 2) * .06), i / 8 * s, s * .73); g.lineTo(s, s * .82); g.lineTo(0, s * .82); g.fill();
    scrawl(g, 'WHEN THE HORN', s * .7, s * .44, s * .06, INK, .15, 1.2, s * .54); scrawl(g, 'SOUNDS', s * .7, s * .54, s * .06, INK, .15, 1.2); scrawl(g, 'CLIMB', s * .7, s * .64, s * .09, red, .18, 1.5);
    scrawl(g, 'DO NOT WAIT FOR THE SECOND HORN', s * .5, s * .9, s * .042, INK, .15, 1.2, s * .86);
  }));
  S('stPost2', paper('#cfd6d2', (g, s) => {
    g.fillStyle = slate; g.fillRect(0, 0, s, s * .3); scrawl(g, 'FORD', s * .5, s * .15, s * .14, yel, .18, 1, s * .8);
    scrawl(g, 'CLOSED', s * .5, s * .44, s * .1, red, .18, 1.3, s * .8); scrawl(g, 'AFTER DARK', s * .5, s * .58, s * .08, INK, .16, 1.3, s * .8);
    pen(g, [[s * .1, s * .7], [s * .9, s * .7]], 4); scrawl(g, 'RATIONS AT THE YARD', s * .5, s * .8, s * .05, INK, .15, 1.2, s * .84); scrawl(g, 'ONE TIN EACH', s * .5, s * .89, s * .05, INK, .15, 1.6, s * .6);
  }));
  S('stOut', board(2.4, (g, w, h) => { for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#e8e2d0' : red; g.beginPath(); g.moveTo(i / 6 * w, 0); g.lineTo((i + 1) / 6 * w, 0); g.lineTo((i + .4) / 6 * w, h); g.lineTo((i - .6) / 6 * w, h); g.fill(); } g.fillStyle = '#e8e2d0'; g.fillRect(w * .1, h * .22, w * .8, h * .56); scrawl(g, 'BRIDGE OUT', w * .5, h * .5, h * .38, red, .18, 1, w * .76); }, '#5a4a3a'));
  S('stFord', board(2.0, (g, w, h) => { scrawl(g, 'FORD', w * .5, h * .34, h * .4, yel, .18, 1); scrawl(g, 'MIND THE CURRENT', w * .5, h * .78, h * .17, cream, .16, 1.4, w * .86); }, '#3a4046'));
});

const rock = (D: Dice) => boulder(() => D());
const can = (r: number, h: number) => lathe(hard([[0, -h / 2], [r - .02, -h / 2], [r, -h / 2 + .02], [r, h / 2 - .02], [r - .02, h / 2], [0, h / 2]]), 12);
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
/** A storm lamp on a pole: a timber pole, a cross arm, a caged lantern under a hood, a guy wire. */
function lampPole(g: THREE.Object3D, k: Kit, D: Dice, h = 5.2) {
  const lean = D(-.06, .06); beam([0, 0, 0], [lean, h, 0], .1, M.wood, g); beam([lean, h - .3, 0], [lean + 1.3, h - .25, 0], .06, M.wood, g); beam([lean, h - .9, 0], [lean + .9, h - .3, 0], .04, M.wood, g);
  const x = lean + 1.25, y = h - .9; beam([x, h - .25, 0], [x, y + .45, 0], .02, M.nD, g);
  mk(lathe(hard([[.36, 0], [.3, .1], [0, .26]]), 8), M.stIron, [x, y + .32, 0], 0, 0, g); mk(blob(.34, .42, .34), M.visG, [x, y, 0], 0, 0, g);
  for (let i = 0; i < 4; i++) { const a = i * H2 + .4; beam([x + Math.cos(a) * .2, y - .22, Math.sin(a) * .2], [x + Math.cos(a) * .2, y + .3, Math.sin(a) * .2], .018, M.stIron, g); }
  mk(can(.2, .08), M.stIron, [x, y - .25, 0], 0, 0, g);
  beam([lean, h - .4, 0], [-1.6, 0, D(-.6, .6)], .012, M.nD, g); mk(rbox(.18, .3, .18, .03), M.wood, [-1.6, .1, 0], 0, 0, g);
  k.lamp(g, [x, y - .2, 0], 12, LAMP, 1.15);
}
/** A wall of sandbags `n` long and `rows` high along local x, the top row stepped down at the ends. */
function sandbags(g: THREE.Object3D, D: Dice, n: number, rows = 3, bend = 0) {
  for (let r = 0; r < rows; r++) for (let i = 0; i < n - (r ? 1 : 0); i++) { if (r === rows - 1 && (i === 0 || i >= n - 2) && n > 4) continue; const x = (i - (n - 1) / 2 + (r % 2) * .5) * .74, z = bend * x * x * .04;
    mk(blob(.78, .3, .44), M.stSack, [x, .15 + r * .27, z + D(-.04, .04)], 0, [D(-.05, .05), D(-.15, .15) + bend * x * .08, D(-.06, .06)], g); }
}
/** A flood marker: a post with red bands and the metres, set in a heap of stones. */
function marker(g: THREE.Object3D, D: Dice, h = 2.4) {
  mk(slab(.3, h, .14, 1, .02), M.stFlood, [0, h / 2, 0], 0, [D(-.04, .04), 0, D(-.04, .04)], g);
  mk(lathe(hard([[.2, 0], [.18, .1], [0, .14]]), 6), M.stIron, [0, h + .05, 0], 0, 0, g);
  for (let i = 0; i < 5; i++) mk(rock(D), M.rockB, [D(-.5, .5), .08, D(-.4, .4)], [D(.25, .4), D(.15, .28), D(.25, .4)], [0, D(0, 3), 0], g);
}
/** Stores under a tarp: a stack of crates and drums with a soaked tarp over the top, roped down to stakes. */
function tarpStore(g: THREE.Object3D, D: Dice) {
  for (const [x, z, y] of [[-.7, -.6, .45], [.7, -.6, .45], [-.7, .6, .45], [.7, .6, .45], [0, 0, 1.3]] as P3[]) mk(rbox(1.3, .9, 1.1, .05), M.stCrate, [x, y, z], 0, [0, D(-.1, .1), 0], g);
  for (const z of [-1.7, -1.05]) mk(can(.36, 1.0), M.stYel, [1.8, .5, z], 0, 0, g);
  mk(blob(3.6, 2.4, 2.9), M.stTarp, [0, .55, 0], 0, [0, D(-.1, .1), 0], g);
  mk(blob(1.0, .3, 1.1), M.stTarp, [1.5, .1, 1.3], 0, [.2, .3, .1], g);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const tx = sx * 2.3, tz = sz * 1.9; beam([sx * 1.2, 1.55, sz * 1.0], [tx, .1, tz], .018, M.nD, g); mk(rbox(.08, .4, .08, .02), M.wood, [tx, .15, tz], 0, [sx * .3, 0, 0], g); }
}
/** A notice board under a little roof, with a poster or two pinned on it. */
function notice(g: THREE.Object3D, D: Dice, a: THREE.Material, b?: THREE.Material) {
  for (const sx of [-1.1, 1.1]) beam([sx, 0, 0], [sx, 3.1, 0], .08, M.wood, g);
  mk(slab(2.6, 1.9, .08, 1.2, .02), M.wood, [0, 1.95, -.02], 0, 0, g); mk(slab(2.9, .08, .8, 1, .02), M.stIron, [0, 3.12, .2], 0, [-.35, 0, 0], g);
  mk(plate(rrect(1.3, 1.3, .02, 1), .03, 0), a, [b ? -.55 : 0, 1.95, .04], 0, [0, 0, D(-.06, .06)], g); if (b) mk(plate(rrect(1.0, 1.0, .02, 1), .03, 0), b, [.75, 1.9, .045], 0, [0, 0, D(-.08, .08)], g);
}
/** A board on two posts. */
function sign(g: THREE.Object3D, mat: THREE.Material, D: Dice, h = 1.4, w = 1.6) {
  for (const sx of [-1, 1]) beam([sx * w * .42, 0, 0], [sx * w * .4, h + .45, 0], .055, M.wood, g);
  mk(plate(rrect(w, w / 2.3, .04), .07, .02), mat, [0, h + .05, .07], 0, [0, 0, D(-.06, .06)], g);
}

// Where the channel runs: across the road at `s0`, given in road metres (along, across), straight for 32 m either side of the road.
const chanPts = (s0: number, side: number): [number, number][] => [[s0 + 9 * side, -110], [s0 + 3 * side, -64], [s0, -34], [s0, 34], [s0 - 4 * side, 70], [s0 + 6 * side, 112]];

defineArt('storm', {
  mark: (k, at) => {
    // The bridge stands beside the ford, on the first free stretch of the channel near the middle of the road.
    const D = k.D, L = ROAD.len, ang = Math.atan2(ROAD.dz, ROAD.dx), s00 = L * .5;
    let pick: { s: number; off: number } | null = null;
    for (const ds of [0, 8, -8, 16, -16, 24, -24, 32, -32, 40, -40]) { for (const off of [16, -16, 19, -19, 23, -23, 28, -28, 34, -34]) { const s = s00 + ds; if ([-13, -8, -4, 0, 4, 8, 13].every(x => { const [px, pz] = roadPt(s + x, off); return k.open(px, pz, 2.2, { road: true }); })) { pick = { s, off }; break; } } if (pick) break; }
    const s0 = pick ? pick.s : s00, off = pick ? pick.off : 17, side = off > 0 ? 1 : -1;
    // the channel, into the ground's shader
    const gu = (M.ground as THREE.ShaderMaterial).uniforms, pts = chanPts(s0, side).map(([s, o]) => roadPt(s, o));
    for (let i = 0; i < pts.length - 1; i++) gu.uChans.value[i].set(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]); gu.uChanN.value = pts.length - 1;
    if (!pick) return;
    const [bx, bz] = roadPt(s0, off); MAP.mark = [bx, bz];
    for (const x of [-13, -8, -4, 0, 4, 8, 13]) { const [px, pz] = roadPt(s0 + x, off); k.keep(px, pz, 2.8); }
    k.put(bx, bz, -ang, 0, g => {
      // the abutments: banks of rock either side of the channel, with timber cribbing
      for (const sx of [-1, 1]) { const ax = sx * 10.2; mk(crag(3.4, 4.6, 3.2, 9, () => D(), 3), M.rockB, [ax, 1.1, 0], [1, 1, .85], [0, D(0, 3), 0], g);
        for (let i = 0; i < 4; i++) mk(slab(.36, .36, 4.2, 1, .03), M.wood, [ax - sx * 2.4, .3 + i * .55, 0], 0, [0, (i % 2) * H2 * .0, 0], g);
        for (let i = 0; i < 3; i++) mk(rock(D), M.rockB, [ax + D(-2.5, 2.5), .3, D(-3, 3)], [D(.8, 1.6), D(.5, 1), D(.8, 1.6)], [0, D(0, 3), 0], g); }
      // the near span still stands: two iron girders, a deck of planks, a rail on one side and a snapped one on the other
      const deckY = 2.6;
      for (const sz of [-1.15, 1.15]) mk(rbox(10.5, .55, .26, .05), M.stIron, [-5.6, deckY - .35, sz], 0, 0, g);
      for (let i = 0; i < 18; i++) mk(slab(.5, .1, 2.8, 1, .02), M.wood, [-10.4 + i * .56, deckY + .02, D(-.06, .06)], 0, [D(-.03, .03), D(-.04, .04), 0], g);
      for (let i = 0; i < 6; i++) { const x = -10.2 + i * 1.9; beam([x, deckY, 1.3], [x, deckY + 1.1, 1.3], .05, M.wood, g); if (i < 4) beam([x, deckY + 1.05, -1.3], [x, deckY, -1.3], .05, M.wood, g); }
      beam([-10.2, deckY + 1.05, 1.3], [-.7, deckY + 1.08, 1.3], .045, M.wood, g); beam([-10.2, deckY + 1.0, -1.3], [-4.5, deckY + 1.02, -1.3], .045, M.wood, g); beam([-4.5, deckY + 1.02, -1.3], [-3.8, deckY + .6, -1.6], .04, M.wood, g);
      // the broken middle: a pier snapped off in the water, girders torn and bent down into it
      mk(crag(1.2, 1.6, 2.2, 8, () => D(), 3), M.rockB, [0, .4, 0], 0, [.1, D(0, 3), .12], g);
      for (const sz of [-1.15, 1.15]) mk(tube([[-.4, deckY - .35, sz], [.6, deckY - .9, sz * 1.1], [1.6, 1.0, sz * 1.25]], .14, 8), M.stIron, 0, 0, 0, g);
      // the far span dropped into the channel: its near end in the water, its far end still on the bank
      { const sp = new THREE.Group(); sp.position.set(8.4, deckY - .1, .4); sp.rotation.set(.12, .06, -.36); g.add(sp);
        for (const sz of [-1.15, 1.15]) mk(rbox(8.4, .5, .26, .05), M.stIron, [-4.2, -.35, sz], 0, 0, sp);
        for (let i = 0; i < 13; i++) if (i !== 4 && i !== 9) mk(slab(.5, .1, 2.8, 1, .02), M.wood, [-.5 - i * .62, .02, D(-.2, .2)], 0, [D(-.08, .08), D(-.25, .25), D(-.05, .05)], sp);
        for (let i = 0; i < 3; i++) beam([-1 - i * 2.4, 0, 1.3], [-1.2 - i * 2.4, 1.05, 1.3 + D(-.2, .2)], .05, M.wood, sp); }
      // planks and a snapped post caught in the water and on the banks
      for (let i = 0; i < 7; i++) mk(slab(.5, .1, D(1.4, 2.8), 1, .02), M.wood, [D(-4, 5), .08, D(-6, 6)], 0, [D(-.2, .2), D(0, 3), D(-.1, .1)], g);
      // the sign at the end of the standing span, the lamp at its foot, a flood marker by the pier
      { const s = new THREE.Group(); s.position.set(-1.2, deckY, 0); s.rotation.y = -H2; g.add(s); for (const sx of [-1, 1]) beam([sx * .9, 0, 0], [sx * .9, 1.6, 0], .05, M.wood, s); mk(plate(rrect(2.2, .92, .04), .07, .02), M.stOut, [0, 1.3, .06], 0, [0, 0, .06], s); }
      { const l = new THREE.Group(); l.position.set(-12.8, 0, 2.2); g.add(l); lampPole(l, k, D, 5.6); }
      { const l = new THREE.Group(); l.position.set(12.6, 0, -2.4); l.rotation.y = Math.PI; g.add(l); lampPole(l, k, D, 5.2); }
      { const f = new THREE.Group(); f.position.set(1.6, 0, -2.6); g.add(f); marker(f, D, 3.2); }
      for (const sx of [-1, 1]) { const b = new THREE.Group(); b.position.set(sx * 7.2, 0, sx * 3.6); b.rotation.y = H2; g.add(b); sandbags(b, D, 6, 3, .4); }
    });
  },
  dress: k => {
    const D = k.D, ang = Math.atan2(ROAD.dz, ROAD.dx), K = MAP.k || 1, L = ROAD.len, mk0 = MAP.mark;
    // storm lamps on poles along the road, swapping sides, and a ford board where the water crosses it
    { let n = 0; for (let s = 16; s < L - 8; s += 26) { const side = n % 2 ? 1 : -1, [x, z] = roadPt(s, side * 6.6); if (!k.open(x, z, 1, { road: true })) continue; n++; k.put(x, z, -ang + (side > 0 ? Math.PI : 0) + H2, 1.6, g => lampPole(g, k, D, D(4.8, 5.8))); } }
    if (mk0) for (const side of [-1, 1]) { const s0 = L * .5; for (const ds of [-12, 12]) { const [x, z] = roadPt(s0 + ds, side * 6.2), t = roadPt(s0 + ds * 3, 0); if (k.open(x, z, 1, { road: true })) { k.put(x, z, face(x, z, t[0], t[1]), 1, g => sign(g, M.stFord, D, 1.3, 1.5)); break; } } }
    // flood markers along the road's edge and out on the low ground
    { let n = 0; for (let i = 0; i < 80 && n < Math.round(10 * K); i++) { let x: number, z: number; if (i % 2) { [x, z] = roadPt(D(10, L - 6), (D() < .5 ? -1 : 1) * D(5.6, 7)); } else { x = D(-160, 160) * K + MAP.out[0] / 2; z = D(-130, 130) * K + MAP.out[1] / 2; }
      if (!k.open(x, z, .7, { road: true })) continue; n++; k.put(x, z, D(0, 6.28), .7, g => marker(g, D, D(2.2, 3.2))); } }
    // sandbag walls round the yards and the outpost, facing out, and along the road where it dips
    { let n = 0; for (let i = 0; i < 120 && n < Math.round(9 * K); i++) { const far = i % 3 === 0, a = D(0, 6.28), d = far ? D(55, 150) * K : D(38, 46), x = Math.cos(a) * d, z = Math.sin(a) * d; if (!k.open(x, z, 2.6, { base: true })) continue; n++;
      k.put(x, z, -a + H2 + D(-.3, .3), 2.6, g => sandbags(g, D, 5 + Math.floor(D(0, 4)), D() < .5 ? 3 : 2, D(-.6, .6))); } }
    // stores under tarps out by the yard
    { let n = 0; for (let i = 0; i < 60 && n < 4; i++) { const a = D(0, 6.28), d = D(40, 60), x = Math.cos(a) * d, z = Math.sin(a) * d; if (!k.open(x, z, 3, { base: true })) continue; n++; k.put(x, z, D(0, 6.28), 3, g => tarpStore(g, D)); } }
    // notice boards facing the road
    { let n = 0; for (let s = 24; s < L - 16 && n < 4; s += D(20, 34)) { const off = (n % 2 ? 1 : -1) * D(9.5, 11.5), [x, z] = roadPt(s, off), [tx, tz] = roadPt(s - 10, 0); if (!k.open(x, z, 1.8)) continue; n++;
      k.put(x, z, face(x, z, tx, tz) + D(-.2, .2), 1.8, g => notice(g, D, n % 2 ? M.stPost1 : M.stPost2, n % 3 ? M.stPost2 : undefined)); } }
  },
});

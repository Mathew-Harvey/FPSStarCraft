// Switchback in its own look (theme.ts 'storm'): a canyon in a storm. Wet slate, teal grey, dark red rock, yellow lamps, white lightning.
// A flood channel runs across the road (painted into the ground, theme-art.ts sets where), and the old bridge beside the ford has gone with it.
// Props: flood markers, sandbag walls, stores under tarps, storm lamps on poles, notices. Landmark: the broken bridge over the flood channel.
// None of it is solid or a target.
import * as THREE from 'three';
import { M, mk, beam } from './gfx';
import { MAP, ROAD, roadPt } from './data';
import { lathe, hard, rbox, slab, crag, boulder, plate, rrect, blob, nub, tube, ring } from './sculpt';
import { defineArt, paintLater, paper, board, scrawl, pen, tone, nicks, INK, R, paint, type Kit, type Dice } from './theme-kit';
import { h as groundH } from './terrain';
import { skin } from './skins';
type P3 = [number, number, number];
const H2 = Math.PI / 2, LAMP: P3 = [1, .78, .4];

paintLater(S => {
  const teal = '#4f6f72', slate = '#3d4650', cream = '#e6e0c8', yel = '#e3b43a', red = '#b23a2a';
  // dressed stone, wet: big blocks in courses, dark in the joints, green-black where the water runs
  S('stStone', paint('#4c5258', (g, s) => { for (let r = 0; r < 4; r++) { const y = r * s / 4; pen(g, [[0, y], [s, y + R(-4, 4)]], 8, '#1c2024', .15); for (let c = 0; c < 3; c++) { const x = (c + (r % 2) * .5) * s / 3; pen(g, [[x, y], [x + R(-4, 4), y + s / 4]], 7, '#1c2024', .15); g.fillStyle = `rgba(${R(0, 1) < .5 ? '120,60,50' : '160,170,175'},${R(.08, .2)})`; g.fillRect(x + 8, y + 8, s / 3 - 16, s / 4 - 16); } }
    for (let i = 0; i < 8; i++) { const x = R(0, s); const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, 'rgba(20,40,36,.5)'); gr.addColorStop(1, 'rgba(20,40,36,0)'); g.fillStyle = gr; g.fillRect(x, 0, R(10, 40), s); } nicks(g, s, 14, '#9aa6ac', 50, 4); }));
  S('stFoam', paint('#dfe8ea', (g, s) => { for (let i = 0; i < 20; i++) { g.fillStyle = `rgba(150,170,175,${R(.2, .5)})`; g.beginPath(); g.arc(R(0, s), R(0, s), R(10, 40), 0, 7); g.fill(); } }), { emis: .25, hatch: .3 });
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
    mk(nub(.78, .3, .44), M.stSack, [x, .15 + r * .27, z + D(-.04, .04)], 0, [D(-.05, .05), D(-.15, .15) + bend * x * .08, D(-.06, .06)], g); }
}
/** A flood marker: a post with red bands and the metres, set in a heap of stones. */
function marker(g: THREE.Object3D, D: Dice, h = 2.4) {
  mk(rbox(.3, h, .14, .02), M.stFlood, [0, h / 2, 0], 0, [D(-.04, .04), 0, D(-.04, .04)], g);
  mk(lathe(hard([[.2, 0], [.18, .1], [0, .14]]), 6), M.stIron, [0, h + .05, 0], 0, 0, g);
  for (let i = 0; i < 2; i++) mk(rock(D), M.rockB, [D(-.5, .5), .08, D(-.4, .4)], [D(.25, .4), D(.15, .28), D(.25, .4)], [0, D(0, 3), 0], g);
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
/** Where the bridge's footprint is tested, along the road from its middle. */
const SPAN = [-18, -13, -7, 0, 7, 13, 18];
/** The old road bridge, built to carry a hauler: two abutments and two piers of dressed stone nine metres high, the near span still standing
 *  with its rails and lamps, the far span fallen into the channel with the water breaking round it, chains hanging off the break, a cart gone
 *  over with it. Built in its own frame: x along the road, the channel across x = 0. */
function bridge(g: THREE.Group, k: Kit, D: Dice) {
  const top = 9;
  const pier = (x: number, h: number, w: number, broken = false) => {
    mk(slab(w, h, 7, 2.2, .12), M.stStone, [x, h / 2, 0], 0, [0, D(-.02, .02), 0], g);
    mk(slab(w + .6, .6, 7.6, 2, .08), M.stStone, [x, .3, 0], 0, 0, g);
    for (const sz of [-1, 1]) mk(lathe(hard([[0, 0], [w * .52, 0], [0, h * .85]]), 3), M.stStone, [x, 0, sz * 3.6], [1, 1, .9], [0, sz > 0 ? 0 : Math.PI, 0], g);   // cutwaters
    if (broken) for (let i = 0; i < 5; i++) mk(boulder(() => D()), M.stStone, [x + D(-1, 1), h + D(-.2, .4), D(-3, 3)], [D(.6, 1.2), D(.4, .8), D(.6, 1.2)], [D(0, 3), D(0, 3), 0], g);
    else mk(slab(w + .5, .5, 7.4, 2, .06), M.stStone, [x, h + .25, 0], 0, 0, g);
  };
  pier(-17, top, 4.6); pier(-6, top, 2.8); pier(6, 4.2, 2.8, true); pier(17, top, 4.6);
  // the standing span: two iron girders, a plank deck wide enough for a hauler, rails, lamp posts at both ends
  for (const sz of [-2.7, 2.7]) mk(rbox(12.6, .9, .4, .06), M.stIron, [-11.5, top + .1, sz], 0, 0, g);
  for (let i = 0; i < 22; i++) mk(rbox(.55, .14, 6.2, .02), M.wood, [-17.3 + i * .56, top + .62, D(-.05, .05)], 0, [0, D(-.03, .03), 0], g);
  for (let i = 0; i < 7; i++) { const x = -17 + i * 1.9; for (const sz of [-3, 3]) beam([x, top + .6, sz], [x, top + 1.8, sz], .07, M.stIron, g); }
  for (const sz of [-3, 3]) beam([-17, top + 1.75, sz], [-5.8, top + 1.75, sz], .06, M.stIron, g);
  for (const x of [-17.6, -6.4]) { const l = new THREE.Group(); l.position.set(x, top + .6, 3.1); l.rotation.y = -H2; g.add(l); lampPole(l, k, D, 3.6); }
  { const s = new THREE.Group(); s.position.set(-6.2, top + .6, 0); s.rotation.y = -H2; g.add(s); for (const sx of [-1.6, 1.6]) beam([sx, 0, 0], [sx, 2.1, 0], .07, M.wood, s); mk(plate(rrect(3.6, 1.5, .05), .08, .02), M.stOut, [0, 1.7, .06], 0, [0, 0, .05], s); }
  // chains hanging off the break, a girder torn and bent down
  for (const sz of [-2.4, 0, 2.4]) { const n = 6 + Math.floor(D(0, 5)); for (let i = 0; i < n; i++) mk(ring(.16, .045, 1, 6), M.stIron, [-5.3 + D(-.05, .05), top - .2 - i * .34, sz], 0, [0, i % 2 ? H2 : 0, 0], g); }
  mk(tube([[-5.2, top + .1, 2.7], [-4.2, top - 1.5, 3], [-3.6, top - 4, 3.3]], .2, 8), M.stIron, 0, 0, 0, g);
  // the fallen span: its near end down in the water, its far end still up on the far abutment
  { const sp = new THREE.Group(); sp.position.set(15, top + .3, -.4); sp.rotation.set(.06, .05, -Math.atan2(top - .8, 13.6)); g.add(sp);
    for (const sz of [-2.7, 2.7]) mk(rbox(16, .9, .4, .06), M.stIron, [-8, -.4, sz], 0, 0, sp);
    for (let i = 0; i < 26; i++) if (i % 7 !== 3) mk(rbox(.55, .14, 6.2, .02), M.wood, [-.4 - i * .6, .1, D(-.3, .3)], 0, [D(-.08, .08), D(-.2, .2), D(-.04, .04)], sp);
    for (let i = 0; i < 4; i++) beam([-2 - i * 3.6, 0, 3], [-2.3 - i * 3.6, 1.2, 3 + D(-.4, .4)], .07, M.stIron, sp); }
  // the water breaking round the fallen end and the broken pier
  for (let i = 0; i < 16; i++) { const a = D(0, 6.28), r = D(1, 4.2), cx = i % 2 ? 1.2 : 6; mk(nub(D(.8, 1.8), D(.12, .3), D(.5, 1.1)), M.stFoam, [cx + Math.cos(a) * r, .1, Math.sin(a) * r * 1.3], 0, [0, D(0, 3), 0], g); }
  // a cart that went over with the span, and planks caught on the banks
  { const c = new THREE.Group(); c.position.set(.6, .2, 1.2); c.rotation.set(.35, .6, .5); g.add(c); mk(rbox(3.6, 1.5, 2.2, .08), M.stYel, [0, .75, 0], 0, 0, c); mk(rbox(3, .2, 1.8, .04), M.wood, [0, 1.45, 0], 0, 0, c); for (const [x, z] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) mk(can(.45, .25), M.nD, [x, 0, z], 0, [H2, 0, 0], c); }
  // a lamp on the near bank, low over the water, so the channel carries its light
  { const l = new THREE.Group(); l.position.set(-3.2, 0, 4.4); l.rotation.y = H2; g.add(l); lampPole(l, k, D, 3.4); k.lamp(l, [1.25, 1.6, 0], 10, [1, .78, .5], 1.4); }
  for (let i = 0; i < 9; i++) mk(rbox(.55, .14, D(1.8, 4), .02), M.wood, [D(-4, 9), .1, D(-7, 7)], 0, [D(-.2, .2), D(0, 3), D(-.1, .1)], g);
  { const f = new THREE.Group(); f.position.set(-3.6, 0, -4.2); g.add(f); marker(f, D, 3.6); }
  for (const sx of [-1, 1]) { const b = new THREE.Group(); b.position.set(sx * 21, 0, sx * 4.5); b.rotation.y = H2; g.add(b); sandbags(b, D, 7, 3, .4); }
  { const l = new THREE.Group(); l.position.set(20.5, 0, -4.4); l.rotation.y = Math.PI; g.add(l); lampPole(l, k, D, 5.4); }
}
/** Water falling off a ledge: a ribbon of streaks running down, and spray at the foot. Its own little shader: the streaks run with the clock. */
const FALLU = { uT: { value: 0 } };
let fallMat: THREE.ShaderMaterial | null = null;
function fall(g: THREE.Group, h: number, D: Dice) {
  if (!fallMat) fallMat = new THREE.ShaderMaterial({ uniforms: FALLU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; uniform float uT; varying vec2 vU; float hh(float n){ return fract(sin(n*12.9898)*43758.5453); }
      void main(){ float x=vU.x*6., c=floor(x), s=fract(vU.y*1.6+uT*(1.1+hh(c))+hh(c+3.)), st=smoothstep(.35,.9,s)*(1.-smoothstep(.05,.4,abs(fract(x)-.5)));
        float edge=smoothstep(0.,.18,vU.x)*smoothstep(1.,.82,vU.x)*smoothstep(0.,.05,1.-vU.y); gl_FragColor=vec4(mix(vec3(.42,.52,.56),vec3(.9,.95,1.),st),(.3+.55*st)*edge); }` });
  const w = D(1.4, 2.6), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 1, 1), fallMat); m.position.set(0, h / 2, -.7); g.add(m);
  const sp = new THREE.Group(); g.add(sp); for (let i = 0; i < 6; i++) mk(nub(D(.6, 1.2), D(.3, .7), D(.6, 1.2)), M.stFoam, [D(-w * .6, w * .6), .2, D(-.6, .6)], 0, 0, sp);
  return (t: number) => { FALLU.uT.value = t; const q = 1 + Math.sin(t * 7 + w * 9) * .12; sp.scale.set(q, 1 + Math.sin(t * 5.3 + w) * .25, q); };
}
const chanPts = (s0: number, side: number): [number, number][] => [[s0 + 9 * side, -110], [s0 + 3 * side, -64], [s0, -34], [s0, 34], [s0 - 4 * side, 70], [s0 + 6 * side, 112]];

defineArt('storm', {
  mark: (k, at) => {
    // The bridge stands beside the ford, on the first free stretch of the channel near the middle of the road.
    const D = k.D, L = ROAD.len, ang = Math.atan2(ROAD.dz, ROAD.dx), s00 = L * .5;
    let pick: { s: number; off: number } | null = null;
    // the piers and abutments need clear ground (the abutments may stand into a bank, and on a second pass the piers too); the deck runs high
    // over whatever is under it
    const PIERS: [number, number][] = [[-17, 3.4], [-6, 2.4], [6, 2.4], [17, 3.4]];
    for (const q of [1, .75]) { for (const ds of [0, 6, -6, 12, -12, 18, -18, 24, -24, 32, -32, 40, -40, 48, -48]) { for (const off of [14, -14, 17, -17, 20, -20, 24, -24, 29, -29, 35, -35]) { const s = s00 + ds; if (PIERS.every(([x, r]) => { const [px, pz] = roadPt(s + x, off); return k.open(px, pz, r * q, { road: true, high: Math.abs(x) > 10 || q < 1 }); })) { pick = { s, off }; break; } } if (pick) break; } if (pick) break; }
    const s0 = pick ? pick.s : s00, off = pick ? pick.off : 17, side = off > 0 ? 1 : -1;
    // the channel, into the ground's shader
    const gu = (M.ground as THREE.ShaderMaterial).uniforms, pts = chanPts(s0, side).map(([s, o]) => roadPt(s, o));
    for (let i = 0; i < pts.length - 1; i++) gu.uChans.value[i].set(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]); gu.uChanN.value = pts.length - 1;
    if (!pick) return;
    const [bx, bz] = roadPt(s0, off); MAP.mark = [bx, bz];
    for (const x of SPAN) { const [px, pz] = roadPt(s0 + x, off); k.keep(px, pz, 4); }
    k.put(bx, bz, -ang, 0, g => bridge(g, k, D));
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
    // water off the ledges: wherever high ground drops straight to the floor, a few falls
    { let n = 0; for (let i = 0; i < 900 && n < 7; i++) { const x = D(-170, 170) * K + MAP.out[0] / 2, z = D(-140, 140) * K + MAP.out[1] / 2, h = groundH(x, z); if (h < 3) continue;
      for (let j = 0; j < 8; j++) { const a = j * .785 + D(-.2, .2), fx = x + Math.cos(a) * 4.5, fz = z + Math.sin(a) * 4.5; if (groundH(fx, fz) > .4 || groundH(x + Math.cos(a) * 1.6, z + Math.sin(a) * 1.6) < h - .8) continue;
        if (!k.open(fx, fz, 1.6, { high: true })) continue; n++; k.moving(fx, fz, Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI, 1.8, g => fall(g, h + .3, D)); break; } } }
    // where players spend their time: sandbags along the road, flood markers and crates by the yards, sandbagged ore fields
    k.around('road', Math.round(5 * K), 2.4, g => sandbags(g, D, 4 + Math.floor(D(0, 3)), 2, D(-.4, .4)));
    k.around('road', Math.round(8 * K), .7, g => marker(g, D, D(2, 3)));
    k.around('yard', Math.round(8 * K), 1.6, (g, i) => { for (let j = 0; j < 2 + (i % 2); j++) mk(rbox(1.2, .9, 1, .05), M.stCrate, [D(-.9, .9), .45 + (j === 2 ? .9 : 0), D(-.9, .9)], 0, [0, D(0, 3), 0], g); mk(can(.36, 1), M.stYel, [1.3, .5, .4], 0, 0, g); });
    k.around('site', Math.round(8 * K), 2.4, g => sandbags(g, D, 5, 2, .5));
    // notice boards facing the road
    { let n = 0; for (let s = 24; s < L - 16 && n < 4; s += D(20, 34)) { const off = (n % 2 ? 1 : -1) * D(9.5, 11.5), [x, z] = roadPt(s, off), [tx, tz] = roadPt(s - 10, 0); if (!k.open(x, z, 1.8)) continue; n++;
      k.put(x, z, face(x, z, tx, tz) + D(-.2, .2), 1.8, g => notice(g, D, n % 2 ? M.stPost1 : M.stPost2, n % 3 ? M.stPost2 : undefined)); } }
  },
});

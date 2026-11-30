// The Slagworks in its own look (theme.ts 'slag'): a dead Charter smelter on black basalt at dusk. The ground nobody walks on (MapDef.bars) is
// lava, slow and bright in channels cut through the basalt (painted by the ground, which this file tells where they run), crossed by iron
// bridges where the gaps are narrow and by slag causeways where they are wide, the lava going under the causeway through iron culverts. The plain
// map's spires are chimney stacks, its buttes slag heaps with the last heat still in their cracks, its boulders lumps of slag; crane gantries
// straddle the channels, pipe runs follow the banks, ladle cars stand on rails in the yards by the ore, and the Charter's grey boards still say
// what nobody does here now. Landmark: the cold blast furnace in the middle, blue grey plate run with rust, its tap hole a dead black mouth, and its hot blast stoves
// across the road from it (both solid, models.ts). None of the dressing is solid or a target.
import * as THREE from 'three';
import { M, G, mk, beam, SHARED, L_FX, setLayer } from './gfx';
import { MAP, ROAD, roadPt } from './data';
import { lathe, hard, rbox, slab, crag, boulder, plate, rrect, blob, tube, ring, nub, shard } from './sculpt';
import { defineArt, paintLater, paper, board, scrawl, pen, tone, nicks, hatch, INK, R, paint, type Kit, type Dice } from './theme-kit';
import { TER, keepZones, h as groundH, type Bar } from './terrain';
import { skin } from './skins';
type P3 = [number, number, number];
const H2 = Math.PI / 2, LAMP: P3 = [1, .7, .38], HOT: P3 = [1, .45, .14];

paintLater(S => {
  const grey = '#7c8288', cream = '#e4e0d4', red = '#b8382a', yel = '#d9a93a';
  // the furnace's plate: cold blue grey iron in riveted courses, rust bleeding down from every seam in long streaks
  S('slShell', skin('#56606a', { kind: 'band', wear: 1.5, metal: '#9aa4ae', rivets: 8, hatch: 4, post: (g, s) => { for (let i = 0; i < 14; i++) { const x = R(0, s), y0 = R(0, s * .6), gr = g.createLinearGradient(0, y0, 0, y0 + R(s * .2, s * .5)); gr.addColorStop(0, 'rgba(126,60,28,.55)'); gr.addColorStop(1, 'rgba(126,60,28,0)'); g.fillStyle = gr; g.fillRect(x, y0, R(3, 12), s * .5); }
    for (let r = 0; r < 4; r++) { const y = (r + .5) * s / 4; pen(g, [[0, y], [s, y]], 5, '#1e2226', .3); for (let c = 0; c < 16; c++) { g.fillStyle = '#2a3036'; g.beginPath(); g.arc((c + .5) * s / 16, y - 7, 3.2, 0, 7); g.fill(); g.fillStyle = '#a8b0b8'; g.beginPath(); g.arc((c + .5) * s / 16 - 1, y - 8, 1.3, 0, 7); g.fill(); } } } }));
  S('slIron', skin('#3c4248', { kind: 'band', wear: 1.4, metal: '#8a929a' }));
  S('slRust', skin('#6a3a24', { kind: 'box', wear: 1.6, metal: '#a07050', hatch: 4 }));
  S('slGrey', skin(grey, { kind: 'band', wear: 1.5, metal: '#5a5a58' }));
  S('slYel', skin(yel, { kind: 'band', wear: 1.8, metal: '#5a5048' }));
  S('slPipe', skin('#4e555c', { kind: 'band', wear: 1.3, metal: '#9098a0', hatch: 2, post: (g, s) => { for (let i = 0; i < 6; i++) { const x = R(0, s), gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, 'rgba(120,58,28,.4)'); gr.addColorStop(1, 'rgba(120,58,28,0)'); g.fillStyle = gr; g.fillRect(x, 0, R(4, 14), s); } } }));
  // firebrick: courses of dark red brick, soot over the top, white salts in the joints
  S('slBrick', paint('#4a3632', (g, s) => { for (let r = 0; r < 12; r++) { const y = r * s / 12; pen(g, [[0, y], [s, y + R(-2, 2)]], 4, '#2a1612', .1); for (let c = 0; c < 6; c++) { const x = (c + (r % 2) * .5) * s / 6; pen(g, [[x, y], [x, y + s / 12]], 3.5, '#2a1612', .1); g.fillStyle = `rgba(${R(0, 1) < .5 ? '110,76,64' : '30,24,24'},${R(.1, .3)})`; g.fillRect(x + 3, y + 3, s / 6 - 6, s / 12 - 6); } }
    const gr = g.createLinearGradient(0, 0, 0, s * .6); gr.addColorStop(0, 'rgba(16,12,12,.85)'); gr.addColorStop(1, 'rgba(16,12,12,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s * .6); nicks(g, s, 18, '#c8b8a8', 30, 3); }, { blot: 20 }));
  // the tap hole: a dead black mouth, its door cold iron, cracked grey, a crust of old slag down the front
  S('slDoor', paint('#16181a', (g, s) => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.strokeStyle = '#30363c'; g.lineWidth = 6; g.strokeRect(i * s / 4 + 6, j * s / 4 + 6, s / 4 - 12, s / 4 - 12); }
    const crack = (x: number, y: number, a: number, l: number, w: number) => { const pts: number[][] = [[x, y]]; for (let i = 0; i < 6; i++) { a += R(-.6, .6); x += Math.cos(a) * l / 6; y += Math.sin(a) * l / 6; pts.push([x, y]); } pen(g, pts, w * 1.4, '#050607', .5); pen(g, pts, w * .5, '#5a6268', .4); if (l > 60) crack(x, y, a + R(-1, 1), l * .5, w * .7); };
    for (let i = 0; i < 6; i++) crack(s * R(.3, .7), s * R(.3, .7), R(0, 6.28), R(90, 200), R(3, 6));
    for (let i = 0; i < 12; i++) { g.fillStyle = '#4a4440'; g.beginPath(); g.arc(R(0, s), R(0, s), 8, 0, 7); g.fill(); }
    for (let i = 0; i < 5; i++) { const x = R(.2, .8) * s, gr = g.createLinearGradient(0, s * .5, 0, s); gr.addColorStop(0, 'rgba(110,54,26,0)'); gr.addColorStop(1, 'rgba(110,54,26,.6)'); g.fillStyle = gr; g.fillRect(x, s * .5, R(6, 16), s * .5); }
  }, { blot: 0 }), { hatch: .6 });
  // the Charter's stencil on the furnace's plate, faded nearly to nothing and run with rust
  S('slStencil', paint('#56606a', (g, s) => { g.globalAlpha = .3; scrawl(g, 'CHARTER', s * .5, s * .36, s * .22, '#c8ccc8', .16, 1, s * .9); scrawl(g, 'FURNACE No 4', s * .5, s * .7, s * .14, '#c8ccc8', .16, 1, s * .8); g.globalAlpha = 1;
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(86,96,106,.8)'; g.fillRect(R(0, s), R(0, s), R(6, 40), R(3, 10)); }
    for (let i = 0; i < 8; i++) { const x = R(0, s), gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, 'rgba(126,60,28,.5)'); gr.addColorStop(1, 'rgba(126,60,28,0)'); g.fillStyle = gr; g.fillRect(x, R(0, s * .4), R(3, 10), s); } }, { blot: 10 }), { hatch: .6 });
  S('slMolten', paint('#ff8a2a', (g, s) => { for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(255,${R(200, 250)},${R(90, 160)},${R(.3, .6)})`; g.beginPath(); g.arc(R(0, s), R(0, s), R(6, 30), 0, 7); g.fill(); } for (let i = 0; i < 16; i++) { pen(g, [[R(0, s), R(0, s)], [R(0, s), R(0, s)]], R(4, 10), '#8a2a10', .5); } }, { blot: 0 }), { emis: 1, hatch: .1, fog: .0016 });
  // slag: black glass, dull and pitted, a few veins still orange inside
  S('slSlag', paint('#2a2426', (g, s) => {
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${R(0, 1) < .5 ? '10,8,10' : '80,70,72'},${R(.2, .5)})`; g.beginPath(); g.arc(R(0, s), R(0, s), R(6, 30), 0, 7); g.fill(); }
    for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(R(0, s), R(0, s), R(2, 5), 0, 7); g.fill(); }
    for (let i = 0; i < 5; i++) { let x = R(0, s), y = R(0, s), a = R(0, 6.28); const pts: number[][] = [[x, y]]; for (let j = 0; j < 7; j++) { a += R(-.7, .7); x += Math.cos(a) * 18; y += Math.sin(a) * 18; pts.push([x, y]); } g.globalAlpha = .55; pen(g, pts, 7, '#c0400e', .4); g.globalAlpha = 1; pen(g, pts, 2.4, '#ffa040', .5); }
    nicks(g, s, 14, '#8a8288', 40, 3); hatch(g, s * .1, s * .7, s * .3, -1, 6, s * .05, s * .01);
  }, { blot: 30 }), { hatch: .9 });
  S('slHeap', paint('#262022', (g, s) => {
    for (let i = 0; i < 50; i++) { g.fillStyle = `rgba(${R(0, 1) < .5 ? '8,6,8' : '90,78,76'},${R(.2, .5)})`; g.beginPath(); g.arc(R(0, s), R(0, s), R(4, 22), 0, 7); g.fill(); }
    for (let i = 0; i < 9; i++) { let x = R(0, s), y = R(0, s), a = R(0, 6.28); const pts: number[][] = [[x, y]]; for (let j = 0; j < 8; j++) { a += R(-.6, .6); x += Math.cos(a) * 22; y += Math.sin(a) * 22; pts.push([x, y]); } g.globalAlpha = .6; pen(g, pts, 9, '#b0360c', .4); g.globalAlpha = 1; pen(g, pts, 3, '#ffb050', .5); }
    for (let i = 0; i < 4; i++) { const y = R(.1, .9) * s; pen(g, [[0, y], [s, y + R(-20, 20)]], 4, '#4a4040', .3); }
  }, { blot: 30 }), { emis: .05, hatch: .8 });
  // the Charter's boards and posters: grey, stencilled, lettered over by hand
  S('slSign1', board(2.6, (g, w, h) => { g.fillStyle = grey; g.fillRect(w * .04, h * .08, w * .92, h * .84); scrawl(g, 'CHARTER SMELTER', w * .5, h * .34, h * .26, cream, .17, 1, w * .84); scrawl(g, 'WORKS No 4', w * .5, h * .7, h * .22, yel, .17, 1, w * .6); }, '#3a3634'));
  S('slSign2', board(2.2, (g, w, h) => { g.fillStyle = red; g.fillRect(w * .04, h * .08, w * .92, h * .84); scrawl(g, 'MOLTEN METAL', w * .5, h * .36, h * .27, cream, .18, 1, w * .84); scrawl(g, 'KEEP BACK', w * .5, h * .72, h * .22, cream, .18, 1.2, w * .6); }, '#3a3634'));
  S('slBridge', board(2.4, (g, w, h) => { g.fillStyle = grey; g.fillRect(w * .04, h * .08, w * .92, h * .84); scrawl(g, 'BRIDGE', w * .3, h * .4, h * .3, INK, .17, 1); scrawl(g, '40 T', w * .74, h * .4, h * .32, red, .18, 1); scrawl(g, 'ONE LADLE AT A TIME', w * .5, h * .76, h * .14, INK, .15, 1.3, w * .84); }, '#3a3634'));
  S('slRails', board(2.2, (g, w, h) => { g.fillStyle = yel; g.fillRect(w * .04, h * .08, w * .92, h * .84); scrawl(g, 'LOOK BOTH WAYS', w * .5, h * .36, h * .24, INK, .17, 1, w * .84); scrawl(g, 'LADLES DO NOT STOP', w * .5, h * .72, h * .18, INK, .16, 1.3, w * .84); }, '#3a3634'));
  S('slPost1', paper('#cfd2d4', (g, s) => {
    g.fillStyle = grey; g.fillRect(0, s * .04, s, s * .2); scrawl(g, 'CHARTER', s * .5, s * .14, s * .12, cream, .18, 1, s * .8);
    // a stick worker under a ladle pouring, and the line he must not cross
    g.fillStyle = '#3a3634'; g.beginPath(); g.moveTo(s * .2, s * .32); g.lineTo(s * .52, s * .32); g.lineTo(s * .46, s * .5); g.lineTo(s * .26, s * .5); g.fill(); pen(g, [[s * .2, s * .32], [s * .52, s * .32], [s * .46, s * .5], [s * .26, s * .5], [s * .2, s * .32]], 4);
    g.fillStyle = '#ff8a2a'; g.beginPath(); g.moveTo(s * .48, s * .4); g.quadraticCurveTo(s * .6, s * .45, s * .58, s * .72); g.lineTo(s * .54, s * .72); g.quadraticCurveTo(s * .55, s * .5, s * .48, s * .44); g.fill();
    g.fillStyle = INK; g.beginPath(); g.arc(s * .78, s * .5, s * .03, 0, 7); g.fill(); pen(g, [[s * .78, s * .53], [s * .78, s * .64], [s * .74, s * .73]], 5); pen(g, [[s * .78, s * .64], [s * .82, s * .73]], 5);
    g.setLineDash([10, 8]); pen(g, [[s * .66, s * .3], [s * .66, s * .76]], 5, red); g.setLineDash([]);
    scrawl(g, 'STAND BEHIND THE LINE', s * .5, s * .83, s * .055, INK, .15, 1.2, s * .86); scrawl(g, 'THE LINE IS FOR YOU', s * .5, s * .91, s * .05, red, .15, 1.6, s * .7);
  }));
  S('slPost2', paper('#c9c6bc', (g, s) => {
    g.fillStyle = red; g.fillRect(0, 0, s, s * .26); scrawl(g, 'NOTICE', s * .5, s * .13, s * .13, cream, .18, 1, s * .8);
    scrawl(g, 'WORKS CLOSED', s * .5, s * .38, s * .09, INK, .16, 1.3, s * .84); scrawl(g, 'BY ORDER', s * .5, s * .5, s * .07, INK, .16, 1.3, s * .7);
    pen(g, [[s * .1, s * .6], [s * .9, s * .6]], 4); scrawl(g, 'the furnace was never let out', s * .5, s * .72, s * .055, '#7a2a1a', .2, 2, s * .86); scrawl(g, 'it is still hot', s * .5, s * .84, s * .06, '#7a2a1a', .2, 2.2, s * .6);
  }));
});

const can = (r: number, h: number, seg = 14) => lathe(hard([[0, -h / 2], [r - .02, -h / 2], [r, -h / 2 + .02], [r, h / 2 - .02], [r - .02, h / 2], [0, h / 2]]), seg);
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
/** A flood lamp on an iron pole, its head turned down over what it lights. */
function floodLamp(g: THREE.Object3D, k: Kit, h = 7) {
  beam([0, 0, 0], [0, h, 0], .16, M.slIron, g); beam([0, h - .2, 0], [1.3, h + .05, 0], .08, M.slIron, g); mk(rbox(.6, .6, .6, .04), M.slIron, [0, .3, 0], 0, 0, g);
  mk(rbox(.7, .3, .5, .05), M.slGrey, [1.45, h - .1, 0], 0, [0, 0, -.25], g); mk(rbox(.56, .06, .38, .02), M.visG, [1.47, h - .27, 0], 0, [0, 0, -.25], g); beam([1.3, h + .05, 0], [1.4, h + .05, 0], .05, M.slIron, g);
  k.lamp(g, [1.5, h - .8, 0], 16, LAMP, 1.15);
}
/** A sign on two iron posts. */
function sign(g: THREE.Object3D, mat: THREE.Material, D: Dice, h = 1.5, w = 1.8) {
  for (const sx of [-1, 1]) beam([sx * w * .42, 0, 0], [sx * w * .42, h + .5, 0], .05, M.slIron, g);
  mk(plate(rrect(w, w / 2.4, .04), .07, .02), mat, [0, h + .05, .06], 0, [0, 0, D(-.05, .05)], g);
}
/** A ladle car: a great riveted bowl on a bogie, skinned over with cold slag, a little of it still glowing. */
function ladleCar(g: THREE.Object3D, D: Dice, k: Kit) {
  mk(rbox(5.4, .6, 2.4, .08), M.slIron, [0, .9, 0], 0, 0, g);
  for (const x of [-1.8, 1.8]) for (const sz of [-1, 1]) mk(can(.48, .22), M.slIron, [x, .48, sz * .82], 0, [H2, 0, 0], g);
  for (const sx of [-1, 1]) { mk(rbox(.5, 1.9, .5, .05), M.slRust, [sx * 1.5, 2, 0], 0, 0, g); mk(can(.22, .7), M.slIron, [sx * 1.5, 2.8, 0], 0, [0, 0, H2], g); }
  const tilt = D(-.25, .25); mk(lathe([[0, 0], [1.2, .02], [1.7, .6], [1.95, 1.6], [2.05, 2.4], [2.1, 2.5], [1.9, 2.5]], 16), M.slShell, [0, 1.25, 0], 0, [0, 0, tilt], g);
  mk(lathe([[0, 2.3], [1.88, 2.3]], 14), M.slHeap, [0, 1.25, 0], 0, [0, 0, tilt], g);
  for (let i = 0; i < 3; i++) mk(blob(D(.4, .8), .1, D(.3, .6)), M.slMolten, [D(-.9, .9), 3.58, D(-.9, .9)], 0, [0, D(0, 3), tilt], g);
  for (let i = 0; i < 4; i++) mk(ring(2.08, .07, .5, 18), M.slIron, [0, 1.85 + i * .4, 0], 0, [H2, 0, tilt], g);
  k.lamp(g, [0, 4.2, 0], 8, HOT, .55);
}
/** An ore tub on its wheels, heaped with ore. */
function tub(g: THREE.Object3D, D: Dice) {
  mk(rbox(2.6, .4, 1.5, .06), M.slIron, [0, .6, 0], 0, 0, g); for (const x of [-.8, .8]) for (const sz of [-1, 1]) mk(can(.32, .18), M.slIron, [x, .34, sz * .6], 0, [H2, 0, 0], g);
  mk(lathe(hard([[.9, 0], [1.25, 1.1]]), 4, Math.PI * 2), M.slRust, [0, .8, 0], [1.2, 1, .75], [0, Math.PI / 4, 0], g);
  for (let i = 0; i < 5; i++) mk(shard(.22, .8, 5, .3), M.ore, [D(-.8, .8), 1.9, D(-.4, .4)], [1, D(.7, 1.2), 1], [D(-1, 1), 0, D(-1, 1)], g);
}
/** A length of track along local x: two rails on sleepers, and the ballast under them. */
function track(g: THREE.Object3D, len: number, D: Dice) {
  mk(slab(len, .14, 3.2, 2.6, .05), M.slHeap, [0, .03, 0], 0, 0, g);
  for (let x = -len / 2 + .5; x < len / 2; x += 1.1) mk(rbox(.32, .14, 2.5, .03), M.wood, [x, .13, D(-.05, .05)], 0, [0, D(-.04, .04), 0], g);
  for (const sz of [-.72, .72]) mk(rbox(len, .14, .12, .02), M.slIron, [0, .25, sz], 0, 0, g);
}
/** A crane gantry over a channel: two A frame legs on the banks, a box girder between them, a trolley with its hook let down toward the lava.
 *  Built along local x, the span `w` wide. */
function gantry(g: THREE.Object3D, D: Dice, w: number, k: Kit) {
  const h = D(13, 17);
  for (const sx of [-1, 1]) { const x = sx * w / 2; for (const sz of [-1, 1]) beam([x, 0, sz * 2.6], [x, h, sz * .7], .32, M.slYel, g);
    for (let y = 3; y < h - 2; y += 3.5) beam([x, y, -2.6 + y / h * 1.9], [x, y, 2.6 - y / h * 1.9], .14, M.slYel, g);
    mk(rbox(1.6, .6, 6.2, .08), M.slIron, [x, .3, 0], 0, 0, g); mk(slab(1.2, 2.2, 1.6, 1, .05), M.slGrey, [x + sx * .1, h - 3, 1.6], 0, 0, g); }
  mk(rbox(w + 2.4, 1.5, 1.8, .1), M.slYel, [0, h + .6, 0], 0, 0, g); for (let i = 0; i < Math.floor(w / 2.2); i++) beam([-w / 2 + 1 + i * 2.2, h - .1, -.9], [-w / 2 + 2.1 + i * 2.2, h + 1.3, -.9], .06, M.slIron, g);
  const tx = D(-w * .25, w * .25); mk(rbox(2.4, 1.4, 2.6, .08), M.slGrey, [tx, h + 2, 0], 0, 0, g);
  const hy = D(4, 7); for (const sz of [-.3, .3]) beam([tx, h - .1, sz], [tx, hy + 1.2, sz], .025, M.nD, g); mk(rbox(1.3, .9, .7, .06), M.slIron, [tx, hy + .8, 0], 0, 0, g);
  mk(tube([[tx, hy + .3, 0], [tx, hy - .5, 0], [tx + .5, hy - 1, 0], [tx + .7, hy - .5, 0]], .14, 8), M.slIron, 0, 0, 0, g);
  k.lamp(g, [0, h - 1, 0], 18, LAMP, .9);
}
/** A pipe run along local x: two pipes on trestles, a flange at every joint, sagging a little between. */
function pipeRun(g: THREE.Object3D, D: Dice, len: number) {
  const y = D(3.4, 4.6), n = Math.max(2, Math.round(len / 8));
  for (let i = 0; i <= n; i++) { const x = -len / 2 + i * len / n; for (const sz of [-1, 1]) beam([x, 0, sz * .9], [x, y + .4, sz * .5], .1, M.slIron, g); beam([x, y - .2, -1.1], [x, y - .2, 1.1], .1, M.slIron, g); }
  for (const [sz, r] of [[-.5, .5], [.55, .32]]) { mk(tube([[-len / 2, y + r, sz], [0, y + r - .12, sz], [len / 2, y + r, sz]], r, 12, 1, false, 6), M.slPipe, 0, 0, 0, g);
    for (let i = 0; i < n; i++) mk(can(r * 1.25, .16, 10), M.slIron, [-len / 2 + (i + .5) * len / n, y + r - .08, sz], 0, [0, 0, H2], g); }
}
/** A bridge over the lava, built across local x from bank to bank (`span`), `w` wide along local z: an open grate deck you can see the lava
 *  through, on cross girders and two deep side girders, a hand rail each side on posts, stone abutments on the banks, lamps at two corners. */
function bridge(g: THREE.Object3D, D: Dice, span: number, w: number, k: Kit) {
  const y = .62, gx = span + 1.6;
  // the grate: flat bars along the walk every half metre, cross bars every metre and a half, so the glow comes up through the squares
  for (let z = -w / 2 + .25; z <= w / 2 - .2; z += .5) mk(G.box, M.slIron, [0, y, z], [gx, .07, .06], 0, g);
  for (let x = -gx / 2 + .2; x <= gx / 2; x += 1.5) mk(G.box, M.slIron, [x, y - .06, 0], [.08, .1, w], 0, g);
  // the girders under it: two deep ones down the sides, and cross girders on the abutments and every few metres between
  for (const sz of [-1, 1]) { const z = sz * (w / 2 + .15); mk(G.box, M.slRust, [0, y - .55, z], [gx + .8, 1.1, .32], 0, g); mk(G.box, M.slIron, [0, y - .02, z], [gx + .8, .12, .6], 0, g); mk(G.box, M.slIron, [0, y - 1.08, z], [gx + .8, .12, .6], 0, g); }
  for (let x = -span / 2; x <= span / 2 + .1; x += span / 4) mk(G.box, M.slRust, [x, y - .42, 0], [.3, .7, w + .3], 0, g);
  // the hand rails: posts every two metres, a top rail and a mid rail, yellow paint mostly gone
  for (const sz of [-1, 1]) { const z = sz * (w / 2 + .05), n = Math.round(gx / 2);
    for (let i = 0; i <= n; i++) { const x = -gx / 2 + i * gx / n; beam([x, y, z], [x, y + 1.15, z], .05, M.slYel, g); }
    beam([-gx / 2, y + 1.15, z], [gx / 2, y + 1.15, z], .06, M.slYel, g); beam([-gx / 2, y + .6, z], [gx / 2, y + .6, z], .04, M.slYel, g); }
  for (const sx of [-1, 1]) mk(slab(2.4, 1.2, w + 2.4, 2, .1), M.slGrey, [sx * (span / 2 + 1.3), .1, 0], 0, 0, g);
  for (const [sx, sz] of [[-1, -1], [1, 1]]) { const l = new THREE.Group(); l.position.set(sx * (span / 2 + 1.4), 0, sz * (w / 2 + .9)); l.rotation.y = sz > 0 ? Math.PI : 0; g.add(l); floodLamp(l, k, 6); }
  { const s = new THREE.Group(); s.position.set(-span / 2 - 1.8, 0, -w / 2 - 1.8); s.rotation.y = -H2; g.add(s); sign(s, M.slBridge, D, 1.3, 2); }
}
/** Where a channel stops: it runs in under an iron hood on a slab, the mouth dark, the lava lit at its lip. Built along local z, the open mouth
 *  facing +z (back up the channel), `w` wide. */
function hood(g: THREE.Object3D, D: Dice, w: number) {
  mk(slab(w + 3, .9, 8, 2.4, .1), M.slGrey, [0, .3, -1.2], 0, 0, g);
  mk(lathe([[w / 2 + .3, 0], [w / 2 + .3, 6]], 14, Math.PI, 1), M.slShell, [0, .6, 2.8], [1, .55, 1], [H2, 0, 0], g);
  mk(ring(w / 2 + .3, .35, .8, 16), M.slIron, [0, .6, 2.8], [1, .55, 1], 0, g);
  mk(G.box, M.nD, [0, 1, 2.6], [w + .2, 2, .2], 0, g);
  for (const sx of [-1, 1]) mk(rbox(.5, 2.2, .5, .05), M.slYel, [sx * (w / 2 + 1.1), 1.1, 3], 0, 0, g);
  for (let i = 0; i < 5; i++) mk(boulder(() => D()), M.slSlag, [D(-w / 2 - 1, w / 2 + 1), .3, D(-4, -1)], [D(1, 2.2), D(.5, 1.1), D(1, 2.2)], [0, D(0, 3), 0], g);
}
/** Low lumps of slag for the banks: a few made once and used again, light enough to line every channel. */
const LUMPS = [0, 1, 2].map(i => { let sd = 11 + i * 37; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); const g = new THREE.SphereGeometry(.5, 7, 4), p = g.attributes.position as THREE.BufferAttribute, by = new Map<string, number>();
  for (let q = 0; q < p.count; q++) { const x = p.getX(q), y = p.getY(q), z = p.getZ(q), key = Math.round(x * 90) + ',' + Math.round(y * 90) + ',' + Math.round(z * 90); let j = by.get(key); if (j === undefined) by.set(key, j = .75 + rnd() * .5); p.setXYZ(q, x * j, Math.max(-.2, y * j), z * j); }
  g.computeVertexNormals(); return g; });
/** Embers rising off the lava: points that drift up and fade, drawn without ink in the effects layer. */
const EMB = { uT: { value: 0 } };
function embers(segs: number[][], n: number, D: Dice) {
  const pos: number[] = [], ph: number[] = [];
  for (let i = 0; i < n; i++) { const s = segs[i % segs.length], t = D(0, 1), a = D(-3.5, 3.5), l = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1; pos.push(s[0] + (s[2] - s[0]) * t - (s[3] - s[1]) / l * a, 0, s[1] + (s[3] - s[1]) * t + (s[2] - s[0]) / l * a); ph.push(D(0, 1), D(.6, 1.4), D(0, 6.28)); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('ph', new THREE.Float32BufferAttribute(ph, 3));
  const mat = new THREE.ShaderMaterial({ uniforms: { uT: EMB.uT, uPx: SHARED.uPx }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 ph; uniform float uT,uPx; varying float vA;
      void main(){ float f=fract(uT*.09*ph.y+ph.x); vec3 p=position+vec3(sin(uT*.8+ph.z)*1.5*f,f*16.,cos(uT*.7+ph.z)*1.5*f); vec4 mv=modelViewMatrix*vec4(p,1.);
        vA=(1.-f)*smoothstep(0.,.08,f); gl_Position=projectionMatrix*mv; gl_PointSize=clamp((1.5+3.*vA)*uPx*60./-mv.z,1.,14.); }`,
    fragmentShader: `varying float vA; void main(){ vec2 d=gl_PointCoord-.5; float r=length(d); if(r>.5) discard; float f=smoothstep(.5,0.,r); gl_FragColor=vec4(vec3(1.,.55,.2)*f*1.5,f*vA); }` });
  const p = new THREE.Points(geo, mat); p.frustumCulled = false; p.renderOrder = 5; setLayer(p, L_FX); return p;
}
/** Douglas Peucker: the fewest straight pieces that keep within `tol` of a line of points. */
function simplify(pts: number[][], tol: number): number[][] {
  if (pts.length < 3) return pts; const [ax, az] = pts[0], [bx, bz] = pts[pts.length - 1], l = Math.hypot(bx - ax, bz - az) || 1; let best = 0, bi = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((pts[i][0] - ax) * (bz - az) - (pts[i][1] - az) * (bx - ax)) / l; if (d > best) { best = d; bi = i; } }
  return best <= tol ? [pts[0], pts[pts.length - 1]] : [...simplify(pts.slice(0, bi + 1), tol).slice(0, -1), ...simplify(pts.slice(bi), tol)];
}
/** The lava, as the plain map laid it: each line's pieces, the gaps between them (where a path crosses), and the runs of lava between causeways. */
const BRIDGE_MAX = 24;
function lavaPlan() {
  const lines = new Map<number, Bar[]>(); for (const B of TER.bars) if (B.kind === 'lava') { let l = lines.get(B.line); if (!l) lines.set(B.line, l = []); l.push(B); }
  const runs: number[][][] = [], bridges: { x: number; z: number; ux: number; uz: number; len: number }[] = [], ends: { x: number; z: number; ux: number; uz: number }[] = [];
  for (const bs of lines.values()) { let run: number[][] = [[bs[0].ax, bs[0].az]]; ends.push({ x: bs[0].ax, z: bs[0].az, ux: bs[0].bx - bs[0].ax, uz: bs[0].bz - bs[0].az });
    for (let j = 0; j < bs.length; j++) { const B = bs[j]; run.push([B.bx, B.bz]); const N = bs[j + 1]; if (!N) break;
      if (N.i - B.i > 1) { const gl = Math.hypot(N.ax - B.bx, N.az - B.bz), ux = (N.ax - B.bx) / (gl || 1), uz = (N.az - B.bz) / (gl || 1);
        if (gl <= BRIDGE_MAX) { bridges.push({ x: (B.bx + N.ax) / 2, z: (B.bz + N.az) / 2, ux, uz, len: gl }); run.push([N.ax, N.az]); }
        else { runs.push(run); ends.push({ x: B.bx, z: B.bz, ux: -ux, uz: -uz }, { x: N.ax, z: N.az, ux, uz }); run = [[N.ax, N.az]]; } }
      else if (Math.hypot(N.ax - B.bx, N.az - B.bz) > .1) run.push([N.ax, N.az]); }
    runs.push(run); const Z = bs[bs.length - 1]; ends.push({ x: Z.bx, z: Z.bz, ux: Z.ax - Z.bx, uz: Z.az - Z.bz }); }
  for (const e of ends) { const l = Math.hypot(e.ux, e.uz) || 1; e.ux /= l; e.uz /= l; }
  return { runs, bridges, ends };
}

defineArt('slag', {
  rockTx: 'slSlag',
  swap: { rockB: 'slSlag' },
  shapes: {
    // the blast furnace: hearth, bosh and stack in riveted plate, banded with iron, the bustle main round its waist feeding the tuyeres, the
    // downcomer off its top to the dust catcher, the skip incline up its back, and in its hearth the tap hole door, cracked and glowing
    furnace: (g, a, D) => { const f = new THREE.Group(); f.position.set(a.x, 0, a.z); f.rotation.y = a.ry; g.add(f); const r = a.r;
      mk(lathe([[r * 1.02, 0], [r, 5.5], [r * 1.12, 6], [r * 1.16, 11], [r * .98, 15], [r * .74, 29], [r * .7, 31], [r * .5, 33.5], [r * .42, 35]], 22), M.slShell, [0, 0, 0], 0, 0, f);
      mk(lathe(hard([[r * 1.25, 0], [r * 1.25, 1.2], [r * 1.05, 1.4]]), 22), M.slBrick, [0, 0, 0], 0, 0, f);
      for (const [y, rr] of [[2.6, 1.03], [4.6, 1.02], [8, 1.17], [13, 1.08], [18, .91], [23, .83], [27.5, .76]]) mk(ring(r * rr, .2, .5, 26), M.slIron, [0, y, 0], 0, [H2, 0, 0], f);
      mk(ring(r * 1.5, .9, 1, 28), M.slPipe, [0, 9, 0], 0, [H2, 0, 0], f);   // the bustle main
      for (let i = 0; i < 14; i++) { const b = i / 14 * 6.28; if (Math.abs(Math.atan2(Math.sin(b), Math.cos(b))) < .4) continue; mk(tube([[Math.sin(b) * r * 1.5, 8.6, Math.cos(b) * r * 1.5], [Math.sin(b) * r * 1.35, 7, Math.cos(b) * r * 1.35], [Math.sin(b) * r * 1.12, 6.4, Math.cos(b) * r * 1.12]], .3, 8), M.slIron, 0, 0, 0, f); }
      // the top: a platform and rail round the throat, the bell hopper, four uptakes joined into the downcomer
      mk(can(r * .9, .5, 20), M.slIron, [0, 31.2, 0], 0, 0, f); for (let i = 0; i < 16; i++) { const b = i / 16 * 6.28; beam([Math.sin(b) * r * .88, 31.4, Math.cos(b) * r * .88], [Math.sin(b) * r * .88, 32.6, Math.cos(b) * r * .88], .05, M.slIron, f); }
      mk(lathe([[r * .5, 0], [r * .5, 1.4], [r * .2, 3.2], [r * .2, 4]], 14), M.slGrey, [0, 35, 0], 0, 0, f);
      for (const b of [.8, 2.4, 3.9, 5.5]) mk(tube([[Math.sin(b) * r * .42, 33, Math.cos(b) * r * .42], [Math.sin(b) * r * .4, 38, Math.cos(b) * r * .4], [0, 41, -r * .2]], .55, 8), M.slPipe, 0, 0, 0, f);
      mk(tube([[0, 41, -r * .2], [-r * .9, 42, -r * .2], [-r * 1.9, 36, 0], [-r * 2.2, 18, 0], [-r * 2.2, 14.5, 0]], .95, 12, 1, false, 12), M.slPipe, 0, 0, 0, f);   // the downcomer
      mk(lathe([[0, 0], [1.6, 0], [1.6, 4], [r * .45, 8], [r * .45, 14], [1.4, 15.5], [0, 15.5]], 16), M.slShell, [-r * 2.2, 0, 0], 0, 0, f);   // the dust catcher
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) beam([-r * 2.2 + sx * r * .35, 0, sz * r * .35], [-r * 2.2 + sx * r * .4, 8, sz * r * .4], .25, M.slIron, f);
      { const l = r * 2.4; for (const sx of [-1.4, 1.4]) beam([sx, 0, -r * 1.2 - l], [sx * .6, 31, -r * .4], .28, M.slRust, f); for (let i = 1; i < 10; i++) { const t = i / 10, z = -r * 1.2 - l + t * (l + r * .8); beam([-1.4 + t * .8, t * 31, z], [1.4 - t * .8, t * 31, z], .1, M.slRust, f); } }
      // the cast house in front: a roof on iron columns over the tap hole, the runner trough leading from the door, still glowing in its bottom
      for (const sx of [-1, 1]) for (const z of [r + 1.5, r + 9]) beam([sx * 6, 0, z], [sx * 6, 9, z], .28, M.slIron, f);
      mk(slab(14, .5, 10.5, 2.6, .05), M.slRust, [0, 9.2, r + 5], 0, [-.12, 0, 0], f); for (let i = 0; i < 7; i++) beam([-6 + i * 2, 9.4, r], [-6 + i * 2, 9.9 - 1.25, r + 10.4], .07, M.slIron, f);
      mk(plate(rrect(4.2, 5, .8), .5, .08), M.slDoor, [0, 2.8, r * 1.02 + .1], 0, 0, f); mk(ring(2.9, .35, .6, 20), M.slIron, [0, 2.9, r * 1.02 + .3], [1, 1.15, 1], 0, f);
      mk(slab(2, .6, 10, 2, .05), M.slBrick, [0, .25, r + 6], 0, 0, f); mk(slab(1.1, .12, 9.6, 1, .02), M.slSlag, [0, .58, r + 6], 0, 0, f);
      // the Charter's stencil, faded, on a plate on the bosh over the cast house roof
      mk(plate(rrect(8, 2.6, .2), .12, .02), M.slStencil, [0, 13.4, r * 1.09 + .15], 0, [-.03, 0, 0], f);
      { const s = new THREE.Group(); s.position.set(7.4, 0, r + 9.6); f.add(s); sign(s, M.slSign2, D, 1.6, 2.4); } },
    // the hot blast stoves: three tall domed towers in a row, the hot blast main off them toward the furnace, their own stack behind
    stoves: (g, a, D) => { const f = new THREE.Group(); f.position.set(a.x, 0, a.z); f.rotation.y = a.ry; g.add(f); const r = a.r, sr = r * .36;
      for (const sx of [-1, 0, 1]) { const x = sx * sr * 2.15, h = 24 + D(-1, 1); mk(lathe([[sr * 1.04, 0], [sr, 1.2], [sr, h], [sr * .92, h + sr * .45], [sr * .6, h + sr * .85], [0, h + sr]], 18), M.slShell, [x, 0, 0], 0, 0, f);
        for (const y of [3, 8, 13, 18, 22]) mk(ring(sr * 1.01, .14, .5, 18), M.slIron, [x, y, 0], 0, [H2, 0, 0], f);
        mk(tube([[x, 14, sr * .9], [x, 14, sr * 2.4]], .7, 10), M.slPipe, 0, 0, 0, f); mk(can(.9, .4, 12), M.slIron, [x, 14, sr * 1.6], 0, [H2, 0, 0], f); }
      mk(tube([[-sr * 2.6, 14, sr * 2.4], [sr * 2.6, 14, sr * 2.4], [sr * 2.9, 14, sr * 2.8], [sr * 2.9, 14, sr * 4]], 1.05, 12, 1, false, 10), M.slPipe, 0, 0, 0, f);
      for (let x = -sr * 2.4; x <= sr * 2.4; x += sr * 1.2) beam([x, 0, sr * 2.4], [x, 13.2, sr * 2.4], .22, M.slIron, f);
      mk(lathe([[2.6, 0], [2.2, 4], [1.6, 46], [1.75, 47], [1.75, 47.8]], 14), M.slBrick, [0, 0, -sr * 2.2], 0, 0, f);
      for (const y of [8, 16, 24, 32, 40]) mk(ring(2.4 - y * .016, .14, .5, 14), M.slIron, [0, y, -sr * 2.2], 0, [H2, 0, 0], f);
      { const s = new THREE.Group(); s.position.set(-sr * 2.9, 0, sr * 1.4); f.add(s); sign(s, M.slSign1, D, 2, 3.2); } },
    // a rock spire is a chimney stack: tapering brick, iron bands, a ladder up one side, a blackened lip
    spire: (g, a, D) => { const H = a.h * D(2.2, 3), rb = a.ww * .5, rt = rb * D(.55, .7);
      mk(lathe([[rb * 1.15, 0], [rb * 1.12, 1.6], [rb, 2], [rt, H], [rt * 1.12, H + .3], [rt * 1.12, H + 1.1], [rt * .9, H + 1.1]], 14), M.slBrick, [a.x, 0, a.z], 0, [0, D(0, 6), 0], g);
      for (let y = 4; y < H - 1; y += D(4, 6)) mk(ring(rb + (rt - rb) * y / H + .04, .1, .5, 14), M.slIron, [a.x, y, a.z], 0, [H2, 0, 0], g);
      const b = D(0, 6.28), cx = Math.cos(b), cz = Math.sin(b); for (const s of [-.25, .25]) beam([a.x + cx * (rb + .2) - cz * s, 1, a.z + cz * (rb + .2) + cx * s], [a.x + cx * (rt + .2) - cz * s, H, a.z + cz * (rt + .2) + cx * s], .03, M.slIron, g);
      if (a.i % 2 === 0) mk(rbox(rb * 2.6, 1.6, rb * 2.6, .1), M.slBrick, [a.x, .8, a.z], 0, [0, b, 0], g); },
    // a butte is a slag heap: tipped from the ladles in tongues, black glass with heat still showing in its cracks
    butte: (g, a, D) => { mk(crag(a.r * .45, a.r, a.h * .8, 12, () => D(), 4), M.slHeap, [a.x, a.h * .4 - .5, a.z], 0, [0, D(0, 3), 0], g);
      for (let i = 0; i < 5; i++) { const b = D(0, 6.28), d = a.r * D(.4, .8); mk(blob(a.r * D(.5, .8), a.h * D(.25, .4), a.r * D(.3, .5)), M.slHeap, [a.x + Math.cos(b) * d, a.h * .12, a.z + Math.sin(b) * d], 0, [0, -b, 0], g); }
      for (let i = 0; i < 9; i++) { const b = D(0, 6.28), d = a.r * D(.9, 1.2); mk(boulder(() => D()), M.slSlag, [a.x + Math.cos(b) * d, .3, a.z + Math.sin(b) * d], [D(1, 2.6), D(.6, 1.4), D(1, 2.6)], [0, D(0, 3), 0], g); } },
    // a crystal growth is a spill of slag glass, a few lumps still glowing
    crystal: (g, a, D) => { for (let i = 0; i < 5 + (a.n || 3); i++) { const b = D(0, 6.28), d = D(0, 2.6); mk(shard(.4, D(1, 2.4), 5, .3), M.slSlag, [a.x + Math.cos(b) * d, .3, a.z + Math.sin(b) * d], 0, [D(-.6, .6), D(0, 3), D(-.6, .6)], g); }
      for (let i = 0; i < 3; i++) mk(nub(1, .6, 1), M.slMolten, [a.x + D(-1.5, 1.5), .15, a.z + D(-1.5, 1.5)], [D(.5, 1), D(.3, .5), D(.5, 1)], 0, g); },
  },
  mark: k => {
    // the furnace is drawn as the shape above; here, the light from its tap hole on the ground in front of it, and the lamp of its glow
    const Z = keepZones(); if (Z.length < 2) return; const [[fx, fz, q], [sx, sz]] = Z, r = q * .62, l = Math.hypot(sx - fx, sz - fz) || 1, ux = (sx - fx) / l, uz = (sz - fz) / l;
    // the furnace is cold: no glow at its mouth, only a work lamp left burning under the cast house roof
    const g = new THREE.Group(); g.position.set(fx + ux * (r + 6), 8, fz + uz * (r + 6)); k.lamp(g, [0, 0, 0], 16, [.7, .74, .8], .7); k.keep(fx + ux * (r + 6), fz + uz * (r + 6), 8);
  },
  dress: k => { k.chunk = 48;   // merged in squares, each left out when out of sight
    const D = k.D, K = MAP.k || 1, L = ROAD.len, ang = Math.atan2(ROAD.dz, ROAD.dx), glw = SHARED.uGlw.value, glc = SHARED.uGlc.value;
    const glow = (x: number, z: number, r: number, c: P3, q = 6) => { const n = SHARED.uGlwN.value; if (n >= 24) return; glw[n].set(x, z, r, q); glc[n].set(...c); SHARED.uGlwN.value = n + 1; };
    // the lava: into the ground's shader (up to sixteen straight pieces) and into every material's heat (up to eight)
    const plan = lavaPlan(), gu = (M.ground as THREE.ShaderMaterial).uniforms;
    let tol = 1.2, segs: number[][] = []; for (; tol < 40; tol *= 1.6) { segs = []; for (const r of plan.runs) { const s = simplify(r, tol); for (let i = 0; i + 1 < s.length; i++) segs.push([s[i][0], s[i][1], s[i + 1][0], s[i + 1][1]]); } if (segs.length <= 16) break; }
    segs.slice(0, 16).forEach((s, i) => gu.uChans.value[i].set(s[0], s[1], s[2], s[3])); gu.uChanN.value = Math.min(16, segs.length);
    let hs = segs; for (let t = tol; hs.length > 8 && t < 80; t *= 1.6) { hs = []; for (const r of plan.runs) { const s = simplify(r, t); for (let i = 0; i + 1 < s.length; i++) hs.push([s[i][0], s[i][1], s[i + 1][0], s[i + 1][1]]); } }
    hs.slice(0, 8).forEach((s, i) => SHARED.uHeat.value[i].set(s[0], s[1], s[2], s[3])); SHARED.uHeatN.value = Math.min(8, hs.length);
    // the bridges over the narrow gaps, and culverts where the lava goes under the wide ones and where a channel ends
    for (const b of plan.bridges) { const span = 2 * 5.2 + 4.6, w = b.len + 1.2; k.keep(b.x, b.z, Math.max(span, w) / 2); k.put(b.x, b.z, Math.atan2(b.ux, b.uz), 0, g => bridge(g, D, span, w, k)); glow(b.x, b.z, 16, [.36, .24, .12], 5); }
    { const [mx, mz] = MAP.mid || [MAP.out[0] / 2, MAP.out[1] / 2], far = MAP.hid ? (MAP.rad || 200) * .95 : 1e9, cw = gu.uChanW.value * 2 + 1.5;
      for (const e of plan.ends) { const x = e.x + e.ux * 2, z = e.z + e.uz * 2; if (Math.hypot(x - mx, z - mz) > far || Math.abs(x - mx) > 180 * K || Math.abs(z - mz) > 150 * K) continue; k.keep(x, z, 5); k.put(x, z, Math.atan2(e.ux, e.uz), 0, g => hood(g, D, cw)); } }
    // the banks: low lumps of cooled slag along both sides of every channel, wherever there is lava beside them and no bridge
    { const lava = TER.bars.filter(b => b.kind === 'lava'), near = (x: number, z: number) => { let best = 1e9, rr = 0; for (const B of lava) { const dx = B.bx - B.ax, dz = B.bz - B.az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - B.ax) * dx + (z - B.az) * dz) / l2)), d = Math.hypot(x - B.ax - dx * t, z - B.az - dz * t); if (d < best) { best = d; rr = B.r; } } return best - rr; };
      for (const B of lava) { const l = Math.hypot(B.bx - B.ax, B.bz - B.az) || 1, ux = (B.bx - B.ax) / l, uz = (B.bz - B.az) / l;
        for (let t = 2; t < l - 1; t += D(5, 7.5)) for (const sd of [-1, 1]) { const off = gu.uChanW.value + 2.2 + D(-.4, .6), x = B.ax + ux * t - uz * sd * off, z = B.az + uz * t + ux * sd * off; { const dn = near(x, z); if (dn < .3 || dn > 4) continue; } if (!k.open(x, z, .8, { road: true, high: true })) continue;
          k.put(x, z, Math.atan2(ux, uz), 0, g => mk(LUMPS[Math.floor(D(0, 3))], M.slSlag, [0, .05, 0], [D(1.6, 2.6), D(.45, .9), D(3, 4.6)], [0, D(-.2, .2), 0], g)); } } }
    // embers over the channels
    if (segs.length) { const sw = embers(segs, Math.round(260 * Math.min(1.6, K)), D); k.moving(0, 0, 0, 0, g => { g.add(sw); return t => { EMB.uT.value = t; }; }); }
    // crane gantries over the channels, and pipe runs along their banks
    for (const s of segs) { const l = Math.hypot(s[2] - s[0], s[3] - s[1]), ux = (s[2] - s[0]) / l, uz = (s[3] - s[1]) / l; if (l < 26) continue;
      for (const t of [.3, .7, .5]) { const cx = s[0] + (s[2] - s[0]) * t, cz = s[1] + (s[3] - s[1]) * t, w = 22; if (![-1, 1].every(sd => k.open(cx - uz * sd * w / 2, cz + ux * sd * w / 2, 3.4, { road: true }))) continue;
        k.put(cx, cz, Math.atan2(ux, uz), 0, g => gantry(g, D, w, k)); break; }
      for (const sd of [1, -1]) { const off = 10.5, pl = Math.min(36, l * .6), cx = (s[0] + s[2]) / 2 - uz * sd * off, cz = (s[1] + s[3]) / 2 + ux * sd * off; let ok = true; for (let t = -pl / 2; t <= pl / 2; t += 6) if (!k.open(cx + ux * t, cz + uz * t, 1.6)) { ok = false; break; } if (!ok) continue;
        k.put(cx, cz, Math.atan2(-uz, ux), pl / 2, g => pipeRun(g, D, pl)); break; } }
    // the rail yards by the ore: a track past each field, a ladle car and an ore tub standing on it, a warning board
    for (const [si, f] of (MAP.sites || [MAP.exp]).entries()) { const [mx, mz] = MAP.mid || [MAP.out[0] / 2, MAP.out[1] / 2];
      for (const da of [0, .6, -.6, 1.2, -1.2, 1.8, -1.8, 2.6]) { const b = Math.atan2(mz - f[1], mx - f[0]) + da + Math.PI, d = 27, cx = f[0] + Math.cos(b) * d, cz = f[1] + Math.sin(b) * d, tx = -Math.sin(b), tz = Math.cos(b), len = 34;
        let ok = true; for (let t = -len / 2; t <= len / 2; t += 4) if (!k.open(cx + tx * t, cz + tz * t, 1.8, { road: true })) { ok = false; break; } if (!ok) continue;
        k.put(cx, cz, Math.atan2(-tz, tx), 0, g => { track(g, len, D); const c = new THREE.Group(); c.position.set(D(-10, -4), .3, 0); g.add(c); ladleCar(c, D, k); const t2 = new THREE.Group(); t2.position.set(D(5, 11), .3, 0); g.add(t2); tub(t2, D);
          const sg = new THREE.Group(); sg.position.set(len / 2 - 2, 0, 3.2); sg.rotation.y = Math.PI; g.add(sg); sign(sg, M.slRails, D, 1.2, 1.8); });
        for (let t = -len / 2; t <= len / 2; t += 4) k.keep(cx + tx * t, cz + tz * t, 2); glow(cx, cz, 18, si % 2 ? [.3, .2, .12] : [.32, .16, .06], 5); break; } }
    // flood lamps along the road and the Charter's boards
    { let n = 0; for (let s = 14; s < L - 8; s += 30) { const sd = n % 2 ? 1 : -1, [x, z] = roadPt(s, sd * 7); if (!k.open(x, z, 1, { road: true })) continue; n++; k.put(x, z, -ang + (sd > 0 ? Math.PI : 0) + H2, 1.6, g => floodLamp(g, k, D(6.5, 8))); } }
    { let n = 0; for (let s = 20; s < L - 12 && n < 4; s += D(24, 36)) { const sd = n % 2 ? 1 : -1, [x, z] = roadPt(s, sd * 9.5), [tx, tz] = roadPt(s - 8, 0); if (!k.open(x, z, 1.6)) continue; n++;
      k.put(x, z, face(x, z, tx, tz), 1.6, g => sign(g, [M.slSign1, M.slSign2, M.slPost1, M.slPost2][n % 4], D, 1.5, 2)); } }
    // scrap of the works round the yards, the road and the fields: ingot stacks, rusted plate, broken ladles, slag lumps
    const ingots = (g: THREE.Object3D) => { for (let l = 0; l < 3; l++) for (let i = 0; i < 4 - l; i++) mk(rbox(.5, .32, 1.6, .05), M.slIron, [(i - (3 - l) / 2) * .56, .16 + l * .32, 0], 0, [0, l % 2 ? H2 : 0, 0], g); };
    const plates = (g: THREE.Object3D) => { for (let i = 0; i < 4; i++) mk(slab(3, .12, 1.8, 2, .02), M.slRust, [D(-.2, .2), .08 + i * .13, D(-.2, .2)], 0, [0, D(-.3, .3), 0], g); };
    const brokeLadle = (g: THREE.Object3D) => { mk(lathe([[0, 0], [1.2, .02], [1.7, .6], [1.95, 1.6], [2.05, 2.4]], 14, Math.PI * 1.4), M.slShell, [0, 1.6, 0], 0, [1.3, D(0, 3), 0], g); mk(blob(3, .6, 2.2), M.slHeap, [1.2, .2, .6], 0, 0, g); };
    k.around('yard', Math.round(10 * K), 1.6, (g, i) => [ingots, plates, brokeLadle][i % 3](g));
    k.around('road', Math.round(8 * K), 1.8, (g, i) => i % 2 ? plates(g) : ingots(g));
    k.around('site', Math.round(8 * K), 2.4, (g, i) => i % 2 ? brokeLadle(g) : ingots(g));
    // more stacks out in the open, so the skyline is full of them
    { let n = 0; for (let i = 0; i < 300 && n < Math.round(10 * K); i++) { const [mx, mz] = MAP.mid || [MAP.out[0] / 2, MAP.out[1] / 2], x = mx + D(-170, 170) * K, z = mz + D(-140, 140) * K; if (!k.open(x, z, 3.4)) continue; n++;
        k.put(x, z, D(0, 6), 3.4, g => { const H = D(26, 44), rb = D(1.8, 2.6), rt = rb * .6; mk(lathe([[rb * 1.15, 0], [rb, 2], [rt, H], [rt * 1.12, H + .3], [rt * 1.12, H + 1.1], [rt * .9, H + 1.1]], 14), M.slBrick, [0, 0, 0], 0, 0, g); for (let y = 4; y < H; y += 5) mk(ring(rb + (rt - rb) * y / H + .04, .1, .5, 14), M.slIron, [0, y, 0], 0, [H2, 0, 0], g); }); } }
  },
});

// Needle's Eye in its own look (theme.ts 'canyon'): Ironhold mining country. Red rock, rusted iron, faded Charter yellow, hand-painted claims.
// Props: pump jacks that nod all match, a rusted pipeline beside the road, ore carts on a short rail, claim boards, Charter posters on hoardings.
// Landmark: the rock arch over the road, with a winch, iron straps, a ladder and lamps bolted to it. None of it is solid or a target, and the
// arch keeps its place, size and strength: its look is rebuilt over the plain one and comes down with it.
import * as THREE from 'three';
import { M, mk, beam } from './gfx';
import { MAP, ROAD, roadPt } from './data';
import { lathe, hard, tube, rbox, slab, ring, shard, crag, boulder, plate, rrect, blob, rod } from './sculpt';
import { defineArt, paintLater, paper, board, scrawl, pen, hatch, brush, sky, nicks, frame, tone, INK, R, paint, type Kit, type Dice } from './theme-kit';
import { skin } from './skins';
type P3 = [number, number, number];
const H2 = Math.PI / 2, LAMP: [number, number, number] = [1, .74, .42];

paintLater(S => {
  const yel = '#d9b23e', cream = '#efe2c0', rust = '#9a4b2c', red = '#b8402c';
  S('cnRust', skin(rust, { rivets: 5, wear: 1.7, metal: '#d9924e', hatch: 4, post: (g, s) => { for (let i = 0; i < 6; i++) { const x = R(0, s), l = R(.2, .6) * s; const gr = g.createLinearGradient(0, s * .3, 0, s * .3 + l); gr.addColorStop(0, 'rgba(80,30,12,.55)'); gr.addColorStop(1, 'rgba(80,30,12,0)'); g.fillStyle = gr; g.fillRect(x, s * .3, R(10, 30), l); } } }));
  S('cnRustB', skin(rust, { kind: 'band', wear: 1.6, metal: '#d9924e', post: (g, s) => { for (const y of [.12, .88]) { pen(g, [[0, s * y], [s, s * y]], 6); } } }));
  S('cnYel', skin(yel, { rivets: 5, wear: 1.8, metal: '#8e7a5a', hatch: 3, post: (g, s) => { g.globalAlpha = .55; scrawl(g, 'CHARTER', s * .5, s * .5, s * .16, '#3a2a1a', .15, 1, s * .86); g.globalAlpha = 1; } }));
  S('cnYelB', skin(yel, { kind: 'band', wear: 1.6, metal: '#8e7a5a' }));
  // the hauler's hull: Charter orange gone to rust, panel seams and rivet rows, the yard's motto still legible down each side
  S('cnHaul', paint('#b86a3c', (g, s) => {
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${R(0, 1) < .5 ? '110,45,20' : '220,150,90'},${R(.12, .3)})`; g.beginPath(); g.ellipse(R(0, s), R(0, s), R(10, 60), R(6, 30), R(0, 3), 0, 7); g.fill(); }
    for (let i = 1; i < 5; i++) { const x = i * s / 5; pen(g, [[x, 0], [x, s]], 5, INK, .1); for (let y = 12; y < s; y += 22) { g.fillStyle = '#6b3a22'; g.fillRect(x - 10, y, 4, 4); g.fillRect(x + 6, y, 4, 4); } }
    pen(g, [[0, s * .16], [s, s * .16]], 5, INK, .1); pen(g, [[0, s * .86], [s, s * .86]], 5, INK, .1);
    for (let i = 0; i < 9; i++) { const x = R(0, s); const gr = g.createLinearGradient(0, s * .2, 0, s); gr.addColorStop(0, 'rgba(70,28,12,.5)'); gr.addColorStop(1, 'rgba(70,28,12,0)'); g.fillStyle = gr; g.fillRect(x, s * .2, R(4, 14), s * .7); }
    scrawl(g, 'DIG DEEP', s * .5, s * .5, s * .15, '#f1e2bf', .16, 1, s * .58);
  }, { blot: 0 }), { emis: .14, hatch: .45, shine: .3 });
  S('cnWin', paint('#6f8fa0', (g, s) => { g.fillStyle = '#a9c6d2'; g.fillRect(s * .08, s * .1, s * .84, s * .5); pen(g, [[s * .1, s * .55], [s * .6, s * .12]], 10, 'rgba(255,255,255,.7)', .1); pen(g, [[s * .04, s * .06], [s * .96, s * .06], [s * .96, s * .9], [s * .04, s * .9], [s * .04, s * .06]], 14, INK, .1); }, { blot: 0 }), { emis: .2, hatch: .3 });
  S('cnHub', paint('#d8b04a', (g, s) => { nicks(g, s, 10, '#6b4a1a', 30, 4); }), { emis: .1, shine: .6 });
  S('cnIron', skin('#3b3a42', { kind: 'band', wear: 1.2, metal: '#b9714a', hatch: 2 }));
  // the Charter's posters: faded, hand painted, a little too pleased with themselves
  S('cnPost1', paper('#e3c25a', (g, s) => {
    const cx = s * .5, cy = s * .56; g.fillStyle = '#c84a2a'; g.beginPath(); g.arc(cx, cy, s * .22, Math.PI, 0); g.fill();
    for (let i = 0; i < 11; i++) { const a = Math.PI + i / 10 * Math.PI; pen(g, [[cx + Math.cos(a) * s * .25, cy + Math.sin(a) * s * .25], [cx + Math.cos(a) * s * .36, cy + Math.sin(a) * s * .36]], 7, '#c84a2a', .3); }
    g.fillStyle = '#7a2a1a'; g.beginPath(); g.moveTo(s * .08, cy); g.lineTo(s * .2, s * .46); g.lineTo(s * .34, s * .47); g.lineTo(s * .4, s * .4); g.lineTo(s * .6, s * .42); g.lineTo(s * .7, s * .5); g.lineTo(s * .92, s * .49); g.lineTo(s * .92, cy); g.closePath(); g.fill();
    pen(g, [[s * .08, cy], [s * .92, cy]], 5); pen(g, [[s * .2, s * .46], [s * .34, s * .47], [s * .4, s * .4], [s * .6, s * .42], [s * .7, s * .5]], 4);
    pen(g, [[s * .44, s * .74], [s * .56, s * .6]], 9, '#5a3a22', .3); pen(g, [[s * .5, s * .58], [s * .58, s * .6], [s * .64, s * .66]], 10, '#9aa2ac', .4);
    scrawl(g, 'THE CHARTER', cx, s * .15, s * .1, INK, .17, 1, s * .84); scrawl(g, 'WORK IS WORTH', cx, s * .84, s * .085, '#7a1e12', .16, 1, s * .86);
    hatch(g, s * .62, s * .5, s * .1, 1.1, 5, s * .016, s * .005);
  }));
  S('cnPost2', paper('#b8402c', (g, s) => {
    const cx = s * .5; g.fillStyle = cream; g.beginPath(); g.ellipse(cx, s * .52, s * .2, s * .14, -.3, 0, 7); g.fill(); pen(g, Array.from({ length: 15 }, (_, i) => { const a = i / 14 * 6.283; return [cx + Math.cos(a) * s * .2, s * .52 + Math.sin(a) * s * .14]; }), 5);
    for (const [x, y] of [[.42, .47], [.5, .44], [.58, .47]]) { g.fillStyle = '#9be36a'; g.beginPath(); g.moveTo(x * s, (y - .07) * s); g.lineTo((x + .04) * s, y * s); g.lineTo(x * s, (y + .05) * s); g.lineTo((x - .04) * s, y * s); g.fill(); pen(g, [[x * s, (y - .07) * s], [(x + .04) * s, y * s], [x * s, (y + .05) * s], [(x - .04) * s, y * s], [x * s, (y - .07) * s]], 3); }
    scrawl(g, 'DIG DEEP', cx, s * .17, s * .14, cream, .17, 1, s * .84); scrawl(g, 'THE CHARTER PAYS', cx, s * .8, s * .075, cream, .16, 1, s * .86); scrawl(g, 'EVENTUALLY', s * .66, s * .9, s * .05, yel, .16, 1.8);
  }));
  S('cnPost3', paper(cream, (g, s) => {
    g.fillStyle = INK; g.fillRect(0, s * .06, s, s * .16); scrawl(g, 'NOTICE', s * .5, s * .14, s * .1, yel, .17);
    scrawl(g, 'CLAIM JUMPERS', s * .5, s * .36, s * .075, INK, .15, 1.4, s * .86); scrawl(g, 'WILL BE', s * .5, s * .5, s * .075, INK, .15, 1.4); scrawl(g, 'FINED', s * .42, s * .64, s * .09, red, .17, 1.6);
    pen(g, [[s * .28, s * .66], [s * .58, s * .62]], 5, red); scrawl(g, 'SHOT', s * .7, s * .7, s * .08, red, .18, 2);
    scrawl(g, 'BY ORDER', s * .5, s * .86, s * .05, INK, .15); pen(g, Array.from({ length: 17 }, (_, i) => { const a = i / 16 * 6.283; return [s * .8 + Math.cos(a) * s * .08, s * .86 + Math.sin(a) * s * .07]; }), 3, red);
  }));
  // claim boards
  S('cnClaim1', board(2.2, (g, w, h) => { scrawl(g, 'CLAIM 14', w * .5, h * .36, h * .4, cream, .17, 1, w * .88); scrawl(g, 'KEEP OFF', w * .5, h * .8, h * .2, '#e8b83a', .17, 1.4); }, '#7a5a3a'));
  S('cnClaim2', board(2.2, (g, w, h) => { scrawl(g, 'SEAM 9', w * .4, h * .36, h * .4, '#e8b83a', .17, 1); scrawl(g, 'R. HOLT', w * .5, h * .8, h * .2, cream, .16, 1.6); pen(g, [[w * .78, h * .2], [w * .9, h * .5]], 6, '#c83a2a'); }, '#6a4a30'));
  S('cnClaim3', board(2.2, (g, w, h) => { scrawl(g, 'NO DIGGING', w * .5, h * .34, h * .3, cream, .17, 1, w * .9); scrawl(g, 'ASK AT ASSAY', w * .5, h * .78, h * .18, '#e8b83a', .16, 1.5, w * .86); }, '#8a6440'));
  S('cnArchSign', board(3.4, (g, w, h) => { scrawl(g, 'NEEDLES EYE', w * .5, h * .38, h * .42, '#e8b83a', .17, 1, w * .9); scrawl(g, 'HEADROOM 10 M', w * .5, h * .82, h * .17, cream, .16, 1.4, w * .7); }, '#5a4030'));
  S('cnOil', paint('#2b2420', (g, s) => { for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(${R(0, 1) < .5 ? '10,8,6' : '90,80,110'},${R(.2, .5)})`; g.beginPath(); g.ellipse(R(.2, .8) * s, R(.2, .8) * s, R(30, 120), R(20, 70), R(0, 3), 0, 7); g.fill(); } }), { shine: .6 });
  // the head frame's boards over the crossroads, one facing each road in
  S('cnCross', board(3.4, (g, w, h) => { scrawl(g, 'SHAFT 4', w * .5, h * .38, h * .42, '#e8b83a', .17, 1, w * .9); scrawl(g, 'CROSSING', w * .5, h * .82, h * .2, cream, .16, 1.4, w * .7); }, '#5a4030'));
  S('cnCross2', board(3.4, (g, w, h) => { scrawl(g, 'ALL ROADS', w * .5, h * .36, h * .34, cream, .17, 1, w * .9); scrawl(g, 'PAY THE CHARTER', w * .5, h * .8, h * .2, '#e8b83a', .16, 1.4, w * .86); }, '#6a4a30'));
  S('cnPump', board(1.6, (g, w, h) => { scrawl(g, 'PUMP', w * .5, h * .34, h * .36, INK, .17); scrawl(g, 'NO 3', w * .5, h * .76, h * .3, '#a8301e', .17, 1.3); }, '#d9b23e'));
});

/** A rough rock built on the theme's own dice. */
const rock = (D: Dice) => boulder(() => D());
/** The turn that makes a prop's front (+z) look from x, z toward tx, tz. */
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
/** A board on two posts, leaning a little, with stones round its feet. */
function claim(g: THREE.Object3D, mat: THREE.Material, D: Dice, h = 1.5) {
  const lean = D(-.08, .08); for (const sx of [-1, 1]) beam([sx * .62, 0, 0], [sx * .6 + lean, h + .5, 0], .055, M.wood, g);
  mk(plate(rrect(1.5, .68, .04), .07, .02), mat, [lean * .5, h + .1, .07], 0, [D(-.05, .05), 0, D(-.08, .08)], g);
  for (let i = 0; i < 4; i++) mk(rock(D), M.rockB, [D(-.9, .9), .08, D(-.4, .4)], [D(.25, .45), D(.15, .3), D(.25, .45)], [0, D(0, 3), 0], g);
}
/** A hoarding: a plank wall on posts with a Charter poster pasted across it and the edge of an older one showing. */
function hoarding(g: THREE.Object3D, mat: THREE.Material, D: Dice) {
  for (const sx of [-1.45, 1.45]) { beam([sx, 0, -.1], [sx, 3.6, -.1], .09, M.wood, g); beam([sx, 2.2, -.1], [sx * .7, 0, -1.1], .06, M.wood, g); }
  mk(slab(3.4, 2.4, .1, 1.2, .02), M.wood, [0, 2.3, -.02], 0, [0, 0, D(-.02, .02)], g);
  mk(plate(rrect(2.1, 2.1, .02, 1), .03, 0), mat, [D(-.25, .25), 2.32, .06], 0, [0, 0, D(-.05, .05)], g);
  mk(plate(rrect(.9, 1.2, .02, 1), .02, 0), M.post3, [1.05, 2.0, .045], 0, [0, 0, .12], g);
  beam([-1.6, 3.55, .1], [1.6, 3.6, .1], .045, M.nD, g);
}
/** A pump jack: a skid, a yellow sampson post, and a walking beam with a horse head that nods over the well. Returns the beam's motion. */
function pumpJack(g: THREE.Group, D: Dice, k: Kit) {
  mk(plate([[-1.6, -1.2], [1.2, -1.6], [3.4, -1.1], [4.6, .3], [3.6, 1.5], [.4, 1.4], [-2.4, .9]], .02, 0), M.cnOil, [.6, .02, 0], 0, [-H2, 0, 0], g);
  mk(slab(6.8, .34, 1.7, 2, .05), M.cnIron, [0, .17, 0], 0, 0, g);
  for (const sz of [-1, 1]) { beam([-.2, .34, sz * .72], [.55, 3.45, sz * .12], .1, M.cnYelB, g); beam([1.3, .34, sz * .72], [.6, 3.45, sz * .12], .1, M.cnYelB, g); }
  beam([.1, 1.6, -.5], [.1, 1.6, .5], .06, M.cnYelB, g);
  mk(rbox(1.1, 1.0, 1.0, .06), M.cnRust, [-2.0, .84, 0], 0, 0, g); mk(can(.42, .5), M.cnIron, [-2.0, 1.4, 0], 0, [H2, 0, 0], g);
  mk(plate(rrect(.8, .5, .03), .04, 0), M.cnPump, [-2.0, .9, .52], 0, 0, g);
  mk(can(.32, .6), M.nS, [3.55, .5, 0], 0, 0, g); mk(ring(.36, .07, 1, 12), M.nD, [3.55, .82, 0], 0, [H2, 0, 0], g); beam([3.55, .8, 0], [3.55, 1.3, 0], .08, M.nS, g);
  beam([3.55, .5, 0], [4.6, .3, .2], .09, M.cnRustB, g);
  // the walking beam: one group that rocks on the post
  const wb = new THREE.Group(); wb.position.set(.6, 3.55, 0); g.add(wb);
  mk(slab(5.8, .42, .34, 2, .04), M.cnYel, [.4, 0, 0], 0, 0, wb);
  mk(plate([[0, .5], [.55, .55], [.95, .2], [1.05, -.5], [.85, -1.2], [.45, -1.55], [.05, -1.25]], .44, .03), M.cnRust, [3.0, .1, -.22], 0, 0, wb);
  beam([3.95, -1.3, 0], [3.95, -2.55, 0], .03, M.nD, wb);
  for (const sz of [-1, 1]) beam([-2.3, 0, sz * .24], [-2.6, -1.85, sz * .38], .06, M.cnIron, wb);
  mk(rbox(.9, .7, .5, .05), M.cnRust, [-2.55, .05, 0], 0, 0, wb);
  // the crank and its counterweights, turning on the gearbox
  const cr = new THREE.Group(); cr.position.set(-2.0, 1.4, 0); g.add(cr);
  for (const sz of [-1, 1]) { mk(slab(.3, 1.9, .14, 1, .03), M.cnIron, [0, 0, sz * .58], 0, 0, cr); mk(blob(.75, .5, .2), M.cnRust, [0, -.85, sz * .6], 0, 0, cr); }
  k.lamp(g, [-2.0, 2.4, .7], 10, LAMP, 1);
  const ph = D(0, 6.28), sp = D(1.1, 1.5);
  return (t: number) => { const a = t * sp + ph; wb.rotation.z = Math.sin(a) * .2; cr.rotation.z = -a; };
}
const can = (r: number, h: number) => lathe(hard([[0, -h / 2], [r - .02, -h / 2], [r, -h / 2 + .02], [r, h / 2 - .02], [r - .02, h / 2], [0, h / 2]]), 12);
/** An ore cart: a riveted tub on four wheels, sometimes full. */
function cart(g: THREE.Object3D, D: Dice, full: boolean, p: P3, r: P3) {
  const c = new THREE.Group(); c.position.set(...p); c.rotation.set(...r); g.add(c);
  mk(lathe(hard([[0, 0], [.62, 0], [.86, .78], [0, .78]]), 4), M.cnRust, [0, .34, 0], [1.1, 1, .8], [0, Math.PI / 4, 0], c);
  mk(ring(.86 * 1.1, .05, 1, 4), M.nD, [0, 1.12, 0], [1, .74, 1], [H2, 0, Math.PI / 4], c);
  for (const sx of [-.48, .48]) for (const sz of [-.38, .38]) { mk(can(.2, .1), M.cnIron, [sx, .2, sz], 0, [H2, 0, 0], c); }
  if (full) for (let i = 0; i < 7; i++) mk(shard(.18, .7, 5, .3), M.ore, [D(-.4, .4), 1.05, D(-.3, .3)], 0, [D(-.6, .6), D(0, 3), D(-.6, .6)], c);
}

defineArt('canyon', {
  shapes: {
    // the arch's legs: the same rock, with iron straps, a ladder up one side and a lamp on a bracket
    archLeg: (g, a, D) => { const z = a.side * 8.5;
      mk(crag(2.0, 2.6, 13, 9, () => D(), 6), M.rockB, [0, 6, z], 0, [0, a.side, a.side * .06], g); mk(rock(D), M.rockB, [.5, .8, z + a.side * 2.6], [3.4, 2.4, 3.4], [0, 2, 0], g);
      for (const y of [3.2, 9.4]) mk(ring(2.05 - y * .02, .09, .45, 14), M.cnIron, [0, y, z], 0, [H2, 0, 0], g);
      for (let i = 0; i < 11; i++) beam([-2.05, 1 + i * .9, z - .3], [-2.05, 1 + i * .9, z + .3], .03, M.nD, g);
      for (const s of [-.3, .3]) beam([-2.05, .4, z + s], [-1.95, 11, z + s], .04, M.nD, g);
      beam([-1.9, 7.6, z - a.side * 1.4], [-3.0, 8.2, z - a.side * 2.2], .05, M.nD, g); mk(blob(.32, .4, .32), M.visG, [-3.0, 7.85, z - a.side * 2.2], 0, 0, g);
    },
    // the lintel: the same slab and boulders, strapped with iron, a winch on top with its jib over the road, lamps hung under it, and the sign
    // the wrecked hauler: the same hull in rusted iron and faded Charter paint, so its sunny side catches the light
    hauler: (g, a, D) => { const h = new THREE.Group(); h.position.set(a.x, 0, a.z); h.rotation.set(0, .5, .12); g.add(h);
      mk(slab(9, 3, 3.6, 9, .14), M.cnHaul, [0, 1.6, 0], 0, 0, h); mk(slab(3.6, 2.6, 3.4, 3, .12), M.cnYel, [-6.6, 1.3, .4], 0, [0, .2, .1], h); mk(slab(2.2, 2.6, 3.2, 2.6, .2), M.cnHaul, [5.4, 1.9, 0], 0, 0, h);
      // the cab windows, both sides and the front
      for (const sz of [-1, 1]) mk(plate(rrect(1.5, 1, .08), .04, .01), M.cnWin, [5.5, 2.5, sz * 1.62], 0, [0, sz > 0 ? 0 : Math.PI, 0], h);
      mk(plate(rrect(2.4, .9, .1), .1, .03), M.visG, [6.5, 2.3, 0], 0, [0, H2, 0], h);
      // round tyres with a tread lip and a painted hub, so they read as wheels from either side
      for (const x of [-3, 0, 3, 5.4]) for (const sz of [-1, 1]) { mk(lathe(hard([[0, -.36], [.66, -.36], [.78, -.24], [.8, 0], [.78, .24], [.66, .36], [0, .36]]), 18), M.cnIron, [x, .55, sz * 1.9], 0, [H2, 0, 0], h);
        mk(lathe(hard([[0, 0], [.4, 0], [.34, .08], [.14, .12], [0, .16]]), 10), M.cnHub, [x, .55, sz * 2.26], 0, [sz * H2, 0, 0], h); }
      for (const sz of [-1, 1]) mk(plate(rrect(1.5, 1.6, .02, 1), .03, 0), M.cnPost2, [-3.6, 1.8, sz * 1.84], 0, [0, sz > 0 ? 0 : Math.PI, D(-.06, .06)], h);
      mk(rbox(.3, 3.2, .3, .05), M.cnIron, [4.6, 3.9, -1], 0, 0, h); for (let i = 0; i < 5; i++) mk(shard(.3, 1.4, 5, .3), M.ore, [-2.5 + i * 1.2 + D(-.3, .3), 3.2, D(-.8, .8)], 0, [D(-.4, .4), 0, D(-.4, .4)], h); },
    archTop: (g, a, D) => {
      mk(slab(4.4, 3, 22, 5, .7), M.rockB, [0, 12.6, 0], 0, [0, 0, .04], g); mk(rock(D), M.rockB, [0, 14.6, -4], [5.6, 3.4, 6.6], [0, 1, 0], g); mk(rock(D), M.rockB, [.4, 14.2, 5], [4.6, 3, 5.6], [0, 2, 0], g);
      for (const z of [-6.5, 0, 6.5]) { mk(rbox(4.7, .22, .45, .04), M.cnIron, [0, 14.15, z], 0, [0, 0, .04], g); for (const sx of [-1, 1]) mk(rbox(.22, 3.2, .45, .04), M.cnIron, [sx * 2.32, 12.6, z], 0, 0, g); }
      // the winch: a drum on two frames, a jib out over the road, the cable down to a hook and an ore bucket
      for (const sz of [-1, 1]) { beam([-1.2, 14.1, 1.4 + sz * .9], [0, 16.2, 1.4 + sz * .9], .09, M.cnYelB, g); beam([1.2, 14.1, 1.4 + sz * .9], [0, 16.2, 1.4 + sz * .9], .09, M.cnYelB, g); }
      mk(can(.55, 1.6), M.cnRust, [0, 15.7, 1.4], 0, [H2, 0, 0], g); mk(ring(.6, .06, 1, 14), M.nD, [0, 15.7, .6], 0, 0, g); mk(ring(.6, .06, 1, 14), M.nD, [0, 15.7, 2.2], 0, 0, g);
      beam([.3, 15.9, 1.4], [5.4, 16.4, 1.2], .1, M.cnYelB, g); beam([.4, 14.2, 1.4], [5.4, 16.4, 1.2], .07, M.cnYelB, g); mk(can(.22, .3), M.nD, [5.4, 16.3, 1.2], 0, [H2, 0, 0], g);
      beam([5.4, 16.1, 1.2], [5.4, 8.0, 1.2], .025, M.nD, g); mk(ring(.18, .05, 1, 10), M.nD, [5.4, 7.85, 1.2], 0, [0, 0, 0], g);
      { const b = new THREE.Group(); b.position.set(5.4, 6.7, 1.2); b.rotation.y = .5; g.add(b); mk(lathe(hard([[0, 0], [.45, 0], [.6, .9], [0, .9]]), 6), M.cnRust, [0, 0, 0], 0, 0, b); for (const s of [-1, 1]) beam([s * .55, .85, 0], [0, 1.1, 0], .025, M.nD, b); for (let i = 0; i < 4; i++) mk(shard(.15, .6, 5, .3), M.ore, [D(-.25, .25), .9, D(-.25, .25)], 0, [D(-.5, .5), 0, D(-.5, .5)], b); }
      // the sign over the road, and two lamps hung under the stone either side of it
      beam([-.2, 11.1, -1.6], [-.2, 9.6, -1.6], .02, M.nD, g); beam([-.2, 11.1, 1.6], [-.2, 9.6, 1.6], .02, M.nD, g);
      { const tl = D(-.04, .04); mk(plate(rrect(4.2, 1.25, .05), .1, .02), M.cnArchSign, [-.5, 9.2, 0], 0, [0, -H2, tl], g); mk(plate(rrect(4.2, 1.25, .05), .1, .02), M.cnArchSign, [0, 9.2, 0], 0, [0, H2, -tl], g); mk(slab(.36, 1.1, 4, 1, .02), M.nD, [-.25, 9.2, 0], 0, [tl, 0, 0], g); }
      for (const z of [-4.4, 4.4]) { beam([0, 11.1, z], [0, 10.3, z], .03, M.nD, g); mk(lathe(hard([[.3, 0], [.25, .1], [0, .24]]), 8), M.cnIron, [0, 10.25, z], 0, 0, g); mk(blob(.36, .44, .36), M.visG, [0, 9.95, z], 0, 0, g); }
      mk(plate(rrect(1.4, 1.9, .02, 1), .03, 0), M.cnPost1, [-2.26, 12.4, -7.5], 0, [0, -H2, .04], g);
    },
  },
  mark: (k, at) => {
    // The arch's own lamps light the road under it; the ground round its feet is kept for its rubble and nothing else is put there.
    if (!MAP.arch) return; const ang = Math.atan2(ROAD.dz, ROAD.dx), g = new THREE.Group(); g.position.set(at[0], 0, at[1]); g.rotation.y = -ang;
    for (const z of [-4.4, 4.4]) k.lamp(g, [0, 9.6, z], 19, LAMP, 1.5); for (const s of [-1, 1]) k.lamp(g, [-3, 6, s * 6.3], 12, LAMP, 1.2);
    for (const s of [-1, 1]) { const q = roadPt(MAP.arch, s * 8.5); k.keep(q[0], q[1], 5); }
    // spilt ore and an upturned cart under the bucket
    k.put(...roadPt(MAP.arch + 5.5, 5.8), -ang + .6, 1.4, g2 => { cart(g2, k.D, false, [0, .5, 0], [1.3, 0, .2]); for (let i = 0; i < 6; i++) mk(shard(.16, .6, 5, .3), M.ore, [k.D(-1.4, 1.4), .15, k.D(-1, 1)], 0, [k.D(-1.4, 1.4), 0, k.D(-1, 1)], g2); });
  },
  dress: k => {
    const D = k.D, ang = Math.atan2(ROAD.dz, ROAD.dx), K = MAP.k || 1, L = ROAD.len, arch = MAP.arch || -99;
    // the pipeline: rusted pipe on timber trestles along the left of the road, broken where something stands in its way
    { let prev: [number, number] | null = null; const side = -7.4;
      for (let s = 18; s < L - 16; s += 6.5) { const [x, z] = roadPt(s, side); const ok = Math.abs(s - arch) > 11 && k.open(x, z, .8, { road: true });
        if (ok) { const pr = prev; k.put(x, z, -ang, .9, g => { for (const sz of [-.55, .55]) beam([0, 0, sz], [0, 1.05, sz * .85], .07, M.wood, g); beam([0, .82, -.62], [0, .82, .62], .06, M.wood, g); mk(ring(.36, .07, 1, 12), M.cnIron, [0, 1.12, 0], 0, [0, H2, 0], g);
            if (pr) tubeTo(g, -6.5, 1.12); if (D() < .22) { beam([0, 1.4, 0], [0, 2.0, 0], .06, M.nS, g); mk(ring(.34, .045, 1, 12), M.pR, [0, 2.05, 0], 0, [H2, 0, 0], g); for (let i = 0; i < 4; i++) beam([0, 2.05, 0], [Math.cos(i * 1.57) * .32, 2.05, Math.sin(i * 1.57) * .32], .025, M.nD, g); } });
          prev = [x, z]; } else prev = null; } }
    function tubeTo(g: THREE.Object3D, dx: number, y: number) { mk(tube([[0, y, 0], [dx * .5, y - .06, 0], [dx, y, 0]], .32, 10), M.cnRustB, 0, 0, 0, g); }
    // pump jacks, nodding out in the open
    { let n = 0; for (let i = 0; i < 60 && n < Math.round(4 * K); i++) { const a = D(0, 6.28), d = D(55, 150) * K, x = Math.cos(a) * d + ROAD.dx * d * .3, z = Math.sin(a) * d; if (!k.open(x, z, 5)) continue; n++; k.moving(x, z, D(0, 6.28), 5, g => pumpJack(g, D, k)); } }
    // a short rail with ore carts, out by the yard
    { for (let i = 0; i < 50; i++) { const a = D(0, 6.28), d = D(52, 80), x = Math.cos(a) * d, z = Math.sin(a) * d, ry = D(0, 6.28), ok = [-8, 0, 8].every(o => k.open(x + Math.cos(ry) * o, z - Math.sin(ry) * o, 1.6)); if (!ok) continue;
      k.put(x, z, ry, 9, g => { for (let j = 0; j < 19; j++) mk(slab(.24, .14, 1.6, 1, .02), M.wood, [-8.1 + j * .9, .07, D(-.05, .05)], 0, [0, D(-.06, .06), 0], g); for (const sz of [-.5, .5]) beam([-8.4, .19, sz], [8.4, .19, sz], .045, M.nS, g);
        mk(slab(.6, .7, 1.8, 1, .05), M.wood, [8.6, .35, 0], 0, 0, g); for (let j = 0; j < 3; j++) mk(rock(D), M.rockB, [9.3, .2, D(-1, 1)], [.6, .45, .6], 0, g);
        cart(g, D, true, [-4.5, .2, 0], [0, 0, 0]); cart(g, D, true, [-2.6, .2, 0], [0, 0, 0]); cart(g, D, false, [9.6, .62, 1.6], [0, .4, 1.5]);
        for (let j = 0; j < 8; j++) mk(shard(.16, .6, 5, .3), M.ore, [D(9, 11), .15, D(.4, 2.6)], 0, [D(-1.4, 1.4), 0, D(-1, 1)], g);
        claim(g, M.cnClaim2, D, 1.2); }); break; } }
    // Charter hoardings facing the road, and claim boards along it and out on the flats
    { let n = 0; for (let s = 30; s < L - 20 && n < 4; s += D(18, 30)) { const off = (n % 2 ? 1 : -1) * D(10, 12), [x, z] = roadPt(s, off), [tx, tz] = roadPt(s - 12, 0); if (Math.abs(s - arch) < 14 || !k.open(x, z, 2)) continue; n++; k.put(x, z, face(x, z, tx, tz) + D(-.2, .2), 2, g => hoarding(g, [M.cnPost1, M.cnPost2, M.cnPost3][n % 3], D)); } }
    { const mats = [M.cnClaim1, M.cnClaim2, M.cnClaim3]; let n = 0; for (let i = 0; i < 90 && n < Math.round(14 * K); i++) { let x: number, z: number, ry: number;
      if (i % 2) { const s = D(14, L - 10), off = (D() < .5 ? -1 : 1) * D(6.5, 9); [x, z] = roadPt(s, off); const t = roadPt(s - 6, 0); ry = face(x, z, t[0], t[1]) + D(-.4, .4); } else { x = D(-170, 170) * K + MAP.out[0] / 2; z = D(-140, 140) * K + MAP.out[1] / 2; ry = D(0, 6.28); }
      if (!k.open(x, z, 1.1, { road: true })) continue; n++; k.put(x, z, ry, 1.1, g => claim(g, mats[n % 3], D)); } }
    // where players spend their time: survey stakes and claim boards by the road, drums and crates by the yards, ore tools by the fields
    k.around('road', Math.round(18 * K), .5, (g, i) => { beam([0, 0, 0], [D(-.05, .05), 1.2, 0], .035, M.wood, g); mk(plate([[0, 0], [.42, .1], [0, .22]], .01, 0), i % 2 ? M.cnYelB : M.red, [0, 1.05, 0], 0, [0, D(0, 3), 0], g); mk(rock(D), M.rockB, [.1, .05, .1], [.25, .18, .25], 0, g); });
    k.around('road', Math.round(6 * K), 1.1, (g, i) => claim(g, [M.cnClaim1, M.cnClaim2, M.cnClaim3][i % 3], D));
    // work lamps round the yards, so at night each yard sits in its own warm light
    k.around('yard', 5, .6, g => { beam([0, 0, 0], [0, 4.6, 0], .07, M.cnIron, g); beam([0, 4.5, 0], [.9, 4.6, 0], .05, M.cnIron, g); mk(lathe(hard([[.32, 0], [.26, .14], [0, .3]]), 8), M.cnIron, [.9, 4.42, 0], 0, [Math.PI, 0, 0], g); mk(blob(.24, .2, .24), M.visG, [.9, 4.3, 0], 0, 0, g); k.lamp(g, [.9, 4.2, 0], 13, LAMP, 1.3); });
    k.around('yard', Math.round(10 * K), 1.6, (g, i) => { const n = 2 + (i % 3); for (let j = 0; j < n; j++) mk(can(.42, 1.1), j % 2 ? M.cnYelB : M.cnRustB, [D(-1, 1), .55, D(-1, 1)], 0, [0, D(0, 3), j === n - 1 && i % 2 ? H2 : 0], g); if (i % 2) mk(rbox(1.2, .9, 1, .06), M.cnRust, [D(-1.2, 1.2), .45, D(-1.2, 1.2)], 0, [0, D(0, 3), 0], g); });
    k.around('site', Math.round(8 * K), 1.4, (g, i) => { cart(g, D, i % 2 === 0, [0, .2, 0], [0, D(0, 3), 0]); beam([1.2, 0, .6], [1.6, 1.1, .9], .04, M.wood, g); mk(rbox(.5, .1, .14, .02), M.cnIron, [1.62, 1.12, .92], 0, [0, 0, .6], g); });
    // round the yard: a stack of spare pipe and a rusted fuel tank on its cradle
    { let n = 0; for (let i = 0; i < 40 && n < 3; i++) { const a = D(0, 6.28), d = D(37, 46), x = Math.cos(a) * d, z = Math.sin(a) * d; if (!k.open(x, z, 2.4, { base: true })) continue; n++;
      k.put(x, z, D(0, 6.28), 2.4, g => { if (n % 2) { for (let j = 0; j < 6; j++) { const row = j < 3 ? 0 : 1, c = j < 3 ? j : j - 3; mk(can(.3, 4.6), M.cnRustB, [0, .3 + row * .52, (c - (row ? .5 : 1)) * .62], 0, [0, 0, H2], g); } beam([-1.6, 0, -1], [-1.6, .5, -1], .05, M.wood, g); }
        else { mk(can(1.1, 4.2), M.cnYelB, [0, 1.5, 0], 0, [0, 0, H2], g); for (const x of [-1.4, 1.4]) mk(slab(.3, .9, 2.2, 1, .04), M.wood, [x, .45, 0], 0, 0, g); mk(ring(1.12, .06, 1, 16), M.cnIron, [.8, 1.5, 0], 0, [0, H2, 0], g); } }); } }
  },
});
/** The head frame over the crossroads, its legs in the corners between the roads; `roadA` is the bearing from the middle out along the first road. Returns the wheels' motion. */
function headFrame(g: THREE.Group, D: Dice, k: Kit, roadA: number) {
  // Four legs stand in the corners between the roads, eleven metres out, and lean in to a deck 22 m up. Nothing crosses a road below 7 m,
  // so whoever walks the crossing walks under it. The wheels on the deck turn all match; the cage hangs high over the Survey Beacon's mast.
  const TOP = 22, LO = 11, HI = 3.4, legs: P3[][] = [];
  for (let i = 0; i < 4; i++) { const a = roadA + Math.PI / 4 + i * H2, c = Math.cos(a), s = Math.sin(a); legs.push([[c * LO, 0, s * LO], [c * HI, TOP, s * HI]]); }
  const at = (i: number, y: number): P3 => { const [a, b] = legs[i], t = y / TOP; return [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]; };
  for (let i = 0; i < 4; i++) { const [a, b] = legs[i];
    mk(rbox(2.2, 1.1, 2.2, .08), M.rockB, [a[0], .3, a[2]], 0, [0, -roadA, 0], g); mk(rbox(1.4, .3, 1.4, .04), M.cnIron, [a[0], .95, a[2]], 0, [0, -roadA, 0], g);
    beam([a[0], .9, a[2]], b, .26, M.cnRustB, g);
    for (let j = 0; j < 3; j++) { const p = at(i, 2 + j * 1.2); mk(rock(D), M.rockB, [p[0] + D(-1.4, 1.4), .15, p[2] + D(-1.4, 1.4)], [D(.3, .6), D(.2, .4), D(.3, .6)], [0, D(0, 3), 0], g); }
    // a ladder up the outside of one leg, and a lamp on a bracket half way up each
    if (i === 1) { const out = [a[0] * .08, 0, a[2] * .08]; for (const sd of [-.32, .32]) { const n = [-a[2] / LO * sd, 0, a[0] / LO * sd]; beam([a[0] + out[0] + n[0], 1, a[2] + out[2] + n[2]], [b[0] + out[0] * .4 + n[0], TOP, b[2] + out[2] * .4 + n[2]], .04, M.nD, g); } }
    const lp = at(i, 8.2); beam(lp, [lp[0] * 1.18, 8.6, lp[2] * 1.18], .05, M.cnIron, g); mk(blob(.34, .4, .34), M.visG, [lp[0] * 1.18, 8.25, lp[2] * 1.18], 0, 0, g); k.lamp(g, [lp[0] * 1.18, 8, lp[2] * 1.18], 17, LAMP, 1.4); }
  // girders round the frame at three heights, crossed with braces above the lowest, and the boards on the lowest, one over each road
  for (const y of [7.4, 13.2, 18.6]) for (let i = 0; i < 4; i++) beam(at(i, y), at((i + 1) % 4, y), .17, M.cnYelB, g);
  for (const [y0, y1] of [[7.4, 13.2], [13.2, 18.6]]) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; beam(at(i, y0), at(j, y1), .08, M.cnIron, g); beam(at(j, y0), at(i, y1), .08, M.cnIron, g); }
  for (let i = 0; i < 4; i++) { const p = at(i, 7.4), q = at((i + 1) % 4, 7.4), m: P3 = [(p[0] + q[0]) / 2, 6.6, (p[2] + q[2]) / 2], f = Math.atan2(m[0], m[2]), tl = D(-.04, .04);
    for (const s of [-1.4, 1.4]) beam([m[0] + Math.cos(f) * s, 7.3, m[2] - Math.sin(f) * s], [m[0] + Math.cos(f) * s, 6.9, m[2] - Math.sin(f) * s], .025, M.nD, g);
    mk(plate(rrect(4.2, 1.25, .05), .1, .02), i % 2 ? M.cnCross2 : M.cnCross, [m[0] * 1.02, m[1], m[2] * 1.02], 0, [0, f, tl], g); }
  // the deck: plank floor on iron, a rail round it, and the two wheels on their bearings with the cables running down to the cage
  mk(rbox(HI * 2 + 1.6, .35, HI * 2 + 1.6, .05), M.cnIron, [0, TOP, 0], 0, [0, -roadA, 0], g); mk(rbox(HI * 2 + 1.2, .14, HI * 2 + 1.2, .02), M.wood, [0, TOP + .24, 0], 0, [0, -roadA, 0], g);
  for (let i = 0; i < 4; i++) { const a = roadA + Math.PI / 4 + i * H2, b = a + H2, r = (HI + .7) * Math.SQRT2; beam([Math.cos(a) * r, TOP + 1.1, Math.sin(a) * r], [Math.cos(b) * r, TOP + 1.1, Math.sin(b) * r], .05, M.cnYelB, g); beam([Math.cos(a) * r, TOP, Math.sin(a) * r], [Math.cos(a) * r, TOP + 1.1, Math.sin(a) * r], .05, M.cnYelB, g); }
  const ax = Math.cos(roadA), az = Math.sin(roadA), wheels: THREE.Group[] = [];
  // the wheels face the first road in, so the walk in from the yard sees them turn
  for (const sd of [-1.3, 1.3]) { const wx = ax * sd, wz = az * sd;
    for (const e of [-.7, .7]) { beam([wx - az * e * 2.6, TOP + .3, wz + ax * e * 2.6], [wx, TOP + 4.2, wz], .14, M.cnYelB, g); }
    const w = new THREE.Group(); w.position.set(wx, TOP + 4.2, wz); w.rotation.y = -roadA + H2; g.add(w); wheels.push(w);
    const hub = new THREE.Group(); w.add(hub);
    mk(ring(3.3, .2, 1, 32), M.cnRust, [0, 0, 0], 0, 0, hub); mk(ring(2.9, .08, 1, 32), M.nD, [0, 0, 0], 0, 0, hub);
    for (let j = 0; j < 10; j++) { const a = j / 10 * Math.PI * 2; beam([0, 0, 0], [Math.cos(a) * 3.2, Math.sin(a) * 3.2, 0], .08, M.cnIron, hub); }
    mk(can(.34, .5), M.cnHub, [0, 0, 0], 0, [H2, 0, 0], hub);
    // the cable off each wheel's rim, straight down to the cage over the middle
    beam([wx, TOP + .9, wz], [wx * .25, 17.3, wz * .25], .035, M.nD, g); }
  // the cage: an iron box with a mesh face, hung under the deck well above the beacon's lamp
  { const c = new THREE.Group(); c.position.set(0, 14.2, 0); c.rotation.y = roadA + .2; g.add(c);
    mk(rbox(1.8, .14, 1.8, .03), M.cnIron, [0, 0, 0], 0, 0, c); mk(rbox(1.8, .14, 1.8, .03), M.cnIron, [0, 2.2, 0], 0, 0, c);
    for (const [x, z] of [[-.85, -.85], [.85, -.85], [.85, .85], [-.85, .85]]) beam([x, 0, z], [x, 2.2, z], .05, M.cnYelB, c);
    for (let j = 0; j < 5; j++) beam([-.85, .4 + j * .38, .86], [.85, .4 + j * .38, .86], .02, M.nD, c);
    for (const s of [-1, 1]) beam([s * .85, 2.2, 0], [0, 3.1, 0], .03, M.nD, c); beam([0, 3.1, 0], [0, 2.2, 0], .03, M.nD, c);
    k.lamp(g, [0, 13.6, 0], 22, LAMP, 1.6); mk(blob(.3, .34, .3), M.visG, [0, 13.9, 0], 0, 0, g); }
  const sp = D(.25, .35);
  return (t: number) => { for (let i = 0; i < wheels.length; i++) (wheels[i].children[0] as THREE.Object3D).rotation.z = (i ? -1 : 1) * t * sp; };
}
/** A winding house: a small corrugated shed on a timber sill with a stack, its door and a lamp facing the frame. */
function windingHouse(g: THREE.Object3D, D: Dice, k: Kit) {
  mk(slab(6.4, .4, 4.6, 2, .05), M.wood, [0, .2, 0], 0, 0, g);
  mk(rbox(6, 3.4, 4.2, .06), M.cnRust, [0, 2.1, 0], 0, 0, g);
  mk(lathe(hard([[0, 0], [3.3, 0], [0, 1.3]]), 4), M.cnIron, [0, 3.8, 0], [1, 1, .72], [0, Math.PI / 4, 0], g);
  mk(plate(rrect(1.4, 2.2, .04), .06, .02), M.nD, [0, 1.4, 2.12], 0, 0, g); mk(plate(rrect(1.5, 1.6, .02, 1), .03, 0), M.cnPost3, [1.9, 2.1, 2.13], 0, [0, 0, D(-.06, .06)], g);
  mk(can(.36, 3.4), M.cnIron, [-2, 5, -1.2], 0, 0, g); mk(ring(.4, .06, 1, 12), M.cnRust, [-2, 6.7, -1.2], 0, [H2, 0, 0], g);
  beam([0, 3.3, 2.1], [.9, 3.5, 2.5], .04, M.cnIron, g); mk(blob(.24, .2, .24), M.visG, [.9, 3.3, 2.5], 0, 0, g); k.lamp(g, [.9, 3.2, 2.6], 12, LAMP, 1.2);
  for (let i = 0; i < 3; i++) mk(can(.42, 1.1), i % 2 ? M.cnYelB : M.cnRustB, [3.6 + D(0, .6), .55, D(-1.5, 1.5)], 0, [0, D(0, 3), 0], g);
}

// Crossing: the same mining country in the morning, dressed along all four roads, with the head frame over the crossroads.
defineArt('crossing', {
  ring: true,
  mark: (k, at) => {
    const rs = k.roads(), q = rs[0], roadA = Math.atan2(q[1] - q[3], q[0] - q[2]);
    k.moving(at[0], at[1], 0, 12, g => headFrame(g, k.D, k, roadA));
    // the winding house out in one corner, facing the frame
    for (const d of [30, 34, 38, 26]) { const a = roadA + Math.PI / 4 + H2 * 2, x = at[0] + Math.cos(a) * d, z = at[1] + Math.sin(a) * d; if (!k.open(x, z, 4.4, { road: true })) continue; k.put(x, z, face(x, z, at[0], at[1]), 4.6, g => windingHouse(g, k.D, k)); break; }
  },
  dress: k => {
    const D = k.D, K = MAP.k || 1, rs = k.roads(), n = rs.length;
    // the pipeline beside every road, on its left going in, broken where something stands in its way and short of the middle
    for (const q of rs) { const L = Math.hypot(q[2] - q[0], q[3] - q[1]), ang = Math.atan2(q[3] - q[1], q[2] - q[0]); let prev = false;
      for (let s = 16; s < L - 24; s += 6.5) { const [x, z] = k.along(q, s, -7.4); if (!k.open(x, z, .8, { road: true })) { prev = false; continue; } const pr = prev;
        k.put(x, z, -ang, .9, g => { for (const sz of [-.55, .55]) beam([0, 0, sz], [0, 1.05, sz * .85], .07, M.wood, g); beam([0, .82, -.62], [0, .82, .62], .06, M.wood, g); mk(ring(.36, .07, 1, 12), M.cnIron, [0, 1.12, 0], 0, [0, H2, 0], g);
          if (pr) mk(tube([[0, 1.12, 0], [-3.25, 1.06, 0], [-6.5, 1.12, 0]], .32, 10), M.cnRustB, 0, 0, 0, g); });
        prev = true; } }
    // a hoarding beside each road facing the walk in, and claim boards along them and out on the flats
    rs.forEach((q, i) => { for (let t = 0; t < 12; t++) { const s = D(30, 70), off = (i % 2 ? 1 : -1) * D(10, 12), [x, z] = k.along(q, s, off), [tx, tz] = k.along(q, s + 12, 0); if (!k.open(x, z, 2)) continue; k.put(x, z, face(x, z, tx, tz) + D(-.2, .2), 2, g => hoarding(g, [M.cnPost1, M.cnPost2, M.cnPost3][i % 3], D)); break; } });
    { const mats = [M.cnClaim1, M.cnClaim2, M.cnClaim3], [cx, cz] = MAP.mid || [0, 0], R = MAP.rad || 200; let c = 0;
      for (let i = 0; i < 160 && c < Math.round(5 * n * K); i++) { const a = D(0, 6.28), d = D(.2, .85) * R, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (!k.open(x, z, 1.1)) continue; c++; k.put(x, z, D(0, 6.28), 1.1, g => claim(g, mats[c % 3], D)); } }
    // pump jacks out in the open, round the ring between the starts
    { const [cx, cz] = MAP.mid || [0, 0], R = MAP.rad || 200; let c = 0; for (let i = 0; i < 90 && c < 2 * n; i++) { const a = D(0, 6.28), d = D(.35, .85) * R, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (!k.open(x, z, 5)) continue; c++; k.moving(x, z, D(0, 6.28), 5, g => pumpJack(g, D, k)); } }
    // where players spend their time: survey stakes and claim boards by every road, drums and lamps by every yard, ore carts by the fields
    k.alongRoads(Math.round(7 * n * K), .5, (g, i) => { beam([0, 0, 0], [D(-.05, .05), 1.2, 0], .035, M.wood, g); mk(plate([[0, 0], [.42, .1], [0, .22]], .01, 0), i % 2 ? M.cnYelB : M.red, [0, 1.05, 0], 0, [0, D(0, 3), 0], g); mk(rock(D), M.rockB, [.1, .05, .1], [.25, .18, .25], 0, g); });
    k.alongRoads(Math.round(2 * n * K), 1.1, (g, i) => claim(g, [M.cnClaim1, M.cnClaim2, M.cnClaim3][i % 3], D));
    k.around('yard', 3 * n, .6, g => { beam([0, 0, 0], [0, 4.6, 0], .07, M.cnIron, g); beam([0, 4.5, 0], [.9, 4.6, 0], .05, M.cnIron, g); mk(lathe(hard([[.32, 0], [.26, .14], [0, .3]]), 8), M.cnIron, [.9, 4.42, 0], 0, [Math.PI, 0, 0], g); mk(blob(.24, .2, .24), M.visG, [.9, 4.3, 0], 0, 0, g); k.lamp(g, [.9, 4.2, 0], 13, LAMP, 1.3); });
    k.around('yard', Math.round(4 * n * K), 1.6, (g, i) => { const c = 2 + (i % 3); for (let j = 0; j < c; j++) mk(can(.42, 1.1), j % 2 ? M.cnYelB : M.cnRustB, [D(-1, 1), .55, D(-1, 1)], 0, [0, D(0, 3), j === c - 1 && i % 2 ? H2 : 0], g); if (i % 2) mk(rbox(1.2, .9, 1, .06), M.cnRust, [D(-1.2, 1.2), .45, D(-1.2, 1.2)], 0, [0, D(0, 3), 0], g); });
    k.around('site', Math.round(3 * n * K), 1.4, (g, i) => { cart(g, D, i % 2 === 0, [0, .2, 0], [0, D(0, 3), 0]); beam([1.2, 0, .6], [1.6, 1.1, .9], .04, M.wood, g); mk(rbox(.5, .1, .14, .02), M.cnIron, [1.62, 1.12, .92], 0, [0, 0, .6], g); });
  },
});
void slab; void rod; void tone; void brush; void sky; void nicks; void frame; void paint;

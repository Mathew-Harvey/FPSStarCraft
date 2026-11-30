// Glass Flats in its own look (theme.ts 'glass'): Veyl country, a plain of salt and glass. White, pale cyan, violet shade, a little gold.
// Props: standing glass pillars, Veyl way stones with their gold glyphs, cracked salt plates pushed up out of the crust, glass fins the wind has
// cut. Landmark: nine tall singing pillars in a ring round the middle of the map, the road running through between two of them. The rock
// spires are glass, the boulders salt, the arch a gate of glass; each keeps the place, size and strength of the plain one. None of the rest is
// solid or a target.
import * as THREE from 'three';
import { M, mk, beam, SHARED } from './gfx';
import { MAP, ROAD, roadPt } from './data';
import { lathe, hard, slab, ring, shard, crag, plate, rrect, blob } from './sculpt';
import { ART, defineArt, paintLater, pen, tone, INK, R, paint, nicks, scrawl, type Kit, type Dice } from './theme-kit';
type P3 = [number, number, number];
const H2 = Math.PI / 2, CYAN: P3 = [.55, .95, 1], GOLD = '#e0b24a';

paintLater(S => {
  // glass: pale cyan, long white glints running up it, violet in the deep facets, an inked edge here and there
  const glass = (base: string) => paint(base, (g, s) => {
    for (let i = 0; i < 9; i++) { const x = R(0, s); g.fillStyle = `rgba(110,90,190,${R(.12, .3)})`; g.fillRect(x, 0, R(20, 70), s); }
    for (let i = 0; i < 14; i++) { const x = R(0, s), w = R(4, 14); pen(g, [[x, s], [x + R(-20, 20), 0]], w, i % 3 ? 'rgba(255,255,255,.75)' : 'rgba(255,255,255,.35)', .2); }
    // the facets: thin ink lines where one face meets the next, and fainter ones inside where a flaw catches the light
    for (let i = 0; i < 7; i++) { const x = (i + R(-.2, .2)) * s / 6; pen(g, [[x, s], [x + R(-12, 12), 0]], 2.5, INK, .1); }
    for (let i = 0; i < 9; i++) { const x = R(0, s), y = R(0, s); pen(g, [[x, y], [x + R(-60, 60), y + R(-90, 90)]], 2, 'rgba(60,90,130,.45)', .2); }
  }, { blot: 0 });
  S('glGlass', glass('#d2f6fa'), { shine: .8, hatch: .12, emis: .08, glass: true });
  S('glGlassV', glass('#dcd8f8'), { shine: .8, hatch: .12, emis: .08, glass: true });
  // the Wheel's crown: the same glass a shade deeper and with no light of its own, so eight great blades do not drown the hub in glare
  S('glBlade', glass('#9fc4de'), { shine: .8, hatch: .3, emis: 0, glass: true });
  S('glBladeV', glass('#aaa4dc'), { shine: .8, hatch: .3, emis: 0, glass: true });
  // salt: white crust, a cyan crackle, grey grit in the cracks
  S('glSalt', paint('#eef0f2', (g, s) => {
    for (let i = 0; i < 26; i++) { let x = R(0, s), y = R(0, s); const pts: number[][] = [[x, y]]; for (let j = 0; j < 4; j++) { x += R(-60, 60); y += R(-60, 60); pts.push([x, y]); } pen(g, pts, R(2, 5), i % 4 ? '#8fb6c4' : INK, .3); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,120,150,${R(.1, .3)})`; g.beginPath(); g.arc(R(0, s), R(0, s), R(3, 12), 0, 7); g.fill(); }
    nicks(g, s, 20, '#ffffff', 50, 4);
  }, { blot: 20 }));
  S('glCrust', paint('#e4e6ea', (g, s) => { for (let i = 0; i < 50; i++) { const y = R(0, s); pen(g, [[0, y], [s, y + R(-10, 10)]], R(2, 6), tone('#e4e6ea', R(.8, 1.1)), .4); } }));
  // a Veyl stone: dusk violet, worn smooth
  S('glStone', paint('#6e6294', (g, s) => { for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(${R(0, 1) < .5 ? '40,30,70' : '200,190,240'},${R(.08, .2)})`; g.beginPath(); g.ellipse(R(0, s), R(0, s), R(20, 80), R(8, 30), R(0, 3), 0, 7); g.fill(); } nicks(g, s, 16, '#c9c0ee', 50, 4); }));
  S('glGold', paint(GOLD, (g, s) => { for (let i = 0; i < 20; i++) pen(g, [[0, R(0, s)], [s, R(0, s)]], R(2, 6), i % 2 ? '#fff0b0' : '#a87a22', .3); nicks(g, s, 12, '#7a5418', 40, 4); }), { shine: .9 });
  // the glyph plate: gold marks of the Veyl on dark violet, in rows, a ring round the middle one
  S('glGlyph', paint('#2c2450', (g, s) => {
    const glyph = (x: number, y: number, k: number) => { const r = s * .07; pen(g, [[x - r, y - r], [x + r * (k % 2 ? 1 : -.2), y], [x - r * .4, y + r]], 9, GOLD, .2); if (k % 3) pen(g, [[x + r * .8, y - r], [x + r * .8, y + r * .6]], 7, GOLD, .2); if (k % 4 === 1) { g.fillStyle = GOLD; g.beginPath(); g.arc(x, y - r * 1.3, r * .25, 0, 7); g.fill(); } };
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) glyph(s * (.18 + i * .21), s * (.2 + row * .3), row * 4 + i);
    pen(g, Array.from({ length: 21 }, (_, i) => { const a = i / 20 * 6.283; return [s * .5 + Math.cos(a) * s * .17, s * .5 + Math.sin(a) * s * .17]; }), 6, GOLD);
    pen(g, [[6, 6], [s - 6, 6], [s - 6, s - 6], [6, s - 6], [6, 6]], 8, GOLD, .1);
  }, { blot: 0 }));
  S('glCore', paint('#bff6ff', (g, s) => { for (let i = 0; i < 8; i++) pen(g, [[0, R(0, s)], [s, R(0, s)]], R(6, 16), '#ffffff', .3); }), { emis: .9, fog: .0016 });
  // the plaque at the gate: the one word of theirs the Charter ever learned to spell
  S('glPlaque', paint('#2c2450', (g, s) => { scrawl(g, 'VEYL', s * .5, s * .3, s * .16, GOLD, .17, 1, s * .7); scrawl(g, 'KEEP THE RING', s * .5, s * .62, s * .08, '#e8e4ff', .15, 1.3, s * .84); scrawl(g, 'WHOLE', s * .5, s * .78, s * .08, '#e8e4ff', .15, 1.3); }));
});

/** Light bent through glass onto the salt: a web of tinted bright lines, laid on the ground and added to it, gone when the sun is. */
let causMat: THREE.ShaderMaterial | null = null;
function caustic(g: THREE.Object3D, D: Dice, r: number, x = 0, z = 0) {
  if (!causMat) causMat = new THREE.ShaderMaterial({ uniforms: { uKey: SHARED.uKey }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; uniform float uKey; varying vec2 vU;
      void main(){ vec2 p=vU*3.2; float w=0.; for(int i=0;i<3;i++){ p+=vec2(sin(p.y*1.7+float(i)),cos(p.x*1.3-float(i)*2.))*.55; w+=pow(1.-abs(sin(p.x*2.)*sin(p.y*2.3)),9.); }
        float m=smoothstep(1.,.35,length(vU)); vec3 c=mix(vec3(.45,.95,1.),vec3(.75,.6,1.),.5+.5*sin(vU.x*3.+vU.y*2.));
        gl_FragColor=vec4(c*min(w,1.3)*m*.6*smoothstep(.7,.95,uKey),1.); }` });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 1.4), causMat); m.rotation.set(-Math.PI / 2, 0, D(0, 6.28)); m.position.set(x, .07, z); g.add(m);
}
/** A six-sided glass prism standing `h` high, `r` round at the foot, leaning and tapering a little, with a cut top. */
const prism = (r: number, h: number, top = .55) => lathe(hard([[0, 0], [r, 0], [r * .96, h * .12], [r * top, h * .86], [r * top * .55, h], [0, h * .97]]), 6);
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
/** A cluster of glass: `n` prisms out of one salt foot, the tallest `h`. */
function glassClump(g: THREE.Object3D, D: Dice, h: number, n: number, spread = 1) {
  mk(crag(spread * 1.1, spread * 1.6, .8, 7, () => D(), 2), M.glSalt, [0, .2, 0], 0, [0, D(0, 3), 0], g);
  caustic(g, D, h * .45 + 1, h * .3 + .8, D(-.5, .5));
  for (let i = 0; i < n; i++) { const a = D(0, 6.28), d = i ? D(.4, 1.2) * spread : 0, hh = i ? h * D(.35, .75) : h, r = hh * D(.07, .11) + .15;
    mk(prism(r, hh), i % 3 === 2 ? M.glGlassV : M.glGlass, [Math.cos(a) * d, 0, Math.sin(a) * d], 0, [Math.cos(a) * D(.05, .3) * (i ? 1 : .3), D(0, 1), Math.sin(a) * D(.05, .3) * (i ? 1 : .3)], g); }
}
/** One of the nine: a tall glass prism on a salt plinth, banded in gold, the glyph plates round its foot, a glowing heart high up. */
function singer(g: THREE.Object3D, D: Dice, k: Kit, h: number) {
  mk(crag(2.6, 3.4, 1.4, 8, () => D(), 2), M.glSalt, [0, .4, 0], 0, [0, D(0, 3), 0], g);
  mk(lathe(hard([[0, 0], [2.3, 0], [2.3, .5], [1.9, .7], [0, .7]]), 6), M.glStone, [0, .9, 0], 0, 0, g);
  const p = new THREE.Group(); p.position.y = 1.5; p.rotation.set(D(-.03, .03), D(0, 1), D(-.03, .03)); g.add(p);
  mk(prism(1.55, h, .5), M.glGlass, [0, 0, 0], 0, 0, p);
  for (const [y, rr] of [[.9, 1.6], [h * .45, 1.28], [h * .62, 1.15]]) mk(ring(rr, .18, 1.6, 6), M.glGold, [0, y, 0], 0, [H2, 0, 0], p);
  // the heart: a fat bead of light where the pillar sings, too big to go dark at a distance
  mk(blob(2.5, 1.5, 2.5), M.glCore, [0, h * .55, 0], 0, 0, p);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5; mk(plate(rrect(1.3, 1.6, .1), .08, .02), M.glGlyph, [Math.cos(a) * 1.62, 2.4, Math.sin(a) * 1.62], 0, [0, -a + H2, 0], p); }
  for (let i = 0; i < 4; i++) { const a = D(0, 6.28); mk(shard(.3, D(1.4, 2.6), 5, .3), M.glGlassV, [Math.cos(a) * 2.2, .5, Math.sin(a) * 2.2], 0, [Math.cos(a) * .5, 0, Math.sin(a) * .5], g); }
  caustic(g, D, 6, 5.5, 0);
  k.lamp(p, [0, h * .55, 0], 22, CYAN, 1.4);
  // and low down, so the salt round its foot sits in a pale pool of its light
  k.lamp(g, [0, 3.2, 0], 13, [.8, .95, 1], 1.3);
}
/** A Veyl way stone: a squat four-sided stone with a gold glyph plate on two faces and a shard of glass set in its top. */
function wayStone(g: THREE.Object3D, D: Dice) {
  mk(lathe(hard([[0, 0], [.75, 0], [.62, 1.7], [.3, 2.2], [0, 2.25]]), 4), M.glStone, [0, 0, 0], 0, [0, Math.PI / 4, D(-.04, .04)], g);
  for (const s of [-1, 1]) mk(plate(rrect(.72, .9, .05), .04, .01), M.glGlyph, [0, 1.0, s * .58], 0, [s * -.07, s > 0 ? 0 : Math.PI, 0], g);
  mk(shard(.18, 1.1, 5, .3), M.glGlass, [0, 2.1, 0], 0, [D(-.2, .2), 0, D(-.2, .2)], g);
  mk(ring(.7, .08, 1, 4), M.glGold, [0, .5, 0], 0, [H2, 0, Math.PI / 4], g);
  for (let i = 0; i < 3; i++) mk(crag(.4, .6, .3, 6, () => D(), 1), M.glSalt, [D(-1, 1), .05, D(-1, 1)], 0, [0, D(0, 3), 0], g);
}
/** Plates of salt crust pushed up out of the flat where it cracked: flat polygons tipped up against each other. */
function saltPlates(g: THREE.Object3D, D: Dice) {
  const n = 3 + Math.floor(D(0, 4));
  for (let i = 0; i < n; i++) { const m = 5 + Math.floor(D(0, 3)), r = D(.9, 1.8), pts: number[][] = []; for (let j = 0; j < m; j++) { const a = j / m * 6.283 + D(-.2, .2), rr = r * D(.7, 1.1); pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
    const a = D(0, 6.28); mk(plate(pts, D(.12, .22), .03), M.glSalt, [Math.cos(a) * D(0, 1.6), D(.1, .4), Math.sin(a) * D(0, 1.6)], 0, [-H2 + D(-.5, .5), a, D(-.35, .35)], g); }
}
/** Fins of glass the wind has cut: thin curved blades all leaning the same way. */
function fins(g: THREE.Object3D, D: Dice) {
  const n = 2 + Math.floor(D(0, 3));
  for (let i = 0; i < n; i++) { const h = D(1.6, 3.6), l = h * D(.6, 1.1), pts = [[0, 0], [l, 0], [l * .82, h * .3], [l * .5, h * .7], [l * .18, h], [0, h * .5]];
    mk(plate(pts, D(.12, .2), .04), i % 2 ? M.glGlassV : M.glGlass, [D(-1.4, 1.4), 0, D(-1, 1) + i * .7], 0, [0, D(-.2, .2), 0], g); }
  mk(crag(.9, 1.3, .4, 6, () => D(), 1), M.glSalt, [0, .05, .6], 0, [0, D(0, 3), 0], g);
  caustic(g, D, 2.6, 0, 2.4);
}

defineArt('glass', {
  rockTx: 'glSalt',
  swap: { straw: 'glCrust' },
  shapes: {
    // the rock spires are glass: a cluster of prisms as high as the spire was
    spire: (g, a, D) => { const gg = new THREE.Group(); gg.position.set(a.x, -.4, a.z); g.add(gg); glassClump(gg, D, a.h + 1, 4, Math.max(.8, a.ww * .45)); },
    // the arch is a gate of glass: two great prisms banded in gold, a lintel of salt with a row of shards along it, the plaque hung under it
    archLeg: (g, a, D) => { const z = a.side * 8.5;
      mk(crag(2.6, 3.2, 1.6, 8, () => D(), 2), M.glSalt, [0, .5, z], 0, [0, D(0, 3), 0], g);
      mk(prism(2.3, 13.5, .78), M.glGlass, [0, 0, z], 0, [0, a.side * .3, a.side * .04], g);
      caustic(g, D, 5, 4.5, z);
      for (const y of [2.2, 7.4]) mk(ring(2.25 - y * .03, .16, 1.5, 6), M.glGold, [0, y, z], 0, [H2, 0, a.side * .3], g);
      for (let i = 0; i < 3; i++) { const b = D(0, 6.28); mk(shard(.35, D(1.6, 3), 5, .3), M.glGlassV, [Math.cos(b) * 2.6, .4, z + Math.sin(b) * 2.6], 0, [Math.cos(b) * .5, 0, Math.sin(b) * .5], g); } },
    archTop: (g, _a, D) => {
      mk(slab(4.2, 2.6, 21, 5, .5), M.glSalt, [0, 12.8, 0], 0, [0, 0, .03], g);
      for (let i = 0; i < 9; i++) mk(prism(D(.4, .7), D(1.6, 3.6), .4), i % 3 ? M.glGlass : M.glGlassV, [D(-1.2, 1.2), 14, -9 + i * 2.25], 0, [D(-.2, .2), D(0, 1), D(-.2, .2)], g);
      mk(slab(4.5, .3, 21.6, 3, .05), M.glGold, [0, 11.45, 0], 0, 0, g);
      for (const z of [-1.4, 1.4]) beam([-.3, 11.4, z], [-.3, 10.2, z], .03, M.glGold, g);
      mk(plate(rrect(.12 * 30, 1.5, .1), .08, .02), M.glPlaque, [-.35, 9.7, 0], 0, [0, -H2, 0], g);
    },
  },
  mark: (k, at) => {
    // Nine singing pillars in a ring round the middle, forty metres out, turned so the road runs through between two of them. Each stands on
    // the first free spot near its place in the ring.
    const D = k.D, ang = Math.atan2(ROAD.dz, ROAD.dx);
    for (let i = 0; i < 9; i++) { const a0 = ang + (i + .5) / 9 * Math.PI * 2 + Math.PI / 18; let done = false;
      for (const dr of [0, -3, 3, -6, 6, -9, 9, -12, 12, -15, 15, 18, 22]) { for (const da of [0, .05, -.05, .1, -.1, .15, -.15, .22, -.22]) { const a = a0 + da, r = 40 + dr, x = at[0] + Math.cos(a) * r, z = at[1] + Math.sin(a) * r; if (!k.open(x, z, 3.4, { road: true, high: true })) continue;
        k.put(x, z, D(0, 6.28), 3.6, g => singer(g, D, k, 16 + D(0, 4))); done = true; break; } if (done) break; } }
  },
  dress: k => {
    const D = k.D, K = MAP.k || 1, L = ROAD.len;
    // way stones along the road, either side by turns
    { let n = 0; for (let s = 14; s < L - 8; s += D(20, 28)) { const side = n % 2 ? 1 : -1, [x, z] = roadPt(s, side * D(6, 7.5)), [tx, tz] = roadPt(s, 0); if (!k.open(x, z, 1, { road: true })) continue; n++; k.put(x, z, face(x, z, tx, tz), 1.2, g => wayStone(g, D)); } }
    // standing glass, out in the open
    { let n = 0; for (let i = 0; i < 160 && n < Math.round(16 * K); i++) { const x = D(-170, 170) * K + MAP.out[0] / 2, z = D(-140, 140) * K + MAP.out[1] / 2, h = D(3, 8); if (!k.open(x, z, 2)) continue; n++; k.put(x, z, D(0, 6.28), 2, g => glassClump(g, D, h, 2 + Math.floor(D(0, 3)), .8)); } }
    // cracked salt plates, everywhere the crust is open, and near the yard
    { let n = 0; for (let i = 0; i < 200 && n < Math.round(30 * K); i++) { const near = i % 4 === 0, a = D(0, 6.28), d = D(40, 60), x = near ? Math.cos(a) * d : D(-170, 170) * K + MAP.out[0] / 2, z = near ? Math.sin(a) * d : D(-140, 140) * K + MAP.out[1] / 2; if (!k.open(x, z, 2.2, { base: true })) continue; n++; k.put(x, z, D(0, 6.28), 2.2, g => saltPlates(g, D)); } }
    // glass fins, all cut the same way by the wind
    { let n = 0; for (let i = 0; i < 160 && n < Math.round(14 * K); i++) { const x = D(-170, 170) * K + MAP.out[0] / 2, z = D(-140, 140) * K + MAP.out[1] / 2; if (!k.open(x, z, 2)) continue; n++; k.put(x, z, .7 + D(-.15, .15), 2, g => fins(g, D)); } }
    // where players spend their time: way stones and small glass along the road, salt plates and glass by the yards, glass round the ore
    k.around('road', Math.round(8 * K), 1.6, g => glassClump(g, D, D(1.4, 2.6), 2 + Math.floor(D(0, 2)), .5));
    k.around('road', Math.round(8 * K), 2, g => saltPlates(g, D));
    k.around('yard', Math.round(8 * K), 1.8, (g, i) => i % 2 ? saltPlates(g, D) : glassClump(g, D, D(2, 3.5), 3, .6));
    k.around('site', Math.round(8 * K), 1.8, (g, i) => i % 2 ? fins(g, D) : glassClump(g, D, D(1.8, 3.2), 3, .6));
  },
});

/** The crown over the Wheel's hub: eight glass blades standing in the gaps between the spokes, 24 m out, leaning in so their tips meet a gold
 *  ring 19 m up; a bead of light hangs in the ring over the Survey Beacon's mast. Nothing comes lower than 15 m over a spoke, so the eight roads
 *  run in under it. `a0` is the bearing from the middle out along the first spoke. */
function crown(k: Kit, at: [number, number], a0: number, n: number) {
  const D = k.D, R0 = 24, TOP = 19, RT = 6.5, lean = Math.atan2(R0 - RT, TOP);
  for (let i = 0; i < n; i++) { const a = a0 + (i + .5) / n * Math.PI * 2, x = at[0] + Math.cos(a) * R0, z = at[1] + Math.sin(a) * R0;
    k.put(x, z, face(x, z, at[0], at[1]), 3.4, g => {
      mk(crag(2.4, 3.2, 1.3, 8, () => D(), 2), M.glSalt, [0, .35, 0], 0, [0, D(0, 3), 0], g);
      mk(lathe(hard([[0, 0], [2.1, 0], [2.1, .5], [1.7, .7], [0, .7]]), 6), M.glStone, [0, .8, 0], 0, 0, g);
      const b = new THREE.Group(); b.position.y = 1.3; b.rotation.x = lean; g.add(b);
      const L = Math.hypot(R0 - RT, TOP) - .4;
      mk(prism(.95, L, .4), i % 2 ? M.glBladeV : M.glBlade, [0, 0, 0], 0, [0, D(0, 1), 0], b);
      for (const y of [1.2, L * .38, L * .62]) mk(ring(.97 - y * .015, .13, 1.5, 6), M.glGold, [0, y, 0], 0, [H2, 0, 0], b);
      mk(plate(rrect(1, 1.4, .1), .08, .02), M.glGlyph, [0, 2.2, -.95], 0, [0, Math.PI, 0], b);
      for (let j = 0; j < 3; j++) { const c = D(0, 6.28); mk(shard(.28, D(1.2, 2.2), 5, .3), M.glGlassV, [Math.cos(c) * 2.1, .4, Math.sin(c) * 2.1], 0, [Math.cos(c) * .5, 0, Math.sin(c) * .5], g); }
      caustic(g, D, 5, 0, 4);
      k.lamp(g, [0, 3, 0], 12, [.8, .95, 1], 1.2);
    }); }
  // the ring the blades hold up, and the bead hung in it on four gold rods
  k.put(at[0], at[1], 0, 2, g => {
    mk(ring(RT + .2, .32, 1.6, 32), M.glGold, [0, TOP + 1.3, 0], 0, [H2, 0, 0], g); mk(ring(RT - .5, .14, 1, 32), M.glGlassV, [0, TOP + 1.6, 0], 0, [H2, 0, 0], g);
    for (let j = 0; j < 4; j++) { const c = a0 + j * H2 + Math.PI / 4; beam([Math.cos(c) * RT, TOP + 1.3, Math.sin(c) * RT], [0, TOP - 1.6, 0], .07, M.glGold, g); }
    mk(blob(1.7, 2.2, 1.7), M.glCore, [0, TOP - 3.6, 0], 0, 0, g); mk(ring(1.75, .12, 1.2, 16), M.glGold, [0, TOP - 3.6, 0], 0, [H2, 0, 0], g);
    for (let j = 0; j < 5; j++) mk(prism(.24, D(1, 1.8), .3), M.glGlass, [D(-.6, .6), TOP - 5.2, D(-.6, .6)], 0, [Math.PI + D(-.3, .3), 0, D(-.3, .3)], g);
    k.lamp(g, [0, TOP - 3.6, 0], 34, CYAN, 1.6);
  });
}

// Wheel: the salt and glass at dusk and through the night, dressed along all eight spokes, with the crown over the hub.
defineArt('wheel', {
  ...ART.glass, ring: true,
  mark: (k, at) => { const q = k.roads()[0]; crown(k, at, Math.atan2(q[1] - q[3], q[0] - q[2]), Math.max(4, k.roads().length)); },
  dress: k => {
    const D = k.D, K = MAP.k || 1, rs = k.roads(), n = rs.length, [cx, cz] = MAP.mid || [0, 0], R = MAP.rad || 200;
    const open = (r: number, cnt: number, fn: (x: number, z: number) => void, base = false) => { let c = 0; for (let i = 0; i < cnt * 12 && c < cnt; i++) { const a = D(0, 6.28), d = Math.sqrt(D(.02, 1)) * R * .88, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (!k.open(x, z, r, { base })) continue; c++; fn(x, z); } };
    // way stones down every spoke, either side by turns, stopping short of the hub
    for (const q of rs) { const L = Math.hypot(q[2] - q[0], q[3] - q[1]); let c = 0; for (let s = 14; s < L - 34; s += D(22, 30)) { const [x, z] = k.along(q, s, (c % 2 ? 1 : -1) * D(6, 7.5)), [tx, tz] = k.along(q, s, 0); if (!k.open(x, z, 1, { road: true })) continue; c++; k.put(x, z, face(x, z, tx, tz), 1.2, g => wayStone(g, D)); } }
    open(2, Math.round(2.5 * n * K), (x, z) => { const h = D(3, 8); k.put(x, z, D(0, 6.28), 2, g => glassClump(g, D, h, 2 + Math.floor(D(0, 3)), .8)); });
    open(2.2, Math.round(4 * n * K), (x, z) => k.put(x, z, D(0, 6.28), 2.2, g => saltPlates(g, D)), true);
    open(2, Math.round(2 * n * K), (x, z) => k.put(x, z, .7 + D(-.15, .15), 2, g => fins(g, D)));
    k.alongRoads(Math.round(2 * n * K), 1.6, g => glassClump(g, D, D(1.4, 2.6), 2 + Math.floor(D(0, 2)), .5));
    k.alongRoads(Math.round(2 * n * K), 2, g => saltPlates(g, D));
    k.around('yard', Math.round(2 * n * K), 1.8, (g, i) => i % 2 ? saltPlates(g, D) : glassClump(g, D, D(2, 3.5), 3, .6));
    k.around('site', Math.round(2 * n * K), 1.8, (g, i) => i % 2 ? fins(g, D) : glassClump(g, D, D(1.8, 3.2), 3, .6));
  },
});

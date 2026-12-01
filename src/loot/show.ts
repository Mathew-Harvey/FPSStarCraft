// How the loot looks and sounds (the rules are src/loot/play.ts): each drop as a small gun in a beam of its grade's colour over a soft ring on
// the ground, the pick-up card, the three gun slots by the ammo count, the rack panel at the barracks, the drops' dots on the map, the grade
// stripe on a found gun's view model, and the landing sound. All of it is for show: every entry point returns at once on the match server
// or in a headless run (g.evq set, or no DOM), and every mesh and material is made the first time it is needed, on dice of its own
// (gfx.ts offDice), so a match nobody plays in makes none of it and its seeded dice never move.
import * as THREE from 'three';
import type { Game } from '../game';
import type { VmPose } from '../core/registry';
import { h as groundH } from '../terrain';
import { offDice, toonMaterial, heldMaterial, M, L_VM } from '../gfx';
import { sfx } from '../audio';
import { UNIT, isWorker, fac } from '../data';
import { GRADES, STOCK, FAMILY_SIDE, describe, canHold, codeParts, gradeIndex, type Item, type GunItem, type Family, type StatLine } from './items';
import { lootOf, itemOf, heldItem, myPid, LOOT, LOOT_SHOW, FAMILY_VM, KIND_FAMILY, familyWord, scrapPay, sideRack, type Drop, type LootState } from './play';
import { PANEL, rackKeyText, refuseWords, takeKey } from './input';
import { fk, keyText } from '../keys';
// ---- Ironhold gun art (stage 6): every found gun drawn from its own code, in the hands, on the ground, on the card and the Rack
import { figure } from '../meshes';
import { gunIcon, gunRecipe, IRON_FAMS, type IronFam } from './gunkit';
import { heldGun } from './gunmesh';
import { gunView } from './gunview';
import { gunFxTick } from './gunfx';
const isIron = (f: string) => IRON_FAMS.includes(f as IronFam);
import { KINDS, STYLE } from '../sides/table';

/** Every look of the drops, in one place. */
export const LOOT_LOOK = {
  /** How big the gun on the ground is against its view model, how high it floats, how far it bobs (m) and how fast it bobs and turns. */
  scale: 1.15, ironScale: 1, height: .55, bob: .08, bobHz: .35, spin: 1.1,
  /** A Tuning or Graft: drawn this much larger than its model, floating higher, bobbing further and turning slower than a gun. */
  sideScale: 3.4, sideHeight: 1.4, sideBob: .14, sideSpin: .6,
  /** The beam: how tall, how wide at the foot and at the top (m), and how bright, by grade (Issue to One-off). */
  beamH: [2.2, 2.8, 3.4, 4.4, 5.6], beamR: [.11, .26], beamA: [.5, .6, .7, .85, 1],
  /** The ring on the ground: radius (m) and how bright; the soft disc inside it. */
  ringR: .85, ringA: .75, discA: .3,
  /** The last seconds a drop blinks before it fades. */
  blinkT: 6,
  /** Dots on the map: radius in map pixels for a drop and for a dead player's guns. */
  dot: 4.2, bigDot: 6.5,
  /** How loud a landing is at the drop (the game's own fall-off by distance does the rest). */
  landVol: .85,
};
const live = (g: Game) => !g.evq && !g.noRender && typeof document !== 'undefined';
const gradeOf = (code: number) => Math.max(0, gradeIndex(codeParts(code).grade));
const colorOf = (code: number) => GRADES[gradeOf(code)].color;

interface Show {
  meshes: Map<number, THREE.Group>; card: HTMLElement | null; cardKey: string; slots: HTMLElement | null; slotsKey: string;
  rack: HTMLElement | null; rackKey: string; stripes: Record<string, THREE.Mesh[]>;
}
const SHOWS = new WeakMap<Game, Show>();
const showOf = (g: Game): Show => { let s = SHOWS.get(g); if (!s) SHOWS.set(g, s = { meshes: new Map(), card: null, cardKey: '', slots: null, slotsKey: '', rack: null, rackKey: '', stripes: {} }); return s; };

// ---------------------------------------------------------------- the landing sound
LOOT_SHOW.refused = (g: Game) => { if (!live(g)) return; sfx.deny(); if (g.loot) g.loot.note = 'The server did not hand that gun over: someone was quicker, or the rack said no.'; };
LOOT_SHOW.landed = (g: Game, d: Drop) => { if (!live(g)) return; const v = g.vol(new THREE.Vector3(d.x, 0, d.z)) * LOOT_LOOK.landVol; if (v > .03) sfx.drop(v, gradeOf(d.code)); };

// ---------------------------------------------------------------- the meshes
/** A small toy of each family, from plain shapes in the game's own materials. */
export function familyModel(f: Family): THREE.Group {
  const g = new THREE.Group(), box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
  const can = (r: number, l: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 10), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, z); g.add(o); return o; };
  if (f === 'rifle' || f === 'burst') {
    box(.1, .15, .5, M.gunm, 0, 0, .05); box(.125, .12, .3, f === 'burst' ? M.pO || M.pY : M.pY, 0, .005, -.26); can(.028, .34, M.gunB, 0, .02, -.56); box(.07, .22, .11, M.pS, 0, -.17, -.04);
    box(.08, .2, .09, M.lea, 0, -.14, .2); box(.085, .14, .28, M.lea, 0, -.01, .44); if (f === 'burst') for (const x of [-.03, 0, .03]) can(.014, .1, M.bS, x, .02, -.76);
  } else if (f === 'scatter') {
    box(.135, .175, .5, M.gunm, 0, 0, .05); for (const x of [-.046, .046]) can(.044, .62, M.gunB, x, .03, -.5); box(.155, .1, .26, M.lea, 0, -.07, -.42); box(.1, .15, .3, M.fabT || M.lea, 0, -.02, .42); box(.08, .2, .1, M.lea, 0, -.14, .22);
  } else if (f === 'long') {
    box(.09, .14, .7, M.gunm, 0, 0, .02); can(.022, .9, M.gunB, 0, .02, -.75); can(.042, .42, M.gunB, 0, .13, -.08); box(.06, .14, .12, M.pS, 0, -.13, -.02); box(.08, .16, .3, M.lea, 0, -.02, .46); box(.07, .2, .1, M.lea, 0, -.13, .22);
  } else if (f === 'pistol') {
    box(.085, .12, .34, M.pW || M.gunm, 0, .02, -.08); can(.028, .14, M.gunB, 0, .03, -.3); box(.07, .2, .1, M.lea, 0, -.12, .04); box(.06, .025, .2, M.pR || M.pY, 0, .088, -.06);
  } else if (FAMILY_SIDE[f] === 1) {
    // A Tuning: singing crystal on a shell collar. Each family has its own outline, so that it reads at 15 m as it turns:
    // Edge a sword (long blade and cross guard), Reed a tube under a round lens, Bow an arc with its string, Chime a bell under an arch, Pipe two tall pipes with lit tops.
    const C = M.crys || M.teal, S = M.vG || M.teal, add = (o: THREE.Mesh, x = 0, y = 0, z = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.z = rz; g.add(o); return o; };
    if (f === 'edge') { const bl = add(new THREE.Mesh(new THREE.OctahedronGeometry(.1, 0), C), 0, .08); bl.scale.set(.7, 3.2, .35); add(new THREE.Mesh(new THREE.BoxGeometry(.34, .05, .07), S), 0, -.2); add(new THREE.Mesh(new THREE.BoxGeometry(.05, .12, .05), S), 0, -.28); }
    else if (f === 'reed') { add(new THREE.Mesh(new THREE.CylinderGeometry(.035, .05, .4, 8), S), 0, -.08); const l = add(new THREE.Mesh(new THREE.TorusGeometry(.13, .035, 8, 20), C), 0, .2); l.rotation.y = 0; add(new THREE.Mesh(new THREE.CircleGeometry(.1, 16), M.teal || C), 0, .2); }
    else if (f === 'bow') { add(new THREE.Mesh(new THREE.TorusGeometry(.3, .035, 6, 24, Math.PI), C), -.08, 0, 0, -Math.PI / 2); add(new THREE.Mesh(new THREE.BoxGeometry(.015, .6, .015), S), -.08, 0); const n = add(new THREE.Mesh(new THREE.OctahedronGeometry(.06, 0), S), .05, 0); n.scale.set(3, .6, .6); }
    else if (f === 'chime') { add(new THREE.Mesh(new THREE.CylinderGeometry(.07, .2, .26, 12, 1, true), C), 0, -.06); add(new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 6), S), 0, -.2); add(new THREE.Mesh(new THREE.TorusGeometry(.12, .025, 6, 16, Math.PI), S), 0, .1); }
    else for (const s of [-1, 1]) { add(new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, s < 0 ? .56 : .44, 8), C), s * .08, s < 0 ? 0 : -.06); add(new THREE.Mesh(new THREE.SphereGeometry(.06, 8, 6), M.teal || C), s * .08, s < 0 ? .3 : .18); add(new THREE.Mesh(new THREE.BoxGeometry(.26, .05, .06), S), 0, -.18); }
  } else {
    // A Graft: a fleshy knot grown into its family's part, each with its own outline: Fang one great curved tooth, Tusk two long horns curving up,
    // Quill a fan of five spines, Gland a flask-shaped sac with a long spout, Sac a big lumpy ball ringed with pods.
    const H = M.gH || M.gS, B = M.gS || M.gH, add = (o: THREE.Mesh, x = 0, y = 0, rz = 0) => { o.position.set(x, y, 0); o.rotation.z = rz; g.add(o); return o; };
    if (f === 'fang') { add(new THREE.Mesh(new THREE.SphereGeometry(.1, 8, 6), H), 0, -.22); const t = add(new THREE.Mesh(new THREE.ConeGeometry(.12, .5, 6), B), .04, .06, -.25); t.scale.z = .6; }
    else if (f === 'tusk') { add(new THREE.Mesh(new THREE.SphereGeometry(.1, 8, 6), H), 0, -.22); for (const s of [-1, 1]) { const t = add(new THREE.Mesh(new THREE.TorusGeometry(.26, .06, 6, 16, Math.PI * .62), B), s * .26, -.24, s < 0 ? Math.PI * .38 : 0); if (s < 0) t.rotation.y = Math.PI; } }
    else if (f === 'quill') { add(new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 6), H), 0, -.24); for (const a of [-.9, -.45, 0, .45, .9]) add(new THREE.Mesh(new THREE.ConeGeometry(.022, .5, 5), B), Math.sin(a) * .25, -.24 + Math.cos(a) * .25, -a); }
    else if (f === 'gland') { const b = add(new THREE.Mesh(new THREE.SphereGeometry(.16, 10, 8), B), 0, -.12); b.scale.set(1, 1.15, 1); add(new THREE.Mesh(new THREE.CylinderGeometry(.03, .05, .3, 6), H), 0, .18); add(new THREE.Mesh(new THREE.TorusGeometry(.045, .015, 5, 10), H), 0, .33); }
    else { add(new THREE.Mesh(new THREE.DodecahedronGeometry(.2, 0), B), 0, 0); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; add(new THREE.Mesh(new THREE.SphereGeometry(.07, 7, 5), H), Math.cos(a) * .25, Math.sin(a) * .25); } }
  }
  // A Tuning or Graft is smaller than a gun by nature: it is drawn much larger and stands upright, so its outline reads at 15 m.
  if (FAMILY_SIDE[f] !== 0) g.scale.setScalar(LOOT_LOOK.sideScale);
  return g;
}
const MODELS = new Map<Family, THREE.Group>();
const BEAM_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
const BEAM_FS = 'uniform vec3 uColor; uniform float uA; varying vec2 vUv; void main(){ float k = pow(1.0 - vUv.y, 1.6) * (0.55 + 0.45 * smoothstep(0.0, 0.08, vUv.y)); gl_FragColor = vec4(uColor * k * uA, 1.0); }';
const RING_FS = 'uniform vec3 uColor; uniform float uA; uniform float uDisc; varying vec2 vUv; void main(){ float r = length(vUv - 0.5) * 2.0; float ring = smoothstep(0.78, 0.88, r) * (1.0 - smoothstep(0.92, 1.0, r)); float disc = (1.0 - smoothstep(0.0, 0.9, r)) * uDisc; gl_FragColor = vec4(uColor * (ring + disc) * uA, 1.0); }';
const glow = (fs: string, color: string, a: number, extra: Record<string, THREE.IUniform> = {}) => new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color(color) }, uA: { value: a }, ...extra }, vertexShader: BEAM_VS, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

/** A drop's group: the turning gun, its beam and its ring. Made inside offDice. */
function dropMesh(d: Drop): THREE.Group {
  const it = itemOf(d.code), gi = gradeOf(d.code), color = colorOf(d.code), L = LOOT_LOOK, root = new THREE.Group(), iron = isIron(it.family);
  // an Ironhold gun is its own model, from its code (src/loot/gunmesh.ts); a Tuning or a Graft is its family's model
  let tpl = iron ? null : MODELS.get(it.family); if (!iron && !tpl) MODELS.set(it.family, tpl = familyModel(it.family));
  const side = FAMILY_SIDE[it.family] !== 0, gun = iron ? heldGun(d.code) : tpl!.clone(); if (iron) gun.scale.setScalar(L.ironScale); else gun.scale.multiplyScalar(L.scale); gun.rotation.z = side ? 0 : .5; const spin = new THREE.Group(); spin.add(gun); spin.position.y = side ? L.sideHeight : L.height; root.add(spin);
  // a band of the grade's colour (on a Tuning or Graft, a ring round its foot), so its grade reads on the thing itself too; an Ironhold gun shows its grade in its own parts
  if (!iron) { const band = side ? new THREE.Mesh(new THREE.TorusGeometry(.13, .03, 6, 18), toonMaterial(null, { color, emis: .85, hatch: 0 })) : new THREE.Mesh(new THREE.BoxGeometry(.16, .17, .05), toonMaterial(null, { color, emis: .85, hatch: 0 }));
    if (side) { band.rotation.x = Math.PI / 2; band.position.set(0, -.3, 0); } else band.position.set(0, 0, -.1); gun.add(band); }
  const h = L.beamH[gi] * (d.big ? 1.25 : 1), beam = new THREE.Mesh(new THREE.CylinderGeometry(L.beamR[1], L.beamR[0], h, 16, 1, true), glow(BEAM_FS, color, L.beamA[gi]));
  beam.position.y = h / 2; root.add(beam);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(L.beamR[0] * .35, L.beamR[0] * .25, h * .8, 8, 1, true), glow(BEAM_FS, '#ffffff', L.beamA[gi] * .55)); core.position.y = h * .4; root.add(core);
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(L.ringR * 2, L.ringR * 2), glow(RING_FS, color, L.ringA, { uDisc: { value: L.discA } })); ring.rotation.x = -Math.PI / 2; ring.position.y = .05; root.add(ring);
  root.userData = { spin, beam, core, ring, side, base: [L.beamA[gi], L.beamA[gi] * .55, L.ringA] };
  root.position.set(d.x, 0, d.z); return root;
}
function tickMeshes(g: Game, L: LootState, S: Show, dt: number) {
  const seen = new Set<number>(), t = g.time;
  for (const d of L.drops) {
    seen.add(d.id); let m = S.meshes.get(d.id);
    if (!m) { m = offDice(() => dropMesh(d)); m.position.y = Math.max(0, groundH(d.x, d.z)); S.meshes.set(d.id, m); g.scene.add(m); }
    const u = m.userData, k = d.t < LOOT_LOOK.blinkT ? (Math.sin(t * (6 + (LOOT_LOOK.blinkT - d.t) * 2)) > -.2 ? 1 : .25) * Math.min(1, d.t / .6) : 1, near = L.look === d.id ? 1.35 : 1;
    const LL = LOOT_LOOK; u.spin.rotation.y += dt * (u.side ? LL.sideSpin : LL.spin); u.spin.position.y = (u.side ? LL.sideHeight : LL.height) + Math.sin(t * Math.PI * 2 * LL.bobHz + d.id) * (u.side ? LL.sideBob : LL.bob);
    u.beam.material.uniforms.uA.value = u.base[0] * k * near; u.core.material.uniforms.uA.value = u.base[1] * k * near; u.ring.material.uniforms.uA.value = u.base[2] * k * near;
    u.spin.visible = k > .3 || d.t > .6;
  }
  for (const [id, m] of S.meshes) if (!seen.has(id)) { g.scene.remove(m); m.traverse(o => { const q = o as THREE.Mesh; if (q.isMesh && !q.userData.shared) { q.geometry.dispose(); if ((q.material as THREE.Material).type === 'ShaderMaterial' && (q.material as any).uniforms?.uA) (q.material as THREE.Material).dispose(); } }); S.meshes.delete(id); }
}

// ---------------------------------------------------------------- the view model
const STRIPE: Record<string, [number, number, number, number]> = { rifle: [.054, .05, .05, .34], scatter: [.07, .06, .05, .36], long: [.048, .05, .02, .5], pistol: [.045, .055, -.08, .24] };
/** A found gun in the hands: its family's view model (the burst rifle uses the rifle's), posed as that family's stock gun is. */
export function foundView(g: Game, pose: VmPose, rl: number, it: GunItem) {
  if (live(g) && isIron(it.family)) { gunView(g, pose, it, (g as any).lampDt || 1 / 60); return; }   // its own model and animations (src/loot/gunview.ts)
  const key = FAMILY_VM[it.family], v = g.vm[key]; if (!v) return;
  if (key === 'scatter') { const cd = it.cd, pump = g.fireCd > 0 ? Math.sin(Math.min(1, (cd - g.fireCd) / (cd * .8)) * Math.PI) : 0; pose(v, 0, 0, rl * .12 + g.ads * .16); v.userData.mag.position.z = -.42 + pump * .12 + (rl > 0 ? Math.abs(Math.sin(g.reloadT * 9)) * .1 : 0); }
  else { const m = v.userData.mag; if (v.userData.magY === undefined) v.userData.magY = m.position.y; const long = key === 'long'; pose(v, g.ads, 0, rl * .14 + (long && g.fireCd > 0 ? Math.sin(Math.min(1, 1 - g.fireCd / it.cd) * Math.PI) * .05 * (1 - g.ads * .6) : 0)); m.position.y = v.userData.magY - (rl > .5 ? (rl - .5) * .5 : 0); }
  if (!live(g)) return; const S = showOf(g);
  if (!S.stripes[key]) S.stripes[key] = offDice(() => { const [x, y, z, l] = STRIPE[key], out: THREE.Mesh[] = [];
    for (const sx of [-1, 1]) { const s = new THREE.Mesh(new THREE.BoxGeometry(.005, .018, l), heldMaterial(toonMaterial(null, { color: '#ffffff', emis: .4, hatch: 0 })) as THREE.ShaderMaterial); s.position.set(sx * x, y, z); s.layers.set(L_VM); v.add(s); out.push(s); }
    // a small lamp of the grade's colour on top, at the back, where the eye passes it
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(.022, .012, .022), heldMaterial(toonMaterial(null, { color: '#ffffff', emis: .5, hatch: 0 })) as THREE.ShaderMaterial); lamp.position.set(0, y + .05, z + l * .4); lamp.layers.set(L_VM); v.add(lamp); out.push(lamp);
    return out; });
}
function tickStripes(g: Game, S: Show) {
  const it = heldItem(g), key = it && it.kind === 'gun' ? FAMILY_VM[it.family] : '';
  for (const k in S.stripes) for (const s of S.stripes[k]) { s.visible = k === key; if (s.visible) (s.material as THREE.ShaderMaterial).uniforms.uColor.value.set(colorOf(it!.code)); }
}

// ---------------------------------------------------------------- the DOM
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
function el(cls: string): HTMLElement | null { const host = document.getElementById('hudMain'); if (!host) return null; const e = document.createElement('div'); e.className = cls; e.hidden = true; host.appendChild(e); return e; }
/** The gun this body would compare a drop with: the drawn found gun of the same sort, else the body's own gun as its family's stock. */
function compareWith(g: Game, it: Item): { other: Item; label: string } {
  const me = g.me!, held = heldItem(g);
  if (held && (held.kind === 'gun') === (it.kind === 'gun')) return { other: held, label: held.name };
  const own = KIND_FAMILY[me.kind];
  if (it.kind === 'gun' && own) return { other: STOCK[own], label: `your ${STOCK[own].name}` };
  return { other: STOCK[it.family], label: `a stock ${familyWord(it.family)}` };
}
/** A Tuning or Graft's card for the body that would carry it: the body's own attack with the item's numbers on it (src/loot/items.ts sideRows:
 *  hit, time between uses, resonance or gland, vent or refill, timing window, focus spread, weak point, reach), against the same attack as it is
 *  now (bare, or with the Tuning or Graft drawn now). Null when the body cannot hold it. */
export function ownAttackCard(kind: string, it: Item, now: Item | null): { dps: StatLine; stats: StatLine[]; label: string } | null {
  if (it.kind === 'gun' || !canHold(kind, it) || !KINDS[kind]) return null;
  const base = now && now.kind !== 'gun' && now.family === it.family ? now : STOCK[it.family], card = describe(it, base, kind);
  const name = `${UNIT[kind as keyof typeof UNIT]?.name || 'body'}'s ${STYLE[KINDS[kind].style].name.toLowerCase()}`;
  return { dps: card.stats.find(s => s.key === 'dps')!, stats: card.stats.filter(s => s.key !== 'dps'), label: base !== STOCK[it.family] ? `your ${name} with the ${base.name}` : `your ${name}, bare` };
}
/** The lines a card shows, in order: the ones a player weighs first. */
const CARD_KEYS = ['dmg', 'pellets', 'burst', 'rate', 'mag', 'reload', 'crit'];
/** A Tuning or Graft's lines (every one of them; its card has no fire rate or pellets). */
const SIDE_KEYS = ['dmg', 'cd', 'mag', 'reload', 'win', 'spread', 'crit', 'reach'];
function statRows(stats: StatLine[]): string {
  return (stats.some(s => s.key === 'win') ? SIDE_KEYS : CARD_KEYS).map(k => stats.find(s => s.key === k)).filter(Boolean).map(s => {
    const arrow = s!.delta === 0 ? '<i class="eq">=</i>' : s!.good ? `<i class="up">&#9650; ${esc(s!.deltaText)}</i>` : `<i class="dn">&#9660; ${esc(s!.deltaText)}</i>`;
    return `<div class="lr"><span>${esc(s!.label)}</span><b>${esc(s!.value)}</b>${arrow}</div>`;
  }).join('');
}
const gradeBar = (gi: number, color: string) => `<div class="lgb">${GRADES.map((G, i) => `<i style="${i <= gi ? `background:${color}` : ''}"></i>`).join('')}</div>`;

function tickCard(g: Game, L: LootState, S: Show) {
  const d = L.look ? L.drops.find(x => x.id === L.look) : null, me = g.me;
  if (!S.card) S.card = el('lootcard'); const c = S.card; if (!c) return;
  if (!d || !me || L.rackOpen) { if (!c.hidden) c.hidden = true; S.cardKey = ''; return; }
  const it = itemOf(d.code), cw = compareWith(g, it), held = heldItem(g), own = ownAttackCard(me.kind, it, held), other = cw.other, label = own ? own.label : cw.label, slots = L.carry[myPid(g)]?.slots || [0, 0], full = !!(slots[0] && slots[1]);
  const key = [d.id, other.code, label, full, held?.code ?? 0, L.asked[d.id] !== undefined, me.kind].join('|'); if (key === S.cardKey) { c.hidden = false; return; } S.cardKey = key;
  const gi = gradeOf(d.code), G = GRADES[gi], card = describe(it, other), dps = own ? own.dps : card.stats.find(s => s.key === 'dps')!, wrong = !canHold(me.kind, it);
  if (own) card.stats = own.stats;
  const out = full ? (held ? held : itemOf(slots[0])) : null;
  c.style.setProperty('--gc', G.color); c.className = `lootcard g${gi}`;
  c.innerHTML = `<div class="lch"><div class="lcg c">${esc(G.name)} · ${esc(card.kind)}</div><div class="lcn d">${esc(it.name)}</div>${gradeBar(gi, G.color)}<div class="lcm c">${esc(it.maker)} · ${esc(familyWord(it.family))}</div></div>${gunPic(d.code, 300, 92)}`
    + `<div class="lcd"><b class="d">${esc(dps.value)}</b><span class="c">damage a second</span>${dps.delta === 0 ? '' : `<i class="${dps.good ? 'up' : 'dn'}">${dps.good ? '&#9650;' : '&#9660;'} ${esc(dps.deltaText)}</i>`}</div>`
    + `<div class="lcs">${statRows(card.stats)}</div>`
    + (it.tricks.length ? `<div class="lct">${it.tricks.map(t => `<div><b class="c">${esc(t.name)}</b> ${esc(t.text)}</div>`).join('')}</div>` : '')
    + `<div class="lcv c">against ${esc(label)}</div>`
    + (wrong ? `<div class="lcw c">Wrong hands: a ${esc(UNIT[me.kind].name)} cannot use it. Carry it for another body, or rack it.</div>` : '')
    + (full ? `<div class="lcv c">E swaps it for your ${esc(out!.name)}, which drops here</div>` : '');
  c.hidden = false;
}
/** The comparison card for a gun on the rack (the in-match rack panel and the menu's Rack screen, src/loot/front.ts): its grade, maker, every
 *  stat against its family's stock gun and its tricks. 0 is the empty card. `extra` goes at the foot (the menu puts its buttons there). */
export function rackDetail(code: number, extra = ''): string {
  if (!code) return `<div class="rd none c">Pick one</div>`;
  const it = itemOf(code), d = describe(it, STOCK[it.family]), G = GRADES[gradeOf(code)];
  return `<div class="rd" style="--gc:${G.color}"><div class="lcg c">${esc(G.name)} · ${esc(d.kind)}</div><div class="lcn d">${esc(it.name)}</div>${gradeBar(gradeOf(code), G.color)}<div class="lcm c">${esc(it.maker)} · ${esc(familyWord(it.family))} · ${esc(d.better)}</div>${gunPic(code, 300, 92)}<div class="lcs">${statRows(d.stats)}</div>${it.tricks.length ? `<div class="lct">${it.tricks.map(t => `<div><b class="c">${esc(t.name)}</b> ${esc(t.text)}</div>`).join('')}</div>` : ''}<div class="lcv c">against a stock ${esc(familyWord(it.family))}</div>${extra}</div>`;
}
/** A rack card (one place of the rack's grid): grade stripe, short name, grade and tricks. `tag` goes before the grade (Bringing, Brought). */
export function rackCard(code: number, i: number, sel: boolean, tag = '', empty = ''): string {
  if (!code) return `<div class="rc empty${sel ? ' sel' : ''}" data-i="${i}"><span class="c">${esc(empty)}</span></div>`;
  const it = itemOf(code), G = GRADES[gradeOf(code)];
  return `<div class="rc${sel ? ' sel' : ''}${tag ? ' tagged' : ''}" data-i="${i}" style="--gc:${G.color}"><i></i>${gunPic(code, 120, 34)}<b class="c">${esc(shortName(it))}</b><small class="c">${tag ? `<em>${esc(tag)}</em> · ` : ''}${esc(G.name)}${it.tricks.length ? ' · ' + esc(it.tricks.map(t => t.name).join(', ')) : ''}</small></div>`;
}
/** The drawn side-on picture of an Ironhold gun (src/loot/gunkit.ts gunIcon), '' for a Tuning or a Graft. Kept by code and size. */
const PICS = new Map<string, string>();
function gunPic(code: number, w: number, h: number): string {
  if (!isIron(itemOf(code).family)) return ''; const k = `${code}|${w}`; let p = PICS.get(k);
  if (p === undefined) { p = `<div class="gunpic">${gunIcon(code, undefined, w, h)}</div>`; PICS.set(k, p); if (PICS.size > 400) PICS.delete(PICS.keys().next().value!); }
  return p;
}
/** The short name a slot shows: a One-off's own name, else its family. */
const shortName = (it: Item) => it.grade === 'oneoff' ? it.name : familyWord(it.family);
function tickSlots(g: Game, L: LootState, S: Show) {
  const me = g.me; if (!S.slots) S.slots = el('lootslots'); const e = S.slots; if (!e) return;
  const c = me ? L.carry[myPid(g)] : null; if (!me || !c || (!c.slots[0] && !c.slots[1]) || g.cmd.on) { if (!e.hidden) e.hidden = true; S.slotsKey = ''; return; }
  const own = (L.rackOpen ? 'rack' : '') + (isWorker(me.kind) ? 'w' : ''), key = [c.slots[0], c.slots[1], c.drawn, me.kind, own].join('|'); if (key === S.slotsKey) { e.hidden = false; return; } S.slotsKey = key;
  const stockName = (UNIT[me.kind] as any) && (g.weapon() && !heldItem(g) ? g.weapon()!.name : (me.kind in KIND_FAMILY ? STOCK[KIND_FAMILY[me.kind]].name : 'Own'));
  const cell = (n: number, inner: string, cls: string, color: string) => `<div class="${cls}" style="--gc:${color}"><b class="d">${n}</b>${inner}</div>`;
  let html = cell(1, `<span class="c">${esc(isWorker(me.kind) ? 'Tools' : stockName || 'Own')}</span><small class="c">Stock</small>`, c.drawn === 0 ? 'on' : '', '#9a9a94');
  for (let i = 0; i < 2; i++) {
    const code = c.slots[i]; if (!code) { html += cell(i + 2, `<span class="c">Empty</span><small class="c">&nbsp;</small>`, 'none', '#3a3648'); continue; }
    const it = itemOf(code), G = GRADES[gradeOf(code)], wrong = isWorker(me.kind) || !canHold(me.kind, it);
    html += cell(i + 2, `<span class="c">${esc(shortName(it))}</span><small class="c">${wrong ? 'Wrong hands' : esc(G.name)}</small>`, (c.drawn === i + 1 ? 'on ' : '') + (wrong ? 'wrong' : ''), G.color);
  }
  e.innerHTML = html; e.hidden = false;
}
function tickRack(g: Game, L: LootState, S: Show) {
  if (!S.rack) { S.rack = el('lootrack'); S.rack?.addEventListener('pointerdown', ev => { const t = (ev.target as HTMLElement).closest('[data-i],[data-k]') as HTMLElement | null; if (!t) return; ev.preventDefault();
    if (t.dataset.i !== undefined) { const L2 = g.loot; if (L2) { if (L2.rackSel === +t.dataset.i) g.pressed.add(takeKey()); else { L2.rackSel = +t.dataset.i; L2.scrapArm = ''; sfx.tick(); } } } else if (t.dataset.k) g.pressed.add(t.dataset.k); }); }
  const e = S.rack, me = g.me; if (!e) return;
  if (!L.rackOpen || !me) { if (!e.hidden) e.hidden = true; S.rackKey = ''; return; }
  const rack = L.rack, items = rack ? sideRack(g, rack.list()) : [], c = L.carry[myPid(g)] || { slots: [0, 0] }, cap = rack ? rack.cap : 24;
  const key = [L.rackSel, L.scrapArm, L.note, c.slots.join(','), ((c as any).brought || []).join(','), items.map(i => i.id).join(','), me.kind, rack?.persistent, g.lootRule].join('|'); if (key === S.rackKey) return; S.rackKey = key;
  const card = (i: number, code: number, empty: string) => {
    if (!code) return `<div class="rc empty${L.rackSel === i ? ' sel' : ''}" data-i="${i}"><span class="c">${empty}</span></div>`;
    const it = itemOf(code), G = GRADES[gradeOf(code)], wrong = !canHold(me.kind, it);
    const tag = i < PANEL.held ? ((c as any).brought?.[i] ? 'Brought' : '') : '';
    return `<div class="rc${L.rackSel === i ? ' sel' : ''}${wrong ? ' wrong' : ''}" data-i="${i}" style="--gc:${G.color}"><i></i>${gunPic(code, 120, 34)}<b class="c">${esc(shortName(it))}</b><small class="c">${tag ? `<em>${tag}</em> · ` : ''}${esc(G.name)}${it.tricks.length ? ' · ' + esc(it.tricks.map(t => t.name).join(', ')) : ''}</small></div>`;
  };
  const held = [0, 1].map(i => card(i, c.slots[i], 'Empty hand')).join('');
  let grid = ''; for (let i = 0; i < cap; i++) grid += card(PANEL.held + i, items[i]?.code || 0, '');
  const sel = L.rackSel < PANEL.held ? c.slots[L.rackSel] : items[L.rackSel - PANEL.held]?.code || 0, it = sel ? itemOf(sel) : null;
  const bringOk = g.lootRule === 'bring', back = L.rackSel < PANEL.held && !!(c as any).brought?.[L.rackSel];
  const act = L.rackSel < PANEL.held ? (sel ? (back ? 'Put it back' : 'Put it on the rack') : '') : sel && bringOk ? 'Take it down' : '';
  const detail = rackDetail(sel);
  const keys = `${act ? `<span data-k="${takeKey()}"><b>${keyText(fk(takeKey()))}</b> ${act}</span>` : ''}${L.rackSel >= PANEL.held && sel && bringOk ? `<span data-k="Backspace"><b>&#9003;</b> ${L.scrapArm ? 'Again to scrap' : `Scrap (+${scrapPay(sel)} ore)`}</span>` : ''}<span data-k="Digit4"><b>${esc(rackKeyText())}</b> Close</span><span class="hint2">Wheel or arrows pick</span>`;
  const rule = bringOk ? '' : `<div class="rw c">${esc(refuseWords(g.lootRule))}</div>`;
  const store = rack && !rack.persistent ? `<div class="rw c">Not saved: ${esc(rack.note || 'this rack only lasts while the page is open')}</div>` : '';
  e.innerHTML = `<div class="rh"><b class="d">The Rack</b><span class="c">${items.length} / ${cap} racked · ${['guns', 'Tunings', 'Grafts'][fac(me.team)]} kept between matches</span></div>`
    + `<div class="rbody"><div class="rl"><div class="rs c">In your hands</div><div class="rhold">${held}</div><div class="rs c">On the rack</div><div class="rgrid">${grid}</div></div>${detail}</div>`
    + `<div class="rf">${keys}</div>${L.note ? `<div class="rn c">${esc(L.note)}</div>` : ''}${rule}${store}`;
  e.hidden = false;
}

/** The words under the ammo count while a found gun is drawn: its name in its grade's colour, and the body's own C key. '' for the body's own gun. */
export function foundLabel(g: Game): string {
  const it = g.loot ? heldItem(g) : null, me = g.me; if (!it || it.kind !== 'gun' || !me) return '';
  const cd = g.nadeCd > 0 ? Math.ceil(g.nadeCd) + 's' : 'ready', c = me.kind === 'linesman' ? ` · <span class="k">C</span> Grenade ${cd}` : me.kind === 'patch' ? ` · <span class="k">C</span> Patch-up ${cd}` : '';
  return `<b style="color:${colorOf(it.code)}">${esc(it.name)}</b>${it.burst > 1 ? ' · burst' : ''}${c}`;
}
// ---------------------------------------------------------------- a found gun in another body's hands
/** Each Ironhold figure's own gun parts (assets/mesh/<kind>.bin): hidden while its body carries a found gun, which takes their place. */
const FIG_GUN = new Set(['receiver', 'shroud', 'barrel', 'barrels', 'brake', 'magazine', 'drum', 'grip', 'stock', 'sights', 'scope', 'scopeglass2', 'mounts', 'foreend', 'bands', 'pump', 'rail']);
/** Where the found gun sits in a figure's arms group: its scale against the figure, and the figure's own grip (where the gun's grip goes). */
export const CARRY_LOOK = { scale: .92, turn: Math.PI };
interface Carried { code: number; kind: string; arms: THREE.Object3D; mine: THREE.Group; hid: THREE.Object3D[] }
const CARRIED = new WeakMap<Game, Map<number, Carried>>();
/** Arms without their gun, and the found gun in their hands, for a figure kind and a gun code: made once and copied. */
const ARMS_TPL = new Map<string, { arms: THREE.Group; grip: THREE.Vector3 } | null>();
function armsOf(kind: string) {
  if (ARMS_TPL.has(kind)) return ARMS_TPL.get(kind)!;
  const fig = figure(kind), src = fig?.groups.arms; let out: { arms: THREE.Group; grip: THREE.Vector3 } | null = null;
  if (src) { const arms = new THREE.Group(), box = new THREE.Box3(), grip = new THREE.Vector3(); let gripped = false;
    for (const c of src.children) { const m = c as THREE.Mesh; if (!m.isMesh) continue; if (FIG_GUN.has(m.name)) { if (m.name === 'grip') { m.geometry.computeBoundingBox(); box.copy(m.geometry.boundingBox!); box.getCenter(grip); gripped = true; } continue; } const k = m.clone(); k.userData.shared = true; arms.add(k); }
    if (gripped) out = { arms, grip }; }
  ARMS_TPL.set(kind, out); return out;
}
/** Once a drawn frame: every body a player drives that carries a found Ironhold gun shows that gun (the simpler model) in place of its own. */
function tickCarried(g: Game, L: LootState, S: Show) {
  void S; let map = CARRIED.get(g); if (!map) CARRIED.set(g, map = new Map());
  const seen = new Set<number>();
  for (const u of g.units) {
    if (!u.alive || (!u.pilot && u !== g.me) || !u.rig?.arms) continue; const it = heldItem(g, u); if (!it || it.kind !== 'gun' || !isIron(it.family)) continue;
    const tpl = armsOf(u.kind); if (!tpl) continue; seen.add(u.id); let c = map.get(u.id);
    if (c && (c.code !== it.code || c.arms !== u.rig.arms)) { undo(c); c = undefined; }
    if (!c) { c = offDice(() => { const arms = u.rig.arms!, mine = tpl.arms.clone(), gun = heldGun(it.code), r = gunRecipe(it.code), k = CARRY_LOOK.scale;
        gun.scale.setScalar(k); gun.rotation.y = CARRY_LOOK.turn; const gp = new THREE.Vector3(...r.at.grip).multiplyScalar(k).applyAxisAngle(new THREE.Vector3(0, 1, 0), CARRY_LOOK.turn); gun.position.copy(tpl.grip).sub(gp); mine.add(gun);
        mine.name = 'foundarms'; arms.add(mine); return { code: it.code, kind: u.kind, arms, mine, hid: [] as THREE.Object3D[] }; }); map.set(u.id, c); }
    // the figure's own arms and gun stay hidden (a change of detail level shows them again, so every frame)
    for (const o of c.arms.children) if (o !== c.mine && (o as THREE.Mesh).isMesh && o.visible) { o.visible = false; c.hid.push(o); }
  }
  for (const [id, c] of map) if (!seen.has(id)) { undo(c); map.delete(id); }
  void L;
}
function undo(c: Carried) { c.arms.remove(c.mine); for (const o of c.hid) o.visible = true; c.hid.length = 0; }
/** Once a drawn frame, from Game.render. */
export function lootShow(g: Game, dt: number) {
  if (!live(g)) return; const L = g.loot; if (!L) return; const S = showOf(g);
  tickMeshes(g, L, S, dt); tickStripes(g, S); gunFxTick(g, dt); tickCarried(g, L, S);
  const fp = !!g.me && g.me.alive && !g.cmd.on && g.phase === 'play';
  if (fp) { tickCard(g, L, S); tickSlots(g, L, S); tickRack(g, L, S); }
  else for (const e of [S.card, S.slots, S.rack]) if (e && !e.hidden) { e.hidden = true; S.cardKey = S.slotsKey = S.rackKey = ''; }
}
/** The drops on the map, in their grade's colours: a dead player's own guns larger. Called by Hud.drawMap after the ore. */
export function lootDots(g: Game, c: CanvasRenderingContext2D, X: (x: number) => number, Z: (z: number) => number, big: boolean) {
  const L = g.loot; if (!L || !L.drops.length) return; const k = big ? .7 : 1;
  for (const d of L.drops) {
    if (!g.fog.seen(d.x, d.z) && !d.big) continue;
    const r = (d.big ? LOOT_LOOK.bigDot : LOOT_LOOK.dot) * k, x = X(d.x), z = Z(d.z), blink = d.t < LOOT_LOOK.blinkT && Math.sin(g.time * 8) < -.3;
    if (blink) continue;
    c.fillStyle = colorOf(d.code); c.strokeStyle = '#0e0d14'; c.lineWidth = big ? .8 : 1.2;
    c.beginPath(); if (d.big) { c.moveTo(x, z - r); c.lineTo(x + r, z); c.lineTo(x, z + r); c.lineTo(x - r, z); c.closePath(); } else c.arc(x, z, r, 0, Math.PI * 2); c.fill(); c.stroke();
  }
}

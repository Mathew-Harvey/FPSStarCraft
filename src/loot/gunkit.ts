// The gun model kit: how a found Ironhold gun is put together, as a plain list of named parts, from its code alone. The same code always gives
// the same list, so the gun in the hands, the gun on the ground, the gun in another player's hands and the drawn picture on the pick-up card
// and the Rack are all the same gun. Pure TypeScript: no three.js, no DOM, no Game. src/loot/gunmesh.ts turns a list into meshes;
// gunIcon below draws it side-on as an inked picture for the cards.
//
// Gun space: x to the gun's right, y up, the muzzle toward -z, metres, the receiver's middle at the origin.
// Every family has its own shape (rifle, burst rifle, scattergun, long rifle, rivet pistol). Every maker changes real parts:
//   Harrow   heavy square steel, rivets, a big muzzle brake, a solid stock with a steel butt plate.
//   Tally    slim, a skeleton stock, a long sight rail, a row of tally marks cut into the left side (how many comes from the code).
//   Deepwell a drilled shroud over the barrel, brass fittings, a drum or a deep box magazine.
// Every grade adds to the one below: Issue has wear and tape, Tuned has tuned sights, Fitted fitted furniture, Prize gold engraving and a
// lamp, and a One-off one large part of its own picked by its code. A trick that changes how the gun behaves shows a small part of its own.
import { dice, fmix32, codeParts, makeItem, GRADES, FAMILIES, type Family, type TrickId, type GunItem } from './items';

export type V3 = [number, number, number];
/** The shapes a part can be. 'prof' is a flat outline (pts, in side view z,y) pressed to a thickness (s[0]) across the gun.
 *  'cyl', 'cylx', 'cyly' are turned along z, x or y: s = [radius at the back or bottom, radius at the front or top, length].
 *  'ring' faces along z and 'ringx' along x: s = [radius, thickness]. 'ball' is a ball pressed to the radii s. 'cone' points to -z. */
export type Shape = 'box' | 'prof' | 'cyl' | 'cylx' | 'cyly' | 'ring' | 'ringx' | 'ball' | 'cone';
/** The paints, by name; src/loot/gunmesh.ts maps each to one of the game's toon materials, gunIcon to a colour. */
export type Mat = 'steel' | 'dark' | 'plate' | 'yellow' | 'orange' | 'bone' | 'red' | 'leather' | 'cloth' | 'olive' | 'rib' | 'haz' | 'glass' | 'glow'
  | 'teal' | 'ink' | 'brass' | 'copper' | 'tape' | 'wood' | 'grade' | 'green' | 'violet' | 'fire';
/** The parts that move on their own: the body is still, the rest are moved by the animations (src/loot/gunanim.ts). */
export type Group = 'body' | 'mag' | 'bolt' | 'charge' | 'pump' | 'slide' | 'hammer' | 'selector' | 'gate';
/** How fine a part is: 0 the outline (always drawn), 1 detail seen at arm's length (in another player's hands, on the ground, on the card),
 *  2 only in the player's own hands. */
export type Lod = 0 | 1 | 2;
export interface Part { name: string; shape: Shape; s: V3; p: V3; r: V3; mat: Mat; group: Group; lod: Lod; pts?: number[][] }
export type IronFam = 'rifle' | 'burst' | 'scatter' | 'long' | 'pistol';
export const IRON_FAMS: IronFam[] = ['rifle', 'burst', 'scatter', 'long', 'pistol'];
export const MAKER_IDS = ['harrow', 'tally', 'deepwell'] as const;
export type MakerId = typeof MAKER_IDS[number];
/** The one-off parts, one of which a One-off carries, picked by its code. */
export const ONEOFF_PARTS = ['bayonet', 'gunshield', 'twinbarrel', 'coilcage', 'crank', 'lantern', 'hopper', 'drumcage'] as const;
export type OneoffPart = typeof ONEOFF_PARTS[number];
/** Points on a gun the animations and effects need, in gun space. */
export interface Anchors {
  /** the right hand on the grip, the left hand where it rests, and the trigger */ grip: V3; fore: V3;
  /** where the magazine (or the shell, the clip) goes in, where the left hand works the pump, bolt knob, charging handle, slide */ well: V3; work: V3;
  /** the muzzle, the ejection port (cases come out here), the sight line's height and where the eye sits on it (rear sight) */ muzzle: V3; port: V3; sightY: number; rearZ: number; frontZ: number;
  /** the receiver's sides, the barrel's line and the stock's middle (where grade and trick parts sit) */ side: number; top: number; bottom: number; barrelY: number; barrelZ0: number; barrelZ1: number; foreZ: number; stockZ: number; stockY: number;
}
export interface Recipe { code: number; family: IronFam; maker: MakerId; grade: number; parts: Part[]; at: Anchors; oneoff: OneoffPart | ''; tricks: TrickId[]; tally: number; tint: string;
  /** how many of the parts are the family and maker's own (the rest are tally marks, grade, one-off and trick parts) */ core: number }

// ---------------------------------------------------------------- the builder
class Kit {
  parts: Part[] = [];
  constructor(public fam: IronFam, public mk: number, public gi: number) {}
  add(name: string, shape: Shape, s: V3, p: V3, mat: Mat, o: { r?: V3; g?: Group; lod?: Lod; pts?: number[][] } = {}) {
    const q: Part = { name, shape, s: s.map(r3) as V3, p: p.map(r3) as V3, r: (o.r || [0, 0, 0]).map(r3) as V3, mat, group: o.g || 'body', lod: o.lod ?? 0 };
    if (o.pts) q.pts = o.pts.map(([a, b]) => [r3(a), r3(b)]); this.parts.push(q); return q;
  }
  box(name: string, s: V3, p: V3, mat: Mat, o: { r?: V3; g?: Group; lod?: Lod } = {}) { return this.add(name, 'box', s, p, mat, o); }
  /** A side outline: points as [z, y], pressed `w` thick, centred on x. */
  prof(name: string, pts: number[][], w: number, mat: Mat, o: { x?: number; g?: Group; lod?: Lod; y?: number; z?: number } = {}) { return this.add(name, 'prof', [w, 0, 0], [o.x || 0, o.y || 0, o.z || 0], mat, { pts, g: o.g, lod: o.lod }); }
  cyl(name: string, r0: number, r1: number, len: number, p: V3, mat: Mat, o: { r?: V3; g?: Group; lod?: Lod } = {}) { return this.add(name, 'cyl', [r0, r1, len], p, mat, o); }
  cylx(name: string, r: number, len: number, p: V3, mat: Mat, o: { g?: Group; lod?: Lod; r?: V3 } = {}) { return this.add(name, 'cylx', [r, r, len], p, mat, o); }
  cyly(name: string, r: number, len: number, p: V3, mat: Mat, o: { g?: Group; lod?: Lod; r?: V3 } = {}) { return this.add(name, 'cyly', [r, r, len], p, mat, o); }
  ring(name: string, r: number, t: number, p: V3, mat: Mat, o: { g?: Group; lod?: Lod; x?: boolean } = {}) { return this.add(name, o.x ? 'ringx' : 'ring', [r, t, 0], p, mat, o); }
  ball(name: string, s: V3, p: V3, mat: Mat, o: { g?: Group; lod?: Lod } = {}) { return this.add(name, 'ball', s, p, mat, o); }
  cone(name: string, r: number, len: number, p: V3, mat: Mat, o: { g?: Group; lod?: Lod; r?: V3 } = {}) { return this.add(name, 'cone', [r, 0, len], p, mat, o); }
}
const r3 = (x: number) => Math.round(x * 10000) / 10000;
/** Each maker's paints: metal, dark metal, furniture (stock and grips), accent. */
const PAINT: { metal: Mat; dark: Mat; furn: Mat; accent: Mat }[] = [
  { metal: 'steel', dark: 'dark', furn: 'leather', accent: 'orange' },   // Harrow
  { metal: 'plate', dark: 'steel', furn: 'cloth', accent: 'yellow' },    // Tally
  { metal: 'dark', dark: 'steel', furn: 'bone', accent: 'brass' },       // Deepwell
];
/** Each maker's tint on its shots and sparks (src/loot/gunfx.ts): warm, cold white, brass green. */
export const MAKER_TINT = ['#ffb04a', '#f4f6ff', '#d8e07a'];

// ---------------------------------------------------------------- shared maker parts
/** A row of rivet heads along both sides of a part (Harrow). */
function rivets(k: Kit, z0: number, z1: number, y: number, x: number, n: number) { for (let i = 0; i < n; i++) { const z = z0 + (z1 - z0) * (n > 1 ? i / (n - 1) : .5); for (const sx of [-1, 1]) k.ball('rivet', [.0055, .0055, .0055], [sx * x, y, z], 'plate', { lod: 2 }); } }
/** Tally marks cut into the left side: groups of four with a slash across each fifth. */
function tallyMarks(k: Kit, n: number, z0: number, y: number, x: number) {
  for (let i = 0; i < n; i++) { const grp = Math.floor(i / 5), j = i % 5, z = z0 + grp * .045 + j * .008; if (j === 4) k.box('tallyslash', [.002, .004, .04], [-x, y, z - .018], 'glow', { r: [.9, 0, 0], lod: 1 }); else k.box('tallymark', [.002, .026, .0035], [-x, y, z], 'ink', { lod: 1 }); }
}
/** Brass bands round a barrel or shroud (Deepwell). */
function brassBand(k: Kit, z: number, r: number, y: number) { k.cyl('brassband', r, r, .012, [0, y, z], 'brass', { lod: 1 }); }
/** A drilled shroud: a sleeve over the barrel with rows of holes (Deepwell). */
function drilled(k: Kit, z0: number, z1: number, r: number, y: number) {
  k.cyl('shroud', r, r, z1 - z0, [0, y, (z0 + z1) / 2], 'dark');
  const n = Math.max(3, Math.round((z1 - z0) / .045));
  for (let i = 0; i < n; i++) { const z = z0 + (z1 - z0) * (i + .5) / n; for (const a of [-.7, 0, .7]) k.ball('shroudhole', [.0075, .0075, .006], [Math.sin(a) * r * .97, y + Math.cos(a) * r * .97, z], 'ink', { lod: 1 }); }
  brassBand(k, z0 + .006, r + .003, y); brassBand(k, z1 - .006, r + .003, y);
}
/** A muzzle device by maker, from z (the barrel's end) forward. Returns the muzzle's z. */
function muzzleDev(k: Kit, z: number, y: number, r: number, scale = 1) {
  const s = scale;
  if (k.mk === 0) {   // Harrow: a big square brake with three ports a side
    const L = .085 * s; k.box('brake', [.054 * s, .046 * s, L], [0, y, z - L / 2], 'dark'); k.box('brakeplate', [.06 * s, .052 * s, .008], [0, y, z - L + .004], 'steel', { lod: 1 });
    for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) k.box('brakeport', [.004, .026 * s, .014 * s], [sx * .027 * s, y, z - .016 * s - i * .022 * s], 'ink', { lod: 1 });
    return z - L;
  }
  if (k.mk === 1) {   // Tally: a slim slotted flash hider
    const L = .06 * s; k.cyl('flashhider', r * 1.25, r * 1.25, L, [0, y, z - L / 2], 'steel');
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + .4; k.box('hiderslot', [.004, .004, L * .7], [Math.cos(a) * r * 1.26, y + Math.sin(a) * r * 1.26, z - L * .55], 'ink', { lod: 2 }); }
    return z - L;
  }
  const L = .075 * s; k.cyl('compensator', r * 1.8, r * 1.65, L, [0, y, z - L / 2], 'dark');   // Deepwell: a round can with a brass crown
  k.ring('crown', r * 1.6, .005, [0, y, z - L], 'brass', { lod: 1 }); brassBand(k, z - .01, r * 1.85, y);
  for (const a of [-.5, .5]) k.ball('compport', [.007, .007, .007], [Math.sin(a) * r * 1.75, y + Math.cos(a) * r * 1.75, z - L * .5], 'ink', { lod: 2 });
  return z - L;
}

// ---------------------------------------------------------------- the five families
/** The service rifle: a flat-sided receiver, handguard, curved box magazine, a charging handle on the right that runs with the bolt. */
function rifle(k: Kit, d: ReturnType<typeof dice>): Anchors {
  const m = k.mk, P = PAINT[m], w = m === 0 ? .082 : m === 1 ? .062 : .072, top = m === 0 ? .058 : .05, bl = .2 + d.range(-.01, .02);
  k.prof('receiver', [[-.19, top], [.2, top], [.225, top - .02], [.225, -.04], [.08, -.05], [.03, -.064], [-.12, -.064], [-.19, -.042]], w, P.metal);
  k.box('uppercover', [w * .78, .016, .3], [0, top + .008, .01], P.dark, { lod: 1 });
  k.box('port', [.003, .03, .07], [w / 2, .008, -.03], 'ink', { lod: 1 });
  k.box('boltface', [.006, .022, .05], [w / 2 - .002, .008, -.03], 'plate', { g: 'bolt', lod: 1 });
  k.box('charginghandle', [.03, .015, .022], [w / 2 + .014, .032, .12], P.accent, { g: 'charge' }); k.box('chargeslot', [.002, .01, .11], [w / 2 + .001, .032, .07], 'ink', { lod: 2 });
  // the fore end: Harrow a square steel handguard, Tally a slim ribbed one, Deepwell a drilled shroud
  if (m === 2) drilled(k, -.52, -.19, .038, .0);
  else { k.prof('handguard', [[-.19, .036], [-.5, .032], [-.52, .018], [-.52, -.026], [-.5, -.044], [-.19, -.05]], w * (m === 0 ? .98 : .9), m === 0 ? P.dark : P.furn); for (let i = 0; i < (m === 0 ? 4 : 6); i++) k.box('guardrib', [w * (m === 0 ? 1 : .94), .008, .012], [0, -.05, -.24 - i * (m === 0 ? .07 : .045)], 'rib', { lod: 1 }); }
  k.cyl('barrel', .015, .014, bl, [0, 0, -.52 - bl / 2 + .02], 'steel');
  k.box('gasblock', [.03, .036, .034], [0, .03, -.5], P.dark);
  k.box('frontpost', [.005, .05, .005], [0, .072, -.5], 'steel', { lod: 1 });
  k.box('frontears', [.026, .03, .008], [0, .07, -.5], P.dark, { lod: 1 });
  k.box('rearbase', [.03, .03, .03], [0, .072, .12], P.dark); k.ring('rearsight', .017, .0045, [0, .1, .12], 'steel', { lod: 1 });
  if (m === 1) { k.box('sightrail', [.024, .012, .62], [0, top + .022, -.17], 'steel'); for (let i = 0; i < 12; i++) k.box('railnotch', [.026, .006, .006], [0, top + .03, .12 - i * .05], 'ink', { lod: 2 }); }
  const mz = muzzleDev(k, -.52 - bl + .02, 0, .015);
  // the magazine, hung from the magazine well
  k.box('magwell', [w * 1.04, .04, .1], [0, -.075, -.075], P.dark, { lod: 1 });
  if (m === 2) { k.cylx('drum', .085, .066, [0, -.18, -.06], 'dark', { g: 'mag' }); k.ring('drumface', .07, .006, [-.034, -.18, -.06], 'brass', { g: 'mag', x: true, lod: 1 }); k.box('drumneck', [.046, .07, .07], [0, -.1, -.075], 'dark', { g: 'mag' }); k.cylx('drumhub', .022, .07, [0, -.18, -.06], 'brass', { g: 'mag', lod: 1 }); }
  else k.prof('magazine', [[-.03, -.07], [-.115, -.07], [-.14, -.2], [-.165, -.3], [-.085, -.315], [-.06, -.2]], m === 0 ? .052 : .044, m === 0 ? 'dark' : 'plate', { g: 'mag' });
  if (m !== 2) k.box('magfloor', [m === 0 ? .056 : .048, .012, .085], [0, -.31, -.125], P.accent, { g: 'mag', r: [-.28, 0, 0], lod: 1 });
  k.prof('grip', [[.05, -.055], [.105, -.055], [.15, -.19], [.092, -.2], [.07, -.1]], .046, P.furn);
  k.box('triggerguard', [.008, .008, .08], [0, -.09, .045], P.dark, { lod: 1 }); k.box('trigger', [.006, .03, .008], [0, -.075, .06], 'steel', { lod: 2, r: [.3, 0, 0] });
  // the stock
  if (m === 1) { k.box('stocktop', [.022, .022, .29], [0, .025, .35], 'steel', { r: [.05, 0, 0] }); k.box('stocklow', [.02, .02, .33], [0, -.075, .34], 'steel', { r: [-.32, 0, 0] }); k.box('stockpost', [.022, .15, .022], [0, -.04, .485], 'steel'); }
  else k.prof('stock', [[.2, .042], [.48, .028], [.5, .038], [.5, -.12], [.46, -.135], [.32, -.09], [.2, -.045]], m === 0 ? .062 : .056, m === 0 ? P.furn : 'bone');
  k.box('buttplate', [m === 1 ? .05 : .066, .17, .02], [0, -.045, .51], m === 0 ? 'steel' : m === 2 ? 'brass' : 'rib');
  if (m === 0) { rivets(k, -.15, .16, .03, w / 2, 5); rivets(k, -.15, .16, -.035, w / 2, 5); k.box('sideplate', [w + .006, .04, .14], [0, -.01, -.06], 'steel', { lod: 1 }); }
  return { grip: [0, -.12, .11], fore: [0, -.06, -.36], well: [0, -.08, -.075], work: [w / 2 + .02, .032, .12], muzzle: [0, 0, mz - .01], port: [w / 2 + .01, .008, -.03], sightY: .1, rearZ: .12, frontZ: -.5,
    side: w / 2, top, bottom: -.064, barrelY: 0, barrelZ0: -.52, barrelZ1: mz, foreZ: -.36, stockZ: .36, stockY: -.03 };
}
/** The burst rifle: a carry handle with the sight in it, a long straight magazine set well forward, a three-notch burst wheel on the left,
 *  a short barrel with a three-port muzzle. */
function burst(k: Kit, d: ReturnType<typeof dice>): Anchors {
  const m = k.mk, P = PAINT[m], w = m === 0 ? .086 : m === 1 ? .066 : .078, top = .052, bl = .16 + d.range(0, .02);
  k.prof('receiver', [[-.24, top - .012], [-.17, top], [.18, top], [.2, top - .014], [.2, -.044], [.02, -.06], [-.24, -.05]], w, P.metal);
  k.box('port', [.003, .028, .06], [w / 2, .01, -.05], 'ink', { lod: 1 }); k.box('boltface', [.006, .02, .045], [w / 2 - .002, .01, -.05], 'plate', { g: 'bolt', lod: 1 });
  // the carry handle and its sights: rear aperture in the handle, a tall front post
  k.box('carryhandle', [.028, .026, .24], [0, top + .055, .0], P.dark); for (const z of [-.1, .1]) k.box('handlepost', [.026, .05, .026], [0, top + .028, z], P.dark);
  k.ring('rearsight', .014, .004, [0, .125, .09], 'steel', { lod: 1 }); k.box('frontbase', [.03, .05, .03], [0, .06, -.38], P.dark); k.box('frontpost', [.005, .045, .005], [0, .105, -.38], 'steel', { lod: 1 });
  k.box('charginghandle', [.03, .016, .02], [0, top + .03, .14], P.accent, { g: 'charge' });
  // the burst wheel: a disc on the left with three notches, turned a third each burst
  k.cylx('selectorhub', .034, .012, [-w / 2 - .006, -.005, .07], P.dark);
  k.cylx('selector', .028, .01, [-w / 2 - .014, -.005, .07], P.accent, { g: 'selector' });
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; k.box('selectornotch', [.006, .012, .006], [-w / 2 - .02, -.005 + Math.cos(a) * .022, .07 + Math.sin(a) * .022], 'ink', { g: 'selector', lod: 1, r: [-a, 0, 0] }); }
  k.box('selectorlever', [.006, .008, .03], [-w / 2 - .02, -.005, .055], 'glow', { g: 'selector', lod: 1 });
  // the fore end and the short barrel with three ports
  if (m === 2) drilled(k, -.4, -.24, .04, .0);
  else { k.prof('handguard', [[-.24, .04], [-.4, .036], [-.42, .02], [-.42, -.03], [-.4, -.05], [-.24, -.05]], w * .92, m === 0 ? P.dark : P.furn); for (let i = 0; i < 3; i++) k.box('guardvent', [w * .95, .006, .022], [0, .02, -.27 - i * .05], 'ink', { lod: 1 }); }
  k.cyl('barrel', .016, .015, bl, [0, 0, -.42 - bl / 2 + .02], 'steel');
  const z1 = -.42 - bl + .02; k.cyl('tripleport', .03, .028, .05, [0, 0, z1 - .025], P.dark);
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + Math.PI / 2; k.cyl('portbore', .0075, .0075, .004, [Math.cos(a) * .015, Math.sin(a) * .015, z1 - .051], 'ink', { lod: 1 }); }
  const mz = muzzleDev(k, z1 - .05, 0, .016, .7);
  // the long straight magazine, forward of the grip
  k.box('magwell', [w * 1.02, .04, .085], [0, -.07, -.14], P.dark, { lod: 1 });
  if (m === 2) { k.box('magazine', [.07, .33, .08], [0, -.25, -.15], 'dark', { g: 'mag', r: [.06, 0, 0] }); k.box('magrib', [.074, .01, .084], [0, -.18, -.145], 'brass', { g: 'mag', lod: 1, r: [.06, 0, 0] }); }
  else k.box('magazine', [m === 0 ? .05 : .042, .35, .068], [0, -.25, -.15], m === 0 ? 'dark' : 'plate', { g: 'mag', r: [.06, 0, 0] });
  k.box('magfloor', [m === 2 ? .076 : m === 0 ? .056 : .048, .014, .075], [0, -.42, -.16], P.accent, { g: 'mag', r: [.06, 0, 0], lod: 1 });
  k.prof('grip', [[.06, -.05], [.11, -.05], [.14, -.18], [.09, -.19], [.07, -.1]], .046, P.furn);
  k.box('triggerguard', [.008, .008, .07], [0, -.086, .05], P.dark, { lod: 1 }); k.box('trigger', [.006, .028, .008], [0, -.072, .065], 'steel', { lod: 2 });
  // a thumbhole stock: a sloped top, a lower bar and a deep butt
  if (m === 1) { k.box('stocktop', [.022, .022, .3], [0, .03, .34], 'steel', { r: [.12, 0, 0] }); k.box('stocklow', [.02, .02, .2], [0, -.1, .4], 'steel', { r: [-.5, 0, 0] }); k.box('stockpost', [.022, .19, .022], [0, -.04, .485], 'steel'); }
  else k.prof('stock', [[.2, .05], [.32, .045], [.49, .0], [.5, -.15], [.44, -.16], [.4, -.07], [.3, -.07], [.24, -.12], [.2, -.05]], m === 0 ? .064 : .056, m === 0 ? P.furn : 'bone');
  k.box('buttplate', [m === 1 ? .05 : .066, .17, .02], [0, -.07, .505], m === 0 ? 'steel' : m === 2 ? 'brass' : 'rib');
  if (m === 0) { rivets(k, -.2, .15, .025, w / 2, 5); k.box('bandplate', [w + .006, .03, .09], [0, -.02, .15], 'steel', { lod: 1 }); }
  return { grip: [0, -.11, .12], fore: [0, -.06, -.31], well: [0, -.08, -.14], work: [-w / 2 - .02, -.005, .07], muzzle: [0, 0, mz - .01], port: [w / 2 + .01, .01, -.05], sightY: .125, rearZ: .09, frontZ: -.38,
    side: w / 2, top, bottom: -.06, barrelY: 0, barrelZ0: -.42, barrelZ1: mz, foreZ: -.32, stockZ: .36, stockY: -.03 };
}
/** The scattergun: a deep receiver, one fat barrel over a shell tube, a ribbed pump, a loading gate underneath, a bead on a rib. */
function scatter(k: Kit, d: ReturnType<typeof dice>): Anchors {
  const m = k.mk, P = PAINT[m], w = m === 0 ? .1 : m === 1 ? .078 : .09, top = .062, bl = .5 + d.range(-.02, .03), br = m === 0 ? .03 : .026;
  k.prof('receiver', [[-.15, top], [.16, top], [.2, .02], [.2, -.06], [.02, -.07], [-.15, -.065]], w, P.metal);
  k.box('port', [.003, .045, .08], [w / 2, .02, -.04], 'ink', { lod: 1 }); k.box('boltface', [.006, .036, .06], [w / 2 - .003, .02, -.04], 'plate', { g: 'bolt', lod: 1 });
  k.box('gate', [.05, .006, .09], [0, -.072, -.05], 'steel', { g: 'gate', lod: 1 });
  k.cyl('barrel', br, br * .95, bl, [0, .028, -.15 - bl / 2], 'steel');
  if (m === 2) { for (const sx of [-1, 1]) k.cyl('shelltube', .019, .019, bl * .78, [sx * .022, -.032, -.15 - bl * .39], 'dark'); k.box('tubeclamp', [.07, .05, .02], [0, -.005, -.15 - bl * .78], 'brass'); drilled(k, -.17, -.15 - bl * .55, br + .01, .028); }
  else { k.cyl('shelltube', .021, .021, bl * .8, [0, -.03, -.15 - bl * .4], 'steel'); k.cyl('tubecap', .024, .022, .03, [0, -.03, -.15 - bl * .8 - .015], P.dark); }
  // the vent rib and bead: the aimed pose sights along the rib, over the bead
  const ribY = .028 + br + .008;
  if (m === 1) { k.box('ventrib', [.012, .006, bl * .95], [0, ribY + .012, -.15 - bl * .48], 'steel'); for (let i = 0; i < 7; i++) k.box('ribpost', [.008, .014, .006], [0, ribY + .003, -.18 - i * bl * .14], 'steel', { lod: 2 }); }
  else k.box('rib', [.014, .008, bl * .9], [0, ribY, -.15 - bl * .46], P.dark);
  const sightY = ribY + (m === 1 ? .022 : .012);
  k.ball('bead', [.007, .007, .007], [0, sightY, -.15 - bl * .92], m === 2 ? 'brass' : 'glow', { lod: 1 });
  k.box('rearnotch', [.03, .018, .012], [0, sightY - .006, .02], P.dark, { lod: 1 });
  // the pump, round the shell tube
  const pz = -.3, pl = m === 1 ? .14 : .17;
  k.prof('pump', [[pz + pl / 2, -.005], [pz - pl / 2, -.005], [pz - pl / 2 - .015, -.03], [pz - pl / 2, -.062], [pz + pl / 2, -.062], [pz + pl / 2 + .012, -.03]], m === 0 ? .088 : .074, m === 0 ? P.furn : m === 1 ? 'cloth' : 'bone', { g: 'pump' });
  for (let i = 0; i < 5; i++) k.box('pumprib', [m === 0 ? .09 : .076, .006, .008], [0, -.062, pz - pl / 2 + .015 + i * (pl - .03) / 4], 'rib', { g: 'pump', lod: 1 });
  k.box('actionbar', [.004, .008, .2], [w / 2 - .004, -.045, -.17], 'steel', { g: 'pump', lod: 2 });
  if (m === 0) muzzleDev(k, -.15 - bl, .028, br, 1.05); else if (m === 1) k.ring('muzzlering', br * 1.05, .004, [0, .028, -.15 - bl], 'steel', { lod: 1 });
  const mz = m === 0 ? -.15 - bl - .09 : -.15 - bl;
  // side saddle of spare shells on the left (Harrow four, Deepwell six in a brass carrier)
  if (m !== 1) { const n = m === 0 ? 4 : 6; k.box('saddle', [.008, .05, n * .019 + .01], [-w / 2 - .004, .005, -.03], m === 0 ? 'steel' : 'brass', { lod: 1 }); for (let i = 0; i < n; i++) { k.cyly('saddleshell', .0085, .042, [-w / 2 - .012, .008, -.03 - (n - 1) * .0095 + i * .019], 'red', { lod: 1 }); k.cyly('saddlebase', .009, .01, [-w / 2 - .012, -.017, -.03 - (n - 1) * .0095 + i * .019], 'brass', { lod: 2 }); } }
  k.prof('grip', [[.13, -.055], [.18, -.05], [.22, -.18], [.16, -.19], [.15, -.1]], .05, P.furn);
  k.box('triggerguard', [.008, .008, .08], [0, -.09, .12], P.dark, { lod: 1 }); k.box('trigger', [.006, .03, .008], [0, -.077, .13], 'steel', { lod: 2 });
  if (m === 1) { k.box('stocktop', [.024, .024, .3], [0, .02, .33], 'steel', { r: [.08, 0, 0] }); k.box('stocklow', [.022, .022, .3], [0, -.09, .33], 'steel', { r: [-.22, 0, 0] }); k.box('stockpost', [.024, .16, .024], [0, -.05, .48], 'steel'); }
  else k.prof('stock', [[.2, .03], [.46, .0], [.48, .02], [.48, -.15], [.44, -.16], [.2, -.055]], m === 0 ? .07 : .06, m === 0 ? 'wood' : 'bone');
  k.box('recoilpad', [m === 1 ? .06 : .074, .19, .04], [0, -.065, m === 1 ? .5 : .5], 'rib');
  if (m === 0) { rivets(k, -.12, .14, .045, w / 2, 4); rivets(k, -.12, .14, -.04, w / 2, 4); }
  return { grip: [0, -.12, .17], fore: [0, -.05, pz], well: [0, -.075, -.05], work: [0, -.05, pz], muzzle: [0, .028, mz - .01], port: [w / 2 + .01, .02, -.04], sightY, rearZ: .02, frontZ: -.15 - bl * .92,
    side: w / 2, top, bottom: -.07, barrelY: .028, barrelZ0: -.15, barrelZ1: mz, foreZ: pz, stockZ: .34, stockY: -.05 };
}
/** The long rifle: a round bolt action with a knob on the right, a long tapered barrel, a fat scope, a cheek riser, a folded bipod. */
function long(k: Kit, d: ReturnType<typeof dice>): Anchors {
  const m = k.mk, P = PAINT[m], w = m === 0 ? .074 : m === 1 ? .058 : .066, bl = .78 + d.range(-.03, .04);
  k.cyl('action', .03, .03, .26, [0, 0, -.01], P.metal); k.prof('bedding', [[-.15, -.01], [.13, -.01], [.15, -.04], [.12, -.065], [-.15, -.06]], w, m === 0 ? P.dark : P.furn);
  k.box('port', [.003, .025, .07], [.028, .012, -.02], 'ink', { lod: 1 });
  // the bolt: body, handle and knob, turned up and drawn back by the animations
  k.cyl('boltbody', .013, .013, .1, [.0, .018, .1], 'plate', { g: 'bolt' }); k.cylx('bolthandle', .0065, .055, [.035, .018, .12], 'plate', { g: 'bolt', r: [0, 0, -.35] });
  k.ball('boltknob', [.015, .015, .015], [.064, .008, .12], m === 2 ? 'brass' : P.dark, { g: 'bolt' });
  // the barrel: heavy at the back, thin at the front
  k.cyl('barrel', .02, .014, bl, [0, .002, -.14 - bl / 2], 'steel');
  if (m === 2) drilled(k, -.14 - bl * .55, -.14 - bl * .2, .028, .002);
  const mz = m === 2 ? (() => { const L = .16; k.cyl('suppressor', .03, .03, L, [0, .002, -.14 - bl - L / 2], 'dark'); for (const z of [.02, L / 2, L - .02]) brassBand(k, -.14 - bl - z, .032, .002); return -.14 - bl - L; })() : muzzleDev(k, -.14 - bl, .002, .015, 1.15);
  // the forend and the folded bipod
  k.prof('forend', [[-.15, -.01], [-.52, -.012], [-.54, -.03], [-.52, -.05], [-.15, -.06]], w * .88, m === 0 ? P.dark : P.furn);
  for (const sx of [-1, 1]) k.cyl('bipodleg', .006, .006, .26, [sx * .02, -.06, -.42], 'steel', { lod: 1 }); k.box('bipodhinge', [.05, .02, .025], [0, -.055, -.53], P.dark, { lod: 1 });
  // the scope on two rings
  const sy = .085, sl = m === 1 ? .4 : .32;
  k.cyl('scope', .024, .024, sl, [0, sy, -.03], 'dark'); k.cyl('scopebell', .026, .04, .09, [0, sy, -.03 - sl / 2 - .04], 'dark'); k.cyl('eyepiece', .033, .026, .07, [0, sy, -.03 + sl / 2 + .03], 'dark');
  k.cyl('lensfront', .036, .036, .004, [0, sy, -.03 - sl / 2 - .086], 'glass', { lod: 1 }); k.cyl('lensrear', .028, .028, .004, [0, sy, -.03 + sl / 2 + .066], 'glass', { lod: 1 });
  k.cyly('turrettop', .014, .03, [0, sy + .035, -.03], m === 2 ? 'brass' : P.accent); k.cylx('turretside', .013, .028, [.034, sy, -.03], m === 2 ? 'brass' : P.accent, { lod: 1 });
  for (const z of [-.12, .06]) k.box('scopering', [.05, .06, .022], [0, sy - .025, z], P.dark);
  if (m === 0) k.box('sunshade', [.06, .012, .08], [0, sy + .04, -.03 - sl / 2 - .04], 'steel', { lod: 1 });
  // the magazine: a short box under the action
  k.box('magazine', [.04, .065, .085], [0, -.085, -.03], m === 2 ? 'brass' : 'dark', { g: 'mag' });
  k.prof('grip', [[.11, -.05], [.16, -.05], [.2, -.17], [.15, -.18], [.13, -.09]], .046, P.furn);
  k.box('triggerguard', [.008, .008, .07], [0, -.085, .1], P.dark, { lod: 1 }); k.box('trigger', [.006, .03, .008], [0, -.072, .11], 'steel', { lod: 2 });
  if (m === 1) { k.box('stocktop', [.022, .022, .32], [0, .0, .32], 'steel'); k.box('stocklow', [.02, .02, .34], [0, -.1, .32], 'steel', { r: [-.14, 0, 0] }); k.box('stockpost', [.022, .16, .022], [0, -.05, .48], 'steel'); k.box('cheekriser', [.03, .024, .13], [0, .03, .32], 'cloth'); }
  else { k.prof('stock', [[.15, .0], [.48, -.005], [.5, .01], [.5, -.15], [.46, -.16], [.3, -.11], [.15, -.06]], m === 0 ? .064 : .058, m === 0 ? 'wood' : 'bone'); k.box('cheekriser', [.04, .026, .14], [0, .025, .32], m === 0 ? 'leather' : 'brass'); }
  k.box('buttplate', [.06, .17, .02], [0, -.07, .51], m === 0 ? 'steel' : 'rib');
  if (m === 0) { rivets(k, -.12, .1, -.035, w / 2, 4); k.box('bandplate', [w + .006, .028, .06], [0, -.035, -.45], 'steel', { lod: 1 }); }
  return { grip: [0, -.12, .15], fore: [0, -.07, -.34], well: [.0, .03, .0], work: [.064, .008, .12], muzzle: [0, .002, mz - .01], port: [.03, .012, -.02], sightY: sy, rearZ: -.03 + sl / 2 + .066, frontZ: -.03 - sl / 2 - .086,
    side: w / 2, top: .03, bottom: -.065, barrelY: .002, barrelZ0: -.14, barrelZ1: mz, foreZ: -.34, stockZ: .34, stockY: -.06 };
}
/** The rivet pistol: a frame and a slide on top, an outside hammer, a short barrel with a rivet-set nose, the magazine in the grip. */
function pistol(k: Kit, d: ReturnType<typeof dice>): Anchors {
  const m = k.mk, P = PAINT[m], w = m === 0 ? .056 : m === 1 ? .044 : .05, sl = .2 + d.range(-.01, .015);
  k.prof('frame', [[.06, -.0], [-.13, -.0], [-.14, -.03], [-.06, -.035], [.0, -.045], [.06, -.04]], w * .92, P.metal);
  k.prof('slide', [[.07, .052], [-.07 - sl * .5 + .05, .052], [-.12, .04], [-.13, .02], [-.13, -.002], [.075, -.002], [.078, .03]], w, m === 1 ? 'plate' : P.dark, { g: 'slide' });
  for (let i = 0; i < 6; i++) k.box('serration', [w + .002, .03, .003], [0, .028, .055 - i * .008], 'ink', { g: 'slide', lod: 2 });
  k.box('port', [.002, .02, .035], [w / 2, .03, -.03], 'ink', { g: 'slide', lod: 1 });
  k.box('rearnotch', [.028, .012, .008], [0, .06, .06], 'steel', { g: 'slide', lod: 1 }); k.box('frontpost', [.005, .016, .008], [0, .06, -.11], 'steel', { g: 'slide', lod: 1 });
  k.box('hammer', [.014, .03, .016], [0, .035, .083], P.dark, { g: 'hammer' }); k.cylx('hammerspur', .008, .016, [0, .052, .092], 'steel', { g: 'hammer', lod: 1 });
  // the nose: Harrow a fat hex nut, Tally a slim ported tube, Deepwell a brass rivet die
  const nz = -.13;
  if (m === 0) { k.cyl('nosenut', .022, .022, .03, [0, .022, nz - .015], 'steel'); k.cyl('nosebore', .009, .009, .004, [0, .022, nz - .031], 'ink', { lod: 1 }); }
  else if (m === 1) { k.cyl('nosetube', .012, .012, .05, [0, .022, nz - .025], 'steel'); for (const z of [.012, .03]) k.ball('noseport', [.004, .004, .004], [0, .034, nz - z], 'ink', { lod: 2 }); }
  else { k.cone('rivetdie', .022, .04, [0, .022, nz - .02], 'brass'); k.cyl('diecollar', .024, .024, .012, [0, .022, nz - .006], 'dark'); }
  const mz = nz - (m === 0 ? .032 : m === 1 ? .05 : .04);
  // a rivet strip on the left side, feeding the gun its look: Harrow two rows, the others one
  for (let i = 0; i < (m === 0 ? 5 : 3); i++) k.cyly('rivetstrip', .005, .012, [-w / 2 - .004, .005, -.1 + i * .02], 'brass', { lod: 2 });
  k.prof('grip', [[.035, -.035], [.085, -.035], [.12, -.165], [.07, -.175], [.045, -.09]], m === 0 ? .05 : .044, P.furn);
  k.prof('magazine', [[.06, -.16], [.105, -.16], [.115, -.195], [.06, -.2]], m === 0 ? .042 : .036, m === 2 ? 'brass' : 'dark', { g: 'mag' });
  k.box('triggerguard', [.007, .007, .055], [0, -.06, .0], P.dark, { lod: 1 }); k.box('trigger', [.005, .024, .006], [0, -.045, .014], 'steel', { lod: 2 });
  if (m === 0) rivets(k, -.1, .04, -.02, w * .46, 3);
  if (m === 1) { k.box('lanyardloop', [.02, .012, .012], [0, -.2, .09], 'steel', { lod: 1 }); }
  return { grip: [0, -.09, .07], fore: [-.03, -.11, .06], well: [0, -.16, .085], work: [0, .035, .05], muzzle: [0, .022, mz - .01], port: [w / 2 + .006, .03, -.03], sightY: .066, rearZ: .06, frontZ: -.11,
    side: w / 2, top: .052, bottom: -.04, barrelY: .022, barrelZ0: -.13, barrelZ1: mz, foreZ: -.06, stockZ: .07, stockY: -.11 };
}
const FAMILY_BUILD: Record<IronFam, (k: Kit, d: ReturnType<typeof dice>) => Anchors> = { rifle, burst, scatter, long, pistol };

// ---------------------------------------------------------------- grades, one-offs and tricks
function grades(k: Kit, A: Anchors, d: ReturnType<typeof dice>) {
  const gi = k.gi, fam = k.fam, under = A.barrelY - (fam === 'pistol' ? .03 : .04);
  if (gi === 0) {
    // Issue: tape round the fore end and the stock, and a scuffed patch of bare metal
    const n = 1 + d.int(2);
    for (let i = 0; i < n; i++) { const z = A.foreZ + d.range(-.06, .06); k.box('tape', [A.side * 2 + .012, .07, .03 + d.range(0, .02)], [0, A.barrelY - .02, z], 'tape', { lod: 1 }); }
    if (fam !== 'pistol') k.box('stocktape', [A.side * 2 + .01, .05, .045], [0, A.stockY + .01, A.stockZ + d.range(-.04, .04)], 'tape', { lod: 1 });
    else k.box('griptape', [.05, .04, .02], [0, -.12, .09], 'tape', { lod: 1, r: [-.4, 0, 0] });
    k.box('scuff', [.002, .022, .05], [A.side + .001, -.01, d.range(-.1, .05)], 'plate', { lod: 2 });
    return;
  }
  // Tuned and up: a hood over the front sight and a bright dot on the post
  const fy = A.sightY;
  if (fam !== 'long') { k.ring('sighthood', .016, .003, [0, fy - .004, A.frontZ], 'steel', { lod: 1 }); k.ball('sightdot', [.0035, .0035, .0035], [0, fy - .002, A.frontZ + .003], 'glow', { lod: 1 }); }
  else k.cylx('tunedknob', .009, .02, [-.036, A.sightY, -.03], 'glow', { lod: 1 });
  if (gi >= 2) {
    // Fitted: hand-fitted panels on the grip, a cheek pad, sling swivels
    k.box('gripinlay', [.004, .07, .04], [fam === 'pistol' ? .025 : .026, A.grip[1] - .01, A.grip[2] + .01], 'wood', { lod: 1, r: [-.3, 0, 0] });
    k.box('gripinlayL', [.004, .07, .04], [fam === 'pistol' ? -.025 : -.026, A.grip[1] - .01, A.grip[2] + .01], 'wood', { lod: 1, r: [-.3, 0, 0] });
    if (fam !== 'pistol') { k.box('cheekpad', [.05, .018, .12], [0, A.stockY + .068, A.stockZ - .01], 'leather', { lod: 1 }); k.ring('swivel', .012, .003, [0, under - .01, A.foreZ - .07], 'steel', { lod: 1, x: true }); k.ring('swivelrear', .012, .003, [0, A.stockY - .1, A.stockZ + .08], 'steel', { lod: 1, x: true }); }
  }
  if (gi >= 3) {
    // Prize: gold engraving on both sides of the receiver, and a lamp under the barrel in the grade's colour
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) { const z = -.06 + i * .05; k.box('engraving', [.002, .004, .04], [sx * (A.side + .0015), .0 + (i % 2) * .012, z], 'brass', { lod: 2, r: [i % 2 ? .4 : -.4, 0, 0] }); k.ball('engravingdot', [.004, .004, .002], [sx * (A.side + .0015), -.02, z + .02], 'brass', { lod: 2 }); }
    const lz = fam === 'pistol' ? -.08 : A.foreZ - .05, ly = fam === 'pistol' ? -.02 : under - .015;
    k.cyl('lamp', .016, .018, .05, [0, ly, lz], 'dark', { lod: 1 }); k.cyl('lampglass', .015, .015, .004, [0, ly, lz - .027], 'grade', { lod: 1 });
  }
}
function oneoff(k: Kit, A: Anchors, which: OneoffPart) {
  const fam = k.fam, by = A.barrelY, mz = A.barrelZ1, pistol = fam === 'pistol', s = pistol ? .6 : 1;
  if (which === 'bayonet') { k.box('bayonetlug', [.02, .025, .04], [0, by - .03, mz + .06], 'dark'); k.prof('bayonet', [[mz + .05, by - .02], [mz - .24 * s, by - .03], [mz + .05, by - .055]], .006, 'plate'); }
  else if (which === 'gunshield') k.prof('gunshield', [[A.barrelZ0 + .02, by + .12 * s], [A.barrelZ0 - .02, by + .13 * s], [A.barrelZ0 - .02, by - .1 * s], [A.barrelZ0 + .02, by - .11 * s]], .16 * s, 'steel');
  else if (which === 'twinbarrel') { k.cyl('twinbarrel', .014, .014, (A.barrelZ0 - mz) * .9, [0, by - .045 * s, (A.barrelZ0 + mz) / 2], 'steel'); k.cyl('twinmuzzle', .02, .02, .03, [0, by - .045 * s, mz + .02], 'dark'); }
  else if (which === 'coilcage') { for (let i = 0; i < 5; i++) k.ring('coilcage', .045 * s, .007, [0, by, A.barrelZ0 - .04 - i * .035 * s], 'copper'); k.box('coilspine', [.008, .008, .18 * s], [0, by + .045 * s, A.barrelZ0 - .11 * s], 'copper'); }
  else if (which === 'crank') { k.cylx('crankwheel', .05 * s, .012, [A.side + .012, -.01, -.02], 'brass'); k.box('crankarm', [.008, .01, .05 * s], [A.side + .022, -.01, -.045 * s], 'steel'); k.ball('crankknob', [.012, .012, .012], [A.side + .03, -.01, -.07 * s], 'wood'); }
  else if (which === 'lantern') { k.box('lanternbody', [.06 * s, .07 * s, .07 * s], [0, A.top + .06 * s, -.12 * s], 'brass'); k.box('lanternglass', [.064 * s, .04 * s, .05 * s], [0, A.top + .06 * s, -.12 * s], 'grade'); k.ring('lanternhandle', .025 * s, .004, [0, A.top + .11 * s, -.12 * s], 'steel', { x: true }); }
  else if (which === 'hopper') { k.prof('hopper', [[.0, A.top], [-.12 * s, A.top], [-.16 * s, A.top + .1 * s], [.04 * s, A.top + .1 * s]], .07 * s, 'yellow'); k.box('hopperlid', [.075 * s, .01, .2 * s], [0, A.top + .105 * s, -.06 * s], 'dark'); }
  else { k.cylx('drumcage', .07 * s, .05 * s, [-A.side - .03 * s, -.02, -.05], 'steel'); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; k.box('cagebar', [.05 * s, .006, .006], [-A.side - .03 * s, -.02 + Math.cos(a) * .072 * s, -.05 + Math.sin(a) * .072 * s], 'copper'); } }
}
function trickPart(k: Kit, A: Anchors, t: TrickId) {
  const by = A.barrelY, z0 = A.barrelZ0, mz = A.barrelZ1, sx = A.side;
  switch (t) {
    case 'arc': for (let i = 0; i < 3; i++) k.ring('arccoil', .024, .004, [0, by, z0 - .05 - i * .016], 'copper', { lod: 1 }); k.ball('arcgap', [.006, .006, .006], [0, by + .03, z0 - .066], 'teal', { lod: 1 }); break;
    case 'leech': k.cyl('leechtube', .011, .011, .12, [-sx - .012, -.02, -.06], 'green', { lod: 1 }); for (const z of [-.12, .0]) k.cyl('leechcap', .013, .013, .012, [-sx - .012, -.02, z], 'brass', { lod: 1 }); break;
    case 'skip': k.box('skipplate', [.05, .005, .06], [0, by - .045, mz + .05], 'plate', { lod: 1, r: [-.35, 0, 0] }); break;
    case 'pierce': k.cone('piercespike', .007, .09, [0, by - .03, mz + .02], 'steel', { lod: 1 }); k.box('piercemount', [.012, .014, .03], [0, by - .03, mz + .07], 'dark', { lod: 1 }); break;
    case 'blast': k.cylx('blastcan', .016, .03, [sx + .016, -.01, -.1], 'red', { lod: 1 }); k.cylx('blastband', .017, .006, [sx + .016, -.01, -.1], 'haz', { lod: 2 }); break;
    case 'burn': k.cyl('burnnozzle', .006, .004, .05, [0, by - .028, mz + .03], 'brass', { lod: 1 }); k.ball('burnpilot', [.005, .005, .005], [0, by - .028, mz + .003], 'fire', { lod: 1 }); break;
    case 'quick': k.box('quickclip', [.012, .035, .06], [sx + .007, A.stockY + .02, A.stockZ - .04], 'yellow', { lod: 1 }); break;
    case 'shieldcut': for (const s of [-1, 1]) k.cone('shieldfork', .005, .05, [s * .012, by + .03, mz + .03], 'violet', { lod: 1 }); break;
    case 'platecut': k.prof('platechisel', [[mz + .05, by - .03], [mz + .0, by - .03], [mz + .01, by - .06], [mz + .025, by - .045], [mz + .035, by - .06]], .01, 'steel', { lod: 1 }); break;
    case 'paymaster': k.box('coinbox', [.012, .03, .04], [-sx - .006, -.025, .03], 'brass', { lod: 1 }); k.box('coinslot', [.002, .003, .02], [-sx - .013, -.012, .03], 'ink', { lod: 2 }); break;
  }
}

// ---------------------------------------------------------------- the recipe
const RECIPES = new Map<number, Recipe>();
/** The parts list of a found Ironhold gun, from its code (or its item). The same code gives the same list every time, on every machine. */
export function gunRecipe(code: number, _it?: GunItem): Recipe {
  code = code >>> 0; const had = RECIPES.get(code); if (had) return had;
  const r = buildRecipe(code); RECIPES.set(code, r); if (RECIPES.size > 2000) RECIPES.delete(RECIPES.keys().next().value!); return r;
}
/** The parts list made afresh (gunRecipe keeps them). */
export function buildRecipe(code: number): Recipe {
  code = code >>> 0;
  const it = makeItem(code) as GunItem;
  const p = codeParts(code), family = p.family as IronFam; if (!IRON_FAMS.includes(family)) throw new Error(`gunRecipe: ${p.family} is not an Ironhold gun`);
  const gi = GRADES.findIndex(x => x.id === p.grade);
  // the maker comes from the item's own dice, as items.ts draws it (first draw of the same seed)
  const mk = MAKER_INDEX[it.maker] ?? dice(fmix32(code ^ 0x5bd1e995)).int(3);
  const d = dice(fmix32(code ^ 0x2f6b3c1d)), k = new Kit(family, mk, gi), A = FAMILY_BUILD[family](k, d), core = k.parts.length;
  const tally = mk === 1 ? 3 + d.int(12) : 0; if (tally) tallyMarks(k, tally, -.1, family === 'pistol' ? -.02 : -.025, A.side + .001);
  grades(k, A, d);
  const oo: OneoffPart | '' = gi === 4 ? ONEOFF_PARTS[d.int(ONEOFF_PARTS.length)] : ''; if (oo) oneoff(k, A, oo);
  const tricks = it.tricks.map(t => t.id); for (const t of tricks) trickPart(k, A, t);
  return { code, family, maker: MAKER_IDS[mk], grade: gi, parts: k.parts, at: A, oneoff: oo, tricks, tally, tint: MAKER_TINT[mk], core };
}
const MAKER_INDEX: Record<string, number> = { Harrow: 0, Tally: 1, Deepwell: 2 };
/** The part-shape signature of a recipe: every part's name and shape, in order (optionally with its sizes), at or under a level of detail. */
export function signature(r: Recipe, sizes = false, lod: Lod = 2, core = false) {
  return (core ? r.parts.slice(0, r.core) : r.parts).filter(q => q.lod <= lod).map(q => `${q.name}:${q.shape}${sizes ? ':' + q.s.join(',') + '@' + q.p.join(',') : ''}`).join('|');
}
/** Every named part a family must have (gunart test): the shared ones and the family's own. */
export const FAMILY_PARTS: Record<IronFam, string[][]> = {
  // each entry is a list of names any one of which counts (a Tally skeleton stock is three bars, a Deepwell fore end is a drilled shroud)
  rifle: [['receiver'], ['barrel'], ['stock', 'stocktop'], ['grip'], ['magazine', 'drum'], ['rearsight'], ['brake', 'flashhider', 'compensator'], ['charginghandle'], ['boltface']],
  burst: [['receiver'], ['barrel'], ['stock', 'stocktop'], ['grip'], ['magazine'], ['rearsight'], ['tripleport'], ['charginghandle'], ['selector'], ['carryhandle']],
  scatter: [['receiver'], ['barrel'], ['stock', 'stocktop'], ['grip'], ['shelltube'], ['bead'], ['pump'], ['gate'], ['boltface']],
  long: [['action'], ['barrel'], ['stock', 'stocktop'], ['grip'], ['magazine'], ['scope'], ['brake', 'flashhider', 'suppressor'], ['boltbody'], ['bolthandle']],
  pistol: [['frame'], ['slide'], ['hammer'], ['grip'], ['magazine'], ['rearnotch'], ['nosenut', 'nosetube', 'rivetdie']],
};

// ---------------------------------------------------------------- the drawn picture
/** Each paint's colour on the drawn picture. */
export const MAT_COLOR: Record<Mat, string> = {
  steel: '#3a3d4a', dark: '#4a4f60', plate: '#8d95a6', yellow: '#f7b516', orange: '#ee7420', bone: '#d9cfb4', red: '#d8382c', leather: '#6a4230', cloth: '#a8744a',
  olive: '#6f7a55', rib: '#2b2a36', haz: '#f7b516', glass: '#59e6ff', glow: '#ffe27a', teal: '#35e0c8', ink: '#0e0d14', brass: '#b8913e', copper: '#b5653a', tape: '#9a9484',
  wood: '#8a5a34', grade: '#ffffff', green: '#7ad84a', violet: '#b58cff', fire: '#ff7a2a',
};
const esc = (n: number) => (Math.round(n * 10) / 10).toString();
/** The gun side-on, muzzle to the left, as an inked SVG picture `w` pixels wide: the card's and the Rack's picture. */
export function gunIcon(code: number, it?: GunItem, w = 240, h = 96): string {
  const r = gunRecipe(code, it), gc = GRADES[r.grade]?.color || '#fff', parts = r.parts.filter(q => q.lod <= 1);
  // the picture's frame: every part's side-on extent
  let z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9; const ext = (z: number, y: number) => { z0 = Math.min(z0, z); z1 = Math.max(z1, z); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  const shapes: { x: number; svg: (S: (z: number, y: number) => [number, number], k: number) => string }[] = [];
  for (const q of parts) {
    const [px, py, pz] = q.p, col = q.mat === 'grade' ? gc : MAT_COLOR[q.mat], rot = q.r[0];
    const poly = (pts: number[][]) => { for (const [a, b] of pts) ext(a, b); return (S: (z: number, y: number) => [number, number]) => pts.map(([a, b]) => S(a, b).map(esc).join(',')).join(' '); };
    const rect = (hw: number, hh: number, cz: number, cy: number, a: number) => { const c = Math.cos(a), s = Math.sin(a), pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([dz, dy]) => [cz + dz * c - dy * s, cy + dz * s + dy * c]); return poly(pts); };
    let draw: ((S: (z: number, y: number) => [number, number]) => string) | null = null;
    if (q.shape === 'prof' && q.pts) { const P = poly(q.pts.map(([a, b]) => [a + pz, b + py])); draw = S => `<polygon points="${P(S)}" fill="${col}"/>`; }
    else if (q.shape === 'box') { const P = rect(q.s[2] / 2, q.s[1] / 2, pz, py, -rot); draw = S => `<polygon points="${P(S)}" fill="${col}"/>`; }
    else if (q.shape === 'cyl') { const L = q.s[2] / 2, P = poly([[pz + L, py - q.s[0]], [pz - L, py - q.s[1]], [pz - L, py + q.s[1]], [pz + L, py + q.s[0]]]); draw = S => `<polygon points="${P(S)}" fill="${col}"/>`; }
    else if (q.shape === 'cone') { const L = q.s[2] / 2, P = poly([[pz + L, py - q.s[0]], [pz - L, py], [pz + L, py + q.s[0]]]); draw = S => `<polygon points="${P(S)}" fill="${col}"/>`; }
    else if (q.shape === 'cyly') { const L = q.s[2] / 2, P = rect(q.s[0], L, pz, py, 0); draw = S => `<polygon points="${P(S)}" fill="${col}"/>`; }
    else if (q.shape === 'cylx' || q.shape === 'ringx' || q.shape === 'ball') { const rz = q.shape === 'ball' ? q.s[2] : q.s[0], ry = q.shape === 'ball' ? q.s[1] : q.s[0]; ext(pz - rz, py - ry); ext(pz + rz, py + ry);
      draw = (S) => { const [cx, cy] = S(pz, py), [ex] = S(pz + rz, py), [, ey] = S(pz, py + ry); return `<ellipse cx="${esc(cx)}" cy="${esc(cy)}" rx="${esc(Math.abs(ex - cx))}" ry="${esc(Math.abs(ey - cy))}" fill="${q.shape === 'ringx' ? 'none' : col}"${q.shape === 'ringx' ? ` stroke="${col}" stroke-width="2"` : ''}/>`; }; }
    else if (q.shape === 'ring') { const P = rect(q.s[1] * 1.5, q.s[0], pz, py, 0); draw = S => `<polygon points="${P(S)}" fill="${col}"/>`; }
    if (draw) shapes.push({ x: px + (q.mat === 'ink' ? .01 : 0), svg: draw });
  }
  const pad = 6, sw = (w - pad * 2) / Math.max(.01, z1 - z0), sh = (h - pad * 2) / Math.max(.01, y1 - y0), k = Math.min(sw, sh);
  const ox = pad + ((w - pad * 2) - (z1 - z0) * k) / 2, oy = pad + ((h - pad * 2) - (y1 - y0) * k) / 2;
  const S = (z: number, y: number): [number, number] => [ox + (z - z0) * k, oy + (y1 - y) * k];
  // the far side first, so the near side's parts sit on top; one ink line round everything (the outline pass) and a thinner one round each part
  shapes.sort((a, b) => a.x - b.x);
  const body = shapes.map(s => s.svg(S, k)).join('');
  return `<svg class="gunicon" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><g stroke="#0e0d14" stroke-width="5" stroke-linejoin="round" fill="#0e0d14">${body.replace(/fill="[^"]*"/g, 'fill="#0e0d14"').replace(/stroke="[^"]*" stroke-width="2"/g, 'stroke="#0e0d14" stroke-width="5"')}</g><g stroke="#0e0d14" stroke-width="1.2" stroke-linejoin="round">${body}</g></svg>`;
}

// ---------------------------------------------------------------- how each family's shots are told apart on the wire
/** A shot's tracer width tells every screen which look to draw (src/shotfx.ts reads it): the found guns' families, a rifle's bright tracer
 *  round, the tricks that draw a line, and Ironhold's driven attacks. Each is a width no other shot in the game uses, so a plain shot of
 *  the same width cannot be mistaken for one. The number also sets how wide the look is drawn. */
export const IRON_W: Record<string, number> = {
  rifle: .07011, rifleTracer: .09012, burst: .05013, scatter: .03014, long: .12015, pistol: .08016,
  arc: .06021, pierce: .04022, skip: .05023,
  sapper: .06031, piledriver: .15032, piledriverset: .17033, flakkite: .07034, flakwalker: .07035, gadfly: .06036, staketurret: .08037, claimbarge: .07038, gantryflak: .10039, gantry: .14040,
};
const W_STYLE = new Map(Object.entries(IRON_W).map(([k, v]) => [v, k]));
/** The width to send for a look, with the gun's maker (0 Harrow, 1 Tally, 2 Deepwell) in its sixth decimal, so every screen tints it alike. */
export const ironW = (style: string, mk = 0) => IRON_W[style] + mk * 1e-6;
/** The look and maker a tracer width stands for, or null for any other shot. */
export function styleOfW(w: number): { style: string; mk: number } | null {
  if (!(w > 0) || w > .2) return null; const base = Math.round(w * 1e5) / 1e5, style = W_STYLE.get(base); if (!style) return null;
  const mk = Math.round((w - base) * 1e6); return mk >= 0 && mk <= 2 ? { style, mk } : null;
}
/** The look a driven Ironhold body's own gun is sent with, by body kind ('' for none): src/factions/ironhold/kit.ts driveGun reads it. */
export const drivenW = (kind: string) => IRON_W[kind] ? ironW(kind) : 0;
/** Where a driven Ironhold gun's round lands, for its own mark (src/loot/gunfx.ts sets it in the browser). */
export const DRIVEN_HOOK: { impact?: (g: any, kind: string, p: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, surf: string) => void } = {};
/** Which family a found gun code is, for the families here ('' for a Tuning, a Graft or anything else). */
export const ironFamily = (code: number): IronFam | '' => { const f = FAMILIES[(code >>> 24) & 15]; return IRON_FAMS.includes(f as IronFam) ? f as IronFam : ''; };
export type { Family };

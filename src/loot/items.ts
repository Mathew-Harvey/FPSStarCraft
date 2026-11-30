// The gun maker: every dropped gun (an Ironhold gun, a Veyl Tuning or a Gloam Graft) is made from one unsigned 32-bit number, its code.
// The same code makes the same item on every machine: the maker uses its own small integer dice (mulberry32 seeded by the code) and only
// plain + - * / and rounding, never Math.random, never the game's seeded dice, never Math.exp or Math.pow (those may differ between engines).
// Pure TypeScript: no three.js, no DOM, no Game. The match server, the replay worker and the browser all import this file.
//
// Bit layout of a code (bit 0 is the lowest):
//   bits 28-31  format version (4 bits). Version 1 is the only one now. 0 is never valid, so code 0 means "no drop".
//   bits 24-27  family (4 bits): index into FAMILIES (0 rifle, 1 burst, 2 scatter, 3 long, 4 pistol, 5 edge, 6 reed, 7 fang, 8 quill).
//   bits 21-23  grade (3 bits): 0 Issue, 1 Tuned, 2 Fitted, 3 Prize, 4 One-off. 5 to 7 are not valid.
//   bits 18-20  spare (3 bits): must be 0 in version 1. Later additions use these, or a new version number, so old guns never re-roll.
//   bits 0-17   roll seed (18 bits): 262,144 different guns for each family and grade.
// A later format must keep making version 1 codes exactly as this file does; add new rules under a new version number instead.

// ---------------------------------------------------------------- integer dice and hashes

/** A 32-bit integer hash finaliser (the murmur3 one): spreads every input bit over every output bit. */
export function fmix32(h: number): number {
  h = h >>> 0; h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0;
}
/** Hashes a list of integers into one 32-bit number. */
export function hashInts(...xs: number[]): number {
  let h = 0x9e3779b9;
  for (const x of xs) { h = fmix32(h ^ fmix32((x | 0) + 0x632be5ab)); h = (Math.imul(h, 5) + 0xe6546b64) >>> 0; }
  return fmix32(h ^ xs.length);
}
/** Small seeded dice (mulberry32). `u()` is a number from 0 up to (not including) 1, `int(n)` a whole number from 0 to n - 1. */
export function dice(seed: number) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (t ^ (t >>> 14)) >>> 0; };
  const u = () => next() / 4294967296;
  return { next, u, int: (n: number) => Math.floor(u() * n), range: (lo: number, hi: number) => lo + u() * (hi - lo) };
}
type Dice = ReturnType<typeof dice>;
const round = (x: number, step: number) => Math.round(x / step) * step;
/** Rounds to a number of decimals without float dust (0.1 + 0.2 style). */
const fix = (x: number, dp: number) => +x.toFixed(dp);

// ---------------------------------------------------------------- tables

export type Family = 'rifle' | 'burst' | 'scatter' | 'long' | 'pistol' | 'edge' | 'reed' | 'fang' | 'quill';
/** Family order is part of the code (bits 24-27): only ever add to the end. */
export const FAMILIES: Family[] = ['rifle', 'burst', 'scatter', 'long', 'pistol', 'edge', 'reed', 'fang', 'quill'];
/** Which side's killers drop each family: 0 Ironhold, 1 Veyl, 2 Gloam. */
export const FAMILY_SIDE: Record<Family, 0 | 1 | 2> = { rifle: 0, burst: 0, scatter: 0, long: 0, pistol: 0, edge: 1, reed: 1, fang: 2, quill: 2 };
/** The families each side's kills drop. */
export const SIDE_FAMILIES: Family[][] = [['rifle', 'burst', 'scatter', 'long', 'pistol'], ['edge', 'reed'], ['fang', 'quill']];
/** The family's name as a word on a card. */
export const FAMILY_NAME: Record<Family, string> = { rifle: 'Rifle', burst: 'Burst Rifle', scatter: 'Scattergun', long: 'Long Rifle', pistol: 'Rivet Pistol', edge: 'Edge', reed: 'Reed', fang: 'Fang', quill: 'Quill' };
/** What a drop is called on each side: an Ironhold gun, a Veyl Tuning, a Gloam Graft. */
export const DROP_WORD = ['Gun', 'Tuning', 'Graft'];
/** Which body kinds can hold which family, checked against each side's driven attacks. Ironhold: the five foot soldiers with a hand gun
 *  (Linesman, Breacher, Longshot, Patch and the Sapper) hold any Ironhold gun; workers, machines and fliers hold none. Veyl: the bodies that
 *  cut or slam up close (Cantor, Mute, Warden) take Edges, the ones that fire a beam or bolt (src/factions/veyl/units.ts GUNS and the Lancer)
 *  take Reeds. Gloam: the biters (Snapper, Mulcher, Husk, Pup, Gnatwing) take Fangs, the spitters (Quillback, Keeper, Shellback, Lobber,
 *  Needler, Bloater) take Quills. Workers (Rigger, Tender, Grazer), casters and the Blister, which bursts once, hold nothing. */
const IRON_HOLDERS = ['linesman', 'breacher', 'longshot', 'patch', 'sapper'];
export const HOLDERS: Record<Family, string[]> = {
  rifle: IRON_HOLDERS, burst: IRON_HOLDERS, scatter: IRON_HOLDERS, long: IRON_HOLDERS, pistol: IRON_HOLDERS,
  edge: ['cantor', 'mute', 'warden'], reed: ['lancer', 'tuner', 'chord', 'bell', 'reedwalker', 'swift', 'prism', 'omen'],
  fang: ['snapper', 'mulcher', 'husk', 'pup', 'gnatwing'], quill: ['quillback', 'keeper', 'shellback', 'lobber', 'needler', 'bloater'],
};
/** True when a body of this kind can use an item (or any item of this family). */
export const canHold = (kind: string, it: Family | { family: Family }) => HOLDERS[typeof it === 'string' ? it : it.family].includes(kind);
/** The families a body of this kind can hold (empty for a worker, a machine or a caster). */
export const holdable = (kind: string) => FAMILIES.filter(f => HOLDERS[f].includes(kind));

export type GradeId = 'issue' | 'tuned' | 'fitted' | 'prize' | 'oneoff';
export type Grade = GradeId | 'stock';
/** Grade order is part of the code (bits 21-23). band = how much better than stock (percent of sustained damage per second at the family's
 *  home range, reloads included) a gun of this grade is; tricks = how many tricks it carries; strong = its trick uses the stronger number. */
export const GRADES: { id: GradeId; name: string; color: string; band: [number, number]; tricks: number; strong: boolean }[] = [
  { id: 'issue', name: 'Issue', color: '#e6e6e2', band: [10, 18], tricks: 0, strong: false },
  { id: 'tuned', name: 'Tuned', color: '#5cc14a', band: [18, 30], tricks: 0, strong: false },
  { id: 'fitted', name: 'Fitted', color: '#4a8ee6', band: [30, 42], tricks: 1, strong: false },
  { id: 'prize', name: 'Prize', color: '#a65ee6', band: [42, 55], tricks: 1, strong: true },
  { id: 'oneoff', name: 'One-off', color: '#e6b23a', band: [55, 70], tricks: 2, strong: true },
];
/** Colour and name for the stock grade (the body's own gun), for cards that show it beside a drop. */
export const STOCK_GRADE = { id: 'stock' as const, name: 'Stock', color: '#9a9a94' };
/** How far inside each band edge the maker aims (percent), so rounding a stat never pushes a gun out of its band. */
export const BAND_MARGIN = .4;
export const gradeIndex = (g: Grade) => g === 'stock' ? -1 : GRADES.findIndex(x => x.id === g);

/** Seconds between the rounds of one burst (burst guns only; cd is the pause after a burst before the next pull). */
export const BURST_GAP = .07;
/** The range (m) each family's dps is measured at: where that gun is meant to be used. */
export const HOME: Record<Family, number> = { rifle: 20, burst: 20, scatter: 8, long: 40, pistol: 15, edge: 2, reed: 12, fang: 2, quill: 10 };
/** A Tuning or Graft has no gun numbers of its own: it multiplies the body's attack. Its dps is this nominal figure times dmgMul x rateMul. */
export const TUNE_DPS = 100;

// ---------------------------------------------------------------- items

export interface Trick { id: TrickId; name: string; text: string; strength: number; }
export interface Spread { hip: number; ads: number; bloom: number; recover: number; }
interface Base { code: number; family: Family; side: 0 | 1 | 2; grade: Grade; maker: string; name: string; tricks: Trick[]; better: number; }
/** An Ironhold gun. dmg per bullet (or per pellet), cd seconds between shots (between bursts for burst guns), burst rounds per pull,
 *  reload seconds, crit the weak point multiplier, reach [full damage to, no damage past] in metres, spread in radians of cone (hip fire,
 *  aimed, added per shot, taken off per second), kick recoil scale, adsTime seconds to aim, zoom degrees of view taken off when aimed. */
export interface GunItem extends Base {
  kind: 'gun';
  dmg: number; pellets: number; cd: number; burst: number; mag: number; reload: number; crit: number; reach: [number, number];
  spread: Spread; kick: number; adsTime: number; zoom: number;
}
/** A Veyl Tuning or a Gloam Graft: multipliers on the body's own attack. rateMul above 1 swings or spits faster. */
export interface TuneItem extends Base { kind: 'tuning' | 'graft'; dmgMul: number; rateMul: number; crit: number; reachMul: number; }
export type Item = GunItem | TuneItem;

const gun = (family: Family, o: Omit<GunItem, 'kind' | 'code' | 'family' | 'side' | 'grade' | 'maker' | 'tricks' | 'better'>): GunItem =>
  ({ kind: 'gun', code: 0, family, side: 0, grade: 'stock', maker: 'Stock', tricks: [], better: 0, ...o });
const tune = (family: Family, name: string, crit: number): TuneItem =>
  ({ kind: FAMILY_SIDE[family] === 1 ? 'tuning' : 'graft', code: 0, family, side: FAMILY_SIDE[family], grade: 'stock', maker: 'Stock', name, tricks: [], better: 0, dmgMul: 1, rateMul: 1, crit, reachMul: 1 });
/** The stock gun of each family, as an Item, so comparisons and dps share one code path. The Ironhold numbers are the driven guns' numbers in
 *  src/factions/ironhold/rules.ts (GUNS, SHOT, REACH). spread.ads is SHOT.sp x (1 - adsK); bloom is the per-shot bloom updateGun adds;
 *  recover (per second), adsTime and the Scattergun's spread are this file's figures. The burst family's stock is the Rifle. */
export const STOCK: Record<Family, Item> = {
  rifle: gun('rifle', { name: 'Rifle', dmg: 7, pellets: 1, cd: .12, burst: 1, mag: 24, reload: 1.5, crit: 2.2, reach: [28, 45], spread: { hip: .011, ads: .00275, bloom: .1, recover: 3 }, kick: .007, adsTime: .2, zoom: 24 }),
  burst: gun('burst', { name: 'Rifle', dmg: 7, pellets: 1, cd: .12, burst: 1, mag: 24, reload: 1.5, crit: 2.2, reach: [28, 45], spread: { hip: .011, ads: .00275, bloom: .1, recover: 3 }, kick: .007, adsTime: .2, zoom: 24 }),
  scatter: gun('scatter', { name: 'Scattergun', dmg: 6, pellets: 9, cd: .78, burst: 1, mag: 6, reload: 2.1, crit: 1.5, reach: [10, 34], spread: { hip: .06, ads: .045, bloom: 0, recover: 3 }, kick: .03, adsTime: .25, zoom: 10 }),
  long: gun('long', { name: 'Long Rifle', dmg: 58, pellets: 1, cd: 1.15, burst: 1, mag: 5, reload: 2.4, crit: 2.6, reach: [50, 80], spread: { hip: .05, ads: .00025, bloom: 1, recover: 1.2 }, kick: .03, adsTime: .35, zoom: 50 }),
  pistol: gun('pistol', { name: 'Rivet Pistol', dmg: 6, pellets: 1, cd: .2, burst: 1, mag: 14, reload: 1.3, crit: 2, reach: [22, 40], spread: { hip: .014, ads: .0056, bloom: .2, recover: 3 }, kick: .006, adsTime: .15, zoom: 10 }),
  // A Tuning or Graft's weak point multiplier replaces the x2 the plain driven attacks use (src/weak.ts DRIVE_WEAK).
  edge: tune('edge', 'Common Edge', 2), reed: tune('reed', 'Common Reed', 2),
  fang: tune('fang', 'Common Fang', 2), quill: tune('quill', 'Common Quill', 2),
};
/** What a rolled burst rifle starts from before its maker and grade change it: three rounds a pull, a short pause between pulls. */
export const BURST_BASE = { burst: 3, cd: .3, mag: 24 };

/** Damage fraction at a distance: full to reach[0], none past reach[1], a straight line between. */
/** `up` stretches where the shot is spent: a body standing high over its target reaches further (src/cover.ts upK). */
export const reachK = (reach: [number, number], d: number, up = 1) => { const e = reach[1] * up; return d <= reach[0] ? 1 : d >= e ? 0 : 1 - (d - reach[0]) / (e - reach[0]); };
/** Sustained damage per second against a body (no weak point) at the family's home range, reloads included: one whole magazine and its
 *  reload, divided by the time they take. A Tuning or Graft: TUNE_DPS x dmgMul x rateMul. */
export function dps(s: Item): number {
  if (s.kind !== 'gun') return TUNE_DPS * s.dmgMul * s.rateMul;
  const pulls = s.mag / s.burst, magTime = pulls * (s.cd + (s.burst - 1) * BURST_GAP);
  return s.mag * s.pellets * s.dmg * reachK(s.reach, HOME[s.family]) / (magTime + s.reload);
}
/** Percent this item's dps is above its family's stock. */
export const betterThan = (s: Item, stock: Item = STOCK[s.family]) => (dps(s) / dps(stock) - 1) * 100;

// ---------------------------------------------------------------- makers

/** The three makers on each side. Same habits everywhere: 0 hits hard, fires slow, kicks; 1 fires fast, small magazine, light bullets;
 *  2 big magazine, steady, plain damage. The maker changes where a grade's gain is spent, never how much there is (dmg is solved last). */
export const MAKERS: string[][] = [['Harrow', 'Tally', 'Deepwell'], ['Low Choir', 'Quick Choir', 'Still Choir'], ['Old Brood', 'Young Brood', 'Deep Brood']];
/** Each Ironhold maker's ranges, as multipliers on the stock number (a random point between the two is used). crit is added, not multiplied.
 *  pellets is the Scattergun's pellet count from that maker. */
export const MAKER_HABIT = [
  { cd: [1.12, 1.3], mag: [.85, 1], reload: [1, 1.1], kick: [1.25, 1.5], spread: [.95, 1.1], crit: [.1, .3], adsTime: [1, 1.1], pellets: 7 },     // Harrow
  { cd: [.72, .86], mag: [.6, .8], reload: [.8, .92], kick: [.75, .9], spread: [1, 1.15], crit: [0, .15], adsTime: [.8, .9], pellets: 10 },      // Tally
  { cd: [.95, 1.05], mag: [1.3, 1.7], reload: [1.05, 1.2], kick: [.6, .8], spread: [.8, .92], crit: [-.1, 0], adsTime: [.95, 1.05], pellets: 9 }, // Deepwell
];
/** Veyl and Gloam makers: the range rateMul is drawn from (dmgMul is then solved so dmgMul x rateMul lands in the band); crit added; reachMul. */
export const TUNE_HABIT = [
  { rate: [.82, .94], crit: [.1, .3], reach: [1, 1.06] },     // hits hard, swings slow
  { rate: [1.12, 1.3], crit: [0, .1], reach: [.96, 1.02] },   // swings fast, lighter hits
  { rate: [.97, 1.05], crit: [-.05, .05], reach: [1.04, 1.14] }, // steady, plain damage, a little more reach
];
/** Extra reach each grade step adds on top (multiplier per grade index), and the random reach spread for every gun. */
export const REACH_ROLL = { perGrade: .03, lo: 1, hi: 1.1 };

// ---------------------------------------------------------------- tricks

export type TrickId = 'pierce' | 'blast' | 'arc' | 'leech' | 'quick' | 'skip' | 'burn' | 'shieldcut' | 'platecut' | 'paymaster';
/** Every trick. s = [strength on a Fitted gun, strength on a Prize or One-off gun]; n = a fixed second number (metres for blast and arc);
 *  grades = which grades may roll it; notFor = families it never goes on; tag = the word it adds to a gun's name.
 *  Tricks do not count toward the grade's dps band: the band is about the gun's plain numbers, and the trick's strength is stated apart. */
export const TRICKS: Record<TrickId, { id: TrickId; name: string; tag: string; s: [number, number]; n?: number; grades: GradeId[]; notFor: Family[]; line: (s: number, n: number) => string }> = {
  pierce: { id: 'pierce', name: 'Pierce', tag: 'Piercing', s: [.5, .75], grades: ['fitted', 'prize', 'oneoff'], notFor: [], line: s => `Goes through a body: the next one in line takes ${pct(s)} of the damage.` },
  blast: { id: 'blast', name: 'Blast', tag: 'Blasting', s: [.25, .4], n: 2.5, grades: ['prize', 'oneoff'], notFor: [], line: (s, n) => `Each hit bursts: ${pct(s)} of its damage to everything within ${n} m.` },
  arc: { id: 'arc', name: 'Arc', tag: 'Arcing', s: [.3, .45], n: 6, grades: ['prize', 'oneoff'], notFor: [], line: (s, n) => `Each hit jumps to a second enemy within ${n} m for ${pct(s)} of the damage.` },
  leech: { id: 'leech', name: 'Leech', tag: 'Leeching', s: [.06, .1], grades: ['fitted', 'prize', 'oneoff'], notFor: [], line: s => `Each hit heals you ${pct(s)} of its damage.` },
  quick: { id: 'quick', name: 'Quick', tag: 'Quick', s: [.5, 1], grades: ['fitted', 'prize', 'oneoff'], notFor: ['edge', 'fang'], line: s => s >= 1 ? 'A kill reloads the gun.' : `A kill puts ${pct(s)} of a magazine back.` },
  skip: { id: 'skip', name: 'Skip', tag: 'Skipping', s: [.6, .85], grades: ['fitted', 'prize', 'oneoff'], notFor: ['edge', 'fang'], line: s => `A shot that hits ground or a wall bounces once and keeps ${pct(s)} of its damage.` },
  burn: { id: 'burn', name: 'Burn', tag: 'Burning', s: [.3, .5], grades: ['fitted', 'prize', 'oneoff'], notFor: [], line: s => `Hits burn for another ${pct(s)} of their damage over 3 s.` },
  shieldcut: { id: 'shieldcut', name: 'Shield Cut', tag: 'Shieldcut', s: [2, 2.6], grades: ['fitted', 'prize', 'oneoff'], notFor: [], line: s => `Deals ${s}x damage to Veyl shields.` },
  platecut: { id: 'platecut', name: 'Plate Cut', tag: 'Platecut', s: [.35, .6], grades: ['fitted', 'prize', 'oneoff'], notFor: [], line: s => `Deals ${pct(s)} more to armoured and plated bodies.` },
  paymaster: { id: 'paymaster', name: 'Paymaster', tag: 'Paying', s: [4, 8], grades: ['prize', 'oneoff'], notFor: [], line: s => `A kill banks ${s} ore.` },
};
export const TRICK_IDS = Object.keys(TRICKS) as TrickId[];
function pct(x: number) { return `${Math.round(x * 100)}%`; }
/** A trick as it sits on an item, with its numbers written into its line. */
export function trickOf(id: TrickId, strong: boolean): Trick {
  const T = TRICKS[id], s = T.s[strong ? 1 : 0];
  return { id, name: T.name, text: T.line(s, T.n ?? 0), strength: s };
}

// ---------------------------------------------------------------- names

/** The word each grade puts in a plain gun's name, per side. (One-offs get their own name instead.) */
export const GRADE_WORD: string[][] = [['Issue', 'Tuned', 'Fitted', 'Prize'], ['Plain', 'True', 'Clear', 'Bright'], ['Fresh', 'Ripe', 'Swollen', 'Old-growth']];
/** One-off names: a first word and a second word, both drawn by the gun's dice, per side. Every pairing is meant to read as a name
 *  (12 x 12 = 144 per side), in the side's own dry voice. */
export const ONEOFF_WORDS: [string[], string[]][] = [
  [['Final', 'Late', 'Overdue', 'Standing', 'Closing', 'Second', 'Last', 'Short', 'Hard', 'Night', 'Back', 'Unpaid'],
    ['Notice', 'Shift', 'Payment', 'Order', 'Clause', 'Quota', 'Audit', 'Invoice', 'Account', 'Ledger', 'Contract', 'Settlement']],
  [['Low', 'Held', 'Still', 'Clear', 'Last', 'Open', 'Bright', 'Quiet', 'Long', 'Struck', 'Even', 'Far'],
    ['Note', 'Chord', 'Rest', 'Measure', 'Silence', 'Tone', 'Interval', 'Cadence', 'Refrain', 'Hum', 'Pitch', 'Verse']],
  [['Old', 'Hungry', 'Deep', 'Soft', 'Wet', 'Sour', 'Slow', 'Many', 'Under', 'Blind', 'Patient', 'Brood'],
    ['Mouth', 'Tooth', 'Root', 'Swell', 'Hunger', 'Molt', 'Kin', 'Spine', 'Gut', 'Clutch', 'Bloom', 'Mother']],
];
/** A few One-off names that are not word pairs, picked one time in eight (Ironhold only). */
export const ONEOFF_FIXED: string[][] = [['Severance Pay', 'Overtime Clause', 'Hazard Bonus', 'Exit Interview', 'Golden Handshake', 'Gross Margin', 'Writ of Seizure', 'Mineral Rights'], [], []];

function plainName(side: number, maker: string, family: Family, gi: number, tricks: Trick[]) {
  const tag = tricks.length ? TRICKS[tricks[0].id].tag + ' ' : '';
  return `${maker} ${GRADE_WORD[side][gi]} ${tag}${FAMILY_NAME[family]}`;
}
function oneoffName(side: number, d: Dice) {
  const fixed = ONEOFF_FIXED[side];
  if (fixed.length && d.int(8) === 0) return fixed[d.int(fixed.length)];
  const [a, b] = ONEOFF_WORDS[side]; return `${a[d.int(a.length)]} ${b[d.int(b.length)]}`;
}

// ---------------------------------------------------------------- codes

export const CODE_VERSION = 1;
export const SEED_BITS = 18;
export interface CodeParts { family: Family; grade: GradeId; seed: number; v?: number; }
/** Builds a code from its parts. The seed is cut to SEED_BITS bits. */
export function itemCode(p: CodeParts): number {
  const f = FAMILIES.indexOf(p.family), gi = GRADES.findIndex(g => g.id === p.grade);
  if (f < 0 || gi < 0) throw new Error(`itemCode: bad family or grade (${p.family}, ${p.grade})`);
  return (((p.v ?? CODE_VERSION) & 15) << 28 | f << 24 | gi << 21 | (p.seed & ((1 << SEED_BITS) - 1))) >>> 0;
}
/** Splits a code into its parts (does not check it; see isValidCode). */
export function codeParts(code: number) {
  code = code >>> 0;
  return { v: code >>> 28, family: FAMILIES[(code >>> 24) & 15], grade: GRADES[(code >>> 21) & 7]?.id, spare: (code >>> 18) & 7, seed: code & ((1 << SEED_BITS) - 1) };
}
/** True when the code is a whole number 1 to 2^32 - 1 that this version of the maker can make. */
export function isValidCode(code: unknown): code is number {
  if (typeof code !== 'number' || !Number.isInteger(code) || code <= 0 || code > 0xffffffff) return false;
  const p = codeParts(code); return p.v === CODE_VERSION && !!p.family && !!p.grade && p.spare === 0;
}

// ---------------------------------------------------------------- the maker

/** Makes the item a code stands for. Same code, same item, every machine. Throws on an invalid code (check with isValidCode first). */
export function makeItem(code: number): Item {
  if (!isValidCode(code)) throw new Error(`makeItem: invalid code ${code}`);
  code = code >>> 0;
  const p = codeParts(code), family = p.family, side = FAMILY_SIDE[family], gi = GRADES.findIndex(g => g.id === p.grade), G = GRADES[gi];
  const d = dice(fmix32(code ^ 0x5bd1e995)), mk = d.int(3);
  const [lo, hi] = G.band, target = d.range(lo + BAND_MARGIN, hi - BAND_MARGIN);
  // tricks: from the ones this grade and family may roll, no repeats
  const tricks: Trick[] = [], pool = TRICK_IDS.filter(t => TRICKS[t].grades.includes(G.id) && !TRICKS[t].notFor.includes(family));
  for (let i = 0; i < G.tricks && pool.length; i++) tricks.push(trickOf(pool.splice(d.int(pool.length), 1)[0], G.strong));
  const name = G.id === 'oneoff' ? oneoffName(side, d) : '';
  const item = side === 0 ? makeGun(family, gi, mk, target, d) : makeTune(family, gi, mk, target, d);
  item.code = code; item.grade = G.id; item.maker = MAKERS[side][mk]; item.tricks = tricks;
  item.name = name || plainName(side, item.maker, family, gi, tricks);
  item.better = fix(betterThan(item), 1);
  return item;
}

const R = (d: Dice, r: number[]) => d.range(r[0], r[1]);
function makeGun(family: Family, gi: number, mk: number, target: number, d: Dice): GunItem {
  const S = STOCK[family] as GunItem, H = MAKER_HABIT[mk], isBurst = family === 'burst';
  const baseCd = isBurst ? BURST_BASE.cd : S.cd, baseMag = isBurst ? BURST_BASE.mag : S.mag, burst = isBurst ? BURST_BASE.burst : 1;
  const cd = Math.max(.05, fix(round(baseCd * R(d, H.cd), .005), 3));
  let mag = Math.round(baseMag * R(d, H.mag)); mag = isBurst ? Math.max(6, round(mag, 3)) : Math.max(2, mag);
  const reload = Math.max(.5, fix(round(S.reload * R(d, H.reload), .05), 2));
  const pellets = family === 'scatter' ? H.pellets : 1;
  const sp = R(d, H.spread), rm = R(d, [REACH_ROLL.lo, REACH_ROLL.hi]) + gi * REACH_ROLL.perGrade;
  const g: GunItem = {
    ...S,
    dmg: 1, pellets, cd, burst, mag, reload,
    crit: fix(S.crit + R(d, H.crit), 2),
    reach: [Math.max(HOME[family] + 1, Math.round(S.reach[0] * rm)), Math.round(S.reach[1] * rm)],
    spread: { hip: fix(S.spread.hip * sp, 5), ads: fix(S.spread.ads * sp, 6), bloom: fix(S.spread.bloom * R(d, [.9, 1.1]), 3), recover: fix(S.spread.recover * R(d, [.9, 1.15]), 2) },
    kick: fix(S.kick * R(d, H.kick), 4), adsTime: fix(S.adsTime * R(d, H.adsTime), 3), zoom: S.zoom,
  };
  // Solve damage per bullet so dps lands on the target, then step it by .01 until it sits inside the band.
  const want = dps(S) * (1 + target / 100); g.dmg = fix(want / dps(g), 2);
  const [lo, hi] = GRADES[gi].band;
  for (let i = 0; i < 400 && betterThan(g) < lo + .05; i++) g.dmg = fix(g.dmg + .01, 2);
  for (let i = 0; i < 400 && betterThan(g) > hi - .05; i++) g.dmg = fix(g.dmg - .01, 2);
  return g;
}
function makeTune(family: Family, gi: number, mk: number, target: number, d: Dice): TuneItem {
  const S = STOCK[family] as TuneItem, H = TUNE_HABIT[mk];
  const t: TuneItem = { ...S, rateMul: fix(R(d, H.rate), 3), crit: fix(S.crit + R(d, H.crit), 2), reachMul: fix(R(d, H.reach) + gi * REACH_ROLL.perGrade / 2, 3), dmgMul: 1 };
  t.dmgMul = fix((1 + target / 100) / t.rateMul, 3);
  const [lo, hi] = GRADES[gi].band;
  for (let i = 0; i < 400 && betterThan(t) < lo + .05; i++) t.dmgMul = fix(t.dmgMul + .001, 3);
  for (let i = 0; i < 400 && betterThan(t) > hi - .05; i++) t.dmgMul = fix(t.dmgMul - .001, 3);
  return t;
}

// ---------------------------------------------------------------- drops

/** The kill a drop is rolled for. `hold` (optional): the families the killer's body can use, and `holdOdds` the chance (0 to 1) that the drop is
 *  one of them; left out, the family is drawn from all of the side's families. */
export interface DropCtx { matchSeed: number; victimId: number; killCount: number; victimCost: number; minute: number; weak: boolean; streak: number; side: 0 | 1 | 2; dropEvery: number; hold?: Family[]; holdOdds?: number; }
/** Drop odds. Every number here is a dial.
 *  base: the weight of each grade (Issue, Tuned, Fitted, Prize, One-off) for a cheap kill at minute 0.
 *  A kill earns "luck" L from the victim's cost, the minute, a weak point hit and the killer's streak; grade i's weight is then
 *  base[i] x (1 + rise x L)^i, so luck lifts the higher grades the most.
 *  dropEvery = n: a kill drops with chance 1 in n, and every `shiftEvery` of n moves the drawn grade one step up (at most maxShift). */
export const DROPS = {
  base: [60, 27, 10, 2.6, .4],
  rise: .5,
  cost: { lo: 45, hi: 400, luck: .8 },   // victim cost 45 ore adds 0, 400 ore or more adds .8
  minute: { full: 25, luck: .8 },        // minute 0 adds 0, minute 25 or later adds .8
  weak: .4,                              // a weak point kill adds .4
  streak: { per: .06, max: 10 },         // each kill in the killer's streak adds .06, counted up to 10
  shiftEvery: 3, maxShift: 2,
  family: [[30, 20, 18, 14, 18], [50, 50], [50, 50]] as number[][],   // weights of each side's families, in SIDE_FAMILIES order
};
const clamp01 = (x: number) => x < 0 ? 0 : x > 1 ? 1 : x;
/** How lucky a kill is (see DROPS). */
export function dropLuck(c: Pick<DropCtx, 'victimCost' | 'minute' | 'weak' | 'streak'>) {
  const D = DROPS;
  return clamp01(((c.victimCost || 0) - D.cost.lo) / (D.cost.hi - D.cost.lo)) * D.cost.luck + clamp01((c.minute || 0) / D.minute.full) * D.minute.luck
    + (c.weak ? D.weak : 0) + Math.min(D.streak.max, Math.max(0, c.streak || 0)) * D.streak.per;
}
/** The chance of each grade (summing to 1) for a kill, before the dropEvery shift. */
export function gradeOdds(c: Pick<DropCtx, 'victimCost' | 'minute' | 'weak' | 'streak'>): number[] {
  const k = 1 + DROPS.rise * dropLuck(c); let m = 1; const w: number[] = [];
  for (let i = 0; i < DROPS.base.length; i++) { w.push(DROPS.base[i] * m); m *= k; }
  const sum = w.reduce((a, b) => a + b, 0); return w.map(x => x / sum);
}
/** The code of the item a kill drops, or 0 when it drops nothing. A pure function of its inputs: the dice come from a hash of
 *  matchSeed, victimId and killCount alone, so every machine that knows the kill agrees on the drop. */
export function rollDrop(c: DropCtx): number {
  const every = Math.max(1, Math.floor(c.dropEvery || 1)), d = dice(hashInts(c.matchSeed, c.victimId, c.killCount));
  const hit = d.u(); if (every > 1 && hit * every >= 1) return 0;
  const odds = gradeOdds(c); let u = d.u(), gi = 0;
  while (gi < odds.length - 1 && u >= odds[gi]) { u -= odds[gi]; gi++; }
  gi = Math.min(GRADES.length - 1, gi + Math.min(DROPS.maxShift, Math.floor(every / DROPS.shiftEvery)));
  const side = c.side === 1 || c.side === 2 ? c.side : 0, fams = SIDE_FAMILIES[side], fw = DROPS.family[side];
  let f = d.u() * fw.reduce((a, b) => a + b, 0), fi = 0; while (fi < fams.length - 1 && f >= fw[fi]) { f -= fw[fi]; fi++; }
  const seed = d.next(); let fam = fams[fi];
  // A body that can hold some of the side's families gets one of those most of the time: two more draws, after the ones above, so a kill
  // with no `hold` list rolls exactly what it always did.
  const can = (c.hold || []).filter(x => fams.includes(x));
  if (can.length && !can.includes(fam) && d.u() < (c.holdOdds ?? 1)) { const cw = can.map(x => fw[fams.indexOf(x)]); let h = d.u() * cw.reduce((a, b) => a + b, 0), hi = 0; while (hi < can.length - 1 && h >= cw[hi]) { h -= cw[hi]; hi++; } fam = can[hi]; }
  return itemCode({ family: fam, grade: GRADES[gi].id, seed });
}

// ---------------------------------------------------------------- cards

export interface StatLine { key: string; label: string; value: string; delta: number; deltaText: string; good: boolean; }
export interface Card { title: string; grade: string; color: string; kind: string; maker: string; better: string; stats: StatLine[]; tricks: string[]; }
const f1 = (x: number) => fix(x, 1).toString(), f2 = (x: number) => fix(x, 2).toString();
/** Rounds a minute a gun fires with the trigger held (a burst's rounds come BURST_GAP apart, then the pause). */
export const rpm = (g: GunItem) => 60 * g.burst / (g.cd + (g.burst - 1) * BURST_GAP);
/** Lines for a pick-up card: each stat with its change against `other` (by default the family's stock gun). `good` says whether the change
 *  helps (lower is better for time between shots, reload, spread, kick and aim time). A stat that has not changed has delta 0 and good true. */
export function describe(item: Item, other: Item = STOCK[item.family]): Card {
  const G = item.grade === 'stock' ? STOCK_GRADE : GRADES[gradeIndex(item.grade)];
  const stats: StatLine[] = [];
  const add = (key: string, label: string, a: number, b: number, show: (x: number) => string, higherGood: boolean, signed = (x: number) => show(Math.abs(x))) => {
    // a change too small to show (both read the same, or the change itself rounds to nothing, like 600 rpm against 600.3) counts as none
    let delta = fix(a - b, 4); if (delta !== 0 && (show(a) === show(b) || !/[1-9]/.test(signed(delta)))) delta = 0;
    stats.push({ key, label, value: show(a), delta, deltaText: delta === 0 ? '' : (delta > 0 ? '+' : '-') + signed(delta), good: delta === 0 || (delta > 0) === higherGood });
  };
  add('dps', 'Damage per second', dps(item), dps(other), f1, true);
  if (item.kind === 'gun' && other.kind === 'gun') {
    add('dmg', item.pellets > 1 ? 'Damage per pellet' : 'Damage', item.dmg, other.dmg, f2, true);
    if (item.pellets > 1 || other.pellets > 1) add('pellets', 'Pellets', item.pellets, other.pellets, x => `${x}`, true);
    if (item.burst > 1 || other.burst > 1) add('burst', 'Rounds per pull', item.burst, other.burst, x => `${x}`, true);
    add('cd', 'Time between shots', item.cd, other.cd, x => `${fix(x, 3)} s`, false);
    add('rate', 'Fire rate', rpm(item), rpm(other), x => `${Math.round(x)} rpm`, true, x => `${Math.round(x)}`);
    add('mag', 'Magazine', item.mag, other.mag, x => `${x}`, true);
    add('reload', 'Reload', item.reload, other.reload, x => `${f2(x)} s`, false);
    add('crit', 'Weak point', item.crit, other.crit, x => `x${f2(x)}`, true, x => f2(x));
    add('reach', 'Full damage to', item.reach[0], other.reach[0], x => `${x} m`, true);
    add('spread', 'Hip spread', item.spread.hip, other.spread.hip, x => `${fix(x * 1000, 1)}`, false);
    add('kick', 'Kick', item.kick, other.kick, x => `${fix(x * 1000, 1)}`, false);
    add('adsTime', 'Time to aim', item.adsTime, other.adsTime, x => `${f2(x)} s`, false);
  } else if (item.kind !== 'gun' && other.kind !== 'gun') {
    add('dmgMul', 'Damage', item.dmgMul, other.dmgMul, x => `x${f2(x)}`, true, x => f2(x));
    add('rateMul', item.family === 'edge' || item.family === 'fang' ? 'Swing speed' : 'Fire speed', item.rateMul, other.rateMul, x => `x${f2(x)}`, true, x => f2(x));
    add('crit', 'Weak point', item.crit, other.crit, x => `x${f2(x)}`, true, x => f2(x));
    add('reachMul', 'Reach', item.reachMul, other.reachMul, x => `x${f2(x)}`, true, x => f2(x));
  }
  return {
    title: item.name, grade: G.name, color: G.color, kind: DROP_WORD[item.side], maker: item.maker,
    better: item.grade === 'stock' ? '' : `${f1(item.better)}% better than stock`, stats, tricks: item.tricks.map(t => `${t.name}: ${t.text}`),
  };
}

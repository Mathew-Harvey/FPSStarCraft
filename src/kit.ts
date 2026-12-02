// One kit shape for every body a person can drive (stage 9a). In first person every body has the same six slots on the same keys:
//   left mouse  main      the body's own attack
//   right mouse second    aim, focus, brace, lunge, pounce or the body's second attack (as before)
//   C           one       ability one
//   E           two       ability two
//   Left Alt    move      the movement skill: the dash, or the body's own blink, rush, burrow or boost where it has one
//   Q           charged   the charged move: one per side and role, filled by fighting (CHARGE below)
// R stays reload, vent or rotate; F is the one use key for what the crosshair is on (src/keys.ts, src/kitplay.ts).
//
// This file is the table and nothing else: pure data and small pure functions, no three.js, no DOM, no Game. The game (src/kitplay.ts), the
// HUD (src/kitshow.ts), the server's checks and the tests (test/kit.ts) all read it. Classic keys (Options: "Ability keys: Classic") ignore the
// slots and keep every key exactly where it was before this stage.
//
// A slot that holds something the body had before names it by `ab` (the ability's key in src/core/ability.ts) or by `code` (the key its drive
// code reads: the Linesman's grenade is drive code on C, the Cantor's Whirl is drive code on right mouse, moved to T by stage 5 and handed back
// under its old name by src/sides/drive.ts). `was` is the key a player pressed for it before. A slot with `kit` holds a new ability from NEW.
// Every new ability is driven only (`drivenOnly: true`): no bot ever casts one, so a match nobody plays is untouched.
import { KINDS, LINESMAN_DPS } from './sides/table';

export type Role = 'Line' | 'Flank' | 'Heavy' | 'Support' | 'Air';
export const ROLES: Role[] = ['Line', 'Flank', 'Heavy', 'Support', 'Air'];
export type SlotId = 'main' | 'second' | 'c' | 'e' | 'move' | 'q';
export const SLOTS: SlotId[] = ['main', 'second', 'c', 'e', 'move', 'q'];
/** The key each slot is on in the Fixed set (the id of its binding in src/keys.ts is the same code). */
export const SLOT_KEY: Record<SlotId, string> = { main: 'Mouse0', second: 'Mouse2', c: 'KeyC', e: 'KeyE', move: 'AltLeft', q: 'KeyQ' };

/** One slot of a body's kit. */
export interface Slot {
  name: string;
  /** An existing ability, by its key in src/core/ability.ts. */ ab?: string;
  /** The key the body's drive code reads for it (what a press of the slot's key is handed over as). */ code?: string;
  /** The key a player pressed for it before this stage ('' for a new one). */ was: string;
  /** A new ability, by its id in NEW. */ kit?: string;
}
export interface KitRow { side: 0 | 1 | 2; role: Role; main: Slot; second: Slot; c: Slot; e: Slot; move: Slot;
  /** Abilities beyond the two slots: kept on the command card, and in first person on the hold-C radial (three or more abilities). */ extra?: string[] }

// ---------------------------------------------------------------- the new abilities
/** What a new ability does. Every one is small, has a wait, and runs only on the body a person drives.
 *   guard  takes `k` less of every hit for `t` seconds
 *   mark   the enemy under the crosshair (or nearest the aim point within `r`) takes `k` more from your whole side for `t` seconds, and is seen
 *   blast  throws a charge up to `range` metres that bursts after `t` seconds for `dmg` on everything within `r`
 *   heal   gives back `k` of the body's most health over `t` seconds
 *   haste  moves `k` faster for `t` seconds
 *   aid    every friend within `r` (and the body itself) gets back `k` of its most health at once
 *   spot   (a main for a body with no attack) the body under the crosshair is seen by your side and marked as `mark` for `t` seconds
 *   look   (a second for a body with no aim) holding it narrows the view by `k` degrees
 *   boost  (the movement of a flier) a burst forward of `k` metres a second for `t` seconds */
export type Verb = 'guard' | 'mark' | 'blast' | 'heal' | 'haste' | 'aid' | 'spot' | 'look' | 'boost';
export interface NewAbility { name: string; verb: Verb; side: 0 | 1 | 2 | -1; cd: number; energy: number; t: number; k: number; dmg: number; r: number; range: number; blurb: string; drivenOnly: true }
const N = (name: string, verb: Verb, side: 0 | 1 | 2 | -1, cd: number, o: Partial<NewAbility>, blurb: string): NewAbility => ({ name, verb, side, cd, energy: 0, t: 0, k: 0, dmg: 0, r: 0, range: 0, ...o, blurb, drivenOnly: true });
/** Every new ability, by id. The first letter is its side (i Ironhold, v Veyl, g Gloam, x every side). Waits in seconds, damage before research. */
export const NEW: Record<string, NewAbility> = {
  // Ironhold: the foot soldiers had the fewest abilities, so most of these land on them.
  i_plate: N('Plate Up', 'guard', 0, 16, { t: 3, k: .3 }, 'Bolts the spare plate on: 30% less from every hit for 3 s.'),
  i_flare: N('Flare Shot', 'mark', 0, 14, { t: 5, k: .15, r: 5, range: 60 }, 'Lights up the enemy you aim at: your side hits it 15% harder for 5 s.'),
  i_pack: N('Blast Pack', 'blast', 0, 14, { t: 1, dmg: 40, r: 3, range: 14 }, 'Lobs a charge that goes off a second later: 40 to everything within 3 m.'),
  i_stim: N('Stim Shot', 'heal', 0, 18, { t: 3, k: .08 }, 'A jab in the arm: 8% of your health back over 3 s.'),
  i_kit: N('Field Kit', 'aid', 0, 20, { k: .08, r: 8 }, 'Hands out dressings: you and every friend within 8 m get 8% of their health back.'),
  i_spot: N('Spot', 'spot', 0, 1, { t: 4, k: .1, range: 70 }, 'Points out the body under the crosshair: your side sees it and hits it 10% harder for 4 s.'),
  i_look: N('Spyglass', 'look', 0, 0, { k: 6 }, 'Hold to look further.'),
  i_thrust: N('Thrust', 'boost', 0, 6, { t: .45, k: 24 }, 'A shove of the rotors: a quick burst forward.'),
  // Veyl
  v_glass: N('Glass Skin', 'guard', 1, 16, { t: 3, k: .3 }, 'Sings a skin of glass over the body: 30% less from every hit for 3 s.'),
  v_fork: N('Tuning Fork', 'mark', 1, 14, { t: 5, k: .15, r: 5, range: 60 }, 'Rings the enemy you aim at: your side hits it 15% harder for 5 s.'),
  v_chime: N('Chime Burst', 'blast', 1, 14, { t: 1, dmg: 40, r: 3, range: 14 }, 'Throws a chime that cracks a second later: 40 to everything within 3 m.'),
  v_still: N('Still Note', 'heal', 1, 18, { t: 3, k: .08 }, 'Holds one quiet note: 8% of your health back over 3 s.'),
  v_hymn: N('Small Hymn', 'aid', 1, 20, { k: .08, r: 8 }, 'A short hymn: you and every friend within 8 m get 8% of their health back.'),
  v_point: N('Point Note', 'spot', 1, 1, { t: 4, k: .1, range: 70 }, 'Sings at the body under the crosshair: your side sees it and hits it 10% harder for 4 s.'),
  v_look: N('Far Ear', 'look', 1, 0, { k: 6 }, 'Hold to listen further.'),
  v_glide: N('Glide', 'boost', 1, 6, { t: .45, k: 24 }, 'Rides a gust: a quick burst forward.'),
  // Gloam
  g_bark: N('Bark Over', 'guard', 2, 16, { t: 3, k: .3 }, 'Grows bark over the soft parts: 30% less from every hit for 3 s.'),
  g_scent: N('Scent Mark', 'mark', 2, 14, { t: 5, k: .15, r: 5, range: 60 }, 'Sprays the enemy you aim at: the brood hits it 15% harder for 5 s.'),
  g_pod: N('Burst Pod', 'blast', 2, 14, { t: 1, dmg: 40, r: 3, range: 14 }, 'Spits a pod that bursts a second later: 40 to everything within 3 m.'),
  g_knit: N('Sap Knit', 'heal', 2, 18, { t: 3, k: .08 }, 'Sap closes the wounds: 8% of your health back over 3 s.'),
  g_sap: N('Shared Sap', 'aid', 2, 20, { k: .08, r: 8 }, 'Weeps sap for the brood: you and every friend within 8 m get 8% of their health back.'),
  g_scurry: N('Scurry', 'haste', 2, 14, { t: 4, k: .3 }, 'All legs at once: 30% faster for 4 s.'),
  g_sniff: N('Sniff', 'spot', 2, 1, { t: 4, k: .1, range: 70 }, 'Smells out the body under the crosshair: the brood sees it and hits it 10% harder for 4 s.'),
  g_look: N('Long Eye', 'look', 2, 0, { k: 6 }, 'Hold to look further.'),
  g_swoop: N('Swoop', 'boost', 2, 6, { t: .45, k: 24 }, 'Folds the wings and drops forward: a quick burst.'),
};
/** The new ability of each verb on each side (the main and second fillers, the movement of a flier). */
const BY: Record<number, Partial<Record<Verb, string>>> = { 0: { spot: 'i_spot', look: 'i_look', boost: 'i_thrust' }, 1: { spot: 'v_point', look: 'v_look', boost: 'v_glide' }, 2: { spot: 'g_sniff', look: 'g_look', boost: 'g_swoop' } };

// ---------------------------------------------------------------- the table
const ab = (name: string, a: string, was: string, code?: string): Slot => ({ name, ab: a, was, ...(code ? { code } : {}) });
const dc = (name: string, code: string, was: string): Slot => ({ name, code, was });
const nw = (id: string): Slot => ({ name: NEW[id].name, kit: id, was: '' });
const DASH: Slot = { name: 'Dash', code: 'AltLeft', was: 'AltLeft' };
const DIG: Slot = { name: 'Dig In', ab: 'dig', code: 'ControlLeft', was: 'ControlLeft' };
const fill = (side: 0 | 1 | 2, v: Verb) => nw(BY[side][v]!);
/** Every body a person can drive. Rows for a body's other forms (the anchored Pile Driver, the landed Flak Kite, the flak Gantry) mirror it. */
export const KIT: Record<string, KitRow> = {
  // ---- Ironhold
  rigger: { side: 0, role: 'Support', main: dc('Drill', 'Mouse0', 'Mouse0'), second: dc('Drill Kick', 'Mouse2', 'Mouse2'), c: nw('i_kit'), e: nw('i_flare'), move: DASH },
  linesman: { side: 0, role: 'Line', main: dc('Rifle', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: dc('Grenade', 'KeyC', 'KeyC'), e: ab('Overtime', 'overtime', 'KeyT', 'KeyT'), move: DASH },
  breacher: { side: 0, role: 'Heavy', main: dc('Scattergun', 'Mouse0', 'Mouse0'), second: dc('Brace and Bash', 'Mouse2', 'Mouse2'), c: nw('i_plate'), e: nw('i_pack'), move: DASH },
  gantry: { side: 0, role: 'Heavy', main: dc('Autocannon', 'Mouse0', 'Mouse0'), second: dc('Shell Salvo', 'Mouse2', 'Mouse2'), c: dc('Stomp', 'KeyC', 'KeyC'), e: ab('Flak mode', 'flak', 'KeyT', 'KeyT'), move: DASH },
  gantryflak: { side: 0, role: 'Heavy', main: dc('Flak Shells', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: nw('i_plate'), e: ab('Cannon mode', 'ground', 'KeyT', 'KeyT'), move: DASH },
  longshot: { side: 0, role: 'Flank', main: dc('Long Rifle', 'Mouse0', 'Mouse0'), second: dc('Scope', 'Mouse2', 'Mouse2'), c: ab('Ghillie', 'ghillie', 'KeyC', 'KeyC'), e: ab('Tranq', 'tranq', 'KeyT', 'KeyT'), move: DASH, extra: ['deep'] },
  patch: { side: 0, role: 'Support', main: dc('Rivet Pistol', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: ab('Patch Pulse', 'pulse', 'KeyC', 'KeyC'), e: ab('Painkiller', 'painkiller', 'KeyT', 'KeyT'), move: DASH },
  hauldrone: { side: 0, role: 'Support', main: fill(0, 'spot'), second: fill(0, 'look'), c: nw('i_kit'), e: nw('i_flare'), move: DASH },
  sapper: { side: 0, role: 'Flank', main: dc('Carbine', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: ab('Shaft Mine', 'mine', 'KeyC', 'KeyC'), e: ab('Satchel', 'satchel', 'KeyT', 'KeyT'), move: DASH },
  dustbike: { side: 0, role: 'Flank', main: dc('Flame Spout', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: nw('i_pack'), e: nw('i_stim'), move: ab('Kick Start', 'kick', 'KeyT', 'KeyT') },
  piledriver: { side: 0, role: 'Heavy', main: dc('Pile Gun', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: ab('Anchor', 'anchor', 'KeyC', 'KeyC'), e: nw('i_plate'), move: DASH },
  piledriverset: { side: 0, role: 'Heavy', main: dc('Pile Shells', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: ab('Lift Stakes', 'lift', 'KeyC', 'KeyC'), e: nw('i_plate'), move: DASH },
  staketurret: { side: 0, role: 'Heavy', main: dc('Stake Gun', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: nw('i_plate'), e: nw('i_flare'), move: DASH },
  shaftmine: { side: 0, role: 'Support', main: fill(0, 'spot'), second: fill(0, 'look'), c: nw('i_flare'), e: nw('i_plate'), move: DASH },
  hopper: { side: 0, role: 'Air', main: fill(0, 'spot'), second: ab('Doors', 'doors', 'Mouse2', 'Mouse2'), c: nw('i_flare'), e: nw('i_kit'), move: ab('Afterburn', 'afterburn', 'KeyC', 'KeyC') },
  flakkite: { side: 0, role: 'Air', main: dc('Sky Rockets', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: ab('Land', 'land', 'KeyC', 'KeyC'), e: nw('i_flare'), move: fill(0, 'boost') },
  flakwalker: { side: 0, role: 'Air', main: dc('Short Gun', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: ab('Take off', 'takeoff', 'KeyC', 'KeyC'), e: nw('i_flare'), move: DASH },
  gadfly: { side: 0, role: 'Air', main: dc('Twin Guns', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: ab('Smoke Cloak', 'cloak', 'KeyC', 'KeyC'), e: nw('i_pack'), move: fill(0, 'boost') },
  surveyor: { side: 0, role: 'Air', main: fill(0, 'spot'), second: fill(0, 'look'), c: ab('Stake Gun', 'stake', 'KeyC', 'KeyC'), e: ab('Jam', 'jam', 'KeyT', 'KeyT'), move: fill(0, 'boost'), extra: ['flare'] },
  claimbarge: { side: 0, role: 'Air', main: dc('Gun Decks', 'Mouse0', 'Mouse0'), second: dc('Aim', 'Mouse2', 'Mouse2'), c: ab('Foreclosure', 'foreclose', 'KeyC', 'KeyC'), e: ab('Relocate', 'relocate', 'KeyT', 'KeyT'), move: fill(0, 'boost') },
  // ---- Veyl
  tender: { side: 1, role: 'Support', main: dc('Sing', 'Mouse0', 'Mouse0'), second: dc('Sharp Note', 'Mouse2', 'Mouse2'), c: nw('v_hymn'), e: nw('v_fork'), move: DASH },
  cantor: { side: 1, role: 'Line', main: dc('Blade', 'Mouse0', 'Mouse0'), second: dc('Lunge', 'Mouse2', 'Mouse2'), c: dc('Whirl', 'KeyT', 'KeyT'), e: nw('v_glass'), move: ab('Rush', 'rush', 'KeyC', 'KeyC') },
  lancer: { side: 1, role: 'Line', main: dc('Bolt', 'Mouse0', 'Mouse0'), second: dc('Focus', 'Mouse2', 'Mouse2'), c: dc('Held Note', 'KeyT', 'KeyT'), e: nw('v_chime'), move: ab('Skip', 'skip', 'KeyC', 'KeyC') },
  tuner: { side: 1, role: 'Support', main: dc('Bolt', 'Mouse0', 'Mouse0'), second: dc('Focus', 'Mouse2', 'Mouse2'), c: ab('Ward Hum', 'hum', 'KeyC', 'KeyC'), e: ab('Glass Wall', 'wall', 'KeyT', 'KeyT'), move: DASH, extra: ['voice'] },
  mute: { side: 1, role: 'Flank', main: dc('Blade', 'Mouse0', 'Mouse0'), second: dc('Lunge', 'Mouse2', 'Mouse2'), c: nw('v_fork'), e: nw('v_still'), move: ab('Step Through', 'step', 'KeyC', 'KeyC') },
  choirmaster: { side: 1, role: 'Support', main: fill(1, 'spot'), second: fill(1, 'look'), c: ab('Drain', 'drain', 'KeyC', 'KeyC'), e: ab('Shatter Note', 'shatter', 'KeyR', 'KeyR'), move: DASH, extra: ['join'] },
  chord: { side: 1, role: 'Heavy', main: dc('Beam', 'Mouse0', 'Mouse0'), second: dc('Focus', 'Mouse2', 'Mouse2'), c: nw('v_chime'), e: nw('v_glass'), move: DASH },
  bell: { side: 1, role: 'Heavy', main: dc('Bolt', 'Mouse0', 'Mouse0'), second: dc('Focus', 'Mouse2', 'Mouse2'), c: nw('v_glass'), e: nw('v_chime'), move: DASH },
  reedwalker: { side: 1, role: 'Heavy', main: dc('Slam', 'Mouse0', 'Mouse0'), second: dc('Focus', 'Mouse2', 'Mouse2'), c: nw('v_glass'), e: nw('v_fork'), move: DASH },
  knell: { side: 1, role: 'Heavy', main: ab('Toll', 'toll', 'Mouse0', 'Mouse0'), second: fill(1, 'look'), c: nw('v_glass'), e: nw('v_fork'), move: DASH },
  warden: { side: 1, role: 'Heavy', main: dc('Slam', 'Mouse0', 'Mouse0'), second: dc('Focus', 'Mouse2', 'Mouse2'), c: ab('Low Note', 'lownote', 'KeyT', 'KeyT'), e: nw('v_chime'), move: DASH },
  listener: { side: 1, role: 'Air', main: fill(1, 'spot'), second: fill(1, 'look'), c: ab('Settle', 'settle', 'KeyC', 'KeyC'), e: nw('v_fork'), move: fill(1, 'boost') },
  ferry: { side: 1, role: 'Air', main: fill(1, 'spot'), second: fill(1, 'look'), c: ab('Unfold', 'unfold', 'KeyC', 'KeyC'), e: ab('Load', 'load', 'KeyR', 'KeyR'), move: fill(1, 'boost'), extra: ['drop'] },
  swift: { side: 1, role: 'Air', main: dc('Pulse', 'Mouse0', 'Mouse0'), second: dc('Focus', 'Mouse2', 'Mouse2'), c: ab('Lift', 'lift', 'KeyC', 'KeyC'), e: nw('v_chime'), move: fill(1, 'boost') },
  prism: { side: 1, role: 'Air', main: dc('Beam', 'Mouse0', 'Mouse0'), second: dc('Focus', 'Mouse2', 'Mouse2'), c: ab('Burn', 'burn', 'KeyC', 'KeyC'), e: nw('v_glass'), move: fill(1, 'boost') },
  omen: { side: 1, role: 'Air', main: dc('Beam', 'Mouse0', 'Mouse0'), second: dc('Focus', 'Mouse2', 'Mouse2'), c: ab('Reveal', 'reveal', 'KeyC', 'KeyC'), e: ab('Choir Stone', 'stone', 'KeyV', 'KeyV'), move: fill(1, 'boost'), extra: ['shrill'] },
  lyre: { side: 1, role: 'Air', main: dc('Send Shards', 'Mouse0', 'Mouse0'), second: fill(1, 'look'), c: nw('v_hymn'), e: nw('v_glass'), move: fill(1, 'boost') },
  shard: { side: 1, role: 'Air', main: dc('Pulse', 'Mouse0', 'Mouse0'), second: dc('Focus', 'Mouse2', 'Mouse2'), c: nw('v_chime'), e: nw('v_fork'), move: fill(1, 'boost') },
  cantus: { side: 1, role: 'Air', main: dc('Beam', 'Mouse0', 'Mouse0'), second: dc('Focus', 'Mouse2', 'Mouse2'), c: ab('Gather', 'gather', 'KeyC', 'KeyC'), e: ab('Hold', 'hold', 'KeyT', 'KeyT'), move: fill(1, 'boost') },
  // ---- Gloam
  grazer: { side: 2, role: 'Support', main: dc('Chew', 'Mouse0', 'Mouse0'), second: dc('Snap', 'Mouse2', 'Mouse2'), c: nw('g_sap'), e: nw('g_scent'), move: DIG },
  snapper: { side: 2, role: 'Flank', main: dc('Bite', 'Mouse0', 'Mouse0'), second: dc('Pounce', 'Mouse2', 'Mouse2'), c: nw('g_scurry'), e: nw('g_knit'), move: DIG },
  quillback: { side: 2, role: 'Line', main: dc('Quill', 'Mouse0', 'Mouse0'), second: dc('Brace', 'Mouse2', 'Mouse2'), c: dc('Quill Fan', 'KeyR', 'KeyR'), e: ab('Ripen', 'ripen', 'KeyR', 'KeyR'), move: DIG },
  shellback: { side: 2, role: 'Line', main: dc('Spit', 'Mouse0', 'Mouse0'), second: dc('Brace', 'Mouse2', 'Mouse2'), c: nw('g_pod'), e: ab('Ripen', 'ripen', 'KeyR', 'KeyR'), move: DIG },
  husk: { side: 2, role: 'Line', main: dc('Bite', 'Mouse0', 'Mouse0'), second: dc('Pounce', 'Mouse2', 'Mouse2'), c: nw('g_scurry'), e: nw('g_knit'), move: DASH },
  blister: { side: 2, role: 'Flank', main: ab('Burst', 'burst', 'Mouse0', 'Mouse0'), second: fill(2, 'look'), c: nw('g_scurry'), e: nw('g_bark'), move: DIG },
  pup: { side: 2, role: 'Flank', main: dc('Bite', 'Mouse0', 'Mouse0'), second: dc('Pounce', 'Mouse2', 'Mouse2'), c: nw('g_scurry'), e: nw('g_knit'), move: DASH },
  mulcher: { side: 2, role: 'Heavy', main: dc('Tusk', 'Mouse0', 'Mouse0'), second: dc('Charge', 'Mouse2', 'Mouse2'), c: nw('g_bark'), e: nw('g_pod'), move: DIG },
  lobber: { side: 2, role: 'Heavy', main: dc('Lob', 'Mouse0', 'Mouse0'), second: dc('Brace', 'Mouse2', 'Mouse2'), c: ab('Bile Lob', 'bile', 'KeyR', 'KeyR'), e: nw('g_bark'), move: DIG },
  needler: { side: 2, role: 'Heavy', main: dc('Spines', 'Mouse0', 'Mouse0'), second: dc('Brace', 'Mouse2', 'Mouse2'), c: nw('g_bark'), e: nw('g_scent'), move: DIG },
  seeder: { side: 2, role: 'Heavy', main: ab('Fling Husks', 'fling', 'Mouse0', 'Mouse0'), second: fill(2, 'look'), c: nw('g_pod'), e: nw('g_bark'), move: DIG },
  stingerwalk: { side: 2, role: 'Heavy', main: fill(2, 'spot'), second: ab('Root', 'root', 'Mouse2', 'Mouse2'), c: nw('g_bark'), e: nw('g_scent'), move: DASH },
  puffwalk: { side: 2, role: 'Heavy', main: fill(2, 'spot'), second: ab('Root', 'root', 'Mouse2', 'Mouse2'), c: nw('g_bark'), e: nw('g_scent'), move: DASH },
  keeper: { side: 2, role: 'Support', main: dc('Spit', 'Mouse0', 'Mouse0'), second: dc('Brace', 'Mouse2', 'Mouse2'), c: ab('Mend', 'mend', 'KeyC', 'KeyC'), e: ab('Spore Pod', 'pod', 'KeyE', 'KeyE'), move: DIG, extra: ['seed'] },
  smother: { side: 2, role: 'Support', main: ab('Choke Spores', 'choke', 'Mouse0', 'Mouse0'), second: fill(2, 'look'), c: nw('g_sap'), e: ab('Rot Mind', 'mind', 'KeyE', 'KeyE'), move: DIG },
  gnatwing: { side: 2, role: 'Air', main: dc('Bite', 'Mouse0', 'Mouse0'), second: dc('Pounce', 'Mouse2', 'Mouse2'), c: nw('g_scent'), e: nw('g_knit'), move: fill(2, 'boost') },
  bloater: { side: 2, role: 'Air', main: dc('Lob', 'Mouse0', 'Mouse0'), second: dc('Brace', 'Mouse2', 'Mouse2'), c: nw('g_pod'), e: ab('Ripen', 'ripen', 'KeyR', 'KeyR'), move: fill(2, 'boost') },
  sower: { side: 2, role: 'Air', main: dc('Drop Pup', 'Mouse0', 'Mouse0'), second: fill(2, 'look'), c: nw('g_sap'), e: nw('g_scent'), move: fill(2, 'boost') },
  hooksail: { side: 2, role: 'Air', main: ab('Reel', 'reel', 'Mouse0', 'Mouse0'), second: fill(2, 'look'), c: ab('Drink', 'drink', 'KeyC', 'KeyC'), e: ab('Spore Cloud', 'cloud', 'KeyE', 'KeyE'), move: fill(2, 'boost') },
  drifter: { side: 2, role: 'Air', main: fill(2, 'spot'), second: fill(2, 'look'), c: ab('Let out', 'drop', 'KeyC', 'KeyC'), e: ab('Take aboard', 'board', 'KeyE', 'KeyE'), move: fill(2, 'boost'), extra: ['ripen'] },
  lookoutsac: { side: 2, role: 'Air', main: fill(2, 'spot'), second: fill(2, 'look'), c: nw('g_scent'), e: nw('g_sap'), move: fill(2, 'boost') },
};
export const kitOf = (kind: string): KitRow | null => KIT[kind] || null;
export const roleOf = (kind: string): Role | '' => KIT[kind]?.role || '';

/** The keys the drive code read for this kind's slot abilities before (each is handed over from its slot in Fixed, and pressed by itself
 *  does nothing there, so one key does one thing). The mouse buttons stay theirs. */
export function oldKeys(kind: string): string[] {
  const r = KIT[kind]; if (!r) return []; const out = new Set<string>();
  for (const s of [r.c, r.e, r.move]) if (s.code && !/^Mouse/.test(s.code) && s.code !== 'AltLeft') out.add(s.code);
  return [...out];
}

// ---------------------------------------------------------------- the charged move
/** The three families: each side's charged moves share a name, a colour and a sound. */
export const FAMILY: Record<0 | 1 | 2, { name: string; col: number; css: string }> = {
  0: { name: 'Double Shift', col: 0xffa630, css: '#ffa630' },
  1: { name: 'Full Chorus', col: 0x7ff0ff, css: '#7ff0ff' },
  2: { name: 'Wild Growth', col: 0xb6ff5a, css: '#b6ff5a' },
};
/** What a charged move does. Every one winds up for `wind` seconds first (at least 0.6) with a loud sound and a sign over the body that
 *  every player near it can see, then:
 *   pulses   every `every` s for `t` s, a blast of `dmg` x worth on everything within `r` of `at` (the body itself, the ground `ahead`
 *            metres in front of it, or under it for a flier). `slow`: the share it slows them by for 1 s. With `at` 'ahead' the line is
 *            the aim when the move starts (stage 15): the first blast lands `ahead` metres along it and each next one `walk` metres further.
 *   ring     one ring out to `r`: `dmg` x worth to each enemy, rooting them for `root` s and slowing them by `slow`.
 *   zap      every `every` s for `t` s, the nearest enemy within `r` takes `dmg` x worth.
 *   guard    for `t` s the body takes `k` less, every friend within `r` takes `k2` less.
 *   shield   every friend within `r` (the body too) gets a shield of `k` of its most health for `t` s.
 *   heal     for `t` s every friend within `r` (the body too) gets back `k` of its most health a second; enemies inside are slowed by `slow`.
 *   veil     for `t` s the body is unseen and moves `k` faster; its hits heal it by `k2` of what they deal.
 *  `dmg` is a share of the body's own damage a second (dpsOf), so a costly body's move hits as much harder as its gun does. */
export type ChargeKind = 'pulses' | 'ring' | 'zap' | 'guard' | 'shield' | 'heal' | 'veil';
export interface Charged { name: string; kind: ChargeKind; wind: number; t: number; every: number; dmg: number; r: number; at: 'self' | 'ahead' | 'below'; ahead: number; walk: number; slow: number; root: number; k: number; k2: number; blurb: string }
const C = (name: string, kind: ChargeKind, o: Partial<Charged>, blurb: string): Charged => ({ name, kind, wind: .7, t: 0, every: 0, dmg: 0, r: 0, at: 'self', ahead: 0, walk: 0, slow: 0, root: 0, k: 0, k2: 0, ...o, blurb });
/** Where a body stood and the way it aimed (as a flat unit step) when its charged move started. */
export interface PulseFrom { x: number; z: number; dx: number; dz: number }
export const pulseFrom = (u: { pos: { x: number; z: number }; yaw: number }): PulseFrom => ({ x: u.pos.x, z: u.pos.z, dx: Math.sin(u.yaw), dz: Math.cos(u.yaw) });
/** Where a charged move's `i`th pulse (from 0) lands: on the body or under it as it is now, or, for 'ahead', on the line of the aim when the
 *  move started (`from`): `ahead` metres along it for the first, `walk` metres further for each next one (the rules and the show both use this). */
export function pulseAt(u: { pos: { x: number; z: number } }, c: Charged, from: PulseFrom, i: number): [number, number] { if (c.at !== 'ahead') return [u.pos.x, u.pos.z]; const d = c.ahead + c.walk * i; return [from.x + from.dx * d, from.z + from.dz * d]; }
/** How much each charged move is worth, all together: the dial tools/fp.ts lead mode was measured against (see the report for stage 9a). */
export const CHARGE_K = { worth: 1 };
/** One per side and role. Damage numbers: `dmg` x the body's dps x CHARGE_K.worth per pulse; over the move that comes to about twice what the
 *  body would deal in the same time on a single target. */
export const CHARGED: Record<0 | 1 | 2, Record<Role, Charged>> = {
  0: {
    Line: C('Rolling Barrage', 'pulses', { wind: .8, t: 6, every: .5, dmg: 1, r: 3.5, at: 'ahead', ahead: 10, walk: .75 }, 'A siren, then for 6 s shells walk the ground along your aim, from 10 m out to about 19 m.'),
    Flank: C('Quick Draw', 'zap', { wind: .6, t: 6, every: .3, dmg: .6, r: 22 }, 'For 6 s a second gun in your other hand snaps at the nearest enemy within 22 m.'),
    Heavy: C('Iron Wall', 'guard', { wind: .7, t: 7, k: .6, k2: .3, r: 9 }, 'Plates slam down: for 7 s you take 60% less and friends within 9 m take 30% less.'),
    Support: C('Shift Change', 'heal', { wind: .7, t: 6, k: .07, r: 12 }, 'Fresh crew: for 6 s every friend within 12 m mends 7% of its health a second.'),
    Air: C('Carpet Drop', 'pulses', { wind: .8, t: 6, every: .4, dmg: .8, r: 3.2, at: 'below' }, 'For 6 s bombs fall from under you onto whatever you fly over.'),
  },
  1: {
    Line: C('Shatter Ring', 'ring', { wind: .8, dmg: 10, r: 12, slow: .4 }, 'One high note: a ring of breaking glass out to 12 m hurts and slows every enemy it crosses.'),
    Flank: C('Vanishing Verse', 'veil', { wind: .6, t: 6, k: .35, k2: .3 }, 'For 6 s you are unseen and 35% faster, and your hits give back 30% of what they deal.'),
    Heavy: C('Standing Wave', 'pulses', { wind: .8, t: 7, every: .5, dmg: .9, r: 7, at: 'self', slow: .45 }, 'For 7 s a wave of sound stands round you: enemies within 7 m are hurt and slowed.'),
    Support: C('Grand Ward', 'shield', { wind: .7, t: 7, k: .35, r: 12 }, 'Every friend within 12 m gets a glass shield of 35% of its health for 7 s.'),
    Air: C('Falling Star', 'pulses', { wind: .9, t: 1.2, every: .4, dmg: 8, r: 4.5, at: 'below' }, 'A long falling note, then three crashes of light on the ground below you.'),
  },
  2: {
    Line: C('Spore Volley', 'pulses', { wind: .7, t: 6, every: .5, dmg: 1, r: 3.5, at: 'ahead', ahead: 12, walk: .75 }, 'For 6 s the brood spits spore bursts that walk the ground along your aim, from 12 m out to about 21 m.'),
    Flank: C('Frenzy', 'veil', { wind: .6, t: 6, k: .4, k2: .4 }, 'For 6 s you go to ground in the noise: unseen, 40% faster, and your bites heal you by 40% of what they deal.'),
    Heavy: C('Rootquake', 'ring', { wind: .9, dmg: 9, r: 10, root: 2.5 }, 'The ground heaves: every enemy within 10 m is hurt and held by roots for 2.5 s.'),
    Support: C('Mend Bloom', 'heal', { wind: .7, t: 7, k: .06, r: 11, slow: .3 }, 'For 7 s a bloom heals every friend within 11 m by 6% a second and slows enemies in it.'),
    Air: C('Spore Rain', 'pulses', { wind: .8, t: 6, every: .4, dmg: .8, r: 3.4, at: 'below' }, 'For 6 s spores rain from under you onto whatever you fly over.'),
  },
};
export const chargedOf = (kind: string): Charged | null => { const r = KIT[kind]; return r ? CHARGED[r.side][r.role] : null; };

/** A body's damage a second when played well, for the charged move's worth and the meter: the stage 5 number where it has one, else a
 *  Linesman's scaled by the square root of the body's worth (the rule KINDS was built with). */
/** Ironhold's ground bodies have no KINDS row, so their damage a second was measured in test/kit.ts's scripted fight
 *  (KIT_DPS=1) and scaled so the linesman reads LINESMAN_DPS (66.8 measured): rigger 57.6, breacher 85.5, gantry 71.3,
 *  longshot 75.7, patch 34.0, sapper 43.7, piledriver 24.3. Bodies that cannot hit the ground dummy keep the worth rule. */
const IRON_RAW: Record<string, number> = { rigger: 57.6, linesman: 66.8, breacher: 85.5, gantry: 71.3, longshot: 75.7, patch: 34.0, sapper: 43.7, piledriver: 24.3, piledriverset: 30.2 };
export const IRON_DPS: Record<string, number> = Object.fromEntries(Object.entries(IRON_RAW).map(([k, v]) => [k, +(v * LINESMAN_DPS / 66.8).toFixed(1)]));
export function dpsOf(kind: string, worth: number): number { return KINDS[kind]?.dps ?? IRON_DPS[kind] ?? LINESMAN_DPS * Math.sqrt(Math.max(25, worth) / 50); }

/** The meter. Full is 1. A player keeps one meter whatever body they are in. */
export const METER = {
  /** Seconds of steady fighting a full meter takes (a body dealing its whole dps the whole time), before `mul`. Stage 14 measured the pace in
   *  matches with tools/fp.ts pace mode: a scripted driver that misses some shots (aim off by up to 0.08 rad), one body of each side and role,
   *  10 minute skirmishes on map 0, seeds 1 to 4, the charged move used as soon as it is full. Minutes between full meters with the numbers
   *  below (target 2.5 to 3):
   *            Line  Flank  Heavy  Support  Air
   *  Ironhold  2.5   3.0    2.5    2.9      4.9   (Linesman, Longshot, Breacher, Patch, Gadfly)
   *  Veyl      2.3   4.2    2.9    2.8      5.0   (Lancer, Mute, Chord, Tuner, Prism)
   *  Gloam     2.7   2.7    3.1    2.5      2.7   (Quillback, Snapper, Mulcher, Keeper, Gnatwing)
   *  The scripted driver seldom gets the Gadfly, the Prism and the Mute into a fight, so their numbers stop at 4 (`mul`) rather than follow
   *  the script up: a person fighting with them steadily would fill far faster than anyone else. */ full: 26,
  /** Shares of the fill: from damage dealt (at the body's own dps), from damage taken (at `takeRef` of its most health and shield a second), and
   *  from time spent in a fight (a hit dealt or taken in the last `fightT` seconds). They add to 1 when a body deals its dps and takes its share. */
  dealt: .6, took: .25, time: .15, takeRef: 1 / 30, fightT: 3,
  /** Kept on a swap and on a death (a death kept half before stage 14; the scripted driver dies about once a minute, and lost most of each
   *  meter that way). */ swap: .75, death: .75,
  /** Every share of the fill is multiplied by the body's side and role number, so each side and role fills at about the same pace in a match
   *  (set from the measured matches above, at most 4). */
  mul: { 0: { Line: 1.2, Flank: 1.25, Heavy: 1.25, Support: 2, Air: 4 }, 1: { Line: 2.1, Flank: 4, Heavy: 3.2, Support: 2.95, Air: 4 }, 2: { Line: .95, Flank: 1.8, Heavy: 1.85, Support: .75, Air: 1.6 } } as Record<0 | 1 | 2, Record<Role, number>>,
};
/** The side and role multiplier of a body's fill (1 for a kind with no kit row). */
export const fillMul = (kind: string) => { const r = KIT[kind]; return r ? METER.mul[r.side][r.role] : 1; };
/** How much of the meter one point of damage dealt (or taken) fills for this body. `most` is the body's most health plus its most shield. */
export const fillDealt = (kind: string, worth: number) => fillMul(kind) * METER.dealt / (METER.full * dpsOf(kind, worth));
export const fillTook = (kind: string, most: number) => fillMul(kind) * METER.took / (METER.full * Math.max(10, most) * METER.takeRef);
export const fillTime = (kind: string) => fillMul(kind) * METER.time / METER.full;

// ---------------------------------------------------------------- the balance guard
/** What a kit's two abilities used on their waits add over the body without them, worked out from the numbers (test/kit.ts also measures
 *  three bodies a side in a scripted fight). `dps`: the body's damage a second; returns the share added to damage a second and to effective
 *  health. A blast counts one target; a mark counts its own share of the side's hits on one target. */
export function kitGain(kind: string, dps: number): { dmg: number; ehp: number } {
  const r = KIT[kind]; if (!r) return { dmg: 0, ehp: 0 }; let dmg = 0, heal = 0, guard = 0;
  for (const s of [r.c, r.e]) { const a = s.kit ? NEW[s.kit] : null; if (!a) continue;
    if (a.verb === 'blast') dmg += a.dmg / a.cd / Math.max(1, dps);
    if (a.verb === 'mark') dmg += a.k * a.t / a.cd;
    if (a.verb === 'heal' || a.verb === 'aid') heal += a.k * (1 + Math.floor(18 / a.cd));   // cast at once and again on each wait within an 18 s life
    if (a.verb === 'guard') guard += a.k * a.t / a.cd; }
  return { dmg, ehp: (1 + heal) / (1 - guard) - 1 };
}

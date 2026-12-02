// The simulation and the player: entities, combat, effects, the first-person bodies,
// and jumping between them. Strategy (economy AI, raids, squad plans) lives in director.ts.
import { DEATHS, playFxLook } from './net-look';
import * as THREE from 'three';
import { Pipeline, ViewPipe, V3, M, G, R, mk, setLayer, L_FX, L_SELF, holoOK, holoBad, ringMat, tracerMat, makeSky, heldMaterial, makeCone, CONEU, SHARED } from './gfx';
import * as MD from './models';
import { sfx, drillSound, setMood, setTheme, babble, heardAt, stopReload } from './audio';
import { tickSound } from './sound-abilities';
import { tickOpening } from './opening';
import { tickContest, newContest } from './contest';
import { newTally, RULES } from './career';
/** How long the radio waits: idle chatter after any line to that side, and the same plain line from the same speaker. Seconds. */
export const QUIET = { chat: 30, again: 300, /** Two plain lines from the same speaker. */ same: 45 };
import type { Hud } from './hud';
import { Fog, SIGHT } from './fog';
import * as T from './terrain';
import { seamsFor } from './teammaps';
import { LOD } from './meshes';
import { Intel } from './scout';
import { VOICE_SIDE, isFoe, isOwn, Kind, BKind, UNIT, BLD, BUILDABLE, UPGRADES, TRAINS, UNIT_NEEDS, UpKey, Unit, Building, Prop, OreNode, Difficulty, DIFFS, OUTPOST, GATE, MAP, MAPS, ROAD, VHOME, FACTION, SIDE, setMap, veylPt, isUnit, isSoldier, isWorker, isFighter, foeOf, fac, MIRROR, atHome, endPt, swapEnd , STORY, turnOf, LAYOUT, OVERTIME, CHOIR_REACH, CLEAVE, turnPt, startXZ } from './data';
import { Director } from './director';
import { ENV, hourOf, matchHour, matchWeather, lampsBegin, lamp, flashLamp, lampsCommit, flicker, LAMP_ON } from './light';
import type { Mission } from './campaign';
import type { Net } from './net';
import { HitFx, Surface, FREEZE } from './hitfx';
import { logHit, onDeath, noteMine, tickFeel, ownStep, meleeKind, lostStatic, deathCam } from './feel';
import { unitRule, bldRule, factionRule, DEFAULTS, HIT_FILTERS, type Hit } from './core/registry';
import './factions';
import { plainBody } from './core/plain';
import { Stance } from './stance';
import { Command, DRIVE, LEAD, ZOOM } from './command';
import { levelMul, armourHit, canHit, LEVELS, catOf, inCat } from './core/combat';
import { tickStatus, statusPace, canAct, soak, hasStatus } from './core/status';
import { initEnergy, tickAbilities, useAbility, type Target } from './core/ability';
import { initAir, tickAir, airCollide, sameLayer, flyKeys } from './core/air';
import { seenBy, drawShimmer } from './core/sight';
import { tickCargo, spill, fightsInside, board, boardWork, unload } from './core/cargo';
import { tickMorph } from './core/morph';
import { isEnemy, isFriend, TEAM_SLOTS, MATCH, multi } from './core/sides';
import { type Vent, layVents, costOf, canPay, pay, refund, shortOf, ventWork, ventAt, seamRate, seamFull, capSupply } from './core/econ';
import { applySnap, netTick } from './netgame';
import { G_TUNE, GBKind } from './factions/gloam/numbers';
import { Bloom } from './factions/gloam/bloom';
import { poseLegs } from './factions/gloam/look/art';
import { gloamFx, gloamBuilding, aiGloam, playerGloam, rootGrazer, consume, onBloom, spareGrazers, quillMat, spitMat } from './factions/gloam/rules';

export const TMP = V3(), TMP2 = V3();
const UP = V3(0, 1, 0), QT = new THREE.Quaternion();
/** The far side of a mirror match wears different colours, so two Ironhold crews (or two Choruses, or two swarms) can tell each other apart.
 *  Every material on the body is swapped for a copy with its colour shifted; the copies share every other uniform (shadows, fog, time). */
const MIRROR_TINT = [new THREE.Color(.62, .82, 1.35), new THREE.Color(1.35, .78, .7), new THREE.Color(1.15, .68, 1.3)], tinted = new Map<THREE.Material, THREE.Material>();
/** How far other buildings keep off an untapped vent: the widest tap's half-width plus the usual 1.6 m gap, so a tap always fits on it later. */
let VENT_ROOM = 0; const ventRoom = () => VENT_ROOM || (VENT_ROOM = Math.max(2.6, ...Object.keys(BLD).filter(k => bldRule(k as BKind).tap).map(k => Math.max(BLD[k as BKind].hx, BLD[k as BKind].hz))) + 1.6);
/** Team games can hold a faction three or more times: the third copy on wears these, one each, so every copy looks different. */
const COPY_TINT = [new THREE.Color(1.3, 1.25, .62), new THREE.Color(.7, 1.3, .8), new THREE.Color(1.35, 1, 1.35), new THREE.Color(.75, .75, .75), new THREE.Color(1.25, .95, .6), new THREE.Color(.6, 1.15, 1.25)], copyTinted = new Map<number, Map<THREE.Material, THREE.Material>>();
const copyCache = (copy: number) => { let m = copyTinted.get(copy); if (!m) copyTinted.set(copy, m = new Map()); return m; };
function tintMirror(obj: THREE.Object3D, team: number) {
  const corp = team === STORY.charter; if ((team < MIRROR || STORY.charter >= 0) && !corp) return; const copy = Math.floor(team / MIRROR), tint = copy <= 1 ? MIRROR_TINT[fac(team)] : COPY_TINT[(copy - 2) % COPY_TINT.length], cache = corp ? greyed : copy <= 1 ? tinted : copyCache(copy);
  // Charter Security wear company grey: the same kit with most of the colour taken out and a cold blue left in.
  const shift = (c: THREE.Color) => { if (!corp) return c.clone().multiply(tint); const l = c.r * .3 + c.g * .59 + c.b * .11; return new THREE.Color(l, l, l).lerp(c, .18).multiply(GREY); };
  obj.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const swap = (mat: THREE.Material) => { const sm = mat as THREE.ShaderMaterial; if (!sm.uniforms?.uColor) return mat; let c = cache.get(mat); if (!c) { const t = sm.clone(); t.uniforms = { ...sm.uniforms, uColor: { value: shift(sm.uniforms.uColor.value as THREE.Color) } }; cache.set(mat, c = t); } return c; }; m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material); });
}
const GREY = new THREE.Color(.86, .93, 1.08), greyed = new Map<THREE.Material, THREE.Material>();
/** The yard's home seams: x, z, crystals, size. */
const YARD_SEAMS = [[17, -15, 9, 1.2], [21, -10, 7, 1.0], [23, -18, 8, 1.3], [15, -21, 6, .9], [-18, -24, 8, 1.1], [-24, -19, 7, 1.0]];
export const beamMat = new THREE.MeshBasicMaterial({ color: 0x6dfff0, depthWrite: false });
// Lamp colours, and where each kind of building and body carries its lamps.
import { WARM, HEAD, FLOOD, FIRE, TEAL, ROSE, SICK, ORE, MUZZLE } from './core/lamps';
import { hitBody } from './weak';
import { CROUCH_K, moveBody, eyeOf, resetMove } from './moveplay';
import { viewTime, remoteLift, remoteSquash, remotePose } from './netmove';
import { camLift, fovAdd, fitView, startPitch, seatCam, turnCap, flyMove, resetSeat } from './seats';
import { arcStep, NADE_G, NADE_FLOOR } from './arc';
import { type CoverState, coverCollide, coverGoal, coverBlock, coverRay, coverStops, coverAt, blastK, coverDmg, coverHurt, coverBreak, coverBlast, coverOnSite, squashOf, standY, tickCover } from './cover';
import { adsStep, aimInput, aimTick, vmTick, vmPose, camKick, eyeDip, vfov, resetGun, vmFit } from './gunplay';
import { OPT, MOUSE_RAD, aimedK, shakeK } from './options';
import { sideDrive, resetSide } from './sides/drive';
import { sideView, sideFrame, contactCam } from './sides/show';
import { KINDS, STYLE } from './sides/table';
import { lootShape, lootHit, lootKill, lootTick, lootPossess, lootRate, heldItem, heldGun, heldCode, heldZoom, viewKind, type LootState } from './loot/play';
import { driveFound } from './loot/fire';
import { lootInput, rackHint } from './loot/input';
import { kitEarly, kitKeys, kitTick, kitFeed, kitSwap, kitPace, pidOf, useWins, KIT_TAB } from './kitplay';
import { kitView } from './kitshow';
import { KIT, NEW } from './kit';
import { fixedKeys, useId } from './keys';
import { flowDamage, flowKill, flowBuilding, flowOre, flowTick, flowPing, bestKill, bestRecord, bestShot, bestMark, wheelInput, wheelOf, swapInput, holding } from './flow';
import { bestFrame } from './flowshow';
import { lootShow, foundView } from './loot/show';
/** The cage lamps hung on the Ironhold sheds, in each building's own space: x, y, z and how far the light reaches. */
/** Bodies that carry a light: its height, how far ahead of the body it sits, its reach, colour and strength. */
const bubbleMat = new THREE.MeshBasicMaterial({ color: 0x6dfff0, transparent: true, opacity: .4, depthWrite: false, blending: THREE.AdditiveBlending });
const warnMat = new THREE.MeshBasicMaterial({ color: 0xff4f9a, transparent: true, opacity: .9, depthWrite: false, side: THREE.DoubleSide });
let nextId = 1;
/** The next body or building id, read and set per match by the match runner (src/match.ts), so two matches on one server and a replay give out the same ids. */
export const ids = { get next() { return nextId; }, set next(v: number) { nextId = v; } };
interface Proj { obj: THREE.Object3D; pos: THREE.Vector3; vel: THREE.Vector3; team: number; dmg: number; nade: boolean; life: number; from: Unit | null; ghost: number }
/** The model for a kind of body: its art if it has some, else a plain stand-in (see core/plain.ts). */
const figureOf = (kind: Kind) => { try { return MD.unit(kind); } catch { return plainBody(kind); } };
export const r1 = (v: number) => Math.round(v * 10) / 10;

/** Stream L cheese pass: how bots answer a player shooting from afar (see damage). minD: only past this distance; r: fighters this near what was hit go. */
export const HUNT = { minD: 22, r: 60 };
/** How far a body holding position (H from above) looks for something to shoot: about the reach of most guns, so it does not stare at a foe it cannot hit. */
export const HOLD_REACH = 22;
export class Game {
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(68, 1, .06, 4000);
  iso = new THREE.OrthographicCamera(-40, 40, 22, -22, 1, 700);
  units: Unit[] = []; buildings: Building[] = []; ores: OreNode[] = []; spires: Prop[] = []; props: Prop[] = [];
  chunks: { m: THREE.Mesh; t: number; v: THREE.Vector3; w: THREE.Vector3; s: number; rest: boolean }[] = []; thudT = 0;
  wrecks: { b: Building; t: number; dur: number; tall: boolean; dx: number; dz: number; yaw: number; puffT: number }[] = [];
  craters: { m: THREE.Group; t: number }[] = [];
  anim: ((t: number) => void)[] = [];
  /** Ore in the bank, by team. */
  /** Ore in the bank, per team (0 to 5: teams 3 to 5 are the second side of a mirror match). */
  purse: number[] = Array.from({ length: TEAM_SLOTS }, () => 100);
  get ore() { return this.purse[0]; } set ore(v: number) { this.purse[0] = v; }
  cash(team: number) { return this.purse[team] || 0; }
  /** Flux, the second resource, tapped from vents (src/core/econ.ts). */
  fluxPurse: number[] = []; vents: Vent[] = [];
  flux(team: number) { return this.fluxPurse[team] || 0; }
  /** Which sides have a player on them. A side nobody plays is run by the bots. */
  human: boolean[] = Array.from({ length: TEAM_SLOTS }, (_, t) => t === SIDE.home);
  /** The Gloam's living carpet. Empty unless the Gloam hold the outpost. */
  carpet: Bloom = new Bloom(null);
  /** Gloam player: how far the jaws are open, and a Mulcher's charge still running. */
  jaw = 0; chargeT = 0;
  time = 0; phase: 'menu' | 'play' | 'paused' | 'card' | 'over' | 'cut' = 'menu';
  /** A cut scene's camera: where it stands, what it looks at, and its lens. The world keeps moving under it when `cutSim` is on. */
  shot: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null; cutSim = false; cutSat = 1; /** Fixed light for a cut scene. */ duskFix: number | undefined = undefined; /** A fixed hour of the day (0 to 24) and weather, for looking at the light. */ hourFix: number | undefined = undefined; wxFix: string | undefined = undefined; /** Which run of weather this match gets. Everyone in a shared match has the same. */ wxSalt = 0; won = false;
  /** Research bought, by team. In a mirror match both sides have the same keys, so each team keeps its own list. */
  ups: Record<UpKey, boolean>[] = Array.from({ length: TEAM_SLOTS }, () => Object.fromEntries(UPGRADES.map(u => [u.key, false])) as Record<UpKey, boolean>);
  /** What a team has researched. */
  upOf(team: number) { return this.ups[team] || this.ups[0]; }
  dir!: Director;
  // the player
  me: Unit | null = null; lastBody: Unit | null = null; yaw = 0; pitch = 0; jumpCd = 0; seenKinds = new Set<string>(); cardT = 0; staticT = 0;
  tool = 1; buildSel = 0; buildRot = false; placeOK = false; placePos = V3(); ghost: Record<string, THREE.Group> = {}; ghostBad: Record<string, THREE.Group> = {};
  /** The driven body's feet above the ground (a jump or a climb) and how far it is crouched, 0 to 1 (src/moveplay.ts). */ footY = 0; crouchK = 0;
  /** The cover kit laid on this match (src/cover.ts), or null: only a match a person plays in has any. */ cover: CoverState | null = null;
  /** Options: the field of view across a 16:9 screen (degrees) and what the mouse speed is multiplied by when fully aimed (src/gunplay.ts). */ fovH = 100; adsSens = 1;
  // ---- slim HUD (stage 7): the view model's own field of view
  /** Options: how big the view model is drawn (0 small, 1 normal, 2 large; VMFOV in src/gunplay.ts). In a match a person plays, the view models are
   *  moved into `vmBox` on the camera, which is stretched each frame so they are drawn as if by a camera with the view model's own field of view.
   *  The box is made only then (src/gunplay.ts vmFit): making a three.js object draws from Math.random, which tools/sim.ts seeds. */
  vmSize = 1; vmBox: THREE.Group | null = null;
  // ---- end slim HUD
  ammo = 24; reloadT = 0; fireCd = 0; recoil = 0; ads = 0; brace = false; nadeCd = 0; bashCd = 0; bashT = 0; mineT = 0; bob = 0; prompt = ''; swayX = 0; swayY = 0; sens = 1;
  /** How long Tab has been held (Fixed keys: a tap is the last body). */ tabHeld = 0;
  /** Charged moves switched off for this match (a versus host's rule, Rules.charged). */ kitOff = false;
  /** Set while a charged move's or a new ability's area hit lands (src/kitplay.ts hurtAround): it hits what the body's gun could not. */ kitHit = false;
  tab = false; tabSel = 0; tabList: { label: string; task: string; unit: Unit; hp: number; alert: boolean }[] = [];
  keys = new Set<string>(); pressed = new Set<string>(); mdx = 0; mdy = 0; lmb = false; rmb = false; /** The middle button is held: it slides the camera in the command view. */ mmb = false; wheel = 0;
  /** The command view and the map: the camera above the yard, what is picked, and the orders given from up there. */
  cmd!: Command;
  /** The bodies players are driving on the ground this tick. Crew near one of them fight better (see LEAD in command.ts). */
  leads: Unit[] = [];
  obj = { drilled: 0, jumped: false, answered: false, built: false, called: false };
  stats = { kills: 0, lost: 0, mined: 0, minedV: 0, /** Ore banked by each side, by team (the watcher's income graph in a team game). */ bySide: [] as number[], built: 0, lostTo: {} as Record<string, number>, lostToV: {} as Record<string, number> };
  // effects
  vm: Record<string, THREE.Group> = {};
  tracers: { m: THREE.Mesh; t: number }[] = []; puffs: { m: THREE.Mesh; t: number; life: number; v: THREE.Vector3; s: number }[] = [];
  bits: { m: THREE.Mesh; t: number; v: THREE.Vector3; spin: number }[] = []; scorch: { m: THREE.Mesh; t: number; s: number }[] = [];
  bursts: { g: THREE.Group; t: number; s: number; rot: number; mats: THREE.MeshBasicMaterial[] }[] = [];
  bubbles: { m: THREE.Mesh; t: number; u: Unit | null }[] = []; warns: { m: THREE.Mesh; t: number; life: number; r: number }[] = [];
  projs: Proj[] = []; boltProto = MD.bolt(); nadeProto = MD.grenade();
  shake = 0; noRender = false; alertT = 0; mood = 0;
  /** Hit reactions, deaths and what a bullet does where it lands. All of it is for show. */
  fx!: HitFx; stance!: Stance;
  /** What each side has seen of the other (see scout.ts). */
  intel!: Intel; /** Pins the build plan a bot side picks on a hidden map (an index into DOCTRINES), for tests and pictures. */ docFix?: number;
  introT = 0; menuPos = V3(); menuQuat = new THREE.Quaternion(); streak = 0; streakT = 0; kick = 0; stepPhase = 0; dustT = 0; hopT = 0; hopCd = 0; hopX = 0; hopZ = 0; endT = 0; endWon = false;

  constructor(public pipe: Pipeline | ViewPipe, public hud: Hud, public diff: Difficulty = DIFFS[1], public mapI = 0, public mission: Mission | null = null, public net: Net | null = null, /** The Veyl run a real economy (Tenders, building, training) instead of breeding raids for free. On whenever somebody plays the Veyl. */ public eco = false) {
    // Only the classic match (Ironhold at home, the Veyl at the outpost) can run the Veyl as a free raid factory. The Gloam, the mirrors and
    // anyone else at home always run a real economy on both sides.
    if (!(fac(SIDE.home) === 0 && fac(SIDE.out) === 1) || turnOf(mapI) > 0 || multi()) this.eco = true;   // and on a hidden map nobody starts with a base already built
    // Two economies and no story job: the ore is laid out the same for both ends (see LAYOUT). A story job keeps the fields it was written round.
    this.fair = LAYOUT.fair = this.eco && !mission && !STORY.on;
    setMap(mapI); this.sites = MAP.sites!; this.made = { plan: T.MADE.plan, code: T.MADE.code };   // terrain (J): a made map, if one is in use (M.ground as any).uniforms.uColor.value.setRGB(MAP.ground[0], MAP.ground[1], MAP.ground[2]); (M.mesa as any).uniforms.uColor.value.setRGB(MAP.mesa[0], MAP.mesa[1], MAP.mesa[2]); (M.rock as any).uniforms.uColor.value.setRGB(MAP.rock[0], MAP.rock[1], MAP.rock[2]); 
    this.wxSalt = mapI + (net ? 0 : Date.now() % 50);   // the clock, not the dice: a draw here would move every bot match that follows
    const s = this.scene; s.add(makeSky()); MD.buildWorld(s, this.props, this.anim); this.spires = this.props.filter(p => p.solid); s.add(this.cam);
    this.vm = { drill: MD.vmDrill(), rifle: MD.vmRifle(), scatter: MD.vmScatter(), shield: MD.vmShield(), cannon: MD.vmCannon(), long: MD.vmLong(), pistol: MD.vmPistol(), veyl: MD.vmVeyl() };
    if (fac(SIDE.home) === 2 || fac(SIDE.out) === 2 || MATCH.teams.some(t => fac(t) === 2)) for (const k of Object.keys(UNIT).filter(k => UNIT[k as Kind].team === 2)) { try { this.vm['g_' + k] = MD.vmG(k as any); } catch { /* no view model drawn for this kind yet */ } }
    this.carpet = new Bloom(s);
    for (const k in this.vm) { this.vm[k].visible = false; this.cam.add(this.vm[k]); this.vm[k].traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material)) m.material = heldMaterial(m.material); }); }
    for (const k of new Set([...BUILDABLE, ...FACTION[SIDE.home].builds, ...FACTION[SIDE.out].builds, ...MATCH.teams.flatMap(t => FACTION[t].builds)])) { const src = this.model(k); this.ghost[k] = MD.hologram(src, holoOK); this.ghostBad[k] = MD.hologram(src, holoBad); this.ghost[k].visible = this.ghostBad[k].visible = false; s.add(this.ghost[k], this.ghostBad[k]); }
    const pool = (n: number, geo: THREE.BufferGeometry, mat: THREE.Material, fx: boolean) => { const out: THREE.Mesh[] = []; for (let i = 0; i < n; i++) { const m = mk(geo, mat, 0, 0, 0, s); if (fx) m.layers.set(L_FX); m.visible = false; out.push(m); } return out; };
    this.tracers = pool(36, G.oct, tracerMat, true).map(m => ({ m, t: 0 }));
    this.puffs = pool(96, G.cloud, M.dust, false).map(m => ({ m, t: 0, life: 1, v: V3(), s: 1 }));
    this.bits = pool(90, G.box, M.rust, false).map(m => ({ m, t: 0, v: V3(), spin: 0 }));
    this.chunks = pool(240, G.dod, M.rock, false).map(m => ({ m, t: 0, v: V3(), w: V3(), s: 1, rest: false }));
    this.scorch = pool(18, G.blot, M.scorch, false).map(m => { m.rotation.x = -Math.PI / 2; return { m, t: 0, s: 1 }; });
    // Blast flashes: an inked starburst that faces the camera for a fifth of a second, the way a comic draws a bang.
    for (let i = 0; i < 6; i++) { const g = new THREE.Group(), mats = [0x0e0d14, 0xffb23a, 0xfff6c0].map(c => new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false })); mats.forEach((m, j) => { const k = [1, .86, .5][j]; mk(G.burst, m, [0, 0, j * .03], [k, k, 1], [0, 0, j === 2 ? .24 : 0], g).renderOrder = 5 + j; }); setLayer(g, L_FX); g.visible = false; s.add(g); this.bursts.push({ g, t: 0, s: 1, rot: 0, mats }); }
    this.bubbles = pool(10, G.sph, bubbleMat, true).map(m => ({ m, t: 0, u: null }));
    this.warns = pool(6, G.ringG, warnMat, true).map(m => { m.rotation.x = -Math.PI / 2; return { m, t: 0, life: 1, r: 1 }; });
    this.fx = new HitFx(this); this.stance = new Stance(this); this.cmd = new Command(this);
    const field = (list: number[][], amount: number) => { for (const [x, z, n, sc] of list) { const gy = T.h(x, z), obj = MD.oreCluster(n, sc); obj.position.set(x, gy, z); s.add(obj); this.ores.push({ pos: V3(x, gy, z), amount, max: amount, obj }); } };
    field(YARD_SEAMS, 900);
    // the rich seam, then the other fields out on the map, each with room for a new Headframe on the side facing the yard
    // In a fair layout a field marked as a twin is the one before it turned round, seam for seam, and a field the same walk from both ends
    // faces away from the middle of the map and not away from the yard.
    { let prev: number[][] = [], prevAmt = 0; const mid = swapEnd(0, 0).map(v => v / 2);
      MAP.sites!.forEach(([ex, ez, twin], i) => { let list: number[][], amt = 1000; const own = seamsFor(MAP, i, YARD_SEAMS);   // terrain (J): a team map's fields are laid by teammaps.ts
        if (own) { list = own.list; amt = own.amt; }
        else if (twin && prev.length) { list = prev.map(([x, z, n, sc]) => { const [mx, mz] = swapEnd(x, z); return [Math.round(mx), Math.round(mz), n, sc]; }); amt = prevAmt; }
        else if (!i) { list = [[ex - 1, ez, 10, 1.5], [ex + 4, ez + 4, 8, 1.3], [ex - 3, ez - 5, 9, 1.4]]; amt = 1600; }
        else { const even = this.fair && Math.abs(Math.hypot(ex, ez) - Math.hypot(ex - mid[0] * 2, ez - mid[1] * 2)) < 6, fx = even ? ex - mid[0] : ex, fz = even ? ez - mid[1] : ez, l = Math.hypot(fx, fz) || 1, ux = fx / l, uz = fz / l; list = [[ex + ux * 3 - uz * 6, ez + uz * 3 + ux * 6, 8, 1.2], [ex + ux * 6, ez + uz * 6, 9, 1.3], [ex + ux * 3 + uz * 6, ez + uz * 3 - ux * 6, 7, 1.1], [ex + ux * 9 - uz * 2, ez + uz * 9 + ux * 2, 8, 1.2]].map(p => [Math.round(p[0]), Math.round(p[1]), p[2], p[3]]); }
        field(list, amt); prev = list; prevAmt = amt; if (T.isBright(i)) MD.brighten(this.ores.slice(-list.length), T.BRIGHT); }); }
    for (const f of T.TER.fields) { field(f.seams.map(([x, z, n, sc]) => [f.x + x, f.z + z, n, sc]), f.amount); }   // terrain (J): island fields
    // The home seams at the outpost end. Against Ironhold at the yard they are the Veyl's own, a few metres closer to the Choir Stone than the
    // yard's are to the Headframe (the pairings were balanced with that). Any other pairing gets the yard's layout turned end for end, so a
    // mirror match starts both sides the same walk from their ore: with the closer seams the outpost side won 25 of 30 mirror bot matches.
    const classic = fac(SIDE.home) === 0 && fac(SIDE.out) !== 0 && !this.fair && !MAP.hid;
    if (classic) field([[25, -11, 8, 1.2], [28, -4, 7, 1.0], [28, 5, 8, 1.3], [24, 12, 7, 1.1], [31, -14, 6, .9], [32, 11, 7, 1.0]].map(([lx, lz, n, sc]) => { const [x, z] = veylPt(lx, lz); return [Math.round(x), Math.round(z), n, sc]; }), 900);
    else {
      const seams = YARD_SEAMS.map(([x, z, n, sc]) => { const [mx, mz] = swapEnd(x, z); return [Math.round(mx), Math.round(mz), n, sc]; }); field(seams, 900);
      // The yard keeps its walks to the ore clear; the outpost's scenery was laid out for the Veyl's seams. Clear anything standing on the walk
      // from the outpost's home building to each turned-round seam, so its workers do not detour round domes and crystals (they mined 12% less).
      const seg = (px: number, pz: number, bx: number, bz: number) => { const dx = bx - VHOME.x, dz = bz - VHOME.z, L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - VHOME.x) * dx + (pz - VHOME.z) * dz) / L)); return Math.hypot(px - VHOME.x - dx * t, pz - VHOME.z - dz * t); };
      for (const q of this.props) if (q.alive && q.kind !== 'mesa' && seams.some(([x, z]) => seg(q.x, q.z, x, z) < q.r + 2.5)) this.clearProp(q);
    }
    // A match of more than two sides: every other start gets the yard's seams turned round to it (unless the map already has a field there),
    // and the scenery on its building ground and its walks to the ore is cleared, as the far base's is.
    if (multi()) MATCH.teams.forEach((t, j) => { if (j < 2) return; const i = MATCH.at[j], [sx, sz] = startXZ(i);
      if (!this.ores.some(n => Math.hypot(n.pos.x - sx, n.pos.z - sz) < 25)) field(YARD_SEAMS.map(([x, z, n, sc]) => { const [mx, mz] = turnPt(i, x, z); return [Math.round(mx), Math.round(mz), n, sc]; }), 900);
      const mine = this.ores.filter(n => Math.hypot(n.pos.x - sx, n.pos.z - sz) < 25), seg = (px: number, pz: number, bx: number, bz: number) => { const dx = bx - sx, dz = bz - sz, L = dx * dx + dz * dz || 1, k = Math.max(0, Math.min(1, ((px - sx) * dx + (pz - sz) * dz) / L)); return Math.hypot(px - sx - dx * k, pz - sz - dz * k); };
      for (const q of this.props) if (q.alive && q.kind !== 'mesa' && (Math.hypot(q.x - sx, q.z - sz) < q.r + 16 || mine.some(n => seg(q.x, q.z, n.pos.x, n.pos.z) < q.r + 2.5))) this.clearProp(q); });
    layVents(this);
    // Each end starts with its faction's home building and six workers: the yard for the side at home, the outpost for the side at the far end.
    // The one exception is the classic match, where a Veyl outpost nobody plays is a whole working base that breeds its raids for free.
    const start = (team: number, x: number, z: number, crew: number[][]) => { if (net) return; const F = FACTION[team]; this.addBuilding(F.hq, team, x, z, true); for (const [cx, cz] of crew) this.spawn(F.worker, team, cx, cz); };
    const crew = [[6, 7], [10, -6], [13, -10], [-8, -8], [9, 2], [-6, 8]];
    start(SIDE.home, 0, 0, crew);
    const V = (k: BKind, lx: number, lz: number, rot = false) => { if (net) return; const [x, z] = veylPt(lx, lz); this.addBuilding(k, SIDE.out, x, z, true, rot); };
    // With turned-round seams the far crew is the yard crew turned round too, so both ends start the same walk from the same spots.
    if (multi()) MATCH.teams.forEach((t, j) => { if (j >= 2) { const i = MATCH.at[j], [sx, sz] = startXZ(i); start(t, sx, sz, crew.map(([x, z]) => turnPt(i, x, z))); } });
    if (this.eco) start(SIDE.out, VHOME.x, VHOME.z, classic ? [[14, 4], [15, -3], [17, 6], [13, -6], [16, 1], [12, 7]].map(([lx, lz]) => veylPt(lx, lz)) : crew.map(([x, z]) => swapEnd(x, z)));
    else {
    for (const [x, z] of [[-6, -9], [3, 1], [-6, 11]]) V('choir', x, z);
    V('reedgate', 14, -1, Math.abs(ROAD.dx) >= Math.abs(ROAD.dz));
    for (const [x, z] of [[7, -9.5], [7, 10.5]]) V('broodpit', x, z);
    for (const [x, z] of [[-12, -11.5], [-12, 13]]) V('thornspire', x, z);
    V('wardpylon', -10.5, 1); }
    this.fog = new Fog(); this.intel = new Intel(this);
    this.dir = new Director(this); this.story = mission; if (mission) { this.dir.side(mission.out ? SIDE.out : SIDE.home).auto = mission.auto; if (!net) mission.setup?.(this); }
    if (!net) { this.me = this.units[0]; this.possess(this.me, true); } this.yaw = MAP.hid ? 2.2 : Math.atan2(ROAD.dx - .4, ROAD.dz - .4);   // on a hidden map everyone starts facing the same way, whatever the layout
  }

  /** Frees this world's own meshes on the graphics card once the game is thrown away. Shared shapes stay; three.js re-uploads anything used again. */
  dispose() { const keep = new Set<THREE.BufferGeometry>(Object.values(G) as THREE.BufferGeometry[]); this.scene.traverse((o: any) => { if (o.geometry && !keep.has(o.geometry)) o.geometry.dispose(); }); for (const w of this.wrecks) w.b.obj.traverse((o: any) => { if (o.geometry) o.geometry.dispose(); }); }
  model(k: BKind): THREE.Group { return MD.atlasify(this.rawModel(k)); }
  rawModel(k: BKind): THREE.Group { const m = bldRule(k).model; if (m) return m(this.anim); const d = BLD[k], g = new THREE.Group(); mk(G.box, M.steel, [0, d.h / 2, 0], [d.hx * 2, d.h, d.hz * 2], [0, 0, 0], g); return g; }

  // ------------------------------------------------------------ entities
  /** Multiplayer server: things clients need to see or hear, queued until the next snapshot. */
  uById = new Map<number, Unit>(); bById = new Map<number, Building>();
  evq: any[] | null = null; coop = 1; applying = false; names: Record<number, string> = {}; feedTo = 0; score: Record<number, number[]> = {}; myTeam = SIDE.home; teams: Record<number, number> = {}; vWind = 0; vX = 0; vZ = 0; pings: { x: number; z: number; t: number; pid: number }[] = [];
  /** A body's model with nothing behind it, for show (the best moment replay, src/flowshow.ts): never added to the match. */
  ghostFigure(kind: string, team: number): THREE.Object3D { const md = unitRule(kind as Kind).figure?.() ?? figureOf(kind as Kind); tintMirror(md.obj, team); md.obj.userData.rig = md.rig; return md.obj; }
  spawn(kind: Kind, team: number, x: number, z: number, id = 0): Unit {
    const md = unitRule(kind).figure?.() ?? figureOf(kind); tintMirror(md.obj, team); const st = UNIT[kind], hp = st.hp * (fac(team) === 0 || this.eco ? this.armorMul(team, catOf(kind)) : 1), sh = st.shield * (fac(team) && this.eco ? this.armorMul(team, catOf(kind)) : 1);
    const rs = st.rad * 3.6, ring = mk(G.ringG, ringMat, [0, .08, 0], [rs, rs, 1], [-Math.PI / 2, 0, 0], md.obj); ring.layers.set(L_FX); ring.visible = false;
    const u: Unit = { id: id || nextId++, kind, team, pilot: 0, nx: x, nz: z, pos: V3(x, T.h(x, z), z) /* terrain (J) */, yaw: R(0, 6), hp, maxHp: hp, shield: sh, maxShield: sh, obj: md.obj, rig: md.rig, ring, alive: true, speed: st.speed, moving: false, phase: R(0, 6), cd: R(0, 1), think: R(0, .3), target: null, order: { type: 'guard', x, z }, lastHit: -99, state: 'idle', timer: 0, carrying: 0, node: null, site: null, dashCd: R(2, 5), dashT: 0, swing: 0, slot: 0, flashT: 0, pop: 0, wind: 0, windX: 0, windZ: 0, kx: 0, kz: 0, pitch: 0, brace: false };
    initEnergy(u); initAir(u);
    md.obj.position.copy(u.pos); md.obj.rotation.y = u.yaw; md.obj.userData.team = team; md.obj.userData.worker = isWorker(kind); this.scene.add(md.obj); this.units.push(u);
    if (this.dir && !this.net && isFighter(u) && (this.eco || team === SIDE.home)) this.dir.enlist(u);
    return u;
  }
  /** Swaps a body's model for another kind's, keeping where it stands (src/core/morph.ts). */
  remodel(u: Unit, kind: Kind) {
    const md = unitRule(kind).figure?.() ?? figureOf(kind); tintMirror(md.obj, u.team); this.scene.remove(u.obj);
    const st = UNIT[kind], rs = st.rad * 3.6; u.ring = mk(G.ringG, ringMat, [0, .08, 0], [rs, rs, 1], [-Math.PI / 2, 0, 0], md.obj); u.ring.layers.set(L_FX); u.ring.visible = false;
    md.obj.position.copy(u.pos); md.obj.rotation.y = u.yaw; md.obj.userData.team = u.team; md.obj.userData.worker = isWorker(kind); u.obj = md.obj; u.rig = md.rig; this.scene.add(md.obj); if (u === this.me) this.bodyLayer(u, true);
  }
  /** How fast a finished building works (FactionRules.works): 0 silent, 1 normal, more when sped up. */
  rate(b: Building) { const w = factionRule(b.team).works; return w ? w(this, b) : 1; }
  /** Why a building is silent, in plain words, or ''. */
  silent(b: Building) { return this.rate(b) ? '' : factionRule(b.team).whySilent?.(this, b) || `The ${BLD[b.kind].name} is not working.`; }
  /** Swaps a building's kind and model in place (B's HQ forms, add-ons): the same id, share of health, queue and spot. */
  rebuild(b: Building, kind: BKind) {
    if (!b.alive || b.kind === kind) return false; const st = BLD[kind], k = b.maxHp ? b.hp / b.maxHp : 1, obj = this.model(kind);
    obj.position.copy(b.obj.position); obj.rotation.copy(b.obj.rotation); tintMirror(obj, b.team); this.scene.remove(b.obj); this.scene.add(obj);
    b.obj = obj; b.kind = kind; b.maxHp = st.hp; b.hp = Math.max(1, st.hp * k); b.h = st.h; b.hx = b.rot ? st.hz : st.hx; b.hz = b.rot ? st.hx : st.hz; b.stage = 0; return true;
  }
  /** Runs one of a building's commands (BldRules.actions): checks it, pays it, runs it. Online the browser asks ('ba') and the server does it. */
  buildingAction(b: Building, key: string, manual = false, aim?: { x: number; z: number }) {
    // Online the ask carries where the player is looking, for actions aimed at the ground (a Scan, a Crawl): the server has no camera.
    if (this.net) { const p = V3(), at = aim || (this.me && this.groundPoint(p, 400) ? p : null); this.net.cmd('ba', b.id, key, ...(at ? [Math.round(at.x * 10) / 10, Math.round(at.z * 10) / 10] : [])); return true; }
    const a = bldRule(b.kind).actions?.(this, b).find(x => x.key === key); if (!a || !b.alive) return false;
    const why = a.ok?.(this, b) || (a.cost && !canPay(this, b.team, a.cost) ? `Short of ${shortOf(this, b.team, a.cost)}.` : '');
    if (why) { if (manual) { sfx.deny(); this.feed(FACTION[b.team].voice, why, 'al', b.team); } return false; }
    if (a.cost) pay(this, b.team, a.cost); a.run(this, b, aim); if (manual) sfx.queue(); return true;
  }
  /** Takes an order off a building's training queue and gives the price back. Online the client asks ('cq') and the server does it. */
  /** Sends bodies to get into a carrier of their side (a transport or a building with room); they walk there and climb in. */
  board(list: Unit[], c: Unit | Building) { if (this.net) { this.net.cmd('ld', ...list.map(u => u.id), c.id); return list.length; } let n = 0; for (const u of list) if (board(this, u, c)) n++; return n; }
  /** Lets one body (or with none given, every body) out of a carrier. */
  unload(c: Unit | Building, which?: Unit) { if (this.net) { this.net.cmd('ul', c.id, which ? which.id : 0); return 0; } return unload(this, c, which); }
  cancelTrain(b: Building, i: number) {
    if (this.net) { this.net.cmd('cq', b.id, i); return true; }
    const q = b.queue[i]; if (!q || !b.alive) return false; b.queue.splice(i, 1); refund(this, b.team, costOf(q.kind)); return true;
  }
  /** Uses one of a body's abilities (src/core/ability.ts): `key` from abilitiesOf(kind), aimed at a spot or a body. */
  useAbility(u: Unit, key: string, t?: Target) { return useAbility(this, u, key, t); }
  addBuilding(kind: BKind, team: number, x: number, z: number, built: boolean, rot = false, id = 0): Building {
    const st = BLD[kind], obj = this.model(kind), gy = T.h(x, z) /* terrain (J) */; obj.position.set(x, gy, z); if (rot) obj.rotation.y = Math.PI / 2; tintMirror(obj, team); obj.userData.team = team; obj.userData.markR = Math.max(st.hx, st.hz) * 1.15; this.scene.add(obj);
    const b: Building = { id: id || nextId++, kind, team, pos: V3(x, gy, z), hx: rot ? st.hz : st.hx, hz: rot ? st.hx : st.hz, h: st.h, hp: built ? st.hp : st.hp * .1, maxHp: st.hp, obj, holo: null, built, progress: built ? 1 : 0, pdone: built ? 1 : 0, queue: [], alive: true, cd: R(0, 1), builder: null, lastHit: -99, rot, smokeT: 0, stage: 0 };
    for (const q of this.props) if (q.dress && q.alive && Math.abs(q.x - x) < b.hx + q.r * .6 && Math.abs(q.z - z) < b.hz + q.r * .6) this.damageProp(q, 1e4, null);
    if (!built) { b.holo = MD.hologram(obj, holoOK); b.holo.position.copy(obj.position); b.holo.rotation.copy(obj.rotation); this.scene.add(b.holo); obj.scale.y = .06; }
    factionRule(team).added?.(this, b, built); bldRule(kind).added?.(this, b, built);
    this.buildings.push(b); return b;
  }
  own(kind?: Kind, team = 0) { return this.units.filter(u => u.alive && u.team === team && (!kind || u.kind === kind)); }
  /** The fighting bodies on a side: everything but its workers. */
  army(team: number) { return this.units.filter(u => u.alive && u.team === team && isFighter(u)); }
  /** Bodies on the player's own side: Ironhold normally, the Veyl for a player on the other side of a versus match. */
  mine(kind?: Kind) { return this.units.filter(u => u.alive && u.team === this.myTeam && (!kind || u.kind === kind)); }
  soldiers() { return this.army(SIDE.home); }
  foes() { return this.units.filter(u => u.alive && u.team === SIDE.out); }
  /** The nearest finished Headframe: where Riggers bank, and where new bodies turn up. */
  /** A home building: the faction's own, or another form of it (BldRules.hq: a Survey Rig, a Bastion Head). */
  isHQ(b: Building) { return b.kind === FACTION[b.team].hq || !!bldRule(b.kind).hq; }
  /** A side's home buildings, finished or all. */
  hqs(team: number, builtOnly = true) { return this.buildings.filter(b => b.alive && b.team === team && (!builtOnly || b.built) && this.isHQ(b)); }
  nearHQ(x: number, z: number, team = 0) { let best: Building | null = null, bd = 1e9; for (const b of this.buildings) if (b.alive && b.team === team && b.built && this.isHQ(b)) { const d = Math.hypot(b.pos.x - x, b.pos.z - z); if (d < bd) { bd = d; best = b; } } return best; }
  /** Where a fresh Rigger turns up: in front of the first Headframe still standing. */
  hqSpot(team = 0): [number, number] { const k = FACTION[team].hq, h = this.ownB(k, true, team)[0] || this.ownB(k, false, team)[0]; return h ? [h.pos.x + 2 + Math.random() * 3, h.pos.z + h.hz + 2.4 + Math.random() * 2] : atHome(team) ? [2, 7] : [VHOME.x - 4, VHOME.z + 4]; }
  /** A side's buildings, of one kind if given. A kind that grew into another still counts as what it was (BldRules.counts: an Elder Cap is a Mother Cap). */
  ownB(kind?: BKind, builtOnly = false, team = 0) { return this.buildings.filter(b => b.alive && b.team === team && (!kind || b.kind === kind || !!bldRule(b.kind).counts?.includes(kind)) && (!builtOnly || b.built)); }
  /** The outpost side's bases: Choir Stones, or Mother Caps when the Gloam hold it. */
  /** A body for a player joining the outpost side: a free worker or fighter, or a fresh worker at one of its bases. */
  freshBody(team: number): Unit | null { const free = this.units.filter(u => u.alive && u.team === team && !u.pilot && !unitRule(u.kind).heavy && !unitRule(u.kind).skipRespawn), w = free.filter(u => isWorker(u.kind)); if (w.length) return w[Math.floor(Math.random() * w.length)]; if (free.length) return free[Math.floor(Math.random() * free.length)]; const F = FACTION[team]; return this.ownB(F.hq, false, team).length ? this.spawn(F.worker, team, ...this.hqSpot(team)) : null; }
  stones() { const k = FACTION[SIDE.out].hq; return this.buildings.filter(b => b.alive && b.kind === k && b.team === SIDE.out); }
  pits() { return this.buildings.filter(b => b.alive && b.kind === 'broodpit'); }
  /** The Ward Pylon covering this spot, if one still stands. */
  ward(p: { x: number; z: number }, team = -1) { for (const b of this.buildings) if (b.alive && bldRule(b.kind).ward && (team < 0 || b.team === team) && Math.hypot(b.pos.x - p.x, b.pos.z - p.z) < bldRule(b.kind).ward!) return b; return null; }
  wardFx = 0;
  gate() { return this.buildings.find(b => b.alive && b.kind === 'reedgate') || null; }
  supplyCap(team = 0) {
    const F = FACTION[team], d = this.ownB(F.supply, true, team).length, h = Math.max(0, this.hqs(team).length - 1);
    const up = this.upOf(team), f = fac(team); return capSupply(12 + 8 * d + 8 * h + ((f === 1 ? up.vwide : f === 2 ? up.gfat : up.beds) ? 4 + 2 * d : 0) + (factionRule(team).beds?.(this, team) ?? 0));
  }
  supplyUsed(team = 0) { let n = 0; for (const u of this.units) if (u.alive && u.team === team) n += UNIT[u.kind].supply; for (const b of this.buildings) if (b.alive && b.team === team) for (const q of b.queue) n += UNIT[q.kind].supply; return n; }
  /** A side the bots run hits as hard as the shift says. A side somebody plays hits at full weight. */
  /** On Double shift a bot side playing against a person gets more out of each load of ore, the way the bot Chorus in an Ironhold skirmish sends bigger raids.
   *  Night is the even fight: the person's hero body against the bots' tougher AI-driven Veyl. */
  oreK(team: number) { return (this.eco && !this.human[team] && this.human[foeOf(team)] ? 1 + Math.max(0, this.diff.enemy - 1) : 1) * (RULES.rich ? 2 : 1); }
  foeK(team: number) { return this.human[team] ? 1 : this.diff.enemy; }
  gunMul(team: number, cat?: string) { const m = levelMul(this, team, 'atk', cat); return fac(team) ? m : m * (this.eco ? this.foeK(team) : 1); }
  /** With a full economy the Veyl pay for every body, so each one the AI drives is worth more than a free raider: it takes less from each hit and hits harder. */
  vBoost = { hp: 1.45, dmg: 1.3 };   // balance (L) round 1: was 1.65 / 1.45; Cantors beat every same-cost army but Dustbikes
  armorMul(team: number, cat?: string) { return levelMul(this, team, 'arm', cat); }
  /** What a Veyl body's hit is worth: the shift on a bot side, and the songs the Chorus has learned. */
  vMul(team: number) { return this.foeK(team) * (this.eco ? this.gunMul(team) * this.vBoost.dmg : 1); }
  /** How much faster research makes this body walk. */
  pace(u: Unit) { let k = (factionRule(u.team).pace?.(this, u) ?? 1); if ((u as any).kit) k *= kitPace(this, u); return u.status ? k * statusPace(u) : k; }
  /** The buildings still missing before this one can be staked out. */
  missing(k: BKind, team = 0) { return (BLD[k].needs || []).filter(n => !this.ownB(n, true, team).length); }
  ms: Record<string, number> = {};
  /** The campaign job this screen is showing. The same as `mission` except on a seat of a local match, where the hidden host runs the job. */
  story: Mission | null = null;
  /** This match's ore layout: fair (see LAYOUT) or as a story job or the classic raid match has it, and the fields that came of it. */
  fair = false; sites: number[][] = [];
  /** The map, the sides and the layout are shared by every Game in the process. A server that runs several matches sets the map and sides before it
   *  touches one, and this puts back the layout that match was built with. */
  /** The match's enemy picks (MATCH.foe), kept with the game so a server running several matches puts each one's back before it steps. */
  foePick: number[] = MATCH.foe;
  pin() { LAYOUT.fair = this.fair; MAP.sites = this.sites; if (multi()) MATCH.foe = this.foePick; T.MADE.plan = this.made.plan; T.MADE.code = this.made.code; T.layoutTerrain(); }
  /** The made map this match is on (terrain (J)), so a server running several matches lays the right ground for each. */
  made: { plan: T.Plan | null; code: string } = { plan: null, code: '' };
  /** How far out a Choir Stone takes a Tender's ore (see CHOIR_REACH: a dial for balance tables, 0 in play). */
  bankReach(hq: Building) { return hq.kind === 'choir' ? CHOIR_REACH.m : 0; }
  otSaid = false;
  /** How much more damage buildings take by now and how much less towers do, as a share: 0 unless OVERTIME is switched on and has started. */
  overtime() { return this.fair && OVERTIME.start > 0 && this.time > OVERTIME.start ? (this.time - OVERTIME.start) / 60 * OVERTIME.perMin : 0; }
  /** Objectives as the host last sent them, for a seat of a local match. */
  netObjs: { text: string; done: boolean }[] | null = null;
  /** Nobody shoots: towers hold fire and bodies do not pick targets. Job 14 walks up the road under it. */
  truce = false;
  /** The job's paperwork, for the side the player is on. The other side builds whatever it likes. */
  paper(team: number) { const m = this.story; return m && team === (m.out ? SIDE.out : SIDE.home) ? m : null; }
  unlocked(k: BKind, team = 0) { const m = this.paper(team); if (m && k !== FACTION[team].hq && !m.allow.includes(k)) return false; return FACTION[team].builds.includes(k) && !this.missing(k, team).length && !this.gated(team, k); }
  /** A faction's extra need for a building, body or research (FactionRules.gate): the plain name of what is missing, or ''. */
  gated(team: number, what: string) { return factionRule(team).gate?.(this, team, what) || ''; }

  // ------------------------------------------------------------ helpers
  distToBox(b: Building, x: number, z: number) { const dx = Math.max(Math.abs(x - b.pos.x) - b.hx, 0), dz = Math.max(Math.abs(z - b.pos.z) - b.hz, 0); return Math.hypot(dx, dz); }
  collide(u: Unit, gx: number, gz: number) {
    if (u.air) { airCollide(u); return; }
    const r = UNIT[u.kind].rad * .75, p = u.pos, ai = u !== this.me;
    for (const b of this.buildings) {
      if (!b.alive || b.air) continue; const wo = bldRule(b.kind).walkOver; if (wo && wo(this, b, u)) continue; const ex = b.hx + r, ez = b.hz + r, dx = p.x - b.pos.x, dz = p.z - b.pos.z;
      if (Math.abs(dx) < ex && Math.abs(dz) < ez) {
        const px = ex - Math.abs(dx), pz = ez - Math.abs(dz);
        // Pushed back out of the wall, an AI body slides along it toward its goal. When the goal is straight through the building
        // that slide goes nowhere, so it heads for the nearer corner instead and walks round.
        if (px < pz) { p.x += Math.sign(dx || 1) * px; if (ai) p.z += (Math.abs(gz - b.pos.z) < ez && (gx - b.pos.x) * dx < 0 ? Math.sign(dz || 1) : Math.sign(gz - p.z || 1)) * .07; }
        else { p.z += Math.sign(dz || 1) * pz; if (ai) p.x += (Math.abs(gx - b.pos.x) < ex && (gz - b.pos.z) * dz < 0 ? Math.sign(dx || 1) : Math.sign(gx - p.x || 1)) * .07; }
      }
    }
    for (const s of this.spires) { if (!ai && p.y + this.footY >= s.h) continue; /* the driven body jumping over it (src/moveplay.ts) */ const dx = p.x - s.x, dz = p.z - s.z, m = s.r + r; if (Math.abs(dx) > m || Math.abs(dz) > m) continue; const d = Math.hypot(dx, dz); if (d < m && d > .001) { p.x += dx / d * (m - d); p.z += dz / d * (m - d); if (ai) { const tx = -dz / d, tz = dx / d, sg = Math.sign(tx * (gx - p.x) + tz * (gz - p.z)) || 1; p.x += tx * sg * .08; p.z += tz * sg * .08; } } }
    if (this.cover) coverCollide(this, u, gx, gz, ai);   // the cover kit (src/cover.ts): walls, blocks, perches and screens
    for (const o of this.ores) { if (o.amount <= 0) continue; const dx = p.x - o.pos.x, dz = p.z - o.pos.z, d = Math.hypot(dx, dz), m = 1.7; if (d < m && d > .001) { p.x += dx / d * (m - d); p.z += dz / d * (m - d); } }
    // The edge of the world: a circle around the middle of the map, inside the ring of mesas. It moves with the map, so the far end of Glass Flats stays reachable.
    const [ox, oz] = MAP.mid!, cx = p.x - ox, cz = p.z - oz, cd = Math.hypot(cx, cz), lim = MAP.rad!; if (cd > lim) { p.x = ox + cx / cd * lim; p.z = oz + cz / cd * lim; }
    if (this.cover) coverBlock(this, u, gx, gz, ai); else T.block(p, gx, gz, ai);   // terrain (J): no walking up or off a cliff, only up and down ramps (and with cover, up onto a perch)
  }
  moveTo(u: Unit, x: number, z: number, dt: number, stop = .4, mul = 1) {
    const w = T.via(u, x, z); if (w) { x = w[0]; z = w[1]; stop = 0; }   // terrain (J): to another level by way of a ramp; never 'arrived' on the way
    if (this.cover && !w && u !== this.me && !u.pilot) { const c = coverGoal(this, u, x, z); if (c) { x = c[0]; z = c[1]; if (c[2]) stop = 0; } }   // the cover kit: off a piece, and round one in the way
    const dx = x - u.pos.x, dz = z - u.pos.z, d = Math.hypot(dx, dz); if (d < stop) return true;
    // Standing exactly on a ramp waypoint (stop is 0 then) used to divide by zero: the body's position went NaN, and every body that steered by it
    // (a Listener follows its army's middle) followed it into NaN. A winning army lost most of its bodies that way and matches ran to the time limit.
    if (d < 1e-6) return !w;
    const st = Math.min(d, u.speed * mul * this.pace(u) * dt); u.pos.x += dx / d * st; u.pos.z += dz / d * st; u.yaw = Math.atan2(dx, dz); u.moving = true; this.collide(u, x, z); return false;
  }
  /** Follows the unit's order, walking any waypoints first. Returns true on arrival. */
  advance(u: Unit, dt: number, stop: number, mul = 1) {
    const o = u.order; if (o.waitT && o.waitT > 0) { o.waitT -= dt; return false; } if (o.path && o.path.length) { if (this.moveTo(u, o.path[0][0], o.path[0][1], dt, 6, mul)) o.path.shift(); return false; }
    return this.moveTo(u, o.x, o.z, dt, stop, mul);
  }
  /** How loud a sound from `p` is for the player, 0 to 1, and the mark on where the next world sound comes from (src/audio.ts heardAt).
   *  `reach` is how far it carries (90 m unless the caller says, as gunshots and explosions do: stage 8b). With no player it is the same
   *  number as ever, so a match nobody plays in runs exactly as before. */
  vol(p: THREE.Vector3, reach = 90) { const d = this.me ? p.distanceTo(this.me.pos) : 50, v = Math.max(0, 1 - d / (this.me ? reach : 90)) ** 2; heardAt(p.x, p.z, p.y + .8, v); return v; }
  /** A line in the message feed. `team` keeps a side's own talk (its brain, its hints, its chatter) to the players on that side. */
  /** Fewer lines on the radio (fun audit: 68 lines in a 12 minute skirmish, and the ones that mattered were hard to pick out). Outside the
   *  story, a plain line is dropped when the same speaker said the same words to the same side in the last five minutes or any plain line in the last 45 seconds, and idle squad
   *  chatter ('chat') is dropped when anything was said to that side in the last half minute. Alerts and teaching lines always go out.
   *  Nothing here draws from the dice, so a bot match plays out the same. */
  private saidAt = new Map<string, number>(); private lineT: Record<number, number> = {};
  private hushed(who: string, msg: string, cls: string, team: number) {
    const last = Math.max(this.lineT[team] ?? -99, this.lineT[-1] ?? -99), chat = cls === 'chat';
    if (!this.mission && !STORY.on) { if (chat && this.time - last < QUIET.chat) return true; if (!cls || chat) { const k = `${team}|${who}|${msg}`, t = this.saidAt.get(k); const w = `${team}|${who}`, tw = this.saidAt.get(w); if ((t !== undefined && this.time - t < QUIET.again) || (tw !== undefined && this.time - tw < QUIET.same)) return true; this.saidAt.set(k, this.time); this.saidAt.set(w, this.time); } }
    this.lineT[team] = this.time; return false;
  }
  feed(who: string, msg: string, cls = '', team = -1) { if (this.hushed(who, msg, cls, team)) return; if (cls === 'chat') cls = ''; if (this.evq) { this.evq.push(['fd', who, msg, cls, this.feedTo, team]); return; } if (team >= 0 && team !== this.myTeam) return; this.hud.feed(who, msg, cls); if (!this.noRender) babble(who, msg.length, team >= 0 ? fac(team) : VOICE_SIDE[who] || 0); }

  // ------------------------------------------------------------ effects
  /** A hit's own look, for show only (src/net-look.ts defineFxLook): drawn here, or sent to every screen that can see it. */
  look(key: string, ...n: number[]) { if (this.evq) { this.evq.push(['lk', key, ...n.map(r1)]); return; } if (!this.noRender) playFxLook(this, key, n); }
  tracer(a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material = tracerMat, w = .07) {
    if (this.evq) { this.evq.push(['tr', r1(a.x), r1(a.y), r1(a.z), r1(b.x), r1(b.y), r1(b.z), mat === tracerMat ? 0 : 1, w]); return; }
    if (this.net && !this.applying) this.net.cmd('tr', r1(a.x), r1(a.y), r1(a.z), r1(b.x), r1(b.y), r1(b.z), mat === tracerMat ? 0 : 1, w);
    // a short warm light on the gun and the ground round it (the renderer's lamp list, no real light), then the streak itself (src/shotfx.ts)
    flashLamp(a.x, a.y, a.z, 7 + w * 26, mat === tracerMat ? MUZZLE : mat === beamMat ? TEAL : ROSE, .11);
    this.fx.shot.tracer(a, b, mat, w); bestShot(this, a, b, mat, w);   // kept for the best moment replay (src/flow.ts)
  }
  puff(p: THREE.Vector3, n: number, size: number, mat: THREE.Material = M.dust, up = 1.2, spread = 1, life = 1) {
    if (this.evq) return;
    for (let i = 0; i < n; i++) { const f = this.puffs.find(x => x.t <= 0); if (!f) return; f.m.material = mat; f.m.position.copy(p); f.v.set(R(-1, 1) * spread, R(.3, 1) * up, R(-1, 1) * spread); f.s = size * R(.6, 1.2); f.life = f.t = R(.35, .7) * life; f.m.rotation.set(R(0, 6), R(0, 6), R(0, 6)); f.m.visible = true; f.m.scale.setScalar(.01); }
  }
  /** Chunky debris that arcs, bounces once and shrinks away. */
  debris(p: THREE.Vector3, n: number, size: number, mat: THREE.Material, power = 6) {
    if (this.evq) return;
    for (let i = 0; i < n; i++) { const f = this.bits.find(x => x.t <= 0); if (!f) return; f.m.material = mat; f.m.position.copy(p); f.v.set(R(-1, 1) * power, R(.5, 1.3) * power, R(-1, 1) * power); const s = size * R(.5, 1.3); f.m.scale.set(s, s * R(.4, 1), s * R(.6, 1.2)); f.m.rotation.set(R(0, 6), R(0, 6), 0); f.spin = R(-12, 12); f.t = R(.9, 1.6); f.m.visible = true; }
  }
  scorchAt(p: THREE.Vector3, size: number) { if (this.evq) return; let s = this.scorch.find(x => x.t <= 0); if (!s) s = this.scorch.reduce((a, b) => a.t < b.t ? a : b); s.m.position.set(p.x, .04 + Math.random() * .01, p.z); s.s = size; s.m.scale.set(size, size, 1); s.m.rotation.z = R(0, 6); s.m.visible = true; s.t = 40; }
  /** The flash of a blast. `mode` 0 is fire, 1 Veyl light, 2 Gloam acid. */
  pow(p: THREE.Vector3, size: number, mode = 0) { if (this.evq) return; const b = this.bursts.find(x => x.t <= 0) || this.bursts.reduce((a, c) => a.t < c.t ? a : c); b.g.position.set(p.x, Math.max(p.y, .9), p.z); b.s = size; b.t = .2; b.rot = R(0, 6); b.mats[1].color.setHex([0xffb23a, 0x35e0c8, 0xb8f04a][mode]); b.mats[2].color.setHex([0xfff6c0, 0xeafffb, 0xf4ffd2][mode]); b.g.scale.setScalar(.01); b.g.visible = true; }
  bubble(u: Unit) { if (this.evq) return; const b = this.bubbles.find(x => x.t <= 0); if (!b) return; b.u = u; b.t = .18; b.m.visible = true; const s = UNIT[u.kind].rad * 3.4; b.m.scale.set(s, UNIT[u.kind].headY * 1.15, s); }
  warn(x: number, z: number, r: number, life: number) { if (this.evq) { this.evq.push(['wn', r1(x), r1(z), r, life]); return; } const w = this.warns.find(x => x.t <= 0); if (!w) return; w.m.position.set(x, .12, z); w.r = r; w.t = w.life = life; w.m.visible = true; }
  explode(p: THREE.Vector3, team: number, dmg: number, radius: number, from: Unit | null, mode: boolean | number = false) {
    const veyl = !!mode, acid = mode === 2; this.fx.blastAt(p, radius);
    if (this.evq) this.evq.push(['ex', r1(p.x), r1(p.y), r1(p.z), radius, +mode]);
    for (const u of this.units) { if (!u.alive || !isEnemy(u.team, team)) continue; const d = Math.hypot(u.pos.x - p.x, u.pos.z - p.z); if (d > radius + UNIT[u.kind].rad) continue; const k = (1 - .6 * Math.min(1, d / radius)) * (this.cover ? blastK(this, p, u) : 1); this.blastD++; this.damage(u, dmg * k, from); this.blastD--; if (d > .1) { u.kx += (u.pos.x - p.x) / d * 9 * k; u.kz += (u.pos.z - p.z) / d * 9 * k; } }
    for (const b of this.buildings) { if (!b.alive || !isEnemy(b.team, team)) continue; if (this.distToBox(b, p.x, p.z) < radius * .7) this.damage(b, dmg * 1.4, from); }
    this.blastProps(p, radius, dmg, from); this.shove(p, radius * 1.6, 9);
    const g = V3(p.x, .6, p.z); this.puff(g, 5, radius * .62, acid ? M.gS : veyl ? M.teal : M.fire, 2.2, 1.5); this.puff(g, 3, radius * .5, acid ? M.gGlow : veyl ? M.cyan : M.fireD, 1.6, 2); this.puff(TMP2.set(p.x, 1.1, p.z), 5, radius * .7, acid ? M.gGlow : veyl ? M.indigoL : M.soot, 1.5, 1.7, 2.3); this.debris(g, 8, .3, acid ? M.gH : veyl ? M.crys : M.rock, 7); this.pow(g, radius * 1.5, acid ? 2 : veyl ? 1 : 0); this.scorchAt(p, radius * 1.5); if (radius >= 3.5) this.crater(p, radius * .55);
    const v = this.vol(p); this.shake = Math.max(this.shake, v * 1.1); if (!veyl) this.pipe.flash = Math.max(this.pipe.flash, v * .5); sfx.boom(this.vol(p, 220));   // the sound carries further than the shake (src/audio.ts HEAR)
    flashLamp(p.x, 1.4, p.z, radius * 4 + 10, acid ? SICK : veyl ? TEAL : FIRE, .6);
    if (!this.cmd.on && (v > .3 || from === this.me)) this.hud.damage(V3(p.x, 2.2, p.z), acid ? 'SPLORCH!' : veyl ? 'WHUMM!' : 'BOOM!', team === this.myTeam || (team < 0 && !veyl) ? 'ko' : 'kobad');
  }

  damage(t: Unit | Building, amt: number, from: Unit | Building | null, crit = false) {
    // The cover kit (src/cover.ts): a bot's shot at a body with every part of it behind a piece hits the piece instead. Blasts and bolts that
    // reached their target (blastD), swings and the shots of driven bodies (they cast their own ray) are left alone.
    if (this.cover && !this.net && !this.blastD && from && isUnit(t) && from.alive && (isUnit(from) ? from.target === t && !this.driven(from) : true)) { const c = coverStops(this, from, t); if (c) { this.damageProp(c, amt, isUnit(from) ? from : null); return; } }
    // With more than two sides, a shot or a blast never hurts a friend's bodies or buildings (its own side's, as ever, it can).
    if (from && from.team !== t.team && multi() && !isEnemy(from.team, t.team)) return;
    // The found gun in the player's hands shapes the hit and sets off its tricks (src/loot/play.ts). Nothing at all in a match without loot.
    if (this.loot && from && from === this.me && t.alive && amt > 0) { amt = lootShape(this, t, amt, crit); lootHit(this, t, amt); }
    if (this.net) {   // multiplayer client: only the server changes health. Report what this player hit and show the number now.
      if (from !== this.me || !this.me || !t.alive || amt <= 0) return;
      { const lc = this.loot ? this.loot.claim || heldCode(this) : 0; const vt = viewTime(this); /* the host time this screen draws others at, for a rewound check (src/rewind.ts); none from an older server */ if (isFinite(vt)) this.net.cmd('dm', t.id, Math.round(amt * 10) / 10, crit ? 1 : 0, lc || 0, Math.round(vt * 1000) / 1000); else if (lc) this.net.cmd('dm', t.id, Math.round(amt * 10) / 10, crit ? 1 : 0, lc); else this.net.cmd('dm', t.id, Math.round(amt * 10) / 10, crit ? 1 : 0); } this.tally.dealt += Math.min(amt, t.hp + (isUnit(t) ? t.shield : 0)); if (isUnit(t)) { noteMine(this, t); if (meleeKind(this)) this.fx.freeze(t, FREEZE.melee); t.pop = 1; this.fx.hit(t, amt, from, crit, t.shield > 0); } logHit(this, true, t, amt, crit);   /* the death card's record (src/feel.ts) */
      if (!this.quiet) this.hud.damage(V3(t.pos.x, isUnit(t) ? UNIT[t.kind].headY + .4 : t.h * .7, t.pos.z), (crit ? 'CRIT ' : '') + Math.max(1, Math.round(amt)), crit ? 'crit' : isUnit(t) && t.shield > 0 ? 'shield' : '');
      return;
    }
    if (t === this.me && this.safeT > 0) return;
    if (!t.alive || amt <= 0) return; if (from && !canHit(from, t) && !this.kitHit) return; for (const f of HIT_FILTERS) { amt = f(this, t, amt, from); if (amt <= 0) return; } t.lastHit = this.time; if (from && from.team !== t.team) (t as any).lastBy = from.team;
    const u = isUnit(t) ? t : null, me = this.me;
    if (!u) amt *= 1 + this.overtime(); else if (from && !isUnit(from)) amt /= 1 + this.overtime();
    // A unit sheltering behind scenery: shots from the far side by anything but a player mostly chew up the scenery instead.
    if (u && u.cover && u.cover.alive && from && from !== me && isUnit(from) && !from.pilot) { const c = u.cover, cx = c.x - u.pos.x, cz = c.z - u.pos.z; if (Math.hypot(cx, cz) < c.r + 2.4 && cx * (from.pos.x - u.pos.x) + cz * (from.pos.z - u.pos.z) > 0 && Math.random() < .55) { this.damageProp(c, amt, from); return; } }
    if (u && from) { const h = unitRule(u.kind).hurt; if (h) amt = h(this, u, amt, from); }
    amt = armourHit(this, t, amt, from);
    // Crew fighting beside a body somebody is driving hit harder and take less. A side led from the command view gets neither.
    if (this.leads.length) { if (from && isUnit(from) && this.led(from)) amt *= LEAD.dmg; if (u && this.led(u)) amt *= LEAD.guard; }
    // The body a person drives hits harder and takes less against a side nobody plays (see DRIVE). Not on a client: the server works it out.
    if (!this.net && from && isUnit(from) && from.team !== t.team) { if (this.driven(from) && !this.human[t.team]) amt *= DRIVE.dmg; else if (u && this.driven(u) && !this.human[from.team]) amt *= DRIVE.guard; }
    let warded = false;
    if (!u && !bldRule((t as Building).kind).ward) { const w = this.ward(t.pos, t.team); if (w) { amt *= .7; warded = true; if (this.time > this.wardFx) { this.wardFx = this.time + .35; this.tracer(V3(w.pos.x, 4.6, w.pos.z), V3(t.pos.x, (t as Building).h * .6, t.pos.z), beamMat, .22); this.puff(TMP.set(t.pos.x, (t as Building).h * .6, t.pos.z), 3, .7, M.cyan, .5); } } }
    const dealt = amt, shielded = (!!u && u.shield > 0) || warded;
    // A paid-for Veyl body shrugs off part of each hit (see vBoost), whether the AI or a player drives it: a driven body used to take hits at face
    // value and was weaker than the same kind under a bot. Its hits go through vMul the same way (stream C).
    let lost = dealt; if (u && fac(u.team) === 1 && this.eco && !isWorker(u.kind)) { amt /= this.vBoost.hp; lost = dealt / this.vBoost.hp; }   // `lost` is what the number over its head says: what the hit really took off (fun audit: it read 6 while 4 came off)
    if (u && u.status) amt = soak(u, amt);
    if (u && from === me && me) { noteMine(this, u); if (meleeKind(this)) this.fx.freeze(u, FREEZE.melee); }   // stage 8b: watched for its guard giving way, and a landed blade, slam, bite or tusk holds the frame
    let dealtSh = 0; if (u) { u.pop = 1; this.fx.hit(u, dealt, from, crit, shielded); if (u.shield > 0) { const a = Math.min(u.shield, amt); u.shield -= a; amt -= a; dealtSh = a; this.bubble(u); } }
    // A hit from a body somebody is driving lands with weight: the target is shoved back and loses a beat.
    if (u && !unitRule(u.kind).steady && !u.pilot && from && isUnit(from) && from.team !== u.team && (from === me || from.pilot) && dealt >= 5) { const sx = u.pos.x - from.pos.x, sz = u.pos.z - from.pos.z, sd = Math.hypot(sx, sz) || 1, k = unitRule(from.kind).shove ?? Math.min(10, dealt * .16); u.kx += sx / sd * k; u.kz += sz / sd * k; u.cd = Math.max(u.cd, Math.min(.5, dealt * .012)); }
    { const took = Math.min(amt, Math.max(0, t.hp)) + (dealtSh || 0); if (from && from.team !== t.team) { if (isOwn(from.team, this.myTeam)) this.tally.side += took; if (from === me && me) this.tally.dealt += took; } flowDamage(this, t, took, from); if (took > 0 && !this.evq) bestMark(this, t, false);   /* the scoreboard's tallies and the replay's hit marks (src/flow.ts) */ }
    const kitTook = Math.min(amt, Math.max(0, t.hp)) + (dealtSh || 0); t.hp -= amt;
    if ((me && (from === me || t === me)) || (from && isUnit(from) && from.pilot) || (u && u.pilot)) kitFeed(this, t, kitTook, from);   // the charged-move meter (src/kitplay.ts)
    if (this.evq && u && u.pilot && from) this.evq.push(['ht', u.id, r1(from.pos.x), r1(from.pos.z), r1(Math.min(amt, t.hp + amt) + dealtSh), from.id, crit ? 1 : 0, from.kind]);   // what the hit took, who and what did it (the death card, stage 8b)
    const head = V3(t.pos.x, u ? UNIT[u.kind].headY + .4 : (t as Building).h * .7, t.pos.z);
    if (from === me && me && !this.quiet) this.hud.damage(head, (crit ? 'CRIT ' : '') + Math.max(1, Math.round(lost)), crit ? 'crit' : shielded ? 'shield' : '');
    if (from === me && me) logHit(this, true, t, lost, crit); else if (t === me && me) logHit(this, false, from, Math.min(amt, t.hp + amt) + dealtSh, crit);   // the death card's record (src/feel.ts)
    if (t === me && me) { this.shake = Math.min(1, this.shake + .45); let ang = 0; if (from) { const a = Math.atan2(from.pos.x - me.pos.x, from.pos.z - me.pos.z) - this.yaw; ang = Math.atan2(Math.sin(a), Math.cos(a)); } this.hud.hurt(from ? ang : null); sfx.hurt(); }
    if (u && from && isUnit(from) && u !== me && !u.target && !isWorker(u.kind) && canHit(u, from)) u.target = from;   // only at what it can hit (K): a Bloater shot from the ground hung over its shooter
    if (!u && from && isUnit(from) && t.team === SIDE.out && !this.eco) this.dir.alarm(from);
    if (!u && from && isUnit(from)) for (const c of this.units) if (c.alive && c.team === t.team && (c.team !== SIDE.home || this.eco) && !c.target && c.order.type === 'guard' && isFighter(c) && c.pos.distanceTo(t.pos) < 50 && canHit(c, from)) c.target = from;
    // With two economies, a worker under attack calls its side's guards over: a lone raider in the seams should not be free money.
    if (u && this.eco && isWorker(u.kind) && !u.pilot && from && isUnit(from) && from.team !== u.team && u.state !== 'flee') { const dx = u.pos.x - from.pos.x, dz = u.pos.z - from.pos.z, l = Math.hypot(dx, dz) || 1; if (u.site) { u.site.builder = null; u.site = null; } u.windX = u.pos.x + dx / l * 22; u.windZ = u.pos.z + dz / l * 22; u.state = 'flee'; u.timer = 4; }
    if (u && this.eco && isWorker(u.kind) && from && isUnit(from) && from.team !== u.team) for (const c of this.units) if (c.alive && c.team === u.team && !c.pilot && !c.target && c.order.type === 'guard' && isFighter(c) && c.pos.distanceTo(u.pos) < 45 && canHit(c, from)) c.target = from;
    // A bot side answers a player who shoots it from out of its reach (stream L, cheese pass): a driven Linesman standing off at 50-65 m took
    // bases apart while the guards stood and watched. Fighters near what was hit go after the shooter, at most once every 2 s a side.
    if (from && isUnit(from) && (from === this.me || from.pilot) && !this.human[t.team] && isEnemy(t.team, from.team) && this.time > (this.huntT[t.team] ?? 0)) {
      const d0 = Math.hypot(t.pos.x - from.pos.x, t.pos.z - from.pos.z); if (d0 > HUNT.minD) { this.huntT[t.team] = this.time + 2;
        for (const c of this.units) if (c.alive && c.team === t.team && !c.pilot && isFighter(c) && !c.inside && Math.hypot(c.pos.x - t.pos.x, c.pos.z - t.pos.z) < HUNT.r && canHit(c, from)) { c.target = from; c.order = { type: 'amove', x: from.pos.x, z: from.pos.z }; c.leashed = false; } } }
    if (!u && from && (this.eco || t.team === SIDE.home)) { const home = t.team === SIDE.home; if (this.time > (home ? this.alertT : this.vAlertT)) { if (home) this.alertT = this.time + 20; else this.vAlertT = this.time + 20; const f = fac(t.team); this.feed(f === 2 ? 'Rootwatch' : f ? 'Watcher' : 'Lookout', f === 0 ? `They're chewing on the ${BLD[(t as Building).kind].name}! Get back here.` : f === 2 ? `The ${BLD[(t as Building).kind].name} is bleeding sap. Something is chewing it.` : `The ${BLD[(t as Building).kind].name} is cracking. Come and sing it whole.`, 'al', t.team); if (f === 0 && t.team === this.myTeam) sfx.alarm(); } }
    if (!u && t.hp > 0) { const b = t as Building, st = b.hp < b.maxHp * .33 ? 2 : b.hp < b.maxHp * .66 ? 1 : 0; if (b.built && st > b.stage) this.crack(b, st); }
    if (t.hp <= 0) { if (!u) flowBuilding(this, t as Building, from); u ? this.killUnit(u, from) : this.killBuilding(t as Building); }
  }
  quiet = false; vAlertT = 0; huntT: Record<number, number> = {};
  /** True for a body the game is driving that has one of its own side's players on the ground within reach. */
  /** Is a person driving this body right now (offline the player's own, on the server any piloted one)? */
  driven(u: Unit) { return u.pilot ? true : u === this.me && !!this.human[u.team] && this.staticT <= 0; }
  led(u: Unit) { if (u.pilot || u === this.me && !this.cmd.on) return false; for (const l of this.leads) if (l !== u && l.team === u.team && Math.abs(l.pos.x - u.pos.x) < LEAD.reach && Math.hypot(l.pos.x - u.pos.x, l.pos.z - u.pos.z) < LEAD.reach) return true; return false; }
  /** How many of the player's fighters are close enough to get the bonus right now. */
  ledCount() { const me = this.me; if (!me || !me.alive || this.cmd.on) return 0; let n = 0; for (const u of this.units) if (u.alive && u !== me && u.team === me.team && !u.pilot && isFighter(u) && Math.hypot(u.pos.x - me.pos.x, u.pos.z - me.pos.z) < LEAD.reach) n++; return n; }
  /** Counts down while a freshly taken body brings its weapon up into view. */
  drawT = 0;
  /** Guns that drop from kills (src/loot/play.ts): made the first time a person's hands make a kill, so a match nobody plays in has none. */
  loot: LootState | null = null;
  /** The seed the drops are hashed from (the match's own seed online; set by whoever starts the match). */
  lootSeed = 0;
  /** What racked guns may do in this match (src/loot/play.ts GunRule): 'bring' offline and in co-op, set by the match for online versus and ranked. */
  lootRule: import('./loot/play').GunRule = 'bring';
  /** How far sustained fire has opened the crosshair, 0 to 1. The first shot after a pause is the accurate one. */
  bloom = 0;
  /** Damage a Breacher has soaked on the shield, 0 to 1. It comes back out with the next blast. */
  payback = 0; salvoCd = 0; nadeHold = false; salvoHold = false;   /* the grenade key or salvo button is held with the weapon ready: the arc guide shows, and letting go throws (src/factions/ironhold/rules.ts) */
  /** Veyl player: cooldown on the body's second move and the Cantor's rising combo. */
  vCd = 0; combo = 0; comboT = 0;
  killUnit(u: Unit, from: Unit | Building | null) {
    if (this.evq) { const e = ['ku', u.id, from ? from.id : 0]; this.evq.push(e); DEATHS.set(e, u);   /* its looks are added when it is sent (K, src/net-look.ts) */ const kp = from && (from as Unit).pilot; if (kp && u.team !== from!.team && this.score[kp]) this.score[kp][0]++; }
    if (u.alive) { lootKill(this, u, from); flowKill(this, u, from); if (!this.evq) bestMark(this, u, true); }   // the scoreboard's tallies (src/flow.ts)
    if (u.alive) unitRule(u.kind).dying?.(this, u, from);
    if (u.cargo?.length) spill(this, u, from); if (u.inside) { const c = u.inside; c.cargo = (c.cargo || []).filter(x => x !== u); u.inside = null; }
    if (u.alive) this.loseV(u, from); u.alive = false; const away = u.team !== SIDE.home, v = this.vol(u.pos), st = UNIT[u.kind];
    // The word is for a kill the player made with their own hands, or one that happens right beside them. A fight the crew is having
    // somewhere else, or one watched from above, says nothing: the bodies falling are the news there, and a word on each buried them.
    if (!this.cmd.on && this.me && (from === this.me || (this.me.alive && (u.pos.x - this.me.pos.x) ** 2 + (u.pos.z - this.me.pos.z) ** 2 < 100))) this.hud.damage(V3(u.pos.x, st.headY + .4, u.pos.z), unitRule(u.kind).koWord || 'KO!', u.team !== this.myTeam ? 'ko' : 'kobad');
    u.ring.visible = false; if (u.rig.flash) u.rig.flash.visible = false; this.bodyLayer(u, false);
    R(-1, 1); R(-1, 1);   // two draws the old fall used: kept so the match's seeded random numbers run exactly as before
    this.fx.kill(u, from);
    if (u.team !== this.myTeam && from === this.me && this.me) { const weak = this.fx.lastCrit(u); this.streak = this.time < this.streakT ? this.streak + 1 : 1; this.streakT = this.time + 4; sfx.confirm(this.streak, weak, fac(this.me.team)); /* the kill ladder: a step up for each kill within 4 s (stage 8b) */ this.hud.hitmark(weak, true, st.name, Math.hypot(u.pos.x - this.me.pos.x, u.pos.z - this.me.pos.z)); this.fx.freeze(u, unitRule(u.kind).koStop || unitRule(this.me.kind).killStop ? FREEZE.big : weak ? FREEZE.weak : FREEZE.kill); this.tally.kills++; bestKill(this, u, weak); if (weak) this.tally.weak++; this.tally.streak = Math.max(this.tally.streak, this.streak); if (this.streak >= 2) { this.hud.streak(['', '', 'DOUBLE KO!', 'TRIPLE!', 'OVERTIME!', 'RAMPAGE!'][Math.min(5, this.streak)]); } }
    if (away) { const kk = from ? from.kind : 'other'; this.stats.lostToV[kk] = (this.stats.lostToV[kk] || 0) + 1; }
    if (away) { this.stats.kills++; if (unitRule(u.kind).downed?.(this, u, v)) { /* the kind said its own line */ } else if (from && isUnit(from) && from.team !== u.team && from !== this.me && Math.random() < .12) this.dir.bark(from, 'kill'); if (this.eco && u !== this.me && isFighter(u) && Math.random() < .3) this.dir.bark(u, 'down'); }
    else { this.stats.lost++; { const kk = from ? from.kind : 'other'; this.stats.lostTo[kk] = (this.stats.lostTo[kk] || 0) + 1; } if (u !== this.me && isFighter(u) && Math.random() < .35) this.dir.bark(u, 'down'); if (this.eco && from && isUnit(from) && from.team !== u.team && from !== this.me && Math.random() < .12) this.dir.bark(from, 'kill'); }
    if (u.site) u.site.builder = null;
    if (u === this.me) { onDeath(this, u, from); this.tally.deaths++; this.staticT = 1.9; this.feed('Signal', 'Body lost. Finding you a new one.', 'al'); sfx.deny(); drillSound(false, false); }
  }
  bldMat(b: Building, i: number) { const f = fac(b.team); return f === 2 ? (i % 3 ? M.gH : i % 2 ? M.gB : M.gS) : f === 1 ? (i % 3 ? M.indigo : i % 2 ? M.crys : M.indigoL) : (i % 3 === 0 ? M.rust : i % 3 === 1 ? M.steel : M.steelD); }
  /** A building passes a damage state: it sheds pieces, sags and leans a little more. */
  crack(b: Building, st: number) {
    b.stage = st; const veyl = fac(b.team) !== 0, bad = b.team === this.myTeam; b.obj.rotation.z = (b.id % 2 ? 1 : -1) * st * .035; b.obj.rotation.x = (b.id % 3 - 1) * st * .025; b.obj.position.y = -st * .12;
    for (let i = 0; i < 5 + st * 2; i++) { const p = V3(b.pos.x + R(-b.hx, b.hx), R(b.h * .4, b.h), b.pos.z + R(-b.hz, b.hz)); this.chunk(p, R(.35, .8), this.bldMat(b, i), 5, b.pos, !veyl); if (i < 3) this.puff(p, 3, 1.4, veyl ? M.teal : M.smoke, 1.4, 1); }
    if (this.vol(b.pos) > .2) { this.hud.damage(V3(b.pos.x, b.h * .8, b.pos.z), st === 2 ? 'CRRRACK!' : 'CRACK!', bad ? 'kobad' : 'ko'); sfx.step(true); }
  }
  crater(p: { x: number; z: number }, r: number) {
    if (this.evq) return;
    let c = this.craters.find(x => x.t <= 0);
    if (!c) { if (this.craters.length < 16) { const m = new THREE.Group(); mk(G.blot, M.scorch, [0, .05, 0], [2.3, 2.3, 1], [-Math.PI / 2, 0, 0], m); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + R(-.2, .2); mk(G.dod, i % 3 ? M.rock : M.mesa, [Math.cos(a), .08, Math.sin(a)], [R(.3, .5), R(.14, .3), R(.24, .4)], [R(0, 3), R(0, 3), 0], m); } setLayer(m, L_FX); this.scene.add(m); c = { m, t: 0 }; this.craters.push(c); } else c = this.craters.reduce((a, b) => a.t < b.t ? a : b); }
    c.m.position.set(p.x, R(0, .02), p.z); c.m.rotation.y = R(0, 6); c.m.scale.set(r, Math.min(2.2, r * .55), r); c.m.visible = true; c.t = 150;
  }
  /** Value (ore + Flux) each team has lost, and has destroyed of its foes (credited to whoever landed the killing blow or last hit), for the
   *  points win at OVERTIME.limit. */
  lostV: number[] = []; destroyedV: number[] = [];
  /** Bodies nobody paid for (a Tuner's False Voice copies): they cost nothing when they go. Husks, Pups, Shaft Mines and Stake Guns are priced 0. */
  unpaid = new WeakSet<Unit>();
  loseV(x: Unit | Building, from: Unit | Building | null) {
    if (isUnit(x) && this.unpaid.has(x)) return; const [o, f] = costOf(x.kind), v = o + f, t = x.team; this.lostV[t] = (this.lostV[t] || 0) + v;
    const by = from && from.team !== t ? from.team : (x as any).lastBy; if (by !== undefined && by !== t && !isFriend(by, t)) this.destroyedV[by] = (this.destroyedV[by] || 0) + v;
  }
  /** Ends a fair skirmish on points at OVERTIME.limit: the side (or alliance) that destroyed the most value of its foes wins (Mat's rule,
   *  2026-11-14: overtime, then points, no draws). */
  pointsWin() {
    const all = multi() ? MATCH.teams : [SIDE.home, SIDE.out], side = (t: number, A: number[]) => all.filter(o => isFriend(o, t)).reduce((a, o) => a + (A[o] || 0), 0);
    const won = (t: number) => side(t, this.destroyedV);
    const left = multi() ? MATCH.teams.filter(o => !this.outOf.includes(o)) : [SIDE.home, SIDE.out];
    // Ties break on worth still standing (more wins); an exact tie on both plays on, and the check runs again next tick.
    const stand = (t: number) => all.filter(o => isFriend(o, t)).reduce((a, o) => a + this.units.filter(u => u.alive && u.team === o && !this.unpaid.has(u)).reduce((q, u) => q + costOf(u.kind)[0] + costOf(u.kind)[1], 0)
      + this.buildings.filter(b => b.alive && b.team === o && b.built !== false).reduce((q, b) => q + costOf(b.kind)[0] + costOf(b.kind)[1], 0), 0);
    const score = (t: number) => [won(t), stand(t)], better = (a: number, b: number) => { const [x, y] = [score(a), score(b)]; return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]; };
    const best = left.reduce((b, t) => better(t, b) ? t : b, left[0]);
    if (left.some(t => !isFriend(t, best) && !better(best, t))) return;
    this.winners = MATCH.teams.filter(o => isFriend(o, best)); this.byPoints = true;
    const who = !multi() && fac(SIDE.home) === fac(SIDE.out) ? `${this.sideName(best)} at ${best === SIDE.home ? 'the yard' : 'the far end'}` : this.sideName(best);
    const even = left.some(t => !isFriend(t, best) && won(t) === won(best));
    this.feed('Signal', even ? `Time. Both sides destroyed ${Math.round(won(best))} worth; ${who} win on what they still have standing.` : `Time. ${who} win on points: they destroyed ${Math.round(won(best))} worth of the enemy's army and buildings, more than anyone else.`, 'al');
    this.endT = 2.4; this.endWon = isFriend(best, this.myTeam); this.pipe.flash = 1;
  }
  byPoints = false;
  fallA = -1; possT = -9;
  killBuilding(b: Building) {
    if (b.alive && b.built && b.team === this.myTeam) this.tally.bLost++;
    if (b.cargo?.length) spill(this, b, null);
    // A site that falls before it is finished adds nothing to lostV: points count what stood.
    if (b.alive && b.built !== false) this.loseV(b, null); b.alive = false; if (b.holo) this.scene.remove(b.holo); const veyl = fac(b.team) !== 0, bad = b.team === this.myTeam, v = this.vol(b.pos);
    const tall = b.h > Math.max(b.hx, b.hz) * 1.9, a = this.fallA >= 0 ? this.fallA : R(0, 6.283); this.fallA = -1;
    if (this.evq) this.evq.push(['kb', b.id, Math.round(a * 100) / 100]);
    this.wrecks.push({ b, t: 0, dur: tall ? 1.5 : 1.7, tall, dx: Math.sin(a), dz: Math.cos(a), yaw: b.obj.rotation.y, puffT: 0 });
    for (let i = 0; i < 4; i++) { const p = V3(b.pos.x + R(-b.hx, b.hx), R(1, b.h), b.pos.z + R(-b.hz, b.hz)); this.puff(p, 4, 2.6, veyl ? M.teal : i % 2 ? M.fire : M.smoke, 2, 1.5); this.debris(p, 6, .7, this.bldMat(b, i), 9); }
    for (let i = 0; i < 8; i++) this.chunk(V3(b.pos.x + R(-b.hx, b.hx), R(.6, b.h), b.pos.z + R(-b.hz, b.hz)), R(.5, 1.1), this.bldMat(b, i), 7, b.pos, !veyl);
    this.shove(b.pos, Math.max(b.hx, b.hz) * 3, 8);
    this.pipe.flash = Math.max(this.pipe.flash, v * .6);
    if (!this.cmd.on && v > .2) this.hud.damage(V3(b.pos.x, b.h * .6, b.pos.z), tall ? 'TIMBERRR!' : veyl ? 'KRA-KOOM!' : 'CRUNCH!', bad ? 'kobad' : 'ko'); sfx.boom(Math.max(.3, v)); this.shake = Math.max(this.shake, v);
    if (b.builder) { b.builder.site = null; b.builder.state = 'idle'; }
    if (fac(b.team) === 2) this.carpet.drop(b);
    if (this.net) return;
    this.dir.buildingLost(b);
    if (this.mission) { const mine = this.mission.out ? SIDE.out : SIDE.home; if (b.team === mine && this.isHQ(b) && !this.hqs(mine).length && !this.mission.noHq) { this.endT = 2.4; this.endWon = false; this.pipe.flash = 1; } }
    else if (multi()) { if (this.isHQ(b) && !this.hqs(b.team).length && !this.outOf.includes(b.team)) this.knockOut(b.team); }
    else if (b.team === SIDE.out && this.isHQ(b) && !(this.eco ? this.hqs(SIDE.out) : this.stones()).length) { this.endT = 2.4; this.endWon = true; this.pipe.flash = 1; } else if (b.team === SIDE.home && this.isHQ(b) && !this.hqs(SIDE.home).length) { this.endT = 2.4; this.endWon = false; this.pipe.flash = 1; }
  }
  /** Teams knocked out of a match of more than two sides: their last home building fell. What they have left stands, but plans nothing. */
  outOf: number[] = [];
  /** The teams left standing when a match of more than two sides ended. */
  winners: number[] = [];
  /** A side's name for the feed: its player's name, or its faction, with a number when the faction is in the match more than once. */
  sideName(t: number) { if (this.names[t]) return this.names[t]; const F = FACTION[t]; return MATCH.teams.filter(o => fac(o) === fac(t)).length > 1 ? `${F.short} ${Math.floor(t / 3) + 1}` : F.short; }
  knockOut(t: number) {
    this.outOf.push(t); const left = MATCH.teams.filter(o => !this.outOf.includes(o));
    this.feed(FACTION[this.myTeam].voice, isFriend(t, this.myTeam) ? (t === this.myTeam ? 'Our last home building is down. We are out of the fight.' : `${this.sideName(t)} lost their last home building. They are out.`) : `${this.sideName(t)} lost their last home building. They are out.`, isFriend(t, this.myTeam) ? 'al' : '');
    // Over when everyone left is on one side, or when every side with a player on it is out (nobody is left to play it out).
    const humans = MATCH.teams.filter(h => this.human[h]), over = left.every(o => isFriend(o, left[0])), gone = humans.length > 0 && !left.some(o => humans.some(h => isFriend(o, h)));
    if (over || gone) { this.winners = over ? left : []; this.endT = 2.4; this.endWon = left.some(o => isFriend(o, this.myTeam)) && over; this.pipe.flash = 1; }
  }
  /** Takes a prop off the map for good (a rock or crystal standing on a base's walk to its ore). */
  clearProp(q: Prop) { q.alive = false; const i = this.spires.indexOf(q); if (i >= 0) this.spires.splice(i, 1); for (const r of q.ranges) { const a = r.attr.array as Float32Array; for (let k = r.start * 3, e = (r.start + r.count) * 3; k < e; k += 3) { a[k] = q.x; a[k + 1] = -80; a[k + 2] = q.z; } r.attr.needsUpdate = true; } if (q.obj) this.scene.remove(q.obj); }
  end(won: boolean) { if (this.phase === 'over') return; this.phase = 'over'; this.won = won; won ? sfx.win() : sfx.lose(); drillSound(false, false); setMood(0); this.hud.showEnd(this); if (document.pointerLockElement) document.exitPointerLock(); }
  nearestStone(p: { x: number; z: number }) { let best: Building | null = null, bd = 1e9; for (const b of this.stones()) { const d = Math.hypot(b.pos.x - p.x, b.pos.z - p.z); if (d < bd) { bd = d; best = b; } } return best; }

  // ------------------------------------------------------------ ray casting
  /** Finds the first thing the ray hits. `team` filters which side's units and buildings count (-1 for any). */
  ray(o: THREE.Vector3, d: THREE.Vector3, max: number, team: number, skip: Unit | null): Hit | null {
    let best = max, hit: Hit | null = null;
    const sphere = (cx: number, cy: number, cz: number, r: number) => { const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz; const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r, disc = b * b - c; if (disc < 0) return -1; const t = -b - Math.sqrt(disc); return t > 0 ? t : -1; };
    for (const u of this.units) {
      if (!u.alive || u === skip || (team >= 0 && u.team !== team) || u.inside) continue; const al = u.alt || 0;
      if (u.status || UNIT[u.kind].cloak) { if (!seenBy(this, this.myTeam, u)) continue; }
      const ox = u.pos.x - o.x, oz = u.pos.z - o.z, along = ox * d.x + oz * d.z; if (along < -3 || along > best + 3) continue;
      // weak point, chest and legs (src/weak.ts); the driven body's own shapes rise with its jump and sink with its crouch
      const me = u === this.me, hb = hitBody(o, d, u.kind, { x: u.pos.x, z: u.pos.z, yaw: me ? this.yaw : u.yaw, lift: al + u.pos.y + (me ? this.footY : remoteLift(u)), squash: me ? (this.cover ? squashOf(this, u) : 1 - CROUCH_K * this.crouchK) : remoteSquash(u) });   /* another player's jump and crouch, as their snapshots tell (src/netmove.ts) */
      if (hb && hb.t < best) { best = hb.t; hit = hb.part === 'weak' ? { unit: u, dist: hb.t, head: true, part: 'weak' } : { unit: u, dist: hb.t, part: hb.part }; }
    }
    for (const b of this.buildings) {
      if (!b.alive || (team >= 0 && b.team !== team)) continue;
      let t0 = 0, t1 = best, ok = true; const ba = (b.alt || 0) + b.pos.y /* terrain (J) */, mn = [b.pos.x - b.hx, ba, b.pos.z - b.hz], mx = [b.pos.x + b.hx, b.h + ba, b.pos.z + b.hz], oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
      for (let i = 0; i < 3 && ok; i++) { if (Math.abs(dd[i]) < 1e-6) { if (oo[i] < mn[i] || oo[i] > mx[i]) ok = false; } else { let a = (mn[i] - oo[i]) / dd[i], c = (mx[i] - oo[i]) / dd[i]; if (a > c) { const s = a; a = c; c = s; } t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) ok = false; } }
      if (ok && t0 > 0 && t0 < best) { best = t0; hit = { b, dist: t0 }; }
    }
    for (const p of this.props) {
      if (!p.alive || p.cover) continue; const ox = o.x - p.x, oz = o.z - p.z, a = d.x * d.x + d.z * d.z; if (a < 1e-6) continue;
      const bb = ox * d.x + oz * d.z, c = ox * ox + oz * oz - p.r * p.r, disc = bb * bb - a * c; if (disc < 0) continue;
      const t = (-bb - Math.sqrt(disc)) / a; if (t <= 0 || t >= best) continue; const y = o.y + d.y * t; if (y < p.y0 || y > p.h) continue;
      best = t; hit = { prop: p, dist: t };
    }
    if (this.cover) { const c = coverRay(this, o, d, best); if (c) { best = c.t; hit = { prop: c.p, dist: c.t }; } }   // the cover kit's own boxes
    if (team < 0) for (const n of this.ores) { if (n.amount <= 0) continue; const t = sphere(n.pos.x, 1, n.pos.z, 2.1); if (t > 0 && t < best) { best = t; hit = { ore: n, dist: t }; } }
    return hit;
  }
  lookDir(out: THREE.Vector3) { const cp = Math.cos(this.pitch); return out.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp); }
  groundPoint(out: THREE.Vector3, max: number) { const d = this.lookDir(TMP), o = this.cam.position; if (d.y > -.02) return false; let t = -o.y / d.y; if (t > max) return false;
    // terrain (J): walk the look out to the first ground it meets, high ground included
    if (T.TER.ridges.length) { for (let s = 0; s < t; s += .5) { const x = o.x + d.x * s, z = o.z + d.z * s, gy = T.h(x, z); if (gy > 0 && o.y + d.y * s <= gy) { out.set(x, gy, z); return true; } } }
    out.copy(o).addScaledVector(d, t); out.y = 0; return true; }

  // ------------------------------------------------------------ possession
  bodyLayer(u: Unit, self: boolean) { setLayer(u.obj, self ? L_SELF : 0); u.ring.layers.set(L_FX); if (u.rig.flash) { if (self && fac(u.team) !== 0) u.rig.flash.visible = false; else setLayer(u.rig.flash, L_FX); } }
  possess(u: Unit, force = false) {
    if (!u.alive || (u === this.me && !force)) return; if (!force && this.jumpCd > 0) { sfx.deny(); return; }
    if (this.net) { if (u.pilot && u.pilot !== this.net.id) { sfx.deny(); this.feed('Signal', `${this.names[u.pilot] || 'Someone'} is already in that body.`, 'al'); return; } this.net.cmd('bd', u.id); u.pilot = this.net.id; this.possT = this.time; if (this.me && this.me !== u) this.me.pilot = 0; }
    const old = this.me; if (old && old.alive && old !== u && !force) kitSwap(this, pidOf(this, old));   // a quarter of the charged-move meter goes on a swap
    if (old && old.alive && old !== u) { this.bodyLayer(old, false); if (isWorker(old.kind)) { old.state = old.carrying > 0 ? 'toHQ' : 'idle'; old.site = null; if (old.rig.pack) old.rig.pack.visible = old.carrying > 0; } old.target = null; this.lastBody = old; if (isSoldier(old) && !this.net) this.dir.enlist(old); }
    this.me = u; this.bodyLayer(u, true); this.yaw = u.yaw; this.pitch = startPitch(u.kind); this.jumpCd = force ? 0 : 3; this.tool = 1; this.reloadT = 0; this.ads = 0; this.brace = false; this.recoil = 0; u.target = null; u.wind = 0; resetMove(this); resetGun(this); resetSide(this); resetSeat(this);
    this.ammo = unitRule(u.kind).gun ? unitRule(u.kind).gun.mag : 0; if (this.loot) lootPossess(this);
    if (u.site) { u.site.builder = null; u.site = null; } u.state = 'idle';
    // Ore a worker is carrying stays in its pack until it is walked to a base. Banking it on the jump let a player drill a pack full, hop out and
    // back in, and bank 15 ore every few seconds from a far seam (the hand-drilling exploit again). Online the replica cannot see the amount.
    if (this.net) u.carrying = 0; if (u.rig.pack) u.rig.pack.visible = u.carrying > 0; if (u.rig.flash) u.rig.flash.visible = false;
    drillSound(false, false);
    this.drawT = .32; this.vWind = 0; if (!force) { sfx.jump(); this.hud.feed(UNIT[u.kind].name, UNIT[u.kind].ack[Math.floor(Math.random() * UNIT[u.kind].ack.length)] || '...', 'in'); this.obj.jumped = true; this.pipe.flash = .35; }
    if (!this.seenKinds.has(u.kind) && !force) { this.seenKinds.add(u.kind); this.phase = 'card'; this.cardT = 1.15; this.hud.titleCard(u.kind, UNIT[u.kind].name, UNIT[u.kind].quip); sfx.card(); } else this.seenKinds.add(u.kind);
  }
  refreshTab() {
    const me = this.me!, list: Game['tabList'] = [], t = this.dir.squadTask(), F = factionRule(this.myTeam);
    const hot = this.mine().filter(u => u !== me && !u.pilot && this.time - u.lastHit < 4).sort((a, b) => b.lastHit - a.lastHit)[0];
    if (hot) list.push({ label: UNIT[hot.kind].name + ' under attack', task: 'Jump in and save them', unit: hot, hp: hot.hp / hot.maxHp, alert: true });
    // One line for each kind, in the order the faction lists them (TRAINS order when it gives none): the nearest body of that kind and what it is doing.
    const kinds = F.tab || ([...new Set(Object.values(TRAINS).flat())] as Kind[]).filter(k => UNIT[k].team === fac(this.myTeam));
    for (const k of kinds) { const all = this.mine(k), x = all.filter(u => u !== me && !u.pilot && u !== hot).sort((a, b) => a.pos.distanceTo(me.pos) - b.pos.distanceTo(me.pos))[0]; if (x) list.push({ label: `${UNIT[k].name} ×${all.length}${KIT[k] ? ' · ' + KIT[k].role : ''}`, task: unitRule(k).task?.(this, x) ?? F.task?.(this, x) ?? t, unit: x, hp: x.hp / x.maxHp, alert: false }); }
    if (this.lastBody && this.lastBody.alive && this.lastBody !== me && !list.some(e => e.unit === this.lastBody)) list.push({ label: 'Last body · ' + UNIT[this.lastBody.kind].name, task: 'Where you just were', unit: this.lastBody, hp: this.lastBody.hp / this.lastBody.maxHp, alert: false });
    this.tabList = list.slice(0, 5); if (this.tabSel >= this.tabList.length) this.tabSel = 0;
  }


  // ------------------------------------------------------------ frame
  update(dtReal: number) {
    this.pin();
    const P = this.pressed; dtReal = Math.min(dtReal, .1);
    this.pipe.time += dtReal;
    if (this.phase === 'card') { this.cardT -= dtReal; if (this.cardT <= 0) { this.phase = 'play'; this.hud.titleCard('', '', ''); } }
    if (this.phase === 'play') {
      // the 3-2-1 at the start of a person's match (src/flow.ts holdMatch): nothing ticks, the screen is drawn
      // The camera's flight in from the menu (introT) runs during the count (stage 15): it was held too, so the whole count was drawn from
      // where the menu's camera had stopped (in a test, near the ground at the middle of the map: a flat pale band over half the screen).
      // It stops just short of 0, since 0 means the intro was skipped, which ends the hold.
      if (holding(this, dtReal)) { this.introT = Math.max(1e-3, this.introT - dtReal); if (!this.noRender) this.render(dtReal); P.clear(); this.mdx = this.mdy = 0; this.wheel = 0; return; }
      this.cmd.update(dtReal, P);
      let tabNow = this.keys.has('Tab') && !!this.me?.alive && this.staticT <= 0 && !this.cmd.on;
      // Fixed keys: a tap of Tab is the last body; the wheel opens once Tab has been held for KIT_TAB seconds (src/keys.ts)
      if (fixedKeys() && !this.tab) { if (tabNow) { this.tabHeld += dtReal; if (this.tabHeld < KIT_TAB) tabNow = false; } else { if (this.tabHeld > 0 && this.tabHeld < KIT_TAB && this.lastBody?.alive && this.me?.alive && !this.cmd.on) this.possess(this.lastBody); this.tabHeld = 0; } } else if (!tabNow) this.tabHeld = 0;
      if (tabNow && !this.tab) { this.tabSel = 0; this.refreshTab(); sfx.open(); drillSound(false, false); }
      if (!tabNow && this.tab) { const e = this.tabList[this.tabSel]; if (e && e.unit.alive) this.possess(e.unit); }
      this.tab = tabNow;
      if (this.tab) { for (let i = 0; i < this.tabList.length; i++) if (P.has('Digit' + (i + 1))) { this.tabSel = i; sfx.tick(); } if (this.wheel) { this.tabSel = (this.tabSel + (this.wheel > 0 ? 1 : this.tabList.length - 1)) % Math.max(1, this.tabList.length); sfx.tick(); } }
      this.introT = Math.max(0, this.introT - dtReal);
      if (this.endT > 0) { this.endT -= dtReal; this.shake = Math.max(this.shake, .5 * this.endT / 2.4); if (this.endT <= 0) { this.end(this.endWon); P.clear(); return; } }
      const dt = this.net ? dtReal * this.net.speed /* lobby rules (K) */ : dtReal * (this.endT > 0 ? .22 : this.tab ? .25 : 1);   // a kill no longer slows the match: the kill freeze is for show only (src/hitfx.ts FREEZE)
      this.time += dt; if (this.me) { if (this.cmd.on) this.tally.aboveT += dt; else this.tally.bodyT += dt; } this.safeT = Math.max(0, this.safeT - dt); this.jumpCd = Math.max(0, this.jumpCd - dtReal);
      if (!this.net && this.fair && OVERTIME.limit > 0 && this.time >= OVERTIME.limit && this.endT <= 0 && this.phase === 'play') this.pointsWin();
      if (!this.net && !this.otSaid && this.overtime() > 0) { this.otSaid = true; this.feed('Signal', `Overtime. From here every building takes ${Math.round(OVERTIME.perMin * 100)}% more damage for each minute that passes, and every tower does that much less.`, 'al'); }
      // the call-out wheel (stage 13, src/flow.ts): held, the mouse picks a line instead of turning the view
      if (this.me && !this.evq) { wheelInput(this, this.keys.has('Digit5') && this.me.alive && this.staticT <= 0 && !this.cmd.on && !this.tab, this.mdx, this.mdy, dtReal); if (wheelOf(this).open) this.mdx = this.mdy = 0; }
      // the body lost: the death card's "Swap to" pick is taken at once with the use key or Space (stage 13), else the nearest comes when the static clears
      if (this.staticT > 0) { const pick = this.me && !this.cmd.on ? swapInput(this, P, useId()) : null; if (pick) { this.staticT = 0; this.jumpCd = 0; this.safeT = Math.max(this.safeT, DRIVE.safe); this.possess(pick, true); sfx.jump(); this.pipe.flash = .4; } else if (this.me && !this.me.alive && !this.cmd.on && (P.has('Space') || P.has(useId()))) { this.staticT = 0; this.respawn(); /* the death view skipped with nobody to swap to: the nearest body now */ } else { this.staticT -= dtReal; if (this.staticT <= 0) this.respawn(); } }
      else if (this.me?.alive && !this.tab && !this.cmd.on) this.updatePlayer(dt, P);
      // Who is leading from the ground this tick: this screen's own body offline, every driven body on a server.
      { const L = this.leads; L.length = 0; const me = this.me; if (LEAD.dmg !== 1 || LEAD.guard !== 1) { if (me && me.alive && !this.net && !this.cmd.on && this.staticT <= 0 && this.human[me.team]) L.push(me); for (const u of this.units) if (u.alive && u.pilot && !u.aloft && u !== me) L.push(u); } }
      // Each faction's own per-frame systems (the Gloam's Bloom and Buds), for every faction in the match at either end.
      for (const f of new Set([fac(SIDE.home), fac(SIDE.out), ...MATCH.teams.map(fac)])) factionRule(f).fx?.(this, dt);
      if (this.loot) lootTick(this, dt);
      if (this.net) { netTick(this, dt); this.intel.update(dt); this.poseUnits(dt); this.updateProjs(dt); this.updateChunks(dt); this.updateWrecks(dt); this.updateFx(dt); } else {
      if (this.mission && this.endT <= 0) { this.mission.tick?.(this, this.ms, dt); if (this.ms.lose) { this.endT = 2.4; this.endWon = false; this.pipe.flash = 1; } else if (this.mission.objectives.every(o => o.done(this))) { this.endT = 2.4; this.endWon = true; this.pipe.flash = 1; } }
      this.updateUnits(dt); this.updateBuildings(dt); this.updateProjs(dt); this.updateChunks(dt); this.updateWrecks(dt); this.dir.update(dt); this.intel.update(dt); tickOpening(this); if (this.cover) tickCover(this); tickContest(this, dt); flowTick(this);
      this.updateFx(dt); }
    } else if (this.phase === 'cut') { const dt = Math.min(dtReal, .05); this.time += dt; if (this.cutSim) { this.updateUnits(dt); this.updateBuildings(dt); this.updateProjs(dt); this.updateChunks(dt); this.updateWrecks(dt); } this.updateFx(dt); }
    else { const live = !!this.net && (this.phase === 'paused' || this.phase === 'card'); /* an online match does not stop for a pause screen or a title card */ if (live) { netTick(this, dtReal); this.poseUnits(dtReal); this.updateProjs(dtReal); this.updateChunks(dtReal); this.updateWrecks(dtReal); } this.updateFx(this.phase === 'menu' || live ? dtReal : 0); }
    const t = this.pipe.time; for (const f of this.anim) f(t);
    this.shake = Math.max(0, this.shake - dtReal * 2.5); this.pipe.flash = Math.max(0, this.pipe.flash - dtReal * 2.6);
    this.units = this.units.filter(u => u.alive); this.buildings = this.buildings.filter(b => b.alive);
    if (!this.noRender) this.render(dtReal);
    P.clear(); this.mdx = this.mdy = 0; this.wheel = 0;
  }
  updateFx(dt: number) {
    if (dt <= 0) return;
    this.dustT -= dt; if (this.dustT <= 0 && this.me) { this.dustT = .35; const f = this.puffs.find(x => x.t <= 0), c = this.phase === 'menu' ? TMP2.set(0, 0, 0) : this.me.pos; if (f) { f.m.material = M.dust; f.m.position.set(c.x + R(-34, 20), R(.1, .5), c.z + R(-28, 28)); f.v.set(R(2.5, 4.5), R(.05, .25), R(.6, 1.6)); f.s = R(.07, .16); f.life = f.t = R(1.2, 2); f.m.visible = true; f.m.scale.setScalar(.01); } }
    for (const tr of this.tracers) if (tr.t > 0) { tr.t -= dt; if (tr.t <= 0) tr.m.visible = false; }
    for (const f of this.puffs) if (f.t > 0) { f.t -= dt; const k = 1 - f.t / f.life; f.m.position.addScaledVector(f.v, dt * 2.2); const s = f.s * (.4 + k) * (1 - k * k); f.m.scale.set(s, s, s); if (f.t <= 0) f.m.visible = false; }
    for (const f of this.bits) if (f.t > 0) { f.t -= dt; f.v.y -= 22 * dt; f.m.position.addScaledVector(f.v, dt); f.m.rotation.x += f.spin * dt; f.m.rotation.z += f.spin * .7 * dt; if (f.m.position.y < .08) { f.m.position.y = .08; f.v.y *= -.35; f.v.x *= .5; f.v.z *= .5; f.spin *= .4; } if (f.t < .3) f.m.scale.multiplyScalar(Math.max(0, 1 - dt * 6)); if (f.t <= 0) f.m.visible = false; }
    for (const s of this.scorch) if (s.t > 0) { s.t -= dt; if (s.t < 4) { const k = Math.max(.001, s.t / 4) * s.s; s.m.scale.set(k, k, 1); } if (s.t <= 0) s.m.visible = false; }
    for (const b of this.bursts) if (b.t > 0) { b.t -= dt; const k = 1 - Math.max(0, b.t) / .2; b.g.scale.setScalar(b.s * (.5 + .8 * Math.sqrt(k))); b.g.quaternion.copy(this.cam.quaternion); b.g.rotateZ(b.rot); if (b.t <= 0) b.g.visible = false; }
    for (const b of this.bubbles) if (b.t > 0) { b.t -= dt; if (b.u) b.m.position.set(b.u.pos.x, UNIT[b.u.kind].bodyY, b.u.pos.z); if (b.t <= 0) b.m.visible = false; }
    for (const w of this.warns) if (w.t > 0) { w.t -= dt; const k = 1 - w.t / w.life, s = w.r * 2 * (.3 + .7 * k); w.m.scale.set(s, s, 1); if (w.t <= 0) w.m.visible = false; }
    this.fx.update(dt);
  }

  /** How much ore a driven Rigger's pack holds before it has to be walked to the Headframe. */
  packCap(team: number) { const up = this.upOf(team), f = fac(team); return (f === 0 && up.buckets) || (f === 2 && up.ggut) ? 21 : 15; }
  /** Puts a driven Rigger's pack on the books. Online the server does this and the replica only empties its own pack. */
  bank(u: Unit) {
    const n = u.carrying; u.carrying = 0; if (u.rig.pack) u.rig.pack.visible = false; if (n <= 0) return;
    if (!this.net) { this.purse[u.team] += n * this.oreK(u.team); if (!atHome(u.team)) this.stats.minedV += n; else this.stats.mined += n; this.stats.bySide[u.team] = (this.stats.bySide[u.team] || 0) + n; if (u.pilot && this.score[u.pilot]) this.score[u.pilot][1] += n; flowOre(this, u, n); }
    if (u === this.me) { sfx.bank(); this.hud.damage(V3(u.pos.x, 2.2, u.pos.z), `+${n} banked`, 'ore'); }
  }
  /** What this side has found of the map. */
  fog!: Fog;
  safeT = 0;
  /** The player's own part in this match, for the end screen and the records (src/career.ts). */
  tally = newTally();
  /** The rich seam open now, if any, and the contest's own clock (src/contest.ts). A client is told the first by the host. */
  seam: { x: number; z: number } | null = null; contest = newContest();
  /** What the opening has handed each side so far (src/opening.ts): bit 1 the free fighter, bit 2 the scout. */
  opened: Record<number, number> = {};
  respawn() {
    const me = this.me!; let best: Unit | null = null, bd = 1e9; for (const u of this.mine()) { if (this.net && u.pilot && u.pilot !== this.net.id) continue; const d = u.pos.distanceTo(me.pos) + (isFighter(u) ? 0 : 25) + (u.hp + u.shield < (u.maxHp + u.maxShield) * DRIVE.hurt ? DRIVE.far : 0); if (d < bd) { bd = d; best = u; } }
    const F = FACTION[this.myTeam];
    if (!best && this.net) { if (this.ownB(F.hq, false, this.myTeam).length) { this.net.cmd('rs'); this.staticT = 1.2; } return; }
    if (!best && this.ownB(F.hq, false, this.myTeam).length) { best = this.spawn(F.worker, this.myTeam, ...this.hqSpot(this.myTeam)); this.safeT = 4; this.feed(F.voice, fac(this.myTeam) === 2 ? 'A fresh Grazer, wet from the Bud. Mind it.' : fac(this.myTeam) ? 'A fresh voice for you. Mind this one.' : 'Found you a fresh Rigger. Try to keep this one.', ''); }
    if (best) { this.jumpCd = 0; this.safeT = Math.max(this.safeT, DRIVE.safe); this.possess(best, true); sfx.jump(); this.pipe.flash = .4; } else if (this.endT <= 0) this.end(false);
  }

  // ------------------------------------------------------------ the player
  updatePlayer(dt: number, P: Set<string>) {
    const me = this.me!, K = this.keys, gun = heldGun(this), found = this.loot ? heldItem(this) : null;
    // A job that locks weapons: the trigger, the grenade or ability key and the ability wheel do nothing. Walking and dashing still work.
    if (this.story?.noFire && !isWorker(me.kind)) { if (this.lmb && P.has('Mouse0')) this.feed(fac(this.myTeam) ? FACTION[this.myTeam].voice : 'Quartermaster', 'Weapons are locked for this job. Walk.', 'al'); this.lmb = false; P.delete('Mouse0'); P.delete('KeyC'); K.delete('KeyC'); }
    // a driven Veyl or Gloam fighter whose right mouse focuses or braces (src/sides/table.ts) aims like a gun; one whose right mouse lunges or pounces does not
    const arm = !isWorker(me.kind) && !(found && found.kind === 'gun') && KINDS[me.kind] ? STYLE[KINDS[me.kind].style] : null;
    kitEarly(this, P, dt);   // Fixed keys: Left Alt for a body whose movement is not the dash, a flier's boost (src/kitplay.ts)
    const kr = fixedKeys() ? KIT[me.kind] : null, peer = !!kr?.second.kit && NEW[kr.second.kit].verb === 'look';   // a body with nothing on right mouse looks further with it
    const aiming = (!!gun || peer || (!!arm && (arm.rmb === 'focus' || arm.rmb === 'brace'))) && this.rmb && this.reloadT <= 0; this.brace = !!unitRule(me.kind).brace && aiming && !found;
    adsStep(this, aiming, dt);   // the gun comes up at its own pace (src/gunplay.ts)
    // Aimed, a count of mouse movement turns by aimedK less (src/options.ts): the same share of the screen per centimetre as unaimed, times the Aimed sensitivity option.
    const hipV = vfov(this.fovH + fovAdd(me.kind)), zoomV = heldZoom(this) >= 0 ? heldZoom(this) : unitRule(me.kind).shot?.zoom ?? 6, sens = MOUSE_RAD * this.sens * (1 + (aimedK(hipV, hipV - zoomV, this.adsSens) - 1) * this.ads);
    { const p0 = this.pitch, y0 = this.yaw; this.yaw -= turnCap(this, this.mdx * sens, dt) /* a heavy seat turns slowly (src/seats.ts) */; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - this.mdy * sens * OPT.vmul * (OPT.invY ? -1 : 1))); aimInput(this, this.pitch - p0, this.yaw - y0); }
    this.swayX += (-this.mdx * .0006 - this.swayX) * Math.min(1, dt * 10); this.swayY += (this.mdy * .0006 - this.swayY) * Math.min(1, dt * 10);
    let fx = 0, fz = 0; if (K.has('KeyW')) fz += 1; if (K.has('KeyS')) fz -= 1; if (K.has('KeyD')) fx += 1; if (K.has('KeyA')) fx -= 1;
    const sprint = K.has('ShiftLeft') && fz > 0 && !aiming; me.moving = false; if (sprint && this.reloadT > 0) this.cancelReload();
    // on foot: speed that builds and dies away, jump, crouch, slide and climb (src/moveplay.ts); a flier moves as it always has
    if (!me.air) moveBody(this, me, fx, fz, sprint, aiming, P, K, dt); else flyMove(this, me, fx, fz, sprint, aiming, dt);   /* a flier keeps some way on, up to the same top speed (src/seats.ts) */
    if (me.hp < me.maxHp && this.time - me.lastHit > 6) me.hp = Math.min(me.maxHp, me.hp + me.maxHp * .05 * dt);
    if (this.kick > 0) { const r = Math.min(this.kick, dt * (.05 + this.kick * 4)); this.kick -= r; this.pitch -= r; }
    if (me.moving) { const ph = Math.floor(this.bob / Math.PI); if (ph !== this.stepPhase) { this.stepPhase = ph; const stepK = unitRule(me.kind).step ?? 1; if (!me.air) ownStep(this, me, this.crouchK > .5 ? 2 : sprint ? 1 : 0);   /* the side's own steps (src/feel.ts) */ if (stepK > 1) this.shake = Math.max(this.shake, .22); if (sprint) this.puff(TMP.set(me.pos.x, .1, me.pos.z), 1, .35, M.dust, .3, .6); } }
    this.hopCd = Math.max(0, this.hopCd - dt);
    if (me.air) flyKeys(this, me, K, dt);
    else if (P.has('AltLeft') && this.hopCd <= 0 && !this.brace) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), l = Math.hypot(fx, fz); let dx = s, dz = c; if (l) { dx = (s * fz - c * fx) / l; dz = (c * fz + s * fx) / l; } this.hopX = dx; this.hopZ = dz; this.hopT = .17; this.hopCd = 1.4; sfx.dash(.8); this.puff(TMP.set(me.pos.x, .15, me.pos.z), 3, .5, M.dust, .3, 1); }
    if (this.hopT > 0) { this.hopT -= dt; const v = (unitRule(me.kind).hop ?? 19) * dt; me.pos.x += this.hopX * v; me.pos.z += this.hopZ * v; me.moving = true; this.collide(me, me.pos.x, me.pos.z); }
    me.yaw = this.yaw; me.pitch = this.pitch;
    if (this.net && me.carrying > 0) { const hq = this.nearHQ(me.pos.x, me.pos.z, me.team); if (hq && this.distToBox(hq, me.pos.x, me.pos.z) < 2.6) this.bank(me); }
    this.bloom = Math.max(0, this.bloom - dt * (this.fireCd > -.12 ? .25 : 3.2)); this.salvoCd = Math.max(0, this.salvoCd - dt);
    aimTick(this, dt); this.fireCd -= dt; this.recoil = Math.max(0, this.recoil - dt * 6); this.nadeCd = Math.max(0, this.nadeCd - dt); this.bashCd = Math.max(0, this.bashCd - dt); this.bashT = Math.max(0, this.bashT - dt);
    const eye = V3(me.pos.x, eyeOf(this, me) /* crouch and jump */ + (me.alt || 0) + me.pos.y /* terrain (J) */, me.pos.z), dir = this.lookDir(V3());
    this.prompt = '';
    if (P.has('KeyB')) flowPing(this, eye, dir);   // a ping: what is under the crosshair, for the side (stage 13, src/flow.ts)
    if (!fixedKeys() && P.has('KeyQ') && this.lastBody?.alive) { this.possess(this.lastBody); return; }   // Fixed keys: Q is the charged move, the last body a tap of Tab
    const look = this.ray(eye, dir, 70, -1, me);
    if (look?.unit && look.unit.team === this.myTeam && look.unit.pilot) this.prompt = `${this.names[look.unit.pilot] || 'A crewmate'} is driving this one`; else if (look?.unit && look.unit.team === this.myTeam) { const bw = fixedKeys() && useWins(this, me, eye, dir); this.prompt = bw ? '' : `<b>F</b> Swap into ${UNIT[look.unit.kind].name}`; if (P.has('KeyF') && !bw) { this.possess(look.unit); return; } }   // Fixed keys: F is also the use key, and a pick-up or the rack in reach comes first
    this.dir.playerOrders(P, eye, dir, look ? look.dist : -1);
    // production buildings
    const side = me.team, voice = FACTION[side].voice, lb = look?.b && look.b.team === side && look.b.built && look.dist < 10 ? look.b : null;
    const lootUi = lootInput(this, P, eye, dir);   // a gun on the ground, the found-gun slots and the rack at the barracks (src/loot/input.ts)
    if (!lootUi && lb && (TRAINS[lb.kind] || UPGRADES.some(u => u.at === lb.kind && (u.team || 0) === fac(side)))) {
      this.prompt = this.shopAt(lb, P);
    }
    { const rh = rackHint(this); if (rh) this.prompt = this.prompt ? this.prompt + '<br>' + rh : rh; }
    if (!this.prompt && look?.prop && !isWorker(me.kind) && look.dist < 60) { const q = look.prop.owner || look.prop; if (q.hp < q.maxHp) this.prompt = `${q.name} damaged <i>· ${Math.min(99, Math.ceil(q.hp / q.maxHp * 100))}% left</i>`; }   // a damaged prop under the crosshair: said in words and drawn plain, not in a key box (<b>), so it never reads as a key to press
    kitKeys(this, P, this.keys, eye, dir, look);   // the charged move's key; Fixed keys: the C and E slots, the radial, the movement hand-over (src/kitplay.ts)
    if (isWorker(me.kind)) this.updateRigger(dt, P, eye, dir, look);
    else if (found && found.kind === 'gun') driveFound(this, dt, P, eye, dir, look, found);
    else if (arm) {
      // the Veyl or Gloam weapon (src/sides/drive.ts), then the kind's own drive for its other keys, with the mouse buttons kept from it
      const P2 = sideDrive(this, dt, P, eye, dir, look), l = this.lmb, r = this.rmb; this.lmb = false; if (arm.rmb !== 'charge') this.rmb = false;
      try { (unitRule(me.kind).drive || factionRule(me.team).drive || DEFAULTS.drive)?.(this, dt, P2, eye, dir, look, gun || null); } finally { this.lmb = l; this.rmb = r; }
    }
    else { const before = this.fireCd; (unitRule(me.kind).drive || factionRule(me.team).drive || DEFAULTS.drive)?.(this, dt, P, eye, dir, look, gun || null); if (found) lootRate(this, before); }
  }
  /** Does this building train anything or sell research? */
  sells(b: Building) { return !!(TRAINS[b.kind] || UPGRADES.some(u => u.at === b.kind && (u.team || 0) === fac(b.team))); }
  /** What a production building has for sale, as the lines of a prompt. The keys E, T, Y and U buy: units first, then research not yet bought.
   *  First person calls this for the building being looked at. */
  shopAt(lb: Building, P: Set<string>): string {
    const side = lb.team, voice = FACTION[side].voice;
    // One key per thing on offer: units first, then the research this building sells that has not been bought.
    const keys = (useId() === 'KeyF' ? 'F' : 'E') + 'TYU', rows: string[] = [], notes: string[] = []; let i = 0;
    for (const k of TRAINS[lb.kind] || []) {
      const nb = UNIT_NEEDS[k], gate = this.gated(side, k) || bldRule(lb.kind).trains?.(this, lb, k) || '', ok = (!nb || this.ownB(nb, true, side).length > 0) && !gate, key = keys[i++], two = !!unitRule(k).pair;
      if (ok) rows.push(`<b>${key}</b> ${UNIT[k].name}${two ? ' ×2' : ''} · ${UNIT[k].cost * (two ? 2 : 1)}`); else if (gate) { if (!notes.some(n => n.includes(gate))) notes.push(`<i>${UNIT[k].name} needs ${gate}</i>`); } else if (!notes.some(n => n.includes(BLD[nb!].name))) notes.push(`<i>${BLD[nb!].name} unlocks ${(TRAINS[lb.kind] || []).filter(x => UNIT_NEEDS[x] === nb).map(x => UNIT[x].name).join(' and ')}</i>`);
      if (P.has('Key' + key)) { if (ok || gate) this.train(lb, k, true); else { sfx.deny(); this.feed(voice, `${UNIT[k].name} needs ${/^[AEIOU]/.test(BLD[nb!].name) ? 'an' : 'a'} ${BLD[nb!].name} first.`, 'al'); } }
    }
    const sold = UPGRADES.filter(u => u.at === lb.kind && (u.team || 0) === fac(side)), open = sold.filter(u => !this.upOf(side)[u.key]);
    for (const u of open) {
      if (u.needs && !this.upOf(side)[u.needs]) { notes.push(`<i>${u.name} needs ${UPGRADES.find(x => x.key === u.needs)!.name}</i>`); continue; }
      if (i >= keys.length) break; const key = keys[i++]; rows.push(`<b>${key}</b> ${u.name} · ${u.cost} <i>${u.blurb}</i>`); if (P.has('Key' + key)) this.buyUpgrade(u.key, this.myTeam, true);
    }
    for (const a of bldRule(lb.kind).actions?.(this, lb) || []) { const why = a.ok?.(this, lb) || ''; if (why) { notes.push(`<i>${a.name}: ${why}</i>`); continue; } rows.push(`<b>${a.hotkey}</b> ${a.name}${a.cost ? ' · ' + a.cost[0] + (a.cost[1] ? ' / ' + a.cost[1] + ' Flux' : '') : ''}${a.blurb ? ` <i>${a.blurb}</i>` : ''}`); if (P.has('Key' + a.hotkey)) this.buildingAction(lb, a.key, true); }
    { const why = this.silent(lb); if (why) notes.unshift(`<i>${why}</i>`); }
    if (sold.length && !open.length) notes.push(fac(side) === 2 ? 'Everything here has grown in' : fac(side) ? 'Every song here is learned' : 'All research here is bought');
    const all = rows.concat(notes.slice(0, 2)); const note = bldRule(lb.kind).note; if (note) all.push(note(lb)); else if (lb.queue.length) all.push(`${lb.queue.length} queued`);
    return all.join(all.length > 2 ? '<br>' : ' &nbsp; ');
  }
  train(b: Building, k: Kind, manual = false) {
    const st = UNIT[k];
    const pp = this.paper(b.team); if (pp && !isWorker(k) && !pp.units.includes(k)) { if (manual) { sfx.deny(); this.feed(FACTION[b.team].voice, fac(b.team) ? `No ${st.name}s on this job. Later.` : `No ${st.name}s on this job's paperwork. Later.`, 'al'); } return false; }
    if (this.net) { this.net.cmd('tn', b.id, k); sfx.queue(); return true; }
    const t = b.team, v = FACTION[t].voice, n = unitRule(k).pair ? 2 : 1, bud = !!bldRule(b.kind).buds && !unitRule(k).noBud;
    { const why = bldRule(b.kind).trains?.(this, b, k) || this.silent(b); if (why) { if (manual) { sfx.deny(); this.feed(v, why, 'al', t); } return false; } }
    { const lim = unitRule(k).limit; if (lim !== undefined && this.own(k, t).length + this.buildings.reduce((n, x) => n + (x.alive && x.team === t ? x.queue.filter(q => q.kind === k).length : 0), 0) + n > lim) { if (manual) { sfx.deny(); this.feed(v, lim === 1 ? `Only one ${st.name} at a time.` : `No more than ${lim} ${st.name}s at a time.`, 'al', t); } return false; } }
    { const need = this.gated(t, k); if (need) { if (manual) { sfx.deny(); this.feed(v, `${st.name} needs ${/^[AEIOU]/.test(need) ? 'an' : 'a'} ${need} first.`, 'al', t); } return false; } }
    if (bud && !(b.buds! > 0)) { if (manual) { sfx.deny(); this.feed(v, 'No Bud is ripe on this Cap. Give it a moment, or grow another Mother Cap.', 'al', t); } return false; }
    const price = costOf(k); if (!canPay(this, t, price, n)) { if (manual) { sfx.deny(); this.feed(v, this.cash(t) < price[0] * n ? (fac(t) === 2 ? 'The Overgrowth is hungry. Send the Grazers to chew.' : fac(t) ? 'The Chorus is out of ore. Send the Tenders to the seams.' : 'Can\'t. We\'re broke. Go hit a rock.') : `Short of ${shortOf(this, t, price, n)}. Tap a vent.`, 'al', t); } return false; }
    if (this.supplyUsed(t) + st.supply * n > this.supplyCap(t)) { if (manual) { sfx.deny(); this.feed(v, fac(t) === 2 ? 'No room to grow. Root a Spore Sac first.' : fac(t) ? 'No room in the song. Grow a Hush Well first.' : 'No beds. Build a Depot first.', 'al', t); } return false; }
    if (!bud && b.queue.filter(q => !bldRule(b.kind).buds || unitRule(q.kind).noBud).length >= 5) { if (manual) sfx.deny(); return false; }
    if (bud) b.buds!--; pay(this, t, price, n); for (let i = 0; i < n; i++) b.queue.push({ kind: k, t: st.time }); if (manual) sfx.queue(); return true;
  }
  buyUpgrade(key: UpKey, team = this.myTeam, manual = false) {
    const u = UPGRADES.find(x => x.key === key)!; if (this.upOf(team)[key] || (u.team || 0) !== fac(team)) return false;
    if (this.net) { this.net.cmd('up', key); return true; }
    const t = team, v = FACTION[t].voice;
    if (!this.ownB(u.at, true, t).some(b => this.rate(b) > 0) || (u.needs && !this.upOf(t)[u.needs])) { if (manual) { sfx.deny(); const at = this.ownB(u.at, true, t)[0]; if (at && !this.rate(at)) this.feed(v, this.silent(at), 'al', t); } return false; }
    { const need = this.gated(t, key); if (need) { if (manual) { sfx.deny(); this.feed(v, `${u.name} needs ${/^[AEIOU]/.test(need) ? 'an' : 'a'} ${need} first.`, 'al', t); } return false; } }
    if (!canPay(this, t, costOf(key))) { if (manual) { sfx.deny(); this.feed(v, `${u.name} is ${u.cost} ore${u.flux ? ` and ${u.flux} Flux` : ''}. ${fac(t) === 2 ? 'Chew some more.' : fac(t) ? 'Hum some more.' : 'Keep digging.'}`, 'al', t); } return false; }
    pay(this, t, costOf(key)); this.upOf(t)[key] = true; if (t === this.myTeam) sfx.built();
    // An armour level (percent mode) thickens every body the side already has, by that level's share.
    const plate = u.line === 'arm' && u.lvl && LEVELS.mode === 'percent' ? u.pct ?? LEVELS.pct[u.lvl - 1] : 0; if (key === 'gbloom') this.carpet.deepen(t); if (plate) for (const x of this.own(undefined, t)) { if (!inCat(u.cat, catOf(x.kind))) continue; x.maxHp *= plate; x.hp *= plate; if (fac(t)) { x.maxShield *= plate; x.shield *= plate; } } factionRule(t).bought?.(this, t, key);
    this.feed(v, u.say, '', t); return true;
  }
  canPlace(k: BKind, x: number, z: number, rot: boolean, team = 0) {
    const st = BLD[k], hx = rot ? st.hz : st.hx, hz = rot ? st.hx : st.hz, hq = FACTION[team].hq;
    // A new base (Headframe or Choir Stone) can go on any open ground short of the enemy; everything else stays near one of your own.
    // Nothing can be staked out on the far side of the edge of the world, where bodies cannot walk up to it and hit it.
    const [mx, mz] = MAP.mid!, fromMid = Math.hypot(x - mx, z - mz); if (fromMid + Math.max(hx, hz) > MAP.rad! * .99) return false;
    // And nothing goes up on the enemy's doorstep. A new base always needed 45 m of clear ground from the enemy; the buildings round it
    // did not, so a Headframe 45 m out could put a Watchpost, Thorn Spire or Stinger Stalk right beside the enemy's ore line.
    const far = bldRule(k).far, gap = far ? 12 : 45;
    for (const b of this.buildings) if (b.alive && b.team !== team && Math.hypot(b.pos.x - x, b.pos.z - z) < gap) return false;
    if (k === hq) { if (fromMid > MAP.rad! * .95) return false; }
    else if (far) { /* placeOK decides */ }
    else if ((team || Math.hypot(x, z) > 80) && !this.buildings.some(b => b.alive && b.team === team && b.built && this.isHQ(b) && Math.hypot(b.pos.x - x, b.pos.z - z) < 42)) return false;
    for (const b of this.buildings) if (b.alive && Math.abs(x - b.pos.x) < hx + b.hx + 1.6 && Math.abs(z - b.pos.z) < hz + b.hz + 1.6) return false;
    for (const o of this.ores) if (o.amount > 0 && Math.abs(x - o.pos.x) < hx + 2.4 && Math.abs(z - o.pos.z) < hz + 2.4) return false;
    for (const s of this.spires) if (Math.abs(x - s.x) < hx + s.r && Math.abs(z - s.z) < hz + s.r) return false;
    if (this.cover && coverOnSite(this, x, z, hx, hz)) return false;   // not on a piece of cover (src/cover.ts)
    if (!T.flat(x, z, hx + .6, hz + .6, true)) return false;   // terrain (J): on one level, off the ramps (the vents are checked below)
    // A tap goes square on a vent nobody has tapped; nothing else may cover a vent.
    if (bldRule(k).tap) { const v = ventAt(this, x, z, 1.01); if (!v || (v.tap && v.tap.alive)) return false; }
    else for (const v of this.vents) if (!(v.tap && v.tap.alive) && Math.abs(x - v.pos.x) < hx + ventRoom() && Math.abs(z - v.pos.z) < hz + ventRoom()) return false;   // room for a tap's footprint round an open vent (stream L: a far-end Depot and Assay Office left no room for the Pump Jack)
    if (fac(team) === 2 && !onBloom(this, k as GBKind, x, z, team)) return false;
    const why = factionRule(team).placeOK?.(this, k, x, z, team); if (why) { this.placeWhy = why; return false; }
    return true;
  }
  /** Why the last canPlace refused, when a faction's placeOK said (for the feed line). */
  placeWhy = '';
  place(k: BKind, x: number, z: number, rot: boolean, team = 0, by: Unit | null = this.me) { if (this.net) { this.net.cmd('pl', k, x, z, rot ? 1 : 0); sfx.place(); this.puff(TMP.set(x, .3, z), 5, 1.2, M.dust, .5, 2); return null; }
    // A Gloam building is a Grazer that put down roots. No Grazer to spare, no building.
    let root: Unit | null = null; if (fac(team) === 2 && !bldRule(k).free) { root = rootGrazer(this, x, z, by && by.team === team ? by : null, team); if (!root) return null; }
    pay(this, team, costOf(k)); const b = this.addBuilding(k, team, x, z, false, rot); { const vt = bldRule(k).tap ? ventAt(this, x, z) : null; if (vt) vt.tap = b; } if (root) consume(this, root); sfx.place(); this.puff(TMP.set(x, .3, z), 5, 1.2, fac(team) ? M.violet : M.dust, .5, 2); return b; }

  weldAcc = 0;
  /** First person as a worker: a Rigger's drill, or a Tender's hum. Both mine, build, mend and kick. */
  updateRigger(dt: number, P: Set<string>, eye: THREE.Vector3, dir: THREE.Vector3, look: Hit | null) {
    const me = this.me!, side = me.team, foe = foeOf(side), veyl = fac(side) === 1, gl = fac(side) === 2, list = FACTION[side].builds, voice = FACTION[side].voice, home = BLD[FACTION[side].hq].name, cash = this.cash(side);
    if (P.has('Digit1')) { this.tool = 1; sfx.tick(); }
    if (P.has('Digit2')) { if (this.tool === 2) this.buildSel = (this.buildSel + 1) % list.length; this.tool = 2; sfx.tick(); }
    if (this.buildSel >= list.length) this.buildSel = 0;
    if (this.tool === 2 && this.wheel) { this.buildSel = (this.buildSel + (this.wheel > 0 ? 1 : list.length - 1)) % list.length; sfx.tick(); }
    if (this.tool === 2 && P.has('KeyR')) { this.buildRot = !this.buildRot; sfx.tick(); }
    if (this.tool === 2 && P.has('Mouse2')) { this.tool = 1; sfx.close(); }
    else if (this.tool === 1 && P.has('Mouse2') && this.bashCd <= 0) {
      // Right click: the drill kicks like a jackhammer (a Tender throws one sharp note). Short reach, big shove, and it cracks scenery.
      this.bashCd = 1.1; this.bashT = .25; this.recoil = 1; this.jaw = 1; this.shake = Math.max(this.shake, .4); veyl ? sfx.zap(1) : gl ? sfx.slash(1) : sfx.clang(); sfx.dash(.6); let any = false;
      for (const u of this.units) { if (!u.alive || !isFoe(u.team, side)) continue; const dx = u.pos.x - me.pos.x, dz = u.pos.z - me.pos.z, d = Math.hypot(dx, dz); if (d > 3.2 + UNIT[u.kind].rad || (dx * dir.x + dz * dir.z) / (d || 1) < .45) continue; this.damage(u, 22, me); any = true; }
      if (look?.prop && look.dist < 3.6) { this.damageProp(look.prop, 60, me, V3().copy(eye).addScaledVector(dir, look.dist)); any = true; } else if (look?.b && isFoe(look.b.team, side) && look.dist < 3.6) { this.damage(look.b, 40, me); any = true; }
      if (any) { this.hud.hitmark(false); sfx.hit(); this.hud.damage(V3().copy(eye).addScaledVector(dir, 2), gl ? 'CHOMP!' : veyl ? 'TWANG!' : 'CLONK!', 'ko'); }
    }
    let biting = false; const drilling = this.tool === 1 && this.lmb;
    if (this.tool === 2) {
      const k = list[this.buildSel], g = this.placePos;
      if (!this.groundPoint(g, 26)) g.set(me.pos.x + Math.sin(this.yaw) * 12, 0, me.pos.z + Math.cos(this.yaw) * 12);
      g.x = Math.round(g.x); g.z = Math.round(g.z); if (bldRule(k).tap) { const v = ventAt(this, g.x, g.z, 4); if (v) { g.x = v.pos.x; g.z = v.pos.z; } } { const sp = bldRule(k).spot?.(this, side, g.x, g.z); if (sp) { g.x = sp[0]; g.z = sp[1]; } }
      this.placeOK = this.unlocked(k, side) && this.canPlace(k, g.x, g.z, this.buildRot, side) && canPay(this, side, costOf(k)) && Math.hypot(g.x - me.pos.x, g.z - me.pos.z) > Math.max(BLD[k].hx, BLD[k].hz) + 1;
      if (gl && !spareGrazers(this)) this.prompt = 'No spare Grazer: <b>you</b> will root into this one';
      if (P.has('Mouse0')) { if (this.placeOK) { this.place(k, g.x, g.z, this.buildRot, side); this.tool = 1; this.obj.built = true; this.feed(voice, gl ? `${BLD[k].name} rooted. A Grazer gave itself to it, and it grows by itself.` : veyl ? `${BLD[k].name} seeded. Hold click on it to sing it up faster.` : `${BLD[k].name} staked out. Hold the drill on it to speed things up.`, ''); } else { sfx.deny(); if (!this.unlocked(k, side)) this.feed(voice, this.missing(k, side).length ? `${BLD[k].name} needs a finished ${this.missing(k, side).map(n => BLD[n].name).join(' and ')} first.` : `No ${BLD[k].name} on this job's paperwork. Later.`, 'al'); else if (!canPay(this, side, costOf(k))) this.feed(voice, `A ${BLD[k].name} is ${BLD[k].cost} ore${BLD[k].flux ? ` and ${BLD[k].flux} Flux` : ''}. We are short of ${shortOf(this, side, costOf(k))}.`, 'al'); else if (bldRule(k).tap) this.feed(voice, `A ${BLD[k].name} goes square on an untapped vent.`, 'al'); } }
    } else if (drilling) {
      this.mineT -= dt;
      if (look && look.dist < 4.2) {
        const at = V3().copy(eye).addScaledVector(dir, look.dist - .15), up = this.upOf(me.team), quick = gl ? up.gtongue : veyl ? up.vhum : up.drill;
        if (look.ore && me.carrying >= this.packCap(side)) { this.prompt = `${gl ? 'Belly' : 'Pack'} full · <b>${gl ? 'carry it to a Mother Cap' : veyl ? 'carry it to a Choir Stone' : 'walk it to the Headframe'}</b>`; if (this.mineT <= 0) { this.mineT = .6; sfx.deny(); } }
        else if (look.ore) { biting = true; if (this.mineT <= 0) { this.mineT = quick ? .32 : .42; const n = Math.min(3, look.ore.amount, this.packCap(side) - me.carrying); look.ore.amount -= n; me.carrying += n; this.obj.drilled += n; this.net?.cmd('mn', this.ores.indexOf(look.ore), n); sfx.ore(); this.debris(at, 3, .12, M.ore, 3); this.hud.damage(at, '+' + n, 'ore'); this.oreCheck(look.ore); this.shake = Math.max(this.shake, .12); } }
        else if (look.b && look.b.team === side && !look.b.built) { biting = true; look.b.progress += dt / BLD[look.b.kind].time * 1.6; this.weldAcc += dt; if (this.mineT <= 0) { if (this.net) { this.net.cmd('wd', look.b.id, r1(this.weldAcc * 100) / 100); } this.weldAcc = 0; this.mineT = .16; this.debris(at, 2, .06, veyl ? M.crys : M.spark, 4); } }
        else if (look.b && look.b.team === side && look.b.built && look.b.hp < look.b.maxHp) { biting = true; look.b.hp = Math.min(look.b.maxHp, look.b.hp + 40 * dt); this.weldAcc += dt; if (this.mineT <= 0) { if (this.net) { this.net.cmd('fx', look.b.id, r1(this.weldAcc * 100) / 100); } this.weldAcc = 0; this.mineT = .16; this.debris(at, 2, .06, veyl ? M.crys : M.spark, 4); } }
        else if (look.prop) { biting = true; if (this.mineT <= 0) { this.mineT = .2; this.damageProp(look.prop, 11, me, at); sfx.hit(); } }
        else if ((look.unit && isFoe(look.unit.team, side) && look.dist < 3) || (look.b && isFoe(look.b.team, side) && look.dist < 3)) { biting = true; if (this.mineT <= 0) { this.mineT = .25; this.damage((look.unit || look.b)!, 10, me); sfx.hit(); this.debris(at, 2, .08, M.spark, 4); } }
      }
      if (gl) { if (biting) this.jaw = .5 + .5 * Math.sin(this.time * 26); }
      else if (veyl) { const f = this.vm.veyl.userData.flash; f.visible = biting || Math.random() < .3; f.scale.setScalar(biting ? .55 + Math.random() * .25 : .3); } else this.vm.drill.userData.bit.rotation.z += dt * (biting ? 34 : 24); if (biting) this.shake = Math.max(this.shake, .06);
    }
    if (veyl && !drilling) this.vm.veyl.userData.flash.visible = false;
    if (!this.prompt && this.tool === 1 && look && look.dist < 4.2) { if (look.ore) this.prompt = gl ? '<b>Hold click</b> Chew the ore loose' : veyl ? '<b>Hold click</b> Hum the ore loose' : '<b>Hold click</b> Drill ore'; else if (look.prop) this.prompt = `<b>Hold click</b> ${gl ? 'Chew' : veyl ? 'Hum' : 'Drill'} the ${(look.prop.owner || look.prop).name.toLowerCase()} apart`; else if (look.b && look.b.team === side && !look.b.built) this.prompt = gl ? '<b>Hold click</b> Feed it, it grows faster' : veyl ? '<b>Hold click</b> Sing it up faster' : '<b>Hold click</b> Weld it up faster'; else if (look.b && look.b.team === side && look.b.hp < look.b.maxHp) this.prompt = gl ? '<b>Hold click</b> Lick it whole' : veyl ? '<b>Hold click</b> Sing it whole' : '<b>Hold click</b> Patch it up'; }
    if (me.carrying > 0 && !this.prompt && me.carrying >= this.packCap(side) * .5) this.prompt = `${me.carrying} ore in the ${gl ? 'belly' : 'pack'} · bring it to ${fac(side) ? 'a' : 'the'} ${home}`;
    drillSound(drilling && !gl, biting && !gl);   // a Grazer chews; it has no drill to whine
  }
  oreCheck(n: OreNode) { if (n.amount <= 0) { n.obj.traverse((m: any) => { if (m.isMesh && m.material === M.ore) m.material = M.oreDead; }); n.obj.scale.setScalar(.6); } else { n.obj.traverse((m: any) => { if (m.isMesh && m.material === M.oreDead) m.material = M.ore; }); n.obj.scale.setScalar(.75 + .25 * n.amount / n.max); } }

  // ------------------------------------------------------------ destructible scenery and rubble physics
  private touch(r: Prop['ranges'][0]) { const a = r.attr as any; if (a.addUpdateRange) a.addUpdateRange(r.start * 3, r.count * 3); a.needsUpdate = true; }
  propMat(p: Prop) { return p.kind === 'metal' ? (p.id % 2 ? M.rust : M.steelD) : p.kind === 'barrel' ? M.rust : p.kind === 'crystal' ? M.crys : p.kind === 'veyl' ? M.indigo : p.kind === 'plant' ? M.cloth : M.rock; }
  blastProps(p: THREE.Vector3, radius: number, dmg: number, from: Unit | Building | null, skip: any = null) {
    for (const q of this.props) { if (!q.alive || q.owner) continue; if (q.cover) { coverBlast(this, q, p, radius, dmg, from); continue; } const d = Math.hypot(q.x - p.x, q.z - p.z) - q.r; if (d > radius || p.y > q.h + radius || p.y < q.y0 - radius) continue; this.damageProp(q, dmg * (1 - .6 * Math.max(0, Math.min(1, d / radius))) * (q.kind === 'barrel' ? 3 : 1), from); }
  }
  damageProp(q: Prop, amt: number, from: Unit | Building | null, at?: THREE.Vector3, blast = false) {
    const p = q.owner || q; if (!p.alive || amt <= 0) return; const mat = this.propMat(p);
    if (this.net && !this.applying) {   // multiplayer client: show the hit, let the server decide what breaks
      if (from === this.me && this.me) { this.net.cmd('dp', p.id, Math.round(amt * 10) / 10); if (at) { this.puff(at, 1, .35, p.kind === 'crystal' || p.kind === 'veyl' ? M.teal : M.dust, .6); if (p.kind !== 'plant' && Math.random() < .5) this.debris(at, 1, .09, mat, 3); } }
      return;
    }
    if (p.cover && !this.applying) amt = coverDmg(amt, blast);   // blasts and heavy guns break cover quickly, rifles slowly (src/cover.ts)
    p.hp -= amt; if (this.evq) this.evq.push(['pr', p.id, Math.max(0, Math.round(p.hp))]);
    if (at) { this.puff(at, 1, .35, p.kind === 'crystal' || p.kind === 'veyl' ? M.teal : M.dust, .6); if (p.kind !== 'plant' && Math.random() < .5) this.debris(at, 1, .09, mat, 3); if (p.kind === 'metal' || p.kind === 'barrel') this.debris(at, 1, .04, M.spark, 4); }
    if (p.hp <= 0) { this.killProp(p); return; }
    if (p.cover) { coverHurt(this, p); return; }
    // big things come apart in stages: each one sheds rubble and leaves a shorter, narrower stump
    if (p.stages && p.hp / p.maxHp < 1 - (p.stage + 1) / (p.stages + 1)) {
      p.stage++; const topY = p.h;
      for (const r of p.ranges) { const a = r.attr.array as Float32Array; for (let k = r.start * 3, e = (r.start + r.count) * 3; k < e; k += 3) { a[k] = p.x + (a[k] - p.x) * .9; a[k + 1] *= .76; a[k + 2] = p.z + (a[k + 2] - p.z) * .9; } this.touch(r); }
      p.h *= .76; p.r *= .93; const n = Math.min(12, 4 + Math.round(p.r * 1.5));
      for (let i = 0; i < n; i++) { const a = R(0, 6.283), rr = p.r * R(.3, 1); this.chunk(V3(p.x + Math.cos(a) * rr, R(p.h, topY), p.z + Math.sin(a) * rr), Math.min(2.2, Math.max(.3, p.r * R(.2, .45))), mat, 4 + p.r * .3, V3(p.x, 0, p.z)); }
      for (let i = 0; i < 4; i++) this.puff(TMP.set(p.x + R(-p.r, p.r), R(p.h * .5, topY), p.z + R(-p.r, p.r)), 3, Math.min(4, p.r * .7 + .6), M.dust, 1.2, 1.5);
      const v = this.vol(TMP.set(p.x, 0, p.z)); this.shake = Math.max(this.shake, v * .7); sfx.boom(v * .6); this.hud.damage(V3(p.x, Math.min(p.h, 9) + 1, p.z), 'CRACK!', 'ko');
    }
  }
  killProp(p: Prop) {
    if (!p.alive) return; p.alive = false; const i = this.spires.indexOf(p); if (i >= 0) this.spires.splice(i, 1);
    for (const r of p.ranges) { const a = r.attr.array as Float32Array; for (let k = r.start * 3, e = (r.start + r.count) * 3; k < e; k += 3) { a[k] = p.x; a[k + 1] = -80; a[k + 2] = p.z; } this.touch(r); }
    if (p.obj) this.scene.remove(p.obj);
    if (p.cover) { coverBreak(this, p); return; }   // the cover kit breaks into its own blocks; a body on it falls (src/cover.ts)
    if (!p.owner) {
      const mat = this.propMat(p), hh = Math.min(p.h - p.y0, 14), c = V3(p.x, p.y0, p.z), v = this.vol(c), big = p.maxHp >= 800;
      if (p.kind === 'plant') this.puff(TMP.set(p.x, .6, p.z), 3, .5, p.dress ? M.dust : M.violet, 1, .6);
      else {
        const n = Math.max(3, Math.min(22, Math.round(2 + p.r * hh * .7))), sz = Math.min(2.6, Math.max(.16, p.r * (p.kind === 'rock' || p.kind === 'mesa' ? .55 : .42)));
        for (let k = 0; k < n; k++) { const a = R(0, 6.283), rr = p.r * R(0, .9); this.chunk(V3(p.x + Math.cos(a) * rr, p.y0 + R(.2, hh), p.z + Math.sin(a) * rr), sz * R(.55, 1.25), mat, 3 + Math.min(6, p.r), c, p.kind === 'metal' || p.kind === 'barrel'); }
        for (let k = 0; k < (big ? 6 : 2); k++) this.puff(TMP.set(p.x + R(-p.r, p.r), p.y0 + R(.3, hh), p.z + R(-p.r, p.r)), 3, Math.min(5, p.r * .8 + .5), p.kind === 'crystal' || p.kind === 'veyl' ? M.teal : M.dust, 1.4, 1.6);
        if (p.y0 < 1) this.scorchAt(c, Math.min(9, p.r * 2.2 + .6));
        if (big) { this.shake = Math.max(this.shake, v * 1.1); sfx.boom(v); this.hud.damage(V3(p.x, Math.min(hh, 8) + 1.5, p.z), p.kind === 'metal' ? 'KRUNCH!' : 'CRUMBLE!', 'ko'); } else if (p.kind === 'metal') sfx.clang(); else sfx.boom(v * .35);
      }
      if (p.kind === 'barrel' && !this.net) this.explode(V3(p.x, .6, p.z), -1, 55, 5.5, null);
    }
    for (const l of p.link) this.killProp(l);
  }
  /** One piece of rubble: a rigid chunk that falls, bounces, tumbles and comes to rest. */
  /** Dead buildings do not vanish: tall ones fall over and break where they land, wide ones cave in on themselves. */
  updateWrecks(dt: number) {
    for (const c of this.craters) if (c.t > 0) { c.t -= dt; if (c.t < 3) c.m.position.y -= dt * .25; if (c.t <= 0) c.m.visible = false; }
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      const w = this.wrecks[i], b = w.b, o = b.obj, veyl = fac(b.team) !== 0; w.t += dt; const k = Math.min(1, w.t / w.dur); w.puffT -= dt;
      if (w.tall) {
        const ang = k * k * 1.5; o.quaternion.setFromAxisAngle(TMP.set(w.dz, 0, -w.dx), ang).multiply(QT.setFromAxisAngle(UP, w.yaw));
        if (w.puffT <= 0) { w.puffT = .12; this.puff(TMP.set(b.pos.x + R(-1, 1), .4, b.pos.z + R(-1, 1)), 2, 1.2, M.dust, .8, 1.2); }
        if (k >= 1) {
          this.scene.remove(o); const n = Math.max(4, Math.round(b.h / 1.1));
          for (let j = 0; j < n; j++) { const s = (j + .5) / n * b.h, p = V3(b.pos.x + w.dx * s + R(-.5, .5), R(.5, 1.4), b.pos.z + w.dz * s + R(-.5, .5)); for (let q = 0; q < 2; q++) this.chunk(p, R(.55, 1.2) * (1 - s / b.h * .4), this.bldMat(b, j + q), 4.5, V3(b.pos.x + w.dx * s - w.dz * R(-1, 1), 0, b.pos.z + w.dz * s + w.dx * R(-1, 1)), !veyl); this.puff(p, 3, 1.8, veyl ? M.indigoL : M.dust, 1, 1.4); if (j % 3 === 1) this.scorchAt(p, 2.6); }
          for (const u of this.units) { if (!u.alive) continue; const rx = u.pos.x - b.pos.x, rz = u.pos.z - b.pos.z, along = rx * w.dx + rz * w.dz, side = Math.abs(rx * w.dz - rz * w.dx); if (along > 1 && along < b.h + 1 && side < 1.6 + UNIT[u.kind].rad) this.damage(u, 70, null); }
          this.blastProps(V3(b.pos.x + w.dx * b.h * .5, 0, b.pos.z + w.dz * b.h * .5), b.h * .5, 60, null);
          this.crater(b.pos, Math.max(b.hx, b.hz) * 1.5); this.shove(V3(b.pos.x + w.dx * b.h * .5, 0, b.pos.z + w.dz * b.h * .5), b.h * .8, 5);
          const v = this.vol(b.pos); this.shake = Math.max(this.shake, v * .9); sfx.boom(v * .7); this.wrecks.splice(i, 1);
        }
      } else {
        const e = 1 - (1 - k) * (1 - k); o.scale.y = 1 - e * .86; o.rotation.z = (b.id % 2 ? 1 : -1) * (b.stage * .035 + e * .09); o.position.y = -b.stage * .12 - e * .3;
        if (w.puffT <= 0 && k < 1) { w.puffT = .09; const p = V3(b.pos.x + R(-b.hx, b.hx), b.h * (1 - e) * R(.3, 1) + .4, b.pos.z + R(-b.hz, b.hz)); this.puff(p, 3, 2.2, veyl ? M.indigoL : Math.random() < .3 ? M.fire : M.smoke, 1.2, 1.6); this.chunk(p, R(.5, 1.3), this.bldMat(b, Math.floor(w.t * 40)), 6, b.pos, !veyl); }
        if (k >= 1 && w.dur < 50) { w.dur = 60; w.t = 1e-3; this.crater(b.pos, Math.max(b.hx, b.hz) * 1.35); this.scorchAt(b.pos, Math.max(b.hx, b.hz) * 2.6); this.shove(b.pos, Math.max(b.hx, b.hz) * 2.5, 5); }
        else if (w.dur >= 50) { o.scale.y = .14; if (w.t > 55) o.position.y -= dt * .4; if (w.t >= 60) { this.scene.remove(o); this.wrecks.splice(i, 1); } }
      }
    }
  }
  chunk(p: THREE.Vector3, size: number, mat: THREE.Material, power: number, from: THREE.Vector3, boxy = false) {
    if (this.evq) return;
    let c = this.chunks.find(x => x.t <= 0); if (!c) { c = this.chunks.reduce((a, b) => a.t < b.t ? a : b); }
    c.m.geometry = boxy ? G.box : G.dod; c.m.material = mat; c.m.position.copy(p); c.s = size; c.m.scale.set(size * R(.8, 1.3), size * R(.6, 1), size * R(.8, 1.3)); c.m.rotation.set(R(0, 6), R(0, 6), R(0, 6));
    const dx = p.x - from.x, dz = p.z - from.z, d = Math.hypot(dx, dz) || 1; c.v.set(dx / d * power * R(.3, 1) + R(-1, 1), power * R(.2, .9), dz / d * power * R(.3, 1) + R(-1, 1)); c.w.set(R(-6, 6), R(-6, 6), R(-6, 6)); c.rest = false; c.t = R(35, 50); c.m.visible = true;
  }
  /** A blast or a stomp throws nearby rubble, including pieces that had settled. */
  shove(p: THREE.Vector3, radius: number, power: number) {
    for (const c of this.chunks) { if (c.t <= 0) continue; const q = c.m.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d > radius) continue; const k = (1 - d / radius) / Math.max(.5, c.s); c.rest = false; c.v.x += dx / (d || 1) * power * k; c.v.z += dz / (d || 1) * power * k; c.v.y += power * .8 * k; c.w.set(R(-8, 8), R(-8, 8), R(-8, 8)); }
  }
  updateChunks(dt: number) {
    const me = this.me; this.thudT -= dt;
    for (const c of this.chunks) {
      if (c.t <= 0) continue; c.t -= dt; const q = c.m.position;
      if (c.t <= 0) { c.m.visible = false; continue; } if (c.t < 1.5 && c.t + dt >= 1.5) for (const o of this.chunks) if (o !== c && o.rest && o.t > 1.5 && o.m.position.y > q.y + .1 && Math.abs(o.m.position.x - q.x) < 1.6 && Math.abs(o.m.position.z - q.z) < 1.6) { o.rest = false; o.v.set(0, 0, 0); } if (c.t < 1.5) { q.y -= dt * c.s * .5; continue; }
      if (c.rest) { if (me && me.alive && c.s < 1 && Math.abs(q.x - me.pos.x) < .8 && Math.abs(q.z - me.pos.z) < .8 && me.moving) { const dx = q.x - me.pos.x, dz = q.z - me.pos.z, d = Math.hypot(dx, dz) || 1; c.rest = false; c.v.set(dx / d * 3.5, 2.2, dz / d * 3.5); c.w.set(R(-6, 6), 0, R(-6, 6)); } continue; }
      c.v.y -= 26 * dt; q.addScaledVector(c.v, dt); c.m.rotation.x += c.w.x * dt; c.m.rotation.y += c.w.y * dt; c.m.rotation.z += c.w.z * dt;
      let floor = c.s * .36;
      for (const o of this.chunks) { if (o === c || o.t <= 1.5 || !o.rest) continue; const op = o.m.position, dx = q.x - op.x, dz = q.z - op.z, m = (c.s + o.s) * .4; if (dx > m || dx < -m || dz > m || dz < -m) continue; const d2 = dx * dx + dz * dz; if (d2 > m * m) continue; const top = op.y + (o.s + c.s) * .3; if (q.y > op.y && top > floor) { floor = top; if (d2 > m * m * .3 && c.v.y <= 0) { const d = Math.sqrt(d2); c.v.x += dx / d * 14 * dt; c.v.z += dz / d * 14 * dt; } } }
      if (q.y < floor) {
        q.y = floor;
        if (c.v.y < -2.4) { const hard = -c.v.y; c.v.y *= -.36; c.v.x *= .7; c.v.z *= .7; c.w.multiplyScalar(.55); if (c.s > .55 && hard > 6) { this.puff(TMP.set(q.x, .2, q.z), 1, c.s * .7, M.dust, .5, .8); if (this.thudT <= 0 && this.vol(q) > .25) { this.thudT = .12; sfx.step(true); this.shake = Math.max(this.shake, this.vol(q) * .25 * c.s); } } }
        else { c.v.y = 0; const f = Math.max(0, 1 - dt * 5); c.v.x *= f; c.v.z *= f; c.w.multiplyScalar(Math.max(0, 1 - dt * 7)); if (c.v.x * c.v.x + c.v.z * c.v.z < .06) { c.rest = true; c.v.set(0, 0, 0); } }
      }
      for (const b of this.buildings) { if (!b.alive || q.y > b.h) continue; const dx = q.x - b.pos.x, dz = q.z - b.pos.z, ex = b.hx + c.s * .3, ez = b.hz + c.s * .3; if (Math.abs(dx) >= ex || Math.abs(dz) >= ez) continue; const px = ex - Math.abs(dx), pz = ez - Math.abs(dz); if (px < pz) { q.x += Math.sign(dx || 1) * px; c.v.x = Math.abs(c.v.x) * .4 * Math.sign(dx || 1); } else { q.z += Math.sign(dz || 1) * pz; c.v.z = Math.abs(c.v.z) * .4 * Math.sign(dz || 1); } }
      for (const s of this.spires) { const dx = q.x - s.x, dz = q.z - s.z, m = s.r + c.s * .3; if (Math.abs(dx) > m || Math.abs(dz) > m || q.y > s.h) continue; const d = Math.hypot(dx, dz); if (d >= m || d < .001) continue; const nx = dx / d, nz = dz / d, vn = c.v.x * nx + c.v.z * nz; q.x += nx * (m - d); q.z += nz * (m - d); if (vn < 0) { c.v.x -= 1.4 * vn * nx; c.v.z -= 1.4 * vn * nz; } }
    }
  }
  /** A small shell burst: splash damage without the full explosion fanfare. */
  burst(p: THREE.Vector3, dmg: number, radius: number, from: Unit | null, skip: Unit | Building | null = null) {
    const foe = from ? foeOf(from.team) : SIDE.out, many = multi() && !!from; for (const u of this.units) { if (!u.alive || (many ? !isEnemy(from!.team, u.team) : u.team !== foe) || u === skip) continue; const d = Math.hypot(u.pos.x - p.x, u.pos.z - p.z); if (d > radius + UNIT[u.kind].rad || Math.abs(p.y - UNIT[u.kind].bodyY) > radius + 1.5) continue; const k = (1 - .6 * Math.min(1, d / radius)) * (this.cover ? blastK(this, p, u) : 1); this.blastD++; this.damage(u, dmg * k, from); this.blastD--; if (d > .1 && !unitRule(u.kind).heavy) { u.kx += (u.pos.x - p.x) / d * 4 * k; u.kz += (u.pos.z - p.z) / d * 4 * k; } }
    this.blastProps(p, radius, dmg, from, skip); this.shove(p, radius * 1.5, 5);
    this.puff(p, 3, radius * .3, M.fire, 1.4, 1.2); this.puff(p, 2, radius * .32, M.smoke, 1, 1.6); this.debris(p, 3, .14, M.rock, 5); if (p.y < .6) this.scorchAt(p, radius * .7);
    const v = this.vol(p); this.shake = Math.max(this.shake, v * .35); sfx.boom(v * .45);
  }
  side = 1;
  /** Above 0 while a blast or a bolt that has already reached its target hands out its damage (cover does not stop it again). */ blastD = 0;
  impact(eye: THREE.Vector3, d: THREE.Vector3, hit: Hit | null, end: THREE.Vector3, dmg = 7) {
    if (hit?.prop) { this.fx.surface(end, d, this.surfOf(hit.prop)); this.damageProp(hit.prop, dmg, this.me, end); return; }
    if (!hit && d.y < 0) { const t = -eye.y / d.y; if (t < 150) end.copy(eye).addScaledVector(d, t); else return; } else if (!hit) return;
    this.fx.surface(end, d, !hit ? 'dirt' : hit.ore ? 'rock' : hit.b ? this.surfOf(hit.b) : 'metal');
  }
  /** What a bullet finds when it lands on a building or a piece of scenery. */
  surfOf(x: Building | Prop): Surface { if ('ranges' in x) { const k = (x.owner || x).kind; const nm = (x.owner || x).name; if (nm === 'Seep pool') return 'ooze'; if (/Crate|Fence|stake|sign|marker/.test(nm)) return 'wood'; return k === 'metal' || k === 'barrel' ? 'metal' : k === 'crystal' || k === 'veyl' ? 'crystal' : k === 'plant' ? 'plant' : 'rock'; } const f = fac(x.team); return f === 2 ? 'flesh' : f === 1 ? 'crystal' : 'metal'; }
  shoot(pos: THREE.Vector3, vel: THREE.Vector3, team: number, dmg: number, nade: boolean, from: Unit | null, ghost = 0) {
    const pk = () => [r1(pos.x), r1(pos.y), r1(pos.z), r1(vel.x), r1(vel.y), r1(vel.z), team, nade ? 1 : 0];
    if (this.evq && !ghost) this.evq.push(['pj', ...pk(), 1]); else if (this.net && !this.applying) { const vt = viewTime(this); if (isFinite(vt)) this.net.cmd('pj', ...pk(), Math.round(vt * 1000) / 1000); else this.net.cmd('pj', ...pk()); }   // with the view time, so the host moves it on to where it is now (stage 14)
    const obj = (nade ? this.nadeProto : this.boltProto).clone(true); obj.position.copy(pos); this.scene.add(obj);
    this.projs.push({ obj, pos: pos.clone(), vel: vel.clone(), team, dmg, nade, life: nade ? 4 : 2.2, from, ghost });
  }
  updateProjs(dt: number) {
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i]; p.life -= dt; if (p.nade) arcStep(p.pos, p.vel, NADE_G, dt); /* the same step as the arc guide (src/arc.ts) */ else p.pos.addScaledVector(p.vel, dt); p.obj.position.copy(p.pos);
      if (p.nade) { p.obj.rotation.x += dt * 9; p.obj.rotation.z += dt * 5; } else { p.obj.lookAt(TMP.copy(p.pos).add(p.vel)); p.obj.rotateZ(this.time * 12); }
      let hit = p.life <= 0 || p.pos.y <= NADE_FLOOR, tgt: Unit | Building | null = null;
      if (!hit) for (const u of this.units) { if (!u.alive || !isEnemy(u.team, p.team)) continue; const st = UNIT[u.kind]; if (Math.abs(u.pos.x - p.pos.x) > 3) continue; if (Math.hypot(u.pos.x - p.pos.x, u.pos.z - p.pos.z) < st.rad + .3 && p.pos.y < st.headY + .5) { hit = true; tgt = u; break; } }
      if (!hit) for (const b of this.buildings) { if (!b.alive || (isOwn(b.team, p.team) && !p.nade)) continue; if (Math.abs(p.pos.x - b.pos.x) < b.hx && Math.abs(p.pos.z - b.pos.z) < b.hz && p.pos.y < b.h) { hit = true; if (isEnemy(b.team, p.team)) tgt = b; break; } }
      if (!hit) for (const s of this.spires) if (Math.abs(p.pos.x - s.x) < s.r && Math.abs(p.pos.z - s.z) < s.r && p.pos.y < s.h) { hit = true; if (!p.nade) this.damageProp(s, p.dmg, p.from); break; }
      if (!hit && this.cover) { const c = coverAt(this, p.pos.x, p.pos.y, p.pos.z); if (c) { hit = true; if (!p.nade && p.ghost !== 1) this.damageProp(c, p.dmg, p.from); } }
      if (!hit) continue;
      if (p.ghost === 1) { /* the server's own shot: it sends the result */ if (!p.nade) this.puff(p.pos, 3, .5, M.cyan, .8); }
      else if (p.nade) this.explode(p.pos, p.team, p.ghost ? 0 : p.dmg, 5.5, p.from);
      else { if (tgt) { this.blastD++; this.damage(tgt, p.dmg, p.from); this.blastD--; } this.puff(p.pos, 3, .5, M.cyan, .8); this.debris(p.pos, 2, .1, M.crys, 4); sfx.zap(this.vol(p.pos) * .6); }
      this.scene.remove(p.obj); this.projs.splice(i, 1);
    }
  }

  // ------------------------------------------------------------ unit AI
  updateUnits(dt: number) {
    const us = this.units, me = this.me, t = this.time;
    this.coreTick(dt);
    for (const u of us) {
      if (!u.alive) continue; if (u.inside && !fightsInside(u)) continue; if (u.carrying > 0 && (u === me || u.pilot)) { const hq = this.nearHQ(u.pos.x, u.pos.z, u.team); if (hq && this.distToBox(hq, u.pos.x, u.pos.z) < 2.6 + this.bankReach(hq)) this.bank(u); } if (u !== me) u.moving = false; u.cd -= dt; u.think -= dt; u.swing = Math.max(0, u.swing - dt * 4); u.flashT -= dt; u.pop = Math.max(0, u.pop - dt * 7);
      if (u.maxShield && t - u.lastHit > 5) u.shield = Math.min(u.maxShield, u.shield + 14 * (fac(u.team) === 1 && this.upOf(u.team).vbloom ? 2 : 1) * dt);
      if (fac(u.team) === 2 && u.hp < u.maxHp && t - u.lastHit > 3 && this.carpet.on(u.pos.x, u.pos.z, 0, u.team)) u.hp = Math.min(u.maxHp, u.hp + Math.max(G_TUNE.bloomHeal, u.maxHp * .01) * (this.carpet.isDeep(u.team) ? 2 : 1) * dt);
      if (fac(u.team) === 0 && this.upOf(u.team).weld && u.hp < u.maxHp && t - u.lastHit > 8) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * .02 * dt);
      if (u.kx || u.kz) { u.pos.x += u.kx * dt; u.pos.z += u.kz * dt; const k = Math.max(0, 1 - dt * 7); u.kx *= k; u.kz *= k; if (Math.abs(u.kx) + Math.abs(u.kz) < .05) u.kx = u.kz = 0; this.collide(u, u.pos.x, u.pos.z); }
      if (fac(u.team) === 0 && u.hp < u.maxHp && t - u.lastHit > 5) for (const b of this.buildings) if (b.team === u.team && b.built && bldRule(b.kind).mends && Math.abs(b.pos.x - u.pos.x) < 16 && Math.abs(b.pos.z - u.pos.z) < 16) { u.hp = Math.min(u.maxHp, u.hp + 5 * dt); break; }
      if (u.pilot) { u.kx = u.kz = 0; if (u.hp < u.maxHp && t - u.lastHit > 6) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * .05 * dt); }
      else if ((u !== me || this.staticT > 0 || this.cmd.on) && (!u.status || canAct(u, !!unitRule(u.kind).dugFight))) { if (u.boarding && boardWork(this, u, dt)) { /* walking to its carrier */ } else if (u.order.type === 'scout') this.intel.walk(u, dt); else if (isWorker(u.kind)) { const w = unitRule(u.kind).work; if (!w || !w(this, u, dt)) this.aiRigger(u, dt); } else { const o = u.order, hx = u.pos.x, hz = u.pos.z;
          // A move from above with no fighting ends once the body is there, or has not moved for two seconds.
          if (o.pass) { u.target = null; o.passT = (o.passT || 0) + dt; if (Math.hypot(o.x - hx, o.z - hz) < 6.5 || o.passT > 120) { o.pass = false; } }
          (unitRule(u.kind).ai || factionRule(u.team).ai || DEFAULTS.ai)?.(this, u, dt);
          if (o.hold) { u.pos.x = hx; u.pos.z = hz; }
          else if (o.pass && Math.abs(u.pos.x - hx) + Math.abs(u.pos.z - hz) < 1e-3 * dt) { o.passStill = (o.passStill || 0) + dt; if (o.passStill > 2) o.pass = false; } else if (o.pass) o.passStill = 0; } }
    }
    // keep bodies apart
    for (let i = 0; i < us.length; i++) { const a = us[i]; if (!a.alive) continue; const ra = UNIT[a.kind].rad; for (let j = i + 1; j < us.length; j++) { const b = us[j]; if (!b.alive) continue; const dx = b.pos.x - a.pos.x; if (dx > 4 || dx < -4) continue; if ((a.air || b.air || a.inside || b.inside) && (!sameLayer(a, b) || a.inside || b.inside)) continue; const dz = b.pos.z - a.pos.z, mine = a === me || b === me, lim = (ra + UNIT[b.kind].rad) * (mine ? (a.team === b.team ? 1.8 : 1.25) : 1.12), d2 = dx * dx + dz * dz; if (d2 < lim * lim && d2 > 1e-5) { const d = Math.sqrt(d2), p = (lim - d) * .5; const wa = a === me || a.pilot ? 0 : unitRule(b.kind).heavy ? 2 : mine ? 2 : 1, wb = b === me || b.pilot ? 0 : unitRule(a.kind).heavy ? 2 : mine ? 2 : 1; a.pos.x -= dx / d * p * wa; a.pos.z -= dz / d * p * wa; b.pos.x += dx / d * p * wb; b.pos.z += dz / d * p * wb; } } }
    tickCargo(this);   // riders that walked or were shoved inside a building go back to its middle
    this.poseUnits(dt);
  }
  /** The engine's shared systems for one frame (host): effects, energy and casts, fliers, ripening, riders. */
  coreTick(dt: number) { if (this.net) { tickAbilities(this, dt); tickAir(this, dt); kitTick(this, dt); return; } tickStatus(this, dt); tickAbilities(this, dt); kitTick(this, dt); tickAir(this, dt); tickMorph(this, dt); tickCargo(this); }
  /** Turns each unit's state into a pose: legs, arms, bob and muzzle flash. */
  poseUnits(dt: number) {
    const us = this.units, t = this.time; this.fx.pre(); this.stance.pre();
    T.look(this.units, (u: Unit) => SIGHT[u.kind] || 30, (x, z, r) => { let m = 0; for (const u of us) if (u.alive && Math.abs(u.pos.x - x) < r && Math.abs(u.pos.z - z) < r && Math.hypot(u.pos.x - x, u.pos.z - z) < r) m |= 1 << u.team; return m; }, this.time);   // terrain (J)
    for (const u of us) {
      if (!u.alive) continue; const r = u.rig, o = u.obj; o.position.x = u.pos.x; o.position.z = u.pos.z;
      let dy = u.yaw - o.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); o.rotation.y += dy * Math.min(1, dt * 12);
      const UR = unitRule(u.kind); if (u.moving) u.phase += dt * (UR.stride ?? factionRule(u.team).stride ?? 11); const amp = u.moving ? .75 : 0, ease = Math.min(1, dt * 14), base = UR.scale ?? 1, sc = base * (1 + u.pop * .1);
      o.scale.set(sc, base * (1 - u.pop * .06), sc);
      if (fac(u.team) === 2) {
        poseLegs(o, u.phase, u.moving, ease); o.position.y = u.moving ? Math.abs(Math.sin(u.phase)) * .05 : 0;
        const working = u.state === 'mining' || u.state === 'build' || u.state === 'repair';
        r.body.rotation.x += ((u.moving ? (u.dashT > 0 ? .25 : .06) : 0) - u.pop * .12 - (u.wind > 0 ? .25 : 0) + u.swing * .2 - r.body.rotation.x) * ease; r.body.rotation.z = u.moving ? Math.sin(u.phase * 2) * .03 : 0;
        if (r.head) { r.head.rotation.x = working ? Math.sin(t * 22 + u.id) * .12 + .15 : u.swing * .35; r.head.rotation.y += -r.head.rotation.y * Math.min(1, dt * 4); }
        if (r.flash) r.flash.visible = u.flashT > 0;
        UR.pose?.(this, u, dt, 0, ease, sc);
      } else if (r.legL && r.legR) {
        const s = Math.sin(u.phase) * amp; r.legL.rotation.x += (s - r.legL.rotation.x) * ease; r.legR.rotation.x += (-s - r.legR.rotation.x) * ease; o.position.y = u.moving ? Math.abs(Math.cos(u.phase)) * .07 : 0;
        const working = u.state === 'mining' || u.state === 'build' || u.state === 'repair';
        r.body.rotation.x += ((u.moving ? .1 : working ? .16 : 0) - u.pop * .12 - r.body.rotation.x) * ease; r.body.rotation.z = u.moving ? Math.sin(u.phase) * .04 : 0;
        if (r.head) r.head.rotation.y += -r.head.rotation.y * Math.min(1, dt * 4);
        if (UR.pose?.(this, u, dt, s, ease, sc)) { /* the kind posed its own arms */ }
        else { if (r.arms) { r.arms.rotation.x += (-u.pitch * .8 + (u.moving && !u.target ? .25 : 0) - u.swing * .1 - r.arms.rotation.x) * ease; r.arms.position.z = .05 - u.swing * .1; } if (r.armL) r.armL.rotation.x = u.moving ? Math.sin(u.phase) * .12 : 0; if (r.flash) { r.flash.visible = u.flashT > 0; if (u.flashT > 0) r.flash.rotation.z = t * 40; } }
      } else {
        const big = !!UR.heavy; o.position.y = (big ? .3 : .12) + Math.sin(t * (big ? 1.4 : 2.4) + u.id) * (big ? .12 : .07);
        r.body.rotation.x += ((u.moving ? (u.dashT > 0 ? .5 : .16) : 0) - u.pop * .1 - r.body.rotation.x) * ease; if (r.halo) r.halo.rotation.z += dt * (u.wind > 0 ? 9 : 1.6);
        UR.pose?.(this, u, dt, 0, ease, sc);
        if (big && r.armL && r.armR) { const k = u.wind > 0 ? Math.min(1, (1 - u.wind / .9) * 1.4) : 0; const a = u.wind > 0 ? -2.4 * k : u.swing * .9; r.armL.rotation.x += (a - r.armL.rotation.x) * Math.min(1, dt * 18); r.armR.rotation.x = r.armL.rotation.x; }
      }
    }
    for (const u of us) if (u.alive) { if (this.net) u.pos.y = this.cover ? standY(this, u.pos.x, u.pos.z) : T.h(u.pos.x, u.pos.z); u.obj.position.y += u.pos.y + (u.alt || 0); if (this.net) remotePose(this, u); }   // terrain (J): stand on the ground's height; online, another player's jump, crouch, slide or dash (src/netmove.ts)
    drawShimmer(this);
    this.stance.post(dt); this.fx.post(dt);
  }
  /** A worker the AI drives: a Rigger or a Tender. Builds what it was sent to, otherwise mines the best seam and carries the ore home. */
  aiRigger(u: Unit, dt: number) {
    const side = u.team, hq = this.nearHQ(u.pos.x, u.pos.z, side), up = this.upOf(side), quick = fac(side) === 2 ? up.gtongue : fac(side) ? up.vhum : up.drill;
    if (u.site && (!u.site.alive || (u.site.built && u.site.hp >= u.site.maxHp))) { u.site.builder = null; u.site = null; u.state = 'idle'; }
    if (u.site) {
      const b = u.site, gap = this.distToBox(b, u.pos.x, u.pos.z);
      if (gap > 1.6) {
        // Walking to a site with no paths: wedged behind another building it can press on for ever (a Depot site stayed at 0% for 25 minutes and
        // capped the yard's supply). No headway in three seconds means a detour to the side for a moment.
        const w = u as Unit & { siteGap?: number; detT?: number };
        if (u.state !== 'toSite') { u.state = 'toSite'; u.timer = 3; w.siteGap = gap; w.detT = 0; }
        if ((w.detT || 0) > 0) { w.detT! -= dt; this.moveTo(u, u.windX, u.windZ, dt, .5); return; }
        u.timer -= dt; if (u.timer <= 0) { if (gap > (w.siteGap ?? 1e9) - 1) { const dx = b.pos.x - u.pos.x, dz = b.pos.z - u.pos.z, l = Math.hypot(dx, dz) || 1, sg = u.id % 2 ? 1 : -1; u.windX = u.pos.x - dz / l * 7 * sg - dx / l * 2; u.windZ = u.pos.z + dx / l * 7 * sg - dz / l * 2; w.detT = 1.6; } u.timer = 3; w.siteGap = gap; }
        this.moveTo(u, b.pos.x, b.pos.z, dt); }
      else { u.state = b.built ? 'repair' : 'build'; u.yaw = Math.atan2(b.pos.x - u.pos.x, b.pos.z - u.pos.z); if (b.built) b.hp = Math.min(b.maxHp, b.hp + 16 * dt); else b.progress += dt / BLD[b.kind].time; if (u.think <= 0) { u.think = .2; this.debris(TMP.set(u.pos.x + Math.sin(u.yaw) * .9, 1, u.pos.z + Math.cos(u.yaw) * .9), 1, .06, fac(side) ? M.crys : M.spark, 3); } }
      return;
    }
    // A Tender is no fighter, and with two economies neither is a Rigger: one with enemy fighters close by runs the other way for a few seconds, pack and all.
    // Only a fighter that is fighting counts: one standing still by the seam used to keep a whole bot economy running in circles, and called no guards.
    if ((side || this.eco) && u.state !== 'flee' && u.think <= 0) { const th = this.units.find(e => e.alive && isEnemy(side, e.team) && isFighter(e) && (e.target || e.swing > .3 || e.flashT > 0) && Math.hypot(e.pos.x - u.pos.x, e.pos.z - u.pos.z) < 11); if (th) { const dx = u.pos.x - th.pos.x, dz = u.pos.z - th.pos.z, l = Math.hypot(dx, dz) || 1; u.windX = u.pos.x + dx / l * 18; u.windZ = u.pos.z + dz / l * 18; u.state = 'flee'; u.timer = 3; for (const c of this.units) if (c.alive && c.team === side && !c.pilot && c !== this.me && !c.target && c.order.type === 'guard' && isFighter(c) && c.pos.distanceTo(u.pos) < 45) c.target = th; } }
    if (u.state === 'flee') { u.timer -= dt; this.moveTo(u, u.windX, u.windZ, dt, 1); if (u.timer <= 0) u.state = u.carrying > 0 ? 'toHQ' : 'idle'; return; }
    // Sent somewhere from the command view: it walks there and waits for the next order.
    if (u.state === 'walk') { if (this.moveTo(u, u.windX, u.windZ, dt, 1)) u.state = 'hold'; return; }
    if (u.state === 'hold') return;
    if (u.vent && ventWork(this, u, dt)) return;
    if (u.state === 'mining' && u.node && !seamRate(this, u)) { u.node = null; u.state = 'idle'; }   // the seam is full: find another
    // A seam right under the enemy's guns is not worth the walk. A seam the player picked is used while it has ore and room.
    if (u.state === 'idle' || (u.node && u.node.amount <= 0 && u.state !== 'toHQ')) { let best: OreNode | null = null, bd = 1e9; if (u.pref && u.pref.amount > 0 && !seamFull(this, u.pref, side, u)) { best = u.pref; bd = -1; } else u.pref = null; for (const n of this.ores) { if (bd < 0) break; if (n.amount <= 0 || seamFull(this, n, side, u) || this.buildings.some(b => b.alive && b.team !== side && Math.hypot(b.pos.x - n.pos.x, b.pos.z - n.pos.z) < 30)) continue; const d = n.pos.distanceTo(u.pos) + (this.units.filter(o => o.node === n).length) * 6 + (hq ? (() => { const h = this.nearHQ(n.pos.x, n.pos.z, side)!; return Math.hypot(n.pos.x - h.pos.x, n.pos.z - h.pos.z) * .6; })() : 0); if (d < bd) { bd = d; best = n; } } u.node = best; u.state = best ? 'toOre' : 'wait'; }
    if (u.state === 'toOre' && u.node) { if (this.moveTo(u, u.node.pos.x, u.node.pos.z, dt, 2.5)) { u.state = 'mining'; u.timer = 3; } }
    else if (u.state === 'mining' && u.node) { u.yaw = Math.atan2(u.node.pos.x - u.pos.x, u.node.pos.z - u.pos.z); u.timer -= dt * (quick ? 1.3 : 1) * seamRate(this, u) * (unitRule(u.kind).dig ?? 1); if (u.think <= 0) { u.think = .5; if (this.vol(u.pos) > .3) this.debris(TMP.set(u.pos.x + Math.sin(u.yaw) * 1.1, 1, u.pos.z + Math.cos(u.yaw) * 1.1), 1, .1, M.ore, 3); } if (u.timer <= 0) { const n = Math.min((fac(side) === 0 && up.buckets) || (fac(side) === 2 && up.ggut) ? 10 : 7, u.node.amount); u.node.amount -= n; u.carrying = Math.round(n * (u.node.rich || 1)) /* terrain (J): bright seams */; this.oreCheck(u.node); if (u.rig.pack) u.rig.pack.visible = true; u.state = 'toHQ'; } }
    else if (u.state === 'toHQ') { if (!hq) { u.state = 'wait'; return; } if (this.distToBox(hq, u.pos.x, u.pos.z) < 1.7 + this.bankReach(hq)) { this.purse[side] += u.carrying * this.oreK(side); if (!atHome(side)) this.stats.minedV += u.carrying; else this.stats.mined += u.carrying; this.stats.bySide[side] = (this.stats.bySide[side] || 0) + u.carrying; u.carrying = 0; if (u.rig.pack) u.rig.pack.visible = false; u.state = 'idle'; } else { /* Walk to the near face of the home building, so neither end of the map has a longer walk round it than the other. */ const x = Math.max(hq.pos.x - hq.hx - .8, Math.min(hq.pos.x + hq.hx + .8, u.pos.x)), z = Math.max(hq.pos.z - hq.hz - .8, Math.min(hq.pos.z + hq.hz + .8, u.pos.z)); this.moveTo(u, x, z, dt, .3); } }
  }
  acquire(u: Unit, range: number, bRange: number) {
    if (this.truce || u.order.pass) return null;
    // Holding position: only what is close enough to shoot without walking (most guns reach about this far).
    if (u.order.hold) { range = Math.min(range, HOLD_REACH); bRange = Math.min(bRange, HOLD_REACH); } const blind = !!u.status && hasStatus(u, 'blind'); if (blind) { range = Math.min(range, 4); bRange = Math.min(bRange, 4); }
    // The one enemy a player set this body on from the command view, while it stands, can be hit by this body and can be seen.
    { const pr = u.order.prey; if (pr) { if (!pr.alive || (isUnit(pr) && pr.inside)) u.order.prey = undefined; else if (!blind && canHit(u, pr) && seenBy(this, u.team, pr)) return pr; } }
    let best: Unit | Building | null = null, bd = range;
    // Not simply the nearest: fighters go for healers, marksmen and the wounded first, and think twice about a raised shield.
    let bs = 1e9;
    for (const o of this.units) {
      if (!o.alive || !isEnemy(o.team, u.team) || o.inside) continue; const dx = o.pos.x - u.pos.x, dz = o.pos.z - u.pos.z; if (dx > range || dx < -range || dz > range || dz < -range) continue; const d = Math.hypot(dx, dz); if (d >= range) continue;
      if (!T.sees(u.team, u.pos.y, o.pos.x, o.pos.z, o.pos.y)) continue;   // terrain (J): nobody shoots at what is up a cliff out of sight
      if (this.cover && coverStops(this, u, o)) continue;   // nor at a body wholly behind cover (src/cover.ts)
      if ((o.air || o.status || UNIT[o.kind].cloak || UNIT[u.kind].hits === 'air') && (!canHit(u, o) || !seenBy(this, u.team, o))) continue;
      const w = (unitRule(o.kind).threat ?? 1) * (o.hp < o.maxHp * .4 ? .75 : 1) * (o === u.target ? .85 : 1);
      const sc = (d + 4) * w; if (sc < bs) { bs = sc; bd = d; best = o; }
    }
    if (!best && bRange > 0) { bd = bRange; for (const b of this.buildings) { if (!b.alive || !isEnemy(b.team, u.team) || (b.air && !canHit(u, b)) || !T.sees(u.team, u.pos.y, b.pos.x, b.pos.z, b.pos.y) /* terrain (J) */) continue; const d = this.distToBox(b, u.pos.x, u.pos.z); if (d < bd) { bd = d; best = b; } } }
    return best;
  }
  aimAt(u: Unit, t: Unit | Building, fromY: number) { const ty = isUnit(t) ? UNIT[t.kind].bodyY : Math.min(t.h * .5, 3), d = Math.hypot(t.pos.x - u.pos.x, t.pos.z - u.pos.z); u.yaw = Math.atan2(t.pos.x - u.pos.x, t.pos.z - u.pos.z); u.pitch += (Math.atan2(ty - fromY, d) - u.pitch) * .3; return ty; }
  /** A guard whose shield is gone and whose health is low breaks off, once, and comes back when the shield has regrown. */
  /** A Veyl guard that has chased someone too far from its post gives up and walks home, so a lone scout cannot drag the garrison into the pit. */
  leash(u: Unit, dt: number) {
    if (u.order.type !== 'guard' || u.pilot) return false; const d = Math.hypot(u.pos.x - u.order.x, u.pos.z - u.order.z);
    if (d > 60) u.leashed = true; else if (d < 12) u.leashed = false; if (!u.leashed) return false;
    u.target = null; u.wind = 0; this.moveTo(u, u.order.x, u.order.z, dt, 1, 1); return true;
  }
  aiFallBack(u: Unit, dt: number) {
    if (u.state === 'flee') { u.timer -= dt; const st = this.ownB(FACTION[u.team].hq, true, u.team)[0]; if (u.timer <= 0 || !st || u.shield > u.maxShield * .7) { u.state = 'idle'; return false; } u.target = null; this.moveTo(u, st.pos.x + ((u.id % 5) - 2) * 2, st.pos.z + ((u.id % 3) - 1) * 3, dt, 3, 1.15); return true; }
    if (u.order.type === 'guard' && this.dir.alarmT <= 0 && u.maxShield && u.shield <= 0 && u.hp < u.maxHp * .4 && !u.fled && this.ownB(FACTION[u.team].hq, true, u.team).length) { u.fled = true; u.state = 'flee'; u.timer = 7; return true; }
    return false;
  }
  /** A Veyl body with nothing to fight: walks its order, or keeps up with whoever it was told to follow. */
  vIdle(u: Unit, dt: number, stop: number, mul: number) {
    const o = u.order; if (o.type !== 'follow') { this.advance(u, dt, stop, mul); return; }
    if (o.lead && !o.lead.alive && o.lead.pilot) { const nb = this.units.find(x => x.alive && x.pilot === o.lead!.pilot && x.team === u.team); if (nb) o.lead = nb; }
    const lead = o.lead?.alive ? o.lead : null; if (!lead) { o.type = 'guard'; o.x = u.pos.x; o.z = u.pos.z; return; }
    const a = u.slot * 2.4, r = 3.2 + (u.slot % 3) * 1.2 + (unitRule(u.kind).heavy ? 2 : 0), tx = lead.pos.x + Math.cos(a) * r, tz = lead.pos.z + Math.sin(a) * r; if (Math.hypot(tx - u.pos.x, tz - u.pos.z) > 1.8) this.moveTo(u, tx, tz, dt, .5, 1.3);
  }
  updateBuildings(dt: number) {
    for (const b of this.buildings) {
      if (!b.alive) continue;
      factionRule(b.team).each?.(this, b, dt);
      if (!b.built) {
        // A site gains health as it goes up but keeps the damage it takes, so shooting a half-built site down works.
        b.progress = Math.min(1, b.progress); if (b.progress > b.pdone) { if (!this.net) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * .9 * (b.progress - b.pdone)); b.pdone = b.progress; } b.obj.scale.y = Math.max(.06, b.progress);
        if (b.progress >= 1) { b.built = true; if (!this.net) b.hp = Math.min(b.maxHp, Math.max(1, b.hp)); b.obj.scale.y = 1; if (b.holo) { this.scene.remove(b.holo); b.holo = null; } if (b.builder) { b.builder.site = null; b.builder.state = 'idle'; b.builder = null; } sfx.built(this.vol(b.pos)); this.stats.built++; this.puff(TMP.copy(b.pos).setY(1.5), 8, 1.8, fac(b.team) === 2 ? M.gS : M.dust, .8, 2.5); bldRule(b.kind).done?.(this, b); this.dir.buildingDone(b); }
        else if ((!factionRule(b.team).grows && (b.team === SIDE.home || this.eco)) && this.needsBuilder(b)) this.assignRigger(b);
        continue;
      }
      if ((fac(b.team) !== 2 && (b.team === SIDE.home || this.eco)) && b.hp < b.maxHp * .7 && this.time - b.lastHit > 6 && this.needsBuilder(b)) this.assignRigger(b);
      if (b.hp < b.maxHp * .5 && fac(b.team) === 0) { b.smokeT -= dt; if (b.smokeT <= 0) { const bad = b.hp < b.maxHp * .25; b.smokeT = bad ? .18 : .4; const fire = bad && Math.random() < .5; this.puff(TMP.set(b.pos.x + R(-b.hx, b.hx) * .6, b.h * R(.6, 1), b.pos.z + R(-b.hz, b.hz) * .6), 1, fire ? 1.1 : 1.5, fire ? M.fire : M.smoke, 2.4, .5); } }
      // A Mother Cap ripens every Bud at once; everything else trains one at a time.
      const br = bldRule(b.kind); if (b.air) { /* flying: no training, no tower */ continue; } const rate = this.rate(b); if (br.hatch) { if (rate) br.hatch(this, b, dt * rate); }
      else if (b.queue.length) { const q = b.queue[0]; q.t -= rate === 1 ? dt : dt * rate; if (q.t <= 0) { b.queue.shift(); const side = !!br.sideDoor && !b.rot; const u = this.spawn(q.kind, b.team, b.pos.x + (side ? b.hx + 1.2 : R(-1, 3)), b.pos.z + (side ? R(-.5, .5) : b.hz + 1.2)); this.puff(TMP.copy(u.pos).setY(1), 4, .8, fac(b.team) ? M.violet : M.dust); if (this.vol(b.pos) > .2) sfx.trained(); this.dir.trained(u); } }
      if (this.truce || !rate) continue;
      bldRule(b.kind).tick?.(this, b, dt);
    }
  }
  /** A site with nobody on it: no builder, a dead one, one a player is driving, or one that has gone off to other work. */
  needsBuilder(b: Building) { const u = b.builder; return !u || !u.alive || u === this.me || !!u.pilot || u.site !== b; }
  assignRigger(b: Building) { let best: Unit | null = null, bd = 1e9; const wk = FACTION[b.team]?.worker; for (const u of this.units) { if (!u.alive || u.team !== b.team || u.kind !== wk || u === this.me || u.pilot || u.site) continue; const d = u.pos.distanceTo(b.pos) + (u.carrying ? 15 : 0); if (d < bd) { bd = d; best = u; } } if (best && (bd < 90 || !b.built)) { best.site = b; b.builder = best; } }

  // ------------------------------------------------------------ render
  render(dt: number) {
    const me = this.me, cam = this.cam, pipe = this.pipe, vm = this.vm; this.drawT = Math.max(0, this.drawT - dt);
    cam.aspect = pipe.w / pipe.h; this.lampDt = dt;
    { const fix = this.duskFix ?? this.story?.dusk, hour = this.hourFix ?? (fix !== undefined ? hourOf(fix) : matchHour(MAP.dusk, this.time)), wx: [string, number] = this.wxFix ? [this.wxFix, 1] : fix !== undefined || this.hourFix !== undefined ? ['clear', 0] : matchWeather(this.wxSalt, this.time, hour); pipe.setSky(hour, wx[0], wx[1]); }
    tickSound(this, this.phase === 'play' || this.phase === 'cut'); tickFeel(this); kitView(this, dt);   // the ear, steps, state cues and low health (src/feel.ts)
    const build = this.phase !== 'menu' && this.tool === 2 && !!me && isWorker(me.kind) && me.alive && !this.tab && this.staticT <= 0, blist = FACTION[me?.team || 0].builds;
    for (const k in this.ghost) { const on = build && blist[this.buildSel] === k; this.ghost[k].visible = on && this.placeOK; this.ghostBad[k].visible = on && !this.placeOK; if (on) { const g = this.placeOK ? this.ghost[k] : this.ghostBad[k]; g.position.copy(this.placePos); g.rotation.y = this.buildRot ? Math.PI / 2 : 0; } }
    holoOK.opacity = .2 + Math.sin(pipe.time * 3) * .05; warnMat.opacity = .6 + Math.sin(pipe.time * 30) * .3;
    const near = !this.tab && !this.cmd.on && this.phase !== 'menu' && me ? me : null, picked = this.cmd.on ? this.cmd.sel : null;
    for (const u of this.units) { u.ring.visible = picked ? picked.has(u) : this.tab && u.team === this.myTeam; u.obj.visible = !u.inside && (u.obj.userData.shim ?? 1) > 0 && !(near && u !== near && u.team === this.myTeam && Math.hypot(u.pos.x - near.pos.x, u.pos.z - near.pos.z) < 1.05); }
    pipe.static = this.staticT > 0 && !this.cmd.on ? lostStatic(this) : 0;   /* after a death the noise lasts DEATH.noise s (src/feel.ts) */ pipe.sat = this.tab ? .8 : 1; if (this.phase === 'menu' || this.phase === 'cut' || this.tab) this.cmd.veil(false, dt);
    for (const k in vm) vm[k].visible = false;
    if (this.phase === 'menu') {
      const a = pipe.time * .07; cam.fov = 46; cam.position.set(Math.sin(a) * 36 + 4, 8 + Math.sin(a * 2) * 2, Math.cos(a) * 36); cam.lookAt(2, 5.5, 0); if (me) this.bodyLayer(me, false);
      this.menuPos.copy(cam.position); this.menuQuat.copy(cam.quaternion);
      cam.updateProjectionMatrix(); cam.updateMatrixWorld(); cam.near = .06; this.lamps(cam.position); pipe.draw(this.scene, cam, V3(0, 0, 0), 120); return;
    }
    if (this.phase === 'cut' && this.shot) {
      pipe.sat = this.cutSat; const sh = this.shake * .05; cam.fov = this.shot.fov; cam.position.copy(this.shot.pos).add(TMP2.set(R(-sh, sh), R(-sh, sh), R(-sh, sh))); cam.lookAt(this.shot.look); if (me) this.bodyLayer(me, false);
      cam.near = .06; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); this.lamps(cam.position); pipe.draw(this.scene, cam, this.shot.look, 130); return;
    }
    if (this.phase === 'over' && bestFrame(this, dt)) return;   // the best moment replay at the end (stage 13, src/flowshow.ts)
    if (this.tab && me) {
      const iso = this.iso, h = 30, w = h * pipe.w / pipe.h; iso.left = -w; iso.right = w; iso.top = h; iso.bottom = -h; iso.updateProjectionMatrix();
      const shift = w * .28; iso.position.set(me.pos.x + shift, 150, me.pos.z + 120); iso.lookAt(me.pos.x + shift, 0, me.pos.z); iso.updateMatrixWorld();
      this.bodyLayer(me, false); this.lamps(iso.position); pipe.draw(this.scene, iso, me.pos, 150); this.hud.update(this, iso); this.bodyLayer(me, true); return;
    }
    if (me) {
      if (me.alive) this.bodyLayer(me, true);
      const sprint = this.keys.has('ShiftLeft') && me.moving && this.ads < .3 && this.crouchK < .5, fv = vfov(this.fovH + fovAdd(me.kind)) /* a low body sees wider (src/seats.ts) */, fovT = (this.hopT > 0 ? fv + 14 : sprint ? fv + 7 : fv) - this.ads * (heldZoom(this) >= 0 ? heldZoom(this) : unitRule(me.kind).shot?.zoom ?? 6) + this.recoil * 1.5 * (1 - this.ads); cam.fov += (this.fitFov(fovT) - cam.fov) * Math.min(1, dt * 10);
      const bobY = me.moving && !OPT.calm ? Math.sin(this.bob) * .035 * (1 - this.ads * .7) : 0, sh = this.shake * .03 * shakeK();   /* Options: camera shake, and Reduce motion turns off head bob (src/options.ts) */
      if (!this.evq) vmTick(this, dt);   // the view model's and camera's springs (src/gunplay.ts), for show
      cam.position.set(me.pos.x + R(-sh, sh), eyeOf(this, me) /* crouch and jump */ + camLift(me.kind) /* a low body's view is drawn higher, src/seats.ts */ + (me.alt || 0) + me.pos.y /* terrain (J) */ + bobY - (OPT.calm ? 0 : eyeDip(this)) + R(-sh, sh), me.pos.z + R(-sh, sh)); cam.rotation.set(this.pitch + camKick(this), this.yaw + Math.PI, Math.sin(this.bob * .5) * (me.moving && !OPT.calm ? .004 : 0) - this.swayX * .6, 'YXZ'); this.fx.view(cam, dt); contactCam(this, cam); seatCam(this, cam, dt); if (!me.alive) deathCam(this, cam);   /* after a death: the turn to face the killer (src/feel.ts) */   /* a close-fighting hit's push (src/sides/show.ts); a seat's lean and a flier's pitch (src/seats.ts) */
      const intro = this.introT > 0 && this.menuPos.y > 2 ? 1 - this.introT / 1.8 : 1;   // no flight in from a menu camera that never stood anywhere (still at the ground in the middle of the map)
      if (intro < 1) { const k = intro * intro * (3 - 2 * intro), q = cam.quaternion.clone(); TMP2.copy(cam.position); cam.position.lerpVectors(this.menuPos, TMP2, k); cam.quaternion.slerpQuaternions(this.menuQuat, q, k); cam.fov = 46 + (fv - 46) * k; if (me.alive) this.bodyLayer(me, k > .9); }
      if (me.alive && this.staticT <= 0 && intro > .92 && this.cmd.z < .015) {
        const pose = vmPose(this);   // rest and aimed poses, bob, sway and the springs (src/gunplay.ts)
        const gun = heldGun(this), rl = this.reloadT > 0 && gun ? Math.sin(Math.min(1, this.reloadT / gun.reload) * Math.PI) : 0, found = this.loot ? heldItem(this) : null;
        if (found && found.kind === 'gun') foundView(this, pose, rl, found); else (unitRule(me.kind).view || factionRule(me.team).view)?.(this, pose, rl, gun || null);
        fitView(this);   // the view model kept out of the middle of the screen (src/seats.ts)
        if (KINDS[me.kind] && !(found && found.kind === 'gun')) sideView(this, dt);   // the Veyl and Gloam weapon's own motion and glow (src/sides/show.ts)
      }
      if (!this.evq) vmFit(this, cam, fv);   // slim HUD (stage 7): the view model drawn with its own field of view, for show
    }
    sideFrame(this, dt);   // thrown globs in the air and the brace's arc guide (src/sides/show.ts), for show
    if (this.loot) lootShow(this, dt);   // drops on the ground, the pick-up card, the slots and the rack panel (src/loot/show.ts)
    // The zoom: the camera is carried from the body's eyes up to the view from above, and what the crew cannot see is hidden on the way.
    const C = this.cmd, up = (!!me || C.caster) && (C.z > 0 || C.zt > 0), above = up && C.z >= ZOOM.lift * .5; let span = 110;
    if (up) { span = C.view(cam); SHARED.uFogD.value *= C.fogK; if (C.z > .015 && me && me.alive) this.bodyLayer(me, false); } else cam.near = .06;
    C.veil(above, dt);
    const held = !up && me ? this.fx.holdApply(cam) : null;   // the kill freeze: the held pose is drawn, then this frame's put back (src/hitfx.ts)
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(); this.lamps(above ? C.focus : cam.position);
    LOD.myTeam = this.myTeam; pipe.draw(this.scene, cam, above ? C.focus : me ? me.pos : V3(), span); held?.();
    if (!up) bestRecord(this, cam);   // the best moment's record of the camera and the bodies near (stage 13, src/flow.ts)
    this.hud.update(this, cam);
    // music follows how hot things are around the player
    if (me) { let hot = this.time - me.lastHit < 6 ? 1 : 0; if (!hot) for (const u of this.units) if (u.team !== this.myTeam && u.alive && Math.abs(u.pos.x - me.pos.x) < 45 && Math.abs(u.pos.z - me.pos.z) < 45) { hot = 1; break; } this.mood += (hot - this.mood) * Math.min(1, dt * (hot ? 2 : .4)); setTheme(fac(this.myTeam)); setMood(this.phase === 'play' ? .25 + this.mood * .75 : .15); }
  }
  private lampDt = 0; private cones = new Map<Prop, THREE.Mesh>();
  /** Every lamp, fire and glowing thing near the camera, handed to the renderer for this frame. All for show. */
  private lamps(c: THREE.Vector3) {
    lampsBegin(); const t = this.pipe.time, me = this.me, far = 95 * 95;
    if (ENV.pool >= .02) {
      for (const b of this.buildings) {
        if (!b.alive || (b.pos.x - c.x) ** 2 + (b.pos.z - c.z) ** 2 > far * 2) continue; const f = fac(b.team), big = Math.max(b.hx, b.hz);
        if (!b.built) { if (f === 0) lamp(b.pos.x, 2.2, b.pos.z, big + 6, WARM, .5); continue; }
        const at = bldRule(b.kind).lamps;
        if (at) for (const [x, y, z, r] of at) { TMP.set(x, y, z).applyMatrix4(b.obj.matrixWorld); lamp(TMP.x, TMP.y, TMP.z, r, WARM, flicker(t, b.id + x, .08)); }
        else if (f === 0) { TMP.set(0, Math.min(3, b.h * .45), (b.rot ? b.hx : b.hz) + 1).applyMatrix4(b.obj.matrixWorld); lamp(TMP.x, TMP.y, TMP.z, big + 8, WARM, flicker(t, b.id, .08)); }
        else lamp(b.pos.x, b.h * .55, b.pos.z, big * 1.3 + 9, f === 1 ? (b.id % 3 ? TEAL : ROSE) : SICK, f === 1 ? .85 + .15 * Math.sin(t * 1.3 + b.id) : .7 + .2 * Math.sin(t * 2.1 + b.id));
        // a building on fire lights the yard round it
        if (f === 0 && b.hp < b.maxHp * .5) lamp(b.pos.x, b.h * .8, b.pos.z, big + 12, FIRE, (b.hp < b.maxHp * .25 ? 1.3 : .7) * flicker(t, b.id * 3, .45));
      }
      for (const u of this.units) {
        if (!u.alive || u === me || (u.pos.x - c.x) ** 2 + (u.pos.z - c.z) ** 2 > far * .35) continue; const L = unitRule(u.kind).lamp; if (!L) continue;
        const s = Math.sin(u.obj.rotation.y), q = Math.cos(u.obj.rotation.y); lamp(u.pos.x + s * L[1], L[0], u.pos.z + q * L[1], L[2], L[3], L[4]);
      }
      // what you are driving carries a lamp that lights the ground ahead of it
      if (me && me.alive && !this.tab && !this.cmd.on && this.phase !== 'menu' && this.phase !== 'cut') { const f = fac(me.team), s = Math.sin(this.yaw), q = Math.cos(this.yaw); lamp(me.pos.x + s * 3.2, UNIT[me.kind].eye * .7, me.pos.z + q * 3.2, f === 2 ? 8 : 11, f === 0 ? HEAD : f === 1 ? TEAL : SICK, f === 2 ? .7 : 1.1); }
      for (const o of this.ores) { if (o.amount <= 0 || (o.pos.x - c.x) ** 2 + (o.pos.z - c.z) ** 2 > far * .5) continue; lamp(o.pos.x, 1.6, o.pos.z, 7, ORE, .55 + .08 * Math.sin(t * 1.7 + o.pos.x)); }
      for (const p of this.props) { if (!p.alive || (p.kind !== 'crystal' && p.name !== 'Floodlight') || (p.x - c.x) ** 2 + (p.z - c.z) ** 2 > far) continue; if (p.name === 'Floodlight') { lamp(p.x, 6.8, p.z, 18, FLOOD, 1.1 * flicker(t, p.id, .05)); if (!this.cones.has(p)) { const m = makeCone(); m.position.set(p.x, 6.7, p.z); this.scene.add(m); this.cones.set(p, m); } } else lamp(p.x, p.y0 + Math.min(3, p.h * .5), p.z, p.r * 1.6 + 5, ORE, .5); }
    }
    // the air under a floodlight shows its light as a cone, more so the thicker the air is
    CONEU.uK.value = LAMP_ON.value ? Math.min(.5, ENV.pool * (.2 + ENV.mist * 5 + Math.max(0, ENV.fogK - 1.2) * .06)) : 0;
    for (const [p, m] of this.cones) { if (!p.alive) { this.scene.remove(m); this.cones.delete(p); } else m.visible = CONEU.uK.value > .01; }
    lampsCommit(c, this.lampDt); this.lampDt = 0;
  }
  /** Split screen halves are very wide or very tall. This keeps the view from stretching in the first and from feeling boxed in in the second. */
  fitFov(fov: number) { const a = this.pipe.w / this.pipe.h; return a > 2.6 ? 2 * Math.atan(Math.tan(fov * Math.PI / 360) * 2.6 / a) * 180 / Math.PI : a < 1.2 ? fov + 9 : fov; }
  /** Stops a reload part way (sprinting does, and a weapon swap will): the magazine keeps what it had. */
  cancelReload() { if (this.reloadT > 0 && !this.evq) stopReload(); this.reloadT = 0; }
  /** The gun in the hands: the drawn found gun's numbers (src/loot/play.ts), else the body's own. */
  weapon() { return heldGun(this); }
}
export { UNIT, BLD, BUILDABLE, OUTPOST };

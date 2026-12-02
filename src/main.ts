// Boot, input, the frame loop, and the menu screens.
import { ARC_OPT } from './arc';
import { KIT, CHARGED } from './kit';
import { kitState, meterOf, pidOf } from './kitplay';
import { KITSHOW } from './kitshow';
import { opt as feelOpt } from './hitfx';
import { CAREER, CHALLENGES, VARIANTS, RULES, closeMatch, loadCareer, setRules, type Ctx } from './career';
import { placeCover } from './cover';
import { TER, MADE } from './terrain';
import { openMaker } from './mapmaker';
import { usePlan, planMap } from './mapcode';
import * as THREE from 'three';
import { emblem } from './emblems';
import { Pipeline, ViewPipe, V3, makeSky, TX, M, SHARED, offDice } from './gfx';
import { LOD } from './meshes';
import { plainBody } from './core/plain';
import { LAMP_ON, LAMP_N, NOW, setLight } from './light';
import * as MD from './models';
import { GLOAM_BUILDINGS, bloomPatch } from './factions/gloam/look/art';
import { Game } from './game';
import { Hud, HUDSET } from './hud';
import { initAudio, setVolume, setMusic, audioSeat, hush, soundsReady, sfx } from './audio';
import { wheelGuns, savedRack, serverRack, lootBring, setRackHook, OFFLINE_PID, lootOf, carryOf } from './loot/play';
import { itemCode } from './loot/items';
import { pickStore, RackSave, BrowserStore } from './loot/save';
import { addCounts, addItem, takeOff, scrap as scrapRack, gunId, ACHIEVEMENTS } from './loot/rack';
import { drawRack, rackClick, bringStrip, type RackSource } from './loot/front';
import { rackCounts } from './career';
import { keyFor, keepKey, lobbyGunsPref } from './ranked';
import { LocalMatch, SplitMode } from './split';
import { TURNS, VAST, MAPS, UNIT, BLD, UPGRADES, TRAINS, UNIT_NEEDS, DIFFS, Kind, BKind, mapCode, validMap, rollMap, baseOf, sizeOf, MAP, FACTION, SIDE, STORY, setSides, setSidesCode, setTeamGame, sidesCode, fac, foeOf, isWorker } from './data';
import { MISSIONS, STORY_JOBS, ACTS, missionSides, charterTeam, fromOldSave, Mission } from './campaign';
import { CUTS, CutPlayer } from './cutscene';
import { Net, Lobby } from './net';
import { watchInit, watchFrame } from './watch';
import { treeHtml, treeTabs } from './tree';
import { TEAM_LAYOUTS } from './teammaps';
import { isFriend, planTeams, type TeamPlan } from './core/sides';
import { MOVED } from './sides/table';
import { PAD_ACTS, padKey, padStep, padState, padGlyph, padLetter, loadPad, savePad } from './padmap';
import { defineBuildings, unitRule, bldRule } from './core/registry';
import { defineAbilities, abilitiesOf, abilityOf, useAbility, whyNot } from './core/ability';
import { artGate, artSoon } from './artgate';
import { artHas } from './artfiles';
import { TouchPad, TouchPref, touchDevice, touchWords } from './touch';
import { board, bestOf, aimPing, pingsNow, eventsOf, faceAt, openGround, holdMatch, holding } from './flow';
import { playBest, stopBest, replaying, holdBest } from './flowshow';
import { KB, FP_BINDS, CMD_BINDS, fk, ck, logical, keyText, keyRaw, KEYNAME, rebind, loadKeys, cmdBound, KEYS_VER, fpBinds, fpMap, fixedKeys, CLASSIC_CHARGE, type Layout, type AbKeys } from './keys';
import { FOV } from './gunplay';
import { pingHud, pingOf } from './netping';
import { remoteBits, remoteLift, remoteSquash } from './netmove';
import { OPT, loadOpts, saveOpts, AutoQuality, cmPerTurn, colorSet, flashK, INPUT, stick, dz, padLook, slowNow, type Sec } from './options';
import { buildOptions } from './optpage';
import { startSubs, subsFrame, clearSubs } from './subs';
import { PORTRAIT as VEYL_PORTRAIT } from './factions/veyl/look/figures';
import { rangeMission, foeSide, isRange, rangeOf, RANGE, type RangeStart } from './range';
import { initRangeUi, openRangeMenu, closeRangeMenu, rangeFrame, rangeTip, rangePlate, pickerOpen, dropPicker } from './rangeui';
import { RACK_TRY } from './loot/front';
import { HOLDERS, codeParts } from './loot/items';
import { sideOfCode } from './loot/rack';

THREE.ColorManagement.enabled = false;
const $ = (id: string) => document.getElementById(id)!;
const canvas = $('c') as HTMLCanvasElement;
const pipe = new Pipeline(canvas);
// Player two's HUD in split screen is a copy of the first, made before the first one fills itself in.
const hudEl2 = $('hud').cloneNode(true) as HTMLElement; hudEl2.querySelector('#chat')?.remove(); hudEl2.classList.add('p2');
{ const j = document.createElement('div'); j.className = 'p2join c out'; j.id = 'p2join'; hudEl2.appendChild(j); }
$('hud').after(hudEl2);
{ const bar = document.createElement('div'); bar.id = 'splitBar'; hudEl2.after(bar); }
const hud = new Hud(), hud2 = new Hud(hudEl2);
const view1 = new ViewPipe(pipe), view2 = new ViewPipe(pipe);
/** Split screen: the match both halves are playing, and player two's copy of the game. */
let split: LocalMatch | null = null, game2: Game | null = null, splitSide = true, splitVs = false;
/** The Options page's sections (src/optpage.ts), once built. */
let optPage: { sync: () => void; open: (sec: Sec) => void } | null = null;
/** Auto picture quality (stage 10): the level Auto is on now (1 Low, 2 Medium, 3 High) and its stepper (src/options.ts AutoQuality). */
let autoLv = 2; const autoQ = new AutoQuality();
/** The picture quality level in use: the one picked, or Auto's. */
const lv = () => gfxI || autoLv;
/** True when the browser would not lock the mouse, so the game runs with a free cursor instead. */
let freeMouse = false;
/** Touch controls: whether they are showing, and the player's choice (auto follows the device). */
let touchOn = false, touchPref: TouchPref = 'auto';

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  // Phones have tiny, dense screens and slow graphics chips: draw at no more than one pixel per CSS pixel there.
  // High draws every pixel of a sharp screen, up to 1440 lines. Auto stops at 1080 lines so it has room to hold its frame rate.
  const top = gfxI === 3 && !touchOn, sc = Math.min(Math.min(window.devicePixelRatio || 1, touchOn ? 1 : top ? 2 : 1.5), (top ? 1440 : 1080) / h) * (lv() === 1 ? .6 : lv() === 2 ? .8 : 1);
  if (split && game2) {
    const vw = splitSide ? w / 2 : w, vh = splitSide ? h : h / 2; pipe.resize(vw * sc, vh * sc, w * sc, h * sc);
    const W = pipe.w, H = pipe.h; view1.rect = splitSide ? [0, 0, W, H] : [0, pipe.ch - H, W, H]; view2.rect = splitSide ? [pipe.cw - W, 0, W, H] : [0, 0, W, H];
    hud.setSize(vw, vh); hud2.setSize(vw, vh, splitSide ? w / 2 : 0, splitSide ? 0 : h / 2); return;
  }
  pipe.resize(w * sc, h * sc); hud.setSize(w, h);
}

/** Renders a small head-and-shoulders picture of every unit kind of all three factions for the HUD. A faction whose art has not come
 *  yet gets pictures of its built-in stand-in shapes, so no card is ever empty, and is drawn again once its art is here (see fresh()). */
const OLD_KINDS = ['rigger', 'linesman', 'breacher', 'gantry', 'longshot', 'patch', 'cantor', 'lancer', 'warden', 'tender', 'grazer', 'snapper', 'quillback', 'blister', 'mulcher'];
const PORTRAIT_AS: Record<string, string> = { gantryflak: 'gantry' };
const portraitArt = new Set<number>(); const PBOX = new THREE.Box3();
/** The shared shader values as they stand before any match has run (taken at the first drawing), put back for each later drawing:
 *  a match moves them every frame (rim light, mist, cloud shade), and a picture drawn under a match's values came out white. */
let SHARED0: [any, any][] | null = null;
const sharedSwap = (to: [any, any][]): [any, any][] => to.map(([u, v]) => { const was = (u.value as any)?.clone ? u.value.clone() : u.value; if ((u.value as any)?.copy && v?.clone) u.value.copy(v); else u.value = v; return [u, was]; });
/** Where to aim and how far back to stand: the old fifteen keep their hand-set framing, the new Veyl use stream F's table, and the rest
 *  are framed from their own size, the top four fifths of the body. */
function framing(kind: Kind, obj: THREE.Object3D): { y: number; dist: number } {
  const st = UNIT[kind], gl = st.team === 2;
  if (OLD_KINDS.includes(kind)) return { y: st.headY * (kind === 'breacher' ? 1.0 : gl ? .8 : .97), dist: st.headY * 1.5 + (kind === 'warden' ? 2 : kind === 'mulcher' ? 3.2 : gl ? 1.3 : .3) };
  if (VEYL_PORTRAIT[kind]) return VEYL_PORTRAIT[kind];
  obj.updateMatrixWorld(true); PBOX.setFromObject(obj); const top = Math.max(.6, PBOX.max.y), lo = Math.max(0, PBOX.min.y), w = Math.max(PBOX.max.x - PBOX.min.x, PBOX.max.z - PBOX.min.z);
  const span = Math.max(1.1, (top - lo) * .8, w * .55);
  return { y: top - span * .45, dist: span / (2 * Math.tan(15 * Math.PI / 180)) * 1.05 + w * .25 };
}
/** Draws the small pictures the minimap and the full map use in place of squares and dots: each kind of body and building seen from
 *  straight above, on a clear ground. A kind is drawn twice, on a black sheet and on a grey one, and the two pictures taken apart give
 *  what is the figure and what is ground (so the ink line and the shading come through, and nothing has to be guessed from a colour).
 *  Called from portraits(), under its noon light and with its shared values already set. */
const ICON_PX = 112;
function mapIcons(keys: string[]) {
  const scene = new THREE.Scene(), sheet = new THREE.MeshBasicMaterial({ color: 0 }), ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), sheet); ground.rotation.x = -Math.PI / 2; ground.position.y = -.03; scene.add(ground);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 300); cam.up.set(0, 0, -1);
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = ICON_PX; const tc = tmp.getContext('2d', { willReadFrequently: true })!;
  pipe.resize(ICON_PX, ICON_PX);
  const shot = (obj: THREE.Object3D, lift = 0): HTMLCanvasElement | null => {
    obj.position.set(0, lift, 0); obj.rotation.set(0, 0, 0); scene.add(obj); obj.updateMatrixWorld(true); PBOX.setFromObject(obj);
    if (!isFinite(PBOX.min.x) || PBOX.max.x - PBOX.min.x < .01) { scene.remove(obj); return null; }
    const cx = (PBOX.min.x + PBOX.max.x) / 2, cz = (PBOX.min.z + PBOX.max.z) / 2, half = Math.max(PBOX.max.x - PBOX.min.x, PBOX.max.z - PBOX.min.z) / 2 * 1.1 + .15;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.updateProjectionMatrix(); cam.position.set(cx, PBOX.max.y + 40, cz); cam.lookAt(cx, 0, cz); cam.updateMatrixWorld();
    const grab = (col: number) => { sheet.color.setHex(col); pipe.draw(scene, cam, V3(cx, 0, cz), half * 2); tc.clearRect(0, 0, ICON_PX, ICON_PX); tc.drawImage(canvas, 0, 0, ICON_PX, ICON_PX); return tc.getImageData(0, 0, ICON_PX, ICON_PX); };
    const A = grab(0x000000), B = grab(0x9a9a9a), a = A.data, b = B.data; scene.remove(obj);
    const lum = (d: Uint8ClampedArray, i: number) => d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11, span = Math.max(8, lum(b, 0) - lum(a, 0));
    let solid = 0;
    for (let i = 0; i < a.length; i += 4) { const al = Math.max(0, Math.min(1, 1 - (lum(b, i) - lum(a, i)) / span)), k = al > .04 ? 1 / al : 0; a[i] = Math.min(255, a[i] * k); a[i + 1] = Math.min(255, a[i + 1] * k); a[i + 2] = Math.min(255, a[i + 2] * k); a[i + 3] = al < .12 ? 0 : al * 255; if (al > .5) solid++; }
    // nothing seen through to the ground anywhere (the two pictures came out the same: a draw that did not happen) is no picture at all, and
    // the map draws its plain square instead (a figure is framed with room round it, so a real one never fills the whole square)
    if (solid < 30 || solid > ICON_PX * ICON_PX * .97) return null;
    tc.putImageData(A, 0, 0);
    // an ink line round the whole figure, the way the game draws one: the figure's own shape in ink, laid a little to every side under it
    const ink = document.createElement('canvas'); ink.width = ink.height = ICON_PX; const ic = ink.getContext('2d')!; ic.drawImage(tmp, 0, 0); ic.globalCompositeOperation = 'source-in'; ic.fillStyle = '#17100e'; ic.fillRect(0, 0, ICON_PX, ICON_PX);
    const out = document.createElement('canvas'); out.width = out.height = ICON_PX; const oc = out.getContext('2d')!; for (let i = 0; i < 8; i++) oc.drawImage(ink, Math.cos(i * .7854) * 2.6, Math.sin(i * .7854) * 2.6); oc.drawImage(tmp, 0, 0); (out as any).half = half; return out;
  };
  const idle: ((t: number) => void)[] = [];
  for (const key of keys) {
    if (key.startsWith('b:')) { let o: THREE.Object3D | null = null; try { o = bldRule(key.slice(2) as BKind).model?.(idle) ?? null; } catch { o = null; } if (!o) continue; const c = shot(o); if (c) hud.icons[key] = c; continue; }
    const kind = key as Kind, as = (PORTRAIT_AS[kind] || kind) as Kind; let m: MD.Model | null = null; try { m = unitRule(as).figure?.() ?? MD.unit(as); } catch { try { m = MD.unit(as); } catch { m = null; } }
    if (!m) continue; if (m.rig?.flash) m.rig.flash.visible = false; const c = shot(m.obj); if (c) hud.icons[kind] = c; }
  sheet.dispose(); ground.geometry.dispose();
}
let iconArt = '-';
const iconQ: string[] = []; let iconT = 0, frameMs = 100;
function queueIcons(units: Kind[]) {
  for (const k of units) if (!iconQ.includes(k)) iconQ.push(k);
  // Buildings are drawn again whenever a faction's art has arrived since the last time, since a building has no faction written on it.
  const have = [0, 1, 2].filter(f => artHas([f])).join('');
  if (have !== iconArt) { iconArt = have; for (const k of Object.keys(BLD)) if (!iconQ.includes('b:' + k)) iconQ.push('b:' + k); }
}
/** Draws the next few queued map pictures (`all` draws every one left). Each takes two small renders, so a few per quarter second. */
function pumpIcons(all = false) {
  if (!iconQ.length) return; const now = performance.now(); if (!all && now - iconT < 250) return;
  // Only when the page has time to spare: it is drawing (a page told not to draw, such as a test, has no map to show) and its frames
  // are quick. A slow page (joining a big match, or a weak machine) gets one picture every few seconds instead, so it never falls behind.
  if (!all && (game.noRender || document.hidden || (frameMs > 40 && now - iconT < 4000))) return; iconT = now;
  if (!all) { const here = new Set<string>([...game.units.map(u => u.kind as string), ...game.buildings.map(b => 'b:' + b.kind)]); iconQ.sort((a, b) => (here.has(b) ? 1 : 0) - (here.has(a) ? 1 : 0)); }
  const keys = iconQ.splice(0, all ? iconQ.length : frameMs > 40 ? 1 : 2);
  try { studio(ICON_PX, () => offDice(() => mapIcons(keys))); } catch (e) { console.warn('map pictures', e); }
  pipe.w = 0; resize();
}
/** Runs picture-taking work (portraits, map pictures) under the same noon light, with the match's lamps, detail switch and screen
 *  flash set aside, and puts everything back afterwards. */
function studio(size: number, fn: () => void) {
  pipe.resize(size, size);
  // Every picture under the same noon light, whatever hour and weather the match before left set.
  // and with the match's lamps off: they stand at world spots, and one near the middle of the map lit a picture white.
  const was = { ...NOW }, lamps = LAMP_N.value; setLight(12, 'clear', 0); LAMP_N.value = 0;
  const shared = Object.values(SHARED).filter((u: any) => u && 'value' in u && !(u.value?.isTexture) && !Array.isArray(u.value)) as any[];
  if (!SHARED0) SHARED0 = shared.map(u => [u, u.value?.clone ? u.value.clone() : u.value]);
  const back = sharedSwap(SHARED0);
  // Always the near model: a 236 pixel picture is small enough that the detail switch would pick the far one (a pale shape).
  const lodWas = LOD.force; LOD.force = 0;
  // and no screen flash or static: the pipeline's flash is a whole-screen whiten, and a blast on the menu's backdrop can set it.
  const pv = { flash: pipe.flash, static: pipe.static, sat: pipe.sat }; pipe.flash = 0; pipe.static = 0; pipe.sat = 1; pipe.studio = true;
  try { fn(); } finally { pipe.studio = false; LOD.force = lodWas; Object.assign(pipe, pv); sharedSwap(back); setLight(was.hour, was.wx, was.w); LAMP_N.value = lamps; }
}
function portraits(redo = false, only?: Kind[]) {
  // Called as each match starts: no screen flash carries over from the menu or the match before.
  if (redo) pipe.flash = 0;
  const todo = only || (Object.keys(UNIT) as Kind[]).filter(k => { const f = UNIT[k].team ?? 0; return f >= 0 && f <= 2 && (!hud.portraits[k] || (!portraitArt.has(f) && artHas([f]))); });
  if (!todo.length) return;
  const scene = new THREE.Scene(); scene.add(makeSky());
  const cam = new THREE.PerspectiveCamera(30, 1, .1, 4000);
  studio(236, () => { for (const kind of todo) {
    // A kind that is another kind set up differently (the Gantry braced as flak) wears that kind's figure.
    const as = (PORTRAIT_AS[kind] || kind) as Kind;
    let m: MD.Model; try { m = unitRule(as).figure?.() ?? MD.unit(as); } catch { try { m = MD.unit(as); } catch { m = plainBody(kind); } }
    m.obj.rotation.y = .5; m.obj.position.set(0, 0, 0); scene.add(m.obj);
    if (m.rig?.flash) m.rig.flash.visible = false; if (m.rig?.pack) m.rig.pack.visible = false;
    const P = framing(as, m.obj);
    cam.position.set(0, P.y + .15, P.dist); cam.lookAt(0, P.y, 0); cam.updateMatrixWorld();
    pipe.draw(scene, cam, V3(0, 0, 0), 8);
    hud.portraits[kind] = canvas.toDataURL('image/jpeg', .85);
    scene.remove(m.obj);
  } });
  // The map's small pictures: every body and building of the factions whose art is here, seen from straight above (see mapIcons).
  // They are queued and drawn a few at a time while the game runs (pumpIcons), so a page is not held up drawing them all at once.
  queueIcons(todo);
  for (const f of [0, 1, 2]) if (artHas([f])) portraitArt.add(f);
  if (redo) resize();
}

portraits(); hud2.portraits = hud.portraits; hud2.icons = hud.icons;
pipe.w = 0; resize();
// Multiplayer is open from the first launch: friends who want to play together should not have to finish the story first.
let front: 'home' | 'in' = 'home';   // which part of the front end shows: Home (the opening screen) or the tabbed screens
const heroPick = crypto.getRandomValues(new Uint8Array(1))[0] % 3;   // Home's background: one of the three sides' heroes, new on each load (crypto, so the game dice are untouched)
const SIDE_LONG = ['Ironhold Charter', 'Veyl Chorus', 'The Gloam'], HERO = ['Gantry', 'Warden', 'Mulcher'];
let camp = 0, sideDone = 0, mpOpen = true, mode = 'camp', jobI = 0, pname = '', srv = '';
/** Story jobs after which an old save that still had multiplayer locked opens it: the end of Act 1. */
const MP_AFTER = 14;
let net: Net | null = null;
/** Rebindable actions: [what the game code listens for, label]. A player's choice is stored as action code to physical key. */
/** The player's rack of guns (src/loot): see the loader near the game loop. */
let rackSave: RackSave | null = null, rackWhy = '';
let gfxI = 0, cbOn = false, optsOpen = false, rackTab = false, fpsN = 0, fpsT = 0; const fpsQ = new AutoQuality();
let vars: string[] = ['cover'];   // match variants switched on for skirmishes (src/career.ts); the cover kit is on until switched off
let diffI = 1, mapI = 0, sideI = 0, foeI = 0, sens = 1, vol = .5, mus = true, curX = .5, moved = false;
/** Options: the field of view across a 16:9 screen, in degrees, and the mouse speed while aimed down the sights, as a multiple (src/gunplay.ts). */
let fovH = FOV.def, adsSens = 1;
/** slim HUD (stage 7): Options for the HUD's size (HUDSET in src/hud.ts) and the view model's size (0 small, 1 normal, 2 large; VMFOV in src/gunplay.ts). */
let vmSize = 1, hudReady = false; const HINTS = ['always', 'first', 'never'] as const;
try { const o = JSON.parse(localStorage.getItem('ore-else') || '{}'); if (o.d >= 0 && o.d < 3) diffI = o.d; if (typeof o.mo === 'number' && o.mo >= 0 && o.mo <= 1) feelOpt.motion = o.mo; /* the motion setting (stage 8b dial; its slider comes later) */ if (Array.isArray(o.vr)) vars = VARIANTS.map(v => v.id).filter(id => o.vr.includes(id) || (id === 'cover' && !o.cv)); /* a save from before the cover kit gets it on */ if (o.side >= 0 && o.side < 3) sideI = o.side; if (o.vs >= 0 && o.vs < 3) foeI = o.vs; else if (sideI) foeI = 2; else if (o.foe === 1) foeI = 1; if (validMap(o.map)) mapI = o.map % 100; if (o.st >= 2 && o.st <= 5) { if (o.camp > 0) camp = Math.min(STORY_JOBS, o.st < 5 ? fromOldSave(o.camp, o.st) : o.camp); if (o.sd > 0) sideDone = o.sd | 0; if (o.ore > 0) STORY.oreTotal = o.ore; } else if (o.camp > 0) camp = [0, 1, 2, 3, 3, 8][Math.min(5, o.camp)]; if (o.mp) mpOpen = true; if (o.mode === 'skirm') mode = 'skirm'; if (o.tp === 'on' || o.tp === 'off') touchPref = o.tp; if (typeof o.name === 'string') pname = o.name.slice(0, 14); if (typeof o.srv === 'string') srv = o.srv.slice(0, 200); if (o.s > 0) sens = o.s; if (o.v >= 0) vol = o.v; if (o.m === false) mus = false; if (o.q >= 0 && o.q < 4) gfxI = o.q | 0; cbOn = !!o.cb; loadOpts(o.op); loadPad(o.pb); if (o.fps && !(o.op && 'fps' in o.op)) OPT.fps = 1; if (cbOn && !(o.op && 'colors' in o.op)) OPT.colors = 1; splitSide = o.ss !== 0; if (o.side === 1) sideI = 1; loadKeys(o.k, o.kc, o.kl, o.kv, o.kx, o.ka); if (o.fov >= FOV.min && o.fov <= FOV.max) fovH = o.fov; if (o.as >= .3 && o.as <= 2) adsSens = o.as; if (o.hs >= .7 && o.hs <= 1.3) HUDSET.scale = o.hs; if (o.sa >= 0 && o.sa <= .08) HUDSET.safe = o.sa; if (HINTS.includes(o.hm)) HUDSET.hints = o.hm; if (o.hn > 0) HUDSET.matches = o.hn | 0; if (o.vz >= 0 && o.vz <= 2) vmSize = o.vz | 0; if (o.ag >= 0 && o.ag < 3) ARC_OPT.mode = o.ag | 0; } catch (e) { /* storage is optional */ }
const save = () => { try { localStorage.setItem('ore-else', JSON.stringify({ mo: feelOpt.motion, d: diffI, map: mapI, camp, st: 5, sd: sideDone, ore: Math.floor(STORY.oreTotal), mp: mpOpen, mode: mode === 'multi' ? 'camp' : mode, name: pname, srv, s: sens, v: vol, m: mus, q: gfxI, cb: cbOn, op: saveOpts(), pb: savePad(), ss: splitSide ? 1 : 0, side: sideI, vs: foeI, vr: vars, cv: 1, k: KB.fp, kx: KB.fx, ka: KB.ab, kc: KB.cmd, kl: KB.layout, kv: KEYS_VER, fov: fovH, as: adsSens, tp: touchPref, hs: HUDSET.scale, sa: HUDSET.safe, hm: HUDSET.hints, hn: HUDSET.matches, vz: vmSize, ag: ARC_OPT.mode })); HUDSET.onCount = save; } catch (e) { /* storage is optional */ } };
jobI = Math.min(camp, STORY_JOBS - 1);
const jobOpen = (i: number) => i < STORY_JOBS ? i <= camp : camp >= (MISSIONS[i].opens || 0);
const jobDone = (i: number) => i < STORY_JOBS ? i < camp : !!(sideDone & (1 << (i - STORY_JOBS)));
/** The faction each foe button picks, in button order: the Veyl, the Gloam, Ironhold. */
const FOE_FAC = [1, 2, 0];
/** Which faction holds each end in a skirmish, as [yard, outpost]. Ironhold players take the yard; anyone else takes the outpost and their foe
 *  takes the yard. Split screen versus puts player one at the yard. Campaign jobs are always Ironhold against the Veyl. */
const sidesWanted = (versus = false): [number, number] => mode !== 'skirm' ? missionSides(MISSIONS[jobI]) : versus ? [sideI, FOE_FAC[foeI]] : sideI === 0 ? [0, FOE_FAC[foeI]] : [FOE_FAC[foeI], sideI];
const wantCode = () => { const [h, o] = sidesWanted(); return h * 3 + o; };
/** The kind of game on a map with more than two starts (Crossing, Wheel): an index into TEAM_LAYOUTS for its start count, 0 for one on one. */
let teamI = 0;
const startsHere = () => MAPS[baseOf(mapI)]?.ring || 0;
/** The team game the menu asks for, or null for a plain one on one. The player holds start 0 as Ironhold and the far start otherwise
 *  (as in a one on one); allies play the player's faction; the other side plays the faction picked under "Against", and in a free for all
 *  the other starts take turns between that faction and the third. */
function teamPlan(): TeamPlan | null {
  if (mode !== 'skirm') return MISSIONS[jobI]?.team || null;   // a story team job (Common Ground, Three Voices) brings its own start layout
  const n = startsHere(), L = mode === 'skirm' && n ? TEAM_LAYOUTS[n]?.[teamI] : null; if (!L || teamI <= 0) return null;
  const me = sideI === 0 ? 0 : n / 2, foe = FOE_FAC[foeI], others = [foe, [0, 1, 2].find(f => f !== foe && f !== sideI) ?? [0, 1, 2].find(f => f !== foe)!], facs: number[] = Array(n).fill(-1); let e = 0;
  for (const grp of L.teams) { const mine = grp.includes(me); for (const s of grp) facs[s] = mine ? sideI : L.teams.length === 2 ? foe : others[e++ % 2]; }
  return { n, groups: L.teams.map(t => t.slice()), facs };
}
/** The old raid match: Ironhold at the yard against a Veyl outpost that breeds raids for free and builds nothing. Off by default, since a
 *  skirmish now runs both economies; the menu's "Raid the Veyl outpost" button turns it on, and only while the player is Ironhold. */
let raid = false;
const raidOn = () => raid && mode === 'skirm' && sideI === 0 && foeI === 0 && teamI <= 0;
const teamKey = () => JSON.stringify([teamPlan(), raidOn()]);
/** Every faction in the match the menu would start: two in a one-on-one, up to three in a team game. Their art comes before it starts. */
const matchFacs = () => { const tp = teamPlan(); return tp ? [...new Set(tp.facs)] : sidesWanted(); };
let builtTeam = 'null';
const setWanted = () => { const tp = teamPlan(); if (!tp || !setTeamGame(tp)) setSides(...sidesWanted()); builtTeam = teamKey(); };
const want = () => { setWanted(); STORY.charter = mode === 'skirm' ? -1 : charterTeam(MISSIONS[jobI]); return want0(); };
/** The skirmish map with its turn: a Vast map is turned a new way for every new match (see rollMap). `__ore.turn` pins it, for tests and pictures. */
/** A hidden start can be switched on for any size but Vast (which always has one), on the maps that can be turned, in a match of two sides. */
const hidOK = () => sizeOf(mapI) !== VAST && validMap(mapI % 100 + 100) && teamI <= 0;
/** The variants this match is played with: only a skirmish against bots on this screen has any. */
const varsNow = (solo = true) => solo && mode === 'skirm' && !raidOn() ? vars.filter(v => v !== 'hid' || hidOK()) : [];
let playMap = 0; const reroll = (solo = true) => { const v = varsNow(solo), turn = (window as any).__ore?.turn | 0; setRules(v); playMap = v.includes('hid') ? mapI % 100 + 100 * (turn >= 1 && turn <= TURNS ? turn : 1 + Math.floor(Math.random() * TURNS)) : rollMap(mapI, turn); };
const ctxNow = (): Ctx => ({ side: sideI, foe: FOE_FAC[foeI], map: mapI, diff: diffI, vars: varsNow() });
const want0 = () => mode !== 'skirm' ? { d: DIFFS[MISSIONS[jobI].diff], map: MISSIONS[jobI].map, m: MISSIONS[jobI], eco: false } : { d: DIFFS[diffI], map: playMap, m: null, eco: !raidOn() };
reroll();
let game = new Game(pipe, hud, want().d, want().map, want().m, null, want().eco); game.sens = sens;
window.addEventListener('resize', resize);

// ---------------------------------------------------------------- input
const locked = () => document.pointerLockElement === canvas;
const live = () => game.phase === 'play' || game.phase === 'card';
let lastCode = '';
let rebinding = '';
const chat = $('chat') as HTMLInputElement;
const chatClose = () => { chat.hidden = true; chat.value = ''; chat.blur(); };
chat.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { const t = chat.value.trim(); if (t && game.net) game.net.cmd('ch', t); chatClose(); } else if (e.key === 'Escape') { e.preventDefault(); chatClose(); } });
chat.addEventListener('keyup', e => e.stopPropagation()); chat.addEventListener('blur', () => { chat.hidden = true; });
addEventListener('keydown', e => {
  if (replaying(game) && (e.code === 'Space' || e.code === 'Escape' || e.code === 'Enter')) { e.preventDefault(); stopBest(game); return; }   // the best moment replay is skipped (stage 13)
  // Each view has its own set of keys: first person reads its bindings as the actions they are for, the command view reads the key
  // itself and looks its bindings up (src/keys.ts), so the set in use switches when the view does.
  const code = game.cmd.on ? e.code : logical(e.code);
  if (rebinding) return;
  if (cutP.on) { e.preventDefault(); if (e.code === 'Escape') skipCuts(); else if (!e.repeat && (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight')) cutP.next(); return; }
  if (split && game2 && !padTwo && logical(e.code) === e.code && P2KEYS[e.code]) { if (live()) { e.preventDefault(); const k = P2KEYS[e.code]; if (k === 'Tool') { if (!e.repeat) game2.pressed.add(game2.tool === 2 ? 'Digit1' : 'Digit2'); } else if (k === 'Wheel-' || k === 'Wheel+') { if (!e.repeat) game2.wheel = k === 'Wheel+' ? 1 : -1; } else if (k === 'Mouse0' || k === 'Mouse2') { if (!e.repeat) game2.pressed.add(k); if (k === 'Mouse0') game2.lmb = true; else game2.rmb = true; } else if (k.startsWith('Look')) look2.add(k); else { if (!e.repeat) game2.pressed.add(k); game2.keys.add(k); } p2Seen = true; } return; }
  if (game.net && !split && game.phase === 'play' && code === 'Enter') { e.preventDefault(); game.keys.clear(); chat.hidden = false; chat.focus(); return; }
  // Ctrl and a number keeps a control group, Ctrl+A picks the army, F1 and F2 pick idle workers and the army: the browser's own uses of those keys are held back during play.
  const rts = (e.ctrlKey && (/^Digit\d$/.test(e.code) || e.code === 'KeyA')) || e.code === 'F1' || e.code === 'F2' || (game.cmd.on && cmdBound(e.code));
  // Left Ctrl is the crouch in first person: while it is held the browser's own Ctrl shortcuts are held back too (all but Ctrl+W, Ctrl+T and
  // Ctrl+N, which a page cannot stop; Options says so).
  const crouchCtrl = e.ctrlKey && !game.cmd.on && fk('ControlLeft') === 'ControlLeft';
  keysUsed();
  if (live()) { if ((!e.ctrlKey && !e.metaKey && e.code !== 'Escape' && !/^F\d/.test(e.code)) || rts || crouchCtrl) e.preventDefault(); if (!e.repeat) game.pressed.add(code); game.keys.add(code); }
  if (e.code === 'Escape' && freeMouse) { if (game.phase === 'play' || game.phase === 'card') pause(); else if (game.phase === 'paused') resume(); }
});
addEventListener('keyup', e => { const k = split && game2 && logical(e.code) === e.code ? P2KEYS[e.code] : ''; if (k && game2) { if (k === 'Mouse0') game2.lmb = false; else if (k === 'Mouse2') game2.rmb = false; else if (k.startsWith('Look')) look2.delete(k); else game2.keys.delete(k); if (!padTwo) return; } game.keys.delete(logical(e.code)); game.keys.delete(e.code); });
addEventListener('blur', () => { game.keys.clear(); game.lmb = game.rmb = game.mmb = false; if (game2) { game2.keys.clear(); game2.lmb = game2.rmb = false; } look2.clear(); });
canvas.addEventListener('mousedown', e => { if (!live()) return; e.preventDefault(); game.pressed.add('Mouse' + e.button); if (e.button >= 3 && !game.cmd.on) { const k = logical('Mouse' + e.button); game.keys.add(k); game.pressed.add(k); } if (e.button === 0) game.lmb = true; if (e.button === 2) game.rmb = true; if (e.button === 1) game.mmb = true; if (!locked() && !freeMouse) lock(); });
addEventListener('mouseup', e => { if (e.button >= 3) { game.keys.delete(logical('Mouse' + e.button)); game.keys.delete('Mouse' + e.button); if (live()) e.preventDefault(); } if (e.button === 0) game.lmb = false; if (e.button === 2) game.rmb = false; if (e.button === 1) game.mmb = false; });
addEventListener('mousemove', e => { curX = e.clientX / innerWidth; if (e.movementX || e.movementY) { moved = true; if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) keysUsed(); } if (live() && (locked() || freeMouse)) { game.mdx += e.movementX || 0; game.mdy += e.movementY || 0; } });
addEventListener('wheel', e => { if (live()) { game.wheel = Math.sign(e.deltaY); e.preventDefault(); } }, { passive: false });
addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('auxclick', e => e.preventDefault());

// Raw mouse input (Options, Mouse): asks for unadjusted movement, where the browser has it; a browser that refuses it (or has no promise
// from requestPointerLock, so cannot say) is asked again the plain way.
function lock() { if (touchOn) { phoneScreen(); return; } const plain = () => { try { const p: any = (canvas as any).requestPointerLock(); if (p && p.catch) p.catch(() => { freeMouse = true; }); } catch (e) { freeMouse = true; } };
  if (!OPT.raw) { plain(); return; } try { const p: any = (canvas as any).requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => plain()); else if (!p) { /* an older browser locked without the option */ } } catch (e) { plain(); } }
/** On a phone, starting a match goes full screen and holds the screen sideways where the browser allows it. */
function phoneScreen() {
  try { const el: any = $('game'); if (!document.fullscreenElement && el.requestFullscreen) { const p = el.requestFullscreen({ navigationUI: 'hide' }); if (p && p.then) p.then(() => { try { const o: any = screen.orientation; o?.lock?.('landscape')?.catch?.(() => { /* not every browser lets a page turn the screen */ }); } catch (e) { /* optional */ } }).catch(() => { /* optional */ }); } } catch (e) { /* optional */ }
}
const pad = new TouchPad($('game'), () => game, { live: () => live(), pause: () => pause(), chat: () => { if (!game.net) return; game.keys.clear(); chat.hidden = false; chat.focus(); } });
function setTouch(on: boolean) {
  if (on === touchOn && pad.on === on) return; touchOn = on; pad.enable(on); hud.fit = on ? [1000, 640] : [1280, 900]; hud.words = on ? touchWords : null; showJobs();
  if (on) freeMouse = false;
  $('jump').querySelector('.foot')!.innerHTML = on ? 'Tap a body to jump into it · <span class="k">GO</span> jumps to the yellow one' : 'Press a number or scroll · Let go of <span class="k">TAB</span> to swap';
  $('build').querySelector('p')!.textContent = on ? 'Tap a row or ◀ ▶ to pick · Rotate · Place' : 'Wheel or 2 pick · R rotate · Click place';
  $('sensL').textContent = on ? 'Look speed' : 'Mouse speed'; $('sensL2').textContent = on ? 'Look speed' : 'Mouse speed';
  pipe.w = 0; applyOpts();
}
const touchWanted = () => touchPref === 'on' || (touchPref === 'auto' && touchDevice());
// A touch on a machine that did not look like a phone (a tablet in desktop mode, say) still switches the controls on.
addEventListener('touchstart', () => { if (touchPref === 'auto' && !touchOn) setTouch(true); }, { passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) { pad.reset(); if (touchOn) pause(); } });
document.addEventListener('pointerlockerror', () => { freeMouse = true; });
document.addEventListener('pointerlockchange', () => { if (!locked() && live() && !freeMouse) pause(); });

function fresh() { clearSubs(); portraits(true); endSplit(); hush(); hud.reset(); reroll(); const w = want(); game.dispose(); game = new Game(pipe, hud, w.d, w.map, w.m, null, w.eco); game.sens = sens; ended = false; (window as any).__ore.game = game;
  artSoon(matchFacs(), () => { if (!$('menu').hidden && game.phase !== 'play' && !game.net && !split) fresh(); }); }   // the art for sides picked in the menu comes while the player looks
function start() { if (!artGate(matchFacs(), () => { fresh(); start(); })) return; if (mode === 'skirm' && sideI) { startVeyl(); return; } if (mode !== 'skirm' && MISSIONS[jobI].out) { startStory(MISSIONS[jobI]); return; } if (sidesCode() !== wantCode() || builtTeam !== teamKey()) fresh(); initAudio(); setVolume(vol); setMusic(mus); { const w = want(); if (game.diff !== w.d || game.mapI !== w.map || game.mission !== w.m || game.time > 0) fresh(); } CAREER.ctx = mode === 'skirm' && !raidOn() ? ctxNow() : null; if (mode === 'skirm' && RULES.cover) placeCover(game); $('menu').hidden = true; $('pause').hidden = true; $('end').hidden = true; hud.show(true); game.phase = 'play'; game.introT = 1.8; if (OPT.count) holdMatch(game); lock(); }
/** The practice range (stage 11, src/range.ts): a Game of its own on the range's map, with the dummies and no bases. Leaving goes back to the menu. */
let lastRange: RangeStart | null = null;
function startRange(o: RangeStart) {
  if (!artGate([0, 1, 2], () => startRange(o))) return; lastRange = o; closeRangeMenu(); dropPicker();
  clearSubs(); portraits(true); endSplit(); hush(); hud.reset(); CAREER.ctx = null; setRules([]); usePlan(null); setTeamGame(null); STORY.charter = -1; setSides(o.side, foeSide(o.side));
  game.dispose(); game = new Game(pipe, hud, DIFFS[1], RANGE.map, rangeMission(o), null, true); game.sens = sens; ended = false; (window as any).__ore.game = game;
  initAudio(); setVolume(vol); setMusic(mus); $('menu').hidden = true; $('pause').hidden = true; $('end').hidden = true; hud.show(true); game.phase = 'play'; game.introT = 0; lock();
}
initRangeUi({ start: startRange, lock: () => lock() });
RACK_TRY.fn = (code: number) => { const side = sideOfCode(code) as 0 | 1 | 2, kind = HOLDERS[codeParts(code).family]?.[0]; startRange({ side, kind, code }); };   // the Rack's Try it: the range with that gun in a body that can hold it
/** The pause screen shows the whole tech tree: what is standing, what can be built next and what each building sells. */
let treeF = -1;
function showTree() {
  const g = game, t = g.myTeam, mine = fac(t); if (treeF < 0) treeF = mine;
  $('ttabs').innerHTML = treeTabs(mine, treeF);
  $('tree').innerHTML = treeF === mine ? treeHtml(mine, g, t) : treeHtml(treeF);
  // What the scouts have seen of the other side: the buildings, how long ago, and what that says about their plan. On story jobs only where the map hides the enemy.
  const I = g.intel, show = !g.mission || !!MAP.hid; $('intel').hidden = !show; if (!show) return;
  const tl = I.tally(t), rd = I.read(t), recs = [...I.seen[I.ix(t)].values()], ago = recs.length ? Math.max(0, Math.round(g.time - Math.max(...recs.map(r => r.t)))) : 0, when = ago < 8 ? 'in sight now' : ago < 90 ? ago + ' seconds ago' : Math.round(ago / 60) + ' minutes ago';
  $('intelBody').innerHTML = !tl.length ? `<p><b>Not found yet.</b> ${MAP.hid ? 'One of the roads out of your base ends at theirs. Press H to send a scout down one, or walk it yourself.' : 'Nobody has looked at their base. Press H to send a scout.'}</p>`
    : `<p><b>${rd.short}.</b> ${rd.line}</p><ul>${tl.map(([k, n]) => `<li>${n > 1 ? n + ' × ' : ''}${BLD[k].name}</li>`).join('')}</ul><p><small>Last seen ${when}. Press H to send a scout for another look.</small></p>`;
}
let pausedAt = 0;
function pause() { if (game.phase !== 'play' && game.phase !== 'card') return; pausedAt = performance.now(); hush(); treeF = -1; showTree(); for (const g of [game, game2]) if (g && g.phase === 'card') g.hud.titleCard('', '', ''); if (game2) { game2.phase = 'paused'; game2.keys.clear(); game2.lmb = game2.rmb = false; look2.clear(); } if (game.net) { game.phase = 'paused'; game.keys.clear(); game.lmb = game.rmb = false; $('pause').hidden = false; return; } game.phase = 'paused'; game.keys.clear(); game.lmb = game.rmb = false; $('pause').hidden = false; }
function resume(byPad = false) { if (game.phase !== 'paused') return; initAudio(); $('pause').hidden = true; game.phase = 'play'; if (game2) game2.phase = 'play'; if (!byPad) lock(); }
$('start').addEventListener('click', start);
// A tap on the touch pause button is followed by the browser's own click where the finger was, which can land on this button as the
// pause screen opens: clicks in the first 400 ms are not taken as a press.
$('resume').addEventListener('click', () => { if (performance.now() - pausedAt > 400) resume(); });
$('again').addEventListener('click', () => {
  const st = game.story; if (st && mode !== 'skirm') { const i = MISSIONS.indexOf(st); if (game.won && i < STORY_JOBS - 1) { jobI = i + 1; const nx = MISSIONS[jobI]; playCuts([...(st.cutOut || []), ...(nx.cutIn || [])], () => { fresh(); start(); }); } else if (game.won && i === STORY_JOBS - 1) playCuts(st.cutOut || [], () => { mode = 'camp'; toMenu(); }); else { fresh(); start(); } return; }
  if (isRange(game) && lastRange) { startRange(lastRange); return; }
  if (split && !game2) { startVeyl(); return; } if (split) { startSplit(splitMode); return; } if (game.net) { toMenu(); return; } fresh(); start(); });
$('startJob').addEventListener('click', startJob);
function toMenu() { dropPicker(); front = 'home'; $('end').hidden = true; $('pause').hidden = true; hud.show(false); if (document.pointerLockElement) document.exitPointerLock(); showMode(); fresh(); $('menu').hidden = false; }
$('toMenu').addEventListener('click', toMenu);
/** Walks out of a shift that is still running. Online, that means leaving the lobby too, so nobody is left holding an empty body. */
function quit() { if (net && game.net === net) { net.send({ t: 'leave' }); net.inbox.length = 0; game.net = null; } toMenu(); }
$('quit').addEventListener('click', quit);
// ---- split screen
/** Player two without a controller: the right-hand side of the keyboard. Values are the keys the game code listens for. */
const P2KEYS: Record<string, string> = { Digit7: 'Digit4', ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD', KeyI: 'LookU', KeyK: 'LookD', KeyJ: 'LookL', KeyL: 'LookR', KeyO: 'Mouse0', KeyP: 'Mouse2', KeyH: 'KeyE', KeyN: 'KeyR', KeyM: 'KeyC', Semicolon: 'KeyF', Quote: 'Tab', Comma: 'Wheel-', Period: 'Wheel+', Slash: 'Tool', ShiftRight: 'ShiftLeft', ControlRight: 'Space', AltRight: 'AltLeft', Digit8: 'KeyT', Digit9: 'KeyY', Digit0: 'KeyU', Backspace: 'KeyQ', Backslash: 'Mouse1', Minus: 'KeyV', BracketLeft: 'KeyZ', BracketRight: 'KeyX', Equal: 'Backquote' };
const KBDKEYS: Record<string, string> = { E: 'H', R: 'N', C: 'M', F: ';', Tab: "'", Space: 'R Ctrl', RMB: 'P', T: '8', Y: '9', U: '0', Q: 'Bksp', MMB: '\\', V: '-', Z: '[', X: ']' };
const look2 = new Set<string>();
/** True once player two has a controller. Until then the keyboard fallback is live. */
let padTwo = false, padBlocked = false, p2Seen = false, p2Hint = 0;
const padViewT = [0, 0];
const padSt = [padState(), padState()];
const padHeld: Set<string>[] = [new Set(), new Set()], padWas: boolean[][] = [[], []], padRun = [false, false], padFire = [[false, false], [false, false]];
function pads(): Gamepad[] { try { return Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter(p => !!p && p.connected && p.buttons.length >= 10) as Gamepad[]; } catch (e) { padBlocked = true; return []; } }
/** Turns one controller into the keys and mouse movement the game already understands. */
function padDrive(g: Game, p: Gamepad, slot: number, dt: number) {
  // Stage 10 (Options, Controller): each stick has its own round dead zone, the triggers theirs, and the right stick's look goes through the
  // response curve, the look speeds and the aim slow-down (src/options.ts padLook, slowNow).
  const [lx0, ly0] = stick(p.axes[0] || 0, p.axes[1] || 0, OPT.deadL), ax = (i: number) => i === 0 ? lx0 : i === 1 ? ly0 : dz(p.axes[i] || 0, OPT.deadR);
  const trig = (i: number) => !!p.buttons[i] && Math.max(p.buttons[i].value, p.buttons[i].pressed && !p.buttons[i].value ? 1 : 0) > Math.max(.02, OPT.deadT);
  const was = padWas[slot], down = (i: number) => i === 6 || i === 7 ? trig(i) : !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > .35), hit = (i: number) => down(i) && !was[i];
  if (p.buttons.some(b => b.pressed || b.value > .5) || p.axes.some(a => Math.abs(a) > .5)) padUsed(g);
  if (replaying(g)) { const r = padStep(padSt[slot], p.buttons.map((_, i) => down(i)), dt, ['replay']); if (r.taps.includes('skip')) stopBest(g); for (let i = 0; i < p.buttons.length; i++) was[i] = down(i); return; }   // the best moment replay: B skips it
  const mine = padHeld[slot], hold = (code: string, on: boolean) => { if (on) { if (!mine.has(code)) { mine.add(code); g.keys.add(code); g.pressed.add(code); } } else if (mine.has(code)) { mine.delete(code); g.keys.delete(code); } };
  const tap = (i: number, code: string) => { if (hit(i)) g.pressed.add(code); };
  // From above a tap of View (button 8) drops back to first person. In first person View is the controller layout's (src/padmap.ts): held,
  // the scoreboard; tapped, the squad's follow order. Counted in game time, not the clock: a slow frame must not turn a tap into a hold.
  if (down(8)) padViewT[slot] = was[8] ? padViewT[slot] + dt : 0;
  const viewTap = !down(8) && was[8] && padViewT[slot] < .4;
  if ((game.phase === 'play' || game.phase === 'card') && g.cmd.on) {
    // From above: left stick slides the view (W A S D), right stick moves the cursor, RT picks or presses the card under the cursor,
    // LT gives an order, D-pad up and down zoom, left and right step through the card and A presses it, X idle worker, Y whole army.
    const lx = ax(0), ly = ax(1), rx = ax(2), ry = ax(3), C = g.cmd;
    hold(ck('panU'), ly < -.3); hold(ck('panD'), ly > .3); hold(ck('panL'), lx < -.3); hold(ck('panR'), lx > .3); hold('ShiftLeft', false); hold('Tab', false);
    g.mdx += rx * (.35 + .65 * Math.abs(rx)) * 1100 * dt; g.mdy += ry * (.35 + .65 * Math.abs(ry)) * 1100 * dt;
    const f = padFire[slot], rt = down(7), lt = down(6);
    if (rt !== f[0]) { f[0] = rt; g.lmb = rt; if (rt) g.pressed.add('Mouse0'); } if (lt !== f[1]) { f[1] = lt; g.rmb = lt; if (lt) g.pressed.add('Mouse2'); }
    if (hit(12)) g.wheel = -1; if (hit(13)) g.wheel = 1; if (hit(14)) C.padStep(-1); if (hit(15)) C.padStep(1);
    if (hit(0)) C.padPress(); tap(2, ck('idle')); tap(3, ck('army')); if (viewTap) g.pressed.add(ck('fp'));
    if (hit(9)) pause();
  } else if (game.phase === 'play' || game.phase === 'card') {
    const lx = ax(0), ly = ax(1);
    hold('KeyW', ly < -.3); hold('KeyS', ly > .3); hold('KeyA', lx < -.3); hold('KeyD', lx > .3);
    if (ly > -.5) padRun[slot] = false;
    { const [mx, my] = padLook(p.axes[2] || 0, p.axes[3] || 0, dt, g.ads, slowNow(g, INPUT.pad)); g.mdx += mx; g.mdy += my; }   // the mouse's vertical multiplier and invert Y apply as well (game.ts)
    // Stage 14: the buttons come from the player's controller layout (src/padmap.ts, Options: Controller buttons). What the screen offers
    // takes its buttons first: the rack, a train prompt, a squad call, a menu of picks, a worker's build tool.
    const pr = g.prompt || '', rackOpen = !!g.loot?.rackOpen, rackKey = /Rack at the|Close the rack/.test(pr), train = !rackOpen && /<b>[TYU]<\/b>/.test(pr), picking = g.tab || (g.tool === 2 && !!g.me && isWorker(g.me.kind)) || wheelGuns(g), call = !!g.dir.side(g.myTeam).callout;
    const skip = new Set<number>();
    // Guns from kills (src/loot): at a barracks D-pad down opens the rack; with the rack open the D-pad moves along it, Y puts or takes, and X (twice) scraps.
    if (rackOpen) { for (const i of [12, 13, 14, 15, 1, 2]) skip.add(i); tap(14, 'ArrowLeft'); tap(15, 'ArrowRight'); tap(12, 'ArrowUp'); tap(13, 'ArrowDown'); tap(2, 'Backspace'); tap(1, 'KeyL'); }
    else if (train) { for (const i of [14, 12, 15]) skip.add(i); tap(14, 'KeyT'); tap(12, 'KeyY'); tap(15, 'KeyU'); if (rackKey) { skip.add(13); tap(13, 'Digit4'); } }
    else {
      if (picking) { skip.add(14); skip.add(15); if (hit(14)) g.wheel = -1; if (hit(15)) g.wheel = 1; }
      if (call) { skip.add(12); skip.add(13); tap(12, 'KeyZ'); tap(13, 'KeyX'); }
      else { if (g.me && isWorker(g.me.kind)) { skip.add(12); if (hit(12)) g.pressed.add(g.tool === 2 ? 'Digit1' : 'Digit2'); } else if (!fixedKeys() && g.me && MOVED[g.me.kind]?.to === 'KeyT') { skip.add(12); tap(12, 'KeyT'); }
        if (rackKey) { skip.add(13); tap(13, 'KeyL'); } }
    }
    const dead = g.staticT > 0 && !!g.me, downs = p.buttons.map((_, i) => down(i)), r = padStep(padSt[slot], downs, dt, dead ? ['dead', 'fp'] : ['fp'], skip), H = r.holds;
    const f = padFire[slot], rt = H.has('fire'), lt = H.has('second');
    if (rt !== f[0]) { f[0] = rt; g.lmb = rt; if (rt) g.pressed.add('Mouse0'); } if (lt !== f[1]) { f[1] = lt; g.rmb = lt; if (lt) g.pressed.add('Mouse2'); }
    for (const a of PAD_ACTS) if (a.ctx === 'fp' && (a.how === 'hold' || a.how === 'board') && a.id !== 'fire' && a.id !== 'second') hold(padKey(a), H.has(a.id));
    for (const t of r.taps) {
      if (t === 'sprint') padRun[slot] = true; else if (t === 'menu') pause(); else if (t === 'move') g.pressed.add('AltLeft'); else if (t === 'follow') g.pressed.add('KeyV');
      else { const a = PAD_ACTS.find(x => x.id === t); if (a) g.pressed.add(padKey(a)); }
    }
    hold('ShiftLeft', padRun[slot]);
  } else if (game.phase === 'paused' && hit(9)) resume(true);
  for (let i = 0; i < p.buttons.length; i++) was[i] = down(i);
}
/** A controller was used: prompts switch to its button names, and the aim slow-down may apply. */
function padUsed(g: Game) { INPUT.padT = g.time; if (!INPUT.pad) { INPUT.pad = true; relabel(); } }
/** Keyboard or mouse was used: prompts go back to key names. */
function keysUsed() { if (INPUT.pad) { INPUT.pad = false; relabel(); } }
/** Rumble (Options, Controller): a short buzz of strength OPT.rumble on the first controller, where the browser gives one. */
function rumble(ms: number, strong: number, weak: number) {
  if (OPT.rumble <= 0 || !INPUT.pad) return; const p: any = pads()[0], a = p?.vibrationActuator; if (!a || !a.playEffect) return;
  try { void a.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong * OPT.rumble), weakMagnitude: Math.min(1, weak * OPT.rumble) })?.catch?.(() => { /* optional */ }); } catch (e) { /* optional */ }
}
/** What rumble watches from frame to frame: the driven body, its health, the gun's shots and the charged meter. */
const RUMS = new WeakMap<Game, { id: number; hp: number; ammo: number; cd: number; meter: number }>();
function rumbleWatch(g: Game) {
  let RUM = RUMS.get(g); if (!RUM) RUMS.set(g, RUM = { id: 0, hp: 0, ammo: 0, cd: 0, meter: 0 });
  const me = g.me; if (!me || g.phase !== 'play') { RUM.id = 0; return; } const m = meterOf(g, pidOf(g, me));
  if (RUM.id === me.id) { if (me.hp < RUM.hp - .5) rumble(140, .7, .4); if ((g.lmb && (g.ammo < RUM.ammo || g.fireCd > RUM.cd + .01))) rumble(50, .15, .45); if (m < RUM.meter - .5) rumble(320, 1, .8); }
  RUM.id = me.id; RUM.hp = me.hp; RUM.ammo = g.ammo; RUM.cd = g.fireCd; RUM.meter = m;
}
function padPoll(dt: number) {
  // Playing alone, the first controller drives player one (keyboard and mouse keep working too).
  if (!game2) { const p = pads()[0]; if (p) { padDrive(game, p, 0, dt); rumbleWatch(game); } return; }
  const ps = pads();
  // One controller belongs to player two. With two, player one may use the first and keep the keyboard as well.
  const two = ps.length > 1 ? ps[1] : ps[0], one = ps.length > 1 ? ps[0] : null;
  if (!!two !== padTwo) { padTwo = !!two; look2.clear(); game2.keys.clear(); game2.lmb = game2.rmb = false; padHeld[1].clear(); p2Labels(); }
  if (one) padDrive(game, one, 0, dt); if (two) { padDrive(game2, two, 1, dt); if (two.buttons.some(b => b.pressed) || two.axes.some(a => Math.abs(a) > .5)) p2Seen = true; }
  else if (game.phase === 'play') { const lx = (look2.has('LookR') ? 1 : 0) - (look2.has('LookL') ? 1 : 0), ly = (look2.has('LookD') ? 1 : 0) - (look2.has('LookU') ? 1 : 0); game2.mdx += lx * 1100 * dt; game2.mdy += ly * 700 * dt; }
  p2Hint += dt; $('p2join').hidden = p2Seen || p2Hint > 40 || game.phase !== 'play';
}
/** Player two's HUD names controller buttons, or the right-hand keys when there is no controller. */
function p2Labels() {
  hud2.relabel(padTwo ? padLetter : k => KBDKEYS[k] ?? k);
  hudEl2.querySelector('.jump .foot')!.innerHTML = padTwo ? 'D-pad left or right to pick · Let go of <span class="k">LB</span> to jump' : 'Comma or full stop to pick · Let go of <span class="k">\'</span> to jump';
  hudEl2.querySelector('#build p')!.textContent = padTwo ? 'D-pad left or right pick · X rotate · RT place · D-pad up puts it away' : 'Comma or full stop pick · N rotate · O place · / puts it away';
  $('p2join').innerHTML = padTwo ? '<b>Player two</b>Left stick moves · right stick looks · RT fires · LT aims · hold LB to jump bodies · D-pad up for the build menu' : padBlocked ? '<b>Player two</b>This page is not allowed to read controllers, so player two is on the keyboard: arrows move · I J K L look · O fires · P aims · H uses · / build menu' : '<b>Player two</b>Press any button on a controller to take over this half. No controller? Arrows move · I J K L look · O fires · P aims · H uses · / build menu';
}
/** The match a split screen or a solo Veyl run is playing: co-op, versus, or the Veyl side. */
let splitMode: SplitMode = 'coop';
function startSplit(how: SplitMode | boolean = splitMode) {
  portraits(true);
  { const sm = how === true ? 'versus' : how === false ? 'coop' : how; if (!artGate(sidesWanted(sm === 'versus'), () => startSplit(how))) return; }
  splitMode = how === true ? 'versus' : how === false ? 'coop' : how; splitVs = splitMode === 'versus'; setSides(...sidesWanted(splitVs)); STORY.charter = -1; initAudio(); setVolume(vol); setMusic(mus); mode = 'skirm'; hud.reset(); hud2.reset();
  CAREER.ctx = null; reroll(false); RULES.cover = vars.includes('cover'); const prev = split, m = split = new LocalMatch(playMap, diffI, 2, splitMode), mk = (i: number) => { const g = new Game(i ? view2 : view1, i ? hud2 : hud, DIFFS[diffI], playMap, null, m.seats[i], m.host.eco); if (RULES.cover) placeCover(g); g.sens = i ? 1 : sens; g.names = m.names; g.teams = m.teams; g.myTeam = m.teams[i + 1] ?? SIDE.home; g.phase = 'play'; g.introT = 1.8; if (OPT.count) holdMatch(g); return g; };
  const old = [game, game2, prev?.host]; game = mk(0); game2 = mk(1); game2.cmd.locked = true; for (const g of old) if (g && g !== game) g.dispose(); view1.time = view2.time = pipe.time; ended = false; (window as any).__ore.game = game;
  padTwo = pads().length > 0; p2Seen = false; p2Hint = 0; padHeld[0].clear(); padHeld[1].clear(); look2.clear(); p2Labels();
  $('game').classList.add('split'); $('game').classList.toggle('stack', !splitSide);
  $('menu').hidden = true; $('pause').hidden = true; $('end').hidden = true; hud.show(true); hud2.show(true); resize(); lock();
}
/** A skirmish as the Veyl: the Ironhold bots run on a local host, and this screen is its only seat. */
function startVeyl() {
  portraits(true); endSplit(); splitMode = 'veyl'; splitVs = false; setWanted(); STORY.charter = -1; initAudio(); setVolume(vol); setMusic(mus); hush(); hud.reset();
  reroll(); CAREER.ctx = ctxNow(); const m = split = new LocalMatch(playMap, diffI, 1, 'veyl'), old = game;
  game = new Game(pipe, hud, DIFFS[diffI], playMap, null, m.seats[0], true); if (RULES.cover) placeCover(game); game.sens = sens; game.names = m.names; game.teams = m.teams; game.myTeam = SIDE.out; game.phase = 'play'; game.introT = 1.8; if (OPT.count) holdMatch(game); old.dispose(); ended = false; (window as any).__ore.game = game;
  $('menu').hidden = true; $('pause').hidden = true; $('end').hidden = true; hud.show(true); resize(); lock();
}
/** A story job played from the outpost end: the job's script runs on a hidden local host, and this screen is its one seat. */
function startStory(mi: Mission) {
  CAREER.ctx = null; setRules([]); endSplit(); splitMode = 'veyl'; splitVs = false; want(); initAudio(); setVolume(vol); setMusic(mus); hush(); hud.reset();
  STORY.on = true; const m = split = new LocalMatch(mi.map, mi.diff, 1, 'veyl', mi), old = game;
  game = new Game(pipe, hud, DIFFS[mi.diff], mi.map, null, m.seats[0], true); STORY.on = false; game.story = mi; game.sens = sens; game.names = m.names; game.teams = m.teams; game.myTeam = SIDE.out; game.phase = 'play'; game.introT = 1.8; if (OPT.count) holdMatch(game); old.dispose(); ended = false; (window as any).__ore.game = game;
  $('menu').hidden = true; $('pause').hidden = true; $('end').hidden = true; hud.show(true); resize(); lock();
}
// ---- cut scenes
const cutP = new CutPlayer($('cut'));
let cutQ: string[] = [], cutThen: (() => void) | null = null;
/** Plays the named scenes one after another, each on its own small stage, then runs `then`. Esc skips the lot. */
function playCuts(ids: string[], then: () => void) {
  cutQ = ids.filter(id => CUTS[id]); cutThen = then; if (!cutQ.length) { cutThen = null; then(); return; }
  initAudio(); setVolume(vol); setMusic(mus); nextCut();
}
function nextCut() {
  const id = cutQ.shift(); if (!id) { const t = cutThen; cutThen = null; t?.(); return; }
  const c = CUTS[id]; if (!artGate(c.sides, () => { cutQ.unshift(id); nextCut(); })) return; endSplit(); hush(); hud.reset(); setSides(...c.sides); STORY.charter = c.charter === 'home' ? SIDE.home : c.charter === 'out' ? SIDE.out : -1;
  game.dispose(); STORY.on = true; game = new Game(pipe, hud, DIFFS[1], c.map, null); STORY.on = false; game.duskFix = c.dusk; game.sens = sens; ended = false; (window as any).__ore.game = game;
  $('menu').hidden = true; $('pause').hidden = true; $('end').hidden = true; hud.show(false); if (document.pointerLockElement) document.exitPointerLock();
  cutP.start(c, game, nextCut);
}
function skipCuts() { cutQ = []; cutP.skip(); }
$('cut').addEventListener('click', e => { e.preventDefault(); if ((e.target as HTMLElement).closest('.cskip')) skipCuts(); else cutP.next(); });
/** Starts the selected job, with its opening scenes the first time through. */
function startJob() { const m = MISSIONS[jobI]; if (mode !== 'skirm' && m.cutIn && !jobDone(jobI)) playCuts(m.cutIn, () => { fresh(); start(); }); else start(); }
function endSplit() { if (!split && !game2) return; split?.host.dispose(); game2?.dispose(); split = null; game2 = null; hud2.show(false); $('game').classList.remove('split', 'stack'); pipe.w = 0; resize(); }
$('ttabs').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('[data-f]') as HTMLElement | null; if (!b) return; treeF = +b.dataset.f!; showTree(); });
$('startSplit').addEventListener('click', () => startSplit(sideI ? 'veyl' : 'coop')); $('startSplitVs').addEventListener('click', () => startSplit(true));
const splitBtns = Array.from($('splitDir').querySelectorAll('button')) as HTMLButtonElement[];
const showSplit = () => splitBtns.forEach((b, i) => { const on = (i === 0) === splitSide; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
splitBtns.forEach((b, i) => b.addEventListener('click', () => { splitSide = i === 0; showSplit(); save(); })); showSplit();
// ---- which side a skirmish plays
const sideBtns = Array.from($('sides').querySelectorAll('button')) as HTMLButtonElement[];
const foeBtns = Array.from($('foes').querySelectorAll('button:not(#raid)')) as HTMLButtonElement[], raidBtn = $('raid') as HTMLButtonElement;
const showSide = () => { sideBtns.forEach((b, i) => { const on = i === sideI; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); foeBtns.forEach((b, i) => { const on = i === foeI && !raidOn(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); raidBtn.hidden = sideI !== 0 || teamI > 0; raidBtn.classList.toggle('on', raidOn()); raidBtn.setAttribute('aria-pressed', String(raidOn())); $('foes').hidden = false; document.body.dataset.side = String(sideI); $('slotYou').innerHTML = emblem(sideI); $('slotFoe').innerHTML = emblem(raidOn() ? 0 : FOE_FAC[foeI]); ($('mcHeroL') as HTMLElement).style.backgroundImage = `var(--hero${sideI})`; ($('mcHeroR') as HTMLElement).style.backgroundImage = `var(--hero${raidOn() ? 0 : FOE_FAC[foeI]})`; $('start').textContent = sideI === 2 ? 'Start growing' : sideI ? 'Start singing' : 'Clock in'; $('startSplit').textContent = sideI === 2 ? 'Split screen co-op as the Gloam' : sideI ? 'Split screen co-op as the Veyl' : 'Split screen co-op'; };
sideBtns.forEach((b, i) => b.addEventListener('click', () => { if (i !== sideI) foeI = i ? 2 : 0; sideI = i; showSide(); save(); if (mode === 'skirm' && (sidesCode() !== wantCode() || builtTeam !== teamKey())) fresh(); }));
foeBtns.forEach((b, i) => b.addEventListener('click', () => { foeI = i; raid = false; showSide(); save(); if (mode === 'skirm' && (sidesCode() !== wantCode() || builtTeam !== teamKey())) fresh(); })); showSide();
raidBtn.addEventListener('click', () => { raid = true; foeI = 0; showSide(); save(); if (mode === 'skirm' && (sidesCode() !== wantCode() || builtTeam !== teamKey())) fresh(); });
// ---- campaign and mode tabs
let ended = false;
const modeBtns = Array.from($('modes').querySelectorAll('button')) as HTMLButtonElement[];
function showJobs() {
  const btn = (m: Mission, i: number) => `<button type="button" data-j="${i}" class="${i === jobI ? 'on' : ''} ${jobDone(i) ? 'dn' : ''}" ${jobOpen(i) ? '' : 'disabled'} aria-pressed="${i === jobI}">${m.tag}<b>${m.name}</b><small>${jobDone(i) ? 'Done' : jobOpen(i) ? (i < STORY_JOBS ? 'Next up' : 'Open') : i < STORY_JOBS ? 'Locked' : `After job ${m.opens}`}</small></button>`;
  const actOf = Math.max(1, MISSIONS[Math.min(jobI, STORY_JOBS - 1)].act || 4);
  $('jobs').innerHTML = `<div class="acts">${ACTS.map(a => { const first = MISSIONS.findIndex(m => m.act === a.n), open = jobOpen(first); return `<button type="button" class="act ${a.n === (MISSIONS[jobI].act || actOf) ? 'on' : ''}" data-a="${a.n}" ${open ? '' : 'disabled'}>Act ${a.n}<b>${a.name}</b><small>${a.side}</small></button>`; }).join('')}<button type="button" class="act ${MISSIONS[jobI].act === 0 ? 'on' : ''}" data-a="0">Side<b>Jobs</b><small>Optional</small></button></div>`
    + `<div class="jrow">${MISSIONS.map((m, i) => m.act === (MISSIONS[jobI].act) ? btn(m, i) : '').join('')}</div>`;
  const m = MISSIONS[jobI]; $('pCamp').style.setProperty('--jobHero', `var(--hero${m.side})`); $('bName').textContent = `${m.tag}: ${m.name}`; $('bTeach').textContent = 'Teaches: ' + m.teaches; $('bText').textContent = touchOn ? touchWords(m.brief) : m.brief;
  $('skipCamp').hidden = camp >= STORY_JOBS && mpOpen;
}
function showMode() {
  modeBtns.forEach(b => { const on = optsOpen ? b.dataset.m === 'opts' : rackTab ? b.dataset.m === 'rack' : b.dataset.m === mode; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  const side = optsOpen || rackTab; $('pOpts').hidden = !optsOpen; $('pRack').hidden = !rackTab; $('pCamp').hidden = side || mode !== 'camp'; $('pSkirm').hidden = side || mode !== 'skirm'; $('pMulti').hidden = side || mode !== 'multi'; showBring();
  $('multiBtn').classList.toggle('locked', !mpOpen); $('multiNote').textContent = mpOpen ? 'Online or one screen' : 'Locked. Finish Act 1.';
  $('mLocked').hidden = mpOpen; $('mJoin').hidden = !mpOpen || !!(net && net.lobby && net.lobby.code); $('mLobby').hidden = !mpOpen || !(net && net.lobby && net.lobby.code);
  $('mTitle').textContent = mpOpen ? 'Joint operations: cleared' : 'Joint operations: locked';
  $('mText').textContent = mpOpen ? 'You are cleared for multiplayer. Make a lobby and read its code out to your crew, or join one with theirs. Two players on one machine can play split screen from Same screen below.' : 'The Charter does not let strangers share a payroll. Finish Act 1 of the campaign to unlock multiplayer, or use the unlock button on the Campaign tab if you have done them before.';
  showJobs(); showFront();
}
modeBtns.forEach(b => b.addEventListener('click', () => { optsOpen = b.dataset.m === 'opts'; rackTab = b.dataset.m === 'rack'; if (optsOpen || rackTab) { showMode(); if (rackTab) showRack(); return; } mode = (b.dataset.m || 'camp') as typeof mode; save(); showMode(); if (mode !== 'multi') { const w = want(); if (game.mapI !== w.map || game.mission !== w.m) fresh(); } }));
$('jobs').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || b.disabled) return; if (b.dataset.a !== undefined) { const a = +b.dataset.a; const list = MISSIONS.map((m, i) => i).filter(i => MISSIONS[i].act === a && jobOpen(i)); if (list.length) jobI = list[list.length - 1]; } else jobI = +(b.dataset.j || 0); showJobs(); const w = want(); if (game.mapI !== w.map || game.mission !== w.m) fresh(); });
$('skipCamp').addEventListener('click', () => { camp = STORY_JOBS; mpOpen = true; save(); showMode(); });
// ---- Front end: the title (three panels, one per side), Home (plates over your side's hero, the next job, a quick match) and the inner screens
// (one bar of tabs). The tabs and every control inside keep their old ids, so the tests and tools that click them still work.
const onText = (id: string) => (($(id).querySelector('button.on')?.firstChild?.textContent) || '').trim();
function showFront() {
  const menu = $('menu'); menu.dataset.front = front;
  $('fHome').hidden = front !== 'home'; $('fInner').hidden = front !== 'in';
  $('fHero').style.backgroundImage = `var(--hero${heroPick})`; $('htName').textContent = HERO[heroPick]; $('htSide').textContent = SIDE_LONG[heroPick];
  $('pbName').textContent = pname || 'Rigger';
  ($('pbSides').querySelectorAll('button') as NodeListOf<HTMLButtonElement>).forEach((b, i) => { if (!b.firstElementChild) b.innerHTML = emblem(i); const on = i === sideI; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  if (front !== 'home') return;
  $('plCamp').textContent = camp >= STORY_JOBS ? 'All jobs open' : `Job ${camp + 1} of ${STORY_JOBS}`;
  $('plMulti').textContent = mpOpen ? 'Online or one screen' : 'After Act 1';
  { const t = rangeTip(); $('plRange').textContent = t || rangePlate(); $('plRangeB').classList.toggle('new', !!t); }   // the practice range (stage 11): its plate points a first-time player to the lessons
  const m = MISSIONS[Math.min(camp, STORY_JOBS - 1)], act = ACTS.find(a => a.n === m.act);
  $('bcAct').textContent = camp >= STORY_JOBS ? 'Campaign done' : act ? `Act ${act.n} · ${act.name}` : 'Side job';
  $('bcName').textContent = m.name; $('bcTeach').textContent = 'Teaches: ' + m.teaches;
  $('bcImg').style.setProperty('--jobHero', `var(--hero${m.side})`);
  $('bcGo').textContent = camp >= STORY_JOBS ? 'Replay' : camp ? 'Continue' : 'Start';
  $('bcQuick').textContent = `${SIDE_LONG[sideI]} against ${SIDE_LONG[FOE_FAC[foeI]]}, ${onText('maps') || 'Needle\'s Eye'}, ${onText('sizes') || 'Medium'}, ${onText('diff') || DIFFS[diffI].name}${varsNow().length ? ', ' + varsNow().map(v => VARIANTS.find(x => x.id === v)!.name.toLowerCase()).join(', ') : ''}.`;
  { // Challenges: ten badges for the side picked, filled as they are met, and the next one to go for.
    const done = loadCareer().done, mine = CHALLENGES.filter(c => c.side === sideI), next = mine.find(c => !done.includes(c.id));
    $('bcChN').textContent = `${done.length} of ${CHALLENGES.length}`; $('bcBadges').innerHTML = mine.map(c => `<i class="${done.includes(c.id) ? 'on' : ''}" title="${c.name}: ${c.text}${done.includes(c.id) ? ' (done)' : ''}"></i>`).join('');
    $('bcChNext').textContent = next ? `Next as ${SIDE_LONG[sideI]}: ${next.name}. ${next.text.replace(/ as (the )?\w+$/, '')}.` : `All ten done as ${SIDE_LONG[sideI]}.`; }
}
const goFront = (f: typeof front) => { front = f; showFront(); if (f === 'in') ($('modes').querySelector('button.on') as HTMLElement | null)?.focus({ preventScroll: true }); };
const goIn = (m: string) => { const b = modeBtns.find(x => x.dataset.m === m); if (b) b.click(); goFront('in'); };
$('pbSides').querySelectorAll<HTMLButtonElement>('button').forEach((b, i) => b.addEventListener('click', () => { if (i !== sideI) sideBtns[i].click(); showFront(); }));
document.querySelectorAll<HTMLButtonElement>('#fHome .plate').forEach(b => b.addEventListener('click', () => { if (b.dataset.to === 'range') { openRangeMenu({ start: startRange, lock: () => lock() }); return; } goIn(b.dataset.to || 'camp'); }));
$('bcGo').addEventListener('click', () => { jobI = Math.min(camp, STORY_JOBS - 1); goIn('camp'); showJobs(); const w = want(); if (game.mapI !== w.map || game.mission !== w.m) fresh(); });
$('bcQGo').addEventListener('click', () => { goIn('skirm'); $('start').click(); });
$('fBack').addEventListener('click', () => goFront('home')); $('fLogo').addEventListener('click', () => goFront('home'));
addEventListener('keydown', e => {
  if ($('menu').hidden || cutP.on || rebinding || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target as HTMLElement; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
  if (front === 'in' && e.code === 'Escape') { e.preventDefault(); goFront('home'); }
});
// ---- multiplayer lobby
const mName = $('mName') as HTMLInputElement, mServer = $('mServer') as HTMLInputElement, mCode = $('mCode') as HTMLInputElement;
const defaultServer = () => /^https?:$/.test(location.protocol) && location.host ? (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws' : '';
mName.value = pname; mServer.value = srv || defaultServer();
const mErr = (t: string) => { $('mErr').textContent = t; $('mErr2').textContent = t; };
const mFoeB = Array.from($('mFoes').querySelectorAll('button')) as HTMLButtonElement[], mHomeB = Array.from($('mHome').querySelectorAll('button')) as HTMLButtonElement[], mDiffB = Array.from($('mDiff').querySelectorAll('button')) as HTMLButtonElement[], mMapB = Array.from($('mMaps').querySelectorAll('button')) as HTMLButtonElement[], mSizeB = Array.from($('mSizes').querySelectorAll('button')) as HTMLButtonElement[]; let lobMap = 0;
function showLobby(l: Lobby) {
  const inLobby = !!l.code; $('mJoin').hidden = inLobby || !mpOpen; $('mLobby').hidden = !inLobby; if (!inLobby) return;
  const host = l.host === l.you, me = l.players.find(p => p.id === l.you);
  $('mCodeShow').textContent = l.code; $('mHint').textContent = host ? 'Read the code out to your crew. You pick the map and start the shift when everyone is ready.' : 'Waiting for the host to start. Hit Ready when you are.';
  // The lobby's match code says who holds each end: yard faction * 3 + outpost faction (1 and 2 are the classic Ironhold matches).
  const code = l.out ?? 1, lh = Math.floor(code / 3), lf = code % 3, outT = lf === lh ? lf + 3 : lf, onOut = (p: { team: number }) => p.team === outT, FN = ['Ironhold', 'Veyl Chorus', 'The Gloam'];
  $('mPlayers').innerHTML = l.players.map(p => `<button type="button" disabled class="${p.ready || p.id === l.host || p.team < 0 ? 'dn' : ''}${onOut(p) ? ' v' : ''}">${p.team < 0 ? 'Watching' : onOut(p) ? FN[lf] + (lf === lh ? ' (outpost)' : '') : lh ? FN[lh] + (lf === lh ? ' (yard)' : '') : p.id === l.host ? 'Host' : 'Crew'}<b>${p.name.replace(/[<>&]/g, '')}</b><small>${p.id === l.host ? 'Runs the shift' : p.ready ? 'Ready' : 'Not ready'}</small></button>`).join('');
  mDiffB.forEach((b, i) => { b.classList.toggle('on', i === l.diff); b.disabled = !host; }); lobMap = l.map; { const mb = $('mMade') as HTMLButtonElement; mb.classList.toggle('on', !!l.plan); mb.disabled = !host || (!MADE.code && !l.plan); } mMapB.forEach((b, i) => { b.classList.toggle('on', !l.plan && +(b.dataset.b ?? i) === baseOf(l.map)); b.disabled = !host; }); mSizeB.forEach(b => { b.classList.toggle('on', +(b.dataset.s || 0) === sizeOf(l.map)); b.disabled = !host; });
  const nm = ['Ironhold', 'the Veyl', 'the Gloam'], foeName = nm[lf] + (lf === lh ? ' at the outpost' : ''), homeName = nm[lh] + (lf === lh ? ' at the yard' : '');
  mFoeB.forEach((b, i) => { b.classList.toggle('on', FOE_FAC[i] === lf); b.disabled = !host; }); mHomeB.forEach((b, i) => { b.classList.toggle('on', i === lh); b.disabled = !host; });
  $('mSide').textContent = me && onOut(me) ? 'Play as ' + homeName : 'Play as ' + foeName; { const v = l.players.filter(onOut).length, c = l.players.length - v; if (v) $('mHint').textContent = (c ? 'Versus shift. Both sides dig, build and train, and any side with nobody on it is run by bots. ' : `Everyone is on ${foeName}. ${homeName[0].toUpperCase() + homeName.slice(1)} will be bots. `) + (host ? 'You start it when everyone is ready.' : 'Hit Ready when you are.'); }
  // A team game on a map with more than two starts: the host picks the kind of game, and everyone picks a start.
  { const n = MAPS[baseOf(l.map)]?.ring || 0, L = n && !l.plan ? TEAM_LAYOUTS[n] || [] : [], cur = l.mt ? L.findIndex(x => JSON.stringify(x.teams) === JSON.stringify(l.mt!.groups)) : 0;
    $('mTeamRow').hidden = L.length < 2;
    if (L.length >= 2) {
      $('mTeams').innerHTML = L.map((x, i) => `<button type="button" data-t="${i}" class="${i === cur ? 'on' : ''}"${host ? '' : ' disabled'}>${x.name}</button>`).join('');
      const t = l.mt ? planTeams(l.mt) : null, FN = ['Ironhold', 'Veyl', 'Gloam'];
      $('mStarts').hidden = !t;
      if (t) $('mStarts').innerHTML = t.at.map((s, j) => [s, j]).sort((x, y) => x[0] - y[0]).map(([s, j]) => { const team = t.teams[j], side = l.mt!.groups.findIndex(gr => gr.includes(s)) + 1, who = l.players.filter(p => p.team === team).map(p => p.name.replace(/[<>&]/g, '')).join(', ');
        return `<button type="button" data-s="${s}" class="${me && me.team === team ? 'on' : ''}">Start ${s + 1} · ${FN[fac(team)]}<small>Team ${side}${who ? ' · ' + who : ' · bots'}</small></button>`; }).join('');
      $('mSide').hidden = !!t;
    } else $('mSide').hidden = false; }
  $('mStart').hidden = !host; $('mReady').hidden = host; $('mReady').textContent = me && me.ready ? 'Not ready' : 'Ready'; ($('mStart') as HTMLButtonElement).disabled = !l.players.every(p => p.ready || p.id === l.host || p.team < 0);
}
/** A match starts on the server (or a replay starts in the page): the page's game becomes a copy of it. */
function netBegin(n: Net, m: any) {
    CAREER.ctx = null; setRules([]); portraits(true); endSplit(); mode = 'multi'; hud.reset(); game.dispose(); usePlan(m.plan || null); setSidesCode(m.out ?? 1); setTeamGame(m.mt || null); STORY.charter = -1; game = new Game(pipe, hud, DIFFS[m.diff], m.map, null, n, !!m.eco); if (m.cv) placeCover(game, m.cv - 1); game.kitOff = !!m.ko; game.sens = sens; game.names = m.names; game.myTeam = (m.team ?? 0) >= 0 ? m.team ?? SIDE.home : SIDE.home; game.teams = m.teams || {}; if (m.ph) { game.applying = true; for (const r of m.ph) { const q = game.props[r[0]]; if (q && q.alive && q.hp > r[1]) game.damageProp(q, q.hp - r[1], null); } game.applying = false; } ended = false; (window as any).__ore.game = game;
    initAudio(); setVolume(vol); setMusic(mus); $('menu').hidden = true; $('pause').hidden = true; $('end').hidden = true; hud.show(true); game.phase = 'play'; game.introT = 1.8; if (!m.watch) lock(); /* a watcher keeps the mouse for the watching bar */}
async function mpConnect(then: (n: Net) => void) {
  artSoon([0, 1, 2]);   // any side may be picked in a lobby: fetch every faction's art while the players gather
  pname = mName.value.trim().slice(0, 14) || 'Rigger'; srv = mServer.value.trim(); save(); mErr('');
  if (!srv) { mErr('This copy of the game is not on a game server, so there is nobody to connect to. Open the game from its server address, or paste a server address above.'); return; }
  if (net && net.open) { then(net); return; }
  mErr('Connecting...'); const n = new Net();
  n.onLobby = l => { showLobby(l); if (l.code) { mErr(''); lastCode = l.code; } showBring(); }; n.onError = m => mErr(m);
  // The rack the server keeps for this name (server/racks.ts): its key is kept beside the ranked one; with none kept yet, this machine's own
  // rack is sent once to start it. After that the server's copy is the one online.
  n.onRack = m => { if (m.key) keepKey(m.name || pname, m.key); if (m.err) mErr(m.err); if (m.fresh && rackSave && !rackSave.readOnly && rackSave.rack.items.length) n.send({ t: 'rackup', rack: rackSave.rack }); if (m.refused) mErr(`Rack: ${m.refused}`); showBring(); if (rackTab) showRack(); };
  n.onClose = () => { net = null; if (game.net === n) { game.net = null; toMenu(); } showMode(); if (lastCode) { mCode.value = lastCode; mErr('Lost the connection. Press Join to get back into lobby ' + lastCode + '.'); } else mErr('Lost the connection to the server.'); };
  // A match from the server waits for every side's art (its world pictures queue up in the Net meanwhile).
  n.onBegin = m => { const f = m.mt?.facs ? [...new Set(m.mt.facs as number[])] : [Math.floor((m.out ?? 1) / 3), (m.out ?? 1) % 3]; if (artGate(f, () => netBegin(n, m))) netBegin(n, m); };

  try { await n.connect(srv); net = n; mErr(''); then(n); } catch (e) { mErr(String((e as Error).message || e) + ' Check the server address.'); }
}
watchInit({ begin: netBegin, connect: mpConnect, server: () => mServer.value.trim() || defaultServer(), name: () => mName.value.trim().slice(0, 14) || 'Rigger', code: () => mCode.value, net: () => net, err: mErr });
$('mCreate').addEventListener('click', () => mpConnect(n => { n.send({ t: 'create', name: pname, key: keyFor(pname) }); if (lobbyGunsPref()) n.send({ t: 'set', guns: true }); }));
$('mJoinBtn').addEventListener('click', () => { const c = mCode.value.trim().toUpperCase(); if (c.length !== 5) { mErr('Lobby codes are five letters.'); return; } mpConnect(n => n.send({ t: 'join', code: c, name: pname, key: keyFor(pname) })); });
mCode.addEventListener('keydown', e => { if (e.key === 'Enter') $('mJoinBtn').click(); });
$('mLeave').addEventListener('click', () => { net?.send({ t: 'leave' }); });
$('mSide').addEventListener('click', () => { const l = net?.lobby, me = l?.players.find(p => p.id === l.you), c = l?.out ?? 1, outT = c % 3 === Math.floor(c / 3) ? c % 3 + 3 : c % 3; net?.send({ t: 'team', v: me && me.team === outT ? 0 : 1 }); });
$('mReady').addEventListener('click', () => { const l = net?.lobby, me = l?.players.find(p => p.id === l.you); net?.send({ t: 'ready', v: !(me && me.ready) }); });
$('mStart').addEventListener('click', () => net?.send({ t: 'start' }));
$('mMade').addEventListener('click', () => { if (MADE.code) net?.send({ t: 'set', plan: MADE.code }); });
mDiffB.forEach((b, i) => b.addEventListener('click', () => net?.send({ t: 'set', diff: i })));
// The host's kind of game: the yard's faction holds the yard's team, the outpost's the other; in a free for all the starts take turns.
$('mTeams').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('[data-t]') as HTMLButtonElement | null, l = net?.lobby; if (!b || !l || b.disabled) return;
  const n = MAPS[baseOf(l.map)]?.ring || 0, L = TEAM_LAYOUTS[n]?.[+b.dataset.t!]; if (!L) return; if (+b.dataset.t! === 0) { net?.send({ t: 'set', mt: null }); return; }
  const code = l.out ?? 1, lh = Math.floor(code / 3), lf = code % 3, cyc = [lh, lf, ...[0, 1, 2].filter(f => f !== lh && f !== lf)], facs: number[] = Array(n).fill(-1);
  L.teams.forEach((grp, gi) => { for (const s of grp) facs[s] = L.teams.length === 2 ? (gi === 0 ? lh : lf) : cyc[gi % cyc.length]; });
  net?.send({ t: 'set', mt: { n, groups: L.teams.map(x => x.slice()), facs } }); });
$('mStarts').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('[data-s]') as HTMLElement | null; if (b) net?.send({ t: 'team', s: +b.dataset.s! }); }); mFoeB.forEach((b, i) => b.addEventListener('click', () => { const c = net?.lobby?.out ?? 1; net?.send({ t: 'set', out: Math.floor(c / 3) * 3 + FOE_FAC[i] }); })); mHomeB.forEach((b, i) => b.addEventListener('click', () => { const c = net?.lobby?.out ?? 1; net?.send({ t: 'set', out: i * 3 + c % 3 }); })); mMapB.forEach((b, i) => b.addEventListener('click', () => net?.send({ t: 'set', map: mapCode(+(b.dataset.b ?? i), sizeOf(lobMap)) }))); mSizeB.forEach(b => b.addEventListener('click', () => net?.send({ t: 'set', map: mapCode(baseOf(lobMap), +(b.dataset.s || 0)) })));
showMode();
const diffBtns = Array.from($('diff').querySelectorAll('button')) as HTMLButtonElement[];
const showDiff = () => diffBtns.forEach((b, i) => { b.classList.toggle('on', i === diffI); b.setAttribute('aria-pressed', String(i === diffI)); });
diffBtns.forEach((b, i) => b.addEventListener('click', () => { diffI = i; showDiff(); save(); })); showDiff();
const mapBtns = Array.from($('maps').querySelectorAll('button')) as HTMLButtonElement[];
const sizeBtns = Array.from($('sizes').querySelectorAll('button')) as HTMLButtonElement[];
const teamRow = $('teams');
/** The kind-of-game buttons, for a map with more than two starts only. */
const showTeams = () => {
  const n = startsHere(), L = n ? TEAM_LAYOUTS[n] || [] : []; teamRow.hidden = L.length < 2; if (teamI >= L.length) teamI = 0;
  const say: Record<string, string> = { '1v1': 'One on one, the rest of the starts left empty', '2v2': 'You and one ally against two', '3v3': 'You and two allies against three', '4v4': 'You and three allies against four', 'Free for all': 'Every start for itself' };
  teamRow.innerHTML = L.map((l, i) => `<button type="button" data-t="${i}" class="${i === teamI ? 'on' : ''}" aria-pressed="${i === teamI}">${l.name}<small>${say[l.name] || ''}</small></button>`).join('');
};
teamRow.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('[data-t]') as HTMLElement | null; if (!b) return; teamI = +b.dataset.t!; showTeams(); showSide(); if (mode === 'skirm' && builtTeam !== teamKey()) fresh(); });
const showMap = () => { showTeams(); showVars(); mapBtns.forEach((b, i) => { const on = +(b.dataset.b ?? i) === baseOf(mapI); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); sizeBtns.forEach(b => { const on = +(b.dataset.s || 0) === sizeOf(mapI); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); };
/** Picks a map, keeping the size; a number of 10 or more is a whole map code with its size. */
const varBtns = Array.from($('vars').querySelectorAll('button')) as HTMLButtonElement[];
const showVars = () => varBtns.forEach(b => { const id = b.dataset.v!, off = id === 'hid' && !hidOK(), on = vars.includes(id) && !off; b.disabled = off; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
varBtns.forEach(b => b.addEventListener('click', () => { const id = b.dataset.v!; vars = vars.includes(id) ? vars.filter(v => v !== id) : [...vars, id]; showVars(); save(); if (mode === 'skirm' && id === 'hid') fresh(); }));
const useMap = (code: number) => { mode = 'skirm'; mapI = code % 100; showMap(); showMode(); save(); if (game.mapI % 100 !== mapI || game.mission) fresh(); };
// Picking a map from the list puts any made map away; the map maker's Play button puts it back in use.
const pickMap = (i: number) => { usePlan(null); showMade(); useMap(i >= 10 ? i : mapCode(i, sizeOf(mapI))); };
const pickSize = (s: number) => { usePlan(null); showMade(); useMap(mapCode(baseOf(mapI), s)); };
const showMade = () => { const n = $('makerNote'); if (n) n.textContent = MADE.plan ? 'Your made map is in use. Pick any map above to put it away.' : 'Lay out your own map and share it as a code'; };
const playMade = (code: number) => { mapI = code % 100; mode = 'skirm'; showMap(); showMode(); showMade(); fresh(); start(); };
$('makerBtn').addEventListener('click', () => openMaker(playMade));
// A made map's code after #map= in the address loads it, once the page is up.
queueMicrotask(() => { const hm = location.hash.match(/map=(M[\w-]+)/); const P = hm ? usePlan(hm[1]) : null; if (P) { mapI = planMap(P) % 100; mode = 'skirm'; showMap(); showMode(); showMade(); fresh(); } });
mapBtns.forEach((b, i) => b.addEventListener('click', () => pickMap(+(b.dataset.b ?? i)))); sizeBtns.forEach(b => b.addEventListener('click', () => pickSize(+(b.dataset.s || 0)))); showMap();
// The skirmish card: both sides' badges, the map about to be played and the crew you start with. It is redrawn while the menu is up,
// so it follows every pick (the world behind the menu is rebuilt for the map and sides picked, and the card reads that world).
const mcMap = ($('mcMap') as HTMLCanvasElement).getContext('2d')!; let mcKey = '';
const matchCard = () => {
  if (mode !== 'skirm' || $('menu').hidden || !game || !game.buildings.length) return;
  // Playing the Veyl or the Gloam, you hold the far end (sidesWanted): the world behind the menu is built that way round already.
  const you = teamPlan() ? game.myTeam : sideI === 0 ? SIDE.home : SIDE.out, me = fac(you), foes = [...new Set(game.buildings.filter(b => b.team !== you && b.kind === FACTION[b.team].hq && !isFriend(b.team, you)).map(b => fac(b.team)))], foe = foes.length ? foes[0] : fac(foeOf(you));
  const many = startsHere() > 2 && teamI > 0, key = [me, foe, MAP.name, mapI, game.props.length, game.buildings.length, diffI, raidOn(), many, varsNow().join(), Object.keys(hud.icons).length, Object.keys(hud.portraits).length].join('|'); if (key === mcKey) return; mcKey = key;
  const side = (f: number, you: boolean) => `${emblem(f)}<b>${FACTION[f].name}</b><small>${you ? 'You' : raidOn() ? 'They only raid' : many ? 'and the rest' : 'Them'}</small>`;
  $('mcYou').innerHTML = side(me, true); $('mcYou').className = 'mc-side you'; $('mcFoe').innerHTML = side(foe, false); $('mcFoe').className = 'mc-side';
  $('mcTag').textContent = `${MAP.name} · ${['Medium', 'Small', 'Large', 'Vast'][sizeOf(mapI)] || ''}`;
  $('mcLine').textContent = `${DIFFS[diffI].name}: ${DIFFS[diffI].blurb.toLowerCase()}. ${MAP.hid ? 'Their base is somewhere out there: send a scout to find it.' : 'Both bases are on the survey sheet from the start.'}${varsNow().filter(v => v !== 'hid').length ? ' Variants: ' + varsNow().filter(v => v !== 'hid').map(v => VARIANTS.find(x => x.id === v)!.name).join(', ') + '.' : ''}`;
  hud.preview(game, mcMap, you);
  const crew = (Object.keys(UNIT) as Kind[]).filter(k => (UNIT[k].team ?? 0) === me && hud.portraits[k]);
  const pick = [...crew.filter(k => isWorker(k)).slice(0, 1), ...crew.filter(k => !isWorker(k))].slice(0, 5);
  $('mcCrew').innerHTML = pick.map(k => `<figure><img src="${hud.portraits[k]}" alt=""><figcaption>${UNIT[k].name}</figcaption></figure>`).join('');
};
setInterval(() => { try { matchCard(); } catch (e) { console.warn('match card', e); } }, 450);
const sensEl = $('sens') as HTMLInputElement, volEl = $('vol') as HTMLInputElement; sensEl.value = String(sens); volEl.value = String(vol);
sensEl.addEventListener('input', () => { sens = +sensEl.value; game.sens = sens; pad.sens = sens; save(); });
volEl.addEventListener('input', () => { vol = +volEl.value; setVolume(vol); save(); });
const musEl = $('mus') as HTMLInputElement; musEl.checked = mus; musEl.addEventListener('change', () => { mus = musEl.checked; setMusic(mus); save(); syncOpts(); });
// ---- options tab
const sens2 = $('sens2') as HTMLInputElement, vol2 = $('vol2') as HTMLInputElement, mus2 = $('mus2') as HTMLInputElement, gfxB = Array.from($('gfx').querySelectorAll('button')) as HTMLButtonElement[];
// Edge smoothing is the first thing to go when Auto has had to drop the resolution.
const aoFor = () => lv() === 1 ? 0 : 1;
const glowFor = () => lv() === 1 ? 0 : 1;
const aaFor = () => lv() === 1 ? 0 : 4;
function applyOpts() { cbOn = OPT.colors > 0; document.body.classList.toggle('cb', cbOn); hud.cb = hud2.cb = cbOn; stageOpts(); pipe.shadowEvery = lv() === 1 ? 3 : 1; pipe.setShadowSize(lv() === 1 ? 1024 : 2048);   /* stage 10: Low draws a quarter of the shadow map (tools/perfbench.mjs) */ pipe.aa = aaFor(); pipe.ao = aoFor(); pipe.glow = pipe.shafts = glowFor(); LAMP_ON.value = lv() !== 1; pipe.w = 0; relabel(); resize(); }
/** The names the HUD prints for keys: touch buttons, a controller's buttons when one was used last (src/options.ts PAD_GLYPH), else keys. */
function relabel() { KEYNAME.pad = INPUT.pad && !touchOn ? padGlyph : null; hud.relabel(touchOn ? k => TOUCHKEYS[k] ?? k : INPUT.pad ? padLetter : Object.keys(fpMap()).length ? k => keyText(fk(k === 'Tab' || k === 'Space' ? k : 'Key' + k)) : null); }
/** On a touch screen the HUD names the on-screen buttons instead of keys. */
const TOUCHKEYS: Record<string, string> = { RMB: 'Aim', MMB: 'Send', TAB: 'Swap', Tab: 'Swap', Space: 'Dash twice', C: 'Ability', Q: 'Back', V: 'Squad', G: 'QM', R: 'Reload' };
function syncOpts() { fovEl.value = String(fovH); $('fovV').textContent = fovH + '°'; syncHud(); adsEl.value = String(adsSens); $('adsV').textContent = '×' + adsSens.toFixed(2); sens2.value = sensEl.value = String(sens); if (document.activeElement !== sensN) sensN.value = sens.toFixed(2); $('cm360').textContent = cmPerTurn(sens, OPT.dpi).toFixed(1) + ' cm / turn at ' + OPT.dpi + ' DPI'; optPage?.sync(); vol2.value = volEl.value = String(vol); mus2.checked = musEl.checked = mus; gfxB.forEach((b, i) => b.classList.toggle('on', i === gfxI)); }
/** Which set of keys Options is showing: first person, or the command view. */
let keySet: 'fp' | 'cmd' = 'cmd';
const keySetB = Array.from($('keySet').querySelectorAll('button')) as HTMLButtonElement[], layoutB = Array.from($('keyLayout').querySelectorAll('button')) as HTMLButtonElement[], LAYOUTS: Layout[] = ['name', 'grid'];
function showKeys() {
  const list = keySet === 'fp' ? fpBinds() : CMD_BINDS, key = (id: string) => keySet === 'fp' ? fk(id) : ck(id); let grp = '', html = '';
  for (const b of list) { if (keySet === 'cmd' && b.grp !== grp) { grp = b.grp; html += `<h4>${grp}</h4>`; } const on = rebinding === keySet + ':' + b.id; html += `<button type="button" data-a="${b.id}" class="${on ? 'on' : ''}">${b.label}<b>${on ? 'Press a key' : keyRaw(key(b.id))}</b></button>`; }
  $('keys').innerHTML = html;
  keySetB.forEach((b, i) => { const on = (i ? 'cmd' : 'fp') === keySet; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  $('abKeysRow').hidden = keySet !== 'fp'; abB.forEach((b, i) => { const on = ABKEYS[i] === KB.ab; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  $('keyLayoutRow').hidden = keySet !== 'cmd'; layoutB.forEach((b, i) => { const on = LAYOUTS[i] === KB.layout; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
keySetB.forEach((b, i) => b.addEventListener('click', () => { keySet = i ? 'cmd' : 'fp'; rebinding = ''; showKeys(); }));
layoutB.forEach((b, i) => b.addEventListener('click', () => { KB.layout = LAYOUTS[i]; save(); showKeys(); }));
// Ability keys (stage 9a): Fixed slots for every body, or Classic, every key as it was. Each keeps its own changed keys.
const abB = Array.from($('abKeys').querySelectorAll('button')) as HTMLButtonElement[], ABKEYS: AbKeys[] = ['fixed', 'classic'];
abB.forEach((b, i) => b.addEventListener('click', () => { KB.ab = ABKEYS[i]; rebinding = ''; save(); showKeys(); applyOpts(); }));
sens2.addEventListener('input', () => { sens = +sens2.value; game.sens = sens; pad.sens = sens; save(); syncOpts(); }); vol2.addEventListener('input', () => { vol = +vol2.value; setVolume(vol); save(); syncOpts(); });
sensEl.addEventListener('input', syncOpts); volEl.addEventListener('input', syncOpts);
mus2.addEventListener('change', () => { mus = mus2.checked; setMusic(mus); save(); syncOpts(); });
const fovEl = $('fovH') as HTMLInputElement, adsEl = $('adsSens') as HTMLInputElement; fovEl.min = String(FOV.min); fovEl.max = String(FOV.max);
fovEl.addEventListener('input', () => { fovH = +fovEl.value; save(); syncOpts(); });
// ---- slim HUD (stage 7): HUD size, edge margin, key hints and view model size
const hudSEl = $('hudScale') as HTMLInputElement, hudAEl = $('hudSafe') as HTMLInputElement, hintB = Array.from($('hintPick').querySelectorAll('button')) as HTMLButtonElement[], vmB = Array.from($('vmPick').querySelectorAll('button')) as HTMLButtonElement[], arcB = Array.from($('arcPick').querySelectorAll('button')) as HTMLButtonElement[];
hudReady = true; syncHud();
function syncHud() { if (!hudReady) return; hudSEl.value = String(Math.round(HUDSET.scale * 100)); $('hudScaleV').textContent = Math.round(HUDSET.scale * 100) + '%'; hudAEl.value = String(Math.round(HUDSET.safe * 100)); $('hudSafeV').textContent = Math.round(HUDSET.safe * 100) + '%';
  hintB.forEach((b, i) => { const on = HINTS[i] === HUDSET.hints; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); vmB.forEach((b, i) => { const on = i === vmSize; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); arcB.forEach((b, i) => { const on = i === ARC_OPT.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); }
hudSEl.addEventListener('input', () => { HUDSET.scale = +hudSEl.value / 100; save(); syncHud(); resize(); }); hudAEl.addEventListener('input', () => { HUDSET.safe = +hudAEl.value / 100; save(); syncHud(); resize(); });
hintB.forEach((b, i) => b.addEventListener('click', () => { HUDSET.hints = HINTS[i]; save(); syncHud(); })); vmB.forEach((b, i) => b.addEventListener('click', () => { vmSize = i; save(); syncHud(); })); arcB.forEach((b, i) => b.addEventListener('click', () => { ARC_OPT.mode = i; save(); syncHud(); }));   /* Arc guides: On, Braced only, Off (src/arc.ts) */
// ---- end slim HUD adsEl.addEventListener('input', () => { adsSens = +adsEl.value; save(); syncOpts(); });
// ---- stage 10: the Options page's sections and the settings in src/options.ts
/** Hands the Options settings to the parts of the game that read them: colour set (CSS variables for the HUD), screen flash, kill freeze,
 *  the frame counter, subtitle look. Show only. */
function stageOpts() {
  const C = colorSet(), st = document.body.style; for (const [k, v] of [['--grn', C.mine], ['--mag', C.foe], ['--red', C.low], ['--teal', C.shield], ['--ping', C.ping], ['--ally', C.ally], ['--dmg', C.dmg], ['--crit', C.crit], ['--chg', C.charged]]) st.setProperty(k, v);
  for (let i = 0; i < 4; i++) document.body.classList.toggle('cs' + i, OPT.colors === i);
  pipe.flashOpt = flashK(); feelOpt.motion = flashK() < .5 ? .3 : 1; $('fps').hidden = !OPT.fps;
  for (const e of document.querySelectorAll<HTMLElement>('.subs')) { e.style.setProperty('--sbg', String(OPT.subBg)); e.style.setProperty('--ssz', String(OPT.subSize)); }
}
/** "Reset this section" for the settings kept here rather than in src/options.ts. */
function resetOld(sec: Sec) {
  if (sec === 'mouse') { sens = 1; adsSens = 1; game.sens = sens; pad.sens = sens; }
  if (sec === 'video') { gfxI = 0; autoLv = 2; autoQ.reset(); fovH = FOV.def; HUDSET.scale = 1; HUDSET.safe = 0; HUDSET.hints = 'first'; vmSize = 1; ARC_OPT.mode = 0; }
  if (sec === 'sound') { vol = .5; mus = true; setVolume(vol); setMusic(mus); }
  if (sec === 'keys') { for (const m of [KB.fp, KB.fx, KB.cmd]) for (const k of Object.keys(m)) delete m[k]; KB.layout = 'name'; KB.ab = 'fixed'; touchPref = 'auto'; showKeys(); showTouch(); setTouch(touchWanted()); }
  save(); syncOpts(); syncHud(); resize();
}
startSubs(); const subsEl = $('hud').querySelector('#subs') as HTMLElement;   // player one's box (player two's HUD is a copy with the same ids)
optPage = buildOptions($('pOpts'), { changed: () => { save(); applyOpts(); syncOpts(); }, resetOld });
const sensN = $('sensN') as HTMLInputElement;
sensN.addEventListener('change', () => { const v = Math.max(.1, Math.min(5, +sensN.value || 1)); sens = Math.round(v * 100) / 100; game.sens = sens; pad.sens = sens; save(); syncOpts(); });
gfxB.forEach((b, i) => b.addEventListener('click', () => { gfxI = i; autoLv = 2; autoQ.reset(); save(); syncOpts(); applyOpts(); }));
$('keys').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return; const a = keySet + ':' + (b.dataset.a || ''); rebinding = rebinding === a ? '' : a; showKeys(); });
$('keysReset').addEventListener('click', () => { const m = keySet === 'fp' ? fpMap() : KB.cmd; for (const k of Object.keys(m)) delete m[k]; if (keySet === 'cmd') KB.layout = 'name'; rebinding = ''; save(); showKeys(); applyOpts(); });
// A first-person binding can also be given one of the mouse's side buttons.
addEventListener('mousedown', e => {
  if (!rebinding || !rebinding.startsWith('fp:') || e.button < 3) return; e.preventDefault(); e.stopImmediatePropagation();
  rebind('fp', rebinding.slice(3), 'Mouse' + e.button); save(); rebinding = ''; showKeys(); applyOpts();
}, true);
addEventListener('keydown', e => {
  if (!rebinding) return; e.preventDefault(); e.stopImmediatePropagation();
  if (e.code !== 'Escape') { const i = rebinding.indexOf(':'), set = rebinding.slice(0, i) as 'fp' | 'cmd'; rebind(set, rebinding.slice(i + 1), e.code); save(); }
  rebinding = ''; showKeys(); applyOpts();
}, true);
const touchB = Array.from($('touchPick').querySelectorAll('button')) as HTMLButtonElement[], TP: TouchPref[] = ['auto', 'on', 'off'];
const showTouch = () => touchB.forEach((b, i) => { const on = TP[i] === touchPref; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
touchB.forEach((b, i) => b.addEventListener('click', () => { touchPref = TP[i]; save(); showTouch(); setTouch(touchWanted()); }));
syncOpts(); showKeys(); applyOpts(); showTouch(); setTouch(touchWanted());
$('full').addEventListener('click', () => { try { const p: any = document.fullscreenElement ? document.exitFullscreen() : $('game').requestFullscreen(); if (p && p.catch) p.catch(() => { /* optional */ }); } catch (e) { /* optional */ } });

// ---------------------------------------------------------------- loop
let last = performance.now(), freeShown = false;
/** Tests that only care about the rules hold the picture still: no game on this page draws until they let go. */
let still = false;
/** The player's rack of guns (src/loot): loaded once from the best store this machine has (Steam, the browser's storage, else memory) and
 *  handed to each match the first time that match has loot. Browser only: the match server never sees it. */
void (async () => { try { const store = await pickStore(), s = new RackSave({ store, local: store.name === 'steam' ? new BrowserStore() : null }); await s.load(); rackSave = s; showBring(); showRack(); rackWhy = store.name === 'memory' ? 'no storage on this browser: racked guns last until the page closes' : s.readOnly ? 'saved by a newer version of the game: read only' : ''; } catch (e) { rackWhy = 'the rack could not be loaded'; } })();
addEventListener('pagehide', () => { void rackSave?.flush(); });
/** The rack a match's panel shows: online the server's copy (it changes through server commands), else this machine's. */
function lootRack(g: Game) { if (!g.loot || g.loot.rack) return; if (net && g.net === net) g.loot.rack = serverRack(() => net?.rack?.items ?? []); else if (rackSave) g.loot.rack = savedRack(rackSave, !rackWhy, rackWhy); }
/** Bring two, offline: once a person's match is under way, the two marked guns wait for the first barracks (src/loot/play.ts lootBring). A
 *  skirmish as the Veyl or the Gloam, and split screen, run on a host game: player one brings, and what the rack at its barracks changes is
 *  saved to this machine's rack. Online the server does all of this. */
const BROUGHT = new WeakSet<Game>();
function bringIn() {
  if (!rackSave || rackSave.readOnly || cutP.on || !$('menu').hidden) return;
  const host = split ? split.host : !game.net && game.phase === 'play' && game.me ? game : null; if (!host || BROUGHT.has(host)) return; BROUGHT.add(host);
  if (split) setRackHook(host, (_pid, op, code, id) => { rackSave?.change(r => op === 'put' ? (id ? { ok: true, rack: r } : addItem(r, { code, id: gunId(code, Date.now(), r.items.length), at: Date.now(), from: 'match' })) : op === 'take' ? takeOff(r, id, Date.now()) : scrapRack(r, id, Date.now())); });
  const r = rackSave.rack, list = r.bring.map(id => r.items.find(x => x.id === id)).filter(Boolean).map(x => ({ id: x!.id, code: x!.code }));
  if (list.length) lootBring(host, split ? 1 : OFFLINE_PID, list);
}
/** A match is over: what it adds to the rack's counts, and a toast on the end screen for each achievement that newly earned. */
async function rackEnd(g: Game) {
  const box = $('endAch'); box.hidden = true; box.innerHTML = ''; if (!rackSave || rackSave.readOnly || !g.me && !g.tally.kills) return;
  rackSave.change(r => addCounts(r, rackCounts(g), Date.now())); const fresh = await rackSave.fire(); void rackSave.flush();
  if (!fresh.length) return; box.innerHTML = fresh.map((id, i) => { const a = ACHIEVEMENTS.find(x => x.id === id)!; return `<div class="ach" style="animation-delay:${i * .35}s"><i></i><span>Achievement</span><b>${a.name}</b><small>${a.text}</small></div>`; }).join(''); box.hidden = false;
}
/** The Rack screen's copies: this machine's, and the server's while connected and it keeps one. */
function rackSources(): RackSource[] {
  const out: RackSource[] = [];
  if (rackSave) { const s = rackSave; out.push({ id: 'local', name: 'On this machine', rack: () => s.rack, canScrap: true, change: fn => { const res = s.change(fn); void s.flush(); return { ok: res.ok, why: (res as any).why }; },
    note: () => s.readOnly ? 'Saved by a newer version of the game: read only.' : rackWhy ? `Not saved: ${rackWhy}.` : '' }); }
  if (net && net.rack) { const n = net; out.push({ id: 'server', name: 'On the server (online)', rack: () => n.rack as any, canScrap: false, change: fn => { const res = fn(n.rack as any); if (res.ok) n.send({ t: 'bring', ids: res.rack.bring }); return { ok: res.ok, why: (res as any).why }; },
    note: () => 'The server keeps this copy for your name online. Guns on it are scrapped from the rack at your barracks in a match.' }); }
  return out;
}
function showRack() { if (rackTab) drawRack($('pRack'), rackSources()); }
$('pRack').addEventListener('click', e => { if (rackClick(e.target as HTMLElement, rackSources())) { showRack(); showBring(); } });
/** The "bringing" strips: on the skirmish card, the campaign brief and the lobby (the server's copy there, with what the lobby allows). */
function showBring() {
  const local = rackSave?.rack ?? null; $('mcBring').innerHTML = bringStrip(local, '', sideI);   // a skirmish brings the marks of the side picked $('bBring').innerHTML = bringStrip(local);
  const l = net?.lobby as any, vs = l && l.players && (l.players as { team: number }[]).some(p => p.team >= 0 && p.team !== l.players.find((q: any) => q.team >= 0)?.team);
  $('mBring').innerHTML = !l || !l.code ? '' : bringStrip(net?.rack as any ?? null, l.ranked ? 'Ranked: no racked guns come in.' : vs && !l.guns ? 'Versus with Brought guns off: none come in.' : net?.rack ? '' : 'The server keeps no rack for your name yet.');
  { const n = rackSave?.rack.items.length ?? 0, b = rackSave?.rack.bring.length ?? 0; const e = $('plRack'); if (e) e.textContent = n ? `${n} racked, bringing ${b}` : 'Your guns, and the two you bring'; }
}
/** The end of a match, stage 13: the result card gets the player's own numbers from the scoreboard and the Rack line (the two guns the
 *  next match brings, and a way to the Rack), and the best moment replay plays first, with the result card hidden for at most its length. */
function endFlow(g: Game) {
  const fe = $('endFlow'), fr = $('endRack'), r = g.me || g.net ? board(g).rows.find(x => x.me) : null;
  fe.hidden = !r; if (r) fe.innerHTML = [[r.s.k, 'kills'], [r.s.d, 'deaths'], [Math.round(r.s.dmg), 'damage dealt'], [Math.round(r.s.heal), 'healing given'], [Math.round(r.s.ore), 'ore you brought in'], [r.s.bk, 'buildings broken']].map(([n, w]) => `<span><b>${n}</b>${w}</span>`).join('') + (bestOf(g) && !game2 ? '<button type="button" class="mini-btn" id="endBest">Watch your best moment</button>' : '');
  const rk = rackSave?.rack ?? null; fr.hidden = !rk; if (rk) fr.innerHTML = bringStrip(rk, '', fac(g.myTeam)) + '<button type="button" class="mini-btn" id="endToRack">Change on the Rack</button>';
  const eb = document.getElementById('endBest'); if (eb) eb.onclick = () => { if (!replaying(g)) { $('end').hidden = true; playBest(g, document.body, () => { if (game === g && g.phase === 'over') $('end').hidden = false; }); } };
  const er = document.getElementById('endToRack'); if (er) er.onclick = () => { toMenu(); rackTab = true; optsOpen = false; showMode(); showRack(); };
  if (game2 || !g.me) return; $('end').hidden = true; playBest(g, document.body, () => { if (game === g && g.phase === 'over') $('end').hidden = false; });
}
function frame(now: number) {
  // The first frame's time stamp can be earlier than the moment this script set `last` (a long boot), which made dt about -18 s:
  // the screen flash and shake then grew instead of fading (to about 46) and whitened the first frames of a match.
  frameMs += (Math.min(1000, now - last) - frameMs) * .2; pumpIcons();
  const dt = Math.max(0, (now - last) / 1000); last = now; watchFrame(game, dt); game.fovH = fovH; game.adsSens = adsSens; game.vmSize = vmSize; if (game2) { game2.fovH = fovH; game2.adsSens = adsSens; game2.vmSize = vmSize; } if (still) { game.noRender = true; if (game2) game2.noRender = true; }
  // Without mouse capture, holding the cursor near a screen edge turns the view.
  pad.frame(); if (touchOn) document.body.classList.toggle('playing', live());
  { let ex = 0; if (freeMouse && !touchOn && moved && live() && !game.tab) { ex = curX < .1 ? (curX - .1) / .1 : curX > .9 ? (curX - .9) / .1 : 0; game.mdx += ex * 900 * dt; }
    hud.edge = freeMouse && !touchOn ? (ex ? 2 : 1) : 0; }   // slim HUD (stage 7): the HUD shows the screen-edge note briefly, only when it applies
  if (freeMouse !== freeShown) { freeShown = freeMouse; $('freeNote').hidden = !freeMouse; }
  if (split && game2) {
    if (game.phase !== 'paused' && !holding(game, 0)) split.frame(dt);
    padPoll(dt);
    audioSeat(.65, 0); game.update(dt); audioSeat(.65, 1); game2.update(dt); audioSeat(1, 0);
  } else { if (split && game.phase !== 'paused' && !holding(game, 0)) split.frame(dt); if (cutP.on) cutP.frame(dt); if (!still) padPoll(dt); game.update(dt); }
  lootRack(game); if (game2) lootRack(game2); bringIn(); rangeFrame(game);
  subsFrame(dt, live() && !game.cmd.on ? subsEl : null); if (!live() || game.cmd.on) subsEl.hidden = true;
  pingHud(game.net, live());   // online: the delay to the server and lost packets, and the warning line (src/netping.ts)
  // The frame counter (Options, Video: Show frame rate): frames a second, and with frame time the median and 95th percentile over the last second.
  if (OPT.fps) { fpsQ.frame(Math.min(1000, dt * 1000), now / 1000, 0, false, false); fpsN++; fpsT += dt; if (fpsT >= .5) { const f = Math.round(fpsN / fpsT); $('fps').textContent = OPT.fps === 2 ? `${f} fps · ${fpsQ.median().toFixed(1)} ms · 95% ${fpsQ.p95().toFixed(1)} ms${gfxI === 0 ? ' · Auto ' + ['', 'Low', 'Medium', 'High'][autoLv] : ''}` : `${f} fps`; fpsN = 0; fpsT = 0; } }
  const GL = SIDE.out === 2, classic = fac(SIDE.home) === 0 && fac(SIDE.out) !== 0, hqN = (t: number) => BLD[FACTION[t].hq].name;
  if (game.story) { /* a story job writes its own end screen */ }
  else if (game.phase === 'over' && !ended && !game.story && split && !classic && splitMode === 'veyl') { const mine = SIDE.out, foe = SIDE.home; $('endTitle').textContent = game.won ? `${FACTION[mine].name} take the valley` : `${FACTION[mine].name} lose the valley`; $('endTitle').className = 'logo sm'; $('endLine').textContent = game.won ? `Every ${hqN(foe)} at the yard is down.` : `The last ${hqN(mine)} at the outpost fell.`; }
  else if (game.phase === 'over' && !ended && !game.story && split && !classic && splitVs && game2) { const a = SIDE.home, b = SIDE.out, same = fac(a) === fac(b); $('endTitle').textContent = game.won ? (same ? 'Player one holds the valley' : `${FACTION[a].short} holds the valley`) : same ? 'Player two takes the valley' : `${FACTION[b].short} takes the valley`; $('endTitle').className = 'logo sm'; $('endLine').textContent = game.won ? `Player one broke every ${hqN(b)} at the outpost.` : `Player two broke every ${hqN(a)} at the yard.`; }
  else if (!classic) { /* the generic lines above, or the standard end screen */ }
  else if (game.phase === 'over' && !ended && !game.story && split && splitMode === 'veyl' && GL) { $('endTitle').textContent = game.won ? 'The Gloam take the valley' : 'The swarm withers'; $('endTitle').className = 'logo sm'; $('endLine').textContent = game.won ? 'Every Headframe is chewed to scrap. The Bloom runs to the horizon.' : 'The last Mother Cap is mulch. The crew are already burning the carpet.'; }
  else if (game.phase === 'over' && !ended && !game.story && split && splitMode === 'veyl') { $('endTitle').textContent = game.won ? 'The Veyl take the valley' : 'The Chorus falls silent'; $('endTitle').className = 'logo sm'; $('endLine').textContent = game.won ? 'Every Headframe is down. The Ironhold dig somewhere else now.' : 'The last Choir Stone broke. The crew are already pricing the glass.'; }
  if (game.phase === 'over' && !ended && split && classic && splitVs && game2 && !game.story) { $('endTitle').textContent = game.won ? 'Ironhold holds the valley' : GL ? 'The Gloam take the valley' : 'The Veyl take the valley'; $('endTitle').className = 'logo sm'; $('endLine').textContent = game.won ? (GL ? 'Player one squashed every Mother Cap. Player two, the Bloom is drying out.' : 'Player one broke every Choir Stone. Player two, the singing has stopped.') : 'Player two broke the Headframe. Player one, the Charter will be billing your next of kin.'; }
  if (game.phase === 'over' && !ended) endFlow(game);   // stage 13: the player's numbers, the Rack line, then the best moment replay before the results (src/flowshow.ts)
  if (game.phase === 'over' && !ended) { ended = true; if (!game.story && !game2 && (CAREER.ctx || !game.net)) hud.showYou(closeMatch(game, CAREER.ctx)); void rackEnd(game); const m = mode !== 'skirm' ? game.story : null; if (m && game.won) { const i = MISSIONS.indexOf(m); if (i < STORY_JOBS) { if (i >= camp) STORY.oreTotal += m.out ? game.stats.minedV : game.stats.mined; camp = Math.max(camp, i + 1); } else sideDone |= 1 << (i - STORY_JOBS); if (camp >= MP_AFTER) mpOpen = true; save(); } $('again').textContent = m ? (game.won ? (MISSIONS.indexOf(m) < STORY_JOBS - 1 ? 'Next job' : MISSIONS.indexOf(m) === STORY_JOBS - 1 ? 'Watch the ending' : 'Run it again') : 'Try that again') : split ? 'Another shift' : game.net ? 'Back to the lobby' : 'Another shift'; }
  // Auto picture quality (stage 10, src/options.ts AUTO): a step down a level when the 95th percentile frame time has stayed over 20 ms for 3 s,
  // a step up when it has stayed under 12 ms for 10 s; not in a match's first 5 s, at most one step per 5 s. Only while a match is being played.
  if (gfxI === 0 && live() && !still && !document.hidden) { const st = autoQ.frame(Math.min(1000, dt * 1000), now / 1000, game.time, autoLv > 1, autoLv < 3); if (st) { autoLv += st; applyOpts(); } }
  requestAnimationFrame(frame);
}
(window as any).__ore = { /** for tests and pictures: the practice range (stage 11) */ range: { start: (o: RangeStart) => startRange(o), menu: () => openRangeMenu({ start: startRange, lock: () => lock() }), of: () => rangeOf(game), picking: () => pickerOpen() }, keys: { KB, ck, rebind, show: () => showKeys() }, /** for tests: the stage 13 flow (src/flow.ts) */ flow: { board, aimPing, pingsNow, eventsOf, bestOf, lootOf, faceAt, openGround, holdBest, replaying }, /** for tests: the connection read-out's state and another player's movement state as this screen shows it (stage 12) */ net12: { ping: () => game.net ? pingOf(game.net) : null, bits: (u: any) => remoteBits(u), lift: (u: any) => remoteLift(u), squash: (u: any) => remoteSquash(u) }, /** for tests and pictures: the stage 10 settings and their page */ opts: { OPT, open: (sec: Sec) => optPage?.open(sec), apply: () => { save(); applyOpts(); syncOpts(); }, INPUT, autoLv: () => autoLv }, /** for tests and pictures: the kit table and the charged meter (src/kit.ts, src/kitplay.ts) */ kit: { KIT, CHARGED, KITSHOW, kitState, meterOf, pidOf, abilityOf, whyNot }, /** for tests and pictures: the match's loot and the item code maker */ loot: { lootOf, carryOf, itemCode, OFFLINE_PID }, flushIcons: () => pumpIcons(true), MAP: () => MAP, ter: () => TER, models: MD, tx: TX, mats: M, gloamB: GLOAM_BUILDINGS, gloamBloom: bloomPatch, sounds: { ready: soundsReady, sfx }, quit, atlasUsed: MD.atlasUsed, game, start, pipe, hud, hud2, startSplit, startVeyl, pause, resume, touch: pad, setTouch, reg: { defineAbilities, abilitiesOf, useAbility, defineBuildings, UNIT, BLD, isFriend }, padDrive: (p: Gamepad, dt = 1 / 30) => padDrive(game, p, 0, dt), split: () => split, game2: () => game2, setFree: (v: boolean) => { freeMouse = v; }, hold: (v: boolean) => { still = v; if (!v) { game.noRender = false; if (game2) game2.noRender = false; } }, pickMap, pickSize, portraits: (only?: Kind[]) => portraits(true, only), setRaid: (v: boolean) => { raid = v; showSide(); if (mode === 'skirm' && builtTeam !== teamKey()) fresh(); }, pickSide: (s: number, f = 0) => { mode = "skirm"; front = 'in'; optsOpen = false; showMode(); sideI = s; foeI = s ? s - 1 : f; showSide(); fresh(); }, unlock: () => { camp = STORY_JOBS; mpOpen = true; mode = 'multi'; front = 'in'; showMode(); }, net: () => net, pickJob: (i: number) => { mode = 'camp'; front = 'in'; camp = Math.max(camp, Math.min(i, STORY_JOBS)); jobI = i; showMode(); fresh(); }, playCuts, cuts: CUTS, cutP, startStory: (i: number) => { mode = 'camp'; front = 'in'; jobI = i; camp = Math.max(camp, Math.min(i, STORY_JOBS)); start(); } };
requestAnimationFrame(frame);

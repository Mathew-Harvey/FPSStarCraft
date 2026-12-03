// A found Ironhold gun in the player's own hands: its own model (src/loot/gunmesh.ts, from its code), posed every drawn frame by its family's
// animations (src/loot/gunanim.ts) on top of the stock guns' rest, aim, sway and springs (src/gunplay.ts vmPose), with its own two arms, its
// moving parts, its muzzle flash (src/loot/gunfx.ts), its spent cases flying out at the moment its action opens, and its sounds
// (src/loot/gunsound.ts) at each step. The inspect (I) turns the gun over in the hands. All for show: the meshes are made the first time a gun
// is drawn, inside offDice, and nothing here runs on the match server or in a headless run.
import * as THREE from 'three';
import type { Game } from '../game';
import type { VmPose } from '../core/registry';
import { offDice } from '../gfx';
import { moveState } from '../moveplay';
import { LOOT } from './play';
import type { GunItem } from './items';
import { buildGun, type GunMesh } from './gunmesh';
import { gunRecipe, MAKER_IDS, type IronFam, type V3 } from './gunkit';
import { poseOf, restPose, INSPECT_T, type AnimIn, type AnimOut } from './gunanim';
import { buildFlash, pickFlash, ejectCase } from './gunfx';
import { IRON_SOUND } from './gunsound';
import { reloadNow } from './fire';

const live = (g: Game) => !g.evq && !g.noRender && typeof document !== 'undefined';
/** Every dial of the found guns in the hands. */
export const GUN_VIEW = {
  /** where each family rests in the view (x, y, z, turn x, y, z), as the stock guns do (src/models.ts) */
  rest: { rifle: [.27, -.235, -.5, .02, .08, 0], burst: [.27, -.235, -.5, .02, .08, 0], scatter: [.25, -.25, -.5, .02, .1, 0], long: [.27, -.235, -.5, .02, .08, 0], pistol: [.23, -.2, -.48, .02, .06, 0] } as Record<IronFam, number[]>,
  /** metres from the eye to the rear sight when aimed, by family; the long rifle's scope rides under the eye (the screen draws its reticle) */
  eye: { rifle: .2, burst: .2, scatter: .3, long: 0, pistol: .32 } as Record<IronFam, number>, longAds: [0, -.25, -.32],
  /** where each elbow sits (gun space): the arms run from the hands back to these */ elbowR: [.17, -.42, .7] as V3, elbowL: [-.38, -.38, .16] as V3,
  /** seconds after a shot that the case comes out, as a share of the gun's time between pulls for the pump and the bolt */ caseAt: { rifle: .012, burst: .01, scatter: .3, long: .47, pistol: .015 } as Record<IronFam, number>,
  /** how long a swap from one found gun to another shows the old one going away, as a share of the swap */ holsterShare: .45,
  /** the flash's size against each family's muzzle */ flash: { rifle: 1, burst: .9, scatter: 1.3, long: 1.25, pistol: .8 } as Record<IronFam, number>,
};
interface Held { mesh: GunMesh; flash: THREE.Group; fam: IronFam; mk: number; ads: number[] }
interface Pending { t: number; what: 'case' | 'snd'; name: string; code: number }
interface View {
  holder: THREE.Group; guns: Map<number, Held>; cur: number; prev: number; t: number;
  lastShot: number; shots: number; bursts: number; burstI: number; inspect: number; stage: string; pend: Pending[]; drawFor: number;
}
const VIEWS = new WeakMap<Game, View>();
function viewOf(g: Game): View {
  let v = VIEWS.get(g); if (v) return v;
  const holder = offDice(() => new THREE.Group()); holder.name = 'foundgun'; holder.visible = false; g.cam.add(holder);
  holder.userData = { rest: [0, 0, 0, 0, 0, 0], ads: [0, 0, 0, 0, 0, 0], flash: null };
  (g.vm as Record<string, THREE.Group>).found = holder;   // so the render hides it each frame and the shot effects know a flash of the player's own
  v = { holder, guns: new Map(), cur: 0, prev: 0, t: 0, lastShot: -99, shots: 0, bursts: 0, burstI: 0, inspect: -1, stage: '', pend: [], drawFor: 0 }; VIEWS.set(g, v); return v;
}
const makerIndex = (code: number) => Math.max(0, MAKER_IDS.indexOf(gunRecipe(code).maker));
function heldOf(g: Game, V: View, code: number): Held {
  let h = V.guns.get(code); if (h) return h;
  const mesh = buildGun(code, 'fp'), r = mesh.recipe, fam = r.family, a = r.at;
  const flash = buildFlash(fam, mesh.muzzle, GUN_VIEW.flash[fam]);
  const ads = fam === 'long' ? [...GUN_VIEW.longAds, 0, 0, 0] : [0, -a.sightY, -(GUN_VIEW.eye[fam] + a.rearZ), 0, 0, 0];
  mesh.root.visible = false; V.holder.add(mesh.root);
  h = { mesh, flash, fam, mk: makerIndex(code), ads }; V.guns.set(code, h);
  if (V.guns.size > 6) { for (const [c, o] of V.guns) if (c !== code && c !== V.cur && c !== V.prev) { V.holder.remove(o.mesh.root); V.guns.delete(c); break; } }
  return h;
}

// ---------------------------------------------------------------- from the trigger (src/loot/fire.ts)
/** The drawn gun's flash, for src/loot/fire.ts to show for a shot and to read the muzzle from; null until the gun has been drawn once. */
export function gunFlash(g: Game, it: GunItem): THREE.Object3D | null { if (!live(g)) return null; const V = VIEWS.get(g); return V?.guns.get(it.code)?.flash || null; }
/** A round went: the flash, its sound, the moving parts' sounds as the action works and the case at the moment it comes out. `burstI` is
 *  which round of a burst it was (0, 1, 2), `last` whether it was the burst's last. */
export function gunShot(g: Game, it: GunItem, burstI: number, last: boolean, empty: boolean) {
  if (!live(g)) return; const V = viewOf(g), h = heldOf(g, V, it.code), fam = h.fam, now = V.t, low = Math.max(0, 1 - g.ammo / Math.max(1, it.mag / 4));
  V.lastShot = now; V.shots++; V.burstI = burstI; if (last && it.burst > 1) V.bursts++; V.inspect = -1; pickFlash(h.flash);
  IRON_SOUND[fam].fire(h.mk, low);
  const cyc = it.cd, at = GUN_VIEW.caseAt[fam] * (fam === 'scatter' || fam === 'long' ? cyc : 1), push = (t: number, what: 'case' | 'snd', name: string) => V.pend.push({ t: now + t, what, name, code: it.code });
  if (!empty || (fam !== 'scatter' && fam !== 'long')) push(at, 'case', '');
  if (fam === 'scatter' && !empty) { push(cyc * .2, 'snd', 'pumpback'); push(cyc * .48, 'snd', 'pumpfwd'); }
  if (fam === 'long' && !empty) { push(cyc * .32, 'snd', 'boltup'); push(cyc * .44, 'snd', 'boltback'); push(cyc * .6, 'snd', 'boltfwd'); push(cyc * .72, 'snd', 'boltdown'); }
  if (fam === 'burst' && last) push(.2, 'snd', 'wheel');
  if (empty) push(.06, 'snd', 'empty');
}

// ---------------------------------------------------------------- once a drawn frame
const T1 = new THREE.Vector3(), T2 = new THREE.Vector3(), T3 = new THREE.Vector3(), ZF = new THREE.Vector3(0, 0, 1), Q = new THREE.Quaternion();
const IN: AnimIn = { t: 0, fire: 99, cycle: 1, shots: 0, bursts: 0, burstI: 0, reload: null, draw: 0, holster: 0, inspect: -1, sprint: 0, slide: 0, ads: 0, move: 0, empty: false };
let OUT: AnimOut | null = null;
/** Lays a gun's arm along from its hand to its elbow (gun space). */
function layArm(arm: THREE.Group | null, hand: V3, elbow: V3) { if (!arm) return; arm.position.set(hand[0], hand[1], hand[2]); T1.set(elbow[0] - hand[0], elbow[1] - hand[1], elbow[2] - hand[2]).normalize(); arm.quaternion.setFromUnitVectors(ZF, T1); }
/** A found Ironhold gun in the hands, posed for this frame. Called by Game.render in place of the family's stock view model. */
export function gunView(g: Game, pose: VmPose, it: GunItem, dt: number) {
  if (!live(g)) return; const V = viewOf(g); V.t += dt;
  const code = it.code; if (code !== V.cur) { V.prev = V.cur; V.cur = code; V.inspect = -1; V.stage = ''; V.drawFor = g.drawT; V.pend = V.pend.filter(p => p.what === 'case' && p.code === code); }
  // the swap: the old found gun goes away for the first part of it, then the new one comes up
  const D = LOOT.drawT, u = D > 0 ? Math.min(1, g.drawT / D) : 0, hs = GUN_VIEW.holsterShare, prevHeld = V.prev && V.drawFor > 0 ? V.guns.get(V.prev) : null;
  const showPrev = !!prevHeld && u > 1 - hs, shown = showPrev ? prevHeld! : heldOf(g, V, code);
  if (u <= 0) V.prev = 0;
  for (const [, o] of V.guns) o.mesh.root.visible = o === shown;
  const r = shown.mesh.recipe, A = r.at, fam = shown.fam, H = V.holder;
  H.userData.rest = GUN_VIEW.rest[fam]; H.userData.ads = shown.ads; H.userData.flash = shown.flash;
  // the inspect key, only with nothing else going on
  if (g.pressed.has('KeyI') && !showPrev && g.reloadT <= 0 && g.ads < .3) { V.inspect = V.inspect >= 0 ? -1 : 0; if (V.inspect === 0) IRON_SOUND[fam].step('inspect', shown.mk); }
  if (V.inspect >= 0) { V.inspect += dt; if (V.inspect > INSPECT_T[fam] || g.ads > .3 || g.reloadT > 0 || g.lmb) V.inspect = -1; }
  const ms = moveState(g), sprint = g.keys.has('ShiftLeft') && !!g.me?.moving && g.ads < .3 && g.reloadT <= 0;
  const rl = showPrev ? null : reloadNow(g, it);
  IN.t = V.t; IN.fire = showPrev ? 99 : V.t - V.lastShot; IN.cycle = it.cd; IN.shots = V.shots; IN.bursts = V.bursts; IN.burstI = V.burstI; IN.reload = rl;
  IN.draw = showPrev ? 0 : Math.min(1, u / (1 - hs)); IN.holster = showPrev ? (1 - u) / hs : 0; IN.inspect = V.inspect; IN.ads = g.ads; IN.move = g.me?.moving ? 1 : 0; IN.empty = g.ammo <= 0 && !rl;
  const s = (V as any).sp || ((V as any).sp = { sprint: 0, slide: 0 }); s.sprint += ((sprint ? 1 : 0) - s.sprint) * Math.min(1, dt * 9); s.slide += ((ms?.slide ? 1 : 0) - s.slide) * Math.min(1, dt * 10);
  IN.sprint = s.sprint < .01 ? 0 : s.sprint; IN.slide = s.slide < .01 ? 0 : s.slide;
  // stage sounds: each stage of a reload as it starts
  const key = rl ? `${rl.stage}${rl.i}${rl.empty ? 'e' : ''}` : ''; if (key !== V.stage) { V.stage = key; if (rl) IRON_SOUND[fam].step(rl.stage, shown.mk); }
  if (IN.draw > .97 && u > 0 && !showPrev && (V as any).drawSnd !== code) { (V as any).drawSnd = code; IRON_SOUND[fam].step('draw', shown.mk); } if (u <= 0) (V as any).drawSnd = 0;
  if (showPrev && (V as any).holSnd !== V.prev) { (V as any).holSnd = V.prev; IRON_SOUND[fam].step('holster', shown.mk); } if (!showPrev) (V as any).holSnd = 0;
  const o = OUT = poseOf(fam, IN, A, OUT ? resetOut(OUT, A) : restPose(A));
  pose(H, g.ads, 0, 0);
  // the gun's rig, its parts and its hands
  const M = shown.mesh, rig = M.rig; rig.position.set(o.rig[0], o.rig[1], o.rig[2]); rig.rotation.set(o.rig[3], o.rig[4], o.rig[5]);
  for (const k in M.groups) { const grp = M.groups[k as keyof typeof M.groups]!, rest = M.rest[k as keyof typeof M.rest]!, p = o.parts[k as keyof typeof o.parts]; if (p) { grp.position.set(rest.x + p[0], rest.y + p[1], rest.z + p[2]); grp.rotation.set(p[3], p[4], p[5]); } else { grp.position.copy(rest); grp.rotation.set(0, 0, 0); } }
  if (M.groups.mag) M.groups.mag.visible = o.magShow;
  layArm(M.armR, o.right, GUN_VIEW.elbowR); layArm(M.armL, o.left, GUN_VIEW.elbowL);
  if (M.shell) { M.shell.visible = !!o.shell; if (o.shell) { M.shell.position.set(o.shell[0], o.shell[1], o.shell[2]); M.shell.rotation.set(o.shell[3], o.shell[4], o.shell[5]); } }
  if (M.clip) { M.clip.visible = !!o.clip; if (o.clip) { M.clip.position.set(o.clip[0], o.clip[1], o.clip[2]); M.clip.rotation.set(o.clip[3], o.clip[4], o.clip[5]); } }
  // what the action does after a shot: cases and the sounds of the bolt and the pump
  if (V.pend.length) { H.updateMatrixWorld(true); for (let i = V.pend.length - 1; i >= 0; i--) { const p = V.pend[i]; if (p.t > V.t) continue; V.pend.splice(i, 1); const hp = V.guns.get(p.code); if (!hp) continue;
    if (p.what === 'snd') IRON_SOUND[hp.fam].step(p.name, hp.mk);
    else { hp.mesh.port.getWorldPosition(T2); T3.set(1, 0, 0).applyQuaternion(g.cam.getWorldQuaternion(Q)); T1.set(0, 0, -1).applyQuaternion(Q); ejectCase(g, hp.fam, T2, T3, T1); } } }
}
function resetOut(o: AnimOut, A: { fore: V3; grip: V3 }): AnimOut { for (let i = 0; i < 6; i++) o.rig[i] = 0; o.parts = {}; o.left = [...A.fore] as V3; o.right = [...A.grip] as V3; o.magShow = true; o.shell = null; o.clip = null; return o; }
/** For the pictures and the gunart test: the view's state for a game (null before a found gun is drawn). */
export const gunViewState = (g: Game) => VIEWS.get(g) || null;

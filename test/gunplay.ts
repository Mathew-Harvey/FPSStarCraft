// The gun in the player's hands and the driven body on its feet (src/gunplay.ts, src/weak.ts, src/moveplay.ts), headless.
// First-shot accuracy, the recoil pattern and its recovery, weak points and their multipliers, jump, crouch, slide, dash, climb, and a
// seeded bot-only match that must come out exactly as it did before any of this (rule 1: nothing here may touch a match nobody plays in).
// Run: node tools/run-ts.mjs test/gunplay.ts
import * as THREE from 'three';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, UNIT, setMap, setSides, type Kind, type Unit } from '../src/data';
import { clearMatch } from '../src/core/sides';
import * as T from '../src/terrain';
import { unitRule } from '../src/core/registry';
import { SHOT, GUNS } from '../src/factions/ironhold/rules';
import { WEAK, shape, hitBody } from '../src/weak';
import { MOVE, CROUCH_K, eyeOf, moveState } from '../src/moveplay';
import { AIM, burst, cone } from '../src/gunplay';
import { fk, loadKeys, KB, FP_BINDS } from '../src/keys';
initHeadless();
/** The bot-only match's result line before this work, as an MD5 (section 5). */
const BOT_MD5 = '9a8eec0c25fabce9e6802dd8ebd8d007';
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
let seed = 5; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const match = () => {
  clearMatch(); setMap(0); const [H, O] = setSides(0, 2); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; (g as any).introT = 0; for (const u of g.units) u.pilot = 0; g.human = g.human.map((_, t) => t === H);
  return { g, H, O };
};
/** An open stretch of ground well away from both bases and every rock. */
function open(g: Game): [number, number] {
  for (let i = 0; i < 20000; i++) { const x = -200 + Math.random() * 400, z = -200 + Math.random() * 400; if (Math.hypot(x, z) < 50) continue;
    if (g.buildings.some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 60) || g.units.some(u => Math.hypot(u.pos.x - x, u.pos.z - z) < 55)) continue;
    if (g.spires.some(p => p.alive && Math.hypot(p.x - x, p.z - (z + 20)) < p.r + 30) || g.props.some(p => p.alive && !p.dress && Math.hypot(p.x - x, p.z - z) < p.r + 4)) continue;
    let flat = true; for (let k = -10; k <= 50 && flat; k += 2) for (const dx of [-3, 0, 3]) if (T.h(x + dx, z + k) !== 0) flat = false; if (!flat) continue;
    return [x, z]; }
  throw new Error('no open ground');
}
/** One frame: the keys held (K), pressed this frame (P), and the mouse buttons. */
const frame = (g: Game, held: string[] = [], press: string[] = [], dt = 1 / 30) => { if ((g as any).phase === 'card') (g as any).phase = 'play'; g.keys.clear(); for (const k of held) g.keys.add(k); for (const k of press) { g.pressed.add(k); g.keys.add(k); } g.mdx = g.mdy = 0; g.update(dt); g.evq!.length = 0; };
const frames = (g: Game, n: number, held: string[] = []) => { for (let i = 0; i < n; i++) frame(g, held); };
/** A body that stands still where it is put and never shoots. */
const statue = (u: Unit) => { u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; u.pilot = 99; u.hp = u.maxHp = 1e6; };
const hold = (g: Game, us: Unit[]) => { for (const u of us) { u.cd = 9; u.target = null; u.moving = false; } };
/** Points the view at a spot. */
const aimAt = (g: Game, eye: THREE.Vector3, p: THREE.Vector3) => { const d = p.clone().sub(eye); g.yaw = Math.atan2(d.x, d.z); g.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); };
const eyeV = (g: Game) => new THREE.Vector3(g.me!.pos.x, eyeOf(g, g.me!) + (g.me!.alt || 0) + g.me!.pos.y, g.me!.pos.z);

// ---------------------------------------------------------------- 1. first-shot accuracy
{
  const { g, H, O } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9; frames(g, 3);
  const foe = g.spawn('mulcher', O, x, z + 40); statue(foe); const aimP = new THREE.Vector3(x, 1.4 + foe.pos.y, z + 40);
  // the shots' own lines, as the gun casts them (its first ray with a 150 m reach)
  const lines: [THREE.Vector3, THREE.Vector3][] = []; const ray0 = g.ray.bind(g); (g as any).ray = (o: THREE.Vector3, d: THREE.Vector3, max: number, t: number, s: Unit | null) => { if (max === 150 && t === -1) lines.push([o.clone(), d.clone()]); return ray0(o, d, max, t, s); };
  g.rmb = true; for (let i = 0; i < 12; i++) { aimAt(g, eyeV(g), aimP); hold(g, [foe]); frame(g); }
  let worst = 0, n = 0, cones: number[] = [];
  for (let s = 0; s < 100; s++) {
    for (let i = 0; i < 18; i++) { aimAt(g, eyeV(g), aimP); hold(g, [foe]); frame(g); }   // 0.6 s between shots: the gun settles and the aim is back
    aimAt(g, eyeV(g), aimP); cones.push(cone(g)); const before = lines.length; g.lmb = true; hold(g, [foe]); frame(g); g.lmb = false;
    if (lines.length === before) continue; n++; const [o, d] = lines[before], t = aimP.clone().sub(o).dot(d), at = o.clone().addScaledVector(d, t); worst = Math.max(worst, at.distanceTo(aimP));
    if (g.ammo <= 1) g.ammo = GUNS.linesman.mag;
  }
  (g as any).ray = ray0;
  check(n === 100 && worst < .03, `100 still, aimed Rifle shots at 40 m all land within 3 cm of the aim point (${n} shots, worst ${(worst * 100).toFixed(3)} cm, spread at the trigger ${Math.max(...cones).toFixed(6)} rad)`);
  // the same gun from the hip throws a cone, and moving widens it
  g.rmb = false; frames(g, 12); const hip = cone(g); frames(g, 10, ['KeyW']); const walk = cone(g); frames(g, 10);
  check(hip >= AIM.linesman.hip - 1e-9 && walk > hip, `from the hip the Rifle keeps a small cone (${hip.toFixed(3)} rad) and walking widens it (${walk.toFixed(3)} rad)`);
  frames(g, 10, ['ControlLeft']); const low = cone(g); check(Math.abs(low - hip * AIM.linesman.crouch) < 1e-6, `crouched, the cone is ${AIM.linesman.crouch} of standing (${low.toFixed(4)} rad)`); frames(g, 10);
}

// ---------------------------------------------------------------- 2. the recoil pattern and its recovery
{
  const { g, H } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9; frames(g, 5);
  g.yaw = .3; g.pitch = .02; const y0 = g.yaw, p0 = g.pitch; const mags: [number, number][][] = [[], []]; let mag = 0, shots = 0, was = g.ammo;
  g.lmb = true;
  for (let i = 0; i < 30 * 14 && mag < 2; i++) {
    frame(g); if (g.ammo < was && g.reloadT <= 0) { mags[mag].push([g.pitch - p0, g.yaw - y0]); shots++; if (g.ammo === 0) mag++; } was = g.ammo;   // the empty gun reloads by itself while the trigger is held
    if (g.reloadT > 0) was = GUNS.linesman.mag;
  }
  g.lmb = false; const top = Math.max(...mags[0].map(m => m[0]));
  let diff = 0; for (let i = 0; i < Math.max(mags[0].length, mags[1].length); i++) { const a = mags[0][i], b = mags[1][i]; if (!a || !b) { diff = Infinity; break; } diff = Math.max(diff, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])); }
  check(mags[0].length === 24 && mags[1].length === 24 && diff < 1e-9, `two full Rifle magazines with no mouse input trace the same pitch and yaw path (${mags[0].length} + ${mags[1].length} shots, largest difference ${diff.toExponential(1)} rad, climb ${top.toFixed(3)} rad)`);
  const right = mags[0][13][1] - mags[0][5][1], left = mags[0][23][1] - mags[0][13][1];
  check(mags[0][5][0] > .045 && right < 0 && left > 0, `the Rifle climbs fast for six shots (${mags[0][5][0].toFixed(3)} rad), then drifts right (yaw ${right.toFixed(4)}), then back left (${left.toFixed(4)})`);
  frames(g, 45); const back = Math.max(Math.abs(g.pitch - p0), Math.abs(g.yaw - y0));
  check(back < .002, `after the trigger is let go the aim comes back to where it started (${back.toExponential(2)} rad off)`);
  // pulling down against the climb: the gun only brings back what the player did not pull back himself
  g.ammo = GUNS.linesman.mag; g.reloadT = 0; g.lmb = true; frames(g, 12); const climbed = g.pitch - p0, owed = burst(g).oweP; g.lmb = false; g.mdy = 0; const sens = .0023 * g.sens * (1 - g.ads * (unitRule('linesman').shot?.sens ?? .2));
  const pull = climbed * .6 / sens; frame(g); g.keys.clear(); g.mdy = pull; g.update(1 / 30); g.evq!.length = 0; frames(g, 45);
  check(owed > 0 && Math.abs(g.pitch - p0) < .002, `pulling down 60% of a ${climbed.toFixed(3)} rad climb ends back at the start, not below it (${(g.pitch - p0).toFixed(4)} rad off)`);
}

// ---------------------------------------------------------------- 3. weak points
{
  const crit: [string, number, number][] = [['Rifle', SHOT.linesman.head / SHOT.linesman.body, 2.2], ['Rivet Pistol', SHOT.patch.head / SHOT.patch.body, 2], ['Long Rifle', SHOT.longshot.head / SHOT.longshot.body, 2.6], ['Scattergun (per pellet)', GUNS.breacher.crit!, 1.5], ['Autocannon', GUNS.gantry.crit!, 1.5]];
  check(crit.every(([, a, b]) => Math.abs(a - b) < 1e-9), `weak-point multipliers by gun: ${crit.map(([n, a]) => `${n} x${+a.toFixed(3)}`).join(', ')}`);
  check(SHOT.linesman.head === 15.4 && SHOT.longshot.head === 150.8 && SHOT.patch.head === 12, `weak-point damage: Rifle ${SHOT.linesman.head}, Long Rifle ${SHOT.longshot.head}, Rivet Pistol ${SHOT.patch.head}`);
  // the real thing: a driven Rifle on a Gloam body, once at its weak point and once at its chest
  for (const [kind, gun] of [['linesman', 'Rifle'], ['patch', 'Rivet Pistol'], ['longshot', 'Long Rifle'], ['gantry', 'Autocannon'], ['breacher', 'Scattergun']] as [Kind, string][]) {
    const { g, H, O } = match(); const [x, z] = open(g); const me = g.spawn(kind, H, x, z); g.possess(me, true); (g as any).safeT = 1e9; frames(g, 3);
    const foe = g.spawn('keeper', O, x, z + (kind === 'breacher' ? 3 : 9)); statue(foe); foe.yaw = Math.PI; const s = shape('keeper'), w = s.weak;
    const got: { amt: number; head: boolean }[] = []; const dm0 = g.damage.bind(g); (g as any).damage = (t: any, amt: number, f: any, head?: boolean) => { if (t === foe && f === me) got.push({ amt, head: !!head }); return dm0(t, amt, f, head); };
    const shoot = (p: THREE.Vector3) => { got.length = 0; for (let i = 0; i < 45; i++) { aimAt(g, eyeV(g), p); hold(g, [foe]); frame(g); } aimAt(g, eyeV(g), p); g.lmb = true; hold(g, [foe]); frame(g); g.lmb = false; const sum = got.reduce((a, b) => a + b.amt, 0), hs = got.filter(x => x.head), bs = got.filter(x => !x.head); return { sum, n: got.length, heads: hs.length, one: hs.length ? hs[0].amt : 0, body: bs.length ? bs[0].amt : 0 }; };
    g.rmb = kind !== 'breacher' && kind !== 'gantry'; // the Breacher's right button raises the shield (no shooting), the Gantry's fires the salvo
    const wp = new THREE.Vector3(foe.pos.x - Math.sin(foe.yaw) * 0 + Math.sin(foe.yaw) * w[1], foe.pos.y + w[0], foe.pos.z + Math.cos(foe.yaw) * w[1]);
    const cp = new THREE.Vector3(foe.pos.x, foe.pos.y + (s.chest[0] + s.chest[1]) / 2, foe.pos.z);
    const a = shoot(wp), b = shoot(cp); const k = kind === 'breacher' ? GUNS.breacher.crit! : kind === 'gantry' ? GUNS.gantry.crit! : SHOT[kind].crit;
    const ratio = kind === 'breacher' ? a.one / b.body : a.sum / b.sum;   // the Scattergun: one weak-point pellet against one chest pellet
    check(a.heads > 0 && b.heads === 0 && b.n > 0 && Math.abs(ratio - k) < .02, `${gun}: a weak-point shot does x${ratio.toFixed(2)} a chest shot (table x${k}; ${a.heads} weak hits, chest ${b.sum.toFixed(1)} from ${b.n} hit${b.n > 1 ? 's' : ''})`);
    if (kind === 'linesman') check(Math.abs(b.sum - SHOT.linesman.body) < 1e-9, `a Rifle body shot does body damage: ${b.sum.toFixed(2)} (table ${SHOT.linesman.body}, before the driven body's x1.8 against a bot side)`);
  }
  // every kind has a weak point, and a level shot at it from straight in front meets it
  const miss: string[] = [];
  for (const k of Object.keys(UNIT) as Kind[]) {
    const s = shape(k); if (!(s.weak[2] > 0)) { miss.push(k + ' (none)'); continue; }
    // the body faces +z when its yaw is 0; its weak point is `fwd` in front of it and `side` to the side. The shot comes level, from in
    // front, or from behind for a weak point set well back (a barge's wheelhouse at the stern).
    const back = s.weak[1] < -1, h = hitBody(new THREE.Vector3(s.weak[3] || 0, s.weak[0], back ? -14 : 14), new THREE.Vector3(0, 0, back ? 1 : -1), k, { x: 0, z: 0, yaw: 0, lift: 0, squash: 1 });
    if (h?.part !== 'weak') miss.push(k);
  }
  check(!miss.length, `every one of the ${Object.keys(UNIT).length} kinds has a weak point a shot from the front can meet${miss.length ? ' (not: ' + miss.join(', ') + ')' : ''} (${Object.keys(WEAK).length} placed by hand, the rest at their head height)`);
  const lw = shape('linesman').weak; check(lw[2] < .46 * .5, `a Linesman's head is a fair but small target: ${lw[2]} m across the radius, against the old 0.46 m ball`);
}

// ---------------------------------------------------------------- 4. on foot: jump, crouch, slide, dash, climb
{
  const { g, H, O } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9; frames(g, 3);
  let top = 0, t = 0; frame(g, [], ['Space']); for (let i = 0; i < 60; i++) { top = Math.max(top, g.footY); frame(g); t += 1 / 30; if (!moveState(g).air) break; }
  check(Math.abs(top - MOVE.jump) <= .05 && g.footY === 0, `a jump tops out at ${top.toFixed(3)} m (dial ${MOVE.jump} m, gravity ${MOVE.grav} m/s²) and lands after ${t.toFixed(2)} s`);
  // crouch: the eye and the body's own hit shapes come down
  const eyeUp = eyeOf(g, me), shooter = g.spawn('keeper', O, x, z + 10); statue(shooter);
  const at = (y: number) => g.ray(new THREE.Vector3(x, y, z + 6), new THREE.Vector3(0, 0, -1), 20, -1, shooter);
  const standHead = at(shape('linesman').weak[0]); frames(g, 8, ['ControlLeft']); const eyeDown = eyeOf(g, me), crouchHead = at(shape('linesman').weak[0]), lowHead = at(shape('linesman').weak[0] * (1 - CROUCH_K));
  check(Math.abs(eyeDown - eyeUp * (1 - CROUCH_K)) < 1e-9 && standHead?.unit === me && standHead.part === 'weak' && !crouchHead && lowHead?.unit === me && lowHead.part === 'weak',
    `crouched, the eye drops from ${eyeUp.toFixed(2)} to ${eyeDown.toFixed(2)} m and the head goes with it: a shot at standing head height now misses, one at ${(shape('linesman').weak[0] * (1 - CROUCH_K)).toFixed(2)} m hits the head`);
  const p0 = me.pos.clone(); frames(g, 30, ['ControlLeft', 'KeyW']); const crawl = me.pos.distanceTo(p0); frames(g, 8);
  const p1 = me.pos.clone(); frames(g, 30, ['KeyW']); const walk = me.pos.distanceTo(p1);
  check(Math.abs(crawl / walk - MOVE.crouchSp) < .06, `crouched walking is ${(crawl / walk).toFixed(2)} of walking (dial ${MOVE.crouchSp})`);
  // walking speed builds up and dies away in about 0.08 s
  frames(g, 10); const q0 = me.pos.clone(); frame(g, ['KeyW']); frame(g, ['KeyW']); frame(g, ['KeyW']); const v3 = moveState(g); frames(g, 10, ['KeyW']); frame(g); frame(g); frame(g); const v4 = moveState(g); void q0;
  const walkV = me.speed * g.pace(me); check(Math.hypot(v3.vx, v3.vz) > walkV * .99 && Math.hypot(v4.vx, v4.vz) < 1e-6, `from a stand the body is at walking speed within 0.1 s (${Math.hypot(v3.vx, v3.vz).toFixed(2)} of ${walkV.toFixed(2)} m/s) and stopped within 0.1 s of letting go`);
  // slide: crouch at a sprint
  frames(g, 30, ['ShiftLeft', 'KeyW']); const s0 = me.pos.clone(); frame(g, ['ShiftLeft', 'KeyW'], ['ControlLeft']); let n = 1; while (moveState(g).slide && n < 60) { frame(g, ['ShiftLeft', 'KeyW', 'ControlLeft']); n++; }
  const slid = me.pos.distanceTo(s0), sprintV = walkV * MOVE.sprint, want = sprintV * MOVE.slideK * MOVE.slideT * (1 + MOVE.slideEnd) / 2;
  check(slid > 4.5 && slid < 7 && Math.abs(slid - want) < want * .1, `a Linesman's slide covers ${slid.toFixed(2)} m in ${(n / 30).toFixed(2)} s (band 4.5 to 7 m; ${want.toFixed(2)} m by the dials)`);
  frame(g, ['ShiftLeft', 'KeyW'], ['ControlLeft']); check(!moveState(g).slide, `a second slide waits ${MOVE.slideCd} s`); frames(g, 40);
  // dash: Left Alt now, Space jumps instead
  frame(g, [], ['Space']); const dashOnSpace = (g as any).hopT > 0; frames(g, 30); frame(g, [], ['AltLeft']); const dashOnAlt = (g as any).hopT > 0; frames(g, 50);
  check(!dashOnSpace && dashOnAlt && FP_BINDS.some(b => b.id === 'AltLeft' && b.label === 'Dash') && FP_BINDS.some(b => b.id === 'Space' && /Jump/.test(b.label)), 'the dash is on Left Alt, and Space jumps');
  check(FP_BINDS.some(b => b.id === 'ControlLeft' && /Crouch/.test(b.label)) && FP_BINDS.some(b => b.id === 'Mouse3' && /Crouch/.test(b.label)), 'crouch is on Left Ctrl, and on the mouse side button as a second key');
  // an old save that had moved the dash to V (and V's Follow to Space) keeps the dash on V and gives Follow the dash's new key
  for (const k of Object.keys(KB.fp)) delete KB.fp[k]; loadKeys({ Space: 'KeyV', KeyV: 'Space' }, null, null);
  check(fk('AltLeft') === 'KeyV' && fk('KeyV') === 'AltLeft' && fk('Space') === 'Space', `an old save's dash binding moves over: dash ${fk('AltLeft')}, Follow ${fk('KeyV')}, jump ${fk('Space')}`);
  for (const k of Object.keys(KB.fp)) delete KB.fp[k]; loadKeys({ AltLeft: 'KeyJ' }, null, null, 2); check(fk('AltLeft') === 'KeyJ', 'a new save is read as it is'); for (const k of Object.keys(KB.fp)) delete KB.fp[k];
  // climb: walk at a low rock and jump; the body goes over it and comes down on the far side
  // The only solid things under 1.2 m on the maps are the crates in each yard (boulders and litter are not solid; fuel drums are 1.25 m).
  const rock = g.spires.find(p => p.alive && p.h - p.y0 <= MOVE.climbH && p.h - p.y0 > .4);
  if (rock) {
    for (const u of g.units) if (u !== me && Math.hypot(u.pos.x - rock.x, u.pos.z - rock.z) < 6) u.pos.x += 40;
    let done = ''; for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const dx = Math.sin(yaw), dz = Math.cos(yaw); me.pos.set(rock.x - dx * (rock.r + 1), 0, rock.z - dz * (rock.r + 1)); g.collide(me, me.pos.x, me.pos.z); g.yaw = yaw; frames(g, 2); frame(g, ['KeyW'], ['Space']);
      let peak = 0, climbing = moveState(g).climb; for (let i = 0; i < 14; i++) { frame(g, ['KeyW']); peak = Math.max(peak, g.footY); } frames(g, 10);
      const past = (me.pos.x - rock.x) * dx + (me.pos.z - rock.z) * dz; if (climbing && past > rock.r && peak > rock.h - .25) { done = `the body rose ${peak.toFixed(2)} m and stands ${past.toFixed(2)} m past its middle`; break; }
    }
    check(!!done, `a ${(rock.h - rock.y0).toFixed(2)} m ${rock.name} is climbed by walking at it and jumping: ${done || 'no way over it'}`);
  } else check(false, 'a low solid thing to climb on map 0');
}

// ---------------------------------------------------------------- 4b. bodies that fire down on a body on the ground
// The crosshair is drawn from the camera, and the camera is the eye the shot's ray starts from (eyeOf plus flight height): a crosshair put on a
// Cantor standing within reach hits it, from a flier at cruise height as from a walker. (test/sweep.mjs once aimed from 1.6 m over the flight
// height for every flier; the Claim Barge's eye is 4 m up, so that aim passed 3.4 m over the target and only a lucky spread ever hit.)
{
  for (const [k, far] of [['gadfly', 6], ['claimbarge', 8], ['gantry', 8], ['flakwalker', 7], ['piledriver', 5], ['dustbike', 6]] as [Kind, number][]) {
    const { g, H, O } = match(); const [x, z] = open(g); (g as any).truce = true; g.dir.raidIn = 9999;
    const me = g.spawn(k, H, x, z), f = g.spawn('cantor', O, x, z + far); statue(f); f.maxShield = f.shield = 0; g.possess(me, true);
    if (UNIT[k].air) frames(g, 150);   // up to cruise height
    let line = false, t = 0;
    const aim = () => { me.pos.x = x; me.pos.z = z; f.pos.set(x, 0, z + far); aimAt(g, eyeV(g), new THREE.Vector3(x, 1.2, z + far)); };
    aim(); { const e = eyeV(g), d = g.lookDir(new THREE.Vector3()), h = g.ray(e, d, 60, -1, me); line = h?.unit === f; }
    for (; t < 6 && f.hp >= 1e6; t += 1 / 30) { aim(); g.lmb = true; frame(g); } g.lmb = false;
    check(line && f.hp < 1e6, `a driven ${UNIT[k].name} ${(me.alt || 0) > 1 ? `${(me.alt || 0).toFixed(1)} m up ` : ''}with the crosshair on a Cantor ${far} m off along the ground: the sight line meets it (${line}) and a shot lands within ${t.toFixed(2)} s`);
  }
}

// ---------------------------------------------------------------- 5. rule 1: a match nobody plays in is the same as before
{
  // A seeded bot-only match (Ironhold against the Gloam on map 1, seed 2), its first four minutes, run in a process of its own by
  // tools/review.ts. Its whole result line is summed up as an MD5, taken from the same run on the code before the gun, weak point and
  // movement work went in (commit 4855637). The three full matches of the report are compared the same way, by hand.
  const r = spawnSync('node', ['tools/run-ts.mjs', 'tools/review.ts', '{"home":0,"out":2,"map":1,"seed":2,"mins":4}'], { encoding: 'utf8' }), line = (r.stdout || '').trim();
  const sum = createHash('md5').update(line + '\n').digest('hex');
  check(sum === BOT_MD5, `a seeded bot-only match comes out exactly as before (${line.slice(0, 120)}... md5 ${sum})`);
}
if (fails) { console.log(`${fails} failed`); process.exit(1); } else console.log('all passed');

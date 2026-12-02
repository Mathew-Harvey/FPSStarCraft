// The driven Veyl and Gloam weapons (src/sides/), headless: every kind has a row in each table (aim, weak point, item family, crosshair,
// sounds, movement, the server's rows), the weak point multipliers sit between 1.5 and 2.6, and a script that plays each kind well comes
// within 15% of its damage target (a driven Linesman's, scaled by the body's worth, table.ts KINDS) while a script that plays it badly does
// clearly less. Every hit a script deals goes through the server's check (src/net-arms.ts checkClaim) as a claim, and none is refused;
// a cheat that sends the same hits far faster is cut. Run: node tools/run-ts.mjs test/sides.ts
import * as THREE from 'three';
import { shape } from '../src/weak';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, UNIT, setMap, setSides, type Kind, type Unit, type Building } from '../src/data';
import { clearMatch } from '../src/core/sides';
import { reachOf } from '../src/core/combat';
import * as T from '../src/terrain';
import { eyeOf } from '../src/moveplay';
import { AIM } from '../src/gunplay';
import { KINDS, STYLE, SIDE_KINDS, LINESMAN_DPS, BOLT, SLAM, CHAIN, GLAND, RES, THROW, moveOf, MOVED, hitOf, type Style } from '../src/sides/table';
import { sideState, statsNow } from '../src/sides/drive';
import { sideCross, SIDE_SOUNDS } from '../src/sides/show';
import { FAMILY_SHOW } from '../src/sides/kit3d';
import { familyModel } from '../src/loot/show';
import { sideMoves } from '../src/sides/arms';
import { ARMS, checkClaim, gunMoves, dropped } from '../src/net-arms';
import { SIDE_FAMILIES, HOLDERS, STOCK, FAMILY_SIDE, itemCode, makeItem, describe, GRADES, MAKERS, TRICKS, type TuneItem } from '../src/loot/items';
import { carryOf, lootOf, OFFLINE_PID, FAMILY_VM } from '../src/loot/play';
initHeadless();
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
let seed = 9; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const sideOf = (k: string) => (KINDS[k] ? STYLE[KINDS[k].style].side : 0) as 0 | 1 | 2;

// ---------------------------------------------------------------- 1. every kind has a row in every table
const STYLES = Object.keys(STYLE) as Style[];
for (const side of [1, 2] as const) {
  const kinds = SIDE_KINDS(side), miss: Record<string, string[]> = { aim: [], weak: [], family: [], sounds: [], move: [], server: [] };
  for (const k of kinds) {
    const r = KINDS[k], S = STYLE[r.style];
    if (!AIM[k]) miss.aim.push(k);
    if (!(S.weak >= 1.5 && S.weak <= 2.6 && (S.weakHi === undefined || (S.weakHi >= 1.5 && S.weakHi <= 2.6)))) miss.weak.push(k);
    if (!SIDE_FAMILIES[side].includes(r.family) || !HOLDERS[r.family].includes(k) || FAMILY_SIDE[r.family] !== side) miss.family.push(k);
    if (!SIDE_SOUNDS[r.style] || SIDE_SOUNDS[r.style].length < 4) miss.sounds.push(k);
    const mv = moveOf(side, k); if (!(mv.jump > 0 && mv.air > 0 && mv.fall > 0)) miss.move.push(k);
    const rows = sideMoves(k); if (!rows.length || !ARMS[k] || !rows.every(m => ARMS[k].some(a => a.name === m.name))) miss.server.push(k);
  }
  for (const t in miss) check(!miss[t].length, `${side === 1 ? 'Veyl' : 'Gloam'}: every driven kind (${kinds.length}) has a ${t} row${miss[t].length ? ' (missing: ' + miss[t].join(', ') + ')' : ''}`);
  check(SIDE_FAMILIES[side].length === 5, `${side === 1 ? 'Veyl' : 'Gloam'} has five item families (${SIDE_FAMILIES[side].join(', ')})`);
  check(kinds.length >= 3, `${side === 1 ? 'Veyl' : 'Gloam'} has at least three driven kinds`);
}
check(STYLES.every(s => STYLE[s].weak >= 1.5 && STYLE[s].weak <= 2.6), `every attack family's weak point is between 1.5 and 2.6 (${STYLES.map(s => s + ' ' + STYLE[s].weak + (STYLE[s].weakHi ? '/' + STYLE[s].weakHi : '')).join(', ')})`);
check(new Set(STYLES.map(s => STYLE[s].weak + ':' + (STYLE[s].weakHi || 0))).size >= 6, 'the weak points differ by attack family');
// every kind's ARMS row bounds its top hit
{ const low: string[] = []; for (const k in KINDS) { const top = sideMoves(k)[0]; if (!(top.hit >= hitOf(k) * STYLE[KINDS[k].style].top * STYLE[KINDS[k].style].weak)) low.push(k); } check(!low.length, `every kind's server row allows its best stock hit${low.length ? ' (too low: ' + low.join(', ') + ')' : ''}`); }
// every item family has its own piece, animation, shot, mark (and, for thrown families, the thing in flight), and its own ground model
{ const fams = [...SIDE_FAMILIES[1], ...SIDE_FAMILIES[2]], parts = ['piece', 'anim', 'shot', 'mark'] as const;
  const missing = fams.filter(f => !FAMILY_SHOW[f] || parts.some(k => typeof FAMILY_SHOW[f][k] !== 'function'));
  check(!missing.length && fams.length === 10, `all ten families have a view model piece, an animation set, a shot or stroke and a mark (${missing.length ? 'missing: ' + missing.join(', ') : fams.join(', ')})`);
  for (const k of [...parts, 'fly'] as const) { const fns = fams.map(f => FAMILY_SHOW[f]?.[k]).filter(Boolean); check(new Set(fns).size === fns.length, `no two families share their ${k} function (${fns.length} of them)`); }
  check(['quill', 'gland', 'sac'].every(f => typeof FAMILY_SHOW[f as 'quill'].fly === 'function'), 'the thrown families (Quill, Gland, Sac) each have their own thing in flight');
  // the pieces really differ: the shapes each builds for one body and one item
  const sig = (o: THREE.Object3D) => { const a: string[] = []; o.traverse(c => { const m = c as THREE.Mesh; if (m.isMesh) a.push(`${m.geometry.type}${JSON.stringify((m.geometry as any).parameters)}@${m.position.toArray().map(x => x.toFixed(2))}`); }); return a.sort().join('|'); };
  const holder = (f: string) => Object.keys(KINDS).find(k => KINDS[k].family === f)!;
  const ps = fams.map(f => sig(FAMILY_SHOW[f].piece(holder(f), makeItem(itemCode({ family: f, grade: 'fitted', seed: 3 })) as TuneItem).root));
  check(new Set(ps).size === 10, 'the ten view model pieces are ten different shapes');
  // three makers: the same family from each maker looks different
  const byMaker = fams.filter(f => { const seen = new Set<string>(); for (let seed = 1; seed < 60 && seen.size < 3; seed++) { const it = makeItem(itemCode({ family: f, grade: 'fitted', seed })) as TuneItem; seen.add(it.maker + '=' + sig(FAMILY_SHOW[f].piece(holder(f), it).root)); } return new Set([...seen].map(x => x.split('=')[1])).size >= 3; });
  check(byMaker.length === 10, `every family's piece changes with its maker (three looks each: ${byMaker.length} of 10)`);
  const ds = fams.map(f => sig(familyModel(f)));
  check(new Set(ds).size === 10, 'the ten ground models are ten different shapes');
}
// variety: each side has as many families, makers, grades and tricks as the Ironhold, and over 2000 random codes about as many names, stat rows,
// and ground and view model looks (a look: the ground model with its grade ring; the piece in the hands with its maker and grade band)
{ const fam = (sd: number) => SIDE_FAMILIES[sd], tricksOf = (sd: number) => Object.values(TRICKS).filter(t => (t.side ?? 0) === sd).length;
  const holder = (f: string) => Object.keys(KINDS).find(k => KINDS[k].family === f)!;
  const sig = (o: THREE.Object3D) => { const a: string[] = []; o.traverse(c => { const m = c as THREE.Mesh; if (m.isMesh && m.visible) a.push(`${m.geometry.type}${JSON.stringify((m.geometry as any).parameters)}@${m.position.toArray().map(x => x.toFixed(2))}`); }); return a.sort().join('|'); };
  const groundSig = new Map<string, string>(), gs = (f: string) => { let x = groundSig.get(f); if (x === undefined) groundSig.set(f, x = sig(familyModel(f as any))); return x; };
  const count = (sd: number) => { let seed = 7 + sd; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const names = new Set<string>(), rows = new Set<string>(), ground = new Set<string>(), view = new Set<string>(), viewSig = new Map<string, string>();
    for (let i = 0; i < 2000; i++) { const f = fam(sd)[Math.floor(rnd() * 5)], gr = GRADES[Math.floor(rnd() * 5)], it: any = makeItem(itemCode({ family: f, grade: gr.id, seed: 1 + Math.floor(rnd() * 1e6) }));
      names.add(it.name); const { code, name, tricks, better, ...rest } = it; void code; void name; void better; rows.add(JSON.stringify(rest) + tricks.map((t: any) => t.id).join());
      ground.add(gs(f) + gr.color);
      if (sd === 0) view.add(FAMILY_VM[f] + gr.color);   // a found gun in the hands: its family's view model, striped in its grade's colour
      else { const k = f + it.maker; let v = viewSig.get(k); if (v === undefined) viewSig.set(k, v = sig(FAMILY_SHOW[f as 'edge'].piece(holder(f), it).root)); view.add(v + gr.color); } }
    return { names: names.size, rows: rows.size, ground: ground.size, view: view.size }; };
  const I = count(0);
  for (const sd of [1, 2]) { const N = count(sd), nm = sd === 1 ? 'Veyl' : 'Gloam';
    check(fam(sd).length === fam(0).length && MAKERS[sd].length === MAKERS[0].length && tricksOf(sd) === tricksOf(0), `${nm}: as many families (${fam(sd).length}), makers (${MAKERS[sd].length}) and tricks (${tricksOf(sd)}) as the Ironhold, over the same ${GRADES.length} grades`);
    check(Math.abs(N.names / I.names - 1) <= .1 && Math.abs(N.rows / I.rows - 1) <= .1, `${nm}: 2000 random codes give about as many names (${N.names} against ${I.names}) and stat rows (${N.rows} against ${I.rows}) as the Ironhold's`);
    check(N.ground >= I.ground * .9 && N.view >= I.view * .9, `${nm}: as many ground looks (${N.ground} against ${I.ground}) and at least as many looks in the hands (${N.view} against ${I.view}: the maker changes the piece)`); }
}

// ---------------------------------------------------------------- the harness
const match = (home: number, out: number) => {
  clearMatch(); setMap(0); const [H, O] = setSides(home, out); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; (g as any).introT = 0; for (const u of g.units) u.pilot = 0; g.human = g.human.map((_, t) => t === H);
  return { g, H, O };
};
function open(g: Game): [number, number] {
  for (let i = 0; i < 20000; i++) { const x = -200 + Math.random() * 400, z = -200 + Math.random() * 400; if (Math.hypot(x, z) < 50) continue;
    if (g.buildings.some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 70) || g.units.some(u => Math.hypot(u.pos.x - x, u.pos.z - z) < 70)) continue;
    if (g.spires.some(p => p.alive && Math.hypot(p.x - x, p.z - (z + 20)) < p.r + 30) || g.props.some(p => p.alive && !p.dress && Math.hypot(p.x - x, p.z - (z + 20)) < p.r + 26)) continue;
    let flat = true; for (let k = -10; k <= 50 && flat; k += 2) for (const dx of [-4, 0, 4]) if (T.h(x + dx, z + k) !== 0) flat = false; if (!flat) continue;
    return [x, z]; }
  throw new Error('no open ground');
}
const aimAt = (g: Game, eye: THREE.Vector3, p: THREE.Vector3) => { const d = p.clone().sub(eye); g.yaw = Math.atan2(d.x, d.z); g.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); };
const eyeV = (g: Game) => new THREE.Vector3(g.me!.pos.x, eyeOf(g, g.me!) + (g.me!.alt || 0) + g.me!.pos.y, g.me!.pos.z);
/** The pitch that lands a throw of speed v under gravity gr on a spot dx away and dy up (the low arc), or null when out of reach. */
const lobPitch = (v: number, gr: number, dx: number, dy: number) => { const r = v ** 4 - gr * (gr * dx * dx + 2 * dy * v * v); return r < 0 ? null : Math.atan((v * v - Math.sqrt(r)) / (gr * dx)); };

/** The same with the throw's lift (THROW.up, stage 14: m/s added straight up as it leaves), found by trying pitches: the lowest pitch whose
 *  flight passes within reach of the spot's height at its distance. Null when none does. */
const liftPitch = (v: number, up: number, gr: number, dx: number, dy: number) => { let best: number | null = null, bd = .3;
  for (let p = -.6; p < .9; p += .002) { const vx = v * Math.cos(p), vy = v * Math.sin(p) + up, t = dx / vx, y = vy * t - gr * t * t / 2; if (Math.abs(y - dy) < bd) { bd = Math.abs(y - dy); best = p; } if (best !== null && Math.abs(y - dy) > bd + .5) break; }
  return best; };
/** How far from the target each style stands. */
const standOff = (k: string) => { const r = KINDS[k]; if (!r) return 18; if (r.style === 'blade' || r.style === 'bite' || r.style === 'tusk') return Math.min(r.range, CHAIN[r.style].reach) * .6; if (r.style === 'slam') return k === 'warden' ? 3.4 : 12; if (r.style === 'spine') return 8; return Math.min(18, r.range * .6); };

interface Run { dps: number; claims: number; refused: number; why: Record<string, number> }
/** Drives `kind` for `secs` against a body that stands still, scripted to play well or badly, and counts what it deals (before armour and the
 *  bot-side bonus) and how its hits fare as claims at the server's check. A third of the time (one second in three) a good script aims at
 *  the middle of the target's weak point, with the target turned to face it; a bad one never does. The Linesman's rifle, the reference,
 *  aims at the body only, as LINESMAN_DPS counts body shots. */
function sim(kind: string, play: 'good' | 'bad', secs = 24, code = 0): Run {
  seed = 9;   // each run starts the dice from the same place, so a kind's numbers do not hang on which kinds ran before it (the spot it stands on)
  const side = sideOf(kind), { g, H, O } = match(side, side === 2 ? 0 : side === 1 ? 2 : 2), [x, z] = open(g);
  const me = g.spawn(kind as Kind, H, x, z); if (UNIT[kind as Kind].air) me.alt = 4; g.possess(me, true); (g as any).safeT = 1e9; me.hp = me.maxHp = 1e6;
  if (code) { const c = carryOf(lootOf(g), OFFLINE_PID); c.slots = [code, 0]; c.drawn = 1; }
  const tk: Kind = reachOf(kind as Kind) === 'air' ? 'hopper' : side === 0 ? 'mulcher' : 'linesman', D = standOff(kind), t = g.spawn(tk, O, x, z + D + UNIT[tk].rad); t.order = { type: 'guard', x: t.pos.x, z: t.pos.z }; t.pilot = 99; t.hp = t.maxHp = 1e7; t.shield = 0; (t as any).maxShield = 0;
  // every hit the driven body deals: counted, and sent through the server's check as a claim would be
  let dealt = 0, claims = 0, refused = 0; const why: Record<string, number> = {}, d0 = { ...dropped }, list = code ? gunMoves(kind, code) : undefined;
  const dmg0 = g.damage.bind(g); (g as any).damage = (to: Unit | Building, amt: number, from: Unit | Building | null, crit?: boolean) => {
    if (from === me && to === t) { dealt += amt; claims++; if (!(checkClaim(g, me, t, amt, list) > 0)) refused++; } return dmg0(to, amt, from, crit); };
  if (kind === 'needler') { g.pressed.add('ControlLeft'); g.keys.add('ControlLeft'); }
  const st = () => statsNow(g), S = STYLE[KINDS[kind]?.style] || null, s = sideState(g);
  let lmbPrev = false;
  for (let f = 0; f < secs * 30; f++) {
    const time = f / 30, head = play === 'good' && !!S && Math.floor(time) % 3 === 0;   // the rifle's reference (LINESMAN_DPS) is body shots only, so its script aims at the body
    t.pos.set(x, t.pos.y, z + D + UNIT[tk].rad); t.target = null; t.cd = 9; t.moving = false; t.hp = 1e7;
    if (!(s.leapOn)) { me.pos.x = x; me.pos.z = z; }
    if (S) t.yaw = Math.atan2(me.pos.x - t.pos.x, me.pos.z - t.pos.z);   // the target faces the driven body, so its weak point can be seen (the rifle's reference keeps its old target as it was)
    // a head shot aims at the middle of the target's weak point (src/weak.ts), not at its old head height, which on a Linesman sits under it
    const [wy, wf, , ws = 0] = shape(tk).weak, sy = Math.sin(t.yaw), cy = Math.cos(t.yaw), lift = t.pos.y + (t.alt || 0);
    const aimP = head ? new THREE.Vector3(t.pos.x + sy * wf + cy * ws, lift + wy, t.pos.z + cy * wf - sy * ws) : new THREE.Vector3(t.pos.x, lift + UNIT[tk].bodyY * .9, t.pos.z), eye = eyeV(g);
    aimAt(g, eye, aimP);
    const P: string[] = []; let lmb = false, rmb = false;
    if (!S) { // the Linesman's rifle: aimed, held, reloaded when empty
      rmb = play === 'good'; lmb = g.reloadT <= 0 && time > .5; if (g.ammo <= 0 && g.reloadT <= 0) P.push('KeyR');
    } else {
      const sty = KINDS[kind].style, it = st(), venting = s.vent >= 0, T0 = sty === 'bolt' ? BOLT.chargeT * it.every / STYLE.bolt.every : SLAM.chargeT;
      // the vent, played well: start it near the top of the bar, the second press in the middle of its window
      if (S.pool === 'heat' && play === 'good') { if (!venting && s.lock <= 0 && s.heat > .82 && !s.holding) P.push('KeyR'); else if (venting && s.vent / it.vent >= (RES.win[0] + RES.win[1]) / 2 - .01) P.push('KeyR'); }
      if (sty === 'beam' || sty === 'pulse') { lmb = true; rmb = play === 'good'; }
      else if (sty === 'bolt' || sty === 'slam') { rmb = play === 'good' && sty === 'bolt'; const want = play === 'good' ? T0 + it.win * .4 : T0 * .45; lmb = !(s.holding && s.held >= want); if (!s.holding && lmbPrev) lmb = false; }
      else if (sty === 'blade' || sty === 'bite' || sty === 'tusk') {
        if (play === 'bad') { if (f % 2 === 0) P.push('Mouse0'); }
        else if (s.wind < 0 && s.gap <= 0) P.push('Mouse0');
      }
      else { // thrown and spines: on the beat when played well (and braced), held down when played badly
        rmb = play === 'good'; const since = (g.time - s.spat) / it.every;
        lmb = play === 'bad' ? true : s.rest <= 0 && (s.spat < 0 || since >= GLAND.beat[0] + .08);
        if (sty !== 'spine') { const Th = THROW[sty as 'quill' | 'spit' | 'lob'], from = eye.clone(); from.y -= .25; const dx = Math.hypot(aimP.x - from.x, aimP.z - from.z), p = liftPitch(Th.speed, Th.up, Th.grav, dx, aimP.y - from.y); if (p !== null) g.pitch = p; }
      }
      if (P.includes('Mouse0')) lmb = true;
    }
    lmbPrev = lmb; g.lmb = lmb; g.rmb = rmb; g.keys.clear(); if (kind === 'needler') g.keys.add('ControlLeft');
    for (const k of P) { g.pressed.add(k); g.keys.add(k); } if (rmb && f % 15 === 0) g.pressed.add('Mouse2');
    g.mdx = g.mdy = 0; if ((g as any).phase === 'card') (g as any).phase = 'play'; g.update(1 / 30); g.evq!.length = 0; g.lmb = false;
    if (!g.me) break;
  }
  for (const k in dropped) if ((dropped[k] || 0) > (d0[k] || 0)) why[k] = dropped[k] - (d0[k] || 0);
  return { dps: dealt / Math.max(1, secs - .5), claims, refused, why };
}

// ---------------------------------------------------------------- 2. the scripted damage, against a driven Linesman's
const LS = sim('linesman', 'good'); console.log(`  Linesman, played well by script: ${LS.dps.toFixed(1)} a second (the table's reference: ${LINESMAN_DPS})`);
// LINESMAN_DPS is the rifle with every shot on the body; the script misses some at 18 m and reloads, so it lands a share of that. Each kind's
// target is its table dps scaled by the same share: the Veyl and Gloam scripts must do as well against their tables as the rifle does.
check(LS.dps > LINESMAN_DPS * .5 && LS.dps <= LINESMAN_DPS * 1.05, `the scripted Linesman lands ${(LS.dps / LINESMAN_DPS * 100).toFixed(0)}% of the rifle's no-miss damage (${LS.dps.toFixed(1)} of ${LINESMAN_DPS})`);
const scale = LS.dps / LINESMAN_DPS;
const RUN = (process.argv[2] || 'cantor,lancer,prism,warden,swift,snapper,quillback,shellback,lobber,mulcher').split(',');
const rows: string[] = [];
for (const k of RUN) {
  const good = sim(k, 'good'), bad = sim(k, 'bad'), want = KINDS[k].dps * scale, off = good.dps / want - 1;
  rows.push(`  ${k.padEnd(11)} ${KINDS[k].style.padEnd(6)} good ${good.dps.toFixed(1).padStart(6)}  bad ${bad.dps.toFixed(1).padStart(6)}  target ${want.toFixed(1).padStart(6)}  (${(off * 100).toFixed(0)}%)  claims ${good.claims}+${bad.claims}, refused ${good.refused + bad.refused}${Object.keys({ ...good.why, ...bad.why }).length ? ' ' + JSON.stringify({ ...good.why, ...bad.why }) : ''}`);
  check(Math.abs(off) <= .15, `${k} (${KINDS[k].style}) played well comes within 15% of its target (${good.dps.toFixed(1)} against ${want.toFixed(1)})`);
  check(bad.dps < good.dps * .75, `${k} played badly does clearly less (${bad.dps.toFixed(1)}, ${(bad.dps / Math.max(1e-6, good.dps) * 100).toFixed(0)}% of good)`);
  check(good.refused === 0 && bad.refused === 0 && good.claims > 5, `every hit of ${k}'s ${good.claims + bad.claims} stands at the server's check`);
}
console.log(rows.join('\n'));

// ---------------------------------------------------------------- 3. an item changes what the script deals, about as its card says
{
  let code = 0; for (let sd = 1; sd < 4000 && !code; sd++) { const c = itemCode({ family: 'edge', grade: 'prize', seed: sd }), x = makeItem(c); if (x.tricks.every(t => ['coldglass', 'widewin', 'pitch', 'mend'].includes(t.id))) code = c; }
  const it = makeItem(code) as TuneItem;
  const card = describe(it, STOCK.edge, 'cantor'), want = +card.stats.find(s => s.key === 'dps')!.value, base = +describe(STOCK.edge, STOCK.edge, 'cantor').stats.find(s => s.key === 'dps')!.value;
  const got = sim('cantor', 'good', 24, code), bare = sim('cantor', 'good');
  check(Math.abs((got.dps / bare.dps) / (want / base) - 1) < .15, `a Prize Edge on a Cantor raises its scripted damage about as its card says (x${(got.dps / bare.dps).toFixed(2)} against x${(want / base).toFixed(2)}) and every hit stands (${got.refused} refused)`);
}

// ---------------------------------------------------------------- 4. a cheat that sends hits too fast is cut
{
  const { g, H, O } = match(1, 0), [x, z] = open(g), me = g.spawn('lancer', H, x, z), t = g.spawn('linesman', O, x, z + 20); t.hp = t.maxHp = 1e7; t.order = { type: 'guard', x, z: z + 20 }; t.pilot = 99;
  const top = sideMoves('lancer')[0]; let n = 0; for (let i = 0; i < 40; i++) n += checkClaim(g, me, t, top.hit * .9);
  check(n < top.hit * .9 * 6, `forty bolts in the same instant: only a few stand (${Math.round(n)} of ${Math.round(top.hit * .9 * 40)})`);
  const g2 = match(2, 0), [x2, z2] = open(g2.g), q = g2.g.spawn('shellback', g2.H, x2, z2), t2 = g2.g.spawn('linesman', g2.O, x2, z2 + 20); t2.hp = t2.maxHp = 1e7; t2.order = { type: 'guard', x: x2, z: z2 + 20 }; t2.pilot = 99;
  const sp = sideMoves('shellback')[0]; let m = 0, sent = 0; for (let f = 0; f < 60 * 30; f++) { if (f % 5 === 0) { m += checkClaim(g2.g, q, t2, sp.hit * .8); sent += sp.hit * .8; } g2.g.time += 1 / 30; }
  check(m < sent * .6, `spit six times a second for a minute (three times the Shellback's pace): the server, which allows half again over the pace, cuts it (${Math.round(m)} of ${Math.round(sent)} stand)`);
}

// ---------------------------------------------------------------- 5. the crosshair draws for every style
{
  const bad: string[] = [];
  for (const k of [...SIDE_KINDS(1), ...SIDE_KINDS(2)]) { const side = sideOf(k), { g, H } = match(side, side === 1 ? 2 : 0), [x, z] = open(g), me = g.spawn(k as Kind, H, x, z); g.possess(me, true); const svg = sideCross(g, 68, 900); if (!/<(line|circle|path|rect)/.test(svg)) bad.push(k); }
  check(!bad.length, `every driven kind draws its own crosshair${bad.length ? ' (none: ' + bad.join(', ') + ')' : ''}`);
}
check(Object.keys(MOVED).every(k => KINDS[k] && /^Key|^Mouse/.test(MOVED[k].to) && MOVED[k].to !== 'KeyV' && MOVED[k].to !== 'KeyX'), 'abilities moved off right mouse or R land on a key that is not a squad order');

console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);

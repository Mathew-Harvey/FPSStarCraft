// Stage 13, headless: match flow in first person (src/flow.ts). For a driven body of each side: the scoreboard's numbers match what
// happened in the match (damage dealt, kills, deaths, healing, ore banked, buildings broken, and a bot side's own row); a ping resolves what
// is under the crosshair for each kind (an enemy body, a building, a dropped gun, ore, ground) and a second tap makes it "Danger here"; the
// limit of 3 pings in 5 s holds offline and on the server; "Go here" and "Attack this" send the squad through the squad orders that exist,
// and only for a person who leads it; the charged-move call-out reads the real meter; the swap choices after a death list the squad nearest
// first; the best-moment scorer picks a staged triple kill over a single kill and over damage with no kills; the snapshot carries the rows
// to a client; and a seeded bot match comes out byte for byte as it did before this stage. Run: node tools/run-ts.mjs test/flow.ts
import * as THREE from 'three';
import { spawnSync } from 'node:child_process';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, UNIT, BLD, FACTION, setMap, setSides, isFighter, type Kind, type Unit } from '../src/data';
import { clearMatch } from '../src/core/sides';
import { eyeOf } from '../src/moveplay';
import * as T from '../src/terrain';
import { KIT } from '../src/kit';
import { KB, loadKeys, fpKeysNow, FP_BINDS } from '../src/keys';
import { kitState } from '../src/kitplay';
import { lootOf } from '../src/loot/play';
import { statOf, teamStatOf, board, flowPing, aimPing, pingsNow, callText, CALL_READY, swapChoices, bestWindow, windowScore, eventsOf, flowSnap, flowFromSnap, serverPing, serverCall, leads, PING, personIn, type Ev } from '../src/flow';
initHeadless();
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
let seed = 13; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const NAMES = ['Ironhold', 'Veyl', 'Gloam'];
/** A person's offline match: the side `home` against `out`, with nothing drawn and no server (g.evq left empty so the show-only parts run). */
function match(home: number, out: number) {
  clearMatch(); setMap(0); const [H, O] = setSides(home, out); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
  g.noRender = true; g.me = null; g.phase = 'play'; (g as any).introT = 0; for (const u of g.units) u.pilot = 0; g.human = g.human.map((_, t) => t === H);
  return { g, H, O };
}
function open(g: Game): [number, number] {
  for (let i = 0; i < 20000; i++) { const x = -200 + Math.random() * 400, z = -200 + Math.random() * 400; if (Math.hypot(x, z) < 50) continue;
    if (g.buildings.some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 70) || g.units.some(u => Math.hypot(u.pos.x - x, u.pos.z - z) < 70) || g.ores.some(n => Math.hypot(n.pos.x - x, n.pos.z - z) < 60)) continue;
    if (g.props.some(p => p.alive && Math.hypot(p.x - x, p.z - z) < p.r + 40)) continue;
    let flat = true; for (let k = -30; k <= 30 && flat; k += 3) for (const dx of [-30, -15, 0, 15, 30]) if (T.h(x + dx, z + k) !== 0) flat = false; if (!flat) continue; return [x, z]; }
  throw new Error('no open ground');
}
const eye = (g: Game, me: Unit) => new THREE.Vector3(me.pos.x, eyeOf(g, me) + me.pos.y, me.pos.z);
const aimAt = (from: THREE.Vector3, x: number, y: number, z: number) => new THREE.Vector3(x - from.x, y - from.y, z - from.z).normalize();
const FIGHTER: Record<number, string> = { 0: 'linesman', 1: 'cantor', 2: 'snapper' }, HEALER: Record<number, string> = { 0: 'patch', 1: 'tender', 2: 'grazer' };

for (const side of [0, 1, 2]) {
  const N = NAMES[side], out = side === 0 ? 1 : 0;
  // ---------------------------------------------------------------- the scoreboard's numbers
  { seed = 13 + side; const { g, H, O } = match(side, out), [x, z] = open(g);
    const me = g.spawn(FIGHTER[side] as Kind, H, x, z); g.possess(me, true); (g as any).safeT = 0;
    const foe = g.spawn((side === 0 ? 'cantor' : 'linesman') as Kind, O, x, z + 10), hp0 = foe.hp + foe.shield;
    g.damage(foe, 20, me); const took = hp0 - (foe.hp + foe.shield), s1 = statOf(g, 0);
    check(Math.abs(s1.dmg - took) < .01 && took > 0, `${N}: damage dealt on the board (${s1.dmg.toFixed(1)}) is what came off the target (${took.toFixed(1)})`);
    g.damage(foe, 9999, me); check(statOf(g, 0).k === 1 && !foe.alive, `${N}: the kill counts (${statOf(g, 0).k})`);
    const foe2 = g.spawn((side === 0 ? 'cantor' : 'linesman') as Kind, O, x + 6, z); g.damage(me, 99999, foe2);
    check(statOf(g, 0).d === 1, `${N}: the death counts (${statOf(g, 0).d})`); check(teamStatOf(g, O).k === 1, `${N}: the enemy bot side's row has its kill (${teamStatOf(g, O).k})`);
    // a fresh body: ore banked by it, a building broken, healing by a Support body
    const w = g.spawn(FACTION[H].worker as Kind, H, x, z - 4); g.staticT = 0; g.possess(w, true); w.carrying = 8; g.bank(w);
    check(statOf(g, 0).ore === 8, `${N}: ore the driven worker banks is on the board (${statOf(g, 0).ore})`);
    const eb = g.buildings.find(b => b.alive && b.team === O && b.kind !== FACTION[O].hq) || g.buildings.find(b => b.alive && b.team === O)!; g.damage(eb, 1e7, w);
    check(!eb.alive && statOf(g, 0).bk === 1, `${N}: the building broken counts (${BLD[eb.kind].name}: ${statOf(g, 0).bk})`); (g as any).endT = 0; g.phase = 'play'; g.won = false;   // the match goes on if that was the last home building
    const doc = g.spawn(HEALER[side] as Kind, H, x + 30, z + 30), mate = g.spawn(FIGHTER[side] as Kind, H, x + 33, z + 30); g.possess(doc, true);
    check(KIT[doc.kind]?.role === 'Support', `${N}: ${UNIT[doc.kind as Kind].name} is a Support body`);
    const stay = () => { mate.pos.set(doc.pos.x + 3, mate.pos.y, doc.pos.z); mate.order = { type: 'guard', x: mate.pos.x, z: mate.pos.z }; };   // the mate kept beside the healer
    mate.hp = mate.maxHp * .5; stay(); g.update(1 / 30); const h0 = statOf(g, 0).heal; stay(); mate.hp += 20; g.update(1 / 30);
    const h1 = statOf(g, 0).heal - h0; check(h1 >= 19.9 && h1 < 22, `${N}: healing done next to the driven Support body is its (${h1.toFixed(1)} of 20)`);
    // the board itself
    const B = board(g), mine = B.rows.find(r => r.me), bots = B.rows.filter(r => r.bot);
    check(!!mine && mine.s.k === 1 && mine.s.d === 1 && mine.s.ore === 8 && mine.s.bk === 1 && mine.body === UNIT[doc.kind as Kind].name, `${N}: the board's own row: ${JSON.stringify(mine && { ...mine.s, body: mine.body })}`);
    check(bots.length === 2 && bots.some(r => r.team === O && r.s.k === 1), `${N}: one row for each bot side (${bots.map(r => r.name).join(', ')})`);
    check(B.supply.length === 2 && B.supply.every(s => s.used === g.supplyUsed(s.team)), `${N}: each side's supply as the match has it (${B.supply.map(s => s.name + ' ' + s.used + '/' + s.cap).join(', ')})`);
    check(/^\d+:\d\d$/.test(B.clock) && B.goal.length > 0, `${N}: the clock (${B.clock}) and the objective line ("${B.goal}")`);
    // the snapshot: the rows go to a client
    const fb = flowSnap(g), c = match(side, out).g; c.net = { id: 0, cmd() { /* a stand-in connection */ } } as any; flowFromSnap(c, JSON.parse(JSON.stringify(fb)));
    check(statOf(c, 0).k === 1 && statOf(c, 0).ore === 8 && teamStatOf(c, O).k === 1, `${N}: a client gets the rows from the snapshot`);
  }
  // ---------------------------------------------------------------- pings
  { seed = 23 + side; const { g, H, O } = match(side, out), [x, z] = open(g);
    const me = g.spawn(FIGHTER[side] as Kind, H, x, z); g.possess(me, true); (g as any).safeT = 0; const e = eye(g, me);
    const foe = g.spawn((side === 0 ? 'cantor' : 'linesman') as Kind, O, x + 20, z); foe.order = { type: 'guard', x: foe.pos.x, z: foe.pos.z };
    const a1 = aimPing(g, e, aimAt(e, foe.pos.x, UNIT[foe.kind].bodyY ?? 1.2, foe.pos.z), me); check(a1.kind === 'foe' && a1.tid === foe.id, `${N}: a ping on an enemy body marks it (${a1.kind}: ${a1.text})`);
    const from = (px: number, pz: number) => new THREE.Vector3(px, e.y, pz), n = g.ores.find(o => o.amount > 0)!, e2 = from(n.pos.x + 8, n.pos.z + 8), a2 = aimPing(g, e2, aimAt(e2, n.pos.x, 1, n.pos.z), me); check(a2.kind === 'ore', `${N}: a ping on an ore seam marks the seam (${a2.kind})`);
    const bl = g.buildings.find(b => b.alive && b.team === O)!, e3 = from(bl.pos.x, bl.pos.z + bl.hz + 6), a3 = aimPing(g, e3, aimAt(e3, bl.pos.x, bl.h * .5, bl.pos.z), me); check(a3.kind === 'bld' && a3.tid === bl.id && /Attack this/.test(a3.text), `${N}: a ping on an enemy building (${a3.text})`);
    const a4 = aimPing(g, e, aimAt(e, x - 25, 0, z + 5), me); check(a4.kind === 'ground' && Math.hypot(a4.x - (x - 25), a4.z - (z + 5)) < 1.5 && a4.text === 'Go here', `${N}: a ping on open ground says Go here (${a4.x.toFixed(1)}, ${a4.z.toFixed(1)})`);
    const L = lootOf(g); L.drops.push({ id: 77, code: 12345, x: x - 6, z: z - 6, t: 60, big: false, at: g.time }); const a5 = aimPing(g, e, aimAt(e, x - 6, T.h(x - 6, z - 6) + .4, z - 6), me);
    check(a5.kind === 'drop' && a5.tid === 77, `${N}: a ping on a dropped gun (${a5.kind})`); L.drops.length = 0;
    // the squad goes where a ground ping says, through the "send there" order
    const sq = [0, 1, 2].map(i => g.spawn(FIGHTER[side] as Kind, H, x + 3 + i, z - 10)); for (const u of sq) u.order = { type: 'guard', x: u.pos.x, z: u.pos.z };
    check(leads(g), `${N}: the only person on the side leads the squad`);
    g.pipe.time = 100; const p1 = flowPing(g, e, aimAt(e, x - 25, 0, z + 5)); const went = sq.every(u => u.order.type === 'amove' && Math.hypot(u.order.x - (x - 25), u.order.z - (z + 5)) < 4);
    check(!!p1 && p1.kind === 'ground' && went, `${N}: "Go here" sends the squad there (${sq.map(u => u.order.type).join(',')})`);
    g.pipe.time = 100.2; const p2 = flowPing(g, e, aimAt(e, x - 25, 0, z + 5)); check(p2 === p1 && !!p2?.danger && p2.text === 'Danger here', `${N}: a second tap inside ${PING.twice} s makes it Danger here`);
    g.pipe.time = 101; const p3 = flowPing(g, e, aimAt(e, foe.pos.x, UNIT[foe.kind].bodyY ?? 1.2, foe.pos.z)); check(!!p3 && p3.kind === 'foe' && sq.every(u => u.order.prey === foe), `${N}: "Attack this" on an enemy body sends the squad at it`);
    g.pipe.time = 102; const p4 = flowPing(g, e, aimAt(e, x - 25, 0, z - 15)); g.pipe.time = 103; const p5 = flowPing(g, e, aimAt(e, x - 25, 0, z - 25));
    check(!!p4 && p5 === null, `${N}: the fourth ping inside ${PING.win} s is refused (${[p1, p3, p4, p5].map(p => p ? 1 : 0).join('')})`);
    g.pipe.time = 106.1; check(!!flowPing(g, e, aimAt(e, x - 25, 0, z - 25)), `${N}: a ping goes again once ${PING.win} s have passed`);
    // the enemy mark follows its body while it is seen (the fog is not worked out without a screen, so this one sees everything)
    g.fog.sees = () => true; foe.pos.x += 4; const mk = pingsNow(g).find(p => p.kind === 'foe'); check(!!mk && Math.abs(mk.x - foe.pos.x) < .01, `${N}: the enemy mark follows the body`);
    // a person who does not lead (two persons on the side, the squad following the other) does not move the squad
    g.names = { 0: 'One', 5: 'Two' }; g.teams = { 0: H, 5: H }; const other = sq[0]; other.pilot = 5; for (const u of sq.slice(1)) u.order = { type: 'follow', x: 0, z: 0, lead: other };
    g.pipe.time = 120; flowPing(g, e, aimAt(e, x - 40, 0, z + 20)); check(!leads(g) && sq.slice(1).every(u => u.order.type === 'follow'), `${N}: a person who does not lead the squad pings without moving it`);
    // the server's limit and the call-out event
    const sv = match(side, out).g; sv.evq = []; sv.names = { 3: 'Three' }; sv.teams = { 3: H }; for (let i = 0; i < 5; i++) serverPing(sv, 3, ['pg', 10, 20, 3, 0, 0]);
    check(sv.evq.filter(q => q[0] === 'pg').length === PING.most, `${N}: the server passes on ${PING.most} pings of 5 sent at once (${sv.evq.length})`);
    serverCall(sv, 3, ['co', CALL_READY, 64]); serverCall(sv, 3, ['co', 99, 0]); check(sv.evq.filter(q => q[0] === 'co').length === 1, `${N}: the server passes on a call-out and drops a bad one`);
    // the charged-move call-out reads the meter
    kitState(g).meter.set(0, .64); const t1 = callText(g, CALL_READY); kitState(g).meter.set(0, 1); const t2 = callText(g, CALL_READY);
    check(/at 64%$/.test(t1) && / ready$/.test(t2), `${N}: "Charged move ready" reads the meter ("${t1}", "${t2}")`);
    // after a death: the squad's nearest body first
    g.names = {}; g.teams = {}; other.pilot = 0; g.damage(me, 99999, foe); const ch = swapChoices(g), near = g.mine().filter(u => u.alive && u !== me && isFighter(u)).sort((a, b) => a.pos.distanceTo(me.pos) - b.pos.distanceTo(me.pos))[0];
    check(g.staticT > 0 && ch.length > 0 && ch[0] === near, `${N}: the swap choices after a death have the nearest squad body first (${ch.map(u => UNIT[u.kind].name).join(', ')})`);
    g.pressed.add('KeyF'); g.update(1 / 30); check(g.me === near && g.staticT <= 0, `${N}: one key takes the picked body at once`);
  }
}

// ---------------------------------------------------------------- the best moment's score
{ const ev: Ev[] = [];
  ev.push({ t: 10, dmg: 80, kill: 0, what: '' }, { t: 11, dmg: 0, kill: 1, what: 'Rifle' });   // a single kill
  for (const t of [30, 31.5, 33]) ev.push({ t: t - .5, dmg: 60, kill: 0, what: '' }, { t, dmg: 0, kill: 1, what: 'Rifle' });   // the staged triple kill
  for (let t = 50; t < 58; t += .5) ev.push({ t, dmg: 30, kill: 0, what: '' });   // a lot of damage and no kill
  ev.push({ t: 70, dmg: 0, kill: 2.2, what: 'Rifle' });   // one big body
  const w = bestWindow(ev); check(!!w && w.t1 === 33 && w.kills === 3, `the best-moment scorer picks the staged triple kill (window ending ${w?.t1}, ${w?.kills} kills, score ${w?.score.toFixed(0)})`);
  check(windowScore(ev.filter(e => e.t > 25 && e.t <= 33)).score > windowScore(ev.filter(e => e.t >= 50 && e.t < 58)).score, 'three kills score over eight seconds of damage with none');
  // the same from real kills in a match: three kills inside four seconds by the driven body
  seed = 41; const { g, H, O } = match(0, 1), [x, z] = open(g), me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 0;
  for (let i = 0; i < 3; i++) { const f = g.spawn('cantor', O, x + 10 + i * 2, z); g.damage(f, 9999, me); for (let k = 0; k < 30; k++) g.update(1 / 30); }
  const ew = bestWindow(eventsOf(g)); check(!!ew && ew.kills === 3, `kills in a match are scored for the best moment (${ew?.kills} kills in the window, score ${ew?.score.toFixed(0)})`);
}

// ---------------------------------------------------------------- keys, and a match nobody plays
{ for (const ab of ['fixed', 'classic'] as const) { for (const m of [KB.fp, KB.fx]) for (const k of Object.keys(m)) delete m[k]; KB.ab = ab; const ks = Object.values(fpKeysNow()), dup = ks.filter((k, i) => ks.indexOf(k) !== i);
    check(!dup.length && ks.includes('CapsLock') && ks.includes('Digit5') && ks.includes('KeyB'), `${ab} keys: scoreboard Caps Lock, call-out wheel 5, ping B, no key doing two things${dup.length ? ': ' + dup.join(', ') : ''}`); }
  for (const m of [KB.fp, KB.fx]) for (const k of Object.keys(m)) delete m[k]; KB.ab = 'fixed';
  loadKeys({ KeyG: 'Digit5' }, null, 'name', 5, { KeyG: 'CapsLock' }, 'fixed'); KB.ab = 'fixed'; const fx = Object.values(fpKeysNow()); KB.ab = 'classic'; const fp = Object.values(fpKeysNow()); KB.ab = 'fixed';
  check(new Set(fx).size === fx.length && new Set(fp).size === fp.length, 'a key set 5 save that had put something on 5 or Caps Lock comes through with every key doing one thing');
  for (const m of [KB.fp, KB.fx]) for (const k of Object.keys(m)) delete m[k];
  check(FP_BINDS.some(b => b.id === 'CapsLock') && FP_BINDS.some(b => b.id === 'Digit5'), 'the new keys are in the bindings list, so Options can change them');
  const { g } = match(0, 2); g.human = g.human.map(() => false); g.evq = []; check(!personIn(g), 'a bot-only match has no person in it, so nothing here runs');
  const r = spawnSync('node', ['tools/run-ts.mjs', 'tools/review.ts', '{"home":0,"out":2,"map":0,"seed":3,"mins":12}'], { encoding: 'utf8' });
  const h = (await import('node:crypto')).createHash('md5').update(r.stdout).digest('hex');
  check(h === '254bb81347ee1f3f01478921f3b9c9e7', `the seeded bot match is unchanged (md5 ${h})`);
}
console.log(fails ? `${fails} FAILED` : 'flow: all passed'); process.exit(fails ? 1 : 0);

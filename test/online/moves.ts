// Movement states on the wire (stage 12, src/netmove.ts), in Node with no server and no browser, on the same code the match server and
// the browser run. For one driven body of each side: each movement state the driver reports (jump, crouch, slide, dash, climb, leap) reaches
// the other side's screen in the snapshot, and there it changes the body's drawn pose and its hit shapes (a crouch lowers the weak point, a
// jump lifts it). The Gloam burrow and a flier's height arrive as before (a status bit, the height field), and a ground seat leans with its
// turning. An older report without the new fields stands the body up. Other bodies are drawn a fixed moment behind the host, carried on at
// most 100 ms past a late snapshot and eased back after; the driver is moved to the server's spot only when the two have truly parted.
// Run with: node tools/run-ts.mjs test/online/moves.ts
import { noHud, noPipe } from '../../server/shim';
import { Game } from '../../src/game';
import { initHeadless, V3 } from '../../src/gfx';
import { DIFFS, UNIT, setMap, setSides, Kind, Unit } from '../../src/data';
import { Wire, applySnap, netTick, serverMove } from '../../src/netgame';
import { MV, NETCLOCK, moveReport, remoteLift, remoteSquash, remoteBits, hearClock, hearBody, smoothBody, viewTime, fixDriver, hearDriver, DRIVER_FIX, FIXES, movesOf } from '../../src/netmove';
import { REWIND, keepHistory, poseAt } from '../../src/rewind';
import { addStatus } from '../../src/core/status';
import { shapeOf } from '../../src/weak';

initHeadless();
const fail: string[] = []; const check = (ok: boolean, what: string) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
let seed = 5; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
let clock = 100; NETCLOCK.now = () => clock;
const NAME = ['Ironhold', 'Veyl', 'Gloam'], DRIVE: Record<number, Kind> = { 0: 'linesman', 1: 'cantor', 2: 'quillback' };
const fakeNet = (id: number): any => ({ id, watch: null, inbox: [], out: [], unit: 0, sendT: 9, speed: 1, cmd() { /* nothing */ }, flush() { /* nothing */ } });

for (const [a, b] of [[0, 1], [0, 2], [1, 2]] as [number, number][]) {
  setMap(0); setSides(a, b); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; (g as any).truce = true; for (const u of g.units) u.pilot = 0; g.human = g.human.map(() => true);
  const wire = new Wire(g); g.teams = { 1: a, 2: b };
  const screen = (team: number, id: number) => { const c = new Game(noPipe(), noHud, DIFFS[1], 0, null, fakeNet(id), true); c.noRender = true; c.myTeam = team; c.phase = 'play'; c.teams = g.teams; return c; };
  const sc = { [a]: screen(a, 1), [b]: screen(b, 2) } as Record<number, Game>;
  /** The server runs a tick or two and each screen gets its snapshot, then draws a few frames. */
  const run = (ticks = 2, frames = 4) => { for (let i = 0; i < ticks; i++) { g.update(1 / 30); keepHistory(g); clock += 1 / 30; }
    wire.begin([a, b]); for (const t of [a, b]) { const s = JSON.parse(JSON.stringify(wire.snap(t))); s.at = clock; applySnap(sc[t], s); }
    for (let f = 0; f < frames; f++) { clock += 1 / 60; for (const t of [a, b]) { netTick(sc[t], 1 / 60); (sc[t] as any).poseUnits(1 / 60); } } };
  for (const [s, v] of [[a, b], [b, a]]) {
    const kind = DRIVE[s], other = sc[v], x = 20 + s * 6, z = 30 + v * 6;
    const me = g.spawn(kind, s, x, z), eye = g.spawn(DRIVE[v], v, x, z + 12); me.pilot = s === a ? 1 : 2; eye.pilot = 0; me.think = eye.think = 1e9; me.hp = me.maxHp = 1e5; eye.hp = eye.maxHp = 1e5;
    me.order = { type: 'guard', x, z }; eye.order = { type: 'guard', x, z: z + 12 }; me.yaw = 0;
    const report = (bits: number, foot: number) => serverMove(g, me, [x, z, 0, 0, 0, 0, bits, Math.round(foot * 10)]);
    report(0, 0); run(6, 12);
    const o = other.uById.get(me.id); if (!o) { check(false, `${NAME[v]} screen is sent the ${NAME[s]} ${kind}`); continue; }
    const tag = `${NAME[s]} ${kind} seen from the ${NAME[v]} screen`;
    // the hit shapes, as the other screen tests them: a level shot at the standing weak point, and one at the standing chest
    const sh = shapeOf(kind), wy = sh.weak[0] + (o.pos.y || 0), wf = sh.weak[1];
    const shot = (y: number) => { const from = V3(o.pos.x - 8, y, o.pos.z + wf), h = other.ray(from, V3(1, 0, 0), 30, s, null); return h && h.unit === o ? (h.part || (h.head ? 'weak' : 'body')) : 'miss'; };
    const stand = { y: o.obj.position.y, sy: o.obj.scale.y, weak: shot(wy) };
    check(stand.weak === 'weak' && remoteBits(o) === 0 && remoteSquash(o) === 1 && remoteLift(o) === 0, `${tag}: standing, a level shot at its weak point hits the weak point (${stand.weak})`);
    // jump: the body and its shapes rise by the reported feet
    report(MV.air, 1); run(2, 12);
    const jy = o.obj.position.y, jw = shot(wy), jw2 = shot(wy + 1);
    check(remoteBits(o) & MV.air && Math.abs(remoteLift(o) - 1) < .01 && jy > stand.y + .9 && jw !== 'weak' && jw2 === 'weak', `${tag}: a jump arrives (feet ${remoteLift(o).toFixed(1)} m), the model rises ${(jy - stand.y).toFixed(2)} m and the weak point with it (level shot: ${jw}, a metre higher: ${jw2})`);
    // crouch: the model squashes and the weak point drops below the standing shot
    report(MV.crouch, 0); run(2, 24);
    const cw = shot(wy);
    check(!!(remoteBits(o) & MV.crouch) && remoteSquash(o) < .7 && o.obj.scale.y < stand.sy * .8 && cw !== 'weak', `${tag}: a crouch arrives, the model squashes to ${(o.obj.scale.y / stand.sy).toFixed(2)} and the weak point drops (level shot at the standing head: ${cw}; squash ${remoteSquash(o).toFixed(2)})`);
    // slide, dash, climb, leap: each arrives and tips the model its own way
    const tips: string[] = []; let tipsOk = true;
    for (const [bit, name, foot] of [[MV.slide, 'slide', 0], [MV.dash, 'dash', 0], [MV.climb | MV.air, 'climb', .8], [MV.leap | MV.air, 'leap', 2]] as [number, string, number][]) {
      report(bit, foot); run(2, 12); const rx = o.obj.rotation.x; tips.push(`${name} ${rx.toFixed(2)}`);
      if (!(remoteBits(o) & bit) || Math.abs(rx) < .1 || Math.abs(remoteLift(o) - foot) > .01) tipsOk = false;
      if (name === 'slide' && !(remoteSquash(o) < 1)) tipsOk = false;
    }
    check(tipsOk, `${tag}: slide, dash, climb and leap each arrive and tip the model (${tips.join(', ')})`);
    // the server's history keeps the state, for a rewound claim (src/rewind.ts)
    const p = poseAt(g, me, g.time); check(!!p && Math.abs(p.foot - 2) < .01, `${tag}: the host's hit history keeps the leap's height (${p?.foot})`);
    // an older report: the body stands again, level
    serverMove(g, me, [x, z, 0, 0, 0]); run(2, 30);
    check(remoteBits(o) === 0 && remoteLift(o) === 0 && Math.abs(o.obj.rotation.x) < 1e-6 && shot(wy) === 'weak' && !movesOf(me), `${tag}: an older report without the movement fields stands the body up again (${shot(wy)})`);
    me.alive = eye.alive = false; g.units = g.units.filter(u => u.alive); run(2, 2);
  }
  // the Gloam burrow and a flier's height, which crossed the wire before this stage, still arrive
  if (b === 2) {
    const bur = g.spawn('snapper', 2, 30, 40), see = g.spawn('linesman', a, 30, 46); bur.think = see.think = 1e9; bur.pilot = 2; addStatus(bur, 'dug', 99); run(2, 4);
    const ob = sc[a].uById.get(bur.id) || null;
    check(!ob || !!ob.status?.some(x => x.k === 'dug'), `a Gloam burrow arrives on the other screen as the dug status (${ob ? 'sent, dug' : 'not sent while dug in'})`);
    bur.alive = see.alive = false; g.units = g.units.filter(u => u.alive);
  }
  const fk = (Object.keys(UNIT) as Kind[]).find(k => (UNIT[k] as any).air && !UNIT[k].cloak && (UNIT[k].team || 0) === a && k !== 'listener');
  if (fk) {
    const fl = g.spawn(fk, a, 26, 44), see = g.spawn(DRIVE[b], b, 26, 50); fl.pilot = 1; fl.think = see.think = 1e9; fl.air = true;
    serverMove(g, fl, [26, 44, 0, 0, 0, 14]); run(2, 4); const of = sc[b].uById.get(fl.id);
    check(!!of && Math.abs((of.alt || 0) - (fl.alt || 0)) < .2 && (fl.alt || 0) > 0, `a ${NAME[a]} ${fk}'s flying height arrives on the other screen (${of?.alt} against the server's ${fl.alt?.toFixed(1)})`);
    fl.alive = see.alive = false; g.units = g.units.filter(u => u.alive);
  }
  if (a === 0) {
    // a ground seat leans with its turning on the other screen, as its driver's view does (src/seats.ts)
    const bike = g.spawn('dustbike', 0, 30, 40), see = g.spawn(DRIVE[b], b, 30, 50); bike.pilot = 1; bike.think = see.think = 1e9; let yaw = 0;
    for (let i = 0; i < 10; i++) { yaw += .25; serverMove(g, bike, [30, 40, yaw, 0, 1, 0, 0, 0]); bike.yaw = yaw; run(2, 4); }
    const ob = sc[b].uById.get(bike.id);
    check(!!ob && Math.abs(ob.obj.rotation.z) > .02, `a Dust Bike turning hard leans on the other screen (roll ${ob?.obj.rotation.z.toFixed(3)})`);
    bike.alive = see.alive = false; g.units = g.units.filter(u => u.alive);
  }
  // the driver's own report: what this screen sends for each state
  const c = sc[a], mine = c.spawn(DRIVE[a], a, 0, 0); c.me = mine; c.crouchK = 1; const r1 = moveReport(c, mine); c.crouchK = 0; c.footY = 1.1; const r2 = moveReport(c, mine); c.footY = 0; c.hopT = .2; const r3 = moveReport(c, mine); c.hopT = 0;
  check(!!(r1[0] & MV.crouch) && !!(r2[0] & MV.air) && r2[1] === 11 && !!(r3[0] & MV.dash), `the ${NAME[a]} driver reports crouch (${r1}), a jump with its height (${r2}) and a dash (${r3})`);
  c.me = null;
}

// ---------------------------------------------------------------- smoothing: drawn behind the host, extrapolated a little, eased back
{
  const cg = {} as Game, u = { pos: { x: 0, z: 0 }, yaw: 0, kind: 'linesman' } as unknown as Unit; clock = 500;
  let host = 10; const send = () => { hearClock(cg, host, clock); hearBody(cg, u, host, host * 5, 0, 0, 0); };
  // a body walking along x at 5 m/s, a snapshot every 1/15 s with no delay
  for (let i = 0; i < 30; i++) { host += 1 / 15; send(); for (let f = 0; f < 4; f++) { clock += 1 / 60; smoothBody(cg, u, 1 / 60); } }
  const hostNow = host + 4 / 60, lagM = hostNow * 5 - u.pos.x;   // four frames since the newest snapshot went out
  check(Math.abs(lagM - 5 * REWIND.interp) < .05, `other bodies are drawn ${REWIND.interp * 1000} ms behind the host: ${lagM.toFixed(2)} m behind a body walking at 5 m/s (view time ${(hostNow - viewTime(cg)).toFixed(3)} s behind the host's clock)`);
  // a late snapshot: nothing for 300 ms. The body is carried on at most 100 ms past the newest, then holds
  const newest = host * 5; let most = -1e9; for (let f = 0; f < 18; f++) { clock += 1 / 60; smoothBody(cg, u, 1 / 60); most = Math.max(most, u.pos.x); }
  check(most <= newest + 5 * REWIND.extrap + .01 && most > newest, `on a late snapshot the body is carried on at most ${REWIND.extrap * 1000} ms past the newest (${(most - newest).toFixed(2)} m at 5 m/s)`);
  // the late snapshots arrive, the body had stopped meanwhile: no jump on the screen, the difference eases away in about 100 ms
  host += .3; const stopAt = newest; hearClock(cg, host, clock); hearBody(cg, u, host - .1, stopAt, 0, 0, 0); hearBody(cg, u, host, stopAt, 0, 0, 0);
  const x0 = u.pos.x; let step = 0, px = x0; for (let f = 0; f < 4; f++) { clock += 1 / 60; smoothBody(cg, u, 1 / 60); step = Math.max(step, Math.abs(u.pos.x - px)); px = u.pos.x; }
  for (let f = 0; f < 20; f++) { clock += 1 / 60; smoothBody(cg, u, 1 / 60); }
  check(step < .2 && Math.abs(u.pos.x - stopAt) < .02, `when it arrives the body eases back with no jump (largest step a frame ${step.toFixed(3)} m) and settles where the host has it (${(u.pos.x - stopAt).toFixed(3)} m off)`);
}
// ---------------------------------------------------------------- the driver: no pull for small differences, a blend for big ones
{
  const cg = {} as Game, me = { pos: { x: 0, z: 0 }, yaw: 0, kind: 'linesman' } as unknown as Unit; clock = 900; const n0 = FIXES.n;
  // the server's word runs 150 ms behind a driver walking at 6 m/s: never a pull
  let moved = false;
  for (let f = 0; f < 120; f++) { clock += 1 / 60; me.pos.x += 6 / 60; if (f % 4 === 0) hearDriver(cg, me.pos.x - .9, 0); const x = me.pos.x; fixDriver(cg, me, 1 / 60, false); if (me.pos.x !== x) moved = true; }
  check(!moved && FIXES.n === n0, 'a driver walking ahead of the server\'s word (150 ms behind) is never pulled back');
  // the server holds the body 3 m off, steady: under the limit, no pull
  for (let f = 0; f < 120; f++) { clock += 1 / 60; if (f % 4 === 0) hearDriver(cg, me.pos.x, 3); fixDriver(cg, me, 1 / 60, false); }
  check(FIXES.n === n0 && me.pos.z === 0, `a steady 3 m difference (under ${DRIVER_FIX.at} m) is left alone`);
  // the server holds it 10 m away: after the wait it is moved there over a tenth of a second
  const tx = me.pos.x + 10; let frames = 0, maxStep = 0, pz = me.pos.x;
  for (let f = 0; f < 120 && Math.abs(me.pos.x - tx) > .05; f++) { clock += 1 / 60; if (f % 4 === 0) hearDriver(cg, tx, 0); fixDriver(cg, me, 1 / 60, false); if (FIXES.n > n0) { frames++; maxStep = Math.max(maxStep, Math.abs(me.pos.x - pz)); } pz = me.pos.x; }
  check(FIXES.n === n0 + 1 && Math.abs(me.pos.x - tx) < .05 && frames >= 4 && frames <= 9, `a 10 m difference the server holds is fixed once, blended over ${frames} frames at 60 a second (${Math.round(frames / 60 * 1000)} ms)`);
  // the server walks the body to where the driver put it (a teleport it lets through a step at a time): no pull while it closes in
  const n1 = FIXES.n; me.pos.x += 30; let sx = me.pos.x - 30;
  for (let f = 0; f < 120; f++) { clock += 1 / 60; sx = Math.min(me.pos.x, sx + 15 / 60); if (f % 4 === 0) hearDriver(cg, sx, 0); fixDriver(cg, me, 1 / 60, false); }
  check(FIXES.n === n1, 'a body the server is walking toward the driver\'s spot (closing at 15 m/s) is not pulled back');
}
NETCLOCK.now = () => performance.now() / 1000;
console.log(fail.length ? `\n${fail.length} FAILED` : '\nall movement-on-the-wire checks passed'); process.exit(fail.length ? 1 : 0);

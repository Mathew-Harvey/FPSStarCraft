// The rack online, without a server process: the racks the server keeps (server/racks.ts: a name's key, the first-time import and what it
// refuses, the server's copy winning after), and the rack inside a match the server runs (src/match.ts, src/loot/play.ts): bring two in co-op
// and versus with Brought guns on, none in ranked or with the switch off (whatever the browser asks), at most one gun racked in a ranked
// match, take and scrap only at the player's own barracks, rack commands capped, and a recorded match with brought guns that plays back to
// the same world.
// Run: node tools/run-ts.mjs test/online/rack.ts
import '../../server/shim';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initHeadless } from '../../src/gfx';
import { SIDE, FACTION } from '../../src/data';
import { Match, Playback, worldHash, type Seat, type Racks as MatchRacks } from '../../src/match';
import { Racks, importWhy } from '../../server/racks';
import { makeItem, itemCode, type Item } from '../../src/loot/items';
import { emptyRack, addItem, pickBring, seal, RACK, type Rack, type RackItem } from '../../src/loot/rack';
import { lootOf, carryOf, lootDropped, LOOT, type GunRule } from '../../src/loot/play';
initHeadless();
const fail: string[] = []; const check = (ok: boolean, what: string) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const gun = (family: 'rifle' | 'scatter' | 'pistol', grade: 'tuned' | 'fitted' | 'prize', s: number): Item => makeItem(itemCode({ family, grade, seed: s }));
const A = gun('rifle', 'prize', 3), B = gun('scatter', 'fitted', 5), C = gun('pistol', 'tuned', 7);
function rackOf(list: Item[], bring: number[] = []): Rack {
  let r = emptyRack(1000); list.forEach((it, i) => { r = (addItem(r, { code: it.code, id: 'g' + i, at: 1000 + i }, 1000 + i) as any).rack; });
  if (bring.length) r = (pickBring(r, bring.map(i => 'g' + i), 1100) as any).rack; return r;
}

// ---------------------------------------------------------------- 1. the racks the server keeps
{
  const dir = mkdtempSync(join(tmpdir(), 'racks-')), racks = new Racks(dir), local = rackOf([A, B, C], [0, 1]);
  const c1 = await racks.claim('Ada', '') as any; check(c1.ok && /^[a-f0-9]{32}$/.test(c1.key) && c1.held.fresh, `a new name gets a key (${c1.key?.slice(0, 8)}...) and no rack yet`);
  check(await racks.take(c1.held, JSON.parse(JSON.stringify(local))) === '' && c1.held.save.rack.items.length === 3 && c1.held.save.rack.bring.join() === 'g0,g1', 'the first-time import is taken: three guns, two marked to bring');
  const more = rackOf([C]); check(/already keeps/.test(await racks.take(c1.held, more)) && c1.held.save.rack.items.length === 3, 'a second import is refused: the server copy stays');
  const wrong = await racks.claim('ada', 'f'.repeat(32)); check(!wrong.ok, 'the same name with another key is refused (names ignore case)');
  const fresh = new Racks(dir), again = await fresh.claim('Ada', c1.key) as any;
  check(again.ok && !again.held.fresh && again.held.save.rack.items.length === 3, 'a server restarted on the same folder has the rack, and the right key opens it: the server copy wins, not a newer browser one');
  check(/already keeps/.test(await fresh.take(again.held, rackOf([A, B, C, C].map((x, i) => gun('rifle', 'tuned', 50 + i))))), 'and it still takes no import');
  // forged racks, each sent by a new name with no rack yet
  const forged: [string, any][] = [];
  { const r: any = JSON.parse(JSON.stringify(local)); r.counts.kills = 99999; forged.push(['a changed count (checksum no longer matches)', r]); }
  { const r: any = JSON.parse(JSON.stringify(local)); r.items[0].code = 0x20000001; forged.push(['an invalid gun code', seal(r)]); }
  { let r = emptyRack(1); for (let i = 0; i < RACK.cap + 1; i++) r = seal({ ...r, items: [...r.items, { code: gun('rifle', 'tuned', 100 + i).code, id: 'x' + i, at: i }] }); forged.push([`${RACK.cap + 1} guns`, r]); }
  forged.push(['junk', 'not a rack at all']);
  for (const [what, r] of forged) { const c = await racks.claim('F' + what.length, '') as any; const why = await racks.take(c.held, r); check(!!why && c.held.save.rack.items.length === 0, `a forged rack is refused: ${what} ("${why}")`); }
  check(importWhy(JSON.stringify(local)) === '', 'a good rack sent as text passes too');
  const ranked = await racks.claim('Ranker', 'k', false); check(!ranked.ok, 'a ranked name with the wrong ranked key gets no rack');
}

// ---------------------------------------------------------------- 2. the rack in a match
interface Run { m: Match; seats: Seat[]; held: Map<number, RackItem[]>; log: string[] }
function run(guns: GunRule, bring: boolean, vs = false, record = true): Run {
  const held = new Map<number, RackItem[]>(), log: string[] = [];
  const r1 = rackOf([A, B, C], [0, 1]), r2 = rackOf([C, B], [0]); held.set(1, [...r1.items]); held.set(2, [...r2.items]);
  const seats: Seat[] = [{ id: 1, name: 'Ada', team: SIDE.home, unit: null, inbox: [] }, { id: 2, name: 'Bo', team: vs ? SIDE.out : SIDE.home, unit: null, inbox: [] }];
  if (bring) { seats[0].bring = r1.bring.map(id => r1.items.find(x => x.id === id)!).map(x => ({ id: x.id, code: x.code })); seats[1].bring = [{ id: r2.items[0].id, code: r2.items[0].code }]; }
  const m = new Match({ map: 0, diff: 1, out: 1, seed: 21, clock: 1700000000000, guns }, seats, () => { /* nobody listens */ }, 'test', record);
  const racks: MatchRacks = { list: s => held.get(s.id) ?? null, changed(s, op, code, id) { log.push(`${s.id} ${op} ${id || code}`); const l = held.get(s.id)!; if (op === 'put') { if (!id) l.push({ code, id: 'n' + l.length, at: 0 }); } else held.set(s.id, l.filter(x => x.id !== id)); } };
  m.racks = racks; return { m, seats, held, log };
}
const send = (R: Run, id: number, ...c: any[][]) => { R.seats.find(s => s.id === id)!.inbox.push({ t: 'in', me: null, c }); };
/** A Bunkhouse for the yard, finished or not, and a Linesman for player 1 standing at it (or `far` metres off its wall). */
function yard(R: Run, built: boolean) {
  return R.m.run(() => { const g = R.m.g, H = SIDE.home, hq = g.buildings.find(b => b.team === H && b.kind === FACTION[H].hq)!; const bk = g.addBuilding('bunkhouse', H, Math.round(hq.pos.x + 26), Math.round(hq.pos.z), built);
    const u = g.spawn('linesman', H, bk.pos.x + bk.hx + 2, bk.pos.z); R.m.pilot(R.seats[0], u); return bk; });
}
const stand = (R: Run, far: number) => R.m.run(() => { const g = R.m.g, bk = g.buildings.find(b => b.kind === 'bunkhouse')!, u = R.seats[0].unit!; u.pos.x = bk.pos.x + bk.hx + far; u.pos.z = bk.pos.z; void g; });
const steps = (R: Run, n: number) => { for (let i = 0; i < n; i++) R.m.step(); };
const carry = (R: Run, pid: number) => carryOf(lootOf(R.m.g), pid);

{
  // co-op, bring two
  const R = run('bring', true); steps(R, 20);
  check(!carry(R, 1).slots[0], 'online co-op: nothing is brought in before a barracks stands');
  const bk = yard(R, false); steps(R, 20); check(!carry(R, 1).slots[0], 'nor while the Bunkhouse is still being built');
  R.m.run(() => { bk.built = true; bk.progress = 1; }); steps(R, 2);
  check(carry(R, 1).slots[0] === A.code && carry(R, 1).slots[1] === B.code && carry(R, 2).slots[0] === C.code, 'when it stands, each player gets their own brought guns (two and one)');
  const snap = R.m.wire.snap(SIDE.home); check(Array.isArray(snap.lt?.c?.[1]) && snap.lt.c[1][3] === 1 && snap.lt.c[1][4] === 1, 'the snapshot marks them as brought');
  // take and scrap: need the barracks distance
  stand(R, LOOT.rackReach + 3); R.m.run(() => { carry(R, 1).slots = [0, 0]; carry(R, 1).brought = ['', '']; }); const far0 = lootDropped['lt far'] || 0;
  send(R, 1, ['lt', 'g2', A.code]); steps(R, 60); check(!carry(R, 1).slots[0] && (lootDropped['lt far'] || 0) === far0 + 1 && R.held.get(1)!.length === 3, `a take from ${LOOT.rackReach + 3} m off the Bunkhouse wall is refused; the rack keeps the gun`);
  stand(R, 2); send(R, 1, ['lt', 'g2', A.code]); steps(R, 60);
  check(carry(R, 1).slots[0] === C.code && R.held.get(1)!.length === 2 && R.log.includes('1 take g2'), 'at the wall it is taken: the gun named by the server\'s rack (not the code the browser sent) comes down and leaves the rack');
  send(R, 1, ['lt', 'g2']); steps(R, 60); check(!carry(R, 1).slots[1], 'the same gun cannot come down twice');
  const p0 = R.m.g.purse[SIDE.home]; stand(R, LOOT.rackReach + 3); send(R, 1, ['ls', 'g1']); steps(R, 1); const p1 = R.m.g.purse[SIDE.home]; steps(R, 59);
  stand(R, 2); const q0 = R.m.g.purse[SIDE.home]; send(R, 1, ['ls', 'g1']); steps(R, 1); const p2 = R.m.g.purse[SIDE.home]; void p1; void p0; steps(R, 59);
  check(R.held.get(1)!.some(x => x.id === 'g1') === false && (lootDropped['ls far'] || 0) >= 1 && p2 - q0 >= LOOT.scrapOre[2] - .01 && !R.held.get(1)!.some(x => x.id === 'g1'), `scrap is refused off the barracks, and at it pays ${Math.round(p2 - q0)} ore and leaves the rack`);
  // put: a found gun goes on the server's rack
  const n0 = R.held.get(1)!.length; send(R, 1, ['lk', 1]); steps(R, 60); check(R.held.get(1)!.length === n0 + 1 && !carry(R, 1).slots[0], 'putting a gun on the rack online hands it to the server\'s rack');
  // the cap
  R.m.run(() => { carry(R, 1).slots = [A.code, B.code]; }); const fast0 = Object.entries(lootDropped).filter(([k]) => / too fast$/.test(k)).reduce((a, [, v]) => a + v, 0);
  send(R, 1, ...Array.from({ length: 10 }, () => ['ls', 'nope'])); steps(R, 1); const fast1 = Object.entries(lootDropped).filter(([k]) => / too fast$/.test(k)).reduce((a, [, v]) => a + v, 0);
  check(fast1 - fast0 >= 10 - LOOT.rackCmd.cap - 1, `ten rack commands at once: ${fast1 - fast0} refused as too fast (cap ${LOOT.rackCmd.cap}, ${LOOT.rackCmd.perSec} a second after)`);
}
{
  // ranked: bring ignored, only puts, at most one
  const R = run('ranked', true, true); const bk = yard(R, true); steps(R, 5);
  check(!carry(R, 1).slots[0] && !carry(R, 1).slots[1], 'ranked: the brought guns never come in, even with a barracks standing and a bring list sent');
  stand(R, 2); send(R, 1, ['lt', 'g2', C.code]); send(R, 1, ['ls', 'g1']); const p0 = R.m.g.purse[SIDE.home]; steps(R, 1);
  check(!carry(R, 1).slots[0] && R.held.get(1)!.length === 3 && R.m.g.purse[SIDE.home] - p0 < 5, 'ranked: taking down and scrapping are refused');
  R.m.run(() => { carry(R, 1).slots = [A.code, B.code]; }); send(R, 1, ['lk', 1]); steps(R, 40); send(R, 1, ['lk', 2]); steps(R, 1);
  check(R.held.get(1)!.length === 3 + LOOT.rankedPuts && carry(R, 1).slots[1] === B.code, `ranked: ${LOOT.rankedPuts} gun racked in the match, the next refused (dial LOOT.rankedPuts)`);
  void bk;
}
{
  // versus with Brought guns off: the server's rule, whatever the browser asks
  const R = run('off', true, true); yard(R, true); steps(R, 5);
  check(!carry(R, 1).slots[0], 'versus with Brought guns off: no brought gun comes in, though the seat asked for two');
  stand(R, 2); send(R, 1, ['lt', 'g0', A.code]); steps(R, 1); check(!carry(R, 1).slots[0] && (lootDropped['lt off'] || 0) > 0, 'and a take sent by the browser anyway is refused');
  const on = run('bring', true, true); yard(on, true); steps(on, 3); check(carry(on, 1).slots[0] === A.code, 'with the switch on, versus brings two');
}
{
  // the replay of a match with brought guns, takes and scraps plays back the same
  // Only recorded inputs change the match after the start; the Bunkhouse and the body at it are set up the same way at tick 0 in both.
  const R = run('bring', true); yard(R, true); steps(R, 60);
  send(R, 1, ['lk', 2]); steps(R, 60); send(R, 1, ['lt', 'g2', 1]); steps(R, 60); send(R, 1, ['ls', 'g1']); steps(R, 60); send(R, 1, ['lk', 1]); steps(R, 400);
  const rec = R.m.finish('stopped'), pb = new Playback(JSON.parse(JSON.stringify(rec))); yard({ m: pb.m, seats: pb.m.seats, held: new Map(), log: [] }, true); while (!pb.step()) { /* next tick */ }
  const back = { drift: pb.drift, hash: worldHash(pb.m.g), match: pb.m };
  check(R.log.join() === '1 put g1,1 take g2,1 scrap g1,1 put g0', `the server's rack saw: ${R.log.join(', ')}`);
  check(rec.seats[0].bring?.length === 2 && rec.log.some(e => e[0] === 'i' && JSON.stringify(e[4]).includes('"lt","g2",' + C.code)), 'the replay records what each player brought, and each take with the code the server read off its rack');
  check(back.drift < 0 && back.hash === rec.end!.hash && back.match.tick === rec.end!.tick, `played back with no rack at all, it ends in the same world (hash ${back.hash}, drift ${back.drift})`);
  check(carryOf(lootOf(back.match.g), 1).slots.join() === carry(R, 1).slots.join(), 'with the same guns in the same hands');
}
if (fail.length) { console.log(`\n${fail.length} failed`); process.exit(1); } else console.log('\nall online rack checks passed');

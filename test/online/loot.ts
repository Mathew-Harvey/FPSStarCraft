// Guns from kills on the match server (src/loot/play.ts, src/net-arms.ts gunMoves, src/netgame.ts), in Node with no server process and no
// browser, on the same simulation the server runs: a hit claimed with a found gun is bounded by that gun's own numbers and refused past them or
// for a gun the player does not carry; a pick-up is refused from too far or for a drop already taken; both players are shown the same drops;
// and Leech heals on the server.
// Run with: node tools/run-ts.mjs test/online/loot.ts
import { noHud, noPipe } from '../../server/shim';
import { Game } from '../../src/game';
import { initHeadless } from '../../src/gfx';
import { DIFFS, SIDE, setMap, setSides, type Unit } from '../../src/data';
import { checkClaim, gunMoves, ARMS, dropped } from '../../src/net-arms';
import { Wire, serverCmd } from '../../src/netgame';
import { makeItem, itemCode, type GunItem, type Item } from '../../src/loot/items';
import { lootOf, carryOf, lootApply, lootDropped, LOOT } from '../../src/loot/play';

initHeadless();
const fail: string[] = []; const check = (ok: boolean, what: string) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
let seed = 13; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
function match() {
  setMap(0); setSides(0, 1); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; for (const u of g.units) u.pilot = 0; g.human = g.human.map(() => true); g.lootSeed = 777;
  return g;
}
const still = (u: Unit) => { u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; u.target = null; u.moving = false; u.cd = 99; };
function find(family: 'rifle' | 'long', grade: 'fitted' | 'prize' | 'oneoff', trick = ''): Item {
  for (let s = 1; s < 200000; s++) { const it = makeItem(itemCode({ family, grade, seed: s })); if (!trick || it.tricks.some(t => t.id === trick)) return it; }
  throw new Error('none');
}
const H = SIDE.home, O = SIDE.out, P1 = 7, P2 = 8, P3 = 9;
const g = match(); g.teams = { [P1]: H, [P2]: H, [P3]: O }; g.names = { [P1]: 'one', [P2]: 'two', [P3]: 'three' };
const [x, z] = [-60, -120];
const a = g.spawn('linesman', H, x, z), b = g.spawn('linesman', H, x + 3, z), foe = g.spawn('cantor', O, x, z + 8); a.pilot = P1; b.pilot = P2; still(a); still(b); still(foe);

// ---------------------------------------------------------------- a kill by a player drops a gun on the server
{
  const v = g.spawn('cantor', O, x, z + 2); still(v); g.damage(v, 1e6, a);
  const L = g.loot!; check(!!L && L.drops.length === 1, `a kill by a piloted body drops a gun on the server (${L?.drops.length})`);
  const bot = g.spawn('linesman', H, x - 5, z), w = g.spawn('cantor', O, x - 5, z + 2); still(bot); still(w); g.damage(w, 1e6, bot);
  check(L.drops.length === 1, 'a kill by a bot body drops nothing');
}
// ---------------------------------------------------------------- pick-ups are checked
{
  const L = lootOf(g), d = L.drops[0];
  b.pos.set(d.x + LOOT.reach + LOOT.slack + 1, 0, d.z); const far0 = lootDropped['lp far'] || 0;
  serverCmd(g, P2, b, ['lp', d.id]); check(L.drops.length === 1 && (lootDropped['lp far'] || 0) === far0 + 1, `a pick-up from ${LOOT.reach + LOOT.slack + 1} m is refused`);
  a.pos.set(d.x + 1, 0, d.z); serverCmd(g, P1, a, ['lp', d.id]);
  check(L.drops.length === 0 && carryOf(L, P1).slots[0] === d.code, 'a pick-up within reach is taken into the player\'s first slot');
  b.pos.set(d.x - 1, 0, d.z); const gone0 = lootDropped['lp gone'] || 0; serverCmd(g, P2, b, ['lp', d.id]);
  check((lootDropped['lp gone'] || 0) === gone0 + 1 && !carryOf(L, P2).slots[0], 'a pick-up of a drop already taken is refused');
  serverCmd(g, P2, b, ['lp', 99999]); check(!carryOf(L, P2).slots[0], 'a pick-up of a drop that never was is refused');
  serverCmd(g, P1, a, ['lw', 1]); check(carryOf(L, P1).drawn === 1, 'drawing a carried gun is taken');
  serverCmd(g, P2, b, ['lw', 1]); check(carryOf(L, P2).drawn === 0, 'drawing an empty slot is refused');
}
// ---------------------------------------------------------------- hits are bounded by the gun the player holds
{
  const L = lootOf(g), c = carryOf(L, P1), it = find('rifle', 'oneoff') as GunItem; c.slots = [it.code, 0]; c.drawn = 1;
  a.pos.set(x, 0, z); foe.pos.set(x, 0, z + 8); foe.hp = foe.maxHp = 1e6; foe.shield = 0;
  const mul = g.gunMul(H), top = it.dmg * it.crit * mul, stock = ARMS.linesman[0].hit * mul;
  check(top > stock * 1.05, `the test gun hits harder than the stock rifle allows (${top.toFixed(1)} against ${stock.toFixed(1)})`);
  const h0 = foe.hp; serverCmd(g, P1, a, ['dm', foe.id, +(top * .98).toFixed(1), 1, it.code]); check(foe.hp < h0, `a hit at the found gun's limit (${(top * .98).toFixed(1)}) stands`);
  const h1 = foe.hp, tooHard = dropped['too hard'] || 0; g.time += 2; serverCmd(g, P1, a, ['dm', foe.id, +(top * 2.5).toFixed(1), 1, it.code]);
  check(foe.hp === h1 && (dropped['too hard'] || 0) > tooHard, `a hit stronger than the held gun allows (${(top * 2.5).toFixed(1)}, past the gun's hit with every research and difficulty boost and the slack) is refused`);
  // a found Long Rifle in a Linesman's hands: its hit stands when the claim names it, and is held to the stock rifle (and grenade) when not
  const lr = find('long', 'oneoff') as GunItem, ltop = lr.dmg * lr.crit * mul; c.slots = [it.code, lr.code]; c.drawn = 2;
  g.time += 3; const h2 = foe.hp; serverCmd(g, P1, a, ['dm', foe.id, +(ltop * .98).toFixed(1), 1]);
  check(foe.hp === h2, `a ${(ltop * .98).toFixed(1)} hit claimed with no gun named is held to the stock rifle and grenade, and refused`);
  g.time += 3; serverCmd(g, P1, a, ['dm', foe.id, +(ltop * .98).toFixed(1), 1, lr.code]); check(foe.hp < h2, 'the same hit naming the found Long Rifle stands');
  c.slots = [it.code, 0]; c.drawn = 1;
  const other = find('long', 'oneoff', 'pierce'), not0 = dropped['not their gun'] || 0; g.time += 2; serverCmd(g, P1, a, ['dm', foe.id, 10, 0, other.code]);
  check((dropped['not their gun'] || 0) === not0 + 1, 'a hit claimed with a gun the player does not carry is refused');
  serverCmd(g, P2, b, ['dm', foe.id, 10, 0, it.code]); check((dropped['not their gun'] || 0) === not0 + 2, 'and so is one claimed with another player\'s gun');
  // the rows the server builds for the gun cover what it really does: every pellet, round and pierced body
  const moves = gunMoves('linesman', it.code); check(moves.length >= 1 && moves[0].hit >= it.dmg * it.crit && moves[0].every <= it.cd + .01, `the server's rows for the gun (${moves.map(m => m.name).join(', ')})`);
}
// ---------------------------------------------------------------- Leech heals on the server, by the gun the claim names
{
  const L = lootOf(g), c = carryOf(L, P1), it = find('rifle', 'prize', 'leech') as GunItem, s = it.tricks.find(t => t.id === 'leech')!.strength; c.slots = [it.code, 0]; c.drawn = 1;
  a.hp = 40; g.time += 3; const amt = +(it.dmg * .9).toFixed(1); serverCmd(g, P1, a, ['dm', foe.id, amt, 0, it.code]);
  check(Math.abs(a.hp - 40 - amt * s) < .01, `Leech on the server: a ${amt} hit healed ${(a.hp - 40).toFixed(2)} (${s * 100}%)`);
}
// ---------------------------------------------------------------- both players are shown the same drops
{
  const L = lootOf(g), v = g.spawn('cantor', O, x + 2, z + 3), v2 = g.spawn('cantor', O, x - 2, z + 3); still(v); still(v2); g.damage(v, 1e6, a); g.damage(v2, 1e6, b);
  const wire = new Wire(g); wire.begin([H, O]); const sH = wire.snap(H), sO = wire.snap(O);
  check(!!sH.lt?.d && JSON.stringify(sH.lt.d) === JSON.stringify(sO.lt.d) && sH.lt.d.length === L.drops.length, `both sides are sent the same ${L.drops.length} drops`);
  check(!!sH.lt.c[P1] && !sO.lt.c[P1], 'a player\'s carried guns go to their own side only');
  const client = (id: number) => { const c = match(); c.net = { id, cmd() { /* a test client sends nothing */ }, out: [] } as any; c.loot = null; return c; };
  const c1 = client(P1), c2 = client(P2); lootApply(c1, sH.lt); lootApply(c2, sH.lt);
  const key = (q: Game) => q.loot!.drops.map(d => `${d.id}:${d.code}:${d.x}:${d.z}`).join('|');
  check(key(c1) === key(c2) && c1.loot!.drops.length === L.drops.length, `two clients show the same drops (${c1.loot!.drops.length})`);
  check(carryOf(c1.loot!, P1).slots[0] === carryOf(L, P1).slots[0], 'a client is told what it carries');
  // the wire stays small: the loot part of a snapshot with drops on the ground
  const bytes = JSON.stringify(sH.lt).length; check(bytes < 400, `the loot part of a snapshot is small (${bytes} bytes with ${L.drops.length} drops)`);
  wire.begin([H, O]); const again = wire.snap(H); check(!again.lt.d, 'the drop list is not sent again until it changes (or two seconds pass)');
}

if (fail.length) { console.log(`\n${fail.length} failed`); process.exit(1); } else console.log('\nall online loot checks passed');

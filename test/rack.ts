// Bring two and the rack between matches (src/loot/play.ts, input.ts, rack.ts, save.ts, src/career.ts, src/keys.ts), headless: the two marked guns
// come in when the first barracks stands and not before, a brought gun goes back to the rack when the body dies or is swapped out (found guns
// still fall), putting a brought gun back adds nothing, a Tuning's card compares against the body's own attack, two copies of a rack merge on
// load, achievements fire once from a match's counts, the rack key moves from L to 4 in old saves, and a seeded bot-only match is unchanged.
// Run: node tools/run-ts.mjs test/rack.ts
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, setMap, setSides, type Unit } from '../src/data';
import { clearMatch } from '../src/core/sides';
import * as T from '../src/terrain';
import { makeItem, itemCode, type Item, type Family, type GradeId } from '../src/loot/items';
import { lootOf, carryOf, lootBring, pickUp, OFFLINE_PID, memoryRack, LOOT, savedRack } from '../src/loot/play';
import { emptyRack, addItem, pickBring, addCounts, merge, gunId, validate, checksum, seal, ACHIEVEMENTS, BASE_KEYS, type Rack } from '../src/loot/rack';
import { MemoryStore, RackSave } from '../src/loot/save';
import { ownAttackCard } from '../src/loot/show';
import { rackCounts } from '../src/career';
import { KB, loadKeys, fk } from '../src/keys';
import { LOOT_KEYS } from '../src/loot/input';
initHeadless();
const BOT_MD5 = '9a8eec0c25fabce9e6802dd8ebd8d007';
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
let seed = 11; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const match = () => {
  clearMatch(); setMap(0); const [H, O] = setSides(0, 2); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; (g as any).introT = 0; for (const u of g.units) u.pilot = 0; g.human = g.human.map((_, t) => t === H); g.lootSeed = 99;
  return { g, H, O };
};
function open(g: Game): [number, number] {
  for (let i = 0; i < 20000; i++) { const x = -200 + Math.random() * 400, z = -200 + Math.random() * 400; if (Math.hypot(x, z) < 50) continue;
    if (g.buildings.some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 60) || g.units.some(u => Math.hypot(u.pos.x - x, u.pos.z - z) < 55)) continue;
    if (g.props.some(p => p.alive && !p.dress && Math.hypot(p.x - x, p.z - z) < p.r + 4)) continue;
    let flat = true; for (let k = -10; k <= 10 && flat; k += 2) for (const dx of [-3, 0, 3]) if (T.h(x + dx, z + k) !== 0) flat = false; if (!flat) continue; return [x, z]; }
  throw new Error('no open ground');
}
const frame = (g: Game, press: string[] = []) => { if ((g as any).phase === 'card') (g as any).phase = 'play'; g.keys.clear(); for (const k of press) { g.pressed.add(k); g.keys.add(k); } g.mdx = g.mdy = 0; g.update(1 / 30); };
const frames = (g: Game, n: number) => { for (let i = 0; i < n; i++) frame(g); };
function find(family: Family, grade: GradeId): Item { for (let s = 1; s < 200000; s++) { const it = makeItem(itemCode({ family, grade, seed: s })); if (it.tricks.length === 0 || grade === 'fitted' || grade === 'prize' || grade === 'oneoff') return it; } throw new Error('none'); }
const feedHas = (g: Game, word: string) => JSON.stringify((g as any).feedLog || (g as any).log || g.evq || []).includes(word);

// ---------------------------------------------------------------- 1. bring two: in when the first barracks stands, and not before
const A = find('rifle', 'prize'), B = find('scatter', 'fitted'), C = find('pistol', 'tuned');
{
  const { g, H } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9;
  let said = ''; const feed = g.feed.bind(g); (g as any).feed = (who: string, text: string, ...r: any[]) => { if (/from the rack/.test(text)) said = `${who}: ${text}`; return (feed as any)(who, text, ...r); };
  lootBring(g, OFFLINE_PID, [{ id: 'a1', code: A.code }, { id: 'b1', code: B.code }]);
  frames(g, 30); const c = carryOf(lootOf(g), OFFLINE_PID);
  check(!c.slots[0] && !c.slots[1], 'with no barracks standing, the brought guns are not in yet');
  const bk = g.addBuilding('bunkhouse', H, Math.round(x + 30), Math.round(z), false); frames(g, 30);
  check(!c.slots[0] && !c.slots[1], 'a Bunkhouse still being built does not bring them in');
  bk.built = true; bk.progress = 1; frame(g);
  check(c.slots[0] === A.code && c.slots[1] === B.code && c.brought[0] === 'a1' && c.brought[1] === 'b1', 'the moment the first Bunkhouse stands, both come into found slots 2 and 3, marked as brought');
  check(/^Quartermaster: /.test(said), `with one plain Quartermaster line ("${said}")`);
  check(!lootOf(g).bring[OFFLINE_PID], 'and they come in once only');
  // a found gun beside a brought one; then the body dies: the found gun falls for 90 s, the brought one goes back to the rack
  c.slots[1] = C.code; c.brought[1] = ''; const before = lootOf(g).drops.length; (g as any).safeT = 0; g.killUnit(me, null); frame(g);
  const L = lootOf(g), fell = L.drops.slice(before);
  check(fell.length === 1 && fell[0].code === C.code && fell[0].big && fell[0].t > LOOT.deathLife - .5, `the body dies: the found gun falls (${fell.map(d => d.code === C.code ? 'found' : 'brought').join(', ')}) for ${LOOT.deathLife} s`);
  check(!fell.some(d => d.code === A.code) && c.slots[0] === 0 && c.brought[0] === '', 'and the brought gun does not fall: it goes back to the rack');
}
// ---------------------------------------------------------------- 2. a brought gun swapped for a drop goes back; put back on the rack adds nothing
{
  const { g, H } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9;
  const L = lootOf(g), c = carryOf(L, OFFLINE_PID); c.slots = [A.code, B.code]; c.brought = ['a1', 'b1']; c.drawn = 1;
  L.drops.push({ id: 900, code: C.code, x: me.pos.x + 1, z: me.pos.z, t: 40, big: false, at: 0 }); const n0 = L.drops.length;
  check(pickUp(g, OFFLINE_PID, me, 900) === '' && c.slots[0] === C.code && c.brought[0] === '' && L.drops.length === n0 - 1, 'both hands brought guns: taking a drop swaps out the drawn one, and nothing falls (it went back to the rack)');
  const bk = g.addBuilding('bunkhouse', H, Math.round(x), Math.round(z + 12), true); me.pos.set(bk.pos.x + bk.hx + 2, 0, bk.pos.z); frames(g, 2);
  let rack = emptyRack(1); for (const [id, it] of [['a1', A], ['b1', B]] as [string, Item][]) rack = (addItem(rack, { code: it.code, id, at: 1 }) as any).rack;
  const save = new RackSave({ store: new MemoryStore(), delay: 1e9 }); save.rack = rack; L.rack = savedRack(save, true);
  frame(g, [LOOT_KEYS.rack]); L.rackSel = 1; frame(g, ['KeyE']);
  check(c.slots[1] === 0 && save.rack.items.length === 2 && /back on the rack/.test(L.note), `putting a brought gun back empties the hand and adds no copy (${save.rack.items.length} on the rack: "${L.note}")`);
  L.rackSel = 2 + 1; frame(g, ['KeyE']); check(c.slots[1] === B.code && save.rack.items.length === 1, 'a gun not in the hands can be taken down offline (it leaves the rack)');
  L.rackSel = 2; frame(g, ['KeyE']); check(c.slots[1] === B.code && save.rack.items.length === 1 && /hands|in your hands/i.test(L.note), `but not one already in the hands, nor into full hands ("${L.note}")`);
}
// ---------------------------------------------------------------- 3. a Tuning's card compares against the body's own attack
{
  const t = (() => { for (let s = 1; s < 5000; s++) { const it = makeItem(itemCode({ family: 'edge', grade: 'prize', seed: s })); if (it.kind !== 'gun' && it.dmgMul > 1.05) return it; } throw new Error('none'); })();
  const card = ownAttackCard('cantor', t, null)!, hit = card?.stats.find(s => s.key === 'dmg');
  check(!!card && /Cantor's blade, bare/.test(card.label) && !!hit && hit.delta > 0, `a Tuning drop on a Cantor compares with "${card?.label}": hit ${hit?.value} (${hit?.deltaText})`);
  check(ownAttackCard('linesman', t, null) === null, 'and a body that cannot hold it gets the plain card');
}
// ---------------------------------------------------------------- 4. two copies merge on load
{
  const local = new MemoryStore(), steam = new MemoryStore(); steam.name = 'steam';
  let a = emptyRack(1000); a = (addItem(a, { code: A.code, id: 'a1', at: 1000 }, 1000) as any).rack; a = addCounts(a, { kills: 40, matches: 3 }, 1000);
  let b = emptyRack(2000); b = (addItem(b, { code: B.code, id: 'b1', at: 2000 }, 2000) as any).rack; b = (pickBring(b, ['b1'], 2000) as any).rack; b = addCounts(b, { kills: 10, matches: 7, weakKills: 5 }, 2000);
  await local.write('rack', JSON.stringify(a)); await steam.write('rack', JSON.stringify(b));
  const s = new RackSave({ store: steam, local }); const r = await s.load();
  check(r.items.length === 2 && r.counts.kills === 40 && r.counts.matches === 7 && r.counts.weakKills === 5 && r.bring.join() === 'b1', `a rack in two places (two tabs, or Steam and the browser) merges on load: both guns, the larger counts (${r.counts.kills} kills, ${r.counts.matches} matches), the newer bring list`);
  await s.flush(); const back = validate(await local.read('rack')).rack, back2 = validate(await steam.read('rack')).rack;
  check(back.items.length === 2 && back2.items.length === 2 && back.sum === back2.sum, 'and both copies are written back level');
}
// ---------------------------------------------------------------- 5. counts from a match, achievements once
{
  const { g, H } = match(); g.tally.kills = 3; g.tally.weak = 2; g.won = true; const L = lootOf(g); L.found = [1, 0, 2, 0, 1]; L.got = 2;
  const d = rackCounts(g);
  check(d.kills === 3 && d.weakKills === 2 && d.matches === 1 && d.wins === 1 && d.bringWins === 1 && d.foundIssue === 1 && d.foundFitted === 2 && d.foundOneoff === 1, `a match's counts: ${JSON.stringify(d)}`);
  const st = new MemoryStore(), s = new RackSave({ store: st, delay: 1e9 }); await s.load();
  s.change(r => addCounts(r, d, 5)); const first = await s.fire(); s.change(r => addCounts(r, d, 6)); const second = await s.fire();
  check(first.includes('BRING_TWO_WIN') && second.length === 0 && st.unlocked.filter(x => x === 'BRING_TWO_WIN').length === 1, `achievements fire once: first match ${first.join(', ')}; second match ${second.length ? second.join(', ') : 'none'}`);
  check(ACHIEVEMENTS.every(a => typeof a.name === 'string'), `${ACHIEVEMENTS.length} achievements defined`);
  // the new found-by-grade counts do not break an old save's checksum
  const old: any = emptyRack(5); const text = JSON.stringify([old.v, old.t, [], [], BASE_KEYS.map(k => old.counts[k]), []]); let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  check(checksum(old) === (h >>> 0).toString(16).padStart(8, '0') && validate(JSON.stringify(seal(old))).sumOk, 'a rack with no found counts has the same checksum as before they existed');
  void H;
}
// ---------------------------------------------------------------- 6. the rack key: 4 now, moved from L in an old save
{
  for (const k of Object.keys(KB.fp)) delete KB.fp[k]; loadKeys({}, {}, 'name', 2);
  check(fk(LOOT_KEYS.rack) === 'Digit4', 'the rack starts on 4 (L and the arrows are player two\'s in split screen)');
  for (const k of Object.keys(KB.fp)) delete KB.fp[k]; loadKeys({ KeyL: 'KeyK' }, {}, 'name', 2);
  check(fk(LOOT_KEYS.rack) === 'KeyK', 'an old save that had moved the rack to K keeps K');
  for (const k of Object.keys(KB.fp)) delete KB.fp[k]; loadKeys({ KeyG: 'Digit4' }, {}, 'name', 2);
  check(fk(LOOT_KEYS.rack) === 'KeyL' && fk('KeyG') === 'Digit4', 'an old save that had put something else on 4 keeps the rack on L');
  for (const k of Object.keys(KB.fp)) delete KB.fp[k];
}
// ---------------------------------------------------------------- 7. rule 1
{
  const r = spawnSync('node', ['tools/run-ts.mjs', 'tools/review.ts', '{"home":0,"out":2,"map":1,"seed":2,"mins":4}'], { encoding: 'utf8' }), line = (r.stdout || '').trim();
  const sum = createHash('md5').update(line + '\n').digest('hex'); check(sum === BOT_MD5, `a seeded bot-only match comes out exactly as before (md5 ${sum})`);
}
void memoryRack; void gunId; void feedHas; void (0 as unknown as Unit); void (0 as unknown as Rack);
if (fails) { console.log(`${fails} failed`); process.exit(1); } else console.log('all rack checks passed');

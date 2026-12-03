// Guns that drop from kills, inside a match (src/loot/play.ts, src/loot/fire.ts, src/loot/input.ts), headless: one drop for each kill a person's
// hands make and none for a bot's, the same gun from the same seed, victim and kill count, every drop better than stock, the cap and the fade,
// taking, swapping and drawing guns with each magazine kept, wrong hands, the guns a dead player was carrying, what each trick does in numbers,
// the rack at the barracks (put, take, scrap and the 5 m rule), the found gun's own damage and fire rate, and a seeded bot-only match that
// comes out exactly as before (rule 1).
// Run: node tools/run-ts.mjs test/drops.ts
import * as THREE from 'three';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, UNIT, BLD, setMap, setSides, type Kind, type Unit } from '../src/data';
import { clearMatch } from '../src/core/sides';
import * as T from '../src/terrain';
import { eyeOf } from '../src/moveplay';
import { takeKey } from '../src/loot/input';
import { rollDrop, makeItem, itemCode, dps, STOCK, GRADES, FAMILIES, canHold, type Item, type GunItem, type Family, type GradeId } from '../src/loot/items';
import { lootOf, carryOf, lootTick, lootMiss, heldItem, heldGun, LOOT, OFFLINE_PID, memoryRack, scrapPay, barracksAt, itemOf } from '../src/loot/play';
initHeadless();
/** The bot-only match's result line before any loot work (the same check as test/gunplay.ts section 5). */
const BOT_MD5 = '9a8eec0c25fabce9e6802dd8ebd8d007';
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const match = (loot = 4242) => {
  clearMatch(); setMap(0); const [H, O] = setSides(0, 2); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; (g as any).introT = 0; for (const u of g.units) u.pilot = 0; g.human = g.human.map((_, t) => t === H); g.lootSeed = loot;
  return { g, H, O };
};
function open(g: Game): [number, number] {
  for (let i = 0; i < 20000; i++) { const x = -200 + Math.random() * 400, z = -200 + Math.random() * 400; if (Math.hypot(x, z) < 50) continue;
    if (g.buildings.some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 60) || g.units.some(u => Math.hypot(u.pos.x - x, u.pos.z - z) < 55)) continue;
    if (g.spires.some(p => p.alive && Math.hypot(p.x - x, p.z - (z + 20)) < p.r + 30) || g.props.some(p => p.alive && !p.dress && Math.hypot(p.x - x, p.z - z) < p.r + 4)) continue;
    let flat = true; for (let k = -10; k <= 50 && flat; k += 2) for (const dx of [-3, 0, 3]) if (T.h(x + dx, z + k) !== 0) flat = false; if (!flat) continue;
    return [x, z]; }
  throw new Error('no open ground');
}
const frame = (g: Game, press: string[] = [], dt = 1 / 30) => { if ((g as any).phase === 'card') (g as any).phase = 'play'; g.keys.clear(); for (const k of press) { g.pressed.add(k); g.keys.add(k); } g.mdx = g.mdy = 0; g.update(dt); g.evq!.length = 0; };
const frames = (g: Game, n: number) => { for (let i = 0; i < n; i++) frame(g); };
const statue = (u: Unit) => { u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; u.pilot = 99; u.hp = u.maxHp = 1e6; u.shield = 0; u.cd = 99; };
const hold = (us: Unit[]) => { for (const u of us) { u.cd = 9; u.target = null; u.moving = false; } };
const aimAt = (g: Game, p: THREE.Vector3) => { const me = g.me!, e = new THREE.Vector3(me.pos.x, eyeOf(g, me) + (me.alt || 0) + me.pos.y, me.pos.z), d = p.clone().sub(e); g.yaw = Math.atan2(d.x, d.z); g.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); };
/** The first item of a family and grade whose tricks include `trick` (or any, with none asked). */
function find(family: Family, grade: GradeId, trick = ''): Item {
  for (let s = 1; s < 200000; s++) { const it = makeItem(itemCode({ family, grade, seed: s })); if (!trick || it.tricks.some(t => t.id === trick)) return it; }
  throw new Error(`no ${grade} ${family} with ${trick}`);
}
const strength = (it: Item, id: string) => it.tricks.find(t => t.id === id)!.strength;
/** Puts a gun in the player's hands (slot 2, drawn) without a pick-up. */
function arm(g: Game, it: Item) { const L = lootOf(g), c = carryOf(L, OFFLINE_PID); c.slots[0] = it.code; c.ammo[1] = it.kind === 'gun' ? it.mag : 0; c.drawn = 1; if (it.kind === 'gun') g.ammo = it.mag; g.drawT = 0; g.fireCd = 0; }
const near = (a: number, b: number, tol = .02) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

// ---------------------------------------------------------------- 1. a drop for a kill by a person's hands, none for a bot's
{
  const { g, H, O } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9; frames(g, 2);
  const a = g.spawn('mulcher', O, x, z + 10), b = g.spawn('mulcher', O, x + 4, z + 10), bot = g.spawn('linesman', H, x - 4, z); hold([a, b]);
  check(g.loot === null, 'a match has no loot state until a person makes a kill');
  g.damage(a, 1e6, me); const L = g.loot!;
  check(!!L && L.drops.length === 1 && Math.hypot(L.drops[0].x - a.pos.x, L.drops[0].z - a.pos.z) < .01, `a kill by the player's own hands drops one gun where the body fell (${L?.drops.length})`);
  g.damage(b, 1e6, bot); check(L.drops.length === 1, 'a kill by a bot drops nothing');
  check(carryOf(L, OFFLINE_PID).kills === 1, 'the player\'s own kill count went up by one');
  check(carryOf(L, OFFLINE_PID).told, 'the first drop of the match comes with a word from the side\'s voice (once)');
}
{
  // a match nobody plays in: bodies die by the hundred and no loot state is ever made
  const { g, H, O } = match(); const [x, z] = open(g); const u = g.spawn('linesman', H, x, z), v = g.spawn('mulcher', O, x, z + 5);
  for (let i = 0; i < 10; i++) { const t = g.spawn('mulcher', O, x + i, z + 8); g.damage(t, 1e6, u); } g.damage(v, 1e6, u);
  check(g.loot === null, 'kills in a match nobody plays in make no drops and no loot state at all');
}

// ---------------------------------------------------------------- 2. the same seed, victim and kill count give the same gun
{
  const ctx = { matchSeed: 4242, victimId: 77, killCount: 3, victimCost: 100, minute: 5, weak: false, streak: 0, side: 0 as const, dropEvery: 1, hold: ['rifle', 'burst', 'scatter', 'long', 'pistol'] as Family[], holdOdds: LOOT.holdOdds };
  const a = rollDrop(ctx), b = rollDrop({ ...ctx }), c = rollDrop({ ...ctx, killCount: 4 }), d = rollDrop({ ...ctx, matchSeed: 4243 });
  check(a === b && a !== 0, `the same seed, victim and kill count give the same gun (${a.toString(16)})`);
  check(c !== a && d !== a, 'a different kill count or match seed gives a different gun');
  // and inside two matches with the same seed: the same victims killed in the same order drop the same guns
  const run = () => { const { g, H, O } = match(99); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9; const out: number[] = [];
    for (let i = 0; i < 6; i++) { const t = g.spawn('mulcher', O, x + i, z + 8); t.id = 5000 + i; g.damage(t, 1e6, me); } for (const d of g.loot!.drops) out.push(d.code); return out.join(','); };
  check(run() === run(), 'two matches with the same seed drop the same guns for the same kills');
}

// ---------------------------------------------------------------- 3. every drop beats the stock gun of its family
{
  let worse = 0, n = 0, holdHit = 0, holdN = 0; const grades = new Set<string>(), fams = new Set<string>();
  for (let v = 1; v <= 4000; v++) for (const side of [0, 1, 2] as const) {
    const hold = side === 0 ? ['rifle', 'burst', 'scatter', 'long', 'pistol'] as Family[] : side === 1 ? ['edge'] as Family[] : ['quill'] as Family[];
    const code = rollDrop({ matchSeed: 31, victimId: v, killCount: v % 7 + 1, victimCost: 50 + v % 300, minute: v % 20, weak: false, streak: 0, side, dropEvery: 1, hold, holdOdds: LOOT.holdOdds }); if (!code) continue;
    const it = makeItem(code); n++; grades.add(it.grade); fams.add(it.family); if (!(dps(it) > dps(STOCK[it.family]) && it.better > 0)) worse++;
    if (side) { holdN++; if (hold.includes(it.family)) holdHit++; }
  }
  check(n > 10000 && worse === 0, `every drop beats its family's stock gun (${n} drops, ${worse} not better)`);
  check(grades.size === 5 && fams.size === FAMILIES.length, `drops come in all five grades and all ${FAMILIES.length} families (${[...grades].join(', ')})`);
  const share = holdHit / holdN; check(share > LOOT.holdOdds - .05, `most drops are a family the killer can hold (${(share * 100).toFixed(1)}%, dial ${LOOT.holdOdds * 100}%)`);
}

// ---------------------------------------------------------------- 4. the cap of 14 and the 45 s fade
{
  const { g, H, O } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9;
  const first: number[] = [];
  for (let i = 0; i < 20; i++) { const t = g.spawn('mulcher', O, x + (i % 5) * 2, z + 8 + Math.floor(i / 5) * 2); g.time += .5; g.damage(t, 1e6, me); if (i < 6) first.push(g.loot!.drops[g.loot!.drops.length - 1].id); }
  const L = g.loot!; check(L.drops.length === LOOT.cap, `at most ${LOOT.cap} drops lie on the ground (${L.drops.length} after 20 kills)`);
  check(first.every(id => !L.drops.some(d => d.id === id)), 'the oldest drops went first');
  lootTick(g, LOOT.life - 1); check(L.drops.length === LOOT.cap, 'a drop is still there a second before it fades');
  lootTick(g, 1.01); check(L.drops.length === 0, `every drop has faded after ${LOOT.life} s`);
}

// ---------------------------------------------------------------- 5. taking, swapping, the slot keys and each gun's magazine
{
  const { g, H, O } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9; frames(g, 3);
  const L = lootOf(g), c = carryOf(L, OFFLINE_PID), drop = (it: Item, dx = 0) => { L.drops.push({ id: L.next++, code: it.code, x: me.pos.x + dx, z: me.pos.z + .4, t: 40, big: false, at: g.time }); };
  const r1 = find('rifle', 'tuned'), r2 = find('pistol', 'fitted'), r3 = find('burst', 'prize');
  drop(r1); g.pitch = -1.2; frame(g, [takeKey()]); frame(g);
  check(c.slots[0] === r1.code && L.drops.length === 0, 'E on a drop underfoot takes it into the first free slot');
  check(c.drawn === 1 && heldItem(g)?.code === r1.code && g.ammo === (r1 as GunItem).mag, 'the first found gun comes up into the hands with a full magazine');
  check(near(g.drawT, LOOT.drawT, .2) || g.drawT > 0, `taking a gun brings it up over ${LOOT.drawT} s`);
  g.ammo = 5; frame(g, ['Digit1']); check(c.drawn === 0 && g.ammo === 24, `key 1 draws the stock gun, with its own magazine (${g.ammo})`);
  check(g.drawT > .3 && g.drawT <= LOOT.drawT, `a swap takes ${LOOT.drawT} s (drawT ${g.drawT.toFixed(2)})`);
  g.ammo = 17; frame(g, ['Digit2']); check(c.drawn === 1 && g.ammo === 5, `key 2 draws the found gun back with the 5 rounds it had (${g.ammo})`);
  g.reloadT = 1; frame(g, ['Digit1']); check(g.reloadT === 0, 'a swap cancels a reload');
  check(g.ammo === 17, `the stock gun kept its 17 rounds (${g.ammo})`);
  drop(r2); g.pitch = -1.2; frame(g, [takeKey()]); frame(g); check(c.slots[1] === r2.code, 'a second drop goes into slot 3');
  frame(g, ['Digit3']); check(c.drawn === 2 && heldItem(g)?.code === r2.code, 'key 3 draws the second found gun');
  g.wheel = 1; frame(g); check(c.drawn === 0, `the wheel cycles to the next gun (drawn ${c.drawn})`); g.wheel = 1; frame(g); check(c.drawn === 1, 'and on round to slot 2');
  drop(r3); g.pitch = -1.2; frame(g, [takeKey()]); frame(g);
  check(c.slots[0] === r3.code && c.slots[1] === r2.code, 'with both slots full, E swaps the drop for the drawn found gun');
  check(L.drops.length === 1 && L.drops[0].code === r1.code, 'the gun swapped out falls as a new drop');
  check(heldGun(g)!.mag === (r3 as GunItem).mag && g.weapon()!.mag === (r3 as GunItem).mag, 'g.weapon() and heldGun give the drawn found gun\'s numbers');
  frame(g, ['Digit1']); check(heldGun(g) === g.weapon() && g.weapon()!.name === 'Rifle', 'with key 1 drawn, the stock numbers come back');
}

// ---------------------------------------------------------------- 6. wrong hands, and found guns follow the player between bodies
{
  const { g, H, O } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9; frames(g, 2);
  const L = lootOf(g), c = carryOf(L, OFFLINE_PID), edge = find('edge', 'fitted'), rifle = find('rifle', 'issue');
  c.slots = [rifle.code, edge.code]; c.ammo = [24, (rifle as GunItem).mag, 0];
  check(!canHold('linesman', edge) && canHold('linesman', rifle), 'a Linesman can hold a rifle and not a Veyl Edge');
  frame(g, ['Digit3']); check(c.drawn === 0, 'a wrong-hands gun cannot be drawn');
  frame(g, ['Digit2']); check(c.drawn === 1, 'the right-hands gun can');
  const rig = g.spawn('rigger', H, x + 2, z); g.possess(rig, true); frame(g);
  check(c.slots[0] === rifle.code && c.slots[1] === edge.code, 'the found guns stay with the player in another body');
  check(heldItem(g) === null && c.drawn === 0, 'a body that cannot hold the drawn gun goes back to its own');
  const sol = g.spawn('patch', H, x + 4, z); g.possess(sol, true); frame(g); frame(g, ['Digit2']); check(c.drawn === 1 && heldItem(g)?.code === rifle.code, 'a Patch can draw the rifle the player carried over');
}

// ---------------------------------------------------------------- 7. the guns a dead player carried lie there for 90 s
{
  const { g, H, O } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); frames(g, 2);
  const L = lootOf(g), c = carryOf(L, OFFLINE_PID), a = find('rifle', 'prize'), b = find('long', 'oneoff');
  c.slots = [a.code, b.code]; c.drawn = 1; (g as any).safeT = 0; me.hp = 1; g.damage(me, 1e6, g.spawn('mulcher', O, x, z + 3));
  const big = L.drops.filter(d => d.big);
  check(big.length === 2 && big.every(d => d.t === LOOT.deathLife) && big.some(d => d.code === a.code) && big.some(d => d.code === b.code), `the dead body's two guns fall where it died, for ${LOOT.deathLife} s`);
  check(c.slots[0] === 0 && c.slots[1] === 0, 'the player carries nothing after dying');
  for (let i = 0; i < 20; i++) L.drops.push({ id: L.next++, code: a.code, x, z, t: 40, big: false, at: g.time + i });
  lootTick(g, 0); L.drops.push({ id: L.next++, code: a.code, x, z, t: 40, big: false, at: g.time + 99 });
  check(L.drops.filter(d => d.big).length === 2, 'they do not count toward the cap');
  lootTick(g, LOOT.deathLife - 1); check(L.drops.filter(d => d.big).length === 2, 'they are still there at 89 s'); lootTick(g, 1.01); check(L.drops.filter(d => d.big).length === 0, 'and gone at 90 s');
}

// ---------------------------------------------------------------- 8. each trick, in numbers
{
  const setup = () => { const { g, H, O } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9; frames(g, 2); return { g, H, O, x, z, me }; };
  const lost = (u: Unit, f: () => void) => { const h = u.hp + u.shield; f(); return h - (u.hp + u.shield); };
  { // pierce: the next body in line takes the trick's share
    const { g, O, x, z, me } = setup(), it = find('rifle', 'fitted', 'pierce'); arm(g, it);
    const a = g.spawn('mulcher', O, x, z + 10), b = g.spawn('mulcher', O, x, z + 14); statue(a); statue(b); a.pilot = b.pilot = 0;
    const lb0 = b.hp; const la = lost(a, () => g.damage(a, 100, me)); const lb = lb0 - b.hp;
    check(la > 0 && near(lb / la, strength(it, 'pierce')), `Pierce: the body behind took ${(lb / la * 100).toFixed(1)}% (trick ${strength(it, 'pierce') * 100}%)`);
  }
  { // blast: everything within 2.5 m takes the share
    const { g, O, x, z, me } = setup(), it = find('rifle', 'prize', 'blast'); arm(g, it);
    const a = g.spawn('mulcher', O, x, z + 10), b = g.spawn('mulcher', O, x + 1.5, z + 10), far = g.spawn('mulcher', O, x + 9, z + 10); for (const u of [a, b, far]) { statue(u); u.pilot = 0; }
    const b0 = b.hp, f0 = far.hp, la = lost(a, () => g.damage(a, 100, me));
    check(near((b0 - b.hp) / la, strength(it, 'blast')) && far.hp === f0, `Blast: a body 1.5 m away took ${((b0 - b.hp) / la * 100).toFixed(1)}% (trick ${strength(it, 'blast') * 100}%), one 9 m away nothing`);
  }
  { // arc: the nearest other enemy within 6 m takes the share
    const { g, O, x, z, me } = setup(), it = find('rifle', 'prize', 'arc'); arm(g, it);
    const a = g.spawn('mulcher', O, x, z + 10), b = g.spawn('mulcher', O, x + 4, z + 10); for (const u of [a, b]) { statue(u); u.pilot = 0; }
    const b0 = b.hp, la = lost(a, () => g.damage(a, 100, me));
    check(near((b0 - b.hp) / la, strength(it, 'arc')), `Arc: a body 4 m away took ${((b0 - b.hp) / la * 100).toFixed(1)}% (trick ${strength(it, 'arc') * 100}%)`);
  }
  { // leech: each hit heals the shooter by its share of the hit
    const { g, O, x, z, me } = setup(), it = find('rifle', 'fitted', 'leech'); arm(g, it);
    const a = g.spawn('mulcher', O, x, z + 10); statue(a); a.pilot = 0; me.hp = 50;
    g.damage(a, 100, me); check(near(me.hp - 50, 100 * strength(it, 'leech')), `Leech: a 100 hit healed ${(me.hp - 50).toFixed(2)} (trick ${strength(it, 'leech') * 100}%)`);
  }
  { // quick: a kill puts rounds back in the magazine
    const { g, O, x, z, me } = setup(), it = find('rifle', 'fitted', 'quick') as GunItem; arm(g, it); g.ammo = 1;
    const a = g.spawn('mulcher', O, x, z + 10); hold([a]); g.damage(a, 1e6, me);
    check(g.ammo === Math.min(it.mag, 1 + Math.ceil(it.mag * strength(it, 'quick'))), `Quick: a kill put the magazine at ${g.ammo} of ${it.mag} (trick ${strength(it, 'quick') * 100}%)`);
  }
  { // skip: a shot into the ground bounces on into a body for the share
    const { g, O, x, z, me } = setup(), it = find('rifle', 'fitted', 'skip'); arm(g, it);
    const a = g.spawn('mulcher', O, x, z + 12); statue(a); a.pilot = 0; const h0 = a.hp;
    const d = new THREE.Vector3(0, -.3, 1).normalize(); lootMiss(g, { x, y: 0, z: z + 7 }, d, 100, null);
    check(h0 - a.hp > 0, `Skip: a shot into the ground 5 m short bounced into the body for ${(h0 - a.hp).toFixed(1)} (trick ${strength(it, 'skip') * 100}% of 100, times the driven-body edge)`);
  }
  { // burn: the share is dealt over 3 s
    const { g, O, x, z, me } = setup(), it = find('rifle', 'fitted', 'burn'); arm(g, it);
    const a = g.spawn('mulcher', O, x, z + 10), b = g.spawn('mulcher', O, x + 30, z + 10); for (const u of [a, b]) { statue(u); u.pilot = 0; }
    const hit = lost(a, () => g.damage(a, 100, me)), h1 = a.hp; for (let t = 0; t < LOOT.burnT - .1; t += .1) { g.time += .1; lootTick(g, .1); } const part = h1 - a.hp; for (let t = 0; t < 1; t += .1) { g.time += .1; lootTick(g, .1); }
    const burned = h1 - a.hp, b0 = b.hp; g.damage(b, 100, me); const plain = b0 - b.hp;   // the same hit's own share, for the driven edge
    check(near(burned / plain, strength(it, 'burn'), .03) && part < burned, `Burn: ${burned.toFixed(1)} more over ${LOOT.burnT} s, ${(burned / plain * 100).toFixed(1)}% of the hit (trick ${strength(it, 'burn') * 100}%)`);
    check(hit > 0, 'the burn ticks through Game.damage like any hit');
  }
  { // shield cut: more to Veyl shields
    const { g, O, x, z, me } = setup(), it = find('rifle', 'fitted', 'shieldcut'); arm(g, it);
    clearMatch(); setMap(0); const [H2, O2] = setSides(0, 1); const g2 = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true); g2.noRender = true; g2.evq = []; g2.me = null; g2.phase = 'play'; for (const u of g2.units) u.pilot = 0; g2.human = g2.human.map((_, t) => t === H2); g2.lootSeed = 1;
    const [x2, z2] = open(g2); const m2 = g2.spawn('linesman', H2, x2, z2); g2.possess(m2, true); (g2 as any).safeT = 1e9; frames(g2, 2); arm(g2, it);
    const v = g2.spawn('cantor', O2, x2, z2 + 6), w = g2.spawn('cantor', O2, x2 + 6, z2 + 6); for (const u of [v, w]) { u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; u.cd = 99; u.hp = u.maxHp = 1e5; u.shield = 1e4; }
    const s0 = v.shield; g2.damage(v, 200, m2); const cut = s0 - v.shield; const c = carryOf(lootOf(g2), OFFLINE_PID); c.drawn = 0; const s1 = w.shield; g2.damage(w, 200, m2); const plain = s1 - w.shield;
    check(near(cut / plain, strength(it, 'shieldcut'), .03), `Shield Cut: ${(cut / plain).toFixed(2)}x to a Veyl shield (trick ${strength(it, 'shieldcut')}x)`);
    void g; void O; void x; void z; void me;
  }
  { // plate cut: more to armoured bodies
    const { g, O, x, z, me } = setup(), it = find('rifle', 'fitted', 'platecut'); arm(g, it);
    const armoured = (Object.keys(UNIT) as Kind[]).find(k => UNIT[k].team === 2 && ((UNIT[k] as any).armour || 0) > 0) || 'mulcher';
    const a = g.spawn(armoured, O, x, z + 10), b = g.spawn(armoured, O, x + 8, z + 10); for (const u of [a, b]) { statue(u); u.pilot = 0; }
    const la = lost(a, () => g.damage(a, 50, me)); carryOf(lootOf(g), OFFLINE_PID).drawn = 0; const lb = lost(b, () => g.damage(b, 50, me));
    check(near(la / lb, 1 + strength(it, 'platecut'), .03), `Plate Cut: ${(la / lb).toFixed(2)}x to an armoured ${UNIT[armoured].name} (trick +${strength(it, 'platecut') * 100}%)`);
  }
  { // paymaster: a kill banks ore
    const { g, H, O, x, z, me } = setup(), it = find('rifle', 'prize', 'paymaster'); arm(g, it);
    const a = g.spawn('mulcher', O, x, z + 10); hold([a]); const p0 = g.purse[H]; g.damage(a, 1e6, me);
    check(g.purse[H] - p0 === strength(it, 'paymaster'), `Paymaster: a kill banked ${g.purse[H] - p0} ore (trick ${strength(it, 'paymaster')})`);
  }
}

// ---------------------------------------------------------------- 9. the rack at the barracks
{
  const { g, H } = match(); const [bx, bz] = open(g), bk = g.addBuilding('bunkhouse', H, Math.round(bx), Math.round(bz), true);
  {
    const me = g.spawn('linesman', H, bk.pos.x, bk.pos.z); g.possess(me, true); (g as any).safeT = 1e9;
    // walk out from the wall until the rack is just in reach, and just out
    const place = (d: number) => { for (let r = 0; r < 60; r += .05) { me.pos.x = bk.pos.x + r; me.pos.z = bk.pos.z; if (g.distToBox(bk, me.pos.x, me.pos.z) >= d) return; } };
    place(LOOT.rackReach - .1); check(!!barracksAt(g, me), `${BLD.bunkhouse.name}: the rack is in reach ${LOOT.rackReach - .1} m from its wall`);
    place(LOOT.rackReach + .1); check(!barracksAt(g, me), `and out of reach at ${LOOT.rackReach + .1} m`);
    place(3); frames(g, 2); g.pitch = .5;
    const L = lootOf(g), c = carryOf(L, OFFLINE_PID), rack = L.rack = memoryRack(), a = find('rifle', 'prize'), b = find('pistol', 'tuned');
    c.slots = [a.code, b.code]; c.ammo = [24, 10, 10];
    frame(g, ['Digit4']); check(L.rackOpen, '4 (the rack key) at the barracks opens the rack');
    L.rackSel = 0; frame(g, [takeKey()]); check(rack.list().length === 1 && rack.list()[0].code === a.code && c.slots[0] === 0, 'the use key (F) on a carried gun puts it on the rack');
    L.rackSel = 2; frame(g, [takeKey()]); check(rack.list().length === 0 && c.slots[0] === a.code, 'the use key (F) on a racked gun takes it down into a free slot');
    L.rackSel = 0; frame(g, [takeKey()]); L.rackSel = 1; frame(g, [takeKey()]); check(rack.list().length === 2, 'both carried guns racked');
    const p0 = g.purse[H]; L.rackSel = 2; frame(g, ['Backspace']); check(rack.list().length === 2, 'one press of Backspace only arms the scrap');
    frame(g, ['Backspace']); check(rack.list().length === 1 && g.purse[H] - p0 === scrapPay(a.code), `the second scraps it and pays ${g.purse[H] - p0} ore (${GRADES[3].name}: dial ${LOOT.scrapOre[3]})`);
    place(LOOT.rackReach + 1); frame(g); check(!L.rackOpen, 'walking away from the barracks closes the rack');
  }
}

// ---------------------------------------------------------------- 10. the found gun's own damage and fire rate, through the real trigger
{
  const shoot = (it: Item | null, pulls = 0) => {
    const { g, H, O } = match(); const [x, z] = open(g); const me = g.spawn('linesman', H, x, z); g.possess(me, true); (g as any).safeT = 1e9; frames(g, 3);
    if (it) arm(g, it); const foe = g.spawn('warden', O, x, z + 12); statue(foe); foe.pilot = 0;
    const hits: number[] = [], real = g.damage.bind(g); (g as any).damage = (t: any, amt: number, from: any, crit = false) => { if (from === me && t === foe) hits.push(amt); return real(t, amt, from, crit); };
    const aimP = new THREE.Vector3(foe.pos.x, UNIT.warden.bodyY + foe.pos.y, foe.pos.z); let shots = 0, last = g.ammo;
    // two seconds at 60 frames a second with the trigger held, or one pull and a second to let a burst finish
    for (let i = 0; i < 120; i++) { g.lmb = pulls ? i === 0 : true; aimAt(g, aimP); hold([foe]); frame(g, [], 1 / 60); if (g.ammo < last) shots += last - g.ammo; last = g.ammo; if (g.reloadT > 0) break; } g.lmb = false;
    return { hits, shots, mul: 1 };
  };
  const stock = shoot(null), it = find('rifle', 'oneoff') as GunItem, found = shoot(it);
  const sDmg = stock.hits.length ? Math.max(...stock.hits.filter(h => h < 15)) : 0, fDmg = found.hits.length ? Math.max(...found.hits.filter(h => h < it.dmg * 1.5)) : 0;
  check(near(fDmg / sDmg, it.dmg / (STOCK.rifle as GunItem).dmg, .03), `a found rifle hits for its own damage: ${fDmg.toFixed(2)} against the stock ${sDmg.toFixed(2)} (gun ${it.dmg} vs ${(STOCK.rifle as GunItem).dmg})`);
  const fRate = found.shots, want = Math.min(it.mag, Math.ceil(2 / it.cd - 1e-9));
  check(Math.abs(fRate - want) <= 1, `and fires at its own rate: ${fRate} rounds in 2 s (cd ${it.cd} s: ${want} expected; the stock rifle fired ${stock.shots})`);
  const burst = find('burst', 'tuned') as GunItem, b = shoot(burst, 1);
  check(burst.burst === 3 && b.shots === 3, `the burst rifle fires ${burst.burst} rounds a pull (${b.shots} from one pull)`);
}

// ---------------------------------------------------------------- 11. rule 1: a match nobody plays in is the same as before
{
  const r = spawnSync('node', ['tools/run-ts.mjs', 'tools/review.ts', '{"home":0,"out":2,"map":1,"seed":2,"mins":4}'], { encoding: 'utf8' }), line = (r.stdout || '').trim();
  const sum = createHash('md5').update(line + '\n').digest('hex');
  check(sum === BOT_MD5, `a seeded bot-only match comes out exactly as before (md5 ${sum})`);
}
if (fails) { console.log(`${fails} failed`); process.exit(1); } else console.log('all drop checks passed');

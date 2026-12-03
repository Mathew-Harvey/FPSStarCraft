// The gun maker, the rack and the save layer (src/loot). Pure modules, so this runs headless and fast.
// Run: node tools/run-ts.mjs test/loot.ts
import { makeItem, itemCode, codeParts, isValidCode, rollDrop, dps, betterThan, describe, gradeOdds, dice, STOCK, GRADES, FAMILIES, FAMILY_SIDE, SIDE_FAMILIES, MAKERS, HOLDERS, TRICKS, ONEOFF_WORDS, ONEOFF_FIXED, type Item, type GunItem, type TuneItem, type DropCtx } from '../src/loot/items';
import { RACK, emptyRack, addItem, scrap, pickBring, addCounts, merge, validate, checksum, earned, gunId, ACHIEVEMENTS, type Rack } from '../src/loot/rack';
import { MemoryStore, BrowserStore, SteamStore, RackSave, pickStore, type KV } from '../src/loot/save';
import { FileStore } from '../src/loot/filestore';

/** Fingerprint of the first 2,000 test items (see below). */
/** Re-pinned on purpose in stage 2, before any gun was ever saved: Leech heals per hit now and a Tuning or Graft's weak point starts at x2. */
// Stage 5 made Tunings and Grafts real items (src/sides/), so the side items of the old codes now come out with new numbers on purpose: the
// whole fingerprint was re-pinned then. Ironhold guns did not change, and IRON_FINGERPRINT holds them to that.
const FINGERPRINT = 'd9181919', IRON_FINGERPRINT = 'a6a3415f';
/** The nine families the codes had before stage 5, in their old order: the same dice give the same codes as before. */
const OLD_FAMILIES = FAMILIES.slice(0, 9);
const fails: string[] = [];
const check = (ok: boolean, what: string) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fails.push(what); };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------- codes
{
  const d = dice(99); let ok = 0, rt = 0; const codes: number[] = [];
  for (let i = 0; i < 5000; i++) codes.push(itemCode({ family: OLD_FAMILIES[d.int(OLD_FAMILIES.length)], grade: GRADES[d.int(5)].id, seed: d.next() }));
  for (const c of codes) { if (same(makeItem(c), makeItem(c))) ok++; const p = codeParts(c); if (itemCode({ family: p.family, grade: p.grade!, seed: p.seed }) === c && isValidCode(c)) rt++; }
  check(ok === 5000, `same code makes the same item (${ok} of 5000 deep equal)`);
  check(rt === 5000, `codes round-trip through codeParts and itemCode (${rt} of 5000)`);
  // A fingerprint of 2,000 made items: if this changes, old saved guns would come out different. Only change it on purpose (new format version).
  let h = 0; for (let i = 0; i < 2000; i++) { const s = JSON.stringify(makeItem(codes[i])); for (let j = 0; j < s.length; j++) h = (Math.imul(h, 31) + s.charCodeAt(j)) >>> 0; }
  console.log(`  fingerprint of 2,000 items: ${h.toString(16)}`);
  check(h.toString(16) === FINGERPRINT, `made items match the pinned fingerprint (${FINGERPRINT}): old guns do not re-roll`);
  let hi = 0, ni = 0; for (let i = 0; i < 2000; i++) { const it = makeItem(codes[i]); if (it.side !== 0) continue; ni++; const s = JSON.stringify(it); for (let j = 0; j < s.length; j++) hi = (Math.imul(hi, 31) + s.charCodeAt(j)) >>> 0; }
  check(hi.toString(16) === IRON_FINGERPRINT, `the ${ni} Ironhold guns among them are exactly as they were before stage 5 (${hi.toString(16)})`);
  check(codes.slice(0, 2000).every(c => { const it = makeItem(c), p = codeParts(c); return it.family === p.family && it.grade === p.grade; }), 'every old Tuning and Graft code still makes an item of its own family and grade');
  const bad = [0, -1, 1.5, NaN, Infinity, 2 ** 32, '268435456', null, undefined, {}, 0x20000000, 0x10000000 | 5 << 21, 0x10000000 | 15 << 24, 0x10000000 | 1 << 18];
  check(bad.every(c => !isValidCode(c)), 'invalid codes are rejected (0, negatives, fractions, too big, strings, version 2, grade 5, family 15, spare bits set)');
  check(isValidCode(0x10000000) && isValidCode(0x10000000 | 14 << 24 | 4 << 21 | 0x3ffff), 'the lowest and highest valid codes are accepted');
  let threw = false; try { makeItem(0); } catch { threw = true; } check(threw, 'makeItem refuses an invalid code');
}

// ---------------------------------------------------------------- bands and makers
{
  const N = 20000; let allIn = true, allTen = true; const worst: string[] = [];
  const sums: Record<string, { n: number; dmg: number; cd: number; mag: number }[]> = {};
  for (const f of FAMILIES) {
    sums[f] = [0, 1, 2].map(() => ({ n: 0, dmg: 0, cd: 0, mag: 0 }));
    for (const g of GRADES) {
      let lo = 999, hi = -999, out = 0;
      for (let s = 0; s < N; s++) {
        const it = makeItem(itemCode({ family: f, grade: g.id, seed: s })), b = betterThan(it);
        lo = Math.min(lo, b); hi = Math.max(hi, b); if (b < g.band[0] || b > g.band[1]) out++; if (b < 10) allTen = false;
        if (it.tricks.length !== g.tricks || (g.id === 'oneoff' && it.tricks[0].id === it.tricks[1].id)) out++;
        const m = MAKERS[it.side].indexOf(it.maker), S = sums[f][m]; S.n++;
        if (it.kind === 'gun') { S.dmg += it.dmg; S.cd += it.cd; S.mag += it.mag; } else { S.dmg += it.dmgK; S.cd += 1 / it.rate; S.mag += it.pool + it.reach; }
      }
      if (out) { allIn = false; worst.push(`${f} ${g.id}: ${out} out`); }
      console.log(`  ${f.padEnd(7)} ${g.name.padEnd(7)} band ${g.band[0]}-${g.band[1]}%: rolled ${lo.toFixed(2)} to ${hi.toFixed(2)}%`);
    }
  }
  check(allIn, `every family and grade: ${N.toLocaleString()} guns each land inside the grade's band by dps(), with the right number of tricks${worst.length ? ' (' + worst.join(', ') + ')' : ''}`);
  check(allTen, 'every rolled gun beats its stock gun by at least 10%');
  for (const f of FAMILIES) {
    const a = sums[f].map(s => ({ dmg: s.dmg / s.n, cd: s.cd / s.n, mag: s.mag / s.n }));
    if (FAMILY_SIDE[f] === 0) {
      check(a[0].dmg > a[1].dmg && a[0].dmg > a[2].dmg && a[1].cd < a[0].cd && a[1].cd < a[2].cd && a[2].mag > a[0].mag && a[2].mag > a[1].mag,
        `${f}: Harrow hits hardest (${a.map(x => x.dmg.toFixed(2)).join('/')}), Tally fires fastest (cd ${a.map(x => x.cd.toFixed(3)).join('/')}), Deepwell holds most (mag ${a.map(x => x.mag.toFixed(1)).join('/')})`);
    } else {
      check(a[0].dmg > a[1].dmg && a[0].dmg > a[2].dmg && a[1].cd < a[0].cd && a[1].cd < a[2].cd && a[2].mag > a[0].mag && a[2].mag > a[1].mag,
        `${f}: ${MAKERS[FAMILY_SIDE[f]][0]} hits hardest (x${a.map(x => x.dmg.toFixed(3)).join('/')}), ${MAKERS[FAMILY_SIDE[f]][1]} is fastest, ${MAKERS[FAMILY_SIDE[f]][2]} holds the most and reaches furthest`);
    }
  }
  check(FAMILIES.every(f => Math.abs(betterThan(STOCK[f])) < 1e-9 && STOCK[f].grade === 'stock'), 'every stock gun is a grade-stock Item with dps exactly its own baseline');
  check(Math.abs(dps(STOCK.rifle) - 168 / 4.38) < 1e-9 && Math.abs(dps(STOCK.scatter) - 324 / 6.78) < 1e-9, `dps of stock Rifle ${dps(STOCK.rifle).toFixed(2)}, Scattergun ${dps(STOCK.scatter).toFixed(2)}, Long Rifle ${dps(STOCK.long).toFixed(2)}, Rivet Pistol ${dps(STOCK.pistol).toFixed(2)}`);
  const names = [0, 1, 2].map(side => { const set = new Set<string>(); for (const f of SIDE_FAMILIES[side]) for (let s = 0; s < 4000; s++) set.add(makeItem(itemCode({ family: f, grade: 'oneoff', seed: s })).name); return set.size; });
  check(names.every(n => n >= 60), `60+ distinct One-off names per side (Ironhold ${names[0]}, Veyl ${names[1]}, Gloam ${names[2]}; lists allow ${ONEOFF_WORDS.map((w, i) => w[0].length * w[1].length + ONEOFF_FIXED[i].length).join('/')})`);
  const bt = makeItem(itemCode({ family: 'burst', grade: 'tuned', seed: 5 })) as GunItem;
  check(bt.burst === 3 && bt.mag % 3 === 0, `burst rifles fire 3 a pull with a magazine a multiple of 3 (${bt.name}: ${bt.mag})`);
  check(Object.keys(HOLDERS).length === FAMILIES.length && ['linesman', 'breacher', 'longshot', 'patch', 'sapper'].every(k => HOLDERS.rifle.includes(k) && HOLDERS.pistol.includes(k)), 'HOLDERS lists every family; the five Ironhold foot bodies hold every Ironhold gun');
  let tricksOk = true; for (const f of FAMILIES) for (const g of GRADES) for (let s = 0; s < 300; s++) for (const t of makeItem(itemCode({ family: f, grade: g.id, seed: s })).tricks) if (!TRICKS[t.id].grades.includes(g.id) || TRICKS[t.id].notFor.includes(f)) tricksOk = false;
  check(tricksOk, 'tricks only roll on the grades and families allowed for them');
  const c = describe(makeItem(itemCode({ family: 'rifle', grade: 'prize', seed: 3 })));
  const dl = c.stats.find(s => s.key === 'dps')!, cdl = c.stats.find(s => s.key === 'cd')!;
  check(dl.delta > 0 && dl.good && (cdl.delta === 0 || cdl.good === cdl.delta < 0) && c.tricks.length === 1, `describe gives deltas with good flags and trick lines (${c.title}: dps ${dl.value} ${dl.deltaText}, cd ${cdl.value} ${cdl.deltaText})`);
  // a change that rounds to nothing on the card (Fire rate 600 rpm against 600.3) shows no arrow: delta 0, no text
  let zeroShown = 0, lines = 0; for (const f of FAMILIES) for (const g of GRADES) for (let s = 0; s < 60; s++) for (const st of describe(makeItem(itemCode({ family: f, grade: g.id, seed: s }))).stats) { lines++; if (st.delta !== 0 && !/[1-9]/.test(st.deltaText)) zeroShown++; }
  check(zeroShown === 0, `no card line shows a change of zero with an arrow (${zeroShown} of ${lines} lines)`);
  const ct = describe(makeItem(itemCode({ family: 'edge', grade: 'fitted', seed: 3 })));
  check(ct.kind === 'Tuning' && ct.stats.some(s => s.key === 'win') && ct.stats.some(s => s.key === 'mag') && describe(makeItem(itemCode({ family: 'fang', grade: 'issue', seed: 1 }))).kind === 'Graft', 'Veyl drops are Tunings, Gloam drops are Grafts, with their own lines (timing window, resonance)');
}

// ---------------------------------------------------------------- drops
const ctx = (o: Partial<DropCtx> = {}): DropCtx => ({ matchSeed: 1234, victimId: 77, killCount: 3, victimCost: 100, minute: 8, weak: false, streak: 0, side: 0, dropEvery: 1, ...o });
const rates = (base: Partial<DropCtx>, n = 100000) => {
  const g = [0, 0, 0, 0, 0]; let none = 0;
  for (let i = 0; i < n; i++) { const c = rollDrop(ctx({ ...base, victimId: i, killCount: i * 7 + 1 })); if (!c) { none++; continue; } g[GRADES.findIndex(x => x.id === codeParts(c).grade)]++; }
  return { g: g.map(x => x / (n - none)), none: none / n };
};
const pctRow = (r: number[]) => r.map((x, i) => `${GRADES[i].name} ${(x * 100).toFixed(2)}%`).join(', ');
{
  check(rollDrop(ctx()) === rollDrop(ctx()) && rollDrop(ctx({ side: 1 })) === rollDrop(ctx({ side: 1 })), 'rollDrop gives the same code for the same inputs');
  let diff = 0; for (let k = 0; k < 1000; k++) if (rollDrop(ctx({ killCount: k })) !== rollDrop(ctx({ killCount: k + 1 }))) diff++;
  check(diff >= 995, `changing killCount changes the drop (${diff} of 1000)`);
  let all = true, valid = true, sideOk = true;
  for (let i = 0; i < 20000; i++) { const side = (i % 3) as 0 | 1 | 2, c = rollDrop(ctx({ victimId: i, side })); if (!c) all = false; else { if (!isValidCode(c)) valid = false; if (FAMILY_SIDE[codeParts(c).family] !== side) sideOk = false; } }
  check(all, 'dropEvery 1: every one of 20,000 kills drops');
  check(valid && sideOk, "every dropped code is valid and of the killer's side's families");
  const r3 = rates({ dropEvery: 3 }, 30000);
  check(Math.abs(r3.none - 2 / 3) < .02 && r3.g[0] === 0, `dropEvery 3: ${((1 - r3.none) * 100).toFixed(1)}% of kills drop, odds one grade up (no Issue): ${pctRow(r3.g)}`);
  const low = rates({ victimCost: 45, minute: 2, weak: false, streak: 0 }), high = rates({ victimCost: 400, minute: 20, weak: true, streak: 8 });
  console.log(`  low-cost early kill (45 ore, minute 2):               ${pctRow(low.g)}`);
  console.log(`  high-cost late weak point streak (400 ore, min 20, streak 8): ${pctRow(high.g)}`);
  const mean = (r: number[]) => r.reduce((a, x, i) => a + x * i, 0);
  check(mean(high.g) > mean(low.g) + .5 && high.g[4] > low.g[4] * 4 && high.g[3] > low.g[3], `the better kill moves the odds up (mean grade ${mean(low.g).toFixed(2)} -> ${mean(high.g).toFixed(2)})`);
  check(low.g[4] < .01 && high.g[4] < .08, `gold is rare: One-off ${(low.g[4] * 100).toFixed(2)}% of drops for the cheap early kill, ${(high.g[4] * 100).toFixed(2)}% for the best kill`);
  const o = gradeOdds({ victimCost: 45, minute: 2, weak: false, streak: 0 });
  check(GRADES.every((_, i) => Math.abs(o[i] - low.g[i]) < .006), 'rolled rates match gradeOdds');
}

// ---------------------------------------------------------------- rack
const code = (grade: 'issue' | 'tuned' | 'fitted' | 'prize' | 'oneoff', seed: number) => itemCode({ family: 'rifle', grade, seed });
const fill = (r: Rack, n: number, grade: Parameters<typeof code>[0] = 'issue', pre = 'g', t0 = 1000) => { for (let i = 0; i < n; i++) { const x = addItem(r, { code: code(grade, i), id: `${pre}${i}`, at: t0 + i }); if (x.ok) r = x.rack; } return r; };
{
  let r = emptyRack(1);
  const a = addItem(r, { code: code('oneoff', 1), id: 'a', at: 10, from: 'Ridge, match 4' }); check(a.ok && a.rack.items.length === 1 && a.rack.counts.gold === 1 && a.rack.counts.bestGrade === 4 && r.items.length === 0, 'addItem racks a gun, counts it, and leaves the old rack alone');
  r = a.rack;
  check(!addItem(r, { code: code('issue', 2), id: 'a', at: 11 }).ok && (addItem(r, { code: 0, id: 'z', at: 1 }) as any).why === 'invalid code', 'addItem refuses a repeated id and a bad code, saying why');
  r = fill(r, 30); check(r.items.length === RACK.cap && r.counts.peak === RACK.cap, `the rack holds ${RACK.cap} and no more`);
  const full = addItem(r, { code: code('issue', 99), id: 'x', at: 99 }); check(!full.ok && (full as any).why === 'rack full', 'a full rack refuses a gun: "rack full"');
  const b = pickBring(r, ['a', 'g1']); check(b.ok && same(b.rack.bring, ['a', 'g1']), 'pickBring picks two');
  check(!pickBring(r, ['a', 'g1', 'g2']).ok && !pickBring(r, ['nope']).ok, 'pickBring refuses three, and ids not on the rack');
  r = b.rack; const s = scrap(r, 'a'); check(s.ok && !s.rack.items.some(i => i.id === 'a') && same(s.rack.bring, ['g1']) && s.rack.counts.scrapped === 1, 'scrap takes the gun off the rack and the bring list');
  check(!scrap(r, 'nope').ok, 'scrap refuses an id not on the rack');
  check(addCounts(r, { kills: 5, weakKills: -3, bestGrade: 1 }).counts.kills === r.counts.kills + 5 && addCounts(r, { weakKills: -3 }).counts.weakKills === 0 && addCounts(r, { bestGrade: 1 }).counts.bestGrade === 4, 'addCounts adds, ignores negatives, and never lowers bestGrade');
  check(gunId(123, 5000, 1) === gunId(123, 5000, 1) && gunId(123, 5000, 1) !== gunId(123, 5000, 2), 'gunId is the same for the same inputs, different with a different salt');

  // merge
  const A = fill(emptyRack(), 5, 'issue', 'a', 100), B = fill(emptyRack(), 4, 'tuned', 'b', 200);
  const m1 = merge(A, B); check(m1.rack.items.length === 9 && !m1.pushed.length && m1.rack.counts.racked === 5, 'merge, disjoint: union of both, counts take the larger per field');
  let A2 = A; A2 = { ...A2, items: A2.items.map(i => i.id === 'a1' ? { ...i, code: code('prize', 50), at: 999 } : i), t: 50 }; const B2 = pickBring(fill(emptyRack(), 3, 'issue', 'a', 100), ['a0', 'a2'], 900).rack;
  const m2 = merge(A2, B2); const a1 = m2.rack.items.find(i => i.id === 'a1')!;
  check(m2.rack.items.length === 5 && a1.at === 999 && same(m2.rack.bring, ['a0', 'a2']), 'merge, overlapping: one gun per id, the newer `at` wins; bring comes from the newer copy');
  const B3 = pickBring(B2, ['a0', 'a2'], 900).rack; const A3 = scrap(A, 'a2', 50).rack; const m3 = merge(A3, B3);
  check(m3.rack.bring.every(id => m3.rack.items.some(i => i.id === id)), 'merge: bring keeps only ids that exist');
  const C = fill(emptyRack(), 20, 'issue', 'c', 100), D = fill(fill(emptyRack(), 6, 'oneoff', 'd', 500), 6, 'tuned', 'e', 600);
  const m4 = merge(C, D);
  check(m4.rack.items.length === RACK.cap && m4.pushed.length === 8 && m4.pushed.every(p => codeParts(p.code).grade === 'issue') && m4.rack.items.filter(i => codeParts(i.code).grade === 'oneoff').length === 6,
    `merge, overflow: keeps the ${RACK.cap} higher grades, reports the ${m4.pushed.length} pushed out (all Issue)`);
  check(same(merge(A, B).rack.items.map(i => i.id).sort(), merge(B, A).rack.items.map(i => i.id).sort()), 'merge is the same either way round');

  // validate
  const good = JSON.stringify(m1.rack); const v1 = validate(good);
  check(v1.ok && v1.sumOk && same(v1.rack, m1.rack), 'validate reads a good save back exactly');
  const d = dice(7); let threw = 0, okRack = 0;
  const junk: unknown[] = [null, undefined, 0, 'x', '{', '[]', [], true, { v: 'one' }, { items: 'no' }, { items: [null, 3, { code: 'a' }, { code: code('issue', 1) }, { code: code('issue', 1), id: 5 }] }, good.slice(0, good.length / 2), good.slice(0, 40)];
  for (let i = 0; i < 2000; i++) { const o: any = {}; for (let k = 0; k < 6; k++) o[['v', 't', 'items', 'bring', 'counts', 'ach', 'sum'][d.int(7)]] = [d.u(), -d.next(), 'str', null, [d.next(), { code: d.next(), id: 'q' + d.int(9), at: -1 }], { racked: 'x', kills: d.u() * 1e12, bestGrade: 99 }, NaN, {}][d.int(8)]; junk.push(o, JSON.stringify(o)); }
  for (const j of junk) { try { const v = validate(j); if (Array.isArray(v.rack.items) && v.rack.items.length <= RACK.cap && v.rack.items.every(i => isValidCode(i.code)) && v.rack.counts.kills <= RACK.countMax && v.rack.counts.bestGrade <= 4 && v.rack.counts.racked >= 0) okRack++; } catch { threw++; } }
  check(threw === 0 && okRack === junk.length, `validate never throws on ${junk.length} junk inputs (random objects, truncated JSON, wrong types) and always returns a clean rack`);
  const tampered = JSON.parse(good); tampered.counts.kills = 999; const vt = validate(tampered);
  check(!vt.sumOk && !vt.ok && vt.notes.some(n => /checksum/.test(n)), 'a changed save fails its checksum');
  const newer = { ...JSON.parse(good), v: 7, extra: 'future field' }; const vn = validate(JSON.stringify(newer));
  check(vn.readOnly && same(JSON.parse(vn.raw as string), newer), 'a save from a newer format is kept untouched and reported read-only');
  check(checksum(m1.rack) === m1.rack.sum, 'checksum matches the sealed sum');

  // achievements
  check(ACHIEVEMENTS.length === 12 && new Set(ACHIEVEMENTS.map(a => a.id)).size === 12 && ACHIEVEMENTS.every(a => /^[A-Z0-9_]+$/.test(a.id) && a.name && a.text), '12 achievements with UPPER_SNAKE ids, names and text');
  check(earned(emptyRack().counts).length === 0 && same(earned(a.rack.counts), ['FIRST_RACK', 'FIRST_PRIZE', 'FIRST_GOLD']) && earned({ ...m4.rack.counts, peak: 24, weakKills: 100 }).includes('RACK_FULL'), `earned() reads the counts (first gun: ${earned(a.rack.counts).join(', ')})`);
}

// ---------------------------------------------------------------- save
class FakeLS implements KV { m = new Map<string, string>(); throwSet = false; getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; } setItem(k: string, v: string) { if (this.throwSet) throw new Error('QuotaExceededError'); this.m.set(k, v); } }
function fakeBridge(on = true) {
  const files = new Map<string, string>(), b = {
    files, unlocked: [] as string[], vals: new Map<string, number>(), stored: 0, failWrites: 0,
    cloud: { isEnabled: () => on, readFile: (n: string) => files.has(n) ? files.get(n)! : null, writeFile: async (n: string, t: string) => { if (b.failWrites > 0) { b.failWrites--; throw new Error('cloud write failed'); } files.set(n, t); } },
    achievements: { activate: (id: string) => { b.unlocked.push(id); } },
    stats: { setInt: (n: string, v: number) => { b.vals.set(n, v); }, store: () => { b.stored++; } },
  }; return b;
}
async function saves() {
  // Memory round trip
  const mem = new MemoryStore(); let s = new RackSave({ store: mem, now: () => 5000 }); await s.load();
  s.change(r => addItem(r, { code: code('oneoff', 3), id: 'one', at: 5000 })); s.change(r => addCounts(r, { kills: 3, weakKills: 1 }));
  await s.flush(); const s2 = new RackSave({ store: mem }); await s2.load();
  check(same(s2.rack, s.rack) && s2.rack.items[0].id === 'one' && s2.rack.counts.kills === 3, 'save: round trip through MemoryStore');
  check(same(mem.unlocked, ['FIRST_RACK', 'FIRST_PRIZE', 'FIRST_GOLD']), `achievements fire through the store (${mem.unlocked.join(', ')})`);
  await s.flush(); s.change(r => addCounts(r, { kills: 1 })); await s.flush();
  const s3 = new RackSave({ store: mem }); await s3.load(); await s3.flush();
  check(mem.unlocked.length === 3, 'each achievement fires once (again after a reload)');
  check(mem.stats.get('HAND_KILLS') === 4 && mem.stats.get('ONEOFFS_RACKED') === 1, 'stats go to the store when counts change');

  // checksum mismatch -> backup
  const before = mem.data.get('rack')!; s.change(r => addCounts(r, { matches: 1 })); await s.flush();
  check(mem.data.get('rack.bak') === before, 'a save keeps the last good copy under the backup key');
  mem.data.set('rack', mem.data.get('rack')!.replace('"matches":1', '"matches":9')); mem.data.set('rack.next', '{"trunc');
  const s4 = new RackSave({ store: mem }); await s4.load();
  check(s4.rack.counts.matches === 0 && s4.rack.items.length === 1 && s4.notes.some(n => /backup/.test(n)), `checksum mismatch falls back to the backup (${s4.notes.join('; ')})`);

  // newer format: read-only, never written
  const fut = new MemoryStore(); const futText = JSON.stringify({ v: 9, items: [{ code: 1, id: 'x' }] }); fut.data.set('rack', futText);
  const s5 = new RackSave({ store: fut }); await s5.load(); const ch = s5.change(r => addCounts(r, { kills: 1 })); await s5.flush();
  check(s5.readOnly && !ch.ok && fut.data.get('rack') === futText && !fut.data.has('rack.next'), 'a newer-format rack loads read-only, refuses changes, and is never written over');

  // BrowserStore with a fake localStorage, and with storage blocked
  const ls = new FakeLS(), bs = new BrowserStore(ls); const b1 = new RackSave({ store: bs }); await b1.load(); b1.change(r => addItem(r, { code: code('tuned', 4), id: 't', at: 1 })); await b1.flush();
  const b2 = new RackSave({ store: new BrowserStore(ls) }); await b2.load();
  check(b2.rack.items[0]?.id === 't' && ls.m.has('oreElse.rack') && bs.persistent, 'BrowserStore round trip through a fake localStorage');
  const blocked = new BrowserStore(null); const bb = new RackSave({ store: blocked }); await bb.load(); bb.change(r => addItem(r, { code: code('tuned', 4), id: 't', at: 1 })); const okb = await bb.flush(); const bb2 = new RackSave({ store: blocked }); await bb2.load();
  check(!blocked.persistent && !!blocked.note && okb && bb2.rack.items.length === 1, `BrowserStore with storage blocked keeps memory only and says so ("${blocked.note}")`);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } }); const bt = new BrowserStore(); delete (globalThis as any).localStorage;
  ls.throwSet = true; const full = new BrowserStore(ls); await full.write('k', 'v'); check(!full.persistent && (await full.read('k')) === 'v' && !bt.persistent, 'BrowserStore survives a throwing setItem (quota) and a throwing localStorage getter');
  ls.throwSet = false;

  // SteamStore with a fake bridge
  const br = fakeBridge(true), st = new SteamStore(br as any); const local = new BrowserStore(new FakeLS());
  check(await st.ready(), 'SteamStore is ready when the cloud is on');
  const sv = new RackSave({ store: st, local }); await sv.load(); sv.change(r => addItem(r, { code: code('prize', 8), id: 'p', at: 10 })); await sv.flush();
  check(br.files.has('rack.json') && br.files.has('rack.next.json') && (await local.read('rack')) === br.files.get('rack.json'), 'SteamStore writes rack.json to the cloud, and the browser copy is written too');
  check(same(br.unlocked, ['FIRST_RACK', 'FIRST_PRIZE']) && br.vals.get('GUNS_RACKED') === 1 && br.stored > 0, `achievements and stats go through the bridge (${br.unlocked.join(', ')})`);
  br.failWrites = 1; sv.change(r => addItem(r, { code: code('issue', 9), id: 'i', at: 20 })); const first = await sv.flush();
  const cloudNow = validate(br.files.get('rack.json')!);
  check(!first && sv.dirty && cloudNow.sumOk && cloudNow.rack.items.length === 1, 'a cloud write that throws leaves the old cloud copy whole and the rack unsaved in memory');
  const second = await sv.flush(); check(second && validate(br.files.get('rack.json')!).rack.items.length === 2, 'the next flush saves it');
  // Steam copy and browser copy differ (played offline on this machine): load merges both
  const offline = new RackSave({ store: local }); await offline.load(); offline.change(r => addItem(r, { code: code('oneoff', 11), id: 'off', at: 30 }, 30)); await offline.flush();
  const both = new RackSave({ store: new SteamStore(br as any), local }); await both.load();
  check(both.rack.items.length === 3 && both.rack.items.some(i => i.id === 'off'), 'Steam and browser copies are merged on load');
  await both.flush(); check(validate(br.files.get('rack.json')!).rack.items.length === 3, 'and the merged rack is saved back to Steam');
  const off = fakeBridge(false); check(!(await new SteamStore(off as any).ready()), 'SteamStore is not ready when the cloud is off');
  (globalThis as any).oreSteam = off; const p1 = await pickStore(); (globalThis as any).oreSteam = fakeBridge(true); const p2 = await pickStore(); delete (globalThis as any).oreSteam; const p3 = await pickStore();
  check(p1.name !== 'steam' && p2.name === 'steam' && p3.name === 'memory', `pickStore: cloud off -> ${p1.name}, cloud on -> ${p2.name}, no bridge and no localStorage -> ${p3.name}`);

  // debounced save
  const dm = new MemoryStore(), ds = new RackSave({ store: dm, delay: 30 }); await ds.load(); ds.change(r => addCounts(r, { kills: 1 })); ds.change(r => addCounts(r, { kills: 1 }));
  check(!dm.data.has('rack'), 'a change is not written at once');
  await new Promise(r => setTimeout(r, 120)); check(validate(dm.data.get('rack')!).rack.counts.kills === 2, 'changes are saved together after the delay');

  // FileStore (server)
  const os = await import('node:os'), fsp = await import('node:fs/promises'), dir = await fsp.mkdtemp(os.tmpdir() + '/loot-');
  const fsS = new FileStore(dir), fr = new RackSave({ store: fsS, key: 'rack:Some Name/../x' }); await fr.load(); fr.change(r => addItem(r, { code: code('fitted', 2), id: 'f', at: 1 })); await fr.flush(); fr.change(r => addCounts(r, { kills: 1 })); await fr.flush();
  const fr2 = new RackSave({ store: new FileStore(dir), key: 'rack:Some Name/../x' }); await fr2.load(); const files = await fsp.readdir(dir);
  check(fr2.rack.items[0]?.id === 'f' && files.every(f => !f.includes('/') && !f.endsWith('.tmp')) && files.length === 3, `FileStore round trip, one safe file per key (${files.join(', ')})`);
  await fsp.rm(dir, { recursive: true, force: true });
}

// ---------------------------------------------------------------- for the lead
function samples() {
  console.log('\n  Sample rifles, 3 per grade (dps vs stock 38.36):');
  console.log('  grade    name                                  maker     better  dmg    cd     mag  reload  crit  reach    kick    tricks');
  for (const g of GRADES) for (const seed of [11, 222, 3333]) {
    const it = makeItem(itemCode({ family: 'rifle', grade: g.id, seed })) as GunItem;
    console.log(`  ${g.name.padEnd(8)} ${it.name.padEnd(37)} ${it.maker.padEnd(9)} ${(it.better.toFixed(1) + '%').padStart(6)}  ${it.dmg.toFixed(2).padStart(5)}  ${it.cd.toFixed(3)}  ${String(it.mag).padStart(3)}  ${it.reload.toFixed(2).padStart(5)}   ${it.crit.toFixed(2)}  ${(it.reach[0] + '/' + it.reach[1]).padEnd(7)}  ${(it.kick * 1000).toFixed(1).padStart(4)}    ${it.tricks.map(t => t.text).join(' | ')}`);
  }
  console.log('\n  Drop grade rates by minute (Ironhold killer, 120-ore victim, body shot, no streak, dropEvery 1), 100,000 drops each:');
  for (const minute of [2, 10, 20]) console.log(`  minute ${String(minute).padStart(2)}: ${pctRow(rates({ minute, victimCost: 120 }).g)}`);
  for (const minute of [2, 10, 20]) console.log(`  minute ${String(minute).padStart(2)}, weak point, streak 5: ${pctRow(rates({ minute, victimCost: 120, weak: true, streak: 5 }).g)}`);
  const v = makeItem(itemCode({ family: 'edge', grade: 'oneoff', seed: 1 })) as TuneItem, q = makeItem(itemCode({ family: 'quill', grade: 'prize', seed: 2 })) as TuneItem;
  console.log(`\n  Veyl: ${v.name} (${v.maker}): hit x${v.dmgK} rate x${v.rate} = +${v.better}%; ${v.tricks.map(t => t.text).join(' | ')}`);
  console.log(`  Gloam: ${q.name}: hit x${q.dmgK} rate x${q.rate} = +${q.better}%; ${q.tricks.map(t => t.text).join(' | ')}`);
}

await saves();
samples();
console.log(fails.length ? `\n${fails.length} FAILED` : '\nall loot checks passed');
process.exit(fails.length ? 1 : 0);

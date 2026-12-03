// The found Ironhold guns' art (stage 6), headless: every family, maker and grade builds from its code with its named parts, every family
// and maker pair has a shape of its own, the same code builds the same gun, every family has its own entry (and its own function) in each
// table of moves, rounds, flashes, cases, landings and sounds, every reload's stages add up to the gun's reload time (maker and tricks
// included), and a seeded bot-only match builds none of it and comes out exactly as before (rule 1).
// Run: node tools/run-ts.mjs test/gunart.ts
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, setMap, setSides } from '../src/data';
import { clearMatch } from '../src/core/sides';
import { makeItem, GRADES, type GunItem } from '../src/loot/items';
import { gunRecipe, buildRecipe, signature, FAMILY_PARTS, IRON_FAMS, MAKER_IDS, IRON_W, ironW, styleOfW, gunIcon, type IronFam } from '../src/loot/gunkit';
import { ANIM, RELOAD, reloadPlan, stageAt, SHELL_SHARE } from '../src/loot/gunanim';
import { PROJ, FLASH, CASES, IMPACT, TRICK_FX, DRIVEN_KINDS, DRIVEN_TABLES, fxMade } from '../src/loot/gunfx';
import { IRON_SOUND } from '../src/loot/gunsound';
import { BUILT } from '../src/loot/gunmesh';
import { gunViewState } from '../src/loot/gunview';
initHeadless();
/** The bot-only match's result line, as an MD5 (the same match and number as test/gunplay.ts section 5). */
const BOT_MD5 = '9a8eec0c25fabce9e6802dd8ebd8d007';
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
const FAM_I: Record<IronFam, number> = { rifle: 0, burst: 1, scatter: 2, long: 3, pistol: 4 };
const code = (f: number, g: number, seed: number) => ((1 << 28) | (f << 24) | (g << 21) | seed) >>> 0;
/** The first code of each family, maker and grade (seed 1 up). */
const CODES: Record<string, number[]> = {};
for (const fam of IRON_FAMS) for (let g = 0; g < 5; g++) for (let s = 1; s < 600; s++) { const c = code(FAM_I[fam], g, s), it = makeItem(c) as GunItem, k = `${fam}|${it.maker}|${g}`; (CODES[k] ||= []).length < 6 && CODES[k].push(c); }

// ---------------------------------------------------------------- 1. every family, maker and grade builds, with its parts
{
  let built = 0, missing: string[] = [];
  for (const fam of IRON_FAMS) for (const mk of ['Harrow', 'Tally', 'Deepwell']) for (let g = 0; g < 5; g++) {
    const list = CODES[`${fam}|${mk}|${g}`] || []; if (!list.length) { missing.push(`${fam} ${mk} ${GRADES[g].name}: no code`); continue; }
    for (const c of list) { const r = gunRecipe(c); built++;
      for (const any of FAMILY_PARTS[fam]) if (!r.parts.some(q => any.includes(q.name))) missing.push(`${fam} ${mk} ${GRADES[g].name} ${c}: no ${any.join('/')}`);
      if (r.maker !== MAKER_IDS[['Harrow', 'Tally', 'Deepwell'].indexOf(mk)]) missing.push(`${c}: maker ${r.maker} is not ${mk}`);
      if (g === 4 && !r.oneoff) missing.push(`${c}: a One-off without its own part`);
      if (g === 4 && !r.parts.some(q => q.name.startsWith(r.oneoff.slice(0, 4)))) missing.push(`${c}: One-off part ${r.oneoff} not built`);
      if (mk === 'Tally' && !r.parts.some(q => q.name === 'tallymark')) missing.push(`${c}: a Tally gun without tally marks`);
      for (const t of r.tricks) if (r.parts.length === r.core) missing.push(`${c}: trick ${t} shows nothing`);
      if (!/^<svg/.test(gunIcon(c))) missing.push(`${c}: no picture`); }
  }
  check(!missing.length, `every family x maker x grade builds with its named parts (${built} guns)${missing.length ? ': ' + missing.slice(0, 6).join('; ') : ''}`);
  // grades build up: each grade has every part the one below it has (by name), and more
  const up: string[] = [], TRICK_PARTS = /^(arccoil|arcgap|leechtube|leechcap|skipplate|piercespike|piercemount|blastcan|blastband|burnnozzle|burnpilot|quickclip|shieldfork|platechisel|coinbox|coinslot|tally.*)$/;
  const extra = (c: number) => { const r = gunRecipe(c); return new Set(r.parts.slice(r.core).map(q => q.name).filter(n => !TRICK_PARTS.test(n))); };
  for (const fam of IRON_FAMS) for (const mk of ['Harrow', 'Tally', 'Deepwell']) { const names = [0, 1, 2, 3, 4].map(g => extra(CODES[`${fam}|${mk}|${g}`][0]));
    for (let g = 2; g < 5; g++) { for (const n of names[g - 1]) if (!names[g].has(n)) up.push(`${fam} ${mk}: ${GRADES[g].name} lacks ${n}`); if (names[g].size <= names[g - 1].size) up.push(`${fam} ${mk}: ${GRADES[g].name} adds nothing`); } }
  check(!up.length, `each grade from Fitted up keeps the parts of the one below and adds its own (Issue has tape and wear instead, Tuned its sights)${up.length ? ': ' + up.slice(0, 5).join('; ') : ''}`);
}

// ---------------------------------------------------------------- 2. every family x maker has a shape of its own; the same code, the same gun
{
  const sig = new Map<string, string>(); let clash = '';
  for (const fam of IRON_FAMS) for (const mk of ['Harrow', 'Tally', 'Deepwell']) { const s = signature(gunRecipe(CODES[`${fam}|${mk}|2`][0]), false, 2, true); for (const [k, v] of sig) if (v === s) clash = `${k} = ${fam} ${mk}`; sig.set(`${fam} ${mk}`, s); }
  check(sig.size === 15 && !clash, `the 15 family x maker part-shape signatures are all different${clash ? ': ' + clash : ''}`);
  let same = true, n = 0; for (const k in CODES) for (const c of CODES[k]) { n++; const a = buildRecipe(c), b = buildRecipe(c); if (signature(a, true) !== signature(b, true) || signature(a, true) !== signature(gunRecipe(c), true) || gunIcon(c) !== gunIcon(c)) same = false; }
  check(same, `the same code builds the same gun, sizes and places included, every time (${n} codes, twice each)`);
}

// ---------------------------------------------------------------- 3. every family has its own entry in every table, none shared
{
  const own = (name: string, pick: (f: IronFam) => unknown) => { const fs = IRON_FAMS.map(pick); check(fs.every(f => typeof f === 'function') && new Set(fs).size === 5, `${name}: every family has its own function`); };
  for (const k of ['idle', 'draw', 'holster', 'fire', 'reload', 'inspect', 'sprint', 'slide'] as const) own(`animation ${k}`, f => ANIM[f][k]);
  own('round in flight', f => PROJ[f]); own('muzzle flash', f => FLASH[f]); own('spent case', f => CASES[f]); own('landing', f => IMPACT[f]);
  own('sound of the shot', f => IRON_SOUND[f].fire); own('sound of the action and reload', f => IRON_SOUND[f].step);
  check(IRON_FAMS.every(f => RELOAD[f].tac.length >= 2 && RELOAD[f].empty.length >= 2) && new Set(IRON_FAMS.map(f => JSON.stringify(RELOAD[f]))).size === 5, 'reload stages: every family has its own list for a tactical and an empty reload');
  const tricks = Object.values(TRICK_FX); check(tricks.length === 10 && new Set(tricks).size === 10, `tricks: all ten have a look of their own (${Object.keys(TRICK_FX).join(', ')})`);
  check(DRIVEN_KINDS.length >= 10 && DRIVEN_KINDS.every(k => typeof DRIVEN_TABLES.proj[k] === 'function' && typeof DRIVEN_TABLES.impact[k] === 'function') && new Set(Object.values(DRIVEN_TABLES.proj)).size === DRIVEN_KINDS.length, `driven attacks each draw their own round and landing (${DRIVEN_KINDS.join(', ')})`);
  // the wire: every look's width reads back as itself for every maker, and no plain width in the game reads as one
  let wire = true; for (const k in IRON_W) for (let mk = 0; mk < 3; mk++) { const s = styleOfW(ironW(k, mk)); if (!s || s.style !== k || s.mk !== mk) wire = false; }
  for (const w of [.04, .05, .06, .07, .08, .1, .12, .13, .14, .16, .18, .22, .5]) if (styleOfW(w)) wire = false;
  check(wire, `each look is told apart on the wire by its tracer width, the maker in it, and no plain width is taken for one (${Object.keys(IRON_W).length} looks)`);
}

// ---------------------------------------------------------------- 4. the reload's stages add up to the gun's reload
{
  let bad: string[] = [], n = 0;
  for (const k in CODES) for (const c of CODES[k]) { const it = makeItem(c) as GunItem, fam = it.family as IronFam; n++;
    const sum = (a: number) => reloadPlan(fam, it.reload, it.mag, a).reduce((x, s) => x + s.t, 0);
    if (Math.abs(sum(0) - it.reload) > 1e-9) bad.push(`${c} empty ${sum(0)} vs ${it.reload}`);
    if (fam !== 'scatter' && Math.abs(sum(Math.floor(it.mag / 2)) - it.reload) > 1e-9) bad.push(`${c} tactical ${sum(it.mag / 2)} vs ${it.reload}`);
    if (fam === 'scatter') { const one = sum(it.mag - 1), want = it.reload * (RELOAD.scatter.tac[0][1] + RELOAD.scatter.tac[1][1]) + it.reload * SHELL_SHARE / it.mag; if (Math.abs(one - want) > 1e-9) bad.push(`${c} one shell ${one} vs ${want}`); }
    const plan = reloadPlan(fam, it.reload, it.mag, 0), at = stageAt(plan, it.reload * .999, true); if (!at || at.i !== plan.length - 1) bad.push(`${c}: the last stage is not last at the end`); }
  const quick = Object.values(CODES).flat().filter(c => (makeItem(c) as GunItem).tricks.some(t => t.id === 'quick')).length;
  check(!bad.length, `every reload's stages add up to its gun's reload time, maker and tricks included (${n} guns, ${quick} with Quick; the scattergun loads only the shells it needs)${bad.length ? ': ' + bad.slice(0, 4).join('; ') : ''}`);
}

// ---------------------------------------------------------------- 5. rule 1: a match nobody plays in builds none of it, and is the same as before
{
  clearMatch(); setMap(0); const [H] = setSides(0, 2); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; (g as any).introT = 0; for (const u of g.units) u.pilot = 0; g.human = g.human.map((_, t) => t === H);
  const was = BUILT.guns; for (let i = 0; i < 60 * 30; i++) g.update(1 / 30);
  check(BUILT.guns === was && !gunViewState(g) && !fxMade(g) && !('found' in g.vm), `a bot-only match of a minute builds no gun model, no view and no shot looks (built ${BUILT.guns - was})`);
  const r = spawnSync('node', ['tools/run-ts.mjs', 'tools/review.ts', '{"home":0,"out":2,"map":1,"seed":2,"mins":4}'], { encoding: 'utf8' }), line = (r.stdout || '').trim();
  const sum = createHash('md5').update(line + '\n').digest('hex');
  check(sum === BOT_MD5, `a seeded bot-only match comes out exactly as before (${line.slice(0, 100)}... md5 ${sum})`);
}
if (fails) { console.log(`${fails} failed`); process.exit(1); } else console.log('all passed');

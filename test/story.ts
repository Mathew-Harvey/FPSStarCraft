// Every story job, run headless for a few minutes with bots on both sides: the job's setup, script and objectives must run without
// throwing, and its objective lines must read as text. Then a few jobs are driven to their end by cheating the state, to check the
// win and lose paths. Run: node tools/run-ts.mjs test/story.ts [minutes] [job numbers...]
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { BLD, DIFFS, FACTION, MAP, ROAD, SIDE, STORY, TRAINS, UNIT, fac, roadPt, setMap, setSides, setTeamGame } from '../src/data';
import type { BKind, Kind } from '../src/data';
import { fieldsOn } from '../src/factions/veyl/fields';
import { MISSIONS, STORY_JOBS, missionSides, charterTeam, fromOldSave, loadCamp, doneJobs, lavaCrossings, Mission } from '../src/campaign';
import { INTRO, introSeen, wideShotFirst } from '../src/introgate';
import { baseOf } from '../src/maps';

initHeadless();
const mins = +(process.argv[2] || 3), only = process.argv.slice(3).map(Number);
let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const fails: string[] = []; const check = (ok: boolean, what: string) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fails.push(what); };

function host(m: Mission) {
  setMap(m.map); setSides(...missionSides(m)); if (m.team) setTeamGame(m.team); STORY.charter = charterTeam(m);
  const g = new Game(noPipe(), noHud, DIFFS[m.diff], m.map, m, null, m.out); g.noRender = true; g.evq = []; g.phase = 'play';
  const mine = m.out ? SIDE.out : SIDE.home; g.human = g.human.map((_, t) => t === mine);
  if (m.out) { g.me = null; for (const u of g.units) u.pilot = 0; const b = g.units.find(u => u.alive && u.team === mine); if (b) b.pilot = 1; }
  return { g, mine };
}
const T = 1 / 30;
MISSIONS.forEach((m, i) => {
  if (only.length && !only.includes(i + 1)) return;
  const label = `${m.tag} ${m.name}`;
  try {
    const { g } = host(m); let lines = 0, err = '';
    const steps = Math.round(mins * 60 / T);
    for (let k = 0; k < steps && g.phase === 'play' && g.endT <= 0; k++) { g.update(T); }
    for (const o of m.objectives) { const t = o.text(g); if (typeof t !== 'string' || !t.length || /undefined|NaN/.test(t)) err = t; }
    lines = (g.evq || []).length;
    const objs = m.objectives.map(o => (o.done(g) ? '[x] ' : '[ ] ') + o.text(g)).join(' | ');
    console.log(`  ${label}: t=${Math.round(g.time)}s units=${g.units.length} over=${g.phase === 'over' || g.endT > 0} won=${g.endWon} ${objs}`);
    check(!err, `${label}: objective text reads (${err || 'ok'})`); void lines;
  } catch (e: any) { check(false, `${label}: ran without throwing (${String(e && e.stack || e).split('\n').slice(0, 3).join(' / ')})`); }
});
// ---- the endings: cheat each job to its last step and check it is won or lost
const run = (g: Game, secs: number) => { for (let k = 0; k < secs / T && g.endT <= 0 && g.phase === 'play'; k++) g.update(T); };
const ended = (g: Game) => { for (let k = 0; k < 120 && g.phase === 'play'; k++) g.update(T); return g.phase === 'over' ? (g.won ? 'won' : 'lost') : 'running'; };
const job = (name: string) => MISSIONS.find(m => m.name === name)!;
const NEWJ = ['Cold Furnace', 'Under the Caps'];
if (!only.length) {
  { const { g } = host(job('Ore Else')); run(g, 2); for (const b of g.buildings.filter(b => b.team === SIDE.out)) g.damage(b, 1e7, null); run(g, 3);
    check(g.ms.erupt === 1 && g.ms.clock! < 90, 'Ore Else: breaking the last Stone opens the canyon and starts the hold');
    check(g.units.filter(u => u.alive && u.team === SIDE.out && u.order.type === 'raid').length >= 10, 'Ore Else: the Veyl come for the yard');
    for (const u of g.units) if (u.team === SIDE.out) u.alive = false; g.ms._o0 = 1; /* the Claim Barge, fielded earlier */ run(g, 92); check(ended(g) === 'won', 'Ore Else: holding the yard for the count wins it'); }
  { const { g } = host(job('Ore Else')); run(g, 2); for (const b of g.buildings.filter(b => b.team === SIDE.out)) g.damage(b, 1e7, null); run(g, 2); for (const b of g.ownB('headframe', false, SIDE.home)) g.damage(b, 1e7, null); check(ended(g) === 'lost', 'Ore Else: losing the Headframe in the hold loses it'); }
  { const { g } = host(job('Open Hands')); run(g, 2); const b = g.units.find(u => u.alive && u.pilot === 1)!; check(b && b.kind === 'lancer', 'Open Hands: the player has one Lancer'); b.pos.set(2, 0, 9); run(g, 40);
    check(ended(g) === 'won' && g.ms.heard === 1, 'Open Hands: standing at the Headframe plays the warning and wins'); check(g.units.every(u => u.hp > 0), 'Open Hands: nobody was shot'); }
  { const { g } = host(job('The Last Verse')); run(g, 2); const c = roadPt(ROAD.len * .52, 34); g.ms.raised = 1; g.ms.hold = 180; const stay = () => { const b = g.units.find(u => u.alive && u.pilot === 1); if (b) { b.pos.x = c[0]; b.pos.z = c[1]; b.hp = b.maxHp; } };
    for (let k = 0; k < 64 / T && g.endT <= 0; k++) { stay(); for (const b of g.buildings) if (b.team === SIDE.out) b.hp = b.maxHp; g.update(T); }
    check(ended(g) === 'lost' && /yard/.test((job('The Last Verse').fail as any)(g)), 'The Last Verse: staying in the song to the end of the verse loses it, and the end screen says the yard is under the glass'); }
  { const { g } = host(job('Spore Season')); run(g, 2); for (const q of g.props.filter(q => q.alive && q.name === 'Drill tower')) g.damageProp(q, 1e7, null); run(g, 1);
    check(!g.props.some(q => q.alive && q.name === 'Drill tower'), 'Spore Season: the drill tower can be broken'); }
  { const { g } = host(job('Rig Breakers')); run(g, 2); check(job('Rig Breakers').map === 29 && MAP.name === 'The Slagworks' && g.props.filter(q => q.alive && q.name === 'Deep Charge rig').length === 3, `Rig Breakers: three Deep Charge rigs stand on the Slagworks Large (${MAP.name})`);
    for (const q of g.props.filter(q => q.alive && q.name === 'Deep Charge rig')) g.damageProp(q, 1e7, null); check(ended(g) === 'won', 'Rig Breakers: breaking all three rigs wins'); }
  // ---- the jobs on the Slagworks and Capwood: what they stand on is there, and the cheated endings go the right way
  for (const name of ['Cold Furnace', 'Heavy Metal']) { const m = job(name); check(baseOf(m.map) === 9 && !m.dusk, `${name}: on the Slagworks, at the map's own hour`); }
  for (const name of ['The Garden', 'Under the Caps', 'Elder']) { const m = job(name); check(baseOf(m.map) === 8 && !m.dusk, `${name}: in Capwood, at the map's own hour`); }
  { const { g } = host(job('Cold Furnace')); run(g, 2); const w = lavaCrossings(g);
    check(w.near.length >= 3 && w.far.length >= 2 && g.props.some(q => q.name === 'Blast furnace'), `Cold Furnace: ${w.near.length} crossings over the near channel, ${w.far.length} over the far one, and the blast furnace`);
    run(g, 205); check(g.ms.live === 1 && g.units.some(u => u.alive && u.team === SIDE.out && u.order.type !== 'idle' && (u.order as any).path), 'Cold Furnace: with no Dugout dug, the first attack comes at the fourth minute, over the lava crossings');
    const f = g.props.find(q => q.name === 'Blast furnace')!, r = g.spawn('rigger', SIDE.home, f.x + f.r + 2, f.z); for (let k = 0; k < 22 / T; k++) { r.pos.x = f.x + f.r + 2; r.pos.z = f.z; r.hp = r.maxHp; g.update(T); }
    check((g.ms.plug || 0) >= 20, `Cold Furnace: a Rigger at the furnace drills the plug out in twenty seconds (${Math.round(g.ms.plug || 0)})`); }
  { const { g } = host(job('Heavy Metal')); run(g, 2); const st = g.props.filter(q => q.alive && q.name === 'Hot blast stoves'); check(st.length > 0, 'Heavy Metal: the hot blast stoves stand at the Slagworks');
    for (const q of st) g.damageProp(q, 1e7, null); run(g, 1); check(job('Heavy Metal').objectives.some(o => /stoves/.test(o.text(g)) && o.done(g)), 'Heavy Metal: knocking the stoves down meets the objective'); }
  { const { g } = host(job('Under the Caps')); run(g, 2); const ps = g.props.filter(q => q.alive && q.solid && q.y0 === 0 && !q.dress && Math.hypot(q.x - 43, q.z - 50.2) < 11);
    check(ps.length >= 2, `Under the Caps: the fallen cap stands on ${ps.length} root pillars`);
    run(g, 300); check(g.ms.crew === 1 && g.ms.live === 1, 'Under the Caps: the first cutting crew leaves the yard at the fifth minute');
    g.damageProp(ps[0], 1e7, null); check(ended(g) === 'lost' && /fallen cap came down/.test((job('Under the Caps').fail as any)(g)), 'Under the Caps: a root pillar cut through loses the job, and the end screen says why'); }
  { const { g } = host(job('Elder')); run(g, 2); const bell = g.units.find(u => u.alive && u.kind === 'bell'); check(!!bell && Math.hypot(bell.pos.x - 43, bell.pos.z - 50.2) < 12, `Elder: the Veyl Bell stands under the fallen cap (${bell ? Math.round(bell.pos.x) + ',' + Math.round(bell.pos.z) : 'none'})`); }
  { const { g } = host(job('Fourteen Twenty')); run(g, 2); check(STORY.charter === SIDE.home && SIDE.out === 3, 'Fourteen Twenty: Charter Security holds the yard and the player the outpost'); g.ms.clock = .5; check(ended(g) === 'lost', 'Fourteen Twenty: the order landing loses it'); }
  { const { g } = host(job('Fourteen Twenty')); run(g, 2); const h = (g as any)._first; g.damage(h, 1e7, null); check(ended(g) === 'won', 'Fourteen Twenty: breaking the first Headframe wins'); }
  { const { g } = host(job('What It Remembers')); run(g, 1); check(g.props.filter(q => q.name === 'Glass wall').length >= 12 && g.props.some(q => q.name === 'First Stone'), 'What It Remembers: First Stone has its walls and the Stone'); }
  { const { g } = host(job('Wrong Body')); check(g.props.some(q => q.name === 'Broken glass'), 'Wrong Body: The Crack has its split floor'); const c = g.ownB('choir', true, SIDE.out)[0]; check(!!c && c.hp < c.maxHp * .5, 'Wrong Body: the Choir Stone starts cracked'); }
}
// ---- song fields: a story Veyl player runs the field rules, the story bot side does not (the classic outpost has no fields)
{ const { g, mine } = host(job('Brood')); check(fieldsOn(g, mine), 'Brood: the story Veyl player gets song fields');
  const { g: g2 } = host(job('Payroll')); check(fac(SIDE.out) === 1 && !fieldsOn(g2, SIDE.out), 'Payroll: the Veyl outpost a story job raids from gets no song fields'); }
// ---- every kind the three factions can train or build shows up on at least one job's paperwork, on that faction's own arc
{ const units = new Set(MISSIONS.flatMap(m => m.units)), blds = new Set(MISSIONS.flatMap(m => m.allow));
  const trainable = new Set(Object.values(TRAINS).flat() as Kind[]), builds = new Set([0, 1, 2].flatMap(f => FACTION[f].builds) as BKind[]);
  const noU = [...trainable].filter(k => !units.has(k) && !UNIT[k].worker && k !== 'rigger' && k !== 'tender' && k !== 'grazer'), noB = [...builds].filter(k => !blds.has(k) && ![0, 1, 2].some(f => FACTION[f].hq === k));   // workers and home buildings are on every job
  check(!noU.length, `every trainable kind is on some job (${noU.join(', ') || 'all'})`); check(!noB.length, `every building is on some job (${noB.join(', ') || 'all'})`); }
// ---- the field guide: a new kind on the player's side gets one line that says what it does and which keys work it
{ const { g, mine } = host(job('Old Friends')); const lines: string[] = []; const feed = g.feed.bind(g); (g as any).feed = (w: string, t: string, ...r: any[]) => { if (w === 'Field guide') lines.push(t); return (feed as any)(w, t, ...r); };
  run(g, 2); const [x, z] = [g.ownB('choir', true, mine)[0].pos.x, g.ownB('choir', true, mine)[0].pos.z]; g.spawn('tuner', mine, x + 4, z + 4); run(g, 2);
  check(lines.some(l => /^Tuner: .*R Glass Wall/.test(l)), `Old Friends: the field guide names the Tuner's keys (${lines.find(l => l.startsWith('Tuner')) || 'none'})`); g.spawn('tuner', mine, x + 5, z + 4); run(g, 2);
  check(lines.filter(l => l.startsWith('Tuner')).length === 1, 'Old Friends: the field guide says it once'); void UNIT; void BLD; }
// ---- team jobs: the plan puts a bot ally beside the player, and the Charter across the map
for (const name of ['Common Ground', 'Three Voices']) { const m = job(name); const { g, mine } = host(m); run(g, 2);
  const allies = [...new Set(g.buildings.filter(b => b.alive && b.team !== mine && b.team !== SIDE.out).map(b => b.team))];
  check(mine === 0 && allies.length === (name === 'Three Voices' ? 2 : 1) && g.buildings.some(b => b.alive && b.team === SIDE.out) && STORY.charter === SIDE.out, `${name}: the player at the yard, ${allies.length} bot ${allies.length > 1 ? 'allies' : 'ally'}, Charter Security across the map`);
  check(!g.human[allies[0]], `${name}: the ally is a bot`); }
// ---- old saves land on the same next job
{ const at = (n: string) => MISSIONS.findIndex(m => m.name === n);
  check(fromOldSave(13, 3) === at('Brood') && fromOldSave(17, 3) === at('Open Hands') && fromOldSave(19, 3) === at('Rooted') && fromOldSave(28, 3) === STORY_JOBS, 'a save from the 28-job list moves to the same next job');
  check(fromOldSave(8, 2) === at('Wrong Body') && fromOldSave(3, 2) === at('Night Shift'), 'a save from the 24-job list moves to the same next job'); }
// ---- a save from the 38-job list (before the scouting and command view jobs) lands on the same next job
{ const at = (n: string) => MISSIONS.findIndex(m => m.name === n);
  check(fromOldSave(11, 4) === at('Ore Else') && fromOldSave(12, 4) === at('Wrong Body') && fromOldSave(19, 4) === at('Sky Choir') && fromOldSave(30, 4) === at('Deep Roots') && fromOldSave(38, 4) === STORY_JOBS, 'a save from the 38-job list moves to the same next job');
  check(MISSIONS.slice(0, STORY_JOBS).every((m, i) => m.tag === `Job ${i + 1}`), 'the jobs are numbered in order'); }
// ---- a save from the 42-job list (st 5, before Cold Furnace and Under the Caps): every job it had done stays done, the two new jobs are not done
{ const LIST5 = MISSIONS.slice(0, STORY_JOBS).map(m => m.name).filter(n => n !== 'Cold Furnace' && n !== 'Under the Caps');
  check(LIST5.length === 42, 'the old list less the two new jobs has 42 jobs');
  for (const c of [0, 6, 7, 10, 29, 30, 31, 42]) { const { camp, skip } = loadCamp(c, 5), was = LIST5.slice(0, c), now = doneJobs(camp, skip);
    const same = was.length === now.length && was.every(n => now.includes(n)), next = camp >= STORY_JOBS ? 'end' : MISSIONS[camp].name;
    check(same && !now.includes('Cold Furnace') && !now.includes('Under the Caps') && (c >= 42 ? camp === STORY_JOBS : next === LIST5[c] || NEWJ.includes(next)), `an st 5 save with ${c} jobs done keeps the same ${was.length} done, the new jobs not done (next ${next}, still to do ${skip.join(', ') || 'none'})`); }
  { const { camp, skip } = loadCamp(6, 5); check(MISSIONS[camp].name === 'Cold Furnace' && !skip.length, 'an st 5 save next on Heavy Metal is next on Cold Furnace, which comes right before it'); }
  { const { camp, skip } = loadCamp(42, 5); check(camp === STORY_JOBS && skip.length === 2, 'a finished st 5 save is finished, with the two new jobs open and not done'); }
  { const { camp, skip } = loadCamp(12, 4); check(MISSIONS[camp].name === 'Wrong Body' && doneJobs(camp, skip).length === 14 && skip.includes('Cold Furnace'), 'an st 4 save past Ore Else lands on Wrong Body, Cold Furnace not done'); }
  { const { camp, skip } = loadCamp(20, 6, ['Cold Furnace', 'Nonsense', 3]); check(camp === 20 && skip.length === 1 && skip[0] === 'Cold Furnace', 'an st 6 save keeps its count and its known still-to-do jobs'); } }
// ---- the intro wide shot plays once per map, before the job's own scenes, and only when something can play it
{ const order: string[] = []; INTRO.seen = 0; INTRO.shot = null; delete (globalThis as any).__ore;
  wideShotFirst(9, () => order.push('job')); check(order.join() === 'job' && !introSeen(9), 'with no wide shot hooked in, the job starts and the map stays unseen');
  let saved = 0; (globalThis as any).__ore = { wideShot: (base: number, done: () => void) => { order.push('shot' + base); done(); return true; } };
  wideShotFirst(9, () => order.push('job'), () => saved++); wideShotFirst(9, () => order.push('job'), () => saved++);
  check(order.join() === 'job,shot9,job,job' && introSeen(9) && saved === 1, `the wide shot plays first, once, and the save is written once (${order.join()})`);
  (globalThis as any).__ore = { wideShot: () => false }; order.length = 0; wideShotFirst(8, () => order.push('job')); check(order.join() === 'job' && !introSeen(8), 'a wide shot that cannot play a map leaves it unseen and starts the job');
  INTRO.shot = (b, done) => { order.push('own' + b); setTimeout(done, 0); return true; }; order.length = 0; wideShotFirst(8, () => order.push('job')); check(order.join() === 'own8' && introSeen(8), 'an injected wide shot is used before the page hook, and the job waits for it');
  delete (globalThis as any).__ore; INTRO.shot = null; INTRO.seen = 0; }
// ---- the three scouting jobs: a hidden map, nothing known at the start, the bot side on the build plan the job names, the pause screen's reading
for (const [name, plan, read] of [['Lost Property', 'rush', 'rush'], ['Second Cap', 'boom', 'boom'], ['Behind the Wall', 'fort', 'fort']] as const) {
  const { g, mine } = host(job(name)); run(g, 3); const foe = mine === SIDE.home ? SIDE.out : SIDE.home;
  check(!!MAP.hid && !g.intel.knows(mine) && g.dir.side(foe).doc?.key === plan, `${name}: a hidden map, the enemy not found, the bot side on the ${plan} plan (${g.dir.side(foe).doc?.key})`);
  run(g, 200); for (const b of g.buildings) if (b.alive && b.team === foe) g.intel.seen[g.intel.ix(mine)].set(b.id, { id: b.id, kind: b.kind, x: b.pos.x, z: b.pos.z, built: b.built, t: g.time });
  check(g.intel.read(mine).key === read, `${name}: with their base on record the scouts read it as ${read} (${g.intel.read(mine).key}: ${g.buildings.filter(b => b.alive && b.team === foe).map(b => b.kind).join(', ')})`); }
console.log(fails.length ? `\n${fails.length} failed` : '\nall passed');
process.exit(fails.length ? 1 : 0);

// The story campaign in a real page: a job's opening cut scene plays and can be skipped, an Act 1 job starts at the yard,
// an Act 2 job runs on a local host with the player at the outpost end and its objectives reach the screen, and the
// last job puts an Ironhold player at the outpost end against Charter Security in company grey.
// Run with: npm run build && node test/story.mjs
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { testPage } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const page = await testPage();
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(120000);
  p.on('pageerror', e => { console.log('[pageerror]', e.message.slice(0, 400)); fail.push('page error'); });
  const until = (fn, arg, ms = 60000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  await p.goto(page); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(() => { __ore.setFree(true); __ore.cutP.auto = false; });
  // the campaign menu shows the four acts and the first act's eight jobs
  const menu = await p.evaluate(() => ({ acts: document.querySelectorAll('#jobs .acts button').length, jobs: document.querySelectorAll('#jobs .jrow button').length, open: document.querySelectorAll('#jobs .jrow button:not([disabled])').length }));
  check(menu.acts === 5 && menu.jobs === 15 && menu.open === 1, `the menu lists four acts and side jobs, and Act 1's fifteen jobs with one open (${JSON.stringify(menu)})`);
  // Clock in on job 1: the arrival scene plays first
  await p.evaluate(() => document.getElementById('startJob').click());
  // the first job on a map whose intro has not been seen opens on that map's wide shot (src/introgate.ts, the intro's last shot), which
  // ends by itself after a few seconds; then the job's own scenes play, and the map counts as seen
  check(await until(() => __ore.picker.fly.on && __ore.picker.fly.state().mode === 'map' && document.getElementById('menu').hidden), 'job 1 opens on its map\'s wide shot');
  check(await until(() => !__ore.picker.fly.on && !document.getElementById('cut').hidden && __ore.game.phase === 'cut', undefined, 90000), 'the wide shot ends by itself and the opening cut scene follows');
  check(await p.evaluate(() => (__ore.picker.fly.gate.seen & 1) === 1 && (JSON.parse(localStorage.getItem('ore-else') || '{}').iv & 1) === 1), 'the map counts as seen, and the save keeps it');
  // the rest of this test is about the jobs themselves: every map counts as seen from here on
  await p.evaluate(() => { __ore.picker.fly.gate.seen = 1023; });
  const cap = await p.evaluate(() => document.querySelector('#cut .ccap').textContent);
  check(/Claim 4471-T/.test(cap), 'the first panel has its caption');
  await p.evaluate(() => document.getElementById('cut').click());
  check(await until(() => /2 \//.test(document.querySelector('#cut .cnum').textContent)), 'a click turns the page');
  await p.keyboard.press('Escape');
  check(await until(() => document.getElementById('cut').hidden && __ore.game.phase === 'play' && __ore.game.mission && __ore.game.mission.name === 'First Shift'), 'Esc skips the scene and starts the job');
  // job 16 (Wrong Body) runs from the outpost end, in a Veyl body, on a local host
  await p.evaluate(() => __ore.startStory(15));
  check(await until(() => __ore.split() && __ore.game.me && __ore.split().host.mission), 'job 16 starts on a local host');
  const v = await p.evaluate(() => { const g = __ore.game, h = __ore.split().host; return { team: g.myTeam, out: h.teams[1], kind: g.me.kind, story: g.story && g.story.name, hm: h.mission.name, home: h.buildings.filter(b => b.alive && b.team === 2).length }; });
  check(v.kind === 'tender' && v.story === 'Wrong Body' && v.hm === 'Wrong Body' && v.team === 1, `the player is a Veyl Tender on job 16 (${JSON.stringify(v)})`);
  check(await until(() => __ore.game.netObjs && __ore.game.netObjs.length === 5), 'the host sends the five objectives to the screen');
  check(await until(() => /Choir Stone/.test(document.getElementById('objs').textContent)), 'the objectives panel shows them');
  // job 25 (Open Hands) locks the trigger
  await p.evaluate(() => __ore.startStory(24));
  check(await until(() => __ore.split() && __ore.game.me && __ore.game.me.kind === 'lancer'), 'job 25 hands over a single Lancer');
  check(await p.evaluate(() => __ore.game.story.noFire && __ore.split().host.truce), 'job 25 locks weapons and holds everyone\'s fire');
  // job 44 (Fourteen Twenty) puts an Ironhold player at the outpost end, against Charter Security at the yard
  await p.evaluate(() => __ore.startStory(43));
  check(await until(() => __ore.split() && __ore.game.me), 'job 44 starts');
  const f = await p.evaluate(() => { const g = __ore.game, h = __ore.split().host; return { team: g.myTeam, kind: g.me.kind, yard: h.buildings.filter(b => b.alive && b.team === 0 && b.kind === 'headframe').length, clock: g.ms.clock }; });
  check(f.team === 3 && f.kind === 'rigger' && f.yard === 1, `the player is an Ironhold Rigger at the outpost end, and the Charter holds the yard (${JSON.stringify(f)})`);
  check(await until(() => __ore.game.ms.clock > 2300 && __ore.game.ms.clock <= 2400), 'the forty-minute clock reaches the screen');
  // winning a job is picked up: progress moves on, the button offers the next job, and the closing scene plays before it
  const win = g => { for (let i = 0; i < g.mission.objectives.length; i++) g.ms['_o' + i] = 1; };
  await p.evaluate(() => __ore.startStory(5));
  check(await until(() => __ore.game.phase === 'play' && __ore.game.mission && __ore.game.mission.name === 'Core Sample'), 'job 6 starts');
  await p.evaluate(`(${win})(__ore.game)`);
  check(await until(() => __ore.game.phase === 'over' && __ore.game.won && !document.getElementById('end').hidden), 'ticking every objective on job 6 wins it');
  const e5 = await p.evaluate(() => ({ btn: document.getElementById('again').textContent, save: JSON.parse(localStorage.getItem('ore-else') || '{}').camp }));
  check(e5.btn === 'Next job' && e5.save >= 6, `the win is saved and the end screen offers the next job (${JSON.stringify(e5)})`);
  await p.evaluate(() => document.getElementById('again').click());
  check(await until(() => __ore.game.phase === 'cut' && /Ring inside ring/.test(document.querySelector('#cut .ctitle').textContent)), "job 6's closing scene plays after the win");
  await p.keyboard.press('Escape');
  check(await until(() => __ore.game.phase === 'play' && __ore.game.mission && __ore.game.mission.name === 'Cold Furnace'), 'skipping it starts job 7, Cold Furnace');
  // and from the outpost end, where the job runs on the local host
  await p.evaluate(() => __ore.startStory(16));
  check(await until(() => __ore.split() && __ore.split().host.mission && __ore.game.me), 'job 17 starts on a local host');
  // drawing is the slow part on a software renderer, and the checks from here on only read state
  await p.evaluate(`__ore.game.noRender = true; (${win})(__ore.split().host)`);
  check(await until(() => __ore.game.phase === 'over' && __ore.game.won, undefined, 150000), 'a win on the host reaches the player at the outpost end');
  check(await p.evaluate(() => /Next job/.test(document.getElementById('again').textContent) && /ridge is clear/.test(document.getElementById('endLine').textContent)), "the end screen shows the job's closing line and offers the next job");
  // and a loss there reads as a loss
  await p.evaluate(() => __ore.startStory(16)); await until(() => __ore.split() && __ore.split().host.mission && __ore.game.me && __ore.game.phase === 'play');
  await p.evaluate(() => { __ore.game.noRender = true; __ore.split().host.ms.lose = 1; });
  check(await until(() => __ore.game.phase === 'over' && !__ore.game.won && /Try that again/.test(document.getElementById('again').textContent), undefined, 150000), 'a lost job at the outpost end reads as lost');
} finally { await b.close(); }
console.log(fail.length ? `\n${fail.length} failed` : '\nall passed');
process.exit(fail.length ? 1 : 0);

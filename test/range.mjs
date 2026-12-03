// Stage 11, in the browser: the practice range from the menu. Home's Practice range plate opens the range screen; free practice starts the
// range; at the board F opens the picker, which puts the player in a body of each side (another side starts the range again on that side);
// a shot at a dummy shows on the read-out panel. Then the first three steps of each side's lesson are done with real key presses and ticked.
// Every wait is on a condition or on the match clock, never on a fixed time. SHOTS=dir saves the pictures.
// Run: npm run build && node test/range.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { testPage } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const SHOTS = process.env.SHOTS || '', LESSONS = process.env.PART === 'free' ? [] : (process.env.LESSONS || '0,1,2').split(',').map(Number); if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const fails = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fails.push(what); };
const T0 = Date.now(), note = w => { if (process.env.VERBOSE) console.log(`.. ${((Date.now() - T0) / 1000).toFixed(0)}s ${w}`); };
const NAMES = ['Ironhold', 'Veyl', 'Gloam'];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
const errs = [];
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(180000);
  p.on('pageerror', e => errs.push(e.message.slice(0, 300)));
  await p.goto(await testPage()); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(() => localStorage.setItem('ore-else', JSON.stringify({ q: 1, hn: 3 }))); await p.reload(); await p.waitForFunction('window.__ore && __ore.game');
  // The page's own loop keeps running the match (and the range's panel, prompt and board key), but draws nothing between pictures: drawing
  // with the software renderer here is what makes the match clock crawl.
  await p.evaluate(() => { __ore.setFree(true); __ore.hold(true); });
  // The cursor is told it is in the middle (a mouse move event with no movement), and the headless browser's own still mouse moves are
  // kept from the page: they come at the left edge (x 0), and a free cursor at the edge turns the view, which over the long frames of a
  // held page spun it round and leaned it over (the rolled and sky-only pictures of stage 13).
  const centre = () => p.evaluate(() => { if (!window.__stillMoves) { window.__stillMoves = 1; addEventListener('mousemove', e => { if (e.isTrusted && !e.movementX && !e.movementY && e.clientX < innerWidth * .1) e.stopImmediatePropagation(); }, true); }
    dispatchEvent(new MouseEvent('mousemove', { clientX: innerWidth / 2, clientY: innerHeight / 2 })); const g = __ore.game; g.mdx = g.mdy = 0; });
  const snap = async name => { if (!SHOTS) return; await centre(); await p.evaluate(() => { __ore.hold(false); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))); });
    await p.screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 85 }); await p.evaluate(() => __ore.hold(true)); };
  /** Waits until `fn` holds, for at most `secs` of match time (and a real-time cap far above it, for a hung page). */
  const until = async (fn, arg, secs = 20) => { const t0 = await p.evaluate(() => __ore.game.time); try { await p.waitForFunction(([src, arg, t0, secs]) => { const g = __ore.game; return (0, eval)(src)(arg) || g.time - t0 > secs; }, [fn.toString(), arg, t0, secs], { timeout: 300000, polling: 100 }); } catch { /* the real-time cap */ } return p.evaluate(([src, arg]) => !!(0, eval)(src)(arg), [fn.toString(), arg]); };
  const settle = () => p.evaluate(() => { const g = __ore.game; g.hourFix = 15; g.wxFix = 'clear'; });

  // PART=free runs only the free practice, PART=lessons only the lessons and LESSONS=2 only that side's (shorter runs where memory is
  // short); the default runs everything
  if (process.env.PART !== 'lessons') {
  // ---- 1. the menu: Home's first-time line and plate, the range screen
  const home = await p.evaluate(() => ({ tip: document.getElementById('plRange').textContent, plate: !!document.getElementById('plRangeB') && document.getElementById('plRangeB').classList.contains('new') }));
  check(home.plate && /lesson/.test(home.tip || ''), `Home has the Practice range plate with the first-time line: "${home.tip}"`);
  await p.click('#plRangeB'); await p.waitForSelector('#rangeMenu:not([hidden])');
  const cards = await p.evaluate(() => [...document.querySelectorAll('#rangeMenu .rmCard')].map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  check(cards.length === 6 && cards.filter(c => /lesson/.test(c)).length === 3, `the range screen lists three lessons and free practice for each side (${cards.length} cards)`);
  await snap('range-menu');
  await p.click('#rangeMenu [data-f="0"]'); await centre();
  await p.waitForFunction(() => __ore.range.of() && __ore.game.me && __ore.game.phase === 'play', null, { timeout: 600000 }); await settle();
  await until(() => __ore.game.time > 1.5);
  const st0 = await p.evaluate(() => { const g = __ore.game, s = __ore.range.of(); return { me: g.me.kind, d: s.dummies.length, b: g.buildings.length, read: !document.getElementById('rangeRead').hidden }; });
  check(st0.me === 'linesman' && st0.d === 18 && st0.b === 0 && st0.read, `free practice starts in the range: ${st0.me}, ${st0.d} dummies, ${st0.b} buildings, read-outs ${st0.read ? 'shown' : 'hidden'}`);
  // the 3-2-1 never shows in the range (stage 14), and the overview looks down the lanes (the free cursor had left it looking at the sky)
  check(await p.evaluate(() => { const e = document.querySelector('#hud [data-flow=count]'); return !e || e.hidden; }), 'the 3-2-1 does not show in the range');
  await centre(); await p.evaluate(() => { const g = __ore.game; g.yaw = 0; g.pitch = -.05; g.mdx = g.mdy = 0; });
  await snap('range-overview');

  // ---- 2. the board, the picker, a body of each side, a hit on a dummy and the read-out
  for (const [side, kind] of [[0, 'breacher'], [1, 'lancer'], [2, 'quillback']]) {
    // walk to the board: put the body beside it facing it, then press F (the real key)
    await p.evaluate(() => { const g = __ore.game, me = g.me, R = __ore.range.of(); me.pos.x = -2.6; me.pos.z = 1.5; g.yaw = -Math.PI / 2; g.pitch = 0; void R; });
    await until(() => !document.getElementById('rangePrompt').hidden, null, 5);
    await p.keyboard.down('KeyF'); await until(() => __ore.range.picking(), null, 5); await p.keyboard.up('KeyF');
    note('board ' + side);
    const open = await p.evaluate(() => { const g = __ore.game; return { ok: __ore.range.picking() && !document.getElementById('rangePick').hidden, why: { phase: g.phase, prompt: !document.getElementById('rangePrompt').hidden, at: [+g.me.pos.x.toFixed(1), +g.me.pos.z.toFixed(1)], keys: [...g.keys], focus: document.activeElement?.id || document.activeElement?.tagName, t: +g.time.toFixed(1) } }; });
    check(open.ok, `${NAMES[side]}: F at the board opens the picker${open.ok ? '' : ' ' + JSON.stringify(open.why)}`);
    if (side === 0) await snap('range-picker');
    note('pick ' + kind);
    await p.click(`#rangePick [data-s="${side}"]`); await p.click(`#rangePick [data-k="${kind}"]`);
    if (await p.evaluate(() => __ore.range.picking())) await p.click('#rangePick [data-a="close"]');
    await centre();
    await p.waitForFunction(k => __ore.range.of() && __ore.game.me && __ore.game.me.kind === k && __ore.game.phase === 'play', kind, { timeout: 600000 }); await settle();
    await until(() => __ore.game.time > .5, null, 5);
    note('in ' + kind);
    // aim at the still dummy 10 m out and fire for a second of match time
    await p.mouse.move(640, 360); await centre();   // the press lands on the game's canvas in the middle; the look this move makes is dropped below
    await p.evaluate(() => { const g = __ore.game, me = g.me, d = __ore.range.of().dummies.find(x => x.move === 'still' && x.z === 10); me.pos.x = d.u.pos.x; me.pos.z = d.u.pos.z - 5; window.aimD = () => { const g = __ore.game, me = g.me, ex = d.u.pos.x - me.pos.x, ez = d.u.pos.z - me.pos.z; g.mdx = g.mdy = 0; g.yaw = Math.atan2(ex, ez); const U = __ore.reg.UNIT; g.pitch = Math.atan2((U[d.u.kind].bodyY ?? 1.0) - (U[me.kind].eye ?? 1.6), Math.hypot(ex, ez)) + (me.kind === 'quillback' ? .08 : 0); }; aimD(); window.aimT = setInterval(aimD, 30); });
    const t0 = await p.evaluate(() => __ore.game.time);
    for (let i = 0; i < 6; i++) { await p.mouse.down(); await until(t => __ore.game.time > t, t0 + i * 2.5 + .25 + i * .5, 20); await p.mouse.up(); await until(t => __ore.game.time > t, t0 + (i + 1) * 2.5, 20); if (await p.evaluate(() => __ore.range.of().read.hits > 0)) break; note('no hit yet ' + JSON.stringify(await p.evaluate(() => ({ lmb: __ore.game.lmb, el: document.elementFromPoint(640, 360)?.id || document.elementFromPoint(640, 360)?.tagName, ammo: __ore.game.ammo, phase: __ore.game.phase })))); }
    await p.evaluate(() => clearInterval(window.aimT));
    const R = await p.evaluate(() => ({ read: __ore.range.of().read, panel: document.getElementById('rangeRead').textContent.replace(/\s+/g, ' ') }));
    check(R.read.hits > 0 && R.read.dps > 0 && /Damage per hit/.test(R.panel) && R.read.dist > 0, `${NAMES[side]}: the ${kind} hits a dummy and the read-out shows it (${R.read.hits} hits, ${R.read.dps.toFixed(1)} a second, ${R.read.dist.toFixed(1)} m under the crosshair)`);
    await snap(`range-read-${NAMES[side].toLowerCase()}`);
  }
  }

  // ---- 3. the first three steps of each side's lesson, by real keys
  for (const side of LESSONS) {
    // mark the match that is on now, so the wait below is for the new lesson and not the one before it (on a slow machine the old one was still up, W went down too early and the new lesson never saw it)
    await p.evaluate(s => { __ore.game.__before = 1; __ore.range.start({ side: s, lesson: true }); }, side);
    await p.waitForFunction(() => !__ore.game.__before && __ore.range.of()?.lesson && __ore.range.of().lesson.i === 0 && __ore.game.me && __ore.game.phase === 'play', null, { timeout: 600000 }); await settle(); await until(() => __ore.game.time > 3, null, 30);
    const step = () => p.evaluate(() => __ore.range.of().lesson.i);
    await snap(`lesson-${NAMES[side].toLowerCase()}-1`);
    // W is held looking each way in turn until the step ticks: the body starts looking wherever the lesson before left the view, and on
    // GitHub's machine that was at something solid a metre off (60 s of W moved it under 5 m: pos and keys were printed by the line below)
    let s1 = false; await p.keyboard.down('KeyW'); for (const yaw of [null, Math.PI * .5, -Math.PI * .5, Math.PI, 0]) { if (yaw !== null) await p.evaluate(y => { __ore.game.yaw = y; __ore.game.pitch = 0; }, yaw); s1 = await until(() => __ore.range.of().lesson.i >= 1, null, yaw === null ? 20 : 12); if (s1) break; } await p.keyboard.up('KeyW');
    check(s1, `${NAMES[side]} lesson step 1 (walk) is ticked by walking with W (step now ${await step()})` + (s1 ? '' : ' ' + JSON.stringify(await p.evaluate(() => { const g = __ore.game, R = __ore.range.of(); return { yaw: +g.yaw.toFixed(2), from: [R.lesson.x0, R.lesson.z0], w: g.keys.has('KeyW'), keys: [...g.keys], phase: g.phase, t: +g.time.toFixed(1), pos: [+g.me.pos.x.toFixed(1), +g.me.pos.z.toFixed(1)], alive: g.me.alive, kind: g.me.kind, lesson: R && R.lesson ? { i: R.lesson.i, n: R.lesson.steps?.length } : null, picking: __ore.range.picking(), focus: document.hasFocus(), cmd: g.cmd.on, lock: !!document.pointerLockElement }; }))));
    await snap(`lesson-${NAMES[side].toLowerCase()}-2`);
    await p.evaluate(() => { const g = __ore.game; g.me.pos.x = 0; g.me.pos.z = -8; g.yaw = Math.PI * .5; });   // room to run along the line
    await p.keyboard.press('Space'); await until(t => __ore.game.time > t, (await p.evaluate(() => __ore.game.time)) + .8, 3);
    await p.keyboard.down('KeyW'); await p.keyboard.down('ShiftLeft'); await until(t => __ore.game.time > t, (await p.evaluate(() => __ore.game.time)) + .8, 3);
    await p.keyboard.down('ControlLeft'); const s2 = await until(() => __ore.range.of().lesson.i >= 2, null, 4); await p.keyboard.up('ControlLeft'); await p.keyboard.up('ShiftLeft'); await p.keyboard.up('KeyW');
    check(s2, `${NAMES[side]} lesson step 2 (jump, then slide) is ticked by Space and a run with Left Ctrl (step now ${await step()})`);
    // the picture once the slide has ended and the view has come level (taken mid-slide the horizon was rolled)
    await until(t => __ore.game.time > t, (await p.evaluate(() => __ore.game.time)) + 1.2, 4); await p.evaluate(() => { const g = __ore.game; g.pitch = -.04; g.mdx = g.mdy = 0; });
    await snap(`lesson-${NAMES[side].toLowerCase()}-3`);
    await p.keyboard.down('KeyW'); await p.keyboard.press('AltLeft'); await until(t => __ore.game.time > t, (await p.evaluate(() => __ore.game.time)) + 1, 3);
    if (side === 2) await p.keyboard.press('AltLeft');   // the Gloam come back up out of the ground
    const s3 = await until(() => __ore.range.of().lesson.i >= 3, null, 4); await p.keyboard.up('KeyW');
    check(s3, `${NAMES[side]} lesson step 3 (the side's movement skill on Left Alt) is ticked (step now ${await step()})`);
    await snap(`lesson-${NAMES[side].toLowerCase()}-4`);
    const ids = await p.evaluate(() => __ore.range.of().lesson.steps.map(s => s.id).join(','));
    check(ids.split(',').length === 15, `${NAMES[side]} lesson has 15 steps: ${ids}`);
  }
  // ---- leaving goes back to the menu
  await p.keyboard.press('Escape'); await p.evaluate(() => { if (document.getElementById('pause').hidden) { __ore.game.phase = 'paused'; document.getElementById('pause').hidden = false; } });
  await p.evaluate(() => document.getElementById('quit').click()); await p.waitForFunction(() => !document.getElementById('menu').hidden && !__ore.range.of());
  check(await p.evaluate(() => document.getElementById('rangeRead').hidden), 'Quit to the menu leaves the range: the menu shows and the read-outs are gone');
  check(!errs.length, `no page errors${errs.length ? ': ' + [...new Set(errs)].slice(0, 5).join(' | ') : ''}`);
} finally { await b.close(); }
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);

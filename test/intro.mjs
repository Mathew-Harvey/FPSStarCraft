// The Maps screen and each skirmish map's opening flight (src/mappicker.ts, src/flyover.ts). The intro is stepped by hand at its own
// fixed step, so these checks see exactly what a player sees, frame for frame, and the same every run.
// Run with: npm run build && node test/intro.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import { testPage } from './page.mjs';
const page = await testPage();
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(600000);
  p.on('pageerror', e => { console.log('[pageerror]', e.message.slice(0, 400)); fail.push('page error'); });
  await p.goto(page); await p.waitForFunction('window.__ore && __ore.game && __ore.picker');
  await p.evaluate(() => { try { localStorage.clear(); } catch { /* none */ } }); await p.reload(); await p.waitForFunction('window.__ore && __ore.game && __ore.picker');
  const career0 = await p.evaluate(() => (() => { let o = {}; try { o = JSON.parse(localStorage.getItem('ore-else') || '{}'); } catch { /* none */ } return JSON.stringify([localStorage.getItem('ore-else-career'), o.ore || 0, o.camp || 0, o.sd || 0]); })());

  // The picker: one card per skirmish map, from the map list; the old map buttons are still in the page.
  const pk = await p.evaluate(() => { const cards = [...document.querySelectorAll('#mpStrip .mpc')].map(e => +e.dataset.b); const old = [...document.querySelectorAll('#maps button')];
    return { cards, want: __ore.picker.strip ? [...document.querySelectorAll('#mpStrip .mpc')].length : 0, old: old.length, hiddenOld: old.filter(b => b.hidden).length, team: old.filter(b => !b.hidden).map(b => b.dataset.b), ids: ['maps', 'sizes', 'start', 'matchCard', 'mcMap'].every(id => document.getElementById(id)) }; });
  check(pk.cards.length >= 3 && pk.cards.join() === [0, 1, 2, ...pk.cards.slice(3)].join(), `a card for each skirmish map (${pk.cards.join(', ')})`);
  check(pk.old === pk.cards.length + pk.team.length && pk.hiddenOld === pk.cards.length && pk.team.length > 0, `the old map buttons are kept, the team maps still show in a second row (${pk.team.join(', ')})`);
  check(pk.ids, 'the old element ids are all still there');

  // Steps one intro through, checking the story's fixed seconds as it goes. `skipAt` skips at that second instead.
  const SHOTS = [0, 6, 11, 13, 19, 24, 26, 32];
  const run = (base, you, foe, skipAt = -1, draw = true) => p.evaluate(([base, you, foe, skipAt, draw, SHOTS]) => {
    __ore.hold(true); document.querySelectorAll('#sides button')[you].click(); document.querySelectorAll('#foes button')[foe].click();
    __ore.picker.clearSeen(); __ore.picker.choose(base); const f = __ore.fly; f.held = true; const g0 = __ore.game, log = { shots: [], name: __ore.MAP().name, errs: [] };
    const st0 = f.state(); log.P = st0.P; log.E = st0.E; log.b1team = g0.units.find(u => u.id === st0.body1)?.team; log.b2team = g0.units.find(u => u.id === st0.body2)?.team;
    for (let i = 0; i < SHOTS.length; i++) {
      if (skipAt >= 0 && SHOTS[i] > skipAt) break;
      f.to(SHOTS[i] - 1 / 30); const before = f.state().shot; f.to(SHOTS[i], draw); const s = f.state(); log.shots.push([SHOTS[i], before, s.shot, +s.t.toFixed(3)]);
      if (SHOTS[i] === 13) log.fp1 = [s.mode, s.me === s.body1];
      if (SHOTS[i] === 26) log.fp2 = [s.mode, s.me === s.body2];
    }
    if (skipAt >= 0) { f.to(skipAt + .4, draw); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' })); const s = f.state(); log.skip = { t: s.t, mode: s.mode, fresh: __ore.game !== g0, units: s.units, staged: __ore.game.units.filter(u => u.id >= 1000000).length };
      f.held = true; f.to(37, true); f.step(1, true); log.end = f.state(); return log; }
    f.to(19); log.d19 = f.state(); f.to(32); log.d32 = f.state(); f.to(40, true); f.step(1, true); log.end = f.state();
    return log;
  }, [base, you, foe, skipAt, draw, SHOTS]);
  // The last shot: three-quarter on from behind and above the player's start, every place it names in the free part of the frame, the
  // horizon along the top, the map card up.
  const ends = s => s.mode === 'map' && s.framed && s.horizon > .45 && s.horizon < .95 && s.elev >= 35 && s.elev <= 45 && s.card;

  for (const base of pk.cards) {
    const L = await run(base, 0, 0);
    check(L.shots.every(([t, a, b], i) => b === i && (i === 0 || a === i - 1)), `${L.name}: every shot starts on its second (${L.shots.map(x => x[0] + 's→' + x[2]).join(' ')})`);
    check(L.b1team === L.E && L.b2team === L.P, `${L.name}: the first body is on the other side, the second on yours`);
    check(L.fp1?.[0] === 'fp' && L.fp1[1] && L.fp2?.[0] === 'fp' && L.fp2[1], `${L.name}: the camera rides the first body at 13 s and the second at 26 s`);
    check(!L.d19.body1Alive, `${L.name}: the first body is dead by 19 s`);
    check(!L.d32.hqAlive, `${L.name}: their headquarters is down by 32 s`);
    check(ends(L.end), `${L.name}: the last shot looks down on the player's start at ${L.end.elev.toFixed(0)} degrees, frames every place it names (${L.end.framed}), horizon at ${L.end.horizon.toFixed(2)}, map card up`);
  }
  // Every map, walked a tenth of a second at a time: the camera never in the ground, rock, a building or a body, never near enough a mesh
  // to clip it, never looking past the world's edge; the fight staged where the first body has open ground ahead and enemies in view;
  // its health running down; the second body 18-25 m out from the headquarters.
  // ...and the default film, played as for a map with no hand tuning (a new map): its landmark from MAP.mark, its lines from the two starts.
  const walks = [...pk.cards.map(b => [b, false]), [1, true], [2, true]];
  for (const [base, plain] of walks) {
    const W = await p.evaluate(([base, plain]) => { __ore.hold(true); __ore.fly.plain = plain; __ore.picker.clearSeen(); __ore.picker.choose(base); const f = __ore.fly; f.held = true; const g = __ore.game, out = { name: __ore.MAP().name + (plain ? ' (default film)' : ''), bad: [], hp: [], lava: [], kind: f.c.lm.kind, base };
      for (let i = 1; i <= 400; i++) { f.to(i / 10); const c = f.clearance(); if (c.length) out.bad.push(f.t.toFixed(1) + ' s: ' + c.join(', '));
        if (i === 135) out.st = f.staging(); if (i === 135 || i === 180) out.hp.push(g.me ? g.me.hp / g.me.maxHp : -1);
        if (i === 262) { const b = f.c.body2, h = f.c.eHQ; out.d2 = Math.hypot(b.pos.x - h.pos.x, b.pos.z - h.pos.z); }
        // nobody stands in or walks through lava (the Slagworks' channels)
        for (const u of g.units) if (u.alive) for (const B of __ore.ter().bars) if (B.kind === 'lava') { const dx = B.bx - B.ax, dz = B.bz - B.az, k = Math.max(0, Math.min(1, ((u.pos.x - B.ax) * dx + (u.pos.z - B.az) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(u.pos.x - B.ax - dx * k, u.pos.z - B.az - dz * k) < B.r) out.lava.push(f.t.toFixed(1) + ' s: ' + u.kind + ' ' + u.id); }
        // the Slagworks' dive: the Charter's stencil on the furnace and the lava channel beside it both in the frame as the camera passes
        if (i === 85 && f.c.lm.kind === 'furnace') { const s = f.c.lm.look[0], l = f.c.lm.far, B = __ore.ter().bars.find(B => B.kind === 'lava' && Math.hypot((B.ax + B.bx) / 2 - l.x, (B.az + B.bz) / 2 - l.z) < 1); let lv = false; for (let k = 0; k <= 8 && B; k++) { const x = B.ax + (B.bx - B.ax) * k / 8, z = B.az + (B.bz - B.az) * k / 8; lv = lv || f.onScreen(x, l.y, z)[2]; } out.pass = [f.onScreen(s.x, s.y, s.z)[2], lv]; }
        // Capwood's: the fallen cap over the road ahead as the camera comes down to it
        if (i === 70 && f.c.lm.kind === 'arch') { const a = f.c.lm.p; out.pass = [f.onScreen(a.x, a.y + 12, a.z)[2]]; } }
      f.to(40, true); f.step(1, true); out.end = f.state(); f.plain = false; return out; }, [base, plain]);
    if (plain) { check(W.kind === 'mark', `${W.name}: the dive passes the map's own landmark (${W.kind})`); check(ends(W.end), `${W.name}: the last shot frames the map (${W.end.elev.toFixed(0)} degrees, framed ${W.end.framed})`); }
    if (!plain) { const want = { 0: 'arch', 1: 'bridge', 2: 'ring', 8: 'arch', 9: 'furnace' }[W.base]; if (want) check(W.kind === want, `${W.name}: the dive passes its landmark the tuned way (${W.kind})`); }
    if (W.pass) check(W.pass.every(Boolean), `${W.name}: the landmark${W.kind === 'furnace' ? ' stencil and the lava channel are' : ' is'} in the frame as the dive passes it (${W.pass.join(', ')})`);
    check(!W.lava.length, `${W.name}: nobody stands in or walks through lava (${W.lava.length}${W.lava.length ? ': ' + W.lava.slice(0, 3).join('; ') : ''})`);
    check(!W.bad.length, `${W.name}: the camera stays clear every 0.1 s of the 40 (${W.bad.length} problems${W.bad.length ? ': ' + W.bad.slice(0, 4).join('; ') : ''})`);
    check(W.st && W.st.clear >= 12 && W.st.seen >= 3, `${W.name}: from the first body's eyes at 13.5 s, ${W.st?.clear} m of open ground ahead and ${W.st?.seen} enemies in view`);
    check(W.hp[0] > .8 && W.hp[1] < .45, `${W.name}: the first body's health runs down (${W.hp.map(x => x.toFixed(2)).join(' then ')})`);
    check(W.d2 >= 18 && W.d2 <= 25, `${W.name}: the second body stands ${W.d2?.toFixed(1)} m out from the headquarters`);
  }
  // The story's wide shot (src/introgate.ts): the last shot alone with its labels, skippable, then the job carries on on a fresh world.
  { const w = await p.evaluate(async () => { __ore.picker.fly.stop(); __ore.pickMap(9); const f = __ore.picker.fly, g0 = __ore.game; let done = 0; const ok = f.gate.shot(9, () => { done++; });
      const s = f.state(), name = __ore.MAP().name; await new Promise(r => setTimeout(r, 900)); f.step(Math.round(4 / (1 / 30)), true); const s2 = f.state(), nl = f.labels?.length ?? -1;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' })); await new Promise(r => setTimeout(r, 200));
      return { ok, name, mode: s.mode, t: s.t, framed: s2.framed, elev: s2.elev, labels: nl, done, on: f.on, fresh: __ore.game !== g0 }; });
    check(w.ok && w.mode === 'map' && w.t >= 32 && w.framed && w.labels >= 3, `the story's wide shot plays the last shot of ${w.name} with its labels (${w.mode}, ${w.t.toFixed(1)} s, framed ${w.framed}, ${w.labels} labels)`);
    check(w.done === 1 && !w.on && w.fresh, `a key ends the wide shot and the job carries on (done ${w.done}, intro ${w.on ? 'still on' : 'off'}, fresh world ${w.fresh})`); }
  // The same intro twice is the same intro, the first one after a page load included: every piece of art the intro can make is made
  // before its first step, off its dice, so run one and run two match.
  { const p2 = await b.newPage({ viewport: { width: 1280, height: 720 } }); p2.setDefaultTimeout(600000); p2.on('pageerror', e => { console.log('[pageerror]', e.message.slice(0, 400)); fail.push('page error'); });
    await p2.goto(page); await p2.waitForFunction('window.__ore && __ore.game && __ore.picker');
    const twice = await p2.evaluate(() => { __ore.hold(true); const one = () => { __ore.picker.clearSeen(); __ore.picker.choose(0); const f = __ore.fly; f.held = true; f.to(31); const g = __ore.game;
      return [...g.units.filter(u => u.alive).map(u => `${u.kind}${u.pos.x.toFixed(2)},${u.pos.z.toFixed(2)},${u.hp.toFixed(1)}`).sort(), ...g.buildings.map(b => `${b.kind}${b.alive}${b.hp.toFixed(0)}`).sort()].join('|'); };
      const a = one(), c = one(); return a === c; });
    check(twice, 'the first intro after a page load and the second are the same intro'); await p2.close(); }

  // Skipping lands on the last shot from any shot, on a clean world.
  for (let i = 0; i < 7; i++) {
    const at = SHOTS[i] + .5, L = await run(0, 0, 0, at, false);
    check(L.skip.mode === 'map' && L.skip.t >= 32 && L.skip.fresh && L.skip.staged === 0 && ends(L.end), `a key in shot ${i + 1} (${at} s) skips to the last shot on a fresh world (${L.skip.mode}, ${L.skip.t.toFixed(1)} s, ${L.skip.staged} staged left${ends(L.end) ? '' : ', end ' + JSON.stringify(L.end)}${L.skip.fresh ? '' : ', same world'})`);
  }
  // All nine pairings, on the first map.
  for (let you = 0; you < 3; you++) for (let foe = 0; foe < 3; foe++) {
    const L = await run(0, you, foe, -1, false);
    check(!L.d19.body1Alive && !L.d32.hqAlive && ends(L.end) && L.b1team === L.E && L.b2team === L.P, `sides ${['Ironhold', 'Veyl', 'Gloam'][you]} against ${['Veyl', 'Gloam', 'Ironhold'][foe]}: the intro plays through (teams ${L.P} and ${L.E})`);
  }
  // A map already watched goes straight to the last shot; Watch intro plays it from the start.
  const again = await p.evaluate(() => { document.querySelectorAll('#sides button')[0].click(); document.querySelectorAll('#foes button')[0].click(); __ore.picker.choose(0); const a = __ore.fly.state(); document.getElementById('mpWatch').click(); const b = __ore.fly.state(); return { a: [a.mode, a.t], b: [b.mode, b.t] }; });
  check(again.a[0] === 'map' && again.a[1] >= 32 && again.b[0] === 'air' && again.b[1] === 0, `a watched map opens on its last shot (${again.a}), Watch intro starts it over (${again.b})`);
  // Play from the map card starts a clean match: a new world, the clock at 0, nothing counted from the intro.
  const m = await p.evaluate(() => { const f = __ore.fly; f.held = true; f.to(37, true); const g0 = __ore.game; document.getElementById('mpPlay').click(); const g = __ore.game;
    return { fresh: g !== g0, phase: g.phase, time: g.time, staged: g.units.filter(u => u.id >= 1000000).length + g.buildings.filter(b => b.id >= 999000).length, kills: g.tally.kills, deaths: g.tally.deaths, me: !!g.me, fly: __ore.fly.on, hud: !document.getElementById('hud').classList.contains('flyhud'), menu: document.getElementById('menu').hidden, card: document.getElementById('mpCard').classList.contains('on'), own: Object.prototype.hasOwnProperty.call(g, 'update') || Object.prototype.hasOwnProperty.call(g0, 'update') }; });
  check(m.fresh && m.phase === 'play' && m.time === 0 && m.staged === 0 && !m.kills && !m.deaths && m.me, `Play starts a fresh match (clock ${m.time}, ${m.staged} staged left, kills ${m.kills}, deaths ${m.deaths})`);
  check(!m.fly && m.hud && m.menu && !m.card && !m.own, 'the intro has let go of the game, the HUD and the screen');
  const career1 = await p.evaluate(() => (() => { let o = {}; try { o = JSON.parse(localStorage.getItem('ore-else') || '{}'); } catch { /* none */ } return JSON.stringify([localStorage.getItem('ore-else-career'), o.ore || 0, o.camp || 0, o.sd || 0]); })());
  check(career0 === career1, `the career and records are untouched by the intros${career0 === career1 ? '' : ` (${career0.slice(0, 300)} → ${career1.slice(0, 300)})`}`);
  // Leaving mid-intro (Back to the menu, by way of a skip) cleans up.
  const out = await p.evaluate(() => { __ore.quit?.(); __ore.picker.choose(1); const f = __ore.fly; f.held = true; f.to(15); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' })); document.getElementById('mpBack').click();
    return { fly: f.on, ui: !!document.getElementById('fly'), menu: !document.getElementById('menu').hidden, phase: __ore.game.phase, staged: __ore.game.units.filter(u => u.id >= 1000000).length }; });
  check(!out.fly && !out.ui && out.menu && out.phase === 'menu' && !out.staged, `Back from the map card leaves nothing behind (${JSON.stringify(out)})`);
} finally { await b.close(); }
console.log(fail.length ? `\n${fail.length} FAILED` : '\nall passed'); process.exit(fail.length ? 1 : 0);

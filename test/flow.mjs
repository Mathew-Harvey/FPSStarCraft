// Stage 13 in the browser (src/flow.ts, src/flowshow.ts): for a skirmish on each side, holding the scoreboard key (Caps Lock) opens the
// scoreboard and it lists the player and each bot side, and letting go closes it. On Ironhold: a ping (B) on an enemy body, a building, an
// ore seam, a dropped gun and the ground each puts a mark in the world and a line in the feed, and a second tap turns it into "Danger here";
// holding the call-out key (5) opens the wheel, the mouse picks a line, and letting go sends it to the feed; then three kills and the end of
// the match play the best moment replay, which runs on the match's own frames and is skipped with Space, after which the result card shows
// the player's numbers. Waits are on the match clock or on the page's state, never on a set time.
// Run with: npm run build && node test/flow.mjs   (SHOTS=dir saves the scoreboard per side, each ping kind, the wheel, three replay frames
// and the result card)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { testPage, oneDrawPerTurn } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const url = await testPage(), SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const NAMES = ['Ironhold', 'Veyl', 'Gloam'];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
let p = null;
const until = (fn, arg, ms = 120000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then(() => true, () => false);
// map pictures are drawn into the game's canvas at the start of a frame (main.ts pumpIcons), and with one draw per turn that frame's own
// draw can be the one dropped, which leaves the canvas cleared: the queue is emptied and two fresh draws are waited for first
const shot = async name => { if (!SHOTS) return; const n = await p.evaluate(() => { __ore.flushIcons(); return __ore.pipe.frameN; }); await until(n => __ore.pipe.frameN >= n + 2, n, 60000);
  await p.screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 85 }); };
/** Waits until the match clock has run `s` more seconds. */
const clock = async s => { const t0 = await p.evaluate(() => __ore.game.time); return until(t => __ore.game.time >= t, t0 + s, 300000); };

try {
  p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(600000);
  p.on('pageerror', e => { console.log('FAIL page error: ' + e.message.slice(0, 300)); fail.push('page error'); });
  await p.goto(url); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(() => localStorage.setItem('ore-else', JSON.stringify({ q: 1, hn: 3 }))); await p.reload(); await p.waitForFunction('window.__ore && __ore.game'); await oneDrawPerTurn(p);
  for (const side of [1, 2, 0]) {   // Ironhold last: its page stays for the pings, the wheel and the replay
    await p.evaluate(s => { __ore.setFree(true); __ore.pickSide(s, 1); __ore.pickMap(0); __ore.start(); }, side);
    check(await until(s => !document.getElementById('artLoad') && __ore.game.me && __ore.game.phase === 'play' && __ore.game.me.team % 3 === s, side, 300000), `${NAMES[side]}: a skirmish starts`);
    // the free cursor turns the view at a screen edge; with frames this slow that spins the view, so the cursor is captured as in play
    await p.evaluate(() => { __ore.setFree(false); const g = __ore.game; g.hourFix = 15; g.wxFix = 'clear'; g.truce = true; const H = __ore.split()?.host; if (H) H.truce = true; });
    // the 3-2-1 shows at the top of the screen and holds the match (stage 14): while 3, 2 or 1 shows, the match clock (and the local host's,
    // for the Veyl and the Gloam) stays where it was (0, or the frame or two a local host runs to hand the seat its body); then "Go" shows and the clock runs. (Skipping the intro, as the rest of this test does next,
    // would skip the hold too, so the intro is left alone until "Go".)
    const seen = []; let pic = false;
    for (let i = 0; i < 600; i++) { const r = await p.evaluate(() => { const e = document.querySelector('#hud [data-flow=count]'); return { c: e && !e.hidden ? e.textContent : '', t: __ore.game.time, h: __ore.split()?.host?.time ?? null }; });
      seen.push(r); if (side === 0 && !pic && /^[123]$/.test(r.c)) { pic = true; await shot('countdown-ironhold'); }
      if (r.c === 'Go' || r.t > 1.5) break; await p.waitForTimeout(40); }
    const nums = seen.filter(r => /^[123]$/.test(r.c)), held = nums.every(r => r.t < .2 && (r.h === null || r.h < .2)) && new Set(nums.map(r => r.t)).size === 1, cnt = [...new Set(seen.map(r => r.c).filter(Boolean))].join(' ');
    check(nums.length > 0 && held, `${NAMES[side]}: the 3-2-1 holds the match: ${nums.length} looks at ${[...new Set(nums.map(r => r.c))].join(', ')}, the clock at ${[...new Set(nums.map(r => r.t.toFixed(2)))].join(', ')}${nums.some(r => r.h !== null) ? ', the host at ' + [...new Set(nums.map(r => (r.h ?? 0).toFixed(2)))].join(', ') : ''}`);
    check(seen.some(r => r.c === 'Go' && r.t < 1), `${NAMES[side]}: "Go" shows as the clock starts (${seen.filter(r => r.c === 'Go').map(r => r.t.toFixed(2)).slice(0, 3).join(', ') || 'not seen'})`);
    await p.evaluate(() => { __ore.game.introT = 0; });
    check(await clock(4.2) || !!console.log('FAIL clock at ' + JSON.stringify(await p.evaluate(() => [__ore.game.phase, __ore.game.time, document.hidden]))), `${NAMES[side]}: the match clock runs (${cnt ? 'the count showed ' + cnt : 'the count had gone by the first look'})`);
    check(await p.evaluate(() => { const e = document.querySelector('#hud [data-flow=count]'); return !e || e.hidden; }), `${NAMES[side]}: the 3-2-1 has gone after its seconds`);
    await p.keyboard.down('CapsLock');
    const open = await until(() => { const e = document.querySelector('#hud [data-flow=board]'); return !!e && !e.hidden && e.querySelectorAll('tbody tr').length >= 3; });
    const rows = await p.evaluate(() => [...document.querySelectorAll('#hud [data-flow=board] tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()));
    check(open && rows.some(r => /^You /.test(r)) && rows.filter(r => /\(bots\)/.test(r)).length >= 2, `${NAMES[side]}: holding Caps Lock opens the scoreboard with the player and each bot side (${rows.join(' | ')})`);
    await shot(`scoreboard-${NAMES[side].toLowerCase()}`);
    await p.keyboard.up('CapsLock');
    check(await until(() => { const e = document.querySelector('#hud [data-flow=board]'); return !e || e.hidden; }), `${NAMES[side]}: letting go closes the scoreboard`);
  }
  // ---------------------------------------------------------------- pings (Ironhold, offline)
  const aim = (x, y, z) => p.evaluate(([x, y, z]) => __ore.flow.faceAt(__ore.game, x, y, z), [x, y, z]);
  const stage = await p.evaluate(() => {
    const g = __ore.game, me = g.me, hq = g.buildings.find(b => b.team === me.team), eh = g.buildings.find(b => b.team !== me.team && b.alive);
    let dx = eh.pos.x - hq.pos.x, dz = eh.pos.z - hq.pos.z; const L = Math.hypot(dx, dz); dx /= L; dz /= L;
    const [x, z] = __ore.flow.openGround(g, hq.pos.x + dx * 60, hq.pos.z + dz * 60); me.pos.set(x, 0, z); me.order = { type: 'guard', x, z };
    const foe = g.spawn('cantor', eh.team, x + dx * 14 - dz * 3, z + dz * 14 + dx * 3); foe.order = { type: 'guard', x: foe.pos.x, z: foe.pos.z }; foe.hp = foe.maxHp = 9999;
    const ore = g.ores.filter(n => n.amount > 0).sort((a, b) => Math.hypot(a.pos.x - x, a.pos.z - z) - Math.hypot(b.pos.x - x, b.pos.z - z))[0];
    return { x, z, dx, dz, foe: [foe.pos.x, 1.4, foe.pos.z], hq: [hq.pos.x, hq.h * .5, hq.pos.z], ore: [ore.pos.x, 1, ore.pos.z], ground: [x - dz * 12 + dx * 8, 0, z + dx * 12 + dz * 8] };
  });
  // the feed drops a line after 7 s of real time and keeps four, and a frame here can take seconds, so every line is kept as it is added
  await p.evaluate(() => { window.__feedLog = []; new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) window.__feedLog.push(n.innerText || n.textContent || ''); }).observe(document.getElementById('feed'), { childList: true }); });
  const pingOnce = async (name, at, prep) => {
    if (prep) { const r = await p.evaluate(prep, at); if (Array.isArray(r)) at = r; }   // a prep may move the target too
    const t0 = await p.evaluate(() => { const g = __ore.game; g.pipe.time += 6; return g.pipe.time; });   // past the limit of three pings in five seconds
    // the aim and the key in one go: the next frame reads the key with this aim (a mouse event in between would turn the view)
    await p.evaluate(([x, y, z]) => { __ore.flow.faceAt(__ore.game, x, y, z); __ore.game.pressed.add('KeyB'); }, at);
    const ok = await until(t => __ore.flow.pingsNow(__ore.game).some(q => q.at >= t), t0, 30000);
    const got = await p.evaluate(t => { const g = __ore.game, q = __ore.flow.pingsNow(g).filter(q => q.at >= t).pop(); return { q: q ? q.kind + ': ' + q.text : '', feed: window.__feedLog.map(l => l.replace(/\s+/g, ' ')).filter(l => q && l.includes(q.text.replace(/ \(squad sent\)$/, ''))).pop() || '', phase: g.phase, alive: g.me?.alive, st: g.staticT, kind: g.me?.kind }; }, t0);
    await until(() => [...document.querySelectorAll('#hud .fping')].some(e => !e.hidden), null, 30000);
    const text = await p.evaluate(() => [...document.querySelectorAll('#hud .fping')].filter(e => !e.hidden).map(e => e.innerText.replace(/\s+/g, ' ')).join(' | '));
    check(ok && !!got.feed && text.length > 0, `ping on ${name}: ${got.q || 'no ping'}; marks in the world (${text}); feed line (${got.feed})${ok ? '' : ' ' + JSON.stringify(got)}`);
    await clock(.3); await aim(...at); await shot(`ping-${name.replace(/ /g, '-')}`); return got.q;
  };
  await p.evaluate(() => { const L = __ore.game.loot; if (L) L.drops.length = 0; });
  const t1 = await pingOnce('enemy body', stage.foe); check(/Enemy here/i.test(t1), `the enemy body mark says Enemy here (${t1})`);
  const back = ([x, z]) => { const me = __ore.game.me; me.pos.set(x, 0, z); };
  const t2 = await pingOnce('building', stage.hq, ([x, , z]) => { const g = __ore.game, me = g.me, b = g.buildings.find(q => q.alive && Math.hypot(q.pos.x - x, q.pos.z - z) < 1), dx = me.pos.x - x, dz = me.pos.z - z, L = Math.hypot(dx, dz) || 1, r = Math.max(b.hx, b.hz) + 10; me.pos.set(x + dx / L * r, 0, z + dz / L * r); }); check(/our|Here|Attack/i.test(t2), `the building mark names it (${t2})`);
  const t4 = await pingOnce('dropped gun', [stage.x + stage.dx * 6, .4, stage.z + stage.dz * 6, stage.x, stage.z], ([x, , z, mx, mz]) => { const g = __ore.game; g.me.pos.set(mx, 0, mz); __ore.flow.lootOf(g).drops.push({ id: 991, code: 268436233, x, z, t: 60, big: false, at: g.time }); });
  check(/Gun here/i.test(t4), `the dropped gun mark says Gun here (${t4})`);
  const t5 = await pingOnce('ground', stage.ground, at => {   // a direction whose line to flat ground 14 m out meets nothing on the way
    const g = __ore.game, me = g.me, e = me.pos.clone(), d = me.pos.clone(); e.y += 1.5;
    for (let a = 0; a < 6.28; a += .3) { const x = me.pos.x + Math.sin(a) * 14, z = me.pos.z + Math.cos(a) * 14; d.set(x - e.x, -e.y, z - e.z); const L = d.length(); d.normalize();
      let free = true; for (let k = 0; k <= 4 && free; k++) { const b = a + (k - 2) * .12, w = d.clone().set(Math.sin(b) * 14, -e.y, Math.cos(b) * 14).normalize(), q = __ore.flow.aimPing(g, e, w, me); if (q.kind !== 'ground' || Math.hypot(q.x - me.pos.x, q.z - me.pos.z) < 12) free = false; }
      if (free) { at[0] = x; at[1] = 0; at[2] = z; break; } }
    return at; }); check(/Go here/i.test(t5), `the ground mark says Go here (${t5})`);
  const t3 = await pingOnce('ore', stage.ore, ([x, , z]) => { const me = __ore.game.me; me.pos.set(x + 9, me.pos.y, z + 9); }); check(/Ore here/i.test(t3), `the ore mark says Ore here (${t3})`);
  // the real key once; the second tap goes in with the next frame and the first mark's time set to now, because these software frames
  // each take up to 0.1 s of match time and a real second key press lands several frames later, past the 0.35 s gap
  { const t0 = await p.evaluate(() => { const g = __ore.game; g.pipe.time += 6; return g.pipe.time; });
    await p.keyboard.press('KeyB'); const first = await until(t => __ore.flow.pingsNow(__ore.game).some(q => q.at >= t), t0, 60000);
    await p.evaluate(t => { const g = __ore.game, q = __ore.flow.pingsNow(g).filter(q => q.at >= t).pop(); if (q) q.at = g.pipe.time; g.pressed.add('KeyB'); }, t0);
    check(first, 'the real B key makes a mark'); }
  check(await until(() => [...document.querySelectorAll('#hud .fping.danger')].some(e => !e.hidden), null, 30000), 'two quick taps make a Danger here mark');
  await shot('ping-danger');
  // ---------------------------------------------------------------- the call-out wheel
  await p.keyboard.down('Digit5');
  check(await until(() => { const e = document.querySelector('#hud [data-flow=wheel]'); return !!e && !e.hidden; }, null, 30000), 'holding 5 opens the call-out wheel');
  await p.evaluate(() => { __ore.game.mdx += 120; });   // the mouse moves right: "Group up" is up and to the right of the top
  const picked = await until(() => !!document.querySelector('#hud [data-flow=wheel] .fw.on'), null, 30000);
  const line = await p.evaluate(() => document.querySelector('#hud [data-flow=wheel] .fw.on')?.textContent || '');
  await shot('wheel'); await p.keyboard.up('Digit5');
  check(picked && await until(l => window.__feedLog.some(d => d.includes(l)), line, 30000), `the wheel picks a line and letting go sends it to the feed ("${line}")`);
  check(await until(() => { const e = document.querySelector('#hud [data-flow=wheel]'); return !e || e.hidden; }, null, 30000), 'the wheel closes on letting go');
  // ---------------------------------------------------------------- the best moment replay
  await p.evaluate(() => { const g = __ore.game; for (const pg of document.querySelectorAll('#hud .fping')) pg.hidden = true; g.me.hp = g.me.maxHp = 99999; });
  await p.evaluate(([dx, dz]) => { const g = __ore.game; g.yaw = Math.atan2(dx, dz); g.pitch = -.05; }, [stage.dx, stage.dz]);   // face down the road, then hold still
  await clock(2);
  for (let i = 0; i < 3; i++) { await p.evaluate(([dx, dz, i]) => { const g = __ore.game, me = g.me, eh = g.buildings.find(b => b.team !== me.team && b.alive), fx = Math.sin(g.yaw), fz = Math.cos(g.yaw), f = g.spawn('cantor', eh.team, me.pos.x + fx * 12 - fz * (i - 1) * 3, me.pos.z + fz * 12 + fx * (i - 1) * 3); g.damage(f, 99999, me); }, [stage.dx, stage.dz, i]); await clock(.8); }
  await clock(2.5);
  await p.evaluate(() => __ore.game.end(true));
  check(await until(() => !!document.getElementById('bestPlay'), null, 60000), 'the match ends and the best moment replay starts');
  check(await p.evaluate(() => document.getElementById('end').hidden), 'the result card waits while the replay plays');
  const card = await p.evaluate(() => document.querySelector('#bestPlay .fbcard')?.innerText.replace(/\s+/g, ' ') || '');
  check(/Best moment/i.test(card) && /Linesman|Rigger/i.test(card) && /3 kills/.test(card), `the title card names the body, the move and the kills (${card})`);
  for (const k of [.15, .5, .85]) { await until(k => { const u = document.querySelector('#bestPlay .fbbar u'); return !!u && parseFloat(u.style.width) >= k * 100; }, k, 60000); await shot(`replay-${Math.round(k * 100)}`); }
  await p.keyboard.press('Space');
  check(await until(() => !document.getElementById('bestPlay') && !document.getElementById('end').hidden, null, 30000), 'Space skips the replay and the result card shows');
  const nums = await p.evaluate(() => document.getElementById('endFlow')?.innerText.replace(/\s+/g, ' ') || '');
  check(/3\s*kills/.test(nums) && /damage dealt/.test(nums), `the result card has the player's numbers (${nums})`);
  check(await p.evaluate(() => !document.getElementById('endRack').hidden || !document.getElementById('endRack').innerHTML), 'the Rack line is on the result card when a rack is kept');
  await shot('result-card');
} catch (e) { console.log('FAIL the test stopped: ' + String(e?.message || e).slice(0, 400)); fail.push('stopped'); }
await b.close();
console.log(fail.length ? `${fail.length} FAILED` : 'flow page: all passed'); process.exit(fail.length ? 1 : 0);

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
const shot = async name => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 85 }); };
/** Waits until the match clock has run `s` more seconds. */
const clock = async s => { const t0 = await p.evaluate(() => __ore.game.time); return until(t => __ore.game.time >= t, t0 + s, 120000); };

try {
  p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(600000);
  p.on('pageerror', e => { console.log('FAIL page error: ' + e.message.slice(0, 300)); fail.push('page error'); });
  await p.goto(url); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(() => localStorage.setItem('ore-else', JSON.stringify({ q: 1, hn: 3 }))); await p.reload(); await p.waitForFunction('window.__ore && __ore.game'); await oneDrawPerTurn(p);
  for (const side of [1, 2, 0]) {   // Ironhold last: its page stays for the pings, the wheel and the replay
    await p.evaluate(s => { __ore.setFree(true); __ore.pickSide(s, 1); __ore.pickMap(0); __ore.start(); }, side);
    check(await until(s => !document.getElementById('artLoad') && __ore.game.me && __ore.game.phase === 'play' && __ore.game.me.team % 3 === s, side, 300000), `${NAMES[side]}: a skirmish starts`);
    await p.evaluate(() => { const g = __ore.game; g.introT = 0; g.hourFix = 15; g.wxFix = 'clear'; g.truce = true; const H = __ore.split()?.host; if (H) H.truce = true; });
    // the 3-2-1 shows at the top of the screen in the first seconds
    const cnt = await p.evaluate(() => { const e = document.querySelector('#hud [data-flow=count]'); return e && !e.hidden ? e.textContent : ''; });
    if (side === 0 && cnt) await shot('countdown-ironhold');
    check(await clock(4.2), `${NAMES[side]}: the match clock runs (${cnt ? 'the count showed ' + cnt : 'the count had gone by the first look'})`);
    check(await p.evaluate(() => { const e = document.querySelector('#hud [data-flow=count]'); return !e || e.hidden; }), `${NAMES[side]}: the 3-2-1 has gone after its seconds`);
    if (side === 1) await p.mouse.move(640, 360);   // once: a later mouse move would turn the view by how far the mouse went
    await p.keyboard.down('CapsLock');
    const open = await until(() => { const e = document.querySelector('#hud [data-flow=board]'); return !!e && !e.hidden && e.querySelectorAll('tbody tr').length >= 3; });
    const rows = await p.evaluate(() => [...document.querySelectorAll('#hud [data-flow=board] tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()));
    check(open && rows.some(r => /^You /.test(r)) && rows.filter(r => /\(bots\)/.test(r)).length >= 2, `${NAMES[side]}: holding Caps Lock opens the scoreboard with the player and each bot side (${rows.join(' | ')})`);
    await shot(`scoreboard-${NAMES[side].toLowerCase()}`);
    await p.keyboard.up('CapsLock');
    check(await until(() => { const e = document.querySelector('#hud [data-flow=board]'); return !e || e.hidden; }), `${NAMES[side]}: letting go closes the scoreboard`);
  }
  // ---------------------------------------------------------------- pings (Ironhold, offline)
  const aim = (x, y, z) => p.evaluate(([x, y, z]) => { const g = __ore.game, me = g.me, ey = me.pos.y + 1.7; g.yaw = Math.atan2(x - me.pos.x, z - me.pos.z); g.pitch = Math.atan2(y - ey, Math.hypot(x - me.pos.x, z - me.pos.z)); g.mdx = g.mdy = 0; }, [x, y, z]);
  const stage = await p.evaluate(() => {
    const g = __ore.game, me = g.me, hq = g.buildings.find(b => b.team === me.team), eh = g.buildings.find(b => b.team !== me.team && b.alive);
    let dx = eh.pos.x - hq.pos.x, dz = eh.pos.z - hq.pos.z; const L = Math.hypot(dx, dz); dx /= L; dz /= L;
    const x = hq.pos.x + dx * 40, z = hq.pos.z + dz * 40; me.pos.set(x, me.pos.y, z); me.order = { type: 'guard', x, z };
    const foe = g.spawn('cantor', eh.team, x + dx * 18 - dz * 4, z + dz * 18 + dx * 4); foe.order = { type: 'guard', x: foe.pos.x, z: foe.pos.z }; foe.hp = foe.maxHp = 9999;
    const ore = g.ores.filter(n => n.amount > 0).sort((a, b) => Math.hypot(a.pos.x - x, a.pos.z - z) - Math.hypot(b.pos.x - x, b.pos.z - z))[0];
    return { x, z, dx, dz, foe: [foe.pos.x, 1.4, foe.pos.z], hq: [hq.pos.x, hq.h * .5, hq.pos.z], ore: [ore.pos.x, 1, ore.pos.z], ground: [x - dz * 14 + dx * 6, 0, z + dx * 14 + dz * 6] };
  });
  const pingOnce = async (name, at, prep) => {
    if (prep) await p.evaluate(prep, at);
    await p.evaluate(() => { __ore.game.pipe.time += 6; });   // past the limit of three pings in five seconds
    const n0 = await p.evaluate(() => document.querySelectorAll('#feed div').length);
    // the aim and the key in one go: the next frame reads the key with this aim (a mouse event in between would turn the view)
    await p.evaluate(([x, y, z]) => { const g = __ore.game, me = g.me, ey = me.pos.y + 1.7; g.yaw = Math.atan2(x - me.pos.x, z - me.pos.z); g.pitch = Math.atan2(y - ey, Math.hypot(x - me.pos.x, z - me.pos.z)); g.mdx = g.mdy = 0; g.pressed.add('KeyB'); }, at);
    const ok = await until(() => [...document.querySelectorAll('#hud .fping')].some(e => !e.hidden), null, 30000);
    const text = await p.evaluate(() => [...document.querySelectorAll('#hud .fping')].filter(e => !e.hidden).map(e => e.innerText.replace(/\s+/g, ' ')).join(' | '));
    const feed = await p.evaluate(n => [...document.querySelectorAll('#feed div')].slice(-1).map(d => d.innerText.replace(/\s+/g, ' ')).join(''), n0);
    check(ok && feed.length > 0, `ping on ${name}: a mark in the world (${text}) and a feed line (${feed})`);
    await clock(.3); await aim(...at); await shot(`ping-${name.replace(/ /g, '-')}`); return text + ' ' + feed;
  };
  await p.evaluate(() => { const L = __ore.game.loot; if (L) L.drops.length = 0; });
  const t1 = await pingOnce('enemy body', stage.foe); check(/Enemy here/i.test(t1), `the enemy body mark says Enemy here (${t1})`);
  const t2 = await pingOnce('building', stage.hq); check(/our|Here|Attack/i.test(t2), `the building mark names it (${t2})`);
  const t3 = await pingOnce('ore', stage.ore); check(/Ore here/i.test(t3), `the ore mark says Ore here (${t3})`);
  const t4 = await pingOnce('dropped gun', [stage.x + stage.dx * 6, .4, stage.z + stage.dz * 6], ([x, , z]) => { const g = __ore.game; if (!g.loot) return; g.loot.drops.push({ id: 991, code: 4242, x, z, t: 60, big: false, at: g.time }); });
  check(/Gun here/i.test(t4), `the dropped gun mark says Gun here (${t4})`);
  const t5 = await pingOnce('ground', stage.ground); check(/Go here/i.test(t5), `the ground mark says Go here (${t5})`);
  await p.keyboard.press('KeyB'); await p.keyboard.press('KeyB');   // the real key, twice
  check(await until(() => [...document.querySelectorAll('#hud .fping.danger')].some(e => !e.hidden), null, 30000), 'two quick taps make a Danger here mark');
  await shot('ping-danger');
  // ---------------------------------------------------------------- the call-out wheel
  await p.keyboard.down('Digit5');
  check(await until(() => { const e = document.querySelector('#hud [data-flow=wheel]'); return !!e && !e.hidden; }, null, 30000), 'holding 5 opens the call-out wheel');
  await p.evaluate(() => { __ore.game.mdx += 120; });   // the mouse moves right: "Group up" is up and to the right of the top
  const picked = await until(() => !!document.querySelector('#hud [data-flow=wheel] .fw.on'), null, 30000);
  const line = await p.evaluate(() => document.querySelector('#hud [data-flow=wheel] .fw.on')?.textContent || '');
  await shot('wheel'); await p.keyboard.up('Digit5');
  check(picked && await until(l => [...document.querySelectorAll('#feed div')].some(d => d.innerText.includes(l)), line, 30000), `the wheel picks a line and letting go sends it to the feed ("${line}")`);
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

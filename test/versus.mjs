// One player on each side of a versus match: Ada runs the Ironhold yard, Vex sings for the Veyl.
// Run with: npm run build && node test/versus.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const PORT = 8139, URL = `http://localhost:${PORT}/`, SHOTS = process.env.SHOTS || '';
const srv = spawn('node', ['dist/server.mjs'], { env: { ...process.env, PORT: String(PORT), ORE_TRUST_HITS: '1', ORE_WIRE_FOG: '0' /* this test checks that both screens agree on the whole world; fog and hit checks are tested in test/online */ }, stdio: ['ignore', 'pipe', 'pipe'] });
let srvLog = ''; srv.stdout.on('data', d => { srvLog += d; }); srv.stderr.on('data', d => { srvLog += d; });
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Polls a condition in the page, because a headless browser on software rendering can take a while to catch up. */
const until = (p, fn, arg, ms = 12000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
try {
  await sleep(1200);
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const open = async name => { const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(120000); p.on('pageerror', e => { console.log(`[${name} pageerror]`, e.message.slice(0, 400)); fail.push(name + ' page error'); }); await p.goto(URL); await p.waitForFunction('window.__ore'); await p.evaluate(n => { __ore.setFree(true); __ore.game.noRender = true; __ore.unlock(); document.getElementById('mName').value = n; }, name); return p; };
  // Two pages drawing at once starve each other under software rendering: a menu alone made the next page load five times slower, and a kick-off could stall long enough to drop the connection. Both hold still until a check needs a picture.
  const A = await open('Ada'); await A.evaluate(() => { __ore.hold(true); }); const V = await open('Vex'); await V.evaluate(() => { __ore.hold(true); });
  await A.click('#mCreate'); await A.waitForFunction(() => document.getElementById('mCodeShow').textContent.length === 5);
  const code = await A.evaluate(() => document.getElementById('mCodeShow').textContent);
  await V.fill('#mCode', code); await V.click('#mJoinBtn'); await V.waitForFunction(() => !document.getElementById('mLobby').hidden);
  await V.click('#mSide'); await A.waitForFunction(() => /Veyl Chorus/.test(document.getElementById('mPlayers').textContent)); check(true, 'Vex picks the Veyl side and Ada sees it in the lobby');
  await A.click('#mDiff button:nth-child(1)'); await V.click('#mReady'); await A.waitForFunction(() => !document.getElementById('mStart').disabled); await A.click('#mStart');
  for (const p of [A, V]) { await p.waitForFunction(() => __ore.game.net && __ore.game.me && __ore.game.units.length > 6); await p.evaluate(() => { __ore.hold(false); __ore.game.noRender = true; }); }
  const st = p => p.evaluate(() => { const g = __ore.game; return { me: g.me && g.me.id, team: g.me && g.me.team, kind: g.me && g.me.kind, my: g.myTeam, ore: g.ore, mined: g.stats.mined, bld: g.buildings.filter(b => b.alive).length, hq: g.ownB('headframe')[0]?.hp, phase: g.phase, won: g.won, raidIn: g.dir.raidIn }; });
  let a = await st(A), v = await st(V);
  check(a.team === 0 && v.team === 1 && v.my === 1, `Ada is a ${a.kind} for Ironhold and Vex is a ${v.kind} for the Veyl`);
  check(v.kind === 'tender' && await A.evaluate(() => __ore.game.eco), 'a Veyl player starts as a Tender in a match with a Veyl economy');
  // Vex tries Ironhold business and is refused, then sings up a Hushwell of their own
  await V.evaluate(() => { const g = __ore.game; for (let i = 0; i < 10; i++) g.net.cmd('mn', 0, 3); g.net.cmd('pl', 'depot', 14, 20, 0); g.net.cmd('pl', 'headframe', 30, 20, 0); });
  await sleep(1500); const a2 = await st(A);
  // The match may be twenty seconds old by now on a slow runner. Ada's Riggers bank a load every second or so and her Quartermaster spends,
  // so her ore and her building count move by themselves. What Vex could have caused is ore that her crew did not bank, or a building on the spots Vex named.
  const stray = (a2.ore - a2.mined) - (a.ore - a.mined);
  const squat = await A.evaluate(() => __ore.game.buildings.filter(b => b.alive && Math.abs(b.pos.z - 20) < 2 && (Math.abs(b.pos.x - 14) < 2 || Math.abs(b.pos.x - 30) < 2)).length);
  check(stray < 3 && !squat, `a Veyl player cannot mine or build for Ironhold (${stray} ore her crew did not bank, ${squat} buildings where Vex asked)`);
  // By then the Conductor may also have spent the opening purse (a Brood Pit at about twenty seconds), so Vex waits until the Veyl can pay for a well.
  await until(V, () => __ore.game.cash(1) >= 100, null, 150000);
  const well = await V.evaluate(() => { const g = __ore.game, st = g.buildings.find(b => b.alive && b.team === 1 && b.kind === 'choir'); for (let r = 14; r < 40; r += 3) for (let t = 0; t < 6.28; t += .4) { const x = st.pos.x + Math.cos(t) * r, z = st.pos.z + Math.sin(t) * r; if (g.canPlace('hushwell', x, z, false, 1)) { g.place('hushwell', x, z, false, 1); return true; } } return false; });
  check(well && await until(A, () => __ore.game.buildings.some(b => b.alive && b.team === 1 && b.kind === 'hushwell')), 'Vex lays out a Hushwell and Ada sees it go up');
  // every Veyl body works in first person, with the picture on
  // A slow runner draws a frame in a few hundred milliseconds and the match clock only moves a tenth of a second a frame, so a wind-up can take seconds of wall time: keep pressing for up to fifteen.
  const kinds = await V.evaluate(async () => {
    const g = __ore.game, out = [], sleep = ms => new Promise(r => setTimeout(r, ms)); g.noRender = false;
    for (const k of ['tender', 'cantor', 'lancer', 'warden']) { const u = g.units.find(u => u.alive && u.team === 1 && u.kind === k && u !== g.me && !u.pilot); if (!u) continue; if (u !== g.me) { g.jumpCd = 0; g.possess(u); await sleep(600); if (g.phase === 'card') await sleep(1400); } g.lmb = true; await sleep(2600); g.lmb = false; await sleep(300); g.vCd = 0; for (let i = 0; i < 150 && g.vCd <= 0; i++) { if (g.phase === 'card') g.phase = 'play'; g.pressed.add('KeyC'); await sleep(100); } out.push(k + (g.me === u ? '' : '?') + (g.vCd > 0 ? '+' : '!')); }
    g.keys.add('Tab'); await sleep(500); const tabs = g.tabList.length; g.keys.delete('Tab'); await sleep(300); g.noRender = true; return out.join(' ') + ' tab=' + tabs;
  });
  check(/tender/.test(kinds) && !/\?/.test(kinds), 'Vex jumps between Veyl bodies and uses each one: ' + kinds);
  check(!/(cantor|lancer|warden)!/.test(kinds), 'every Veyl fighter has its second move on C, ability one in the Fixed keys (it was T; right click is lunge or focus)');
  if (SHOTS) { await V.evaluate(() => { const g = __ore.game; g.noRender = false; g.pitch = 0; }); await sleep(2500); await V.screenshot({ path: `${SHOTS}/versus-vex.jpg`, type: 'jpeg', quality: 88 }); await V.evaluate(() => { __ore.game.noRender = true; }); }
  // each side hurts the other through the server
  // Letting go of Tab above jumps Vex into the listed body, and on a slow runner that jump can land after this point,
  // so the shot is aimed at whichever body Vex is in and fired again if Vex has moved on.
  await V.evaluate(() => { const g = __ore.game, h = g.ownB('headframe')[0]; g.net.cmd('dm', h.id, 300, 0); });
  let hit = false;
  for (let i = 0; i < 4 && !hit; i++) {
    v = await st(V);
    const hpV = await A.evaluate(id => { const g = __ore.game, u = g.uById.get(id); if (!u) return -1; g.net.cmd('dm', id, 20, 0); return u.hp + u.shield; }, v.me);
    hit = hpV >= 0 && await until(V, ([id, was]) => { const g = __ore.game, u = g.uById.get(id); return g.me === u && (!u.alive || u.hp + u.shield < was); }, [v.me, hpV], 4000);
  }
  check(hit, "Ada's shot lands on the body Vex is driving");
  check(await until(A, () => __ore.game.ownB('headframe')[0].hp <= 2100), "Vex's blow lands on the Headframe");
  a = await st(A); await A.evaluate(() => { const g = __ore.game; g.net.cmd('dm', g.ownB('headframe')[0].id, 300, 0); }); await sleep(1500);
  check((await st(A)).hq === a.hq, 'Ada cannot damage her own side');
  // Vex is killed and comes back in another body
  await A.evaluate(id => { const g = __ore.game; for (let i = 0; i < 4; i++) g.net.cmd('dm', id, 600, 0); }, v.me);
  check(await until(V, was => { const g = __ore.game; return g.me && g.me.alive && g.me.id !== was && g.me.team === 1; }, v.me, 20000), 'when Vex dies, Vex wakes up in another Veyl body');
  // Vex finishes the Headframe: Vex wins, Ada loses
  // a burst no gun could deliver is cut down by the server
  const hq0 = await V.evaluate(() => { const g = __ore.game, h = g.ownB('headframe')[0]; for (let i = 0; i < 8; i++) g.net.cmd('dm', h.id, 600, 0); return h.hp; }); await sleep(1500);
  const hq1 = await V.evaluate(() => __ore.game.ownB('headframe')[0]?.hp ?? 0); check(hq0 - hq1 <= 1000 && hq1 > 0, `the server refuses impossible damage (${Math.round(hq0 - hq1)} of 4800 landed)`);
  await V.evaluate(async () => { const g = __ore.game; for (let i = 0; i < 20 && g.phase !== 'over'; i++) { const h = g.ownB('headframe')[0]; if (h) g.net.cmd('dm', h.id, 440, 0); await new Promise(r => setTimeout(r, 1100)); } });
  await A.waitForFunction(() => __ore.game.phase === 'over', null, { timeout: 30000 }); await V.waitForFunction(() => __ore.game.phase === 'over', null, { timeout: 30000 });
  a = await st(A); v = await st(V); check(a.won === false && v.won === true, 'the Headframe falls: Vex sees a win and Ada sees a loss');
  if (SHOTS) { await V.evaluate(() => { __ore.game.noRender = false; }); await sleep(1500); await V.screenshot({ path: `${SHOTS}/versus-end.jpg`, type: 'jpeg', quality: 88 }); }
  await b.close();
} catch (e) { console.log('ERROR', e); fail.push('exception'); }
srv.kill(); if (srvLog.includes('crashed') || srvLog.includes('bad command')) { console.log(srvLog.slice(0, 3000)); fail.push('server errors'); }
console.log(fail.length ? `\n${fail.length} FAILED` : '\nALL PASSED'); process.exit(fail.length ? 1 : 0);

// The delay read-out in a real page (stage 12, src/netping.ts), and another player's movement state reaching it (src/netmove.ts).
// Ada plays in a browser and makes the lobby; Vex is a plain WebSocket client on the far side. Once the match runs, Ada's corner shows the
// delay to the server as a number of milliseconds (and a graph when the option asks for one, nothing when it is off), the server tells
// her page Vex's delay too (the Tab scoreboard's hook), and Vex crouching and jumping shows on her screen.
// Run with: npm run build && node test/online/ping-page.mjs
import { createRequire } from 'node:module';
import { server, client, sleep, checker } from './lib.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const { check, done, fail } = checker();
const S = await server(8161, { ORE_TRUCE: '1', ORE_WIRE_FOG: '0' /* Ada's page is sent Vex's body wherever it is */ }), URL = S.http + '/';
const until = (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
let b;
try {
  b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const A = await b.newPage({ viewport: { width: 1280, height: 720 } }); A.setDefaultTimeout(120000);
  A.on('pageerror', e => { console.log('[Ada pageerror]', e.message.slice(0, 400)); fail.push('page error'); });
  await A.goto(URL); await A.waitForFunction('window.__ore'); await A.evaluate(() => { __ore.setFree(true); __ore.game.noRender = true; __ore.unlock(); document.getElementById('mName').value = 'Ada'; });
  await A.click('#mCreate'); await A.waitForFunction(() => document.getElementById('mCodeShow').textContent.length === 5);
  const code = await A.evaluate(() => document.getElementById('mCodeShow').textContent);
  const V = await client(S.url, 'Vex'); V.send({ t: 'join', code, name: 'Vex' }); await V.wait(m => m.t === 'lobby' && m.code === code);
  V.send({ t: 'team', v: 1 }); V.send({ t: 'ready', v: true }); await A.waitForFunction(() => !document.getElementById('mStart').disabled); await A.click('#mStart');
  const bV = await V.wait(m => m.t === 'begin', 30000);
  check(await until(A, () => __ore.game.net && __ore.game.me && __ore.game.units.length > 6, null, 60000), 'the match starts with Ada in a body');
  await A.evaluate(() => { __ore.game.noRender = true; });   // the match's own game: software rendering would stall the page for seconds a frame
  if (process.env.DBG) for (let i = 0; i < 6; i++) { console.log('dbg', await A.evaluate(() => new Promise(res => { const t0 = performance.now(); let n = 0; const f = () => { n++; if (performance.now() - t0 > 2000) { const s = __ore.net12.ping(); res(JSON.stringify({ fps: n / 2, net: !!__ore.game.net, open: __ore.game.net?.open, phase: __ore.game.phase, ms: s?.ms, heard: s?.heard, last: s?.last.join(''), out: s?.out.length, nr: __ore.game.noRender })); } else requestAnimationFrame(f); }; f(); }))); }
  // Vex answers the server's delay questions too, so the server has a delay to pass on for Vex
  const vPing = setInterval(() => { try { V.send({ t: 'pi', n: 1, ms: 42 }); } catch (e) { /* closed */ } }, 400);
  // the read-out: wait on the page's own state, not on a clock
  check(await until(A, () => { const e = document.getElementById('ping'); return !e.hidden && /^\d+ ms/.test(e.textContent.trim()); }), `the corner shows the delay as a number: "${await A.evaluate(() => document.getElementById('ping').textContent.trim())}"`);
  // a page on software rendering stalls while the match loads, and the delay it measures includes the stall: wait for it to settle
  const settled = await until(A, () => { const s = __ore.net12.ping(); return !!s && s.ms >= 0 && s.ms < 1000 && document.getElementById('pingWarn').hidden; }, null, 240000);
  const ms = await A.evaluate(() => parseInt(document.getElementById('ping').textContent, 10));
  check(settled && ms >= 0 && ms < 1000, `a local server's delay settles under a second (${ms} ms), with no warning line`);
  // the warning line: the page told its delay is 400 ms for more than 3 s of its own clock
  const warned = await A.evaluate(() => new Promise(res => { const s = __ore.net12.ping(), t0 = performance.now(); const go = () => { s.ms = 400; const w = document.getElementById('pingWarn'); if (!w.hidden) return res(w.textContent); if (performance.now() - t0 > 20000) return res(''); requestAnimationFrame(go); }; go(); }));
  check(/High delay/.test(warned), `a delay over 150 ms held for 3 s shows the warning line ("${warned}")`);
  // the server passes each player's told delay on: Vex said 42 ms
  const idV = V.last('lobby').you; const peer = await A.evaluate(id => { const n = __ore.game.net; return new Promise(res => { const t0 = performance.now(), go = () => { const p = __ore.net12.ping()?.peers || null; if (p && p[id] === 42) return res(42); if (performance.now() - t0 > 8000) return res(p ? JSON.stringify(p) : 'none'); setTimeout(go, 100); }; go(); }); }, idV);
  check(peer === 42, `the server tells Ada's page Vex's delay, for the scoreboard (${peer})`);
  // the graph, and off
  await A.evaluate(() => { __ore.opts.OPT.ping = 2; });
  check(await until(A, () => !document.querySelector('#ping canvas').hidden, null, 5000), 'Number and graph shows the graph');
  await A.evaluate(() => { __ore.opts.OPT.ping = 0; });
  check(await until(A, () => document.getElementById('ping').hidden, null, 5000), 'Off hides the read-out');
  await A.evaluate(() => { __ore.opts.OPT.ping = 1; });
  // Vex crouches, then jumps, standing where Vex's body is: the pose reaches Ada's screen
  const mine = V.last('s').u.find(r => r[0] === bV.unit), vx = mine[3], vz = mine[4], rep = (bits, foot) => V.send({ t: 'in', me: [vx, vz, 0, 0, 0, 0, bits, foot], c: [] });
  check(await until(A, id => !!__ore.game.uById.get(id), bV.unit, 15000), 'Ada\'s page is sent Vex\'s body');
  const crouch = setInterval(() => rep(2, 0), 50);
  check(await until(A, id => { const u = __ore.game.uById.get(id); return !!u && __ore.net12.bits(u) === 2 && __ore.net12.squash(u) < .7; }, bV.unit, 15000), 'Vex crouching shows on Ada\'s screen (crouch bit set, hit shapes squashed)');
  clearInterval(crouch); const jump = setInterval(() => rep(1, 10), 50);
  check(await until(A, id => { const u = __ore.game.uById.get(id); return !!u && __ore.net12.bits(u) === 1 && __ore.net12.lift(u) === 1; }, bV.unit, 15000), 'Vex jumping shows on Ada\'s screen (lifted a metre)');
  clearInterval(jump); clearInterval(vPing);
  const hz = await (await fetch(S.http + '/healthz')).text(); check(/rewound hit claims: \{/.test(hz), `the server's health page counts rewound claims (${hz.split('\n').find(l => l.startsWith('rewound')) || 'missing'})`);
} catch (e) { console.log('ERROR', e); fail.push('exception'); }
try { await b?.close(); } catch (e) { /* gone */ }
if (process.env.DBG) console.log(S.log().slice(0, 4000)); S.stop(); if (/crashed|bad command/.test(S.log())) { console.log(S.log().slice(0, 3000)); fail.push('server errors'); }
done('delay read-out');

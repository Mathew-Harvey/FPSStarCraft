// Stage 14 in the browser: with the key hints on, the hint strip along the bottom never covers the kit row, the health box or the ammo box,
// for every seat body (each vehicle and flier in src/seats.ts SEAT) at 1280x720 and 1920x1080, with a squad near (so the strip has its squad
// keys and wraps to a second line where it must). Each box is the bounding box of the element as drawn; two boxes overlap when they share
// more than one pixel each way. Run with: npm run build && node test/hintroom.mjs   (SHOTS=dir saves one picture a side; SIDES=1 runs only the Veyl)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { testPage } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const url = await testPage(), SHOTS = process.env.SHOTS || ''; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const NAMES = ['Ironhold', 'Veyl', 'Gloam'];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
try {
  for (const side of (process.env.SIDES || '0,1,2').split(',').map(Number)) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(900000);
    p.on('pageerror', e => { console.log('[pageerror]', e.message.slice(0, 300)); fail.push('page error'); });
    await p.goto(url); await p.waitForFunction('window.__ore && __ore.game');
    await p.evaluate(() => localStorage.setItem('ore-else', JSON.stringify({ q: 1, hn: 3, hm: 'always' }))); await p.reload(); await p.waitForFunction('window.__ore && __ore.game');
    await p.evaluate(s => { __ore.setFree(true); __ore.pickSide(s, 1); __ore.pickMap(0); __ore.start(); }, side);
    await p.waitForFunction(() => !document.getElementById('artLoad') && __ore.game.me, null, { timeout: 900000 });
    const kinds = await p.evaluate(side => {
      const g = __ore.game; g.introT = 0; g.hourFix = 15; g.wxFix = 'clear'; g.truce = true; const H0 = __ore.split()?.host; if (H0) H0.truce = true;
      window.step = n => { const g = __ore.game; for (let i = 0; i < n; i++) { if (g.phase === 'card') g.phase = 'play'; __ore.split()?.frame(1 / 30); g.noRender = i < n - 1; g.update(1 / 30); } g.noRender = false; };
      step(20); const U = __ore.reg.UNIT; return Object.keys(__seats.SEAT).filter(k => U[k] && U[k].team === side);
    }, side);
    for (const [w, h] of [[1280, 720], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      for (const kind of kinds) {
        const r = await p.evaluate(kind => {
          const g = __ore.game, H = __ore.split()?.host || g, me0 = g.me, hq = g.buildings.find(b => b.team === g.myTeam) || me0;
          const u = H.spawn(kind, g.myTeam, hq.pos.x + 30, hq.pos.z + 30); if (__ore.reg.UNIT[kind].air) u.alt = 4;
          if (!H.units.some(x => x.alive && x.team === g.myTeam && x.id !== u.id && x.kind !== 'rigger' && x.kind !== 'tender' && x.kind !== 'grazer')) H.spawn(['linesman', 'cantor', 'snapper'][g.myTeam % 3], g.myTeam, u.pos.x + 4, u.pos.z + 4);
          step(6); const me = g.uById?.get(u.id) || g.units.find(x => x.id === u.id) || u; g.jumpCd = 0; g.possess(me, true); g.phase = 'play'; step(20);
          const box = id => { const e = document.getElementById(id); if (!e || e.hidden || !e.getClientRects().length || getComputedStyle(e).display === 'none') return null; const c = e.getBoundingClientRect(); return c.width > 0 && c.height > 0 ? [c.left, c.top, c.right, c.bottom] : null; };
          return { me: g.me.kind, hint: box('hint'), lines: (() => { const e = document.getElementById('hint'); const ys = new Set([...e.children].map(c => Math.round(c.getBoundingClientRect().top))); return ys.size; })(), abil: box('abil'), who: box('who'), ammo: box('ammo') };
        }, kind);
        const hit = (a, c) => a && c && Math.min(a[2], c[2]) - Math.max(a[0], c[0]) > 1 && Math.min(a[3], c[3]) - Math.max(a[1], c[1]) > 1;
        const bad = ['abil', 'who', 'ammo'].filter(k => hit(r.hint, r[k]));
        // a Shard is driven as its Lyre (taking one puts the player in the Lyre that sent it): the boxes are then the Lyre's
        check((r.me === kind || (kind === 'shard' && r.me === 'lyre')) && !!r.hint && !!r.abil && !bad.length, `${NAMES[side]} ${kind} at ${w}x${h}: the hint strip (${r.lines} line${r.lines > 1 ? 's' : ''}, ${r.hint ? r.hint.map(Math.round).join(',') : 'not shown'}) covers ${bad.length ? bad.map(k => k + ' ' + r[k].map(Math.round).join(',')).join(' and ') : 'nothing'}${r.me !== kind ? ` (driving a ${r.me}, not a ${kind})` : !r.abil ? ' (no kit row shown)' : ''}`);
      }
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/hintroom-${NAMES[side].toLowerCase()}-${w}.jpg`, type: 'jpeg', quality: 85 });
    }
    await p.close();
  }
} finally { await b.close(); }
console.log(fail.length ? `FAILED ${fail.length}: ${fail.join(' | ')}` : 'all hint room checks passed'); process.exit(fail.length ? 1 : 0);

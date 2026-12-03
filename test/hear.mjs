// Stage 8b in the browser (src/feel.ts, src/hud.ts feel(), src/hitfx.ts freeze): for one body of each side, in a skirmish,
//  - low health: under 30% the screen edge darkens (--low on the hurt layer and its ::before drawn), and it clears when health comes back;
//  - the kill freeze: the same number of frames moves the match clock (g.time) by the same amount with and without a kill by the
//    driven body in them, while the freeze is seen holding on a drawn frame;
//  - the death card: a staged fight with one enemy body 12 m away (three hits out, three in, then the killing hit) shows a card that names
//    the killer's kind and the distance, and says "You dealt A, took B" with A the sum of the numbers that came up over the enemy and B all
//    the health (and shield) the body had; the card is gone once the next body is taken.
// Run with: npm run build && node test/hear.mjs   (SHOTS=dir saves frames of low health and the death card per side)
import { createRequire } from 'node:module';
import { serveDist } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const page = (await serveDist()) + 'play.html', SHOTS = process.env.SHOTS || '';
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
// One browser per side, closed before the next (this machine is short of memory). A page that dies under it is run again once: a crash is
// not a result.
const launch = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
let b = null;

async function open(side, kind) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(600000);
  p.on('pageerror', e => { console.log('[pageerror]', e.message.slice(0, 400)); fail.push('page error'); }); p.on('crash', () => console.log('[page crashed: '+side+']'));
  await p.goto(page); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(() => localStorage.setItem('ore-else', JSON.stringify({ q: 1, hn: 3 }))); await p.reload(); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(s => { __ore.setFree(true); __ore.pickSide(s, 1); __ore.pickMap(0); __ore.start(); }, side);
  await p.waitForFunction(() => !document.getElementById('artLoad') && __ore.game.me, null, { timeout: 900000 });
  await p.evaluate(kind => {
    const g = __ore.game, H = () => __ore.split()?.host || __ore.game; g.introT = 0; g.hourFix = 15; g.wxFix = 'clear'; g.truce = true; H().truce = true;
    // `pin` holds a host body's health where a check put it, through every update (the page's own loop runs between the checks too)
    window.pin = null; const hu = H(), up0 = hu.update.bind(hu); hu.update = dt => { const q = window.pin; if (q && q.u.alive) { q.u.hp = q.hp; if (q.sh != null) q.u.shield = q.sh; } const f = window.stand; if (f && f.u.alive) { f.u.pos.x = f.x; f.u.pos.z = f.z; } return up0(dt); };
    window.step = (n, draw = 1) => { const g = __ore.game; for (let i = 0; i < n; i++) { if (g.phase === 'card') g.phase = 'play'; __ore.split()?.frame(1 / 30); g.noRender = draw === 2 ? false : i < n - 1; g.update(1 / 30); } g.noRender = false; };
    step(30);
    const me0 = g.me, hq = g.buildings.find(b => b.team === me0.team), eh = g.buildings.find(b => b.team !== me0.team && b.alive);
    let dx = eh.pos.x - hq.pos.x, dz = eh.pos.z - hq.pos.z; const L = Math.hypot(dx, dz); dx /= L; dz /= L;
    const u0 = H().spawn(kind, me0.team, hq.pos.x + dx * 30, hq.pos.z + dz * 30); step(10); const me = g.uById?.get(u0.id) || u0; g.possess(me, true); g.phase = 'play'; step(4);
    window.W = { dx, dz, foeT: eh.team };
    window.face = () => { const g = __ore.game; g.yaw = Math.atan2(W.dx, W.dz); g.pitch = -.05; g.lmb = g.rmb = false; g.mdx = g.mdy = 0; };
    face(); for (let i = 0; i < 9; i++) { step(30); face(); }
    /** The host's copy of a body (the same body offline), and the page's copy of a host body. */
    window.hostOf = u => H() === __ore.game ? u : H().units.find(x => x.id === u.id) || u; window.pageOf = u => __ore.game.uById?.get(u.id) || u;
    /** An enemy fighter `d` m ahead of the driven body, made on the host, with a lot of health so it outlives the hits. */
    window.foe = (d, hp = 5000) => { const g = __ore.game, h = H(), me = g.me, have = h.units.find(u => u.alive && u.team === W.foeT && ['lancer', 'linesman', 'snapper', 'quillback'].includes(u.kind));
      const e = h.spawn(have ? have.kind : 'snapper', W.foeT, me.pos.x + W.dx * d, me.pos.z + W.dz * d); e.hp = e.maxHp = hp; return e; };
  }, kind);
  await p.mouse.move(800, 450); await p.waitForTimeout(400);
  return p;
}
/** A frame saved: the canvas's own pixels laid over the page under the HUD for the shot (the screenshot alone can miss the 3D). */
async function snap(p, name) {
  if (!SHOTS) return;
  await p.evaluate(() => { const g = __ore.game; face(); g.noRender = false; g.update(1 / 30); const c = document.querySelector('canvas'), r = c.getBoundingClientRect(), im = document.createElement('img'); im.id = 'snapimg'; im.src = c.toDataURL('image/jpeg', .92);
    Object.assign(im.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', pointerEvents: 'none', zIndex: getComputedStyle(c).zIndex === 'auto' ? '0' : getComputedStyle(c).zIndex }); c.after(im);
    return new Promise(res => im.complete ? res() : (im.onload = res)); });
  await p.screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 90 }); await p.evaluate(() => document.getElementById('snapimg')?.remove()); console.log('saved', `${SHOTS}/${name}.jpg`);
}

const ONLY = process.env.SIDE;   // SIDE=1 runs only the Veyl body
for (const [side, kind] of [[0, 'linesman'], [1, 'lancer'], [2, 'quillback']]) for (let tries = 0; ONLY == null || +ONLY === side; tries++) {
  const n0 = fail.length; b = await launch();
  try {
    const p = await open(side, kind);
    // ---- low health
    const low = async on => { for (let i = 0; i < 40; i++) { await p.waitForTimeout(250); const o = await p.evaluate(() => +getComputedStyle(document.getElementById('hurt'), '::before').opacity); if (on ? o > .5 : o < .05) break; } return p.evaluate(() => { const h = document.getElementById('hurt'); return { v: +h.style.getPropertyValue('--low') || 0, before: +getComputedStyle(h, '::before').opacity, hp: __ore.game.me.hp, max: __ore.game.me.maxHp }; }); };
    let r = await low(false); check(r.v === 0 && r.before < .05, `${kind}: at full health the edge is clear (--low ${r.v}, drawn ${r.before.toFixed(2)})`);
    await p.evaluate(() => { const u = hostOf(__ore.game.me); window.pin = { u, hp: u.maxHp * .18, sh: u.maxShield > 0 ? 0 : null }; step(6); face(); step(1); });
    r = await low(true); check(r.v > .5 && r.before > .5, `${kind}: at ${Math.round(r.hp / r.max * 100)}% health the edge darkens (--low ${r.v}, drawn ${r.before.toFixed(2)})`);
    await snap(p, `low-${kind}`);
    await p.evaluate(() => { const u = hostOf(__ore.game.me); window.pin = { u, hp: u.maxHp, sh: u.maxShield > 0 ? u.maxShield : null }; step(6); face(); step(1); });
    r = await low(false); check(r.v === 0 && r.before < .05, `${kind}: back at ${Math.round(r.hp / r.max * 100)}% health it clears (--low ${r.v}, drawn ${r.before.toFixed(2)})`);
    await p.evaluate(() => { window.pin = null; });
    // ---- the kill freeze leaves the match clock alone
    r = await p.evaluate(() => {
      const g = __ore.game, N = 12, run = kill => { const e = kill ? foe(8, 1) : null; step(3); const t0 = g.time; let held = 0;
        for (let i = 0; i < N; i++) { if (kill && i === 1) g.damage(pageOf(e), 50, g.me); face(); step(1, 2); if (g.fx.holding()) held++; } return { dt: g.time - t0, held, dead: e ? !hostOf(e).alive : null }; };
      return { plain: run(false), kill: run(true), N };
    });
    check(r.kill.dead && r.kill.held > 0, `${kind}: a kill by the driven body holds the frame (${r.kill.held} of ${r.N} drawn frames held)`);
    check(Math.abs(r.kill.dt - r.plain.dt) < 1e-9 && Math.abs(r.plain.dt - r.N / 30) < 1e-6, `${kind}: ${r.N} frames move the match clock ${r.plain.dt.toFixed(4)} s without a kill and ${r.kill.dt.toFixed(4)} s with one (${(r.N / 30).toFixed(4)} s each)`);
    // ---- the death card
    r = await p.evaluate(() => {
      const g = __ore.game, h = __ore.split()?.host || g, me = g.me, mh = hostOf(me), e = foe(12), shown = []; window.stand = { u: e, x: e.pos.x, z: e.pos.z };   // the enemy stays where it was put, so the distance is known
      const d0 = __ore.hud.damage.bind(__ore.hud); __ore.hud.damage = (pos, txt, c) => { shown.push(+String(txt).replace('CRIT ', '')); return d0(pos, txt, c); };
      step(2); face(); const ep = pageOf(e); for (let i = 0; i < 3; i++) { g.damage(ep, 20 + i * 3, g.me); step(2); }
      __ore.hud.damage = d0;
      const life = mh.hp + (mh.shield || 0), dist = Math.hypot(e.pos.x - mh.pos.x, e.pos.z - mh.pos.z);
      for (let i = 0; i < 3; i++) { h.damage(mh, 9, e); step(2); } h.damage(mh, 1e5, e); step(4); face(); step(1); window.stand = null; const ec = pageOf(e), seen = Math.hypot(ec.pos.x - me.pos.x, ec.pos.z - me.pos.z);
      return { text: __ore.hud.deathText(), shown, dealt: shown.reduce((a, b) => a + b, 0), life, dist, seen, name: __ore.reg.UNIT[e.kind].name, alive: mh.alive, dead: document.getElementById('hud').classList.contains('dead'), id: me.id };
    });
    const m = /You dealt (\d+), took (\d+)\./.exec(r.text), far = /from (\d+) m/.exec(r.text);
    check(!r.alive && r.dead && !!m, `${kind}: dead, and the death card shows: ${JSON.stringify(r.text)}`);
    check(new RegExp(`Killed by an? ${r.name}'s`).test(r.text) && far && Math.abs(+far[1] - r.dist) <= 1 && Math.abs(+far[1] - r.seen) <= 1, `${kind}: it names the killer (${r.name}) and how far (${far?.[1]} m; ${r.dist.toFixed(1)} m on the match host, ${r.seen.toFixed(1)} m on this page)`);
    check(m && Math.abs(+m[1] - r.dealt) <= 1, `${kind}: "dealt ${m?.[1]}" is the numbers that came up over the enemy (${r.shown.join(' + ')} = ${r.dealt})`);
    check(m && Math.abs(+m[2] - r.life) <= 1, `${kind}: "took ${m?.[2]}" is all the health and shield the body had (${r.life.toFixed(1)})`);
    await snap(p, `death-${kind}`);
    r = await p.evaluate(id => { for (let i = 0; i < 40 && (__ore.game.me?.id === id || !__ore.game.me?.alive); i++) step(10); step(2); return { text: __ore.hud.deathText(), next: __ore.game.me?.id !== id }; }, r.id);
    check(r.next && r.text === '', `${kind}: the card is gone once the next body is taken (${r.next ? 'new body' : 'no new body'}${r.text ? ', still shows ' + JSON.stringify(r.text) : ''})`);
    await p.close(); await b.close(); break;
  } catch (e) {
    await b.close().catch(() => {});
    if (!/closed|crash/i.test(String(e)) || tries >= (+process.env.TRIES || 1)) throw e;
    console.log(`[the ${kind} page died (${String(e).split('\n')[0]}); its checks are run again]`); fail.length = n0;
  }
}
console.log(fail.length ? `FAILED ${fail.length}: ${fail.join(' | ')}` : 'all hear-and-feel browser checks passed'); process.exit(fail.length ? 1 : 0);

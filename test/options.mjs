// Stage 10, in a browser at 1280x720: the Options page's sections each open (with a Reset this section button), the crosshair preview
// changes with the shape, the crosshair from Options is drawn in play, a colour set changes the health bar colours, subtitles show a line for a
// staged sound, the frame counter shows a number, and a simulated controller (navigator.getGamepads overridden) moves and turns the driven
// body and fires. Waits are on the match's own clock or on a condition, never on a fixed time.
// Run with: npm run build && node test/options.mjs   (SHOTS=dir saves pictures of each section and of play)
import { createRequire } from 'node:module';
import { serveDist } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const page = (await serveDist()) + 'play.html', SHOTS = process.env.SHOTS || '';
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(600000);
  p.on('pageerror', e => { console.log('FAIL page error: ' + e.message.slice(0, 300)); fail.push('page error'); });
  const until = (fn, arg, ms = 300000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 250 }).then(() => true, () => false);
  await p.goto(page); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(() => localStorage.setItem('ore-else', JSON.stringify({ q: 1, hn: 3 }))); await p.reload(); await p.waitForFunction('window.__ore && __ore.game');

  // ---- the sections
  await p.evaluate(() => { document.querySelector('button[data-to="opts"]').click(); });
  const secs = await p.evaluate(() => [...document.querySelectorAll('.otabs button')].map(b => b.dataset.sec));
  check(secs.join() === 'keys,mouse,pad,cross,video,sound,aids', `Options has seven sections in order: ${secs.join(', ')}`);
  for (const s of secs) {
    const r = await p.evaluate(s => { document.querySelector(`.otabs button[data-sec="${s}"]`).click(); const el = document.querySelector(`section.osec[data-sec="${s}"]`), shown = [...document.querySelectorAll('section.osec')].filter(e => !e.hidden).map(e => e.dataset.sec);
      const rect = el.getBoundingClientRect(); return { shown, h: rect.height, reset: !!el.querySelector('.oreset'), rows: el.querySelectorAll('.orow, .row, .binds').length, undesc: [...el.querySelectorAll('.orow')].filter(r => !r.querySelector('small')?.textContent.trim()).length }; }, s);
    check(r.shown.length === 1 && r.shown[0] === s && r.h > 60 && r.reset && r.rows > 0 && r.undesc === 0, `section ${s} opens alone with ${r.rows} rows, each described, and a Reset button (${JSON.stringify(r)})`);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/options-${s}.jpg`, type: 'jpeg', quality: 85 });
  }
  // ---- stage 14: the controller buttons are listed and can be moved: press the action's button, then the controller button
  // (textContent: the text as written, as the labels are drawn in capitals)
  const pl = await p.evaluate(() => { document.querySelector('.otabs button[data-sec="pad"]').click(); const rows = [...document.querySelectorAll('#padBinds .padrow')].map(r => r.textContent.replace(/\s+/g, ' ')); return rows; });
  const want = ['Charged move', 'Ping', 'Call-out wheel', 'scoreboard', 'Send the squad', 'take the body offered', 'Skip the best moment replay', 'Command view'];
  check(pl.length >= 19 && want.every(w => pl.some(r => r.includes(w))) && pl.some(r => /Charged move.*LB \+ RB/.test(r)), `Options lists ${pl.length} controller buttons, the charged move on LB + RB (${want.filter(w => !pl.some(r => r.includes(w))).join(', ') || 'all there'})`);
  await p.evaluate(() => { window.PADO = { connected: true, id: 'test pad', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [PADO];
    document.querySelector('#padBinds .padb[data-pad="ping"]').click(); });
  // Y is held for three seconds, then let go (the bind is taken when the button comes back up): the page reads the controller once a frame,
  // and on a slow machine a frame can be longer than a short press, which was then never seen
  await p.waitForTimeout(200); await p.evaluate(() => { PADO.buttons[3] = { pressed: true, value: 1 }; }); await p.waitForTimeout(3000); await p.evaluate(() => { PADO.buttons[3] = { pressed: false, value: 0 }; });
  const rb = await until(() => /Y/.test(document.querySelector('#padBinds .padb[data-pad="ping"]')?.textContent || ''), null, 20000);
  const rbs = await p.evaluate(() => ({ ping: document.querySelector('#padBinds .padb[data-pad="ping"]').textContent, e: document.querySelector('#padBinds .padb[data-pad="e"]').textContent, pb: JSON.parse(localStorage.getItem('ore-else') || '{}').pb || {} }));
  check(rb && rbs.e.includes('D-pad up') && rbs.pb.ping === '3' && rbs.pb.e === '12', `pressing Y moves the ping onto Y, ability two takes the ping's old D-pad up, and both are saved (${JSON.stringify(rbs)})`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/options-pad-buttons.jpg`, type: 'jpeg', quality: 85 });
  await p.evaluate(() => { navigator.getGamepads = () => []; });
  // ---- the crosshair preview follows the shape
  const pv = await p.evaluate(() => { document.querySelector('.otabs button[data-sec="cross"]').click(); const a = document.getElementById('xhPrevD').innerHTML; const sel = document.getElementById('o_xhShape'); sel.value = '5'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    const b2 = document.getElementById('xhPrevD').innerHTML; const c = document.getElementById('o_xhColor'); c.value = '#00ff66'; c.dispatchEvent(new Event('input', { bubbles: true })); const c2 = document.getElementById('xhPrevD').innerHTML; return { a: a.length, changed: a !== b2, circle: /circle/.test(b2), green: /#00ff66/.test(c2), opt: __ore.opts.OPT.xhShape, code: document.getElementById('xhCode').value }; });
  check(pv.changed && pv.circle && pv.green && pv.opt === 5, `the crosshair preview changes with the shape and the colour (code ${pv.code})`);
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('ore-else') || '{}').op || {});
  check(saved.xhShape === 5 && saved.xhColor === '#00ff66', `the crosshair is saved with the other settings (${JSON.stringify(saved)})`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/options-cross-edited.jpg`, type: 'jpeg', quality: 85 });

  // ---- into a match as Ironhold, a Linesman 30 m out, foes ahead
  await p.evaluate(() => { __ore.setFree(true); __ore.pickSide(0, 1); __ore.pickMap(0); __ore.start(); });
  await p.waitForFunction(() => !document.getElementById('artLoad') && __ore.game.me, null, { timeout: 900000 });
  await p.evaluate(() => {
    const g = __ore.game; g.introT = 0; g.hourFix = 15; g.wxFix = 'clear'; g.truce = true;
    const me0 = g.me, hq = g.buildings.find(b => b.team === me0.team), eh = g.buildings.find(b => b.team !== me0.team && b.alive);
    let dx = eh.pos.x - hq.pos.x, dz = eh.pos.z - hq.pos.z; const L = Math.hypot(dx, dz); dx /= L; dz /= L; window.DIR = [dx, dz];
    const me = g.spawn('linesman', me0.team, hq.pos.x + dx * 30, hq.pos.z + dz * 30); g.possess(me, true); g.phase = 'play';
    const foe = g.spawn('cantor', eh.team, me.pos.x + dx * 14, me.pos.z + dz * 14); foe.hp = foe.maxHp * .6; foe.cd = 99; window.FOE = foe;
    g.yaw = Math.atan2(dx, dz); g.pitch = -.03;
  });
  const t0 = await p.evaluate(() => __ore.game.time); await until(t => __ore.game.time > t + 1.5, t0);
  const xh = await p.evaluate(() => { const e = document.getElementById('ccross'); return { shown: !e.hidden && getComputedStyle(e).display !== 'none', svg: /circle/.test(e.innerHTML), old: getComputedStyle(document.getElementById('cross'), '::before').display }; });
  check(xh.shown && xh.svg && xh.old === 'none', `the Options crosshair is drawn in play and the game's own lines are hidden (${JSON.stringify(xh)})`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/play-cross-circle.jpg`, type: 'jpeg', quality: 85 });

  // ---- colour set changes the enemy health bar colour
  const barCol = () => p.evaluate(() => { const e = [...document.querySelectorAll('.hb.e i')].find(i => i.offsetParent); return e ? getComputedStyle(e).backgroundColor : ''; });
  await until(() => [...document.querySelectorAll('.hb.e i')].some(i => i.offsetParent));
  const c0 = await barCol(); await p.evaluate(() => { __ore.opts.OPT.colors = 2; __ore.opts.apply(); }); const tc = await p.evaluate(() => __ore.game.time); await until(t => __ore.game.time > t + .3, tc); const c2 = await barCol();
  check(c0 && c2 && c0 !== c2, `the green-weak colour set changes the enemy health bar from ${c0} to ${c2}`);
  await p.evaluate(() => { __ore.opts.OPT.colors = 0; __ore.opts.apply(); });

  // ---- subtitles for a staged sound: footsteps to the left, through the placed-sound system
  await p.evaluate(() => { __ore.opts.OPT.subs = 2; __ore.opts.apply(); });
  // the ear faces (dx, dz); the sound system's right is (-dz, dx) so a source at (dz, -dx) × 6 m is on the left
  const sub = await p.evaluate(async () => { const g = __ore.game, me = g.me, [dx, dz] = DIR, P = me.pos.clone(); P.x += dz * 6; P.z += -dx * 6;
    g.vol(P); __ore.sounds.sfx.step(false); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return document.querySelector('#hud #subs').textContent; });
  check(/footsteps/.test(sub), `subtitles show a line for a staged sound: "${sub}"`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/play-subtitles.jpg`, type: 'jpeg', quality: 85 });
  await p.evaluate(() => { __ore.game.feed('Quartermaster', 'Mind the seam, it is rich.', ''); });
  await p.waitForFunction(() => /Quartermaster/.test(document.querySelector('#hud #subs').textContent), null, { timeout: 30000, polling: 40 }).catch(() => {});   // the line is drawn on the next frame
  const say = await p.evaluate(() => { const e = document.querySelector('#hud #subs'), r = e.getBoundingClientRect(); return (e.hidden || !r.height ? 'NOT SHOWN: ' : '') + e.textContent; });
  check(/Quartermaster/.test(say) && /seam/.test(say) && !/NOT SHOWN/.test(say), `subtitles show a spoken line: "${say}"`);

  // ---- the frame counter
  await p.evaluate(() => { __ore.opts.OPT.fps = 2; __ore.opts.apply(); });
  check(await until(() => /^\d+ fps · [\d.]+ ms · 95% [\d.]+ ms/.test(document.getElementById('fps').textContent)), `the frame counter shows a number: "${await p.evaluate(() => document.getElementById('fps').textContent)}"`);
  const fr = await p.evaluate(() => { const r = document.getElementById('fps').getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
  check(fr.r < 1280 * .2 || fr.t > 720 * .8, `the frame counter sits outside the middle 60% (${JSON.stringify(fr)})`);

  // ---- HUD text at 1280x720: every visible line of text in the HUD is drawn at least 12 px tall (font size times the HUD's scale)
  const small = await p.evaluate(() => { const sc = __ore.hud.scale, out = new Map();
    for (const e of document.querySelectorAll('#hud *')) { if (!e.offsetParent || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      const px = parseFloat(cs.fontSize) * sc; if (px < 11.95) { const k = (e.id ? '#' + e.id : '') + '.' + [...e.classList].join('.') + ' ' + e.tagName.toLowerCase() + ' in ' + (e.parentElement.id || e.parentElement.className.split(' ')[0]); out.set(k, Math.min(out.get(k) ?? 99, +px.toFixed(1))); } }
    return { sc, list: [...out.entries()].slice(0, 12) }; });
  check(small.list.length === 0, `HUD text at 1280x720 (scale ${small.sc.toFixed(2)}) is at least 12 px tall${small.list.length ? ': under 12 px: ' + small.list.map(([k, v]) => k + ' ' + v + 'px').join(', ') : ''}`);

  // ---- a simulated controller: the left stick moves, the right stick turns, RT fires
  await p.evaluate(() => { const g = __ore.game; FOE.alive && (FOE.hp = FOE.maxHp); window.PAD = { connected: true, id: 'test pad', mapping: 'standard', axes: [0, -1, .9, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [PAD];
    window.PAD0 = { x: g.me.pos.x, z: g.me.pos.z, yaw: g.yaw, ammo: g.ammo, t: g.time }; });
  const moved = await until(() => { const g = __ore.game; return Math.hypot(g.me.pos.x - PAD0.x, g.me.pos.z - PAD0.z) > 1.5 && Math.abs(g.yaw - PAD0.yaw) > .3; });
  const mv = await p.evaluate(() => { const g = __ore.game; return { d: Math.hypot(g.me.pos.x - PAD0.x, g.me.pos.z - PAD0.z).toFixed(2), turn: (g.yaw - PAD0.yaw).toFixed(2), glyph: __ore.opts.INPUT.pad, hint: document.getElementById('hint')?.textContent?.slice(0, 80) }; });
  check(moved, `the left stick moves the body and the right stick turns it (${mv.d} m, ${mv.turn} rad)`);
  check(mv.glyph, 'the controller counts as the last device used');
  await p.evaluate(() => { PAD.axes = [0, 0, 0, 0]; PAD.buttons[7] = { pressed: true, value: 1 }; window.AM0 = __ore.game.ammo; });
  const fired = await until(() => __ore.game.ammo < AM0 || __ore.game.reloadT > 0);
  check(fired, `RT fires (ammo ${await p.evaluate(() => AM0 + ' → ' + __ore.game.ammo)})`);
  // the moved ping works in play: Y pings what the player aims at
  await p.evaluate(() => { PAD.buttons[7] = { pressed: false, value: 0 }; window.PN0 = __ore.flow.pingsNow(__ore.game).length; __ore.game.pitch = -.15; PAD.buttons[3] = { pressed: true, value: 1 }; });
  const pinged = await until(() => __ore.flow.pingsNow(__ore.game).length > PN0, null, 30000);
  check(pinged, 'after the move, Y on the controller pings in play');
  await p.evaluate(() => { PAD.buttons[3] = { pressed: false, value: 0 }; });
  // Reset this section puts every controller button back
  const back = await p.evaluate(() => { const r = document.querySelector('section.osec[data-sec="pad"] .oreset'); r.click(); return { ping: document.querySelector('#padBinds .padb[data-pad="ping"]').textContent, pb: JSON.parse(localStorage.getItem('ore-else') || '{}').pb || {} }; });
  check(back.ping === 'D-pad up' && !Object.keys(back.pb).length, `Reset this section puts the controller buttons back (${JSON.stringify(back)})`);
  await p.evaluate(() => { PAD.buttons[7] = { pressed: false, value: 0 }; navigator.getGamepads = () => []; });
} finally { await b.close(); }
console.log(fail.length ? `${fail.length} FAILED: ${fail.join('; ')}` : 'all options page checks pass'); process.exit(fail.length ? 1 : 0);

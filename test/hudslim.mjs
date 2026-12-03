// The slim first person HUD (src/hud.ts slim(), src/style.css "slim HUD", Options in src/main.ts): in steady first person play the HUD's
// boxes cover under 8% of the screen at 1600x900, 1920x1080 and 1280x720 for one body of each side, nothing but the crosshair sits in the middle 60% of
// the width and height, and a rifle at rest covers under 12% of the screen. Then the Options rows: the key hints switch, the HUD size slider,
// the field of view at 120 (kept, saved, and the gun drawn the same size), and the banner and objectives opening again when they change.
// Run with: npm run build && node test/hudslim.mjs   (SHOTS=dir saves pictures)
import { createRequire } from 'node:module';
import { serveDist } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const page = (await serveDist()) + 'play.html', SHOTS = process.env.SHOTS || '';
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const T = { hud: 8, vm: 12 };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });

/** A page in a skirmish on the given side, driving a body of `kind` 30 m out from home toward the enemy. `save` is what Options has saved:
 *  three matches played (so the key hints are past their first matches) unless the caller says otherwise. */
async function open(side, kind, save = {}) {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); p.setDefaultTimeout(600000);
  p.on('pageerror', e => { console.log('[pageerror]', e.message.slice(0, 400)); fail.push('page error'); });
  await p.goto(page); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(s => localStorage.setItem('ore-else', JSON.stringify({ q: 1, hn: 3, ...s })), save); await p.reload(); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(s => { __ore.setFree(true); __ore.pickSide(s, 1); __ore.pickMap(0); __ore.start(); }, side);
  // the side's art is fetched before the match starts (a bar is up until it has come): this page loads only what the match needs
  await p.waitForFunction(() => !document.getElementById('artLoad') && __ore.game.me, null, { timeout: 900000 });
  await p.evaluate(kind => {
    const g = __ore.game; g.introT = 0; g.hourFix = 15; g.wxFix = 'clear'; g.truce = true;
    window.step = n => { const g = __ore.game; for (let i = 0; i < n; i++) { if (g.phase === 'card') g.phase = 'play'; __ore.split()?.frame(1 / 30); g.noRender = i < n - 1; g.update(1 / 30); } g.noRender = false; };
    step(30);
    const me0 = g.me, hq = g.buildings.find(b => b.team === me0.team), eh = g.buildings.find(b => b.team !== me0.team && b.alive);
    let dx = eh.pos.x - hq.pos.x, dz = eh.pos.z - hq.pos.z; const L = Math.hypot(dx, dz); dx /= L; dz /= L;
    // a side other than Ironhold plays against a match host on the same page (src/split.ts): the body is made there and driven here
    const H = __ore.split()?.host || g, u0 = H.spawn(kind, me0.team, hq.pos.x + dx * 30, hq.pos.z + dz * 30); step(10); const me = g.uById?.get(u0.id) || u0; g.possess(me, true); g.phase = 'play'; step(4);
    window.face = () => { const g = __ore.game; g.yaw = Math.atan2(dx, dz); g.pitch = -.05; g.lmb = g.rmb = false; g.mdx = g.mdy = 0; };
    face(); for (let i = 0; i < 9; i++) { step(30); face(); }   // past the banner's and the name's few seconds
    window.folded = () => { for (let i = 0; i < 40 && document.getElementById('hud').classList.contains('slimo'); i++) { step(15); face(); } };   // and past any change the match made meanwhile
    folded();
  }, kind);
  await p.mouse.move(800, 450); await p.waitForTimeout(600);
  return p;
}
/** What share of the screen (%) the HUD's boxes cover (anything with a background, a border, a picture or text, but not the crosshair, the hit
 *  mark or the bars and words over bodies), the boxes in the middle 60% x 60%, and the share the view model covers, drawn alone. */
const measure = p => p.evaluate(() => {
  const W = innerWidth, H = innerHeight, cell = 4, gw = Math.ceil(W / cell), gh = Math.ceil(H / cell), grid = new Uint8Array(gw * gh), centre = [];
  const skip = new Set(['cross', 'hitm', 'anchors', 'hurt', 'hurtDir', 'killline']);
  const add = (rc, el) => { const x0 = Math.max(0, rc.left), y0 = Math.max(0, rc.top), x1 = Math.min(W, rc.right), y1 = Math.min(H, rc.bottom); if (x1 - x0 < 1 || y1 - y0 < 1) return;
    for (let y = Math.floor(y0 / cell); y < Math.ceil(y1 / cell); y++) for (let x = Math.floor(x0 / cell); x < Math.ceil(x1 / cell); x++) grid[y * gw + x] = 1;
    if (x1 > W * .2 && x0 < W * .8 && y1 > H * .2 && y0 < H * .8) centre.push((el.id || el.className || el.tagName) + ` ${Math.round(x0)},${Math.round(y0)} ${Math.round(x1 - x0)}x${Math.round(y1 - y0)}`); };
  const walk = el => {
    if (skip.has(el.id) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
    const cs = getComputedStyle(el); if (+cs.opacity < .05) return;
    const bg = (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') || cs.backgroundImage !== 'none', bd = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderLeftWidth) > 0 && cs.borderTopStyle !== 'none';
    if (bg || bd || el.tagName === 'CANVAS' || el.tagName === 'IMG') add(el.getBoundingClientRect(), el);
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(n); for (const rc of rg.getClientRects()) add(rc, el); }
    for (const c of el.children) walk(c);
  };
  for (const h of document.querySelectorAll('.hud')) if (!h.hidden) for (const c of h.children) walk(c);
  let n = 0; for (const v of grid) n += v;
  const g = __ore.game, rd = __ore.pipe.renderer, cam = g.cam, gl = rd.getContext(), was = cam.layers.mask;
  cam.layers.set(2); rd.setRenderTarget(null); rd.setClearColor(0xff00ff, 1); rd.clear(); rd.render(g.scene, cam); cam.layers.mask = was;
  const bw = gl.drawingBufferWidth, bh = gl.drawingBufferHeight, px = new Uint8Array(bw * bh * 4); gl.readPixels(0, 0, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let vm = 0; for (let i = 0; i < px.length; i += 4) if (!(px[i] > 245 && px[i + 1] < 10 && px[i + 2] > 245)) vm++;
  // what the match was doing when the view model was measured: printed only when a view-model check fails, to say why
  const why = JSON.stringify({ kind: g.me.kind, alive: g.me.alive, hp: Math.round(g.me.hp), phase: g.phase, stat: +g.staticT.toFixed(2), cmd: +g.cmd.z.toFixed(3), draw: +g.drawT.toFixed(2), reload: +g.reloadT.toFixed(2), ads: +g.ads.toFixed(2), fov: +cam.fov.toFixed(1), box: g.vmBox ? +g.vmBox.scale.x.toFixed(3) : null, seen: Object.keys(g.vm).filter(k => g.vm[k].visible), moving: !!g.me.moving, t: +g.time.toFixed(1), buf: bw + 'x' + bh, near: cam.near, boxOn: g.vmBox ? (() => { let o = g.vmBox, v = true; while (o) { v = v && o.visible; o = o.parent; } return v; })() : null, lost: gl.isContextLost() });
  return { why, kind: g.me.kind, hud: +(n / (gw * gh) * 100).toFixed(2), vm: +(vm / (bw * bh) * 100).toFixed(2), centre, slim: document.getElementById('hud').classList.contains('slim') };
});
const settle = async (p, n = 20) => { await p.evaluate(n => { step(n); face(); folded(); }, n); await p.waitForTimeout(400); };

try {
  let first = null;
  for (const [side, kind] of [[1, 'lancer'], [2, 'quillback'], [0, 'linesman']]) {   // one page at a time; the Ironhold one stays open for the rest
    const p = await open(side, kind);
    // the shift's opening radio lines are let go by first: two of them at once (the Gloam's opening has two long ones) are 3% of the screen for a few seconds, and this measures the HUD that stays
    await p.evaluate(() => { for (let i = 0; i < 80 && document.getElementById('feed').children.length > 1; i++) { step(15); face(); } });
    for (const [w, h] of [[1600, 900], [1920, 1080], [1280, 720]]) {
      // a slow machine can take longer than the settle to hand the page its new size: wait until the window, the HUD and the picture all have it
      await p.setViewportSize({ width: w, height: h });
      await p.waitForFunction(([w, h]) => { const r = document.getElementById('hud').getBoundingClientRect(), c = __ore.pipe.renderer.domElement.getBoundingClientRect(); return innerWidth === w && innerHeight === h && Math.abs(r.width - w) < 2 && Math.abs(r.height - h) < 2 && Math.abs(c.width - w) < 2; }, [w, h], { timeout: 60000 }).catch(() => {});
      await settle(p);
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/hudslim-${kind}-${w}.jpg`, type: 'jpeg', quality: 85 });
      const r = await measure(p);
      check(r.slim && r.hud < T.hud, `${kind} at ${w}x${h}: the HUD covers ${r.hud}% of the screen (under ${T.hud}%)`);
      check(!r.centre.length, `${kind} at ${w}x${h}: nothing but the crosshair in the middle 60% of the screen${r.centre.length ? ' (' + r.centre.join('; ') + ')' : ''}`);
      if (kind === 'linesman') check(r.vm < T.vm, `the rifle at rest covers ${r.vm}% of the screen at ${w}x${h} (under ${T.vm}%)`);
    }
    if (side) { await p.close(); continue; }
    first = p;
  }
  const p = first;
  await p.setViewportSize({ width: 1600, height: 900 }); await settle(p);
  // ---- the health number (#whoHp) is the body's health rounded up: at the start, after a hit, and after a swap into another body
  // (it stayed at 45 for a whole match until stage 13's last fix)
  const hpNow = () => p.evaluate(() => ({ shown: document.getElementById('whoHp').textContent, hp: __ore.game.me.hp, kind: __ore.game.me.kind }));
  const hpOk = (r) => r.shown === String(Math.max(0, Math.ceil(r.hp)));
  { const r = await hpNow(); check(hpOk(r), `the health number reads ${r.shown} for a ${r.kind} on ${r.hp.toFixed(1)} health`); }
  await p.evaluate(() => { const g = __ore.game, H = __ore.split()?.host || g, u = H.units.find(x => x.id === g.me.id); H.damage(u, 23.4, null); step(4); face(); }); await p.waitForTimeout(300);
  { const r = await hpNow(); check(hpOk(r) && r.hp < 200, `after a hit of 23.4 it reads ${r.shown} (health ${r.hp.toFixed(1)})`); }
  await p.evaluate(() => { const g = __ore.game, H = __ore.split()?.host || g, u = H.spawn('breacher', g.myTeam, g.me.pos.x + 4, g.me.pos.z + 2); step(4); const me = g.uById?.get(u.id) || u; me.hp = Math.round(me.maxHp * .61) + .3; g.jumpCd = 0; g.possess(me, true); step(6); face(); }); await p.waitForTimeout(300);
  { const r = await hpNow(); check(hpOk(r) && r.kind === 'breacher', `after a swap into a ${r.kind} on ${r.hp.toFixed(1)} health it reads ${r.shown}`); }
  await p.evaluate(() => { const g = __ore.game; g.damage(g.me, 11.2, null); step(4); face(); }); await p.waitForTimeout(300);
  { const r = await hpNow(); check(hpOk(r), `after a hit in the new body it reads ${r.shown} (health ${r.hp.toFixed(1)})`); }
  // ---- the key hints switch: Always shows the row, Never hides it, First matches hides it here (three matches played) until a new key joins
  const hintRow = () => p.evaluate(() => { const e = document.getElementById('hint'); return { on: __ore.hud.hintsShown, seen: !e.hidden && e.getClientRects().length > 0 }; });
  const pick = async (i) => { await p.evaluate(i => document.querySelectorAll('#hintPick button')[i].click(), i); await settle(p, 2); return hintRow(); };
  let r = await pick(0); check(r.on && r.seen, 'Key hints: Always shows the row of keys');
  r = await pick(2); check(!r.on && !r.seen, 'Key hints: Never hides it');
  r = await pick(1); check(!r.on && !r.seen, 'Key hints: First matches hides it once three matches are played and the first minutes are past');
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('ore-else')).hm); check(saved === 'first', `the hints choice is saved (${saved})`);
  // The squad keys (V, MMB) join the row once the side has another fighter. The bots may have trained one already in this match, so the HUD is
  // first made to forget it saw them (its list of keys seen this match), as at the moment the first fighter arrives.
  r = await p.evaluate(() => { const g = __ore.game; (__ore.split()?.host || g).spawn('linesman', g.myTeam, g.me.pos.x + 3, g.me.pos.z + 3); for (const k of [...__ore.hud.sl.seen]) if (/>(V|MMB)$/.test(k)) __ore.hud.sl.seen.delete(k); step(4); face(); const e = document.getElementById('hint'); return { on: __ore.hud.hintsShown, v: /Squad on me|Send squad/.test(e.textContent) }; });
  await settle(p, 2); const seenNew = (await hintRow()).seen;
  check(r.on && r.v && seenNew, 'First matches: a new key (V, the squad) brings the row back');
  r = await p.evaluate(() => { step(30 * 10); face(); return __ore.hud.hintsShown; }); check(!r, '... and it goes again a few seconds later');
  // ---- the banner and objectives: one thin line in steady play, open again when an objective changes, and while U is held
  const st = () => p.evaluate(() => { const c = document.getElementById('hud').classList; return { open: c.contains('slimo'), objs: document.getElementById('objs').textContent }; });
  r = await st(); check(!r.open, 'in steady play the banner and objectives are one thin line');
  await p.evaluate(() => { __ore.game.obj.drilled = 30; step(2); face(); }); r = await st(); check(r.open, 'an objective done opens them again');
  // (the match goes on meanwhile, and a step of the squad's playbook opens them again too, so this waits up to 20 s for them to fold)
  r = await p.evaluate(() => { const t = __ore.game.time; folded(); return { open: document.getElementById('hud').classList.contains('slimo'), after: +(__ore.game.time - t).toFixed(1), left: +(__ore.hud.sl.open - __ore.game.time).toFixed(1), key: __ore.hud.sl.key, held: __ore.game.keys.has('KeyU') }; });
  check(!r.open, `... and they fold back a few seconds later (${r.after} s${r.open ? `; still open ${r.left} s more, I held ${r.held}, ${r.key}` : ''})`);
  await p.evaluate(() => { __ore.game.keys.add('KeyU'); step(2); }); r = await st(); check(r.open, 'holding U opens them');
  r = await p.evaluate(() => { __ore.game.keys.delete('KeyU'); step(2); face(); folded(); const H = __ore.hud.sl; return { open: document.getElementById('hud').classList.contains('slimo'), left: +(H.open - __ore.game.time).toFixed(1), key: H.key, held: __ore.game.keys.has('KeyU') }; }); check(!r.open, `letting go of U folds them${r.open ? ` (still open ${r.left} s more, U held ${r.held}, opened by ${r.key})` : ''}`);   // read in the same step as folded(): the page's own frames go on between two reads, and the match can open them again there   // folded(): the match goes on and can open them itself in the same instant
  // ---- the HUD size slider
  const box = () => p.evaluate(() => { const r = document.getElementById('ammo').getBoundingClientRect(); return { h: r.height, s: __ore.hud.scale }; });
  const b0 = await box(); await p.evaluate(() => { const e = document.getElementById('hudScale'); e.value = '130'; e.dispatchEvent(new Event('input')); step(2); }); await p.waitForTimeout(300);
  const b1 = await box(), hs = await p.evaluate(() => JSON.parse(localStorage.getItem('ore-else')).hs);
  check(Math.abs(b1.s / b0.s - 1.3) < .01 && Math.abs(b1.h / b0.h - 1.3) < .08 && hs === 1.3, `HUD size 130% draws the HUD 1.3 times as big (scale ${b0.s.toFixed(2)} to ${b1.s.toFixed(2)}, ammo ${b0.h.toFixed(0)} to ${b1.h.toFixed(0)} px) and is saved`);
  await p.evaluate(() => { const e = document.getElementById('hudScale'); e.value = '70'; e.dispatchEvent(new Event('input')); step(2); }); const b2 = await box();
  check(Math.abs(b2.s / b0.s - .7) < .01, `HUD size 70% draws it at .7 (${b2.s.toFixed(2)})`);
  await p.evaluate(() => { const e = document.getElementById('hudScale'); e.value = '100'; e.dispatchEvent(new Event('input')); step(2); });
  // ---- the field of view at 120: taken, saved, the camera wider, and the gun drawn the same size as at 100
  // on the build machine this first look has read 0% with the rifle shown and nothing in its way (state printed below), then 9.7% at the next look: look again before judging, and print how many looks it took
  let m100 = await measure(p), looks100 = 1; for (; looks100 < 10 && m100.vm < 1; looks100++) { await settle(p, 30); await p.waitForTimeout(1500); m100 = await measure(p); }
  const vm100 = m100.vm; if (looks100 > 1) console.log(`  note: the gun measured 0% at field of view 100 on ${looks100 - 1} look(s) before it measured ${vm100}% | ${m100.why}`);
  await p.evaluate(() => { const e = document.getElementById('fovH'); e.value = '120'; e.dispatchEvent(new Event('input')); }); await p.waitForTimeout(800); await settle(p, 30);
  r = await p.evaluate(() => ({ g: __ore.game.fovH, saved: JSON.parse(localStorage.getItem('ore-else')).fov, max: +document.getElementById('fovH').max, cam: __ore.game.cam.fov }));
  // the gun may be part way through a move when measured (raised again, flinching from a hit): look again for up to about 20 s before judging
  let m120 = await measure(p); for (let i = 0; i < 10 && Math.abs(m120.vm - vm100) >= vm100 * .15; i++) { await settle(p, 30); await p.waitForTimeout(1500); m120 = await measure(p); }
  const vm120 = m120.vm;
  check(r.max === 120 && r.g === 120 && r.saved === 120 && r.cam > 85, `field of view 120 is accepted (slider top ${r.max}, game ${r.g}, saved ${r.saved}, camera ${r.cam.toFixed(1)} degrees tall)`);
  check(Math.abs(vm120 - vm100) < vm100 * .15, `the rifle covers about the same share at 120 as at 100 (${vm120}% and ${vm100}%): it is drawn with its own field of view${Math.abs(vm120 - vm100) < vm100 * .15 ? '' : ` | at 100: ${m100.why} | at 120: ${m120.why}`}`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/hudslim-fov120.jpg`, type: 'jpeg', quality: 85 });
  await p.close();
} finally { await b.close(); }
console.log(fail.length ? `FAILED ${fail.length}: ${fail.join(' | ')}` : 'all slim HUD checks passed'); process.exit(fail.length ? 1 : 0);

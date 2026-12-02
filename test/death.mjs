// Stage 14 in the browser (src/feel.ts DEATH and LOW_RED, src/hud.ts, src/style.css): for a skirmish on each side,
//  - a death: the screen noise is gone within DEATH.noise seconds, the camera then turns to face the killer (standing off to one side behind
//    the body) and holds on it, and the death card is large, centred low, with text of 15 px or more on the 1280 x 720 screen; Space skips it;
//  - low health: the red at the screen edge (measured on the picture: how much redder the edge band is than the middle: with Screen flash at 0 the red layer is off, and what is left is the greying of low health) at 100%, at 30%
//    (27%, just under), at 15%, and at 15% with the Screen flash option at 0; on the Veyl at 15% hull with the shield full as well.
// Waits are on the match clock or the page's state.
// Run with: npm run build && node test/death.mjs   (SHOTS=dir saves death-<side>.jpg and low-<side>.jpg; SIDES=0,2 runs only those)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { testPage, oneDrawPerTurn } from './page.mjs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const url = await testPage(), SHOTS = process.env.SHOTS || '', SIDES = (process.env.SIDES || '0,1,2').split(',').map(Number);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const NAMES = ['Ironhold', 'Veyl', 'Gloam'];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'] });
let p = null;
const until = (fn, arg, ms = 120000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then(() => true, () => false);
const fresh = async () => { const n = await p.evaluate(() => { __ore.flushIcons(); return __ore.pipe.frameN; }); await until(n => __ore.pipe.frameN >= n + 2, n, 60000); };
const shot = async name => { if (!SHOTS) return; await fresh(); await p.screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 85 }); };
const clock = async s => { const t0 = await p.evaluate(() => __ore.game.time); return until(t => __ore.game.time >= t, t0 + s, 300000); };
/** How much redder the screen's edge band (the outer 6%) is than its middle third: the mean of red minus the other two, edge less middle. */
async function redness() {
  await fresh(); const png = (await p.screenshot({ type: 'png' })).toString('base64');
  return p.evaluate(async src => { const im = new Image(); im.src = 'data:image/png;base64,' + src; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, bw = W * .06, bh = H * .06; let e = 0, en = 0, m = 0, mn = 0;
    for (let y = 0; y < H; y += 2) for (let i = 0; i < W; i += 2) { const k = (y * W + i) * 4, r = d[k] - (d[k + 1] + d[k + 2]) / 2; if (i < bw || i > W - bw || y < bh || y > H - bh) { e += r; en++; } else if (i > W / 3 && i < W * 2 / 3 && y > H / 3 && y < H * 2 / 3) { m += r; mn++; } }
    return +(e / en - m / mn).toFixed(1); }, png);
}

try {
  p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(600000);
  p.on('pageerror', e => { console.log('FAIL page error: ' + e.message.slice(0, 300)); fail.push('page error'); });
  await p.goto(url); await p.waitForFunction('window.__ore && __ore.game');
  await p.evaluate(() => localStorage.setItem('ore-else', JSON.stringify({ q: 1, hn: 3 }))); await p.reload(); await p.waitForFunction('window.__ore && __ore.game'); await oneDrawPerTurn(p);
  for (const side of SIDES) {
    await p.evaluate(s => { __ore.setFree(true); __ore.pickSide(s, s ? 0 : 1); __ore.pickMap(0); __ore.start(); }, side);
    check(await until(s => !document.getElementById('artLoad') && __ore.game.me && __ore.game.phase === 'play' && __ore.game.me.team % 3 === s, side, 300000), `${NAMES[side]}: a skirmish starts`);
    await p.evaluate(() => { __ore.setFree(false); const g = __ore.game; g.introT = 0; g.hourFix = 15; g.wxFix = 'clear'; g.truce = true; const H = __ore.split()?.host; if (H) H.truce = true; __ore.opts.OPT.flash = 1; });
    await clock(4.5);   // past the 3-2-1
    // ---- low health: the hull set on the match's own copy of the body (and this screen's), the edge measured
    // held there: the health on both copies of the body (the match's and this screen's) is pinned with a property that ignores writes (the
    // base mends bodies near it, and the match's copy sends its own number back), then let go again at full health
    const setHp = (k, shield = 0) => p.evaluate(([k, shield]) => { const g = __ore.game, H = __ore.split()?.host || g, me = g.me, hm = H.units.find(u => u.id === me.id) || me, v = Math.max(1, me.maxHp * k);
      for (const u of [me, hm]) { delete u.hp; u.hp = v; if (k < 1) Object.defineProperty(u, 'hp', { get: () => v, set: () => {}, configurable: true }); u.shield = u.maxShield * shield; } }, [k, shield]);
    const hold = async (k, shield = 0) => { await setHp(k, shield); await clock(.5); };
    const layer = () => p.evaluate(() => +(+(document.getElementById('lowRed')?.style.opacity || 0)).toFixed(2));
    // the pulse is held still for the measures (it would make 15% look less red than 27% on the low part of a beat); it is on again after
    const pulse = await p.evaluate(() => { const v = __feel.LOW_RED.pulse; __feel.LOW_RED.pulse = 0; return v; });
    await hold(1); const r100 = await redness(), l100 = await layer();
    await hold(.27); const r30 = await redness(), l30 = await layer();
    await hold(.15); const r15 = await redness(); await shot(`low-${NAMES[side].toLowerCase()}`);
    const f15 = await layer();
    await p.evaluate(() => { __ore.opts.OPT.flash = 0; }); await hold(.15); const r0 = await redness(), l0 = await layer(); await p.evaluate(() => { __ore.opts.OPT.flash = 1; });
    check(r30 > r100 + 8 && r15 > r30 && l0 === 0 && r0 < r30 - 30, `${NAMES[side]}: low health turns the screen edge red: edge redness ${r100} at full health (red layer ${l100}), ${r30} at 27%, just under the 30% line (layer ${l30}), ${r15} at 15% (the red layer at ${f15}), ${r0} at 15% with Screen flash at 0 (layer ${l0}; what is left there is the greying of low health)`);
    await p.evaluate(v => { __feel.LOW_RED.pulse = v; }, pulse);
    if (side === 1) { await hold(.15, 1); const rs = await redness(); check(rs > r100 + 8, `Veyl: with the shield full and the hull at 15% the red edge still shows (${rs} against ${r100})`); }
    await hold(1);
    // ---- a death: a killer stands 14 m off, behind the body and to its right; the body is killed on the match's own copy
    const k0 = await p.evaluate(() => { const g = __ore.game, H = __ore.split()?.host || g, me = g.me, hm = H.units.find(u => u.id === me.id) || me, foeT = H.buildings.find(b => b.team !== me.team && b.alive).team;
      const a = g.yaw + Math.PI * .75, kind = ['linesman', 'cantor', 'quillback'][foeT % 3], f = H.spawn(kind, foeT, me.pos.x + Math.sin(a) * 14, me.pos.z + Math.cos(a) * 14); f.cd = 99; window.__killer = f.id;
      return { yaw: g.yaw, id: f.id }; });
    // the killer is on this screen before the hit, so the death names it (a body made this tick is not on the screen yet)
    await until(id => !!__ore.game.units.find(u => u.id === id && u.alive), k0.id, 60000);
    await p.evaluate(() => { const g = __ore.game, H = __ore.split()?.host || g, me = g.me, hm = H.units.find(u => u.id === me.id) || me, f = H.units.find(u => u.id === window.__killer);
      // every drawn frame from here on: the show clock, the screen noise and how long the body has been lost
      window.__fr = []; const rec = () => { if (window.__fr.length < 4000) { window.__fr.push([__ore.pipe.time, __ore.pipe.static, g.staticT]); requestAnimationFrame(rec); } }; requestAnimationFrame(rec);
      H.truce = false; g.truce = false; H.damage(hm, 1e6, f); });
    check(await until(() => __ore.game.staticT > 0 && __ore.game.me && !__ore.game.me.alive, null, 60000), `${NAMES[side]}: the body dies`);
    await p.evaluate(() => { const g = __ore.game, H = __ore.split()?.host; g.staticT = 3; g.truce = true; if (H) H.truce = true; window.__t0 = g.pipe.time; });   // held lost long enough to measure on a slow machine
    await until(d => __ore.game.pipe.time > __t0 + d, (await p.evaluate(() => __feel.DEATH.noise + __feel.DEATH.turn)) + .25, 60000); await p.evaluate(() => { __ore.game.staticT = 3; });
    const v = await p.evaluate(() => { const g = __ore.game, dv = __feel.deathView(g), e = document.getElementById('deathcard'), r = e.getBoundingClientRect(), sc = r.width / e.offsetWidth, fs = [...e.querySelectorAll('b,div,p')].map(x => parseFloat(getComputedStyle(x).fontSize) * sc);
      const k = g.units.find(u => u.id === window.__killer), cam = g.cam, f = k ? Math.atan2(k.pos.x - cam.position.x, k.pos.z - cam.position.z) : NaN, d = Math.atan2(Math.sin(dv.yaw - f), Math.cos(dv.yaw - f));
      return { off: +Math.abs(d).toFixed(3), k: +dv.k.toFixed(2), turned: +Math.abs(Math.atan2(Math.sin(dv.yaw - g.yaw), Math.cos(dv.yaw - g.yaw))).toFixed(2), noise: +__ore.pipe.static.toFixed(2), box: [r.left, r.top, r.right, r.bottom].map(Math.round), font: +Math.min(...fs).toFixed(1), text: e.innerText.replace(/\n/g, ' | ') }; });
    await shot(`death-${NAMES[side].toLowerCase()}`);
    const cx = (v.box[0] + v.box[2]) / 2;
    // the noise in the drawn frames after the death: strong in the first, none from DEATH.noise seconds on
    const nz = await p.evaluate(() => { const c0 = __feel.deathAt(__ore.game), N = __feel.DEATH.noise, f = __fr.filter(r => r[2] > 0 && r[0] >= c0); const early = f.filter(r => r[0] - c0 < N * .5), late = f.filter(r => r[0] - c0 > N + .02);
      return { early: early.length ? +Math.max(...early.map(r => r[1])).toFixed(2) : -1, late: late.length ? +Math.max(...late.map(r => r[1])).toFixed(2) : -1, n: f.length, N }; });
    check((nz.early > .2 || nz.early === -1) && nz.late === 0 && nz.n > 3, `${NAMES[side]}: the screen noise is ${nz.early === -1 ? '(no frame drawn in its first half)' : nz.early} just after the death and ${nz.late} from ${nz.N} s on (${nz.n} frames drawn while lost)`);
    check(v.k >= .99 && v.off < .08 && v.turned > 1.5, `${NAMES[side]}: the camera has turned ${v.turned} rad from where the body looked and faces the killer (${v.off} rad off)`);
    check(Math.abs(cx - 640) < 30 && v.box[1] > 360 && v.box[3] < 700 && v.box[2] - v.box[0] > 500 && v.font >= 15, `${NAMES[side]}: the death card is centred low (${v.box.join(', ')}), ${v.box[2] - v.box[0]} px wide, smallest text ${v.font} px: "${v.text}"`);
    check(/Killed by/.test(v.text) && /m\./.test(v.text) && /dealt/.test(v.text) && /took/.test(v.text) && /Space/.test(v.text), `${NAMES[side]}: the card says who, with what, how far, the damage both ways and how to skip`);
    await p.keyboard.press('Space');
    check(await until(() => __ore.game.staticT <= 0 && __ore.game.me && __ore.game.me.alive, null, 60000), `${NAMES[side]}: Space takes the next body at once`);
    await p.evaluate(() => __ore.quit && __ore.quit());
  }
} finally { await b.close(); }
console.log(fail.length ? `${fail.length} FAILED` : 'all passed'); process.exit(fail.length ? 1 : 0);

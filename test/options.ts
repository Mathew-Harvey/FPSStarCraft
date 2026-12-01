// Stage 10, headless: the Options settings (src/options.ts). Every setting has a default, a row on the page, and saves and loads (bad
// values keep the default); the aimed-sensitivity maths keeps the turn per centimetre on screen; the cm-per-turn read-out; the controller's
// response curves rise and give 1 at full tilt, the dead zones hold the stick still; the aim slow-down applies near a body of each side and
// not elsewhere, the same for all three; the crosshair share code goes round; the Auto quality stepper keeps its rules; a seeded bot-only
// match comes out byte for byte as before. Run: node tools/run-ts.mjs test/options.ts
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, UNIT, setMap, setSides } from '../src/data';
import { clearMatch } from '../src/core/sides';
import { OPT, DEF, ROWS, loadOpts, saveOpts, resetSection, aimedK, cmPerTurn, curveOf, stick, dz, padLook, slowNow, crossCode, readCrossCode, crossSvg, AutoQuality, AUTO, COLOR_SETS, famOf, MOUSE_RAD, type Opts } from '../src/options';
initHeadless();
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };

// ---------------------------------------------------------------- 1. every setting: default, row, save and load
{ const keys = Object.keys(DEF) as (keyof Opts)[], noRow = keys.filter(k => !ROWS.some(r => r.id === k)), noDesc = ROWS.filter(r => !r.desc || r.desc.length < 12 || !r.label);
  check(noRow.length === 0, `every setting (${keys.length}) has a row on the Options page${noRow.length ? ': missing ' + noRow.join(', ') : ''}`);
  check(noDesc.length === 0, `every row has a label and a one-line description${noDesc.length ? ': ' + noDesc.map(r => r.id).join(', ') : ''}`);
  loadOpts({}); const fresh = keys.every(k => OPT[k] === DEF[k]); check(fresh, 'an empty save gives every default');
  // a changed value for every setting: the other end of its range, the other choice, the other switch, another colour
  const want: any = {}; for (const r of ROWS) { const d = DEF[r.id] as any; want[r.id] = r.kind === 'check' ? !d : r.kind === 'pick' ? (d === r.choices!.length - 1 || (d === r.choices!.length - 2 && /^xh[A-Z]/.test(r.id) && r.id !== 'xhShape') ? 0 : d + 1) : r.kind === 'color' ? '#12ab34' : r.max! === d ? r.min : r.max; }
  Object.assign(OPT, want); const saved = JSON.parse(JSON.stringify(saveOpts())); loadOpts({}); loadOpts(saved);
  const lost = keys.filter(k => OPT[k] !== want[k]); check(lost.length === 0, `every setting saves and loads back (${Object.keys(saved).length} changed values)${lost.length ? ': lost ' + lost.map(k => `${k}=${OPT[k]} not ${want[k]}`).join(', ') : ''}`);
  loadOpts({ xhSize: 999, fps: 7, raw: 'yes', xhColor: 'red', curve: -3, slow: NaN }); const bad = ['xhSize', 'fps', 'raw', 'xhColor', 'curve', 'slow'].filter(k => (OPT as any)[k] !== (DEF as any)[k]);
  check(bad.length === 0, `out-of-range or wrong-type saved values keep the default${bad.length ? ': ' + bad.join(', ') : ''}`);
  Object.assign(OPT, want); resetSection('cross'); const crossBack = ROWS.filter(r => r.sec === 'cross').every(r => OPT[r.id] === DEF[r.id]), padKept = OPT.curve === want.curve;
  check(crossBack && padKept, 'Reset this section puts back that section only');
  loadOpts({}); }

// ---------------------------------------------------------------- 2. mouse maths
{ // Aimed at 1.0: a small turn crosses the same share of the screen per count aimed as unaimed. The screen offset of a turn a is
  // tan(a) / tan(fov / 2) of the half-height, so for small turns the share per count is (MOUSE_RAD × k) / tan(fov / 2).
  const hip = 68, aim = 40, k = aimedK(hip, aim, 1), share = (fov: number, kk: number) => Math.tan(MOUSE_RAD * kk) / Math.tan(fov * Math.PI / 360);
  check(Math.abs(share(aim, k) / share(hip, 1) - 1) < .01, `aimed sensitivity 1.0 keeps the on-screen turn per count when the view narrows from ${hip}° to ${aim}° (factor ${k.toFixed(3)})`);
  check(Math.abs(aimedK(hip, aim, .5) - k / 2) < 1e-9 && aimedK(hip, hip, 1) === 1, 'aimed sensitivity scales that turn (0.5 is half), and no zoom is no change');
  const cm = cmPerTurn(1, 800); check(Math.abs(cm - 2 * Math.PI / .0023 / 800 * 2.54) < 1e-9 && cm > 5 && cm < 20, `cm per full turn at speed 1 and 800 DPI: ${cm.toFixed(1)} cm; at speed 2: ${cmPerTurn(2, 800).toFixed(1)} cm`); }

// ---------------------------------------------------------------- 3. controller curves and dead zones
{ for (const [i, name] of ['Linear', 'Classic exponential', 'Dual zone'].entries()) { let mono = true, prev = -1; for (let t = 0; t <= 1.0001; t += .01) { const v = curveOf(t, i); if (v < prev - 1e-12) mono = false; prev = v; }
    check(mono && Math.abs(curveOf(1, i) - 1) < 1e-9 && curveOf(0, i) === 0, `${name} response rises with tilt, 0 at rest and 1 at full tilt`); }
  check(stick(.1, .1, .15)[0] === 0 && Math.abs(Math.hypot(...stick(.7071, .7071, .15)) - 1) < 1e-3 && dz(.05, .1) === 0 && Math.abs(dz(1, .1) - 1) < 1e-9, 'the dead zones hold a stick still inside them and still reach full tilt');
  loadOpts({}); const [a] = padLook(1, 0, 1, 0), [b] = padLook(1, 0, 1, 1), [c] = padLook(1, 0, 1, 0, .6);
  check(Math.abs(b / a - OPT.lookAds) < 1e-9 && Math.abs(c / a - .6) < 1e-9, `aimed look speed (×${OPT.lookAds}) and the slow-down share (×0.6) scale the stick's turn`); }

// ---------------------------------------------------------------- 4. aim slow-down near a body of each side
{ const NAMES = ['Ironhold', 'Veyl', 'Gloam'], FOE = [['linesman', 'breacher'], ['cantor', 'lancer'], ['snapper', 'mulcher']], rows: string[] = []; let ok = true;
  for (const side of [0, 1, 2]) for (const fk of FOE[side]) {
    clearMatch(); setMap(0); const [H] = setSides(side === 0 ? 1 : 0, side); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
    g.noRender = true; g.evq = []; g.phase = 'play';
    const meT = g.units.find(u => u.team === H)!.team, foeT = g.units.find(u => u.team !== H && UNIT[u.kind].team === side)?.team ?? (side === 0 ? 0 : side);
    for (const u of g.units) u.alive = false;
    const me = g.spawn(H === 0 ? 'linesman' : H === 1 ? 'lancer' : 'quillback', meT, 0, 0); g.me = me; me.alive = true;
    const foe = g.spawn(fk, foeT, 0, 20); foe.alive = true; g.yaw = 0;
    const eye = me.pos.y + UNIT[me.kind].eye, ty = foe.pos.y + UNIT[fk].bodyY; g.pitch = Math.atan2(ty - eye, 20);
    const on = slowNow(g, true), keys = slowNow(g, false); g.yaw = .35; const off = slowNow(g, true); g.yaw = 0; foe.alive = false; const dead = slowNow(g, true);
    const pass = on === OPT.slow && keys === 1 && off === 1 && dead === 1; ok = ok && pass; rows.push(`${NAMES[side]} ${fk}: on ${on} keys ${keys} off ${off}`);
    if (!pass) check(false, `aim slow-down against ${NAMES[side]} ${fk}: ${rows[rows.length - 1]}`);
  }
  check(ok, `aim slow-down applies with a controller over an enemy body of every side (${OPT.slow * 100}% look speed) and not 20° off, not with the mouse, not on a dead body`); }

// ---------------------------------------------------------------- 5. crosshair share code, shapes, families
{ loadOpts({}); Object.assign(OPT, { xhShape: 5, xhSize: 13, xhThick: 3, xhGap: 7, xhOutline: false, xhOutW: 2, xhColor: '#00ffcc', xhAlpha: .65, xhSpread: false, xhRifle: 2, xhShotgun: 4, xhBeam: -1, xhClose: 1, xhLauncher: 0, hitColor: '#ff40ff' });
  const code = crossCode(), before = JSON.stringify(OPT); loadOpts({}); const ok = readCrossCode(code);
  check(ok && JSON.stringify(OPT) === before, `the crosshair share code goes round: ${code}`);
  check(!readCrossCode('hello') && !readCrossCode('XH1-1.2.3') && JSON.stringify(OPT) === before, 'a bad code is refused and changes nothing');
  check(code.length < 80, `the code is short (${code.length} characters)`);
  const shapes = [1, 2, 3, 4, 5].map(s => crossSvg(s)); check(shapes.every(s => s.includes('<')) && new Set(shapes).size === 5 && crossSvg(0) === '', 'each of the five shapes draws, differently, and Game default draws nothing of its own');
  check(famOf('linesman') === 'rifle' && famOf('breacher') === 'shotgun' && famOf('prism', 'beam') === 'beam' && famOf('snapper', 'bite') === 'close' && famOf('lobber', 'lob') === 'launcher', 'weapon families: rifle, shotgun, beam, close fighting, launcher');
  loadOpts({}); }

// ---------------------------------------------------------------- 6. colour sets and Auto quality
{ check(COLOR_SETS.length === 4 && COLOR_SETS.every(c => c.mine !== c.foe && /^#[0-9a-f]{6}$/i.test(c.foe)), 'four colour sets, each with own side and enemies apart');
  const A = new AutoQuality(); let steps: [number, number][] = [];
  const run = (ms: number, from: number, secs: number, mt0: number) => { for (let t = from; t < from + secs; t += 1 / 30) { const s = A.frame(ms, t, mt0 + (t - from)); if (s) steps.push([+t.toFixed(2), s]); } };
  run(30, 0, 4.9, 0); check(steps.length === 0, 'Auto never steps in the first 5 s of a match');
  run(30, 4.9, 12, 4.9); const downs = steps.filter(s => s[1] < 0);
  check(downs.length >= 2 && downs[0][0] >= AUTO.slowFor - .1 && downs.every((s, i) => !i || s[0] - downs[i - 1][0] >= AUTO.gap - 1e-6), `slow frames (30 ms) step down after 3 s, then at most once per 5 s: ${downs.map(s => s[0] + ' s').join(', ')}`);
  steps = []; A.reset(); run(8, 100, 9.5, 100); check(steps.length === 0, 'fast frames under 10 s do not step up'); run(8, 109.5, 2, 109.5); check(steps.length === 1 && steps[0][1] === 1, `fast frames (8 ms) for 10 s step up once (at ${steps[0]?.[0]} s)`);
  steps = []; A.reset(); run(16, 200, 30, 200); check(steps.length === 0, 'frames between 12 and 20 ms never step'); }

// ---------------------------------------------------------------- 7. a bot match nobody plays is byte for byte as before
if (!process.env.OPT_ONLY) { const spec = '{"home":0,"out":2,"map":0,"seed":3,"mins":12}', want = '254bb81347ee1f3f01478921f3b9c9e7';
  const r = spawnSync('node', ['tools/run-ts.mjs', 'tools/review.ts', spec], { encoding: 'utf8', maxBuffer: 1 << 28 }), md5 = createHash('md5').update(r.stdout || '').digest('hex');
  check(md5 === want, `a seeded bot-only match (tools/review.ts ${spec}) is byte for byte as before: md5 ${md5}`); }

console.log(fails ? `${fails} FAILED` : 'all options checks pass'); process.exit(fails ? 1 : 0);

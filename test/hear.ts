// Stage 8b, headless: the listener model (src/audio.ts HEAR), the per-side sounds, and the death card's damage record (src/feel.ts),
// on a stand-in AudioContext that records every node it is asked for. Checks: each class's distance curve only falls, a sound behind a
// wall is quieter and muffled, the voice budget holds with the loudest kept, each side has its own step set, kill ladder and state cues
// (and the check fails if one side lacks one the others have), the record's sums match the damage dealt, and nothing runs on the
// server or in a headless run. Run: node tools/run-ts.mjs test/hear.ts
import { readdirSync } from 'node:fs';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, setMap, setSides, fac } from '../src/data';
import { clearMatch } from '../src/core/sides';
import { sfx, testAudio, HEAR, levelAt, lowAt, where, setEar, setWalls, placeNext, hearStats, playingVoices, type HearCls } from '../src/audio';
import { hitLog, deathCard, logHit, tickFeel, RING } from '../src/feel';
initHeadless();
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
let seed = 11; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

// ---------------------------------------------------------------- a stand-in AudioContext
class Param { value = 0; ev: any[] = []; constructor(v = 0) { this.value = v; }
  setValueAtTime(v: number) { this.value = v; return this; } exponentialRampToValueAtTime(v: number, t: number) { this.ev.push(['exp', v, t]); return this; }
  linearRampToValueAtTime(v: number, t: number) { this.ev.push(['lin', v, t]); return this; } setTargetAtTime(v: number, t: number, c: number) { this.ev.push(['tgt', v, t, c]); this.value = v; return this; } }
class Node { out: Node[] = []; constructor(public ctx: Stub, public kind: string) { ctx.made.push(this); } connect(n: Node) { this.out.push(n); return n; } disconnect() { this.out = []; } }
class Stub {
  made: Node[] = []; currentTime = 1; sampleRate = 48000; state = 'running'; destination = new Node(this, 'dest');
  createGain() { const n: any = new Node(this, 'gain'); n.gain = new Param(1); return n; }
  createBiquadFilter() { const n: any = new Node(this, 'biquad'); n.type = 'lowpass'; n.frequency = new Param(350); n.Q = new Param(1); n.gain = new Param(0); return n; }
  createStereoPanner() { const n: any = new Node(this, 'pan'); n.pan = new Param(0); return n; }
  createDynamicsCompressor() { const n: any = new Node(this, 'comp'); n.threshold = new Param(); n.ratio = new Param(); n.knee = new Param(); return n; }
  createBufferSource() { const n: any = new Node(this, 'src'); n.playbackRate = new Param(1); n.buffer = null; n.loop = false; n.start = (t = 0) => { n.at = t; }; n.stop = () => { /* */ }; return n; }
  createOscillator() { const n: any = new Node(this, 'osc'); n.frequency = new Param(440); n.type = 'sine'; n.start = (t = 0) => { n.at = t; }; n.stop = () => { /* */ }; return n; }
  createBuffer(_ch: number, len: number, sr: number) { return { duration: len / sr, length: len, sampleRate: sr, getChannelData: () => new Float32Array(len) }; }
}
const NAMES = [...new Set(readdirSync('assets/sfx').filter(f => f.endsWith('.webm')).map(f => f.slice(0, -5).replace(/_\d+$/, '')))];
let C = new Stub(); testAudio(C as any, NAMES);
/** Runs `f` and returns the nodes it made. */
const made = (f: () => void) => { const n0 = C.made.length; f(); return C.made.slice(n0) as any[]; };
const tags = (ns: any[]) => ns.filter(n => n.kind === 'src' && n.buffer?.tag).map(n => n.buffer.tag as string);

// ---------------------------------------------------------------- distance, behind, height, walls
setEar(0, 0, 0, 1.6, true);   // at the middle of the map, facing +z, in first person
for (const cls of Object.keys(HEAR.cls) as HearCls[]) {
  const R = HEAR.cls[cls].reach; let ok = true, okP = true, pg = 9, pl = 1e9;
  for (let d = 0; d <= R + 10; d += .5) { const g = levelAt(cls, d), l = lowAt(cls, d), p = where(0, 1.6, d, cls); if (g > pg + 1e-9 || l > pl + 1e-6) ok = false; if (p.gain > levelAt(cls, Math.max(0, d - .01)) + 1e-9) okP = false; pg = g; pl = l; }
  check(ok && okP && levelAt(cls, R) === 0 && levelAt(cls, 0) === 1, `${cls}: level and low pass only fall with distance, 1 at the ear and 0 at ${R} m`);
}
check(levelAt('gun', 100) > 0 && levelAt('mech', 26) === 0 && levelAt('boom', 200) > 0 && levelAt('step', 21) === 0, 'gunshots carry to 120 m, explosions further, mechanics die by 25 m and steps by 20 m');
check(lowAt('gun', 100) < lowAt('gun', 10) && lowAt('gun', 100) < 2500, `a gunshot loses its top with distance (${Math.round(lowAt('gun', 10))} Hz at 10 m, ${Math.round(lowAt('gun', 100))} Hz at 100 m)`);
{ const f = where(0, 1.6, 20, 'gun'), b = where(0, 1.6, -20, 'gun'), r = where(-20, 1.6, 0, 'gun'), l = where(20, 1.6, 0, 'gun');
  check(b.gain < f.gain && b.lp < f.lp, `behind is a little quieter and duller (${(20 * Math.log10(b.gain / f.gain)).toFixed(1)} dB, ${Math.round(b.lp)} Hz)`);
  check(r.pan > .9 && l.pan < -.9 && Math.abs(f.pan) < .01, `left and right from the angle (right ${r.pan.toFixed(2)}, left ${l.pan.toFixed(2)}, ahead ${f.pan.toFixed(2)})`);
  const up = where(0, 12, 20, 'gun'), dn = where(0, -6, 20, 'gun'); check(up.db > 0 && dn.db < 0, `height is a slight shelf: ${up.db.toFixed(1)} dB from above, ${dn.db.toFixed(1)} dB from below`); }
{ const open = where(0, 1.6, 30, 'gun'); setWalls(() => true); setEar(0, 0, 0, 1.6, true); const shut = where(0, 1.6, 30, 'gun'); setWalls(null); setEar(0, 0, 0, 1.6, true);
  const db = 20 * Math.log10(shut.gain / open.gain); check(shut.wall && db < -8 && db > -10 && shut.lp <= 900, `a wall between: ${db.toFixed(1)} dB and a ${Math.round(shut.lp)} Hz low pass`);
  // and through a real call: the voice's own low pass and level
  setWalls(() => true); setEar(0, 0, 0, 1.6, true); const ns = made(() => { placeNext(0, 1, 30, (1 - 30 / 120) ** 2); sfx.shot((1 - 30 / 120) ** 2); });
  const lp = ns.find(n => n.kind === 'biquad' && n.type === 'lowpass' && n.frequency.value <= 900); check(!!lp && !!hearStats.last?.place?.wall, 'a shot behind a wall plays through a 900 Hz low pass'); setWalls(null); }
{ let n = 0; setWalls(() => { n++; return false; }); setEar(0, 0, 0, 1.6, true); for (let i = 0; i < 40; i++) where(i * 3 + 3, 1, 10, 'gun'); for (let i = 0; i < 40; i++) where(i * 3 + 3, 1, 10, 'gun');
  check(n === HEAR.rays, `at most ${HEAR.rays} wall rays a frame (${n} for 80 placings of 40 sources)`); setEar(0, 0, 0, 1.6, true); for (let i = 0; i < 12; i++) where(500, 1, 10, 'gun'); const once = n === HEAR.rays + 1; C.currentTime += HEAR.keep + .01; setEar(0, 0, 0, 1.6, true); where(500, 1, 10, 'gun');
  check(once && n === HEAR.rays + 2, 'a source is checked once, kept for 0.2 s, then checked again'); setWalls(null); }

// ---------------------------------------------------------------- the voice budget
{ testAudio(C = new Stub() as any, NAMES); setEar(0, 0, 0, 1.6, true); const all: number[] = [];
  // 100 shots ahead at once, 4 to 103 m: each one's level for the ear is its own share (1) times the listener's gun curve
  for (let i = 0; i < 100; i++) { const d = 4 + (i * 37) % 100, v = (1 - d / 120) ** 2; placeNext(0, 1.6, d, v); sfx.shot(v); if (v * v >= .002) all.push(v * v); }
  const live = playingVoices().map(x => x.pri), want = all.sort((a, b) => b - a).slice(0, HEAR.voices);
  check(live.length === HEAR.voices && live.every((x, i) => Math.abs(x - want[i]) < 1e-9), `100 shots at once: ${live.length} play (budget ${HEAR.voices}), and they are the ${HEAR.voices} loudest (${hearStats.dropped} never started, ${hearStats.cut} faded out)`);
  const q = live[live.length - 1]; placeNext(0, 1.6, 3, (1 - 3 / 120) ** 2); sfx.shot((1 - 3 / 120) ** 2); const after = playingVoices();
  check(after[0].pri > q && after.length === HEAR.voices && after[after.length - 1].pri > q - 1e-12, 'a shot close by still gets a voice, the quietest gives way');
  placeNext(0, 1.6, 104, (1 - 104 / 120) ** 2); const n0 = hearStats.started; sfx.shot((1 - 104 / 120) ** 2); check(hearStats.started === n0, 'a faint far shot does not push out a louder one');
  const n1 = hearStats.started; for (let i = 0; i < 40; i++) sfx.dry(); check(hearStats.started === n1 + 40 && playingVoices().length === HEAR.voices, "the player's own sounds always play, outside the budget"); }

// ---------------------------------------------------------------- one set per side
testAudio(C = new Stub() as any, NAMES); setEar(0, 0, 0, 1.6, true);
const SIDES = ['Ironhold', 'Veyl', 'Gloam'];
{ const sets = [0, 1, 2].map(s => tags(made(() => sfx.stepAt(1, s, 1, 0))).sort().join(','));
  for (let s = 0; s < 3; s++) check(sets[s].length > 0, `${SIDES[s]} has a step set (${sets[s]})`);
  check(new Set(sets).size === 3, 'and each side\'s steps are its own');
  for (let s = 0; s < 3; s++) { const walk = made(() => sfx.stepAt(1, s, 1, 0)), heavy = made(() => sfx.stepAt(1, s, 2, 0)), slide = made(() => sfx.stepAt(1, s, 1, 4)), land = made(() => sfx.stepAt(1, s, 1, 3));
    const lvl = (ns: any[]) => ns.slice(1).filter(n => n.kind === 'gain').reduce((a, n) => Math.max(a, n.gain.value, ...n.gain.ev.filter((e: any) => e[0] === 'exp').map((e: any) => e[1])), 0);
    const crouch = made(() => sfx.stepAt(1, s, 1, 2)), sprint = made(() => sfx.stepAt(1, s, 1, 1));
    check(heavy.length > walk.length && slide.length > 0 && land.length > walk.length && lvl(crouch) < lvl(walk) * .3 && lvl(sprint) > lvl(walk), `${SIDES[s]} steps: heavy bodies add a thump, a slide scrapes, a landing thuds, crouched is near silent, sprinting louder (nodes ${walk.length}/${heavy.length}/${slide.length}/${land.length}, level ${lvl(crouch).toFixed(3)} < ${lvl(walk).toFixed(3)} < ${lvl(sprint).toFixed(3)})`); } }
{ for (let s = 0; s < 3; s++) {
    const rate = (n: number, w = false) => { const ns = made(() => sfx.confirm(n, w, s)); const src = ns.find(x => x.kind === 'src'), osc = ns.find(x => x.kind === 'osc'); return { r: s === 1 ? osc.frequency.value : src.playbackRate.value, n: ns.length, t: tags(ns).sort().join(',') }; };
    const ladder = [1, 2, 3, 4, 5].map(n => rate(n)), up = ladder.every((x, i) => !i || x.r > ladder[i - 1].r), weak = rate(1, true);
    check(up && Math.abs(rate(6).r / ladder[4].r - 1) < .05, `${SIDES[s]} kill ladder climbs five steps (${ladder.map(x => x.r.toFixed(3)).join(' ')}) and stays on the top`);
    check(weak.n > ladder[0].n, `${SIDES[s]} weak-point kill has its own brighter layer`);
    const cues = [0, 1, 2].map(w => made(() => sfx.guard(s, w)).length); check(cues.every(n => n > 0), `${SIDES[s]} state cues: break, grow back and the shooter's mark all sound (${cues.join(', ')} nodes)`);
  }
  const conf = [0, 1, 2].map(s => tags(made(() => sfx.confirm(1, false, s))).sort().join(',') + '|' + made(() => sfx.confirm(1, false, s)).filter(n => n.kind === 'osc').length);
  check(new Set(conf).size === 3, `each side's kill confirm has its own timbre (${conf.join(' / ')})`);
  const brk = [0, 1, 2].map(s => tags(made(() => sfx.guard(s, 0))).sort().join(',')); check(new Set(brk).size === 3, `each side's break cue is its own (${brk.join(' / ')})`); }

// ---------------------------------------------------------------- the death card's record
const match = (home: number, out: number) => { clearMatch(); setMap(0); const [H, O] = setSides(home, out); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true); g.noRender = true; g.phase = 'play'; for (const u of g.units) u.pilot = 0; return { g, H, O }; };
const KIND = [['linesman', 'lancer'], ['lancer', 'snapper'], ['snapper', 'linesman']];
for (let s = 0; s < 3; s++) {
  const { g, H, O } = match(s, (s + 1) % 3); g.evq = null as any; const me = g.spawn(KIND[s][0] as any, H, 60, 7), foe = g.spawn(KIND[s][1] as any, O, 70, 7); g.possess(me, true); (g as any).safeT = 0; g.human[H] = true;
  let dealt = 0, took = 0;
  for (let i = 0; i < 6; i++) { const a = foe.hp + foe.shield; g.damage(foe, 7, me, i === 2); dealt += a - (foe.hp + foe.shield); g.time += .5;
    const b = me.hp + me.shield; g.damage(me, 9, foe); took += b - (me.hp + me.shield); g.time += .5; }
  const L = hitLog(g), out = L.filter(r => r.out).reduce((a, r) => a + r.amt, 0), inn = L.filter(r => !r.out).reduce((a, r) => a + r.amt, 0);
  check(Math.abs(out - dealt) < .01 && Math.abs(inn - took) < .01 && L.some(r => r.out && r.weak), `${SIDES[s]}: the record sums match the damage (dealt ${dealt.toFixed(1)} = ${out.toFixed(1)}, took ${took.toFixed(1)} = ${inn.toFixed(1)}), weak points kept`);
  const n0 = L.length; g.time += RING.secs - 1; check(n0 > 0 && hitLog(g).length < n0, `${SIDES[s]}: hits older than ${RING.secs} s fall out of the record`);
  g.time -= RING.secs - 1;
  while (me.alive) { g.damage(me, 25, foe); g.time += .1; }
  const c = deathCard(g); const tookAll = hitLog(g).filter(r => !r.out && r.id === foe.id).reduce((a, r) => a + r.amt, 0), dealtAll = hitLog(g).filter(r => r.out && r.id === foe.id).reduce((a, r) => a + r.amt, 0);
  check(!!c && c.lines[1] === `You dealt ${Math.round(dealtAll)}, took ${Math.round(tookAll)}.` && c.lines[0].startsWith('Killed by a') && c.top.length >= 1 && c.side === fac(O), `${SIDES[s]}: the death card says "${c?.lines.join(' / ')}"`);
}

// ---------------------------------------------------------------- nothing on the server or headless
{ const { g, H, O } = match(0, 1); g.evq = []; const me = g.spawn('linesman', H, 60, 7), foe = g.spawn('lancer', O, 70, 7); g.possess(me, true); (g as any).safeT = 0;
  g.damage(foe, 7, me); g.damage(me, 9, foe); logHit(g, true, foe, 5); tickFeel(g); while (me.alive) g.damage(me, 25, foe);
  check(hitLog(g).length === 0 && deathCard(g) === null, 'on the match server (evq set) nothing is recorded and no card is made');
  testAudio(null); const n = hearStats.started; let threw = false; try { placeNext(1, 1, 1, .5); sfx.shot(.5); sfx.stepAt(1, 1, 1, 0); sfx.confirm(3, true, 2); sfx.guard(0, 0); } catch { threw = true; }
  check(!threw && hearStats.started === n, 'with no audio context nothing plays and nothing breaks'); }

console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);

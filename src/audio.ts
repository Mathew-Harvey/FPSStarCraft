// Sound effects: recorded and designed CC0 samples (assets/sfx, sources in assets/sfx/CREDITS.md),
// layered with a little synthesised weight underneath. If the samples cannot be decoded the old
// all-synth set plays instead, so the game is never silent.
import BANK from 'sfx:bank';
let ctx: AudioContext | null = null;
let master: GainNode | null = null, dull: BiquadFilterNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let music: GainNode | null = null, volume = .5, mood = 0, moodNow = 0, step = 0, nextT = 0;
export function setVolume(v: number) { volume = v; if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, .05); }
/** 0 is silence, .25 is calm base music, 1 is a full fight. */
export function setMood(x: number) { if (!level) return; moods[seat] = x; mood = Math.max(moods[0], moods[1]); }
let musicOn = true, windG: GainNode | null = null;
export function setMusic(on: boolean) { musicOn = on; }
let drillOsc: OscillatorNode | null = null, drillGain: GainNode | null = null;
/** Split screen runs three copies of the game in one page: a silent one that owns the match, and one for each player. */
let level = 1, seat = 0; const drills: [OscillatorNode | null, GainNode | null][] = [[null, null], [null, null]], moods = [0, 0];
/** Sets who the next sounds belong to. `gain` 0 is silent. `who` is 0 for player one and 1 for player two. */
export function audioSeat(gain: number, who = 0) { drills[seat] = [drillOsc, drillGain]; level = gain; seat = who; drillOsc = drills[who][0]; drillGain = drills[who][1]; }

/** Stops every drill and lets the music settle. For leaving a match, pausing, or anything else that stops the players mid-action. */
export function hush() {
  drills[seat] = [drillOsc, drillGain]; moods[0] = moods[1] = 0; mood = 0;
  if (ctx) for (const d of drills) if (d[1]) d[1].gain.setTargetAtTime(.0001, ctx.currentTime, .04);
}

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    master = ctx.createGain(); master.gain.value = volume; const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.knee.value = 12;
    // a little warmth on the whole mix: more chest in the lows, the brittle top eased off
    const warm = ctx.createBiquadFilter(), soft = ctx.createBiquadFilter(); warm.type = 'lowshelf'; warm.frequency.value = 140; warm.gain.value = 3; soft.type = 'highshelf'; soft.frequency.value = 7000; soft.gain.value = -3;
    // stage 8b: a low pass on everything, wide open until low health closes it a little (setDull)
    dull = ctx.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = HEAR.open; dull.Q.value = .5;
    master.connect(dull); dull.connect(warm); warm.connect(soft); soft.connect(comp); comp.connect(ctx.destination); loadBank();
    music = ctx.createGain(); music.gain.value = .0001; music.connect(master); setInterval(tick, 90);
    // a bed of desert wind that never quite repeats
    const w = ctx.createBufferSource(), wf = ctx.createBiquadFilter(), wg = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    w.buffer = noiseBuf; w.loop = true; wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = .6; wg.gain.value = .035; windG = wg; lfo.frequency.value = .13; lg.gain.value = 190;
    lfo.connect(lg); lg.connect(wf.frequency); w.connect(wf); wf.connect(wg); wg.connect(master); w.start(); lfo.start();

  } catch (e) { ctx = null; }
}
function env(g: GainNode, t: number, peak: number, dur: number) { peak = Math.max(peak, .0002); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + .005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function noise(dur: number, freq: number, peak: number, type: BiquadFilterType = 'lowpass') {
  peak *= level; if (!ctx || !master || !noiseBuf || peak < .004) return;
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; env(g, t, peak, dur); s.connect(f); f.connect(g); g.connect(out()); s.start(t, Math.random() * .5, dur + .05); note(t + dur); grab?.src.push(s);
}
function tone(f0: number, f1: number, dur: number, peak: number, type: OscillatorType = 'square') {
  peak *= level; if (!ctx || !master || peak < .004) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); env(g, t, peak, dur); o.connect(g); g.connect(out()); o.start(t); o.stop(t + dur + .05); note(t + dur); grab?.src.push(o);
}
/** The second half of a two-part sound. The silent copy of the game never gets to play it. */
function later(f: () => void, ms: number) { const l = level, v = cur; if (l) { const id = setTimeout(() => { const now = level, pv = cur; level = l; cur = v; try { f(); } finally { level = now; cur = pv; } }, ms); grab?.timers.push(id); if (v) v.end = Math.max(v.end, (ctx?.currentTime ?? 0) + ms / 1000 + .3); } }
/** The sounds and timers of the reload now playing, so a reload cut short (a sprint, a weapon swap) stops its sound too. Show only. */
let grab: { src: AudioScheduledSourceNode[]; timers: ReturnType<typeof setTimeout>[] } | null = null, reloading: typeof grab = null;
/** Stops the reload sound that is playing, if any: the steps not heard yet never play. */
export function stopReload() { const r = reloading; reloading = null; if (!r) return; for (const id of r.timers) clearTimeout(id); for (const n of r.src) { try { n.stop(); } catch { /* already over */ } } }
/** The all-synthesised set, kept as the fallback. `vol` 0..1 lets distant events play quieter. */
const synth = {
  shot: (vol = 1) => { noise(.12, 2200, .5 * vol); tone(220, 60, .09, .25 * vol, 'sawtooth'); },
  turret: (vol = 1) => { noise(.16, 1200, .4 * vol); tone(140, 50, .12, .25 * vol, 'sawtooth'); },
  hit: (vol = 1) => { noise(.06, 900, .35 * vol, 'bandpass'); },
  slash: (vol = 1) => { noise(.18, 3200, .3 * vol, 'highpass'); tone(900, 300, .16, .12 * vol, 'sine'); },
  ko: (vol = 1, veyl = true) => { if (veyl) { tone(900, 120, .35, .22 * vol, 'sine'); tone(1350, 200, .3, .1 * vol, 'triangle'); noise(.25, 2600, .2 * vol, 'highpass'); } else { tone(300, 60, .3, .3 * vol, 'triangle'); noise(.25, 600, .3 * vol); } },
  step: (heavy = false, walker = false) => { noise(.07, heavy ? 260 : 420, heavy ? .16 : .1); },
  crit: () => { tone(1320, 1760, .09, .16, 'triangle'); },
  streak: (n: number) => { [0, 4, 7, 12].slice(0, Math.min(4, n)).forEach((st, i) => later(() => tone(440 * Math.pow(2, st / 12), 440 * Math.pow(2, st / 12), .12, .2, 'square'), i * 70)); },
  boom: (vol = 1) => { noise(.7, 420, .9 * vol); tone(120, 28, .55, .6 * vol, 'sine'); noise(.12, 3000, .3 * vol, 'highpass'); },
  blast: (vol = 1) => { noise(.26, 1300, .75 * vol); tone(150, 40, .2, .45 * vol, 'sawtooth'); },
  clang: (vol = 1) => { tone(620, 540, .22, .22 * vol, 'square'); tone(931, 860, .3, .14 * vol, 'triangle'); noise(.05, 4000, .3 * vol, 'highpass'); },
  hurt: () => { tone(170, 80, .16, .3, 'sawtooth'); noise(.1, 500, .3); },
  throw: () => { noise(.2, 1800, .2, 'bandpass'); tone(300, 520, .16, .1, 'sine'); },
  zap: (vol = 1) => { tone(1500, 320, .2, .16 * vol, 'sawtooth'); tone(2200, 700, .12, .1 * vol, 'sine'); },
  dash: (vol = 1) => { noise(.3, 2600, .22 * vol, 'bandpass'); tone(400, 900, .25, .08 * vol, 'sine'); },
  charge: (vol = 1) => { tone(70, 240, .85, .35 * vol, 'sawtooth'); tone(140, 480, .85, .12 * vol, 'sine'); },
  ore: () => { tone(880, 1320, .09, .18, 'triangle'); },
  /** A gun dropped from a kill lands (src/loot/show.ts): a short metal knock, and for a Prize (grade 3) or a One-off (4) a rising bright chime. */
  drop: (vol = 1, grade = 0) => { noise(.08, 1600, .25 * vol, 'bandpass'); tone(520, 300, .12, .2 * vol, 'triangle'); if (grade >= 3) [0, 4, 7, grade >= 4 ? 12 : 7].forEach((st, i) => later(() => tone(880 * Math.pow(2, st / 12), 880 * Math.pow(2, st / 12), .2, .12 * vol, 'sine'), 60 + i * 75)); },
  bank: () => { tone(660, 990, .12, .18, 'triangle'); },
  blip: () => { tone(660, 660, .05, .12); },
  // the interface, one sound per kind of action, so the hand learns them
  select: () => { tone(720, 700, .04, .1, 'triangle'); },
  order: () => { tone(520, 600, .05, .12, 'triangle'); },
  attack: () => { tone(330, 300, .07, .14, 'square'); },
  tick: () => { tone(900, 900, .02, .07, 'triangle'); },
  open: () => { tone(440, 660, .08, .1, 'triangle'); },
  close: () => { tone(660, 440, .08, .1, 'triangle'); },
  queue: () => { tone(560, 840, .07, .12, 'triangle'); },
  trained: () => { tone(392, 392, .08, .12, 'triangle'); later(() => tone(587, 587, .12, .12, 'triangle'), 80); },
  cast: () => { tone(800, 1100, .06, .1, 'triangle'); },
  cancel: () => { tone(500, 380, .07, .1, 'triangle'); },
  hatch: () => { noise(.12, 500, .18); tone(200, 120, .1, .1, 'sine'); },
  // the Gloam's own attacks: a wet spit, and a bite
  spit: (vol = 1) => { noise(.12, 900, .2 * vol, 'bandpass'); },
  bite: (vol = 1) => { noise(.1, 600, .3 * vol); tone(180, 70, .08, .15 * vol, 'sine'); },
  zoom: (out = true) => { noise(.18, out ? 1800 : 2400, .08, 'bandpass'); },
  deny: () => { tone(160, 110, .16, .2); },
  place: (vol = 1) => { tone(220, 440, .14, .2 * vol, 'triangle'); noise(.1, 500, .2 * vol); },
  built: (vol = 1) => { tone(440, 440, .09, .18 * vol, 'triangle'); later(() => tone(660, 660, .14, .18 * vol, 'triangle'), 90); },
  jump: () => { noise(.3, 4000, .22, 'highpass'); tone(200, 1200, .22, .14, 'sine'); },
  card: () => { noise(.2, 300, .5); tone(110, 55, .3, .35, 'sawtooth'); },
  alarm: () => { tone(520, 520, .18, .22); later(() => tone(390, 390, .22, .22), 200); },
  callout: () => { tone(520, 780, .08, .14, 'triangle'); },
  /** A ping's mark landing (stage 13, src/flow.ts): two rising notes, and for "Danger here" two falling ones, sharper. */
  mark: (danger = false) => { if (danger) { tone(880, 660, .08, .16, 'square'); later(() => tone(700, 520, .1, .14, 'square'), 90); } else { tone(660, 880, .06, .13, 'triangle'); later(() => tone(990, 990, .08, .1, 'triangle'), 70); } },
  /** The 3-2-1 at the start of a match (stage 13): a tick for each number, and on 0 the side's opening: Ironhold a struck shift bell, Veyl a held
   *  chord, Gloam a low wet swell. */
  count: (n = 3, side = 0) => { if (n > 0) { tone(n === 1 ? 660 : 520, n === 1 ? 660 : 520, .09, .14, 'triangle'); return; } if (side === 1) { [523, 659, 784].forEach(f => tone(f, f * 1.01, .7, .09, 'sine')); } else if (side === 2) { tone(70, 140, .6, .3, 'sawtooth'); noise(.4, 500, .2); } else { tone(392, 392, .5, .2, 'triangle'); tone(784, 780, .4, .08, 'square'); noise(.05, 4000, .2, 'highpass'); } },
  /** Magazine out, magazine in, then the bolt, spread across however long this gun takes. */
  reload: (dur = 1.5, gun = GUN.kind) => { if (gun === 'breacher') { for (let i = 0; i < 3; i++) later(() => noise(.04, 1800, .26, 'bandpass'), dur * (180 + i * 200)); later(() => { noise(.08, 1200, .3, 'bandpass'); tone(160, 110, .04, .12, 'square'); }, dur * 860); return; } noise(.05, 3000, .25, 'highpass'); tone(500, 300, .03, .08); later(() => { noise(.07, 1400, .32, 'bandpass'); tone(180, 120, .05, .16, 'square'); }, dur * 520); later(() => { noise(.04, 3600, .3, 'highpass'); tone(700, 900, .04, .1, 'triangle'); }, dur * 860); },
  // Each gun the player fires has its own voice. `low` rises from 0 to 1 over the last quarter of the magazine, so the gun sounds emptier as it runs dry.
  rifle: (low = 0) => { noise(.11, 2400, .5); tone(240 + low * 140, 60, .08, .26, 'sawtooth'); noise(.3, 520, .12); },
  pistol: (low = 0) => { noise(.07, 3400, .42, 'bandpass'); tone(420 + low * 160, 120, .06, .22, 'square'); noise(.2, 700, .08); },
  sniper: () => { noise(.08, 5000, .5, 'highpass'); noise(.5, 700, .7); tone(110, 30, .4, .5, 'sine'); tone(900, 200, .06, .2, 'sawtooth'); later(() => { noise(.05, 2800, .22, 'bandpass'); later(() => noise(.06, 1900, .26, 'bandpass'), 170); }, 420); },
  scatter: () => { noise(.3, 1100, .85); tone(130, 36, .24, .5, 'sawtooth'); noise(.07, 4200, .3, 'highpass'); later(() => noise(.05, 2600, .22, 'bandpass'), 330); later(() => { noise(.06, 1500, .26, 'bandpass'); tone(160, 110, .04, .12, 'square'); }, 470); },
  cannon: (vol = 1) => { noise(.22, 800, .8 * vol); tone(95, 30, .26, .6, 'sine'); tone(300, 80, .08, .3, 'square'); noise(.4, 300, .25); },
  dry: () => { tone(1100, 900, .03, .12, 'square'); noise(.03, 5000, .15, 'highpass'); },
  kill: (weak = false) => { tone(660, 990, .07, .16, 'triangle'); later(() => tone(990, 1480, .1, .14, 'triangle'), 60); if (weak) later(() => tone(1320, 1320, .25, .1, 'triangle'), 120); },
  /** A round going past the player's head: `pan` -1 left to 1 right, `near` 0 (2 m off) to 1 (brushing the ear), `at` a delay in seconds. */
  whiz: (vol = 1, pan = 0, near = 0, at = 0) => { void pan; void at; noise(.05, 3800 + near * 2000, (.2 + near * .25) * vol, 'highpass'); noise(.14, 2400, .1 * vol, 'bandpass'); },
  /** A ricochet's whine. */
  whine: (vol = 1) => { tone(3200, 1100, .28, .05 * vol, 'sine'); },
  /** A spent case landing and ringing. `at` is when it lands; `kind` 0 rifle, 1 Long Rifle, 2 scattergun shell. */
  brass: (at = .4, kind = 0) => { later(() => tone(kind === 2 ? 900 : 3600, kind === 2 ? 700 : 3400, .06, .05, 'triangle'), at * 1000); },
  /** The tail after the player's own shot: `close` 0 open ground (a long low roll) to 1 a wall beside them (a quick slap back). `kind` 0 rifle, 1 scattergun, 2 Long Rifle, 3 cannon, 4 pistol. */
  tail: (close = 0, kind = 0) => { void kind; later(() => noise(.08, 1800, .12 * close, 'bandpass'), 40); noise(.6, 300, .06 * (1 - close)); },
  /** One heartbeat under low health. */
  heart: (vol = 1) => { tone(60, 40, .1, .25 * vol, 'sine'); later(() => tone(55, 38, .09, .18 * vol, 'sine'), 170); },
  /** The bell for a weak-point hit, a step higher for each one in a row (1 to 6). */
  chain: (n = 1) => { const f = 880 * Math.pow(2, 2 * (Math.max(1, n) - 1) / 12); tone(f, f, .25, .1, 'triangle'); },
  win: () => { [523, 659, 784, 1046].forEach((f, i) => later(() => tone(f, f, .25, .2, 'triangle'), i * 140)); },
  lose: () => { [392, 330, 262, 196].forEach((f, i) => later(() => tone(f, f, .3, .2, 'sawtooth'), i * 180)); },
  // A bullet landing on a body. `kind` 0 is Ironhold plate, 1 Veyl crystal, 2 Gloam hide, 3 a shield.
  impact: (vol = 1, kind = 0, heavy = false) => { noise(.05, kind === 1 ? 3600 : kind === 2 ? 500 : 1400, .3 * vol, kind === 2 ? 'lowpass' : 'bandpass'); if (heavy) tone(160, 60, .09, .2 * vol, 'sine'); },
  // A bullet landing on the world. `kind` 0 dirt, 1 rock, 2 metal, 3 crystal, 4 Gloam growth, 5 wood, 6 ooze.
  ricochet: (vol = 1, kind = 0) => { noise(.05, kind === 0 ? 700 : 2600, .25 * vol, 'bandpass'); if (kind === 2) tone(2400, 900, .12, .06 * vol, 'sine'); },
  // A body hitting the ground. `kind` 0 a person, 1 a Gloam body, 2 a walker or anything that size.
  bodyfall: (vol = 1, kind = 0) => { noise(.14, kind === 2 ? 240 : 420, (kind === 2 ? .7 : .4) * vol); tone(kind === 2 ? 80 : 120, 40, .16, .3 * vol, 'sine'); },
  // Veyl crystal giving way. `crack` is the small warning crack before the break.
  shatter: (vol = 1, big = false, crack = false) => { noise(crack ? .06 : .3, 4200, (crack ? .2 : .4) * vol, 'highpass'); if (!crack) tone(big ? 500 : 900, 120, .3, .2 * vol, 'sine'); },
  // A Gloam body bursting or being opened up.
  splat: (vol = 1, big = false) => { noise(big ? .28 : .14, 520, (big ? .6 : .35) * vol); tone(200, 70, .12, .15 * vol, 'sine'); },
  // ---- stage 8b: steps, the kill ladder and the state cues (the sampled set below says what each one is)
  stepAt: (v = 1, side = 0, w = 1, gait = 0) => { const k = v * STEPK[gait]; if (gait === 4) { noise(.5, side === 1 ? 4000 : 1400, .12 * v, 'bandpass'); return; } noise(.06, side === 1 ? 3600 : side === 2 ? 600 : w === 2 ? 260 : 420, .12 * k, side === 1 ? 'highpass' : 'lowpass'); if (w === 2 || gait === 3) tone(90, 40, .1, .12 * k, 'sine'); },
  confirm: (n = 1, weak = false, side = 0) => { const f = [587, 784, 392][side] * LADDER_UP(n); tone(f, f, .12, .14, side === 1 ? 'sine' : side === 2 ? 'sawtooth' : 'triangle'); if (weak) later(() => tone(f * 2, f * 2, .2, .1, 'triangle'), 50); },
  guard: (side = 0, what = 0) => { const m = what === 2 ? .7 : 1; if (what === 1) { tone(side === 2 ? 70 : 440, side === 2 ? 140 : 880, .5, .06, 'sine'); return; } if (side === 1) { noise(.3, 4200, .35 * m, 'highpass'); tone(1175, 600, .3, .1 * m, 'sine'); } else if (side === 2) { noise(.2, 500, .4 * m); tone(110, 45, .2, .2 * m, 'sine'); } else { tone(1046, 980, .25, .14 * m, 'triangle'); noise(.05, 3000, .25 * m, 'bandpass'); } },
};
/** Step levels by gait: 0 walk, 1 sprint (louder), 2 crouched (near silent), 3 landing (a thud), 4 a slide's scrape, 5 pushing off (a jump). */
export const STEPK = [1, 1.3, .2, 1.35, 1, .9];
/** The kill ladder (stage 8b): kills within 4 s of each other climb these five steps (semitones over the first), a major pentatonic. */
export const LADDER = [0, 2, 4, 7, 9];
const LADDER_UP = (n: number) => Math.pow(2, LADDER[Math.max(1, Math.min(5, Math.round(n))) - 1] / 12);

// ---------------------------------------------------------------- samples
// How the new set is mixed, after the way ASMR and foley recordists work: every sound is close and dry
// (no room), the top is damped so it lands as a deep "thock" rather than a bright clack, and the weight
// sits in the low end. Each action layers a real transient (the click, the crack, the knock) over a body
// (a thump or a sub tone). Every play picks a different take and nudges its pitch, so a sound heard fifty
// times a minute never turns into a machine gun of the same file.
const bank: Record<string, AudioBuffer[]> = {}, lastPick: Record<string, number> = {};
let ready = false;
function loadBank() {
  if (!ctx) return; const c = ctx, keys = Object.keys(BANK); let left = keys.length; if (!left) return;
  for (const k of keys) {
    const bin = atob(BANK[k]), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const group = k.replace(/_\d+$/, '');
    c.decodeAudioData(bytes.buffer).then(b => { (bank[group] = bank[group] || []).push(b); if (--left === 0) ready = !!bank.crack; }, () => { left = -1; });
  }
}
type Opt = { rate?: number, at?: number, lp?: number, jit?: number, pan?: number };
// ---------------------------------------------------------------- where a sound sits
// Every sound from the world is placed left or right of the listener, the way a close-miked foley take is: near things sit
// almost in the middle, far ones off to their side. `PAN` is the place of whatever is playing now; `withPan` sets it for one call.
//
// Stage 8b: in first person the ear is the camera, and a sound from the world is placed in full (see `where` below): how loud it is
// for its distance, which side it is on, a little duller from behind, a touch brighter from above, and muffled through a wall.
// Each world sound plays as one "voice" (a gain node of its own, through its own filters and panner), so at most HEAR.voices
// play at once and the quietest give way. In the command view the old left-right placing is kept.
let PAN = 0, earX = 0, earY = 1.6, earZ = 0, earYaw = 0, earFP = false;
/** Where the next placed world sound comes from (set by game.vol and placeNext), and the level its caller worked out for it (`v0`). */
let spot: { x: number; y: number; z: number; v0: number } | null = null;
/** Every dial of the listener. Distances in metres, filter corners in hertz. */
export const HEAR = {
  /** Each class of sound: `reach` is how far off it has faded to nothing (its level is (1 - d/reach)², the old curve with its own
   *  reach), and `lp` the low pass corner it has closed to by then (it closes evenly in octaves, from fully open at the ear). */
  cls: {
    /** Close weapon mechanics: reloads, brass, a dry click. Gone by 25 m. */ mech: { reach: 25, lp: 3000 },
    /** Footsteps: about 20 m. */ step: { reach: 20, lp: 2600 },
    /** Hits on bodies and the world, deaths and falls, blades and bites. */ body: { reach: 70, lp: 2200 },
    /** Casts, buildings and anything else: the old 90 m. */ world: { reach: 90, lp: 1700 },
    /** Gunshots and other ranged attacks: they carry to 120 m and lose their top end on the way. */ gun: { reach: 120, lp: 1400 },
    /** Explosions carry furthest and arrive as a low rumble. */ boom: { reach: 220, lp: 650 },
  },
  /** A sound from straight behind keeps `gain` of its level (about -2 dB) and gets a low pass at `lp`; less of both as it comes round to the side. */
  back: { gain: .78, lp: 5200 },
  /** Height: a source `up` metres or more above the ear gets `upDb` dB more top (a high shelf at `shelf` Hz), one as far below gets
   *  `downDb`, in between in proportion. A slight change: enough to tell a sniper on a ridge from a body in a ditch. */
  up: 8, upDb: 2.5, downDb: -3.5, shelf: 4500,
  /** A rise of ground, a building, a rock or a piece of cover between the ear and the source: about -9 dB and a low pass at 900 Hz. */
  wall: { gain: .355, lp: 900 },
  /** At most `rays` wall checks a frame; each source's answer is kept for `keep` seconds. */
  rays: 12, keep: .2,
  /** At most this many world sounds play at once: the nearest and loudest keep their place, the quietest give way. */
  voices: 24,
  /** Low health dulls the whole mix: the master low pass closes from `open` toward `shut` as setDull goes from 0 to 1. */
  open: 20000, shut: 2400,
};
export type HearCls = keyof typeof HEAR.cls;
/** The class each placed sound is heard as. Anything not named is 'world'. */
const CLS: Record<string, HearCls> = { shot: 'gun', turret: 'gun', zap: 'gun', cannon: 'gun', spit: 'gun', blast: 'gun', boom: 'boom',
  impact: 'body', ricochet: 'body', bodyfall: 'body', ko: 'body', shatter: 'body', splat: 'body', slash: 'body', bite: 'body', clang: 'body', whine: 'body', dash: 'body', throw: 'body', charge: 'body',
  reload: 'mech', brass: 'mech', dry: 'mech', step: 'step', stepAt: 'step' };
/** Level for a distance in one class: 1 at the ear, 0 at its reach. */
export const levelAt = (cls: HearCls, d: number) => Math.max(0, 1 - d / HEAR.cls[cls].reach) ** 2;
/** The low pass corner for a distance in one class: 16 kHz at the ear, closing evenly in octaves to the class's `lp` at its reach. */
export const lowAt = (cls: HearCls, d: number) => 16000 * (HEAR.cls[cls].lp / 16000) ** Math.min(1, d / HEAR.cls[cls].reach);
/** Where the listener stands and which way they face (radians, the game's yaw), and whether that is the first person camera (`fp`).
 *  Called every frame. A mark nobody used by the end of the frame is dropped, and the frame's wall checks start again. */
export function setEar(x: number, z: number, yaw: number, y = earY, fp = false) { earX = x; earZ = z; earYaw = yaw; earY = y; earFP = fp; spot = null; raysLeft = HEAR.rays; }
/** Left (-1) to right (1) for a spot in the world, as heard from the ear. Close sounds stay near the middle. */
export function panOf(x: number, z: number) {
  const dx = x - earX, dz = z - earZ, d = Math.hypot(dx, dz); if (d < .5) return 0;
  // yaw 0 faces +z; the listener's right is (-cos yaw, sin yaw), and `side` is the offset along the left
  const fx = Math.sin(earYaw), fz = Math.cos(earYaw), side = (fz * dx - fx * dz) / d;
  return Math.max(-1, Math.min(1, -side * .85 * Math.min(1, d / 5)));
}
/** game.vol marks where the next world sound comes from; the next placed sfx call takes the mark and clears it. `v0` is the level the
 *  caller worked out for that distance, so the call's own level can be read as a share of it. */
export function heardAt(x: number, z: number, y = 1, v0 = 1) { spot = { x, y, z, v0 }; }
/** The same, for a caller with its own distance curve (`v0` its level there). */
export const placeNext = (x: number, y: number, z: number, v0: number) => { spot = { x, y, z, v0 }; };
export function withPan<T>(p: number, f: () => T): T { const o = PAN; PAN = p; try { return f(); } finally { PAN = o; } }

// ---- walls: one ray from the ear to the source, through whatever the game says stands between (src/feel.ts wallBetween)
let wallFn: ((ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean) | null = null, raysLeft = HEAR.rays;
type WallMemo = Map<string, { t: number; b: boolean }>;
const memos = new WeakMap<object, WallMemo>(); let wallMemo: WallMemo = new Map();
/** The game's own check for something solid between two points (no dice), or null for none. Set every frame by the screen that owns the
 *  ear; each check function keeps its own answers, so two screens taking turns (split screen) do not wipe each other's. */
export function setWalls(f: typeof wallFn) { if (f === wallFn) return; wallFn = f; if (f) { let m = memos.get(f); if (!m) memos.set(f, m = new Map()); wallMemo = m; } }
/** True when the source is behind something. Each source (to the nearest metre) is checked at most once every HEAR.keep seconds,
 *  and at most HEAR.rays new checks are made a frame; past that a source keeps its last answer, or counts as open if it has none. */
function walled(x: number, y: number, z: number) {
  if (!wallFn) return false; const now = ctx ? ctx.currentTime : 0, k = Math.round(x) + ',' + Math.round(y / 2) + ',' + Math.round(z), m = wallMemo.get(k);
  if (m && now - m.t < HEAR.keep) return m.b;
  if (raysLeft <= 0) return m ? m.b : false;
  raysLeft--; hearStats.rays++; const b = wallFn(earX, earY, earZ, x, y, z); if (b) hearStats.walled++;
  if (wallMemo.size > 300) for (const [kk, mm] of wallMemo) if (now - mm.t > 1) wallMemo.delete(kk);
  wallMemo.set(k, { t: now, b }); return b;
}
/** Stage 10 subtitles: told of each placed world sound heard in first person, with its name and where it is (src/subs.ts). Browser only. */
export const HEARD = { fn: null as null | ((name: string, p: Place) => void) };
/** What the listener model makes of a source: `pan` -1..1, `gain` the level for distance, side and walls, `lp` the low pass corner,
 *  `db` the height shelf, and `d` the distance. */
export interface Place { pan: number; gain: number; lp: number; db: number; d: number; wall: boolean; /** How far in front: 1 straight ahead, -1 straight behind. */ front?: number }
export function where(x: number, y: number, z: number, cls: HearCls): Place {
  const dx = x - earX, dy = y - earY, dz = z - earZ, dh = Math.hypot(dx, dz), d = Math.hypot(dh, dy);
  // Left and right: the sine of the angle off the way the ear faces. A StereoPannerNode given a single channel pans it with equal power
  // (the left and right levels are the cosine and sine of the same angle), so a sound going round the head keeps its loudness.
  const fx = Math.sin(earYaw), fz = Math.cos(earYaw), right = dh > .01 ? (-fz * dx + fx * dz) / dh : 0, front = dh > .01 ? (fx * dx + fz * dz) / dh : 1;
  const pan = Math.max(-1, Math.min(1, right * Math.min(1, dh / 1.5)));
  let gain = levelAt(cls, d), lp = lowAt(cls, d);
  // Behind: a little quieter and duller, more so the further round it is (none at all from the side or in front).
  if (front < 0 && dh > 1) { const b = -front; gain *= 1 - (1 - HEAR.back.gain) * b; lp = Math.min(lp, 16000 * (HEAR.back.lp / 16000) ** b); }
  // Height: a high shelf, up for a source above the ear, down for one below.
  const h = Math.max(-1, Math.min(1, dy / HEAR.up)), db = h > 0 ? h * HEAR.upDb : -h * HEAR.downDb;
  // A wall: about 9 dB down and muffled.
  const wall = d > 2 && walled(x, y, z); if (wall) { gain *= HEAR.wall.gain; lp = Math.min(lp, HEAR.wall.lp); }
  return { pan, gain, lp, db, d, wall, front };
}

// ---- voices: each world sound plays through its own gain node, so the quietest can be let go when too many play at once
/** The priority of the player's own sounds and the interface: they always play and are not counted in the budget. */
const OWN = 10;
interface Voice { g: GainNode; input: AudioNode; end: number; pri: number; placed: boolean; pans: Map<number, AudioNode> | null; name: string }
let cur: Voice | null = null; const voices: Voice[] = [];
/** What the listener has done, for the tests and the sound board: voices started, given way (dropped: never started; cut: faded out
 *  for a louder one), the most playing at once, wall checks made and how many found a wall. */
export const hearStats = { started: 0, dropped: 0, cut: 0, most: 0, rays: 0, walled: 0, last: null as null | { name: string; place: Place | null; pri: number } };
/** Marks the end of something the current voice plays, so the voice is counted as playing until then. */
function note(end: number) { if (cur && end > cur.end) cur.end = end; }
/** Starts a voice for one sound: placed (`p`) through a low pass, a height shelf, its level and a panner; or plain. `pri` is how loud
 *  it will be, to decide who gives way. Null if it is quieter than every one of the HEAR.voices already playing. */
function openVoice(name: string, pri: number, p: Place | null): Voice | null {
  if (!ctx || !master) return null; const c = ctx, now = c.currentTime, own = pri >= OWN;
  for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end < now) voices.splice(i, 1);
  if (!own && voices.length >= HEAR.voices) {
    let wi = 0; for (let i = 1; i < voices.length; i++) if (voices[i].pri < voices[wi].pri) wi = i;
    const w = voices[wi]; if (w.pri >= pri) { hearStats.dropped++; return null; }
    w.g.gain.setTargetAtTime(0, now, .015); w.end = 0; voices.splice(wi, 1); hearStats.cut++;
  }
  const g = c.createGain(); let input: AudioNode = g;
  if (p) {
    g.gain.value = p.gain; const sp = (c as any).createStereoPanner ? c.createStereoPanner() : null; if (sp) { sp.pan.value = p.pan; g.connect(sp); sp.connect(master); } else g.connect(master);
    if (Math.abs(p.db) > .25) { const sh = c.createBiquadFilter(); sh.type = 'highshelf'; sh.frequency.value = HEAR.shelf; sh.gain.value = p.db; sh.connect(g); input = sh; }
    if (p.lp < 15000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = p.lp; f.Q.value = .5; f.connect(input); input = f; }
  } else g.connect(master);
  const v: Voice = { g, input, end: now + .05, pri, placed: !!p, pans: null, name }; if (!own) voices.push(v); hearStats.started++; hearStats.most = Math.max(hearStats.most, voices.length); return v;
}
/** Plays `f` as one voice. Placed with `p` when given; `pri` is its expected level. */
function inVoice<T>(name: string, pri: number, p: Place | null, f: () => T): T | undefined {
  const v = openVoice(name, pri, p); if (!v) return undefined; hearStats.last = { name, place: p, pri };
  const pv = cur; cur = v; try { return f(); } finally { cur = pv; }
}
const outs = new Map<number, AudioNode>();
/** The node a sound plugs into: the current voice (through a panner of its own when an unplaced voice asks for one), or with no voice
 *  the master bus, through a stereo panner when it is off centre (shared per rounded place). */
function out(pan = PAN): AudioNode {
  if (!ctx || !master) return master!; const k = Math.round(pan * 10) / 10, v = cur;
  if (v) { if (v.placed || !k || !(ctx as any).createStereoPanner) return v.input; v.pans = v.pans || new Map(); let n = v.pans.get(k); if (!n) { const sp = ctx.createStereoPanner(); sp.pan.value = k; sp.connect(v.g); v.pans.set(k, n = sp); } return n; }
  if (!k || !(ctx as any).createStereoPanner) return master;
  let n = outs.get(k); if (!n) { const sp = ctx.createStereoPanner(); sp.pan.value = k; sp.connect(master); outs.set(k, n = sp); } return n;
}
/** Low health: 0 leaves the mix open, 1 closes the master low pass to HEAR.shut. Eased over a quarter second. */
export function setDull(k: number) { if (!ctx || !dull) return; k = Math.max(0, Math.min(1, k)); dull.frequency.setTargetAtTime(HEAR.open * (HEAR.shut / HEAR.open) ** k, ctx.currentTime, .25); }
/** Plays a take from a group of samples. `lp` closes a low pass on it (distant sounds are duller), `at` delays it in seconds. */
function S(name: string, peak: number, o: Opt = {}) {
  peak *= level; const list = bank[name]; if (!ctx || !master || !list || peak < .004) return;
  let i = Math.floor(Math.random() * list.length); if (list.length > 1 && i === lastPick[name]) i = (i + 1) % list.length; lastPick[name] = i;
  const t = ctx.currentTime + (o.at || 0), src = ctx.createBufferSource(), g = ctx.createGain(), jit = o.jit ?? .05;
  src.buffer = list[i]; src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() * 2 - 1) * jit); g.gain.value = peak;
  let tail: AudioNode = src; if (o.lp && o.lp < 16000) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = .5; src.connect(f); tail = f; }
  tail.connect(g); g.connect(out(o.pan ?? PAN)); src.start(t); note(t + list[i].duration / src.playbackRate.value); grab?.src.push(src);
}
/** A pure sine, gliding f0 to f1: for tuned things only (bells, chimes, a Veyl note). Never under a hit: a gliding sine is a "boink". */
function pure(f0: number, f1: number, dur: number, peak: number, at = 0) {
  peak *= level; if (!ctx || !master || peak < .004) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g); g.connect(out()); o.start(t); o.stop(t + dur + .05); note(t + dur);
}
/** Weight under a transient: low noise through two low passes, fast in and dying over `dur`. No pitch to hear, so a hit
 *  lands as a thump instead of a "boink". f0/f1 set the band (the higher of the two is the corner); a rising pair swells in. */
function sub(f0: number, f1: number, dur: number, peak: number, at = 0) {
  const fc = Math.max(40, Math.max(f0, f1) * 1.25), up = f1 > f0;
  // white noise keeps only fc/24000 of its power under the corner: scale back up so it weighs what the sine did
  peak *= level * 1.1 * Math.sqrt(24000 / fc); if (!ctx || !master || !noiseBuf || peak < .004) return;
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), a = ctx.createBiquadFilter(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; a.type = b.type = 'lowpass'; a.Q.value = .5; b.Q.value = .6; a.frequency.value = fc;
  b.frequency.setValueAtTime(up ? fc * .6 : fc, t); b.frequency.exponentialRampToValueAtTime(up ? fc : Math.max(30, fc * .55), t + dur);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), t + (up ? dur * .7 : .003)); g.gain.exponentialRampToValueAtTime(.0001, t + dur * (up ? 1 : 1.15));
  s.connect(a); a.connect(b); b.connect(g); g.connect(out()); s.start(t, Math.random() * .5, dur * 1.2 + .05); note(t + dur * 1.2);
}
/** A breath of filtered noise that swells in and dies away: air, hiss, sand, steam. `f0`→`f1` sweeps the band. */
function swell(dur: number, f0: number, f1: number, peak: number, at = 0, q = .8, rise = .3) {
  peak *= level; if (!ctx || !master || !noiseBuf || peak < .004) return;
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), t + dur * rise); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out()); s.start(t, Math.random() * .5, dur + .05); note(t + dur);
}
/** A soft sine bell: quick bloom, a long smooth fall, a quiet octave and fifth above for shine. Tuned sounds for the Veyl. */
function bell(f: number, dur: number, peak: number, at = 0) { pure(f, f * .998, dur, peak, at); pure(f * 2.001, f * 2, dur * .55, peak * .3, at); pure(f * 3.003, f * 3, dur * .3, peak * .1, at); }
/** Far away sounds lose their top end before they lose their level. */
const far = (v: number) => cur?.placed ? 16000 : 900 + 13000 * Math.min(1, v) ** 1.6;   // a placed sound (stage 8b) gets its distance low pass from where it is instead
/** A soft, low chime for rewards: sine with a quick bloom, no buzz. */
function chime(f: number, dur: number, peak: number, at = 0) { pure(f, f * .995, dur, peak, at); pure(f * 2, f * 1.99, dur * .6, peak * .25, at); }

const sampled: typeof synth = {
  shot: (v = 1) => { S('gun_rifle', .5 * v, { lp: far(v), rate: .97, jit: .04 }); },
  turret: (v = 1) => { S('gun_heavy', .55 * v, { lp: far(v), jit: .04 }); },
  hit: (v = 1) => { S('punch', .6 * v, { rate: 1.05 }); S('pebble', .14 * v, { rate: 1.1 }); },
  slash: (v = 1) => { S('slice', .3 * v, { lp: Math.min(far(v), 2400), rate: .85 }); S('swish', .3 * v, { lp: far(v) }); },
  ko: (v = 1, veyl = true) => {
    if (veyl) { S('glass', .5 * v, { lp: far(v), rate: .85 }); S('shimmer', .3 * v, { lp: far(v), rate: .9 }); sub(180, 60, .3, .18 * v); }
    else { S('punch_heavy', .55 * v, { lp: far(v) }); S('thud_soft', .45 * v, { at: .05 }); S('cloth', .2 * v, { lp: far(v) }); }
  },
  step: (heavy = false, walker = false) => {
    if (walker) { S('stomp', .55, { rate: .9 }); S('plate', .1, { rate: .6 }); sub(70, 32, .18, .3); }
    else if (heavy) { S('step', .24, { rate: .82, lp: 5000, jit: .08 }); S('thud_soft', .14, { rate: 1.2 }); }
    else S('step', .2, { lp: 6000, jit: .1 });
  },
  crit: () => { S('tink', .26, { rate: 1.15 }); },
  streak: (n: number) => { [0, 4, 7, 12].slice(0, Math.min(4, n)).forEach((st, i) => { S('knock', .22, { at: i * .07, rate: Math.pow(2, st / 12), jit: 0 }); chime(440 * Math.pow(2, st / 12), .16, .07, i * .07); }); },
  boom: (v = 1) => { const lp = far(v); S('blast_big', .8 * v, { lp: Math.min(lp, 7000), jit: .04 }); if (v > .3) S('rumble', .2 * v, { at: .03 }); },
  blast: (v = 1) => { const lp = far(v); S('blast_small', .5 * v, { lp, jit: .05 }); S('gun_heavy', .32 * v, { lp, rate: .92 }); },
  clang: (v = 1) => { S('metal', .5 * v, { lp: far(v) }); S('plate', .32 * v, { rate: 1.1, lp: far(v) }); },
  hurt: () => { S('punch_heavy', .55, { rate: .95 }); sub(120, 55, .16, .3); },
  throw: () => { S('swish', .4); S('cloth', .14); },
  zap: (v = 1) => { S('veyl_shot', .8 * v, { lp: far(v), jit: .06 }); },
  dash: (v = 1) => { S('whoosh', .45 * v, { lp: far(v), rate: .9 }); S('cloth', .16 * v); },
  charge: (v = 1) => { S('rise', .45 * v, { lp: far(v), rate: .9 }); S('field', .18 * v, { lp: Math.min(far(v), 3000), rate: .8 }); sub(50, 110, .85, .14 * v); },
  ore: () => { S('mine', .42, { jit: .07 }); S('pebble', .22, { at: .045, rate: .85, jit: .12 }); },
  drop: (v = 1, grade = 0) => { S('metal', .34 * v, { rate: 1.3, lp: far(v) }); S('pebble', .2 * v, { at: .05, lp: far(v) }); if (grade >= 3) [0, 4, 7, grade >= 4 ? 12 : 7].forEach((st, i) => chime(880 * Math.pow(2, st / 12), .32, .1 * v, .06 + i * .075)); },
  bank: () => { S('pour', .42, { rate: .72 }); S('thunk', .4); sub(90, 50, .2, .15); },
  blip: () => { S('ui_tap', .80); S('rocker_soft', .30, { at: .008 }); },
  select: () => { S('ui_tap_firm', .76, { rate: .9 }); S('ui_clip', .27, { at: .015, rate: .8 }); sub(180, 140, .05, .10); },
  order: () => { S('ui_snap', .65, { rate: .85 }); S('knock', .38, { rate: 1.2, at: .01 }); sub(140, 90, .06, .13); },
  attack: () => { S('ui_latch', .72, { rate: .8 }); S('knock_hard', .38, { rate: 1.5 }); sub(110, 60, .08, .19); },
  tick: () => { S('ui_toggle', .57, { jit: .08 }); },
  open: () => { S('card_slide', .5, { rate: 1.1, lp: 2600 }); S('ui_latch', .49, { at: .05 }); },
  close: () => { S('card_slide', .4, { rate: 1.35, lp: 2600 }); S('ui_off', .53, { at: .03 }); },
  queue: () => { S('ui_button', .76, { rate: .85 }); S('thunk', .38, { rate: 1.5, at: .01 }); chime(523.3, .18, .057, .02); },
  trained: () => { S('ui_latch', .61); chime(392, .4, .095, .02); chime(587.3, .5, .076, .1); },
  cast: () => { S('ui_clip', .65, { rate: .9 }); S('rocker_soft', .38, { at: .01 }); chime(880, .14, .038, .01); },
  cancel: () => { S('ui_off', .65); S('ui_tap', .38, { rate: .75, at: .03 }); },
  spit: (v = 1) => { const lp = Math.min(far(v), 4000); S('goo', .42 * v, { lp, rate: 1.1, jit: .12 }); S('swish', .2 * v, { lp, rate: .75 }); S('pop', .18 * v, { lp, rate: 1.4, jit: .15 }); },
  bite: (v = 1) => { const lp = Math.min(far(v), 4000); S('punch', .55 * v, { lp, rate: .9, jit: .1 }); S('squelch', .24 * v, { lp, rate: 1.15 }); S('slice', .14 * v, { lp: 2400, rate: .55 }); sub(130, 60, .08, .16 * v); },
  hatch: () => { S('squelch', .42, { rate: .8 }); S('pop', .32, { at: .08, rate: .7 }); S('goo', .25, { at: .14, rate: .9 }); sub(120, 70, .12, .1, .08); },
  zoom: (out = true) => { S(out ? 'whoosh' : 'suck', .18, { rate: out ? .7 : 1.3, lp: 3500 }); },
  deny: () => { S('denied', .34); S('off', .3); },
  place: (v = 1) => { S('thunk', .55 * v); S('latch', .34 * v, { at: .06, lp: far(v) }); },
  built: (v = 1) => { S('lock', .75 * v, { lp: far(v) }); S('thunk', .32 * v, { at: .3 }); chime(330, .3, .06 * v, .36); chime(495, .35, .05 * v, .44); },
  jump: () => { S('whoosh', .38, { rate: .8 }); S('field', .2, { rate: 1.5 }); S('cloth', .18, { at: .08 }); },
  card: () => { S('thud_soft', .6); S('knock_deep', .3); S('card', .42); },
  alarm: () => { S('bell', .42, { lp: 5000 }); S('bell', .34, { at: .32, rate: .84, lp: 4500 }); },
  callout: () => { S('rocker_soft', .38); S('knock', .18, { rate: 1.4 }); },
  mark: (danger = false) => { S('rocker_soft', .4, { rate: danger ? .8 : 1.2 }); if (danger) { S('bell', .3, { at: .05, rate: 1.3, lp: 5000 }); S('bell', .26, { at: .17, rate: 1.1, lp: 4500 }); } else { chime(880, .16, .06, .01); chime(1174.7, .2, .05, .08); } },
  count: (n = 3, side = 0) => { if (n > 0) { S('ui_button', .6, { rate: n === 1 ? 1.25 : 1 }); return; } if (side === 1) { chime(523.3, .9, .08); chime(659.3, .9, .07, .02); chime(784, .9, .06, .04); } else if (side === 2) { S('thunk', .5, { rate: .6 }); chime(110, .7, .07, .02); } else { S('bell', .55, { lp: 5200 }); S('metal', .3, { rate: 1.2, at: .02 }); } },
  // Three steps you hear, spread over the gun's reload time: mag out, mag in, then the bolt (or the ready click). The scattergun is shells
  // pushed in one by one and a pump; the Long Rifle has a heavy bolt; the rivet pistol is lighter all through. `gun` is the body's kind.
  reload: (dur = 1.5, gun = GUN.kind) => {
    if (gun === 'breacher') {
      for (let i = 0; i < 3; i++) { const t = dur * (.16 + i * .2); S('thunk', .3, { at: t, rate: 1.35 + i * .04, jit: .06 }); S('latch', .2, { at: t + .03, rate: 1.5, jit: .08 }); S('cloth', .06, { at: t - .05 }); }
      S('slide', .34, { at: dur * .82 }); S('latch', .44, { at: dur * .82 + .12, rate: .9 }); return;
    }
    const pistol = gun === 'patch', long = gun === 'longshot', r = pistol ? 1.2 : long ? .9 : 1;
    S('mag_out', .4, { rate: r }); S('cloth', .1);
    S('mag_in', .42, { at: dur * .52, rate: r }); S('latch', .3, { at: dur * .52 + .02, rate: r });
    if (long) { S('act_heavy', .42, { at: dur * .82 }); S('bolt', .5, { at: dur * .82 + .14, rate: .9 }); }
    else { S('bolt', pistol ? .36 : .5, { at: dur * .86, rate: r }); S('act_light', .28, { at: dur * .86 + .05, rate: r }); }
  },
  rifle: (low = 0) => { S('gun_rifle', .55, { rate: 1 + low * .05, jit: .03 }); S('act_light', .1, { at: .03, rate: 1.1 }); },
  pistol: (low = 0) => { S('gun_pistol', .56, { rate: 1 + low * .05, jit: .03 }); S('act_light', .16, { at: .02, rate: 1.25 }); },
  sniper: () => { S('gun_sniper', .78, { jit: .02 }); S('act_heavy', .3, { at: .42 }); S('bolt', .4, { at: .6 }); },
  scatter: () => { S('gun_scatter', .78, { jit: .03 }); S('slide', .32, { at: .33 }); S('latch', .44, { at: .47 }); },
  cannon: (v = 1) => { S('gun_cannon', .7 * v, { lp: far(v), jit: .04 }); },
  dry: () => { S('dry', .8); S('off', .3); },
  // A kill: a deep knock and a short chime. A weak-point kill has its own: a harder knock and a rising pair of bells over it.
  kill: (weak = false) => {
    if (!weak) { S('knock', .45, { rate: .9, jit: .02 }); S('space', .28); chime(660, .14, .05, .03); return; }
    S('knock_hard', .42, { rate: .82, jit: .02 }); S('space', .3); chime(660, .18, .05, .02); bell(990, .4, .05, .06); bell(1480, .55, .04, .13);
  },
  // A round going past the player's head: the crack of it, then the hiss falling in pitch as it goes on. Placed left or right by `pan`.
  whiz: (v = 1, pan = 0, near = 0, at = 0) => withPan(pan, () => {
    S('crack', (.3 + near * .35) * v, { at, rate: 1.3 + near * .4, jit: .08, lp: 6500 + near * 4000 });
    swell(.2 - near * .06, 5600 + near * 2400, 1500, (.08 + near * .1) * v, at + .004, 1.3, .18);
    if (near > .55) S('swish', .1 * v, { at: at + .01, rate: 1.7, lp: 7000 });
  }),
  whine: (v = 1) => { S('tink', .16 * v, { rate: 2.1, jit: .2, lp: far(v) }); swell(.34, 3600 + Math.random() * 1400, 1000, .09 * v, .03, 7, .12); },
  // Brass: a thin tink when it lands, a smaller one when it bounces. A scattergun shell is a hollow plastic knock.
  brass: (at = .4, kind = 0) => {
    if (kind === 2) { S('knock', .09, { at, rate: 1.9, jit: .12, lp: 5000 }); S('knock', .04, { at: at + .11, rate: 2.1, jit: .12, lp: 4000 }); return; }
    const r = (kind === 1 ? 1.45 : 1.9) + Math.random() * .4; S('tink', .07, { at, rate: r, jit: .1, lp: 9000 }); S('tink', .035, { at: at + .08 + Math.random() * .06, rate: r * 1.08, jit: .1, lp: 8000 });
  },
  // The shot's tail. Near a wall or a rock: a quick slap of it coming back. Out in the open: a long low roll off the far ground.
  tail: (close = 0, kind = 0) => {
    const big = kind === 1 || kind === 2 || kind === 3, k = big ? 1.4 : kind === 4 ? .7 : 1;
    if (close > .05) { S('crack_tail', .12 * k * (.4 + close * .6), { at: .03 + (1 - close) * .05, rate: big ? .8 : .95, lp: 3200 + close * 1500, jit: .06 }); S('knock', .05 * k * close, { at: .035 + (1 - close) * .05, rate: .7, lp: 1800 }); }
    if (close < .95) { swell(big ? 1.1 : .8, big ? 520 : 680, 160, .05 * k * (1 - close), .07, .7, .12); S('crack_tail', .07 * k * (1 - close), { at: .14, rate: .7, lp: 1500, jit: .05 }); }
  },
  // A heartbeat: two soft thumps, no pitch.
  heart: (v = 1) => { sub(70, 34, .14, .16 * v); sub(64, 30, .12, .11 * v, .2); },
  // The bell for weak-point hits in a row: a whole tone higher for each, up to six.
  chain: (n = 1) => { const f = 880 * Math.pow(2, 2 * (Math.max(1, Math.min(6, n)) - 1) / 12); bell(f, .45, .13); },
  win: () => { [523, 659, 784, 1046].forEach((f, i) => { chime(f / 2, .5, .12, i * .14); S('knock', .2, { at: i * .14, rate: f / 523, jit: 0 }); }); S('bell', .3, { at: .56, lp: 6000 }); },
  lose: () => { [392, 330, 262, 196].forEach((f, i) => chime(f / 2, .55, .18, i * .18)); S('knock_deep', .4, { at: .72 }); },
  impact: (v = 1, kind = 0, heavy = false) => {
    const lp = far(v);
    if (kind === 3) { S('zap', .2 * v, { lp, rate: 1.5, jit: .12 }); S('tink', .12 * v, { lp, rate: 1.5 }); }
    else if (kind === 1) { S('glass', .26 * v, { lp, rate: 1.55, jit: .12 }); S('tink', .2 * v, { lp, rate: .9, jit: .1 }); if (heavy) S('crunch', .2 * v, { lp, rate: 1.5 }); }
    else if (kind === 2) { S('punch', .4 * v, { lp: Math.min(lp, 3800), rate: .8, jit: .1 }); S('slice', .2 * v, { lp: Math.min(lp, 3000), rate: .62, jit: .12 }); if (heavy) S('crunch', .24 * v, { lp: 2400, rate: .7 }); }
    else { S('punch', .4 * v, { lp, rate: 1.05, jit: .1 }); S('pebble', .12 * v, { lp, rate: 1.2, jit: .14 }); if (heavy) { S('metal', .26 * v, { lp, rate: 1.15 }); S('punch_heavy', .3 * v, { lp }); } }
    if (heavy) sub(110, 48, .1, .2 * v);
  },
  ricochet: (v = 1, kind = 0) => {
    const lp = far(v);
    if (kind === 0) { S('pebble', .3 * v, { lp, rate: .8, jit: .2 }); S('thud_soft', .16 * v, { lp: Math.min(lp, 3000), rate: 1.5, jit: .15 }); }
    else if (kind === 1) { S('pebble', .34 * v, { lp, rate: 1.15, jit: .2 }); S('knock', .14 * v, { lp, rate: 1.6, jit: .15 }); }
    else if (kind === 2) { S('tink', .3 * v, { lp, rate: 1.1, jit: .2 }); S('metal', .2 * v, { lp, rate: 1.5, jit: .15 }); if (Math.random() < .35) swell(.18, 3400 + Math.random() * 900, 1300, .05 * v, .01, 5, .08); }
    else if (kind === 3) { S('glass', .22 * v, { lp, rate: 1.7, jit: .15 }); S('tink', .2 * v, { lp, rate: 1.3, jit: .15 }); }
    else if (kind === 5) { S('knock', .26 * v, { lp, rate: 1.35, jit: .15 }); S('crunch', .12 * v, { lp: Math.min(lp, 4000), rate: 1.6, jit: .15 }); }
    else if (kind === 6) { S('splash', .26 * v, { lp, rate: 1.3, jit: .15 }); S('goo', .12 * v, { lp: Math.min(lp, 3000), rate: 1.2, jit: .15 }); }
    else { S('slice', .22 * v, { lp: Math.min(lp, 3200), rate: .7, jit: .15 }); S('punch', .2 * v, { lp: Math.min(lp, 3000), rate: .7 }); }
  },
  bodyfall: (v = 1, kind = 0) => {
    const lp = far(v);
    if (kind === 2) { S('stomp', .7 * v, { lp, rate: .7 }); S('crunch', .5 * v, { lp, rate: .8 }); S('metal', .4 * v, { lp, rate: .6 }); S('plate', .3 * v, { lp, rate: .55, at: .08 }); sub(62, 26, .4, .4 * v); }
    else if (kind === 1) { S('thud_soft', .4 * v, { lp: Math.min(lp, 4000), rate: .9, jit: .1 }); S('slice', .14 * v, { lp: Math.min(lp, 2600), rate: .6 }); sub(90, 45, .12, .14 * v); }
    else { S('thud_soft', .5 * v, { lp, rate: .85, jit: .1 }); S('cloth', .22 * v, { lp, jit: .1 }); S('plate', .1 * v, { lp, rate: 1.25, at: .03, jit: .15 }); sub(84, 40, .14, .2 * v); }
  },
  shatter: (v = 1, big = false, crack = false) => {
    const lp = far(v);
    if (crack) { S('tink', .26 * v, { lp, rate: 1.4, jit: .2 }); S('glass', .16 * v, { lp, rate: 1.9, jit: .15 }); return; }
    S('glass', .6 * v, { lp, rate: big ? .6 : .95 }); S('glass', .34 * v, { lp, rate: big ? .85 : 1.4, at: .05 }); S('crunch', .34 * v, { lp, rate: big ? .9 : 1.5 }); S('tink', .2 * v, { lp, rate: .8, at: .16, jit: .2 }); S('pebble', .2 * v, { lp, rate: 1.3, at: .24, jit: .2 });
    sub(big ? 120 : 190, big ? 34 : 60, big ? .6 : .3, (big ? .4 : .2) * v); if (big) { S('boom', .4 * v, { lp: Math.min(lp, 3500) }); S('field', .3 * v, { lp, rate: .6 }); }
  },
  splat: (v = 1, big = false) => {
    const lp = Math.min(far(v), 4200);
    S('punch_heavy', (big ? .55 : .38) * v, { lp, rate: big ? .7 : .9 }); S('slice', (big ? .34 : .22) * v, { lp, rate: .55, jit: .12 }); S('crunch', (big ? .4 : .18) * v, { lp: 2200, rate: .6 });
    if (big) { S('pour', .3 * v, { lp: 2600, rate: .8, at: .05 }); sub(100, 36, .25, .3 * v); }
  },
  // ---- stage 8b
  // A footstep, one set per side. `v` the level, `side` 0 Ironhold (a boot on grit), 1 Veyl (a glassy tap), 2 Gloam (a click of claws on a
  // wet pad); `w` the body's weight (0 light, 1 ordinary, 2 heavy: lower, with a thump under it); `gait` as STEPK.
  stepAt: (v = 1, side = 0, w = 1, gait = 0) => {
    const k = v * STEPK[gait], r = (w === 2 ? .72 : w === 0 ? 1.12 : .94) * (gait === 1 ? 1.06 : 1), big = w === 2, thud = big || gait === 3;
    if (gait === 4) { swell(.6, side === 1 ? 5200 : side === 2 ? 1000 : 2600, side === 2 ? 380 : 900, .14 * v, 0, side === 1 ? 2.2 : .9, .12); S(side === 2 ? 'squelch' : side === 1 ? 'glass' : 'dirt', .12 * v, { rate: .7, lp: 5000 }); return; }
    if (side === 1) { S('tink', .38 * k, { rate: 1.6 * r, jit: .12, lp: 9000 }); S('glass', .15 * k, { rate: 1.9 * r, jit: .12, lp: 7000, at: .004 }); if (thud) { bell(big ? 330 : 520, .3, .025 * k); sub(150, 60, .1, .14 * k); } }
    else if (side === 2) { S('knock', .057 * k, { rate: 1.9 * r, jit: .15, lp: 5000 }); S('squelch', .095 * k, { rate: 1.25 * r, jit: .15, lp: 3000, at: .012 }); if (thud) sub(90, 40, .14, .22 * k); }
    else { S('step', .21 * k, { rate: r, jit: .1, lp: 6000 }); S('pebble', .06 * k, { rate: 1.2 * r, jit: .2, lp: 5000, at: .01 }); if (big) { S('stomp', .4 * k, { rate: .9 }); S('plate', .08 * k, { rate: .6 }); sub(70, 32, .18, .26 * k); } else if (gait === 3) S('thud_soft', .28 * k, { rate: 1.1 }); }
  },
  // The kill confirm, one step up LADDER for each kill within 4 s (`n` 1 to 5), in the killer's side's own timbre: Ironhold a ringing piece
  // of metal, the Veyl a glass chime, the Gloam a wet crack. A weak-point kill lays a brighter bell and a tink over it.
  confirm: (n = 1, weak = false, side = 0) => {
    const up = LADDER_UP(n);
    if (side === 1) { bell(784 * up, .5, .09); S('glass', .14, { rate: 1.3 * up, jit: .02 }); S('space', .2); }
    else if (side === 2) { S('crunch', .1, { rate: .9 * up, jit: .02 }); S('squelch', .2, { rate: 1.1 * up, jit: .02 }); sub(140, 60, .1, .05); chime(392 * up, .2, .035, .02); }
    else { S('metal', .28, { rate: 1.15 * up, jit: .02 }); S('knock', .3, { rate: .9 * up, jit: .02 }); chime(587 * up, .22, .05, .01); }
    if (weak) { bell(1568 * up, .45, .045, .05); S('tink', .18, { rate: 1.6 * up, at: .03, jit: .02 }); }
  },
  // A body's state cue. `what` 0: its guard broke (a Veyl shield gone, Ironhold plate down to half health, a Gloam hide split at half);
  // 1: it has started to grow back (a soft rising tone); 2: the shooter's own quieter mark of somebody else's break.
  guard: (side = 0, what = 0) => {
    const m = what === 2 ? .7 : 1;
    if (what === 1) { if (side === 1) { swell(.7, 600, 2400, .2, 0, 3, .85); pure(440, 880, .6, .12); } else if (side === 2) { sub(60, 120, .5, .06); S('squelch', .12, { rate: .7, at: .05 }); S('goo', .09, { rate: .8, at: .2 }); } else { S('ratchet', .2, { rate: 1.2 }); chime(330, .4, .03, .08); chime(495, .4, .025, .2); } return; }
    if (side === 1) { S('glass', .48 * m, { rate: .8 }); S('shimmer', .28 * m, { rate: 1.2 }); S('crunch', .08 * m, { rate: 1.4 }); bell(1175, .5, .05 * m, .02); sub(160, 60, .2, .2 * m); }
    else if (side === 2) { S('crunch', .14 * m, { rate: .8 }); S('squelch', .18 * m, { rate: .9 }); S('slice', .18 * m, { rate: .6 }); sub(110, 45, .2, .07 * m); }
    else { S('plate', .48 * m, { rate: 1.25 }); S('metal', .32 * m, { rate: 1.5 }); S('tink', .18 * m, { rate: 1.1, at: .02 }); chime(1046, .35, .045 * m, .01); }
  },
};
/** Which gun the player is holding (a body kind), so a reload sounds like that gun's. Set every first-person frame (hitfx.ts). For show only. */
export const GUN = { kind: '' };
/** Every sound effect. Plays the sampled set once it has decoded, the synthesised one until then. */
export const soundsReady = () => ready;
/** Both sets, for the sound board (tools/sfx/board.ts). */
export const sets = { synth, sampled };
/** World sounds placed by where game.vol last looked (or placeNext). A call whose level is well above the mark's own (more than half
 *  again) is not about that spot (the player's own sound, made right after a mark for something else) and stays centred. */
const PLACED = new Set(['whine', 'trained', 'hatch', 'spit', 'bite', 'shot', 'turret', 'slash', 'ko', 'boom', 'blast', 'zap', 'dash', 'charge', 'impact', 'ricochet', 'bodyfall', 'shatter', 'splat', 'clang', 'throw', 'callout', 'blip', 'built', 'place', 'drop', 'step', 'stepAt']);
/** How much louder than its caller's own curve a placed sound may come out (a class that carries further than game.vol's 90 m). */
const LIFT = 12;
/** One call of a sound effect, as the listener hears it (stage 8b). Headless, or in a silent copy of the game, it is the plain call. */
function play(k: string, f: (...a: any[]) => any, a: any[]) {
  if (!ctx || !master || !level) return f(...a);
  const s = spot, v = typeof a[0] === 'number' ? a[0] : -1;
  if (s && PLACED.has(k) && (v < 0 || v <= s.v0 * 1.5 + .02)) {
    spot = null;
    if (!earFP) { const pan = panOf(s.x, s.z); return inVoice(k, v < 0 ? .5 : v, null, () => withPan(v >= .999 ? 0 : pan, () => f(...a))); }   // the command view: as before
    if (v >= 0 && s.v0 <= 1e-4) return;   // the caller's own curve says nothing reaches here
    const p = where(s.x, s.y, s.z, CLS[k] || 'world'); HEARD.fn?.(k, p);   // subtitles (src/subs.ts)
    // The call's own level is a share of its caller's curve (v / v0); the listener's curve for its class takes that curve's place.
    if (v >= 0) p.gain *= Math.min(LIFT, levelAt(CLS[k] || 'world', p.d) / s.v0);
    const pri = p.gain * (v >= 0 ? v : .5); if (pri < .002) return;
    return inVoice(k, pri, p, () => f(...a));
  }
  return inVoice(k, OWN, null, () => f(...a));   // the player's own sounds and the interface: never give way, and not counted
}
export const sfx: typeof synth = new Proxy(synth, { get: (t, k: string) => {
  const f = (ready ? sampled : t)[k as keyof typeof synth] as any; if (typeof f !== 'function') return f;
  if (k === 'reload') return (...a: any[]) => { stopReload(); const r = grab = { src: [], timers: [] }; try { return play(k, f, a); } finally { grab = null; reloading = r; } };
  // The mark is read when the sound is called, not when it is looked up: `sfx.zap(g.vol(p))` looks up zap before g.vol makes the mark.
  return (...a: any[]) => play(k, f, a);
} });
/** Plays `f` (a cast or a wind-up from src/sound-abilities.ts) as a world sound from (x, y, z). `v0` is the level the caller gave it for
 *  that distance; `f` is called with the level. In the command view only the old left-right place is used. */
export function playAt(x: number, y: number, z: number, v0: number, f: (v: number) => void, cls: HearCls = 'world') {
  if (!ctx || !master || !level) return; if (!earFP) { const pan = panOf(x, z); inVoice('at', v0, null, () => withPan(pan, () => f(Math.min(1, v0)))); return; }
  const p = where(x, y, z, cls); HEARD.fn?.('at:' + cls, p); if (v0 > 1e-4) p.gain *= Math.min(LIFT, levelAt(cls, p.d) / v0); const pri = p.gain * Math.min(1, v0); if (pri < .002) return;
  inVoice('at', pri, p, () => f(Math.min(1, v0)));
}
/** Plays `play` into an offline context and returns what it made: for checking sounds without ears (tools/sfx/render.mjs). */
export async function renderOffline(secs: number, run: () => void): Promise<AudioBuffer | null> {
  if (!ready) return null; const keep = { ctx, master, noiseBuf, level, PAN }, oc = new OfflineAudioContext(2, Math.ceil(secs * 48000), 48000);
  const m = oc.createGain(), warm = oc.createBiquadFilter(), soft = oc.createBiquadFilter(), comp = oc.createDynamicsCompressor();
  m.gain.value = .5; warm.type = 'lowshelf'; warm.frequency.value = 140; warm.gain.value = 3; soft.type = 'highshelf'; soft.frequency.value = 7000; soft.gain.value = -3;
  comp.threshold.value = -14; comp.ratio.value = 4; comp.knee.value = 12; m.connect(warm); warm.connect(soft); soft.connect(comp); comp.connect(oc.destination);
  ctx = oc as unknown as AudioContext; master = m; level = 1; PAN = 0; outs.clear(); voiceT = 0; voices.length = 0; const fp = earFP; earFP = false;
  try { run(); } finally { ctx = keep.ctx; master = keep.master; level = keep.level; PAN = keep.PAN; outs.clear(); voices.length = 0; earFP = fp; }
  return oc.startRendering();
}
/** A looping take (an engine, a bed of crickets) whose level, place and speed are eased every frame. Silent until `set`. */
export interface Loop { set(gain: number, pan?: number, rate?: number): void; stop(): void }
export function loop(name: string, lp = 16000): Loop | null {
  if (!ctx || !master || !ready || !bank[name] || !level) return null; const c = ctx, list = bank[name];
  const src = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), sp = (c as any).createStereoPanner ? c.createStereoPanner() : null;
  src.buffer = list[Math.floor(Math.random() * list.length)]; src.loop = true; g.gain.value = .0001; f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = .5;
  src.connect(f); f.connect(g); if (sp) { g.connect(sp); sp.connect(master); } else g.connect(master);
  src.start(c.currentTime, Math.random() * src.buffer.duration); const lv = level; let dead = false;
  return {
    set(gain, pan = 0, rate = 1) { if (dead) return; const t = c.currentTime; g.gain.setTargetAtTime(Math.max(.0001, gain * lv), t, .12); if (sp) sp.pan.setTargetAtTime(pan, t, .1); src.playbackRate.setTargetAtTime(rate, t, .2); },
    stop() { if (dead) return; dead = true; const t = c.currentTime; g.gain.setTargetAtTime(.0001, t, .15); src.stop(t + .8); },
  };
}
/** The wind bed's level (1 is a normal breeze), set from the weather each frame. */
export function setWind(x: number) { if (ctx && windG) windG.gain.setTargetAtTime(.035 * Math.max(.2, Math.min(3, x)) * (level ? 1 : 0), ctx.currentTime, .8); }
/** The building blocks, for the sound sets in other files (sound-abilities.ts). */
export const kit = { S, sub, pure, swell, bell, chime, far, withPan, playAt, placeNext, ready: () => ready, has: (n: string) => !!bank[n] };
/** For test/hear.ts only: runs the sound system on a stand-in AudioContext `c` (none again with null), with a bank of one take per name in
 *  `names` so the sampled set plays. The game never calls it. */
export function testAudio(c: AudioContext | null, names: string[] = []) {
  for (const k in bank) delete bank[k]; voices.length = 0; spot = null; cur = null; outs.clear(); wallMemo.clear(); ctx = c;
  if (!c) { master = null; dull = null; ready = false; return; }
  master = c.createGain(); dull = c.createBiquadFilter(); noiseBuf = c.createBuffer(1, 4800, 48000); level = 1;
  for (const n of names) { const b = c.createBuffer(1, 4800, 48000); (b as any).tag = n; bank[n] = [b]; } ready = names.length > 0;
}
/** The voices playing now, loudest first (for the tests). */
export const playingVoices = () => voices.filter(v => !ctx || v.end >= ctx.currentTime).map(v => ({ name: v.name, pri: v.pri })).sort((a, b) => b.pri - a.pri);

// ---- seat (stage 9b): the hum of a driven vehicle or flier. Show only. Nobody has listened to these yet: they are built from reading what
// each should be. An engine is a low saw through a low pass that rises with speed; a hover a softer triangle with a slow beat; wings a
// filtered noise that throbs at the wingbeat. One loop per split-screen seat; `kind` 'none' fades it out.
const hums: ({ o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; g: GainNode; n: AudioBufferSourceNode; ng: GainNode; kind: string } | null)[] = [null, null];
export function seatHum(kind: 'engine' | 'hover' | 'wing' | 'none', speed: number, base = 55, time = 0) {
  if (!ctx || !master) return; const t = ctx.currentTime, h0 = hums[seat];
  if (kind === 'none' || !level) { if (h0) { h0.g.gain.setTargetAtTime(.0001, t, .1); h0.ng.gain.setTargetAtTime(.0001, t, .1); } return; }
  let h = h0; if (!h) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), n = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'triangle'; f.type = 'lowpass'; f.Q.value = 1.2; g.gain.value = .0001; ng.gain.value = .0001; nf.type = 'bandpass'; nf.frequency.value = 380; nf.Q.value = .8;
    o.connect(f); o2.connect(f); f.connect(g); g.connect(master); n.buffer = noiseBuf; n.loop = true; n.connect(nf); nf.connect(ng); ng.connect(master); o.start(); o2.start(); n.start();
    h = hums[seat] = { o, o2, f, g, n, ng, kind };
  }
  const k = Math.max(0, Math.min(1.5, speed)), beat = kind === 'wing' ? .5 + .5 * Math.sin(time * 26) : kind === 'hover' ? .85 + .15 * Math.sin(time * 5) : 1;
  h.o.frequency.setTargetAtTime(base * (1 + .6 * k), t, .12); h.o2.frequency.setTargetAtTime(base * (kind === 'hover' ? 2.01 : 1.5) * (1 + .4 * k), t, .12); h.f.frequency.setTargetAtTime(260 + 900 * k, t, .12);
  h.g.gain.setTargetAtTime((kind === 'wing' ? .012 : kind === 'hover' ? .03 : .045) * (.55 + .45 * k) * beat * level, t, .06);
  h.ng.gain.setTargetAtTime((kind === 'wing' ? .05 : kind === 'hover' ? .02 : .01) * (.4 + .6 * k) * beat * level, t, .05);
}
/** A seat's brake or a flier's sharp climb: a short scrape (engine) or a puff of air (hover and wings). Show only. */
export function seatCue(kind: 'brake' | 'lift', vol = 1) { if (kind === 'brake') { noise(.22, 1400, .14 * vol, 'bandpass'); tone(180, 90, .2, .05 * vol, 'sawtooth'); } else { noise(.3, 600, .1 * vol, 'lowpass'); } }
export function drillSound(on: boolean, biting: boolean) {
  if (!ctx || !master || !level) return;
  if (on && !drillOsc) { drillOsc = ctx.createOscillator(); drillGain = ctx.createGain(); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 1.5; drillOsc.type = 'sawtooth'; drillGain.gain.value = .0001; drillOsc.connect(lp); lp.connect(drillGain); drillGain.connect(master); drillOsc.start(); }
  if (drillOsc && drillGain) { const t = ctx.currentTime; drillGain.gain.setTargetAtTime(on ? (biting ? .16 : .07) * level : .0001, t, .04); drillOsc.frequency.setTargetAtTime(biting ? 70 + Math.random() * 16 : 110, t, .05); }
}

// ---------------------------------------------------------------- music
// A small step sequencer: dusty bass and a twangy lead when calm, drums and a driving bass when it kicks off.
const ROOTS = [73.42, 73.42, 87.31, 65.41], LEAD = [0, 3, 5, 7, 10, 12, 7, 5], BASS = [0, -1, 0, 7, 0, -1, 10, 7, 0, -1, 0, 7, 12, -1, 10, 7];
function voice(t: number, f: number, dur: number, peak: number, type: OscillatorType, cut: number) {
  if (!ctx || !music) return; const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
  o.type = type; o.frequency.setValueAtTime(f, t); fl.type = 'lowpass'; fl.frequency.setValueAtTime(cut, t); fl.frequency.exponentialRampToValueAtTime(Math.max(120, cut * .3), t + dur);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(fl); fl.connect(g); g.connect(music); o.start(t); o.stop(t + dur + .05);
}
function drum(t: number, freq: number, dur: number, peak: number, type: BiquadFilterType) {
  if (!ctx || !music || !noiseBuf) return; const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(f); f.connect(g); g.connect(music); s.start(t, Math.random() * .5, dur + .02);
}
/** Which side's theme plays: 0 Ironhold, 1 Veyl, 2 Gloam. The game sets it to the side the first player runs. */
let theme = 0;
export function setTheme(side: number) { if (!seat && level) theme = side === 1 || side === 2 ? side : 0; }
const semi = (n: number) => Math.pow(2, n / 12);
/** Seconds per step for each side, calm then fight, and how many steps make a bar. The Gloam count in sixes. */
export const THEMES = [{ name: 'Ironhold', spb: [60 / 96 / 4, 60 / 118 / 4], bar: 16 }, { name: 'Veyl', spb: [60 / 72 / 4, 60 / 104 / 4], bar: 16 }, { name: 'Gloam', spb: [.2, .135], bar: 12 }];
/** Ironhold: a dusty saw bass and a twangy square lead when calm, a drum kit and a driving bass in a fight. */
function ironStep(t: number, st: number, heat: number, spb: number) {
  const hot = heat > .55, i = st % 16, bar = Math.floor(st / 16), root = ROOTS[bar % 4];
  const b = BASS[i]; if (b >= 0 && (hot || i % 4 === 0 || i === 10)) voice(t, root * semi(b), hot ? spb * 1.6 : spb * 3.5, hot ? .3 : .2, 'sawtooth', hot ? 900 : 420);
  if (i === 0 && bar % 2 === 0) { voice(t, root * 2 * semi(7), spb * 30, .035, 'sawtooth', 700); voice(t, root * 2 * semi(3), spb * 30, .03, 'triangle', 900); }
  if (!hot && (i % 4 === 2 || i === 15) && (bar + i) % 3 !== 0) voice(t, root * 4 * semi(LEAD[(st * 5 + bar * 3) % 8]), spb * 3, .05, 'square', 1500);
  if (hot) { if (i % 8 === 0 || i === 10) { voice(t, 110, .16, .5, 'sine', 400); drum(t, 200, .1, .25, 'lowpass'); } if (i % 8 === 4) drum(t, 1800, .14, .22, 'bandpass'); if (i % 2 === 0) drum(t, 7000, .03, .07 + (i % 4 === 2 ? .05 : 0), 'highpass'); if (heat > .8 && i % 4 === 3) voice(t, root * 4 * semi(LEAD[(st + bar) % 8]), spb * 1.5, .05, 'square', 2200); }
  else if (i % 8 === 4) drum(t, 5000, .05, .04, 'highpass');
}
/** The Veyl: bells on D minor pentatonic over two held notes a fifth apart. No kit: a fight adds a low pulse, a soft hand drum on a
 *  three-three-two count and a faster, higher run of the same bells. The tune is eight bars long. */
const V_ROOT = [73.42, 73.42, 98, 65.41, 73.42, 87.31, 98, 73.42], V_SC = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];
const V_TUNE = [4, 5, 7, 5, 4, 3, 5, 4, 2, 3, 4, 5, 7, 8, 7, 5, 4, 5, 7, 8, 9, 8, 7, 5, 4, 3, 2, 3, 4, 2, 1, 0];
function veylBell(t: number, f: number, dur: number, peak: number) { voice(t, f, dur, peak, 'sine', 5000); voice(t, f * 2.005, dur * .5, peak * .3, 'sine', 6000); voice(t, f * 3.01, dur * .22, peak * .12, 'sine', 7000); }
function veylStep(t: number, st: number, heat: number, spb: number) {
  const hot = heat > .55, i = st % 16, bar = Math.floor(st / 16), root = V_ROOT[bar % 8], D = 146.83;
  if (i === 0) { voice(t, root * 2, spb * 17, .055, 'sine', 900); voice(t, root * 3, spb * 17, .035, 'sine', 1200); if (bar % 2 === 0) voice(t, root * 4, spb * 33, .02, 'triangle', 1400); }
  if (!hot) {
    if (i === 0 || i === 6 || i === 10) { const n = V_TUNE[((bar % 8) * 4 + (i === 0 ? 0 : i === 6 ? 1 : 2)) % 32]; veylBell(t, D * 2 * semi(V_SC[n]), spb * 9, .075); }
    if (i === 14 && bar % 2 === 1) veylBell(t, D * 2 * semi(V_SC[V_TUNE[((bar % 8) * 4 + 3) % 32]]), spb * 6, .05);
    if (i === 0) voice(t, root, spb * 14, .16, 'sine', 300);
    if (i === 8 && bar % 4 === 3) veylBell(t, D * 4 * semi(V_SC[(bar * 3) % 5]), spb * 12, .03);
  } else {
    if (i % 2 === 0) voice(t, root * (i % 8 === 6 ? semi(7) : 1), spb * 1.8, .2, 'triangle', 700);
    if (i === 0 || i === 6 || i === 12) { voice(t, i ? 98 : 82, .22, .3, 'sine', 300); drum(t, 260, .09, .12, 'lowpass'); }
    if (i === 3 || i === 9 || i === 14) drum(t, 900, .07, .09, 'bandpass');
    if (i % 2 === 1) drum(t, 9000, .025, .035, 'highpass');
    if (i % 2 === 0 || (heat > .8 && i % 4 === 3)) { const n = V_TUNE[((bar % 8) * 4 + (i >> 2)) % 32] + [0, 2, 1, 2, 0, 2, 3, 2][(i >> 1) % 8]; veylBell(t, D * 2 * semi(V_SC[Math.min(10, n)]), spb * 3.5, .095); }
  }
}
/** The Gloam: low, in sixes. A saw bass that leans up a half step and back, a swell three whole steps above it, and clicks that
 *  never land twice in the same place. A fight adds toms on every third step, a click on every step and a harsh high figure. */
const G_ROOT = [55, 55, 58.27, 55, 55, 51.91, 58.27, 55], G_BASS = [0, -1, 0, 0, -1, 1, 0, -1, 0, 6, -1, 1];
function gloamStep(t: number, st: number, heat: number, spb: number) {
  const hot = heat > .55, i = st % 12, bar = Math.floor(st / 12), root = G_ROOT[bar % 8];
  if (!hot) {
    if (i === 0) { voice(t, root, spb * 7, .17, 'sawtooth', 800); voice(t, root * 2.012, spb * 7, .1, 'sawtooth', 700); }
    if (i === 7) voice(t, root * semi(bar % 4 === 3 ? 1 : 0), spb * 4.5, .14, 'sawtooth', 700);
    if (i === 9 && bar % 2 === 1) { voice(t, root * 4 * semi(6), spb * 8, .06, 'sawtooth', 1200); voice(t, root * 4 * semi(6) * 1.017, spb * 8, .05, 'sawtooth', 1200); }
    if (i === 3 && bar % 4 === 0) voice(t, root * 8 * semi(1), spb * 10, .03, 'triangle', 1800);
    if ((st * 7 + bar * 3) % 5 === 0) drum(t, 6000 + (st % 3) * 1500, .016, .05, 'highpass');
    if (i === 6 && bar % 2 === 0) { voice(t, 62, .3, .22, 'sine', 300); drum(t, 140, .14, .1, 'lowpass'); }
  } else {
    const b = G_BASS[i]; if (b >= 0) { voice(t, root * semi(b), spb * 1.5, .22, 'sawtooth', 1400); if (i % 6 === 0) voice(t, root * 2.012 * semi(b), spb * 1.5, .12, 'sawtooth', 1200); }
    if (i % 3 === 0) { const big = i % 6 === 0; voice(t, big ? 68 : 92, .2, big ? .4 : .26, 'sine', 300); drum(t, big ? 150 : 240, .12, big ? .24 : .14, 'lowpass'); }
    drum(t, 5200, .018, i % 3 === 2 ? .085 : .04, 'highpass');
    if (i === 10 && bar % 2 === 1) drum(t, 1400, .12, .16, 'bandpass');
    if (i === 0) { const f = root * 4 * semi(bar % 4 === 2 ? 1 : 0); voice(t, f, spb * 5, .075, 'sawtooth', 1800); voice(t, f * 1.015, spb * 5, .065, 'sawtooth', 1800); voice(t, f * semi(3), spb * 5, .05, 'sawtooth', 1600); }
    if (heat > .8 && i % 3 === 2) voice(t, root * 8 * semi([0, 1, 6, 1][(bar + (i > 6 ? 1 : 0)) % 4]), spb * 1.1, .045, 'square', 2600);
  }
}
const STEPS = [ironStep, veylStep, gloamStep];
function tick() {
  if (!ctx || !music || ctx.state !== 'running') return; const now = ctx.currentTime;
  moodNow += (mood - moodNow) * .12; music.gain.setTargetAtTime(mood > .05 && musicOn ? .5 : .0001, now, .4);
  if (nextT < now) nextT = now + .05;
  while (nextT < now + .25) {
    const spb = THEMES[theme].spb[moodNow > .55 ? 1 : 0];
    if (moodNow > .05) STEPS[theme](nextT, step, moodNow, spb);
    step++; nextT += spb;
  }
}
/** Plays a side's theme from the start for a number of seconds at one heat (.25 calm, 1 a full fight), for the offline render. */
export function playTheme(side: number, heat: number, secs: number) {
  if (!ctx || !master) return; const keep = music, spb = THEMES[side].spb[heat > .55 ? 1 : 0];
  music = ctx.createGain(); music.gain.value = .5; music.connect(master);
  try { for (let st = 0, t = .05; t < secs - .3; st++, t += spb) STEPS[side](t, st, heat, spb); } finally { music = keep; }
}

// ---------------------------------------------------------------- voices
/** Speakers with a pitch of their own, in hertz. Anyone else gets one from their name, inside their side's range, so every kind of body
 *  has its own register and keeps it. Before the fun audit only seven Ironhold speakers had a voice: the Veyl and the Gloam were silent. */
const VOICE: Record<string, number> = { Quartermaster: 150, Lookout: 290, Alpha: 200, 'Alpha Lead': 200, Linesman: 230, Breacher: 115, Rigger: 330, Signal: 0,
  Conductor: 196, Watcher: 392, 'Chorus Lead': 294, Chorus: 262, 'Held Fifth': 220, Overgrowth: 70, Rootwatch: 150, 'Swarm Lead': 95, Swarm: 110 };
/** The low and high end of each side's register for a speaker with no pitch of their own. */
const RANGE = [[110, 340], [196, 523], [60, 190]];
/** The Veyl sing on one scale (D minor pentatonic), so a line of theirs is a few notes of a tune, not a mutter. */
const SCALE = [0, 3, 5, 7, 10, 12, 15];
const pitchOf = (who: string, side: number) => { const v = VOICE[who]; if (v !== undefined) return v; let h = 0; for (let i = 0; i < who.length; i++) h = (h * 31 + who.charCodeAt(i)) >>> 0; const [lo, hi] = RANGE[side] || RANGE[0]; return lo + (h % 97) / 96 * (hi - lo); };
let voiceT = 0;
/** A few syllables of gibberish in the speaker's register, so lines in the feed feel spoken. Each side speaks its own way: Ironhold in
 *  short buzzed syllables, the Veyl in soft sung notes on their scale, the Gloam in low clicks and wet chirps that fall in pitch.
 *  `side` is the speaker's faction (0 Ironhold, 1 Veyl, 2 Gloam). */
export function babble(who: string, len: number, side = 0) {
  const hz0 = pitchOf(who, side); if (!ctx || !master || !hz0 || !level || seat) return; const now = ctx.currentTime; if (now < voiceT) return;
  const n = Math.max(3, Math.min(9, Math.round(len / (side === 1 ? 14 : 9)))); let t = now + .02; const out = master, R = Math.random;
  const syl = (type: OscillatorType, f0: number, f1: number, d: number, peak: number, band: number, q: number, attack: number) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain(), f = ctx!.createBiquadFilter();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(Math.max(30, f1), t + d); f.type = 'bandpass'; f.frequency.value = band; f.Q.value = q;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + d + .03); };
  for (let i = 0; i < n; i++) {
    if (side === 1) {   // Veyl: a sung note, soft start, a fifth above it very quietly; the last note of the line is held
      const note = hz0 * Math.pow(2, SCALE[Math.floor(R() * SCALE.length)] / 12), d = (i === n - 1 ? .3 : .13) + R() * .06;
      syl('sine', note, note * (R() < .3 ? 1.06 : 1), d, .07, note * 2, .7, .035); syl('triangle', note * 1.5, note * 1.5, d * .8, .018, note * 3, .7, .04); t += d * .82;
    } else if (side === 2) {   // Gloam: a low wet chirp that falls, with a click on the front of some of them, in uneven bursts
      const hz = hz0 * (1 + (R() - .5) * .5), d = .035 + R() * .05;
      syl('sawtooth', hz * 2.2, hz * .7, d, .13, 300 + R() * 500, 3.5, .006); if (R() < .5) syl('square', 1400 + R() * 900, 500, .012, .035, 1800, 1.2, .002); t += d + (R() < .35 ? .09 + R() * .06 : .012);
    } else {   // Ironhold: the buzzed syllables it always had; a low speaker gets a saw, a high one a square
      const d = .05 + R() * .05, hz = hz0 * (1 + (R() - .4) * .5);
      syl(hz0 < 170 ? 'sawtooth' : hz0 > 300 ? 'triangle' : 'square', hz, hz * (.85 + R() * .3), d, .09, 700 + R() * 900, 2, .012); t += d + .015 + (R() < .2 ? .06 : 0);
    }
  }
  voiceT = t + .25;
}

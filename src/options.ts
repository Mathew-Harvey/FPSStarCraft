// Stage 10 settings: the player's options that are not keys, with their defaults, limits and one-line descriptions, and the plain maths
// behind them (mouse turn per centimetre, aimed sensitivity, controller stick curves and dead zones, aim slow-down, the crosshair share code,
// the colour sets and the Auto picture quality stepper). Everything here is for the person at the screen: nothing in this file is read by a
// match that no person plays in, and nothing here uses the seeded dice.
// The Options page itself is built from ROWS by src/optpage.ts; the values live in OPT and are saved with the rest of the options (main.ts `op`).
import type { Game } from './game';
import { UNIT } from './data';
import { isFriend } from './core/sides';

/** The Options page's sections, in page order. */
export const SECTIONS = [['keys', 'Controls'], ['mouse', 'Mouse'], ['pad', 'Controller'], ['cross', 'Crosshair'], ['video', 'Video'], ['sound', 'Sound'], ['aids', 'Seeing and hearing']] as const;
export type Sec = typeof SECTIONS[number][0];

/** Crosshair shapes. 0 keeps the game's own crosshair for each body (the lines at the gun's spread, the ring, the sight). */
export const XH_SHAPES = ['Game default', 'Dot', 'Cross', 'Cross with gap', 'Circle', 'Circle and dot'];
/** The weapon families a crosshair can be set for separately. */
export const XH_FAMS = [['rifle', 'Rifle-like'], ['shotgun', 'Shotgun-like'], ['beam', 'Beam'], ['close', 'Close fighting'], ['launcher', 'Launcher']] as const;
export type XhFam = typeof XH_FAMS[number][0];
/** The eight colour presets of the crosshair editor. */
export const XH_COLORS = ['#ffffff', '#00ff66', '#ffff00', '#00ffff', '#ff40ff', '#ff3030', '#ff9900', '#111111'];

/** Every setting this file owns, with its default. */
export const DEF = {
  // video
  /** The frame counter: 0 off, 1 frames a second, 2 frames a second and the frame time (median and 95th percentile). */
  fps: 0,
  /** The connection read-out when online (src/netping.ts): 0 off, 1 the delay in milliseconds, 2 the delay and a graph of it. */
  ping: 1,
  // mouse
  /** Ask the browser for unadjusted (raw) mouse movement when it locks the pointer. */
  raw: true,
  /** Vertical mouse speed as a multiple of the horizontal. */
  vmul: 1,
  /** Mouse up looks down. */
  invY: false,
  /** The mouse's dots per inch, used only for the "cm per full turn" read-out. */
  dpi: 800,
  // controller
  /** Right stick response: 0 linear, 1 classic exponential, 2 dual zone. */
  curve: 1,
  /** Dead zone of each stick (share of full tilt), and of the triggers. */
  deadL: .15, deadR: .15, deadT: .1,
  /** Look speed across and up and down (multiples of the standard), and while aimed (a multiple of the unaimed speed). */
  lookH: 1, lookV: 1, lookAds: .6,
  /** Aim slow-down near an enemy body (controller only): the share of look speed kept, and whether it is on at all. */
  slow: .6, slowOn: true,
  /** Rumble strength, 0 off. */
  rumble: .7,
  // crosshair
  xhShape: 0, xhSize: 8, xhThick: 2, xhGap: 4, xhOutline: true, xhOutW: 1, xhColor: '#ffffff', xhAlpha: 1, xhSpread: true,
  /** Per-family shape: -1 is the same as the main shape. */
  xhRifle: -1, xhShotgun: -1, xhBeam: -1, xhClose: -1, xhLauncher: -1,
  /** The hit mark's and kill mark's colour: '' keeps their own colours. */
  hitColor: '',
  // seeing and hearing
  /** Colour set: 0 default, 1 red-weak, 2 green-weak, 3 blue-weak. */
  colors: 0,
  /** Subtitles: 0 off, 1 speech, 2 speech and important sounds. Box opacity and text size (a multiple). */
  subs: 0, subBg: .6, subSize: 1,
  /** Camera shake and screen flash strength, 0 to 1; reduce motion sets both to 0.3 and turns off head bob and the landing dip. */
  shake: 1, flash: 1, calm: false,
  // match flow (stage 13, src/flow.ts)
  /** At the end of a match, a replay of the player's best few seconds before the result card. */
  best: true,
  /** The 3-2-1 at the start of a match. */
  count: true,
};
export type Opts = typeof DEF;
/** The live values. Options changes them; the HUD, the input code and the camera read them. */
export const OPT: Opts = { ...DEF };

/** How a setting is shown on the Options page. */
export interface Row { id: keyof Opts; sec: Sec; label: string; desc: string; kind: 'range' | 'pick' | 'check' | 'num' | 'color'; min?: number; max?: number; step?: number; pct?: boolean; choices?: string[] }
const R = (id: keyof Opts, sec: Sec, label: string, desc: string, kind: Row['kind'], more: Partial<Row> = {}): Row => ({ id, sec, label, desc, kind, ...more });
/** A family's choices: the first is "same as the main shape" (stored as -1), then every shape (stored as its number). */
const famPick = ['Same as above', ...XH_SHAPES];
const isFam = (k: string) => /^xh(Rifle|Shotgun|Beam|Close|Launcher)$/.test(k);
export const ROWS: Row[] = [
  R('raw', 'mouse', 'Raw mouse input', 'Reads the mouse without the system\'s pointer speed-up, where the browser allows it.', 'check'),
  R('vmul', 'mouse', 'Vertical multiplier', 'Up and down speed as a share of the side to side speed.', 'range', { min: .3, max: 2, step: .01 }),
  R('invY', 'mouse', 'Invert Y', 'Moving the mouse up looks down.', 'check'),
  R('dpi', 'mouse', 'Mouse DPI', 'Your mouse\'s dots per inch, for the turn read-out next to the speed.', 'num', { min: 100, max: 32000, step: 50 }),
  R('curve', 'pad', 'Look response', 'How the right stick\'s tilt turns into turning speed.', 'pick', { choices: ['Linear', 'Classic exponential', 'Dual zone'] }),
  R('deadL', 'pad', 'Left stick dead zone', 'Tilt below this share of the stick does nothing.', 'range', { min: 0, max: .4, step: .01, pct: true }),
  R('deadR', 'pad', 'Right stick dead zone', 'Tilt below this share of the stick does nothing.', 'range', { min: 0, max: .4, step: .01, pct: true }),
  R('deadT', 'pad', 'Trigger dead zone', 'A trigger pressed less than this does nothing.', 'range', { min: 0, max: .6, step: .01, pct: true }),
  R('lookH', 'pad', 'Look speed across', 'Side to side turning speed of the right stick.', 'range', { min: .2, max: 3, step: .05 }),
  R('lookV', 'pad', 'Look speed up and down', 'Up and down turning speed of the right stick.', 'range', { min: .2, max: 3, step: .05 }),
  R('lookAds', 'pad', 'Aimed look speed', 'Stick turning speed while aimed, as a share of the unaimed speed.', 'range', { min: .1, max: 1.5, step: .05 }),
  R('slowOn', 'pad', 'Aim slow-down', 'With a controller, turning slows while the crosshair is over an enemy body.', 'check'),
  R('slow', 'pad', 'Slow-down strength', 'The share of look speed kept over an enemy body (100% is no slow-down).', 'range', { min: 0, max: 1, step: .05, pct: true }),
  R('rumble', 'pad', 'Rumble', 'Controller rumble on firing, on being hit and on a charged move. 0% is off.', 'range', { min: 0, max: 1, step: .05, pct: true }),
  R('xhShape', 'cross', 'Shape', 'Game default keeps each body\'s own crosshair.', 'pick', { choices: XH_SHAPES }),
  R('xhSize', 'cross', 'Size', 'Length of each line, or the circle\'s radius, in pixels.', 'range', { min: 1, max: 30, step: 1 }),
  R('xhThick', 'cross', 'Thickness', 'Width of the lines in pixels.', 'range', { min: 1, max: 8, step: 1 }),
  R('xhGap', 'cross', 'Gap', 'Space between the middle and each line, in pixels.', 'range', { min: 0, max: 24, step: 1 }),
  R('xhOutline', 'cross', 'Outline', 'A dark edge round the crosshair so it shows on light ground.', 'check'),
  R('xhOutW', 'cross', 'Outline thickness', 'Width of the dark edge in pixels.', 'range', { min: 1, max: 4, step: 1 }),
  R('xhColor', 'cross', 'Colour', 'Pick a preset or type a colour as #rrggbb.', 'color'),
  R('xhAlpha', 'cross', 'Opacity', 'How solid the crosshair is.', 'range', { min: .1, max: 1, step: .05, pct: true }),
  R('xhSpread', 'cross', 'Show spread', 'The lines open out as the gun\'s spread grows.', 'check'),
  R('xhRifle', 'cross', 'Rifle-like', 'Shape for rifles, pistols, bolts and quills.', 'pick', { choices: famPick }),
  R('xhShotgun', 'cross', 'Shotgun-like', 'Shape for the scattergun and other wide spreads.', 'pick', { choices: famPick }),
  R('xhBeam', 'cross', 'Beam', 'Shape for held beams.', 'pick', { choices: famPick }),
  R('xhClose', 'cross', 'Close fighting', 'Shape for blades, bites, tusks and slams.', 'pick', { choices: famPick }),
  R('xhLauncher', 'cross', 'Launcher', 'Shape for lobbed and thrown shots and the autocannon.', 'pick', { choices: famPick }),
  R('hitColor', 'cross', 'Hit mark colour', 'Colour of the mark that shows a hit. Empty keeps its own colours.', 'color'),
  R('fps', 'video', 'Show frame rate', 'A small counter in the bottom left corner.', 'pick', { choices: ['Off', 'Frame rate', 'Frame rate and frame time'] }),
  R('ping', 'video', 'Show connection', 'Online, the delay to the server in milliseconds and the share of lost packets, in the bottom left corner.', 'pick', { choices: ['Off', 'Number', 'Number and graph'] }),
  R('colors', 'aids', 'Colour set', 'Team and effect colours on the HUD, safe for the common kinds of colour blindness.', 'pick', { choices: ['Default', 'Red-weak', 'Green-weak', 'Blue-weak'] }),
  R('subs', 'aids', 'Subtitles', 'Written lines for speech, and for important sounds with where they come from.', 'pick', { choices: ['Off', 'Speech', 'Speech and sounds'] }),
  R('subBg', 'aids', 'Subtitle background', 'How dark the box behind the subtitles is.', 'range', { min: 0, max: 1, step: .05, pct: true }),
  R('subSize', 'aids', 'Subtitle size', 'Size of the subtitle text.', 'range', { min: .8, max: 1.8, step: .05, pct: true }),
  R('shake', 'aids', 'Camera shake', 'How much blasts and hits shake the view.', 'range', { min: 0, max: 1, step: .05, pct: true }),
  R('flash', 'aids', 'Screen flash', 'Hit flashes, the kill freeze, the low health edge and charged move washes.', 'range', { min: 0, max: 1, step: .05, pct: true }),
  R('calm', 'aids', 'Reduce motion', 'Shake and flash at 30%, no head bob and no dip on landing.', 'check'),
  R('best', 'video', 'Best moment replay', 'At the end of a match, a replay of your best few seconds before the results. Space skips it.', 'check'),
  R('count', 'video', 'Start countdown', 'A 3, 2, 1 at the top of the screen as a match starts.', 'check'),
];

/** Reads saved values over the defaults: anything missing, of the wrong type or out of its limits keeps the default. */
export function loadOpts(o: any) {
  Object.assign(OPT, DEF); if (!o || typeof o !== 'object') return;
  for (const k of Object.keys(DEF) as (keyof Opts)[]) {
    const v = o[k], d = DEF[k], row = ROWS.find(r => r.id === k); if (v === undefined) continue;
    if (typeof d === 'boolean') { if (typeof v === 'boolean') (OPT as any)[k] = v; continue; }
    if (typeof d === 'string') { if (typeof v === 'string' && (v === '' || /^#[0-9a-f]{6}$/i.test(v))) (OPT as any)[k] = v.toLowerCase(); continue; }
    if (typeof v !== 'number' || !isFinite(v)) continue;
    const lo = row?.kind === 'pick' ? (isFam(k) ? -1 : 0) : row?.min ?? -Infinity, hi = row?.kind === 'pick' ? row.choices!.length - 1 - (isFam(k) ? 1 : 0) : row?.max ?? Infinity;
    if (v >= lo && v <= hi) (OPT as any)[k] = row?.kind === 'pick' ? Math.round(v) : v;
  }
}
/** The values to save: only what differs from the default, so a save stays small. */
export function saveOpts(): Partial<Opts> { const o: any = {}; for (const k of Object.keys(DEF) as (keyof Opts)[]) if (OPT[k] !== DEF[k]) o[k] = OPT[k]; return o; }
/** Puts one section's settings back to their defaults. */
export function resetSection(sec: Sec) { for (const r of ROWS) if (r.sec === sec) (OPT as any)[r.id] = DEF[r.id]; }
/** The shake and flash strengths after Reduce motion. */
export const shakeK = () => OPT.calm ? Math.min(OPT.shake, .3) : OPT.shake;
export const flashK = () => OPT.calm ? Math.min(OPT.flash, .3) : OPT.flash;

// ---------------------------------------------------------------- mouse
/** Radians of turn per count of mouse movement at mouse speed 1 (game.ts updatePlayer). */
export const MOUSE_RAD = .0023;
/** Centimetres of mouse movement for one full turn at mouse speed `sens` and `dpi` dots per inch: a turn is 2π / (MOUSE_RAD × sens) counts,
 *  and `dpi` counts are 2.54 cm. */
export const cmPerTurn = (sens: number, dpi: number) => 2 * Math.PI / (MOUSE_RAD * sens) / Math.max(1, dpi) * 2.54;
/** The aimed turn factor. Aiming narrows the vertical field of view from `hip` to `aim` degrees, so one degree of turn crosses more of the
 *  screen. Turning by tan(aim/2) / tan(hip/2) as much per count keeps a centimetre of mouse movement crossing the same share of the screen
 *  near the middle (the screen distance of a small turn is in proportion to 1 / tan(half the field of view)). `mult` 1 is that match; 0.5
 *  turns half as far, 2 twice as far. */
export const aimedK = (hip: number, aim: number, mult: number) => mult * Math.tan(Math.min(aim, hip) * Math.PI / 360) / Math.tan(hip * Math.PI / 360);

// ---------------------------------------------------------------- controller
/** A stick's position with a round dead zone: inside `dead` it is still; outside, the tilt is rescaled to run from 0 at the dead zone's edge
 *  to 1 at full tilt, keeping its direction. */
export function stick(x: number, y: number, dead: number): [number, number] {
  const m = Math.hypot(x, y); if (m <= dead || m < 1e-6) return [0, 0];
  const k = Math.min(1, (m - dead) / Math.max(1e-6, 1 - dead)) / m; return [x * k, y * k];
}
/** One axis or trigger with a dead zone: 0 inside it, then 0 to 1. */
export const dz = (v: number, dead: number) => { const a = Math.abs(v); return a <= dead ? 0 : Math.sign(v) * Math.min(1, (a - dead) / Math.max(1e-6, 1 - dead)); };
/** The look response curve for a tilt `t` from 0 to 1 (after the dead zone): rises with tilt and gives 1 at full tilt.
 *  Linear: as tilted. Classic exponential: the square, gentle near the middle. Dual zone: the inner 80% of the tilt covers the first half of
 *  the speed in a straight line for fine aim, the outer 20% ramps fast to full speed for big turns. */
export function curveOf(t: number, kind = OPT.curve): number {
  t = Math.max(0, Math.min(1, t));
  if (kind === 0) return t;
  if (kind === 2) return t < .8 ? t / .8 * .5 : .5 + (t - .8) / .2 * .5;
  return t * t;
}
/** Turns a right stick reading into look movement (in mouse counts) for `dt` seconds. `ads` 0 to 1 is how far aimed; `slow` is the aim
 *  slow-down share kept (1 when none applies). The standard speeds are the ones the game used before: 1500 counts a second across and
 *  1000 up and down at full tilt (with the classic exponential curve that is (.35 + .65·t)·t at the old fixed curve's peak). */
export const PAD_LOOK = { across: 1500, up: 1000 };
export function padLook(x: number, y: number, dt: number, ads: number, slow = 1): [number, number] {
  const [sx, sy] = stick(x, y, OPT.deadR), m = Math.hypot(sx, sy); if (!m) return [0, 0];
  const c = curveOf(m) / m, aimK = 1 + (OPT.lookAds - 1) * Math.max(0, Math.min(1, ads)), k = c * aimK * slow * dt;
  return [sx * k * PAD_LOOK.across * OPT.lookH, sy * k * PAD_LOOK.up * OPT.lookV];
}

/** Aim slow-down: the widest angle (radians) off a body's middle that still counts as over it, beyond the body's own width. */
export const SLOW = { angle: .035, reach: 90 };
/** The share of look speed kept this frame: OPT.slow while the driven body's view is within SLOW.angle (plus the body's own width) of an
 *  enemy body's middle and a controller is in use, else 1. Show and input only: it reads positions, never changes the match. */
export function slowNow(g: Game, pad: boolean): number {
  if (!pad || !OPT.slowOn || OPT.slow >= 1 || !g.me || g.cmd.on) return 1;
  const me = g.me, eye = me.pos.y + (UNIT[me.kind]?.eye ?? 1.6), cp = Math.cos(g.pitch), fx = Math.sin(g.yaw) * cp, fy = Math.sin(g.pitch), fz = Math.cos(g.yaw) * cp;
  for (const u of g.units) {
    if (!u.alive || u === me || u.team === me.team || isFriend(u.team, me.team)) continue;
    const d = UNIT[u.kind]; if (!d) continue;
    const dx = u.pos.x - me.pos.x, dy = u.pos.y + (u.alt || 0) + d.bodyY - eye, dzz = u.pos.z - me.pos.z, L = Math.hypot(dx, dy, dzz); if (L < .5 || L > SLOW.reach) continue;
    const along = (dx * fx + dy * fy + dzz * fz) / L; if (along <= 0) continue;
    const off = Math.acos(Math.min(1, along)), wide = Math.atan(d.rad / L) + SLOW.angle;
    if (off < wide) return OPT.slow;
  }
  return 1;
}

/** The controller's default layout in first person and in the command view: what each button does (standard mapping button numbers).
 *  The four fixed ability slots are C, E, Q and the movement skill (src/kit.ts); in Classic keys the same buttons press the same keys. */
export const PAD_FP: [number, string, string][] = [
  [7, 'Mouse0', 'Fire (RT)'], [6, 'Mouse2', 'Second (LT)'], [1, 'KeyC', 'C slot (B)'], [3, 'KeyE', 'E slot (Y)'], [4, 'Tab', 'Hold: jump bodies (LB)'], [5, 'KeyF', 'Use / swap into the body ahead (RB)'],
  [2, 'KeyR', 'Reload (X)'], [0, 'Space', 'Jump (A), twice: movement skill'], [10, 'ShiftLeft', 'Sprint (L3)'], [11, 'ControlLeft', 'Crouch (R3)'], [13, 'KeyQ', 'Q slot / last body (D-pad down)'], [12, 'Digit2', 'Build menu (D-pad up)'], [14, 'Wheel-', 'Wheel back (D-pad left)'], [15, 'Wheel+', 'Wheel on (D-pad right)'], [8, 'KeyV', 'View: squad, hold for command view'], [9, 'Escape', 'Menu: pause'],
];
export const PAD_CMD: [number, string, string][] = [
  [7, 'Mouse0', 'Pick / press (RT)'], [6, 'Mouse2', 'Order (LT)'], [0, 'Card', 'Press the card (A)'], [2, 'idle', 'Idle worker (X)'], [3, 'army', 'Whole army (Y)'], [12, 'Wheel-', 'Zoom in (D-pad up)'], [13, 'Wheel+', 'Zoom out (D-pad down)'], [14, 'Step-', 'Card left (D-pad left)'], [15, 'Step+', 'Card right (D-pad right)'], [8, 'fp', 'View: back down'], [9, 'Escape', 'Menu: pause'],
];
/** Controller names for the keys the HUD names in its prompts, when a controller was the last thing used. */
export const PAD_GLYPH: Record<string, string> = { E: 'Y', R: 'X', C: 'B', F: 'RB', Q: '▼', Tab: 'LB', TAB: 'LB', Space: 'A', RMB: 'LT', LMB: 'RT', V: 'View', T: '◄', Y: '▲', U: '►', Z: '▲', X: '▼', MMB: 'R3', B: 'R3', Shift: 'L3', Ctrl: 'R3', Alt: 'A A', G: 'View', N: 'View (hold)', M: 'Menu', H: '—', Esc: 'Menu' };
/** Which device was used last, for button prompts and the aim slow-down. */
export const INPUT = { pad: false, padT: 0 };

// ---------------------------------------------------------------- crosshair
/** The weapon family of a driven body (for the per-family crosshair). */
export function famOf(kind: string, style?: string): XhFam {
  if (kind === 'breacher' || style === 'spine') return 'shotgun';
  if (kind === 'gantry' || style === 'lob' || style === 'spit') return 'launcher';
  if (style === 'beam') return 'beam';
  if (style === 'blade' || style === 'bite' || style === 'tusk' || style === 'slam') return 'close';
  return 'rifle';
}
const FAM_KEY: Record<XhFam, keyof Opts> = { rifle: 'xhRifle', shotgun: 'xhShotgun', beam: 'xhBeam', close: 'xhClose', launcher: 'xhLauncher' };
/** The shape to draw for a family: its own when set, else the main shape. 0 is the game's own crosshair. */
export const shapeFor = (fam: XhFam) => { const v = OPT[FAM_KEY[fam]] as number; return v >= 0 ? v : OPT.xhShape; };
/** The crosshair as SVG markup centred on (0, 0), for shape `shape` with the gap opened by `spread` extra pixels. */
export function crossSvg(shape: number, spread = 0, o: Opts = OPT): string {
  if (!shape) return '';
  const s = o.xhSize, t = o.xhThick, g = (shape === 3 ? o.xhGap : shape === 2 ? 0 : o.xhGap) + (o.xhSpread ? spread : 0), c = o.xhColor, w = o.xhOutW, out = o.xhOutline;
  const parts: string[] = [], line = (x1: number, y1: number, x2: number, y2: number) => parts.push(`M${x1} ${y1}L${x2} ${y2}`);
  const dot = shape === 1 || shape === 5, ring = shape === 4 || shape === 5, cross = shape === 2 || shape === 3;
  if (cross) { line(g, 0, g + s, 0); line(-g, 0, -g - s, 0); line(0, g, 0, g + s); line(0, -g, 0, -g - s); }
  const r = s + (o.xhSpread ? spread : 0) * .6, path = parts.join('');
  let inner = '';
  if (out) { if (path) inner += `<path d="${path}" stroke="#000" stroke-width="${t + w * 2}" stroke-linecap="square" fill="none"/>`; if (ring) inner += `<circle r="${r}" stroke="#000" stroke-width="${t + w * 2}" fill="none"/>`; if (dot) inner += `<circle r="${t / 2 + 1 + w}" fill="#000"/>`; }
  if (path) inner += `<path d="${path}" stroke="${c}" stroke-width="${t}" stroke-linecap="butt" fill="none"/>`;
  if (ring) inner += `<circle r="${r}" stroke="${c}" stroke-width="${t}" fill="none"/>`;
  if (dot) inner += `<circle r="${t / 2 + 1}" fill="${c}"/>`;
  return `<g opacity="${o.xhAlpha}">${inner}</g>`;
}
/** The crosshair share code: the crosshair settings as one short line of text, "XH1-" and dot-separated fields (hex colours without the #). */
const XH_KEYS: (keyof Opts)[] = ['xhShape', 'xhSize', 'xhThick', 'xhGap', 'xhOutline', 'xhOutW', 'xhColor', 'xhAlpha', 'xhSpread', 'xhRifle', 'xhShotgun', 'xhBeam', 'xhClose', 'xhLauncher', 'hitColor'];
export function crossCode(o: Opts = OPT): string {
  return 'XH1-' + XH_KEYS.map(k => { const v = o[k]; return typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'string' ? v.replace('#', '') || 'x' : k === 'xhAlpha' ? Math.round(v * 100) : v; }).join('.');
}
/** Reads a share code into OPT. False (and nothing changed) when the code is not one. */
export function readCrossCode(code: string): boolean {
  const m = /^XH1-(.+)$/.exec(code.trim()); if (!m) return false; const f = m[1].split('.'); if (f.length !== XH_KEYS.length) return false;
  const o: any = {}; XH_KEYS.forEach((k, i) => { const d = DEF[k], s = f[i]; o[k] = typeof d === 'boolean' ? s === '1' : typeof d === 'string' ? (s === 'x' ? '' : '#' + s) : k === 'xhAlpha' ? +s / 100 : +s; });
  const before = { ...OPT }; loadOpts({ ...saveOpts(), ...o }); for (const k of XH_KEYS) if (OPT[k] !== o[k]) { Object.assign(OPT, before); return false; }
  return true;
}

// ---------------------------------------------------------------- colour sets
/** The HUD colours of each colour set: own side, allies, enemies, health, low health, shield, ping, damage numbers, critical damage, and the
 *  charged move's HUD colour. Default is the game's own. The three others are picked from a palette that stays apart for the named kind of
 *  colour blindness (blue against orange, with lightness differences, for red-weak and green-weak; red against teal for blue-weak). */
export const COLOR_SETS = [
  { name: 'Default', mine: '#8be04e', ally: '#35e0c8', foe: '#ff4f9a', hp: '#8be04e', low: '#ff4b3a', shield: '#35e0c8', ping: '#ffc21a', dmg: '#f4ead2', crit: '#ffc21a', charged: '#ffc21a' },
  { name: 'Red-weak', mine: '#4da3ff', ally: '#9fd8ff', foe: '#ff9d1a', hp: '#4da3ff', low: '#ffd21a', shield: '#e0e0ff', ping: '#ffe066', dmg: '#f4ead2', crit: '#ffb000', charged: '#ffe066' },
  { name: 'Green-weak', mine: '#3d8bff', ally: '#a6c8ff', foe: '#ffb02e', hp: '#3d8bff', low: '#ffe14a', shield: '#d8d8ff', ping: '#fff07a', dmg: '#f4ead2', crit: '#ffb02e', charged: '#fff07a' },
  { name: 'Blue-weak', mine: '#2ec4b6', ally: '#9ff2e8', foe: '#ff3d5a', hp: '#2ec4b6', low: '#ff3d5a', shield: '#f0f0f0', ping: '#ff8fa3', dmg: '#f4ead2', crit: '#ff6b81', charged: '#ff8fa3' },
];
export const colorSet = () => COLOR_SETS[OPT.colors] || COLOR_SETS[0];

// ---------------------------------------------------------------- Auto picture quality
/** Auto picture quality: steps the quality level down when the 95th percentile frame time over the last second stays over `slowMs` for
 *  `slowFor` seconds, and up when it stays under `fastMs` for `fastFor` seconds; never in the first `settle` seconds of a match and never
 *  more than one step per `gap` seconds. */
const byNum = (a: number, b: number) => a - b;
export const AUTO = { slowMs: 20, slowFor: 3, fastMs: 12, fastFor: 10, settle: 5, gap: 5, window: 1 };
export class AutoQuality {
  private times: number[] = []; private at: number[] = []; private overT = -1; private underT = -1; private lastStep = -1e9;
  /** Feeds one frame: `ms` its frame time, `now` the clock in seconds, `matchT` seconds since the match began. Returns -1 to step down,
   *  1 to step up, 0 to stay. The caller says whether a step is possible (`canDown`, `canUp`). */
  frame(ms: number, now: number, matchT: number, canDown = true, canUp = true): number {
    this.times.push(ms); this.at.push(now); while (this.at.length && now - this.at[0] > AUTO.window) { this.at.shift(); this.times.shift(); }
    const p95 = this.p95();
    if (p95 > AUTO.slowMs) { if (this.overT < 0) this.overT = now; } else this.overT = -1;
    if (p95 < AUTO.fastMs) { if (this.underT < 0) this.underT = now; } else this.underT = -1;
    if (matchT < AUTO.settle || now - this.lastStep < AUTO.gap) return 0;
    if (canDown && this.overT >= 0 && now - this.overT >= AUTO.slowFor) { this.lastStep = now; this.overT = this.underT = -1; return -1; }
    if (canUp && this.underT >= 0 && now - this.underT >= AUTO.fastFor) { this.lastStep = now; this.overT = this.underT = -1; return 1; }
    return 0;
  }
  /** The window's frame times sorted, into one array kept from frame to frame (no new array each frame). */
  private sorted(): number[] { const s = this.buf; s.length = this.times.length; for (let i = 0; i < s.length; i++) s[i] = this.times[i]; return s.sort(byNum); }
  private buf: number[] = [];
  p95(): number { if (!this.times.length) return 0; const s = this.sorted(); return s[Math.min(s.length - 1, Math.floor(s.length * .95))]; }
  median(): number { if (!this.times.length) return 0; const s = this.sorted(); return s[Math.floor(s.length / 2)]; }
  reset() { this.times.length = 0; this.at.length = 0; this.overT = this.underT = -1; this.lastStep = -1e9; }
}

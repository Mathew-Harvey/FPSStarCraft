// The controller's first-person buttons (stage 14): what each button does, the player's changes to that (Options, Controller, "Controller
// buttons"), and the plain step that turns the buttons held this frame into the actions the game reads. No DOM and no Game here: main.ts
// polls the controller, calls padStep and presses the keys the actions stand for; the Options page lists PAD_ACTS and saves PADB with the
// rest of the settings. Show and input only: a match nobody plays never reads this file.
import { chargeId, useId } from './keys';

/** Standard-mapping button numbers 0 to 15, by the names a player reads in Options, and the short names prompts use. */
export const PAD_BTN = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];
export const PAD_SHORT = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', '▲', '▼', '◄', '►'];

/** When an action can be used: 'fp' while driving a body, 'dead' while the body is lost (the "Swap to" list shows), 'replay' while the best
 *  moment replay plays. Two actions in one of these may not share a button; actions in different ones may. */
export type PadCtx = 'fp' | 'dead' | 'replay';
/** How the button works: 'tap' acts once on the press, 'hold' acts while held, 'jump' is a tap that a second tap within JUMP2 s turns into the
 *  movement skill, 'run' starts the sprint (it stops when the stick is let go), 'board' held longer than BOARD_HOLD s shows the scoreboard
 *  while held and a shorter tap is the squad's follow order. */
export type PadHow = 'tap' | 'hold' | 'jump' | 'run' | 'board';
/** One action. `def` is its button, or two buttons pressed together ("4+5"). `key` is the key id the game reads for it (src/keys.ts). */
export interface PadAct { id: string; label: string; def: string; key: string; how: PadHow; ctx: PadCtx }
/** Every action a controller has in first person, in the order Options lists them. */
export const PAD_ACTS: PadAct[] = ([
  ['fire', 'Fire', '7', 'Mouse0', 'hold', 'fp'], ['second', 'Second (aim, focus, brace)', '6', 'Mouse2', 'hold', 'fp'],
  ['c', 'Ability one (C slot)', '1', 'KeyC', 'tap', 'fp'], ['e', 'Ability two (E slot)', '3', 'KeyE', 'tap', 'fp'],
  ['charged', 'Charged move (both bumpers together)', '4+5', '@charge', 'tap', 'fp'],
  ['jump', 'Jump; twice quickly: movement skill', '0', 'Space', 'jump', 'fp'], ['reload', 'Reload or rotate', '2', 'KeyR', 'tap', 'fp'],
  ['sprint', 'Sprint (press the left stick)', '10', 'ShiftLeft', 'run', 'fp'], ['crouch', 'Crouch (hold)', '11', 'ControlLeft', 'hold', 'fp'],
  ['wheel', 'Hold: swap wheel; tap: last body', '4', 'Tab', 'hold', 'fp'], ['use', 'Use, take, or swap into the body ahead', '5', '@use', 'tap', 'fp'],
  ['ping', 'Ping what you aim at (twice: danger)', '12', 'KeyB', 'tap', 'fp'], ['call', 'Call-out wheel (hold, the right stick picks)', '15', 'Digit5', 'hold', 'fp'],
  ['send', 'Send the squad where you aim', '14', 'Mouse1', 'tap', 'fp'], ['cmd', 'Command view', '13', 'KeyN', 'tap', 'fp'],
  ['board', 'Hold: scoreboard; tap: squad follows you', '8', 'CapsLock', 'board', 'fp'], ['menu', 'Menu: pause', '9', 'Escape', 'tap', 'fp'],
  ['take', 'After a death: take the body offered', '0', 'Space', 'tap', 'dead'], ['skip', 'Skip the best moment replay', '1', 'Escape', 'tap', 'replay'],
] as [string, string, string, string, PadHow, PadCtx][]).map(([id, label, def, key, how, ctx]) => ({ id, label, def, key, how, ctx }));
/** One plain line under each action in Options: what it does and when. */
export const PAD_DESC: Record<string, string> = {
  fire: 'Fires the main attack for as long as it is held.', second: "Held: the body's second use, such as aiming down the sights.",
  c: 'Uses the ability in the first slot.', e: 'Uses the ability in the second slot.',
  charged: 'Both bumpers pressed together, once the charged meter is full.', jump: 'Jumps; a second press soon after uses the movement skill.',
  reload: 'Reloads the gun, or turns a building being placed.', sprint: 'Runs until you stop moving.', crouch: 'Crouches while held.',
  wheel: 'Held: pick a body to swap into. A tap goes back to the last one.', use: 'Picks up, uses, or swaps into the body you look at.',
  ping: 'Marks what you aim at for your side. Two quick presses mark danger.', call: 'Held: opens the call-out wheel; the right stick picks a line.',
  send: 'Sends your squad to the spot you aim at.', cmd: 'Lifts you out of the body to the command view.',
  board: 'Held: shows the scoreboard. A tap tells your squad to follow you.', menu: 'Pauses and opens the menu.',
  take: 'While you wait after a death: takes the body you are offered.', skip: 'While the best moment replay plays: ends it.',
};
/** The player's changed buttons, by action id (only the ones moved from `def`). */
export const PADB: Record<string, string> = {};
/** Two buttons of a pair pressed within this many seconds of each other count as the pair; a button that is half of a pair waits this long
 *  before it acts alone (a quick tap acts when let go). */
export const COMBO_WAIT = .1;
export const JUMP2 = .3, BOARD_HOLD = .3;

const ACT = new Map(PAD_ACTS.map(a => [a.id, a]));
/** The button (or pair) an action is on now. */
export const padBind = (id: string) => PADB[id] ?? ACT.get(id)?.def ?? '';
const parts = (spec: string) => spec ? spec.split('+').map(Number) : [];
const okSpec = (s: unknown): s is string => typeof s === 'string' && /^\d{1,2}(\+\d{1,2})?$/.test(s) && parts(s).every(n => n >= 0 && n < PAD_BTN.length) && (parts(s).length < 2 || parts(s)[0] !== parts(s)[1]);
/** A button or pair as a player reads it: "LB + RB", "▲". `long` uses the long names (Options). */
export const padName = (spec: string, long = false) => parts(spec).map(n => (long ? PAD_BTN : PAD_SHORT)[n]).join(' + ');
/** The key id the game reads for an action (the use key and the charged move move with the Fixed or Classic key set). */
export const padKey = (a: PadAct) => a.key === '@charge' ? chargeId() : a.key === '@use' ? useId() : a.key;

/** Puts action `id` on `spec`. A button does one thing at a time: whatever had `spec` in the same context takes the button `id` had before. */
export function rebindPad(id: string, spec: string) {
  const a = ACT.get(id); if (!a || !okSpec(spec)) return; const was = padBind(id);
  const other = PAD_ACTS.find(o => o.id !== id && o.ctx === a.ctx && padBind(o.id) === spec);
  if (other) { if (was === other.def) delete PADB[other.id]; else PADB[other.id] = was; }
  if (spec === a.def) delete PADB[id]; else PADB[id] = spec;
}
/** Every action back on its first button. */
export function resetPad() { for (const k of Object.keys(PADB)) delete PADB[k]; }
/** Reads saved buttons: unknown actions and bad values are dropped, and if two actions of one context end up on one button both go back. */
export function loadPad(o: any) {
  resetPad(); if (!o || typeof o !== 'object') return;
  for (const a of PAD_ACTS) if (okSpec(o[a.id]) && o[a.id] !== a.def) PADB[a.id] = o[a.id];
  for (const a of PAD_ACTS) for (const b of PAD_ACTS) if (a !== b && a.ctx === b.ctx && padBind(a.id) === padBind(b.id)) { delete PADB[a.id]; delete PADB[b.id]; }
}
/** The values to save. */
export const savePad = () => ({ ...PADB });

/** What a controller's button is called for a key the game reads: the action on that key in first person (the movement skill is the jump
 *  button twice), or null when no controller action presses it. */
export function padGlyph(key: string): string | null {
  if (key === 'AltLeft') { const j = padName(padBind('jump')); return j ? `${j} ${j}` : null; }
  if (key === 'KeyV') return 'tap ' + padName(padBind('board'));
  const a = PAD_ACTS.find(x => x.ctx === 'fp' && padKey(x) === key); return a ? padName(padBind(a.id)) : null;
}

/** One controller's memory between frames. */
export interface PadState { was: boolean[]; held: Map<string, number>; started: Set<string>; eaten: Set<number>; pair: Set<string>; jumpT: number; now: number }
export const padState = (): PadState => ({ was: [], held: new Map(), started: new Set(), eaten: new Set(), pair: new Set(), jumpT: -9, now: 0 });
/** One frame. `down[i]` is whether button i is held, `ctxs` which actions apply, `skip` buttons the screen is using for something else this
 *  frame (the rack, a squad call, a menu of picks), whose actions are left alone. With more than one context (dead: ['dead', 'fp']) the
 *  first wins a shared button. Returns the actions tapped this frame (a 'jump' tapped
 *  twice comes back as 'move', a short 'board' as 'follow') and the actions held now. */
export function padStep(s: PadState, down: boolean[], dt: number, ctxs: PadCtx[], skip: Set<number> = new Set()): { taps: string[]; holds: Set<string> } {
  s.now += dt; const taps: string[] = [], holds = new Set<string>();
  // the first context named comes first: an action of a later one is left out where it shares a button with an earlier one's
  const taken = new Set<number>(), acts: PadAct[] = [];
  for (const c of ctxs) { const here = PAD_ACTS.filter(a => a.ctx === c && !parts(padBind(a.id)).some(n => taken.has(n))); acts.push(...here); for (const a of here) for (const n of parts(padBind(a.id))) taken.add(n); }
  const tap = (a: PadAct) => { if (a.how === 'jump') { taps.push(s.now - s.jumpT < JUMP2 ? 'move' : a.id); s.jumpT = s.now; } else taps.push(a.id); };
  const pairs = acts.filter(a => parts(padBind(a.id)).length === 2), inPair = new Set(pairs.flatMap(a => parts(padBind(a.id))));
  for (const i of [...s.eaten]) if (!down[i]) s.eaten.delete(i);
  // pairs: both buttons down, neither already acting alone
  for (const a of pairs) {
    const [x, y] = parts(padBind(a.id)); if (skip.has(x) || skip.has(y)) continue;
    const both = !!down[x] && !!down[y], free = !acts.some(o => s.started.has(o.id) && parts(padBind(o.id)).length === 1 && (padBind(o.id) === String(x) || padBind(o.id) === String(y)));
    if (both && !s.pair.has(a.id) && free && !s.eaten.has(x) && !s.eaten.has(y)) { s.pair.add(a.id); s.eaten.add(x); s.eaten.add(y); if (a.how === 'hold') holds.add(a.id); else tap(a); for (const o of acts) s.held.delete(o.id); }
    else if (both && s.pair.has(a.id) && a.how === 'hold') holds.add(a.id);
    if (!both) s.pair.delete(a.id);
  }
  for (const a of acts) {
    const b = parts(padBind(a.id)); if (b.length !== 1) continue; const i = b[0]; if (skip.has(i)) { s.held.delete(a.id); s.started.delete(a.id); continue; }
    if (s.eaten.has(i)) { s.held.delete(a.id); s.started.delete(a.id); continue; }
    const on = !!down[i], rise = on && !s.was[i], wait = inPair.has(i) ? COMBO_WAIT : 0;
    if (a.how === 'board') { if (on) { const t = (s.held.get(a.id) ?? 0) + dt; s.held.set(a.id, t); if (t >= BOARD_HOLD) holds.add(a.id); } else { const t = s.held.get(a.id); if (t !== undefined && t < BOARD_HOLD) taps.push('follow'); s.held.delete(a.id); } continue; }
    if (!wait) { if (a.how === 'hold') { if (on) holds.add(a.id); } else if (rise) tap(a); continue; }
    // half of a pair: wait a moment to see whether the other half comes
    if (on) { const t = (s.held.get(a.id) ?? -dt) + dt; s.held.set(a.id, t); if (t >= wait && !s.started.has(a.id)) { s.started.add(a.id); if (a.how !== 'hold') tap(a); } if (s.started.has(a.id) && a.how === 'hold') holds.add(a.id); }
    else { const t = s.held.get(a.id); if (t !== undefined && !s.started.has(a.id)) { if (a.how === 'hold') holds.add(a.id); else tap(a); } s.held.delete(a.id); s.started.delete(a.id); }
  }
  for (let i = 0; i < down.length; i++) s.was[i] = !!down[i];
  return { taps, holds };
}

/** The keys the HUD names in its prompts by letter (src/hud.ts), as the key ids they stand for. */
const LETTER: Record<string, string> = { Tab: 'Tab', TAB: 'Tab', Space: 'Space', RMB: 'Mouse2', LMB: 'Mouse0', MMB: 'Mouse1', Shift: 'ShiftLeft', Ctrl: 'ControlLeft', Alt: 'AltLeft', Esc: 'Escape' };
/** Buttons the screen gives a meaning of its own while it offers something (main.ts padDrive): a train prompt, a squad call, the menu. */
const ONSCREEN: Record<string, string> = { T: '◄', Y: '▲', U: '►', Z: '▲', X: '▼', M: 'Menu', H: '—' };
/** The name a prompt shows for one of the HUD's key letters when a controller was used last. */
export function padLetter(k: string): string {
  if (ONSCREEN[k]) return ONSCREEN[k];
  return padGlyph(LETTER[k] || (/^[A-Z]$/.test(k) ? 'Key' + k : /^\d$/.test(k) ? 'Digit' + k : k)) ?? k;
}

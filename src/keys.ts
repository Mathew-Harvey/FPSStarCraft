// Key bindings. There are two sets: one for first person and one for the command view, and the one in use switches with the view.
// The command view set follows the standard keys of the classic real-time strategy games (A attack, S stop, H hold, P patrol, Ctrl and a
// number for a group, F1 for an idle worker, Space for the last alert, Backspace for the next base), so a player who already has those in
// their fingers can play from above at speed. Every binding can be changed in Options, and is saved with the rest of the settings.

/** One binding: what it is for (`id`), the words on the Options button, the key it starts on, and which heading it goes under. */
export interface Bind { id: string; label: string; def: string; grp: string }

/** First person. The id of each is the key it starts on (older saves store them that way). Space was the dash until key set 2: it is the
 *  jump now, and the dash is on Left Alt (loadKeys moves an old save's dash binding over). Crouch has two keys, Left Ctrl and the mouse's
 *  side button (Mouse3), so a player who finds Ctrl awkward (Ctrl+W closes a browser tab, and the browser does not let a page stop that)
 *  can crouch on the mouse instead. */
export const FP_BINDS: Bind[] = ([
  ['KeyW', 'Forward'], ['KeyS', 'Back'], ['KeyA', 'Left'], ['KeyD', 'Right'], ['ShiftLeft', 'Sprint'], ['Space', 'Jump up'], ['AltLeft', 'Dash'], ['ControlLeft', 'Crouch (sprinting: slide)'], ['Mouse3', 'Crouch, second key'],
  ['Tab', 'Swap wheel'], ['KeyF', 'Swap into target'],
  ['KeyQ', 'Last body'], ['KeyE', 'Use or train'], ['KeyR', 'Reload or rotate'], ['KeyC', 'Grenade or ability'], ['Digit1', 'Drill, or own gun'], ['Digit2', 'Build, or found gun 1'], ['Digit3', 'Found gun 2'], ['Digit4', 'Rack at the barracks'],
  ['KeyI', 'Inspect found gun'],
  ['KeyG', 'Quartermaster or raid'], ['KeyZ', 'Yes to the squad'], ['KeyX', 'Hold'], ['KeyV', 'Follow me'], ['KeyH', 'Send a scout'], ['KeyB', 'Ping (tap twice: danger)'], ['Digit5', 'Call-out wheel (hold)'], ['CapsLock', 'Scoreboard (hold)'],
  ['KeyN', 'Command view'], ['KeyM', 'Map'], ['KeyU', 'Show the whole HUD (hold)'], ['F1', 'Idle worker (from above)'], ['F2', 'Whole army (from above)'], ['Enter', 'Chat'],
] as [string, string][]).map(([id, label]) => ({ id, label, def: id, grp: 'First person' }));

const CMD_LIST: [string, string, string, string][] = [
  // the orders on the card
  ['attack', 'Attack (fight on the way)', 'KeyA', 'Orders'], ['move', 'Move (no fighting)', 'KeyM', 'Orders'], ['stop', 'Stop', 'KeyS', 'Orders'],
  ['hold', 'Hold position', 'KeyH', 'Orders'], ['patrol', 'Patrol', 'KeyP', 'Orders'], ['gather', 'Gather', 'KeyG', 'Orders'],
  ['release', 'Return cargo or back to squad', 'KeyC', 'Orders'], ['build', 'Build menu', 'KeyB', 'Orders'], ['board', 'Get in a carrier', 'KeyL', 'Orders'],
  ['unload', 'Unload all', 'KeyD', 'Orders'], ['jump', 'Swap into the first picked', 'KeyF', 'Orders'], ['rally', 'Rally point', 'KeyR', 'Orders'],
  ['cancel', 'Cancel last in the queue', 'Delete', 'Orders'],
  // picking and the camera
  ['idle', 'Idle worker (Ctrl: every idle worker)', 'F1', 'Picking and camera'], ['army', 'Whole army', 'F2', 'Picking and camera'],
  ['sub', 'Next kind in the group', 'Tab', 'Picking and camera'], ['alert', 'Last alert', 'Space', 'Picking and camera'], ['base', 'Next base', 'Backspace', 'Picking and camera'],
  ['cam1', 'Camera spot 1 (Ctrl: save)', 'F5', 'Picking and camera'], ['cam2', 'Camera spot 2 (Ctrl: save)', 'F6', 'Picking and camera'],
  ['cam3', 'Camera spot 3 (Ctrl: save)', 'F7', 'Picking and camera'], ['cam4', 'Camera spot 4 (Ctrl: save)', 'F8', 'Picking and camera'],
  ['panU', 'Pan up', 'ArrowUp', 'Picking and camera'], ['panD', 'Pan down', 'ArrowDown', 'Picking and camera'], ['panL', 'Pan left', 'ArrowLeft', 'Picking and camera'], ['panR', 'Pan right', 'ArrowRight', 'Picking and camera'],
  ['map', 'Whole map', 'Backquote', 'Picking and camera'], ['fp', 'Back to first person', 'KeyN', 'Picking and camera'], ['qm', 'Quartermaster on or off', 'KeyQ', 'Picking and camera'],
  ['scout', 'Send a scout', 'F3', 'Picking and camera'], ['yes', 'Yes to the squad\'s plan', 'F4', 'Picking and camera'],
  // control groups: Ctrl keeps, Shift adds, pressed twice the camera goes there
  ...Array.from({ length: 10 }, (_, i) => [`g${(i + 1) % 10}`, `Group ${(i + 1) % 10} (Ctrl: keep, Shift: add)`, `Digit${(i + 1) % 10}`, 'Control groups'] as [string, string, string, string]),
];
/** The command view. */
export const CMD_BINDS: Bind[] = CMD_LIST.map(([id, label, def, grp]) => ({ id, label, def, grp }));
const CMD_DEF: Record<string, string> = Object.fromEntries(CMD_BINDS.map(b => [b.id, b.def]));

/** How the train, research, ability and build buttons get their keys: from the first free letter of their names (the classic standard),
 *  or by where they sit on the card, five across and three down (Q W E R T, A S D F G, Z X C V B). */
export type Layout = 'name' | 'grid';
/** Ability keys in first person (Options): 'fixed' gives every body the same slots (src/kit.ts: C ability one, E ability two, Q the charged
 *  move, F the one use key, a tap of Tab the last body); 'classic' is the keys as they were before, each ability on its own key. */
export type AbKeys = 'fixed' | 'classic';
/** The keys in use: only the ones changed from where they start are kept. `fp` is the Classic set, `fx` the Fixed set (the same ids: in Fixed
 *  the ids KeyE, KeyF and KeyQ mean ability two, use and the charged move). */
export const KB = { fp: {} as Record<string, string>, fx: {} as Record<string, string>, cmd: {} as Record<string, string>, layout: 'name' as Layout, ab: 'fixed' as AbKeys };
/** True when the Fixed ability keys are on. */
export const fixedKeys = () => KB.ab === 'fixed';
/** The changed first-person keys of the set in use. */
export const fpMap = () => KB.ab === 'fixed' ? KB.fx : KB.fp;

/** The words on the Options buttons for the actions whose meaning the Fixed set changes. Last body has no binding there (a tap of Tab). */
const FIX_LABEL: Record<string, string> = { KeyC: 'Ability one', KeyE: 'Ability two', KeyQ: 'Charged move', KeyF: 'Use, take or swap into target', AltLeft: 'Movement skill (dash)', Tab: 'Swap wheel (tap: last body)' };
/** The charged move in the Classic set, on a key nothing else had. */
export const CLASSIC_CHARGE = 'Backquote';
/** The first-person bindings of the set in use. */
export function fpBinds(): Bind[] {
  if (KB.ab === 'fixed') return FP_BINDS.map(b => FIX_LABEL[b.id] ? { ...b, label: FIX_LABEL[b.id] } : b);
  return [...FP_BINDS, { id: CLASSIC_CHARGE, label: 'Charged move', def: CLASSIC_CHARGE, grp: 'First person' }];
}
/** The key the charged move is read under (the id of its binding). */
export const chargeId = () => KB.ab === 'fixed' ? 'KeyQ' : CLASSIC_CHARGE;
/** The id the use key is read under: F in Fixed (use, take, rack panel and the shop's first line), E in Classic. */
export const useId = () => KB.ab === 'fixed' ? 'KeyF' : 'KeyE';

/** The key an action of the command view is on now. */
export const ck = (id: string) => KB.cmd[id] || CMD_DEF[id] || '';
/** The key a first-person action is on now. */
export const fk = (id: string) => fpMap()[id] || id;
/** Every key the command view gives to something other than the card, so a button's letter never lands on one of them. */
export function cmdTaken(): Set<string> { const s = new Set<string>(); for (const b of CMD_BINDS) if (b.grp !== 'Orders') s.add(ck(b.id)); return s; }
/** Whether a key is bound to anything in the command view set. */
export function cmdBound(code: string) { for (const b of CMD_BINDS) if (ck(b.id) === code) return true; return false; }

/** The card in grid order, then three more for a long card. */
export const GRID = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'Comma', 'Period', 'Slash', 'KeyY', 'KeyU'];
/** Where a name runs out of free letters: the rest of the letters, then a few marks. */
const SPARE = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyJ', 'KeyK', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyL', 'KeyB', 'KeyN', 'KeyM', 'KeyP', 'Comma', 'Period', 'Slash', 'Semicolon', 'Quote', 'BracketLeft', 'BracketRight'];

/** Gives a key to every button on a card that has none. Buttons that already have one (the fixed orders) keep it. `name` is the words the
 *  letter is taken from. In the grid layout every button, fixed or not, takes the key of its place. */
export function fillKeys<T extends { key: string }>(btns: T[], name: (b: T) => string) {
  if (KB.layout === 'grid') { btns.forEach((b, i) => { b.key = GRID[i] || ''; }); return; }
  const used = cmdTaken(); for (const b of btns) if (b.key) used.add(b.key);
  for (const b of btns) {
    if (b.key) continue;
    let got = '';
    for (const ch of name(b).toUpperCase()) { if (ch < 'A' || ch > 'Z') continue; const c = 'Key' + ch; if (!used.has(c)) { got = c; break; } }
    if (!got) got = SPARE.find(c => !used.has(c)) || '';
    b.key = got; if (got) used.add(got);
  }
}

/** Gives `code` to `id` in one set. A key can only do one thing in a set: whatever had it takes the key `id` had before. */
export function rebind(set: 'fp' | 'cmd', id: string, code: string) {
  const list = set === 'fp' ? fpBinds() : CMD_BINDS, map = set === 'fp' ? fpMap() : KB.cmd, key = (x: string) => set === 'fp' ? fk(x) : ck(x), def = (x: string) => list.find(b => b.id === x)!.def;
  const was = key(id), other = list.find(b => b.id !== id && key(b.id) === code);
  if (other) { if (was === other.def) delete map[other.id]; else map[other.id] = was; }
  if (code === def(id)) delete map[id]; else map[id] = code;
}
/** Which key set a save was made with: 2 put the jump on Space, the dash on Left Alt and crouch on Left Ctrl; 3 moved the rack from L to 4
 *  (L and the arrows are player two's in split screen); 4 added the found gun's inspect on I; 5 added the Fixed ability keys (`fx`,
 *  src/kit.ts) and the Classic charged move on the backquote key; 6 added the call-out wheel on 5 and the scoreboard on Caps Lock (stage 13). */
export const KEYS_VER = 6;
/** Reads saved bindings, keeping only ones for actions that still exist. A save from before key set 2 had the dash under the id 'Space': that
 *  binding moves to the dash's new id, and an action that had taken Space in a swap with the dash takes Left Alt instead (the dash's new
 *  key), so every key still does one thing and Space is the jump. */
export function loadKeys(fp: any, cmd: any, layout: any, ver?: any, fx?: any, ab?: any) {
  if (fp && typeof fp === 'object' && !(ver >= 2)) { const o: Record<string, any> = {}; for (const k in fp) { const v = fp[k] === 'Space' ? 'AltLeft' : fp[k]; o[k === 'Space' ? 'AltLeft' : k] = v; } fp = o; }
  // Before key set 3 the rack's id was 'KeyL'. A rack the player had moved keeps its key under the new id. One the player had not moved goes to
  // 4, unless something else was already moved onto 4: then it stays on L, so no key does two things.
  if (fp && typeof fp === 'object' && !(ver >= 3)) { const o: Record<string, any> = { ...fp }; delete o.KeyL;
    if (typeof fp.KeyL === 'string') o.Digit4 = fp.KeyL; else if (Object.values(fp).includes('Digit4')) o.Digit4 = 'KeyL';
    fp = o; }
  // Key set 4 added the inspect on I. A save that had already moved something onto I keeps it there, and the inspect takes the first of
  // K, J, O, P that save leaves free (or stays on I when none is), so no key does two things.
  if (fp && typeof fp === 'object' && !(ver >= 4) && Object.values(fp).includes('KeyI')) { const used = new Set(Object.values(fp)), free = ['KeyK', 'KeyJ', 'KeyO', 'KeyP'].find(k => !used.has(k)); if (free) fp = { ...fp, KeyI: free }; }
  if (fp && typeof fp === 'object') for (const b of FP_BINDS) if (typeof fp[b.id] === 'string' && fp[b.id] !== b.def) KB.fp[b.id] = fp[b.id];
  // Key set 5. Classic gets the charged move on the backquote key; a save that had moved something there keeps it, and the charged move takes
  // the first free key (as set 4 did for the inspect). A save from before set 5 has no Fixed set: it is made from the save's own choices.
  // Every action whose meaning stays keeps the player's key. The merged use key takes the player's Use or train key if they moved it, else
  // their Swap key if they moved that, else F. Ability two and the charged move are new: they start on E and Q, and if the player's own
  // choices already put something there, take the first free key instead. So no key does two things in either set.
  if (fp && typeof fp === 'object' && typeof fp[CLASSIC_CHARGE] === 'string' && fp[CLASSIC_CHARGE] !== CLASSIC_CHARGE && FP_BINDS.every(b => b.id !== CLASSIC_CHARGE)) KB.fp[CLASSIC_CHARGE] = fp[CLASSIC_CHARGE];
  if (!(ver >= 5)) {
    const taken = new Set(FP_BINDS.map(b => KB.fp[b.id] || b.id)); if (taken.has(CLASSIC_CHARGE)) KB.fp[CLASSIC_CHARGE] = freeKey(taken);
    const o: Record<string, string> = {}; for (const b of FP_BINDS) if (b.id !== 'KeyE' && b.id !== 'KeyF' && b.id !== 'KeyQ' && KB.fp[b.id]) o[b.id] = KB.fp[b.id];
    const use = KB.fp.KeyE || KB.fp.KeyF; if (use && use !== 'KeyF') o.KeyF = use;
    const keyOf = (id: string) => o[id] || id, used = () => new Set(FP_BINDS.filter(b => b.id !== 'KeyE' && b.id !== 'KeyQ').map(b => keyOf(b.id)));
    for (const id of ['KeyE', 'KeyQ']) { const u = used(); if (id === 'KeyQ') u.add(keyOf('KeyE')); if (u.has(id)) o[id] = freeKey(u); }
    KB.fx = o;
  } else if (fx && typeof fx === 'object') { for (const b of FP_BINDS) if (typeof fx[b.id] === 'string' && fx[b.id] !== b.def) KB.fx[b.id] = fx[b.id]; }
  // Key set 6 added the call-out wheel (5) and the scoreboard (Caps Lock). A save that had already moved something onto one of them keeps
  // it there, and the new action takes the first free key instead, in each set, so no key does two things.
  if (!(ver >= 6)) for (const map of [KB.fp, KB.fx]) for (const id of ['Digit5', 'CapsLock']) { const used = new Set(FP_BINDS.map(b => map[b.id] || b.id).concat(map === KB.fp ? [KB.fp[CLASSIC_CHARGE] || CLASSIC_CHARGE] : [])); if (Object.entries(map).some(([k, v]) => v === id && k !== id)) map[id] = freeKey(used); }
  if (ab === 'classic' || ab === 'fixed') KB.ab = ab;
  if (cmd && typeof cmd === 'object') for (const b of CMD_BINDS) if (typeof cmd[b.id] === 'string' && cmd[b.id] !== b.def) KB.cmd[b.id] = cmd[b.id];
  if (layout === 'grid' || layout === 'name') KB.layout = layout;
}
/** The first of K, J, O, P (the keys set 4 used), then any letter, that `used` leaves free. */
function freeKey(used: Set<string>) { return ['KeyK', 'KeyJ', 'KeyO', 'KeyP', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(c => 'Key' + c)].find(k => !used.has(k)) || 'F9'; }
/** A first-person key as the game reads it: the action it is bound to, 'Unbound' for a key moved elsewhere, or the key itself. */
export function logical(code: string) { const m = fpMap(); for (const a in m) if (m[a] === code) return a; return m[code] ? 'Unbound' : code; }
/** Every first-person key of the set in use, by action id, for the tests: no two actions may share one. */
export function fpKeysNow(): Record<string, string> { const o: Record<string, string> = {}; for (const b of fpBinds()) o[b.id] = fk(b.id); return o; }
/** A key as a player reads it: when a controller was used last (main.ts sets KEYNAME.pad), the controller button that does the same thing
 *  in first person (src/padmap.ts), else the key. For first-person keys only; keyRaw is always the key. */
export const keyText = (code: string) => (KEYNAME.pad && KEYNAME.pad(logical(code))) || keyRaw(code);
/** Set by main.ts while a controller is the last thing used: names a first-person action's button, or null for none. */
export const KEYNAME: { pad: ((id: string) => string | null) | null } = { pad: null };
/** A key as a player reads it, always the key. */
export const keyRaw = (code: string) => code.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'Shift').replace('ShiftRight', 'R Shift').replace('ControlLeft', 'Ctrl').replace('ControlRight', 'R Ctrl')
  .replace('AltLeft', 'Alt').replace('Mouse3', 'Mouse back').replace('Mouse4', 'Mouse fwd').replace(/^Arrow/, '').replace(/^Numpad/, 'Num ').replace('Backquote', '`').replace('Backspace', '⌫ Back').replace('Delete', 'Del').replace('Comma', ',').replace('Period', '.').replace('Slash', '/');
/** A first-person key sent by a touch button or a controller while the command view is up, as the command view's key for the same thing
 *  ('' when that key means something else up there, such as H, which holds position from above). */
export function upKey(code: string): string {
  const m: Record<string, string> = { KeyM: 'map', KeyN: 'fp', F1: 'idle', F2: 'army', KeyG: 'qm', KeyW: 'panU', KeyS: 'panD', KeyA: 'panL', KeyD: 'panR', Backquote: 'idle' };
  return m[code] ? ck(m[code]) : /^(Mouse\d|pause|up|cbox|corder|say|tool|jump|wheel[-+])$/.test(code) ? code : '';
}

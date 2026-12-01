// The practice range's page parts (stage 11): the range's own menu screen (lessons and free practice), the board's picker, and the small
// read-out panel and board prompt drawn while in the range. Browser only; the range itself is src/range.ts.
import type { Game } from './game';
import { UNIT, fac, type Kind } from './data';
import { KIT } from './kit';
import { heldItem } from './loot/play';
import {
  RANGE, SIDE_NAME, DUMMY_MODES, HOURS, WEATHERS, isRange, rangeOf, pickerGroups, pickerItems, rangeBody, rangeGive, rangeFill, rangeReset, rangeMode, rangeLight,
  rangeRead, atBoard, lessonsDone, lessonOf, lessonSteps, LESSON_BODIES, type RangeStart,
} from './range';

export interface RangeHooks {
  /** Starts a range (a new Game). */ start: (o: RangeStart) => void;
  /** Takes the mouse back for play. */ lock: () => void;
}
const esc = (s: string) => s.replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]!));
const $ = (id: string) => document.getElementById(id) as HTMLElement;
let hooks: RangeHooks | null = null;
/** The picker's own choices that outlive one range (the page's, not a match's): the side shown, the hour and weather picked. */
const PICK = { side: -1, hour: -1, wx: '' };

// ---------------------------------------------------------------- the range screen (from the menu)
/** The screen the menu's Practice range opens: a lesson per side (ticked when done) and free practice on any side. */
export function openRangeMenu(h: RangeHooks) {
  hooks = h; const el = $('rangeMenu'), done = lessonsDone();
  el.innerHTML = `<div class="rmBox"><h2 class="logo sm">Practice range</h2>
    <p class="rmLead">A safe place to try every body and every found weapon. No ore, no base, no enemy army: only dummies. Nothing you find here goes on your rack. To leave the range, press Esc, then Quit to the menu.</p>
    <h4>Lessons <i>3 to 4 minutes each</i></h4>
    <div class="rmRow">${[0, 1, 2].map(s => `<button type="button" class="rmCard${done[s] ? ' dn' : ''}" data-l="${s}"><b>${SIDE_NAME[s]} lesson${done[s] ? ' <span class="tick">✓ done</span>' : ''}</b><small>${lessonSteps(s as 0 | 1 | 2).length} steps in the ${esc(UNIT[LESSON_BODIES[s as 0 | 1 | 2].main as Kind].name)} and three more bodies. Each step says what to press and ticks when you have done it.</small></button>`).join('')}</div>
    <h4>Free practice <i>any body, any found weapon</i></h4>
    <div class="rmRow">${[0, 1, 2].map(s => `<button type="button" class="rmCard sm" data-f="${s}"><b>As ${SIDE_NAME[s]}</b><small>Walk to the board and press F to change body, weapon, dummies and light.</small></button>`).join('')}</div>
    <button type="button" class="go sm alt" id="rmBack"><span class="k">Esc</span> Back</button></div>`;
  el.hidden = false;
  el.onclick = e => { const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return;
    if (b.id === 'rmBack') { closeRangeMenu(); return; }
    if (b.dataset.l !== undefined) { closeRangeMenu(); h.start({ side: +b.dataset.l as 0 | 1 | 2, lesson: true }); }
    if (b.dataset.f !== undefined) { closeRangeMenu(); h.start({ side: +b.dataset.f as 0 | 1 | 2 }); } };
}
export function closeRangeMenu() { const el = document.getElementById('rangeMenu'); if (el) el.hidden = true; }
export const rangeMenuOpen = () => !document.getElementById('rangeMenu')?.hidden;
/** The one line on the Home screen for someone who has not finished a lesson yet. */
export function rangeTip(): string { const d = lessonsDone(); return d.some(Boolean) ? '' : 'New here? Press Practice range and take the lesson for your side: it shows every key in about four minutes.'; }
/** The menu plate's small line: how many lessons are ticked. */
export function rangePlate(): string { const n = lessonsDone().filter(Boolean).length; return n ? `${n} of 3 lessons done` : 'Lessons and every body'; }

// ---------------------------------------------------------------- the board's picker
let open: Game | null = null, prevF = false;
export const pickerOpen = () => !!open;
export function openPicker(g: Game) {
  const st = rangeOf(g); if (!st) return; open = g; st.picking = true; g.phase = 'paused'; g.keys.clear(); g.lmb = g.rmb = false; if (document.pointerLockElement) document.exitPointerLock();
  if (PICK.side < 0) PICK.side = fac(g.myTeam); drawPicker(g); $('rangePick').hidden = false;
}
/** Hides the picker without giving the mouse back (leaving the range). */
export function dropPicker() { open = null; const el = document.getElementById('rangePick'); if (el) el.hidden = true; }
export function closePicker() { const g = open; open = null; $('rangePick').hidden = true; if (!g) return; const st = rangeOf(g); if (st) st.picking = false; if (g.phase === 'paused') g.phase = 'play'; hooks?.lock(); }
function drawPicker(g: Game) {
  const st = rangeOf(g)!, me = g.me, G = pickerGroups().filter(x => x.side === PICK.side), cur = me?.kind || '', held = heldItem(g);
  const bodies = G.map(x => `<div class="rpRole"><h5>${x.role}</h5>${x.kinds.map(k => `<button type="button" data-k="${k.kind}" class="${k.kind === cur ? 'on' : ''}">${esc(k.name)}</button>`).join('')}</div>`).join('');
  const items = me && KIT[cur] ? pickerItems(cur) : [];
  const found = items.length ? items.map(f => `<div class="rpFam"><b>${esc(f.name)}</b>${f.grades.map(gr => `<button type="button" data-c="${gr.code}" class="${held && held.code === gr.code ? 'on' : ''}">${esc(gr.name)}</button>`).join('')}</div>`).join('') : '<p class="rpNone">This body holds no found weapons.</p>';
  $('rangePick').innerHTML = `<div class="rpBox"><div class="rpHead"><h3>Range board</h3><span>Click to choose. <span class="k">Esc</span> or Close goes back to the range.</span><button type="button" class="go sm" data-a="close">Close</button></div>
    <div class="rpCols"><section><h4>Body</h4><div class="diff rpSides">${[0, 1, 2].map(s => `<button type="button" data-s="${s}" class="${s === PICK.side ? 'on' : ''}">${SIDE_NAME[s]}</button>`).join('')}</div>${PICK.side !== fac(g.myTeam) ? `<p class="rpNote">A ${SIDE_NAME[PICK.side]} body starts the range again on that side.</p>` : ''}<div class="rpBodies">${bodies}</div></section>
    <section><h4>Found ${['gun', 'Tuning', 'Graft'][fac(g.myTeam)]} for the ${esc(UNIT[cur as Kind]?.name || 'body')} <i>a loan: it never goes on your rack</i></h4>${found}
      <h4>Dummies</h4><div class="diff">${DUMMY_MODES.map(m => `<button type="button" data-m="${m.id}" class="${st.mode === m.id ? 'on' : ''}">${m.name}</button>`).join('')}</div>
      <div class="rpAct"><button type="button" data-a="fill">Fill charged meter</button><button type="button" data-a="reset">Reset dummies</button></div>
      <h4>Time of day</h4><div class="diff">${HOURS.map(x => `<button type="button" data-h="${x.h}" class="${g.hourFix === x.h ? 'on' : ''}">${x.name}</button>`).join('')}<button type="button" data-h="-1" class="${g.hourFix === undefined ? 'on' : ''}">As the clock runs</button></div>
      <h4>Weather</h4><div class="diff">${WEATHERS.map(w => `<button type="button" data-w="${w}" class="${g.wxFix === w ? 'on' : ''}">${w[0].toUpperCase() + w.slice(1)}</button>`).join('')}</div>
    </section></div></div>`;
}
/** Wires the picker's clicks and keys once. */
export function initRangeUi(h: RangeHooks) {
  hooks = h;
  $('rangePick').addEventListener('click', e => {
    const g = open, b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!g || !b) return; const D = b.dataset;
    if (D.a === 'close') { closePicker(); return; }
    if (D.s !== undefined) PICK.side = +D.s;
    if (D.k) { const why = rangeBody(g, D.k); if (why === 'restart') { const o = { side: KIT[D.k].side, kind: D.k }; open = null; $('rangePick').hidden = true; h.start(o); return; } }
    if (D.c) rangeGive(g, +D.c);
    if (D.m) rangeMode(g, D.m as any);
    if (D.a === 'fill') rangeFill(g);
    if (D.a === 'reset') rangeReset(g);
    if (D.h !== undefined) { const v = +D.h; PICK.hour = v; rangeLight(g, v < 0 ? undefined : v, g.wxFix); }
    if (D.w) { PICK.wx = D.w; rangeLight(g, g.hourFix, D.w); }
    drawPicker(g);
  });
  addEventListener('keydown', e => { if (open && (e.code === 'Escape' || e.code === 'KeyF') && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); closePicker(); } }, true);
  addEventListener('keydown', e => { if (rangeMenuOpen() && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeRangeMenu(); } }, true);
}

// ---------------------------------------------------------------- once a frame in the range
/** The read-out panel, the board prompt, and F at the board. Hides itself outside the range. */
export function rangeFrame(g: Game) {
  const on = isRange(g) && (g.phase === 'play' || g.phase === 'card') && !!g.me && !g.cmd.on, el = $('rangeRead'), pr = $('rangePrompt');
  el.hidden = !on; if (!on) { pr.hidden = true; prevF = false; return; }
  const R = rangeRead(g)!, L = lessonOf(g), pc = (x: number) => `${Math.round(x * 100)}%`, f1 = (x: number) => x.toFixed(1);
  const html = `<h6>Range read-outs</h6><dl>
    <dt>Damage per hit</dt><dd>${R.perHit ? f1(R.perHit) : '-'}</dd>
    <dt>Damage a second <small>last ${RANGE.readT} s</small></dt><dd>${f1(R.dps)}</dd>
    <dt>Hit share</dt><dd>${R.shots ? pc(R.hitShare) + ` <small>${Math.min(R.shots, Math.round(R.hitShare * R.shots))} of ${R.shots}</small>` : '-'}</dd>
    <dt>Weak-point share</dt><dd>${R.hits ? pc(R.weakShare) : '-'}</dd>
    <dt>Time to kill <small>last dummy</small></dt><dd>${R.ttk >= 0 ? R.ttk.toFixed(2) + ' s' : '-'}</dd>
    <dt>Under the crosshair</dt><dd>${R.dist >= 0 ? f1(R.dist) + ' m' + (R.distWho ? ` <small>${esc(R.distWho)}</small>` : '') : '-'}</dd></dl>${L ? `<div class="rrL">${L.done ? 'Lesson done ✓' : `Lesson step ${L.i + 1} of ${L.n}`}</div>` : ''}`;
  if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
  const board = atBoard(g); pr.hidden = !board; if (board) pr.innerHTML = '<span class="k">F</span> Open the range board: body, found weapon, dummies, light';
  const f = g.keys.has('KeyF'); if (board && f && !prevF) openPicker(g); prevF = f;
}

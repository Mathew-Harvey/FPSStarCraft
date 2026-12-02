// Stage 10: the Options page in sections (Controls, Mouse, Controller, Crosshair, Video, Sound, Seeing and hearing), shown one at a time from
// a row of tabs. The page's older controls are already in the page (src/page.html, in their sections); this file adds a row for every
// setting in src/options.ts ROWS, the crosshair preview over a light and a dark sample, the crosshair share code, the controller layout list,
// and a "Reset this section" button for each section. Browser only.
import { OPT, ROWS, SECTIONS, DEF, XH_COLORS, crossSvg, crossCode, readCrossCode, resetSection, PAD_CMD, type Row, type Sec } from './options';
import { PAD_ACTS, PAD_DESC, padBind, padName, rebindPad, resetPad } from './padmap';

export interface OptHooks {
  /** Called after any setting changes: save, and apply it. */
  changed: () => void;
  /** Puts back the settings of a section that live in main.ts (mouse speed, field of view, volume and so on). */
  resetOld: (sec: Sec) => void;
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const shown = (r: Row, v: number) => r.pct ? Math.round(v * 100) + '%' : r.step && r.step < 1 ? v.toFixed(2) : String(v);

function rowHtml(r: Row): string {
  const v = OPT[r.id] as any, id = 'o_' + r.id; let c = '';
  if (r.kind === 'range') c = `<input type="range" id="${id}" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}"><b id="${id}_v">${shown(r, v)}</b>`;
  else if (r.kind === 'num') c = `<input type="number" id="${id}" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}">`;
  else if (r.kind === 'check') c = `<input type="checkbox" id="${id}"${v ? ' checked' : ''}>`;
  else if (r.kind === 'pick') c = `<select id="${id}">${r.choices!.map((t, i) => { const val = /^xh(Rifle|Shotgun|Beam|Close|Launcher)$/.test(r.id) ? i - 1 : i; return `<option value="${val}"${val === v ? ' selected' : ''}>${esc(t)}</option>`; }).join('')}</select>`;
  else if (r.kind === 'color') c = `<span class="swatches">${(r.id === 'hitColor' ? ['', ...XH_COLORS] : XH_COLORS).map(h => `<button type="button" class="sw${h === v ? ' on' : ''}" data-c="${h}" title="${h || 'Own colours'}" style="background:${h || 'linear-gradient(135deg,#f4ead2 50%,#ff4b3a 50%)'}"></button>`).join('')}</span><input type="text" id="${id}" maxlength="7" placeholder="${r.id === 'hitColor' ? 'own' : '#rrggbb'}" value="${esc(v)}">`;
  return `<div class="orow" data-id="${r.id}"><span class="olab">${esc(r.label)}</span><span class="octl">${c}</span><small>${esc(r.desc)}</small></div>`;
}

/** Fills the Options panel: tabs, generated rows, preview and reset buttons. Returns a function that redraws every generated control from OPT. */
export function buildOptions(root: HTMLElement, hooks: OptHooks): { sync: () => void; open: (sec: Sec) => void } {
  const secs = new Map<Sec, HTMLElement>();
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('section.osec'))) secs.set(el.dataset.sec as Sec, el);
  // the tabs
  const tabs = document.createElement('div'); tabs.className = 'otabs'; tabs.setAttribute('role', 'tablist');
  tabs.innerHTML = SECTIONS.map(([id, name]) => `<button type="button" role="tab" data-sec="${id}">${name}</button>`).join('');
  root.prepend(tabs);
  for (const [id, el] of secs) {
    const body = el.querySelector('.orows') || el;
    const rows = ROWS.filter(r => r.sec === id); if (rows.length) { const box = document.createElement('div'); box.className = 'ogen'; box.innerHTML = rows.map(rowHtml).join(''); body.appendChild(box); }
    const rb = document.createElement('button'); rb.type = 'button'; rb.className = 'mini-btn oreset'; rb.textContent = 'Reset this section'; rb.dataset.sec = id; el.appendChild(rb);
  }
  // the crosshair preview and share code
  const cs = secs.get('cross');
  if (cs) { const pv = document.createElement('div'); pv.className = 'xhprev'; pv.innerHTML = `<div class="xhs light"><span>Light ground</span><div id="xhPrevL"></div></div><div class="xhs dark"><span>Dark ground</span><div id="xhPrevD"></div></div>
    <div class="orow"><span class="olab">Share code</span><span class="octl"><input type="text" id="xhCode" spellcheck="false"><button type="button" class="mini-btn" id="xhCopy">Copy</button><button type="button" class="mini-btn" id="xhPaste">Use this code</button></span><small id="xhCodeNote">Copy this line to share your crosshair, or paste one and press Use this code.</small></div>`;
    const host = cs.querySelector('.orows') || cs; host.insertBefore(pv, host.querySelector('.ogen')); }
  // the controller layout
  const ps = secs.get('pad');
  // Stage 14: every first-person button can be moved. Press the action's button, then the controller button (or two together for a pair).
  if (ps) { const b = document.createElement('div'); b.className = 'padbinds'; b.id = 'padBinds'; ps.insertBefore(b, ps.querySelector('.oreset'));
    const d = document.createElement('details'); d.className = 'fmore'; d.innerHTML = `<summary>Command view buttons</summary><div class="keys">${PAD_CMD.map(([, , t]) => `<div>${esc(t)}</div>`).join('')}<div>Left stick moves (slides the view from above), right stick looks (moves the cursor from above). C, E and Q are the same slots in Fixed and Classic keys.</div></div>`; ps.insertBefore(d, ps.querySelector('.oreset')); }
  const CTX: Record<string, string> = { fp: 'First person', dead: 'After a death', replay: 'Best moment replay' };
  let padWait = '', padSeen: number[] = [], padFree = false;
  const padList = () => { const e = document.getElementById('padBinds'); if (!e) return; let html = '<h3>Controller buttons</h3><p class="padnote">Press a button below, then the controller button you want (two buttons together make a pair). Esc stops.</p>', ctx = '';
    for (const a of PAD_ACTS) { if (a.ctx !== ctx) { ctx = a.ctx; html += `<h4>${CTX[ctx]}</h4>`; } const on = padWait === a.id; html += `<div class="orow padrow"><span class="olab">${esc(a.label)}</span><span class="octl"><button type="button" class="mini-btn padb${on ? ' on' : ''}" data-pad="${a.id}">${on ? 'Press a controller button...' : esc(padName(padBind(a.id), true))}</button></span><small>${esc(PAD_DESC[a.id] || '')}</small></div>`; }
    e.innerHTML = html; };
  const padGet = (): boolean[] => { try { const p = Array.from(navigator.getGamepads ? navigator.getGamepads() : []).find(x => !!x && x.connected); return p ? p.buttons.map(b => b.pressed || b.value > .5) : []; } catch (x) { return []; } };
  // waits for every button to be let go, then takes the buttons pressed until they are all let go again
  const padTick = () => { if (!padWait) return; const d = padGet(), any = d.some(Boolean);
    if (!padFree) { if (!any) padFree = true; } else { d.forEach((v, i) => { if (v && !padSeen.includes(i) && padSeen.length < 2 && i < 16) padSeen.push(i); }); if (!any && padSeen.length) { rebindPad(padWait, padSeen.slice().sort((x, y) => x - y).join('+')); padWait = ''; padList(); hooks.changed(); return; } }
    requestAnimationFrame(padTick); };
  document.addEventListener('keydown', e => { if (padWait && e.code === 'Escape') { padWait = ''; padList(); e.stopPropagation(); } }, true);
  padList();

  const preview = () => {
    const shape = OPT.xhShape, sv = shape ? crossSvg(shape, 4) : crossSvg(3, 4, { ...OPT, xhColor: '#ffffff', xhAlpha: 1, xhOutline: true, xhSize: 11, xhThick: 3, xhGap: 5, xhOutW: 2 });
    for (const id of ['xhPrevL', 'xhPrevD']) { const e = document.getElementById(id); if (e) e.innerHTML = `<svg viewBox="-40 -40 80 80" width="80" height="80">${sv}</svg>${shape ? '' : '<em>Game default</em>'}`; }
    const code = document.getElementById('xhCode') as HTMLInputElement | null; if (code && document.activeElement !== code) code.value = crossCode();
  };
  const sync = () => {
    padList();
    for (const r of ROWS) {
      const e = document.getElementById('o_' + r.id) as HTMLInputElement | HTMLSelectElement | null; if (!e) continue; const v = OPT[r.id] as any;
      if (r.kind === 'check') (e as HTMLInputElement).checked = !!v; else if (document.activeElement !== e) e.value = String(v);
      if (r.kind === 'range') { const b = document.getElementById('o_' + r.id + '_v'); if (b) b.textContent = shown(r, v); }
      if (r.kind === 'color') for (const s of Array.from(e.parentElement!.querySelectorAll<HTMLElement>('.sw'))) s.classList.toggle('on', s.dataset.c === v);
    }
    preview();
  };
  const set = (r: Row, raw: string | boolean) => {
    const d = DEF[r.id] as any; let v: any;
    if (r.kind === 'check') v = !!raw;
    else if (r.kind === 'color') { const s = String(raw).trim().toLowerCase(); if (s === '' && r.id === 'hitColor') v = ''; else if (/^#?[0-9a-f]{6}$/.test(s)) v = s.startsWith('#') ? s : '#' + s; else return; }
    else { const n = +raw; if (!isFinite(n)) return; v = r.kind === 'pick' ? Math.round(n) : Math.max(r.min ?? n, Math.min(r.max ?? n, n)); }
    if (typeof v !== typeof d) return; (OPT as any)[r.id] = v; sync(); hooks.changed();
  };
  root.addEventListener('input', e => { const t = e.target as HTMLInputElement, r = ROWS.find(x => 'o_' + x.id === t.id); if (!r || r.kind === 'check' || r.kind === 'pick') return; if (r.kind === 'color' && !/^#?[0-9a-f]{6}$/i.test(t.value.trim()) && !(r.id === 'hitColor' && !t.value.trim())) return; set(r, t.value); });
  root.addEventListener('change', e => { const t = e.target as HTMLInputElement, r = ROWS.find(x => 'o_' + x.id === t.id); if (!r) return; set(r, r.kind === 'check' ? t.checked : t.value); });
  root.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return;
    if (b.classList.contains('sw')) { const id = b.closest('.orow')?.getAttribute('data-id'), r = ROWS.find(x => x.id === id); if (r) set(r, b.dataset.c || ''); return; }
    if (b.classList.contains('padb')) { padWait = padWait === b.dataset.pad ? '' : b.dataset.pad || ''; padSeen = []; padFree = false; padList(); if (padWait) requestAnimationFrame(padTick); return; }
    if (b.classList.contains('oreset')) { const sec = b.dataset.sec as Sec; resetSection(sec); if (sec === 'pad') { resetPad(); padList(); } hooks.resetOld(sec); sync(); hooks.changed(); return; }
    if (b.parentElement === tabs) { open(b.dataset.sec as Sec); return; }
    if (b.id === 'xhCopy') { const c = crossCode(); try { void navigator.clipboard?.writeText(c); } catch (x) { /* the code is in the box to copy by hand */ } const n = document.getElementById('xhCodeNote'); if (n) n.textContent = 'Copied: ' + c; return; }
    if (b.id === 'xhPaste') { const c = (document.getElementById('xhCode') as HTMLInputElement).value, ok = readCrossCode(c), n = document.getElementById('xhCodeNote'); if (n) n.textContent = ok ? 'Crosshair loaded from the code.' : 'That is not a crosshair code (they start XH1-).'; if (ok) { sync(); hooks.changed(); } return; }
  });
  let cur: Sec = 'keys';
  const open = (sec: Sec) => { cur = sec; for (const [id, el] of secs) el.hidden = id !== sec; for (const t of Array.from(tabs.children) as HTMLElement[]) { const on = t.dataset.sec === sec; t.classList.toggle('on', on); t.setAttribute('aria-selected', String(on)); } };
  open(cur); sync();
  return { sync, open };
}

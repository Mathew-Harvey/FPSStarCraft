// The command view's own settings, kept apart from the game's main save so the two never fight over one key: which command bar is
// up (the slim belt or the classic word card) and how many times the view has been opened (the key hints show the first three times).
// The Options screen gets its "Command bar" row from here, made from code so page.html is not touched.

export const PREF = { bar: 'slim' as 'slim' | 'classic', opens: 0, /** hold an ability's key to aim, let go to cast */ hold: false, /** edge and arrow key pan speed from above, .6 to 1.6 */ pan: 1 };
const KEY = 'ore-top';
try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); if (o.bar === 'classic' || o.bar === 'slim') PREF.bar = o.bar; if (o.opens >= 0) PREF.opens = +o.opens | 0; PREF.hold = o.hold === true; if (o.pan >= .6 && o.pan <= 1.6) PREF.pan = +o.pan; } catch { /* no storage: defaults */ }
export function savePrefs() { try { localStorage.setItem(KEY, JSON.stringify(PREF)); } catch { /* private window */ } }

/** The bench switch: one key per part of the command view's new look, so each can be turned off for before and after pictures. */
export const SW: Record<string, number> = (() => { const g = globalThis as any; const s = g.__oreTop || (g.__oreTop = {}); for (const [k, v] of Object.entries({ belt: 1, mini: 1, groups: 1, plates: 1, rings: 1, aim: 1, chips: 1, hurt: 1, keys: 1, fit: 1 })) if (s[k] === undefined) s[k] = v; return s; })();

/** Adds the "Command bar" row to the Options screen, after the touch controls row. */
function optionsRow() {
  const at = document.getElementById('touchPick')?.closest('.row'); if (!at || document.getElementById('tdBarPick')) return;
  const row = document.createElement('div'); row.className = 'row';
  row.innerHTML = '<span class="lbl">Command bar</span><div class="diff" id="tdBarPick" role="group" aria-label="Command bar"><button type="button">Slim<small>Pictures and keys, one row</small></button><button type="button">Classic<small>Big buttons with words</small></button></div>';
  at.after(row);
  const bs = [...row.querySelectorAll('button')], show = () => bs.forEach((b, i) => { const on = (i === 0) === (PREF.bar === 'slim'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  bs.forEach((b, i) => b.addEventListener('click', () => { PREF.bar = i === 0 ? 'slim' : 'classic'; savePrefs(); show(); }));
  show();
  // Hold to aim: off by default
  const r2 = document.createElement('div'); r2.className = 'row';
  r2.innerHTML = '<span class="lbl">Aim abilities</span><div class="diff" id="tdHoldPick" role="group" aria-label="Aim abilities"><button type="button">Press, then click<small>The key picks it, a click casts</small></button><button type="button">Hold the key<small>Let go to cast at the cursor</small></button></div>';
  row.after(r2);
  const hs = [...r2.querySelectorAll('button')], show2 = () => hs.forEach((b, i) => { const on = (i === 1) === PREF.hold; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  hs.forEach((b, i) => b.addEventListener('click', () => { PREF.hold = i === 1; savePrefs(); show2(); }));
  show2();
  // the pan speed from above
  const pr = document.createElement('div'); pr.className = 'row'; pr.innerHTML = '<span class="lbl">Pan speed from above</span><input type="range" id="tdPan" min="0.6" max="1.6" step="0.1" aria-label="Pan speed from above">';
  r2.after(pr); const inp = pr.querySelector('input')!; inp.value = String(PREF.pan); inp.addEventListener('input', () => { PREF.pan = Math.max(.6, Math.min(1.6, +inp.value || 1)); savePrefs(); });
}
/** Adds the belt's key layout to the Options "Card keys" row (main.ts reads that row's buttons in order: By name, Grid, Belt). It runs as
 *  this module loads, which is before main.ts looks for the buttons. */
function layoutButton() {
  const row = document.getElementById('keyLayout'); if (!row || row.querySelector('.td-belt-keys')) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'td-belt-keys'; b.innerHTML = 'Belt<small>Abilities on Q W E R T · Quartermaster O</small>'; row.append(b);
}
function boot() { optionsRow(); layoutButton(); }
// The page's script sits at the end of the body, so the Options row is already there while the page is still loading.
if (typeof document !== 'undefined' && typeof document.getElementById === 'function') { layoutButton(); if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot(); }

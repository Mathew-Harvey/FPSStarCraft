// The menu's Rack screen and the "bringing" strip (the rules are src/loot/rack.ts and play.ts; the cards come from show.ts). Between matches the
// player looks over every place on the rack, marks up to two guns to bring into the next skirmish, story job or co-op match (pickBring), and
// scraps guns for nothing (there is no ore outside a match). Online, the server keeps its own copy (server/racks.ts): the screen can show that
// copy too, and marking guns on it asks the server. Page only: nothing here runs in a match, on the server or in a headless run.
import { pickBring, scrap, bringFor, sideOfCode, RACK, ACHIEVEMENTS, FOUND_KEYS, type Rack, type RackItem, type Result } from './rack';
import { GRADES, codeParts, gradeIndex } from './items';
import { rackCard, rackDetail } from './show';
import { itemOf, familyWord } from './play';

/** Where the screen reads and writes a rack: this machine's (through RackSave) or the server's (asked over the wire). */
export interface RackSource {
  /** 'local' or 'server'. */ id: 'local' | 'server';
  /** The words on the source switch. */ name: string;
  rack(): Rack | null;
  /** Applies a change; false when refused (the reason goes in `why`). The server's copy only takes bring. */
  change(fn: (r: Rack) => Result): { ok: boolean; why?: string };
  canScrap: boolean;
  /** A line about where this copy lives (saved, memory only, read-only). */ note(): string;
}
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const gi = (code: number) => Math.max(0, gradeIndex(codeParts(code).grade));

/** side: which part of the rack is shown (0 Ironhold guns, 1 Veyl Tunings, 2 Gloam Grafts): each side has its own places and its own two marks. */
interface ScreenState { sel: number; arm: string; note: string; src: 'local' | 'server'; side: number }
const S: ScreenState = { sel: 0, arm: '', note: '', src: 'local', side: 0 };
/** The three parts of the rack: the side's name and what it keeps. */
export const RACK_SIDES = [{ name: 'Ironhold', what: 'guns' }, { name: 'Veyl', what: 'Tunings' }, { name: 'Gloam', what: 'Grafts' }];
/** Shows one side's part of the Rack screen (the menu turns it to the side picked for a skirmish). */
export const rackSide = (side: number) => { if (side >= 0 && side < RACK.sides && side !== S.side) { S.side = side; S.sel = 0; S.arm = ''; S.note = ''; } };

/** What a rack brings, in order: for one side (what a match of that side brings), or every mark. */
export const bringing = (r: Rack | null, side?: number): RackItem[] => !r ? [] : side === undefined ? r.bring.map(id => r.items.find(x => x.id === id)).filter((x): x is RackItem => !!x) : bringFor(r, side);

/** The small strip that says what comes with the player: on the skirmish card, the campaign brief and the lobby. `why` replaces the usual
 *  line under it (a ranked lobby, or a versus lobby with Brought guns off). */
export function bringStrip(r: Rack | null, why = '', side?: number): string {
  const list = bringing(r, side), cells = list.map(it => { const G = GRADES[gi(it.code)], item = itemOf(it.code); return `<span class="bs-g" style="--gc:${G.color}"><i></i><b>${esc(item.grade === 'oneoff' ? item.name : familyWord(item.family))}</b><small>${esc(G.name)}</small></span>`; }).join('');
  const off = !!why;
  return `<div class="bstrip${off ? ' off' : ''}"><span class="bs-h">Bringing</span>${list.length ? cells : '<span class="bs-none">nothing</span>'}`
    + `<span class="bs-w">${esc(why || (list.length ? `In at your first barracks, keys 2${list.length > 1 ? ' and 3' : ''}. Never lost.` : (side === undefined ? 'Mark two a side on the Rack tab.' : `Mark two ${RACK_SIDES[side].what} on the Rack tab.`)))}</span></div>`;
}

/** Draws the Rack screen into `host`. `sources` are the copies there are (this machine's always; the server's when connected). */
export function drawRack(host: HTMLElement, sources: RackSource[]) {
  if (!sources.some(s => s.id === S.src)) S.src = 'local';
  const src = sources.find(s => s.id === S.src) || sources[0]; if (!src) { host.innerHTML = ''; return; }
  const r = src.rack(), items = r ? r.items.filter(i => sideOfCode(i.code) === S.side) : [], bring = r ? bringFor(r, S.side).map(i => i.id) : [], SD = RACK_SIDES[S.side];
  S.sel = Math.max(0, Math.min(RACK.cap - 1, S.sel));
  const sel = items[S.sel], on = !!sel && bring.includes(sel.id);
  let grid = ''; for (let i = 0; i < RACK.cap; i++) { const it = items[i]; grid += rackCard(it?.code || 0, i, i === S.sel, it && bring.includes(it.id) ? `Bringing ${bring.indexOf(it.id) + 1}` : '', i === 0 && !items.length ? 'Empty' : ''); }
  const btns = sel ? `<div class="rk-b"><button type="button" class="go sm${on ? ' alt' : ''}" data-a="bring">${on ? 'Leave it behind' : bring.length >= RACK.bring ? `Bring it (instead of ${esc(itemOf(items.find(x => x.id === bring[bring.length - 1])!.code).name)})` : 'Bring it'}</button>`
    + (src.canScrap ? `<button type="button" class="mini-btn${S.arm === sel.id ? ' arm' : ''}" data-a="scrap">${S.arm === sel.id ? 'Press again: scrap it for nothing' : 'Scrap'}</button>` : '') + (RACK_TRY.fn ? `<button type="button" class="mini-btn" data-a="try" title="Opens the practice range with this one in your hands. Nothing you do there changes the rack.">Try it</button>` : '') + `</div>` : '';
  const c = r?.counts, found = c ? FOUND_KEYS.map((k, i) => `<i style="--gc:${GRADES[i].color}" title="${GRADES[i].name}">${c[k] || 0}</i>`).join('') : '';
  const got = r ? ACHIEVEMENTS.filter(a => r.ach.includes(a.id)) : [];
  const sides = `<div class="diff rk-side" role="group" aria-label="Which side">${RACK_SIDES.map((x, i) => `<button type="button" data-side="${i}" class="${i === S.side ? 'on' : ''}">${esc(x.name)} <small>${r ? r.items.filter(it => sideOfCode(it.code) === i).length : 0}</small></button>`).join('')}</div>`;
  const tabs = sources.length > 1 ? `<div class="diff rk-src" role="group" aria-label="Which rack">${sources.map(s => `<button type="button" data-src="${s.id}" class="${s.id === src.id ? 'on' : ''}">${esc(s.name)}</button>`).join('')}</div>` : '';
  host.innerHTML = `<div class="lootrack rackscr">`
    + `<div class="rh"><b class="d">The Rack</b><span class="c">${esc(SD.name)} ${esc(SD.what)}: ${items.length} / ${RACK.cap} racked · ${bring.length} of ${RACK.bring} marked to bring</span>${sides}${tabs}</div>`
    + `<div class="rbody"><div class="rl">${bringStrip(r, '', S.side)}<div class="rs c">On the rack</div><div class="rgrid">${grid}</div>`
    + `<div class="rk-c">${c ? `<span>Kills by hand <b>${c.kills}</b></span><span>Weak point kills <b>${c.weakKills}</b></span><span>Racked, all sides <b>${c.racked}</b></span><span>Matches <b>${c.matches}</b></span><span class="rk-f">Found by grade ${found}</span>` : ''}</div>`
    + (got.length ? `<div class="rk-a">${got.map(a => `<span title="${esc(a.text)}">${esc(a.name)}</span>`).join('')}</div>` : '')
    + `</div>${rackDetail(sel?.code || 0, btns)}</div>`
    + `<div class="rf"><span class="hint2" style="margin-left:0">Each side has its own ${RACK.cap} places and its own two marks: the two marked for the side you play come into skirmish, story jobs and co-op when your first barracks stands. They stay on the rack whatever happens. Ranked brings none.</span></div>`
    + (S.note ? `<div class="rn c">${esc(S.note)}</div>` : '') + (src.note() ? `<div class="rw c">${esc(src.note())}</div>` : '') + `</div>`;
}
/** A click on the Rack screen. Returns true when it changed something (redraw). */
/** The Rack's Try it button: set by the page (src/main.ts) to open the practice range (src/range.ts) with the picked gun in hand. */
export const RACK_TRY: { fn?: (code: number) => void } = {};
export function rackClick(t: HTMLElement, sources: RackSource[]): boolean {
  const src = sources.find(s => s.id === S.src) || sources[0]; if (!src) return false;
  const b = t.closest('[data-i],[data-a],[data-src],[data-side]') as HTMLElement | null; if (!b) return false;
  if (b.dataset.side !== undefined) { rackSide(+b.dataset.side); return true; }
  if (b.dataset.src) { S.src = b.dataset.src as 'local' | 'server'; S.arm = ''; S.note = ''; return true; }
  if (b.dataset.i !== undefined) { S.sel = +b.dataset.i; S.arm = ''; S.note = ''; return true; }
  const r = src.rack(), sel = r?.items.filter(i => sideOfCode(i.code) === S.side)[S.sel]; if (!r || !sel) return false;
  if (b.dataset.a === 'bring') {
    const mine = bringFor(r, S.side).map(i => i.id), on = mine.includes(sel.id), ids = on ? mine.filter(x => x !== sel.id) : [...mine.slice(0, RACK.bring - 1), sel.id];
    const res = src.change(x => pickBring(x, ids, Date.now(), S.side)); S.note = res.ok ? (on ? `The ${itemOf(sel.code).name} stays behind.` : `Bringing the ${itemOf(sel.code).name}.`) : res.why || 'Refused.';
    return true;
  }
  if (b.dataset.a === 'try') { RACK_TRY.fn?.(sel.code); return false; }
  if (b.dataset.a === 'scrap' && src.canScrap) {
    if (S.arm !== sel.id) { S.arm = sel.id; S.note = 'Scrapped between matches a gun pays nothing. Press again to scrap it.'; return true; }
    S.arm = ''; const res = src.change(x => scrap(x, sel.id, Date.now())); S.note = res.ok ? `Scrapped the ${itemOf(sel.code).name}.` : res.why || 'Refused.'; return true;
  }
  return false;
}
/** Which copy the screen is showing. */
export const rackShown = () => S.src;

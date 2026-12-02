// The belt: the command view's one slim bar along the bottom, in place of the word card and the picked panel. From left to right: what
// is picked (a face and bars, a row of small faces, or a building and its queue), the orders as pictures with their keys, the abilities
// with a clock wipe while they recharge, the train and build buttons with their price, and the big round "Jump in" button. Words come
// up in a card above the belt when the cursor is on a slot (Alt shows every slot's name). The old panel and card stay behind the
// "Command bar: Classic" setting.
//
// The belt reuses the HUD's own #cpan and #ccard elements (moved into the bar while it is up) and keeps every button's data-cb id, so
// clicks, touch and the controller find the same buttons as before. HTML is only rebuilt when what the bar shows changes (ids, greyed,
// lit, whole seconds of a wait); bars and wipes that move every frame are set on the elements directly.
import type { Game } from '../game';
import type { Hud } from '../hud';
import { UNIT, BLD, FACTION, Kind, Unit, Building, isWorker } from '../data';
import { keyName, type Btn } from '../card';
import { abilityOf } from '../core/ability';
import { ck } from '../keys';
import { icon, aimMark, hasPic, ORDER_PIC } from './icons';
import { PREF, SW, savePrefs } from './prefs';
import { addStyle } from './style';
import { groupsRow } from './groups';
import { statusWords } from '../hud';

/** The HUD's own helpers, which are private to it: the belt writes through them so the HUD's change cache stays right. */
export interface HudIn { set(id: string, v: string, html?: boolean): void; vis(id: string, on: boolean): void; $(id: string): HTMLElement; root: HTMLElement; portraits: Record<string, string>; icons: Record<string, HTMLCanvasElement>; W: number; H: number; scale: number; saturation(g: Game, b: Building): { n: number; want: number; most: number; cls: string; word: string } }
export const hin = (h: Hud) => h as unknown as HudIn;

interface Live { el: HTMLElement; id: string }
interface State {
  bar: HTMLElement; tip: HTMLElement; help: HTMLElement; groups: HTMLElement; aim: HTMLElement; mnote: HTMLElement | null;
  placed: boolean; cardKey: string; pickKey: string; rects: { id: string; x0: number; y0: number; x1: number; y1: number }[]; rectKey: string; dirty: boolean;
  wipes: Live[]; pick: { hp?: HTMLElement; hpT?: HTMLElement; en?: HTMLElement; st?: HTMLElement; pps?: [HTMLElement, Unit][]; q0?: HTMLElement }; last: number; cdWas: Map<string, number>; blink: Map<string, number>; slimWas: boolean; roundWas: boolean; altWas: boolean; topWas: boolean; hurtWas: boolean; openAt: number; openG: number; ordered: boolean;
  home: { cpan: [Node, Node | null, string]; ccard: [Node, Node | null, string]; keys: [Node, Node | null, string] } | null;
}
const ST = new WeakMap<Hud, State>();
/** How long the key hints stay up on their own, the first three times the view is opened (seconds). */
const HINT_T = 8;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const bldPic = new Map<string, string>();
/** A building's picture: its map picture from above (the HUD has one per kind), as an image address kept once made. */
function bpic(h: HudIn, kind: string) { let s = bldPic.get(kind); if (s === undefined) { const cv = h.icons['b:' + kind]; s = cv ? cv.toDataURL('image/png') : ''; if (s) bldPic.set(kind, s); } return s; }

function state(hud: Hud): State {
  let s = ST.get(hud); if (s) return s; addStyle();
  const h = hin(hud), ui = h.$('cmdUI'), mk = (cls: string, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; return e; };
  const bar = mk('td-belt'); bar.hidden = true;
  const groups = mk('td-groups'), tip = mk('td-tip'), help = mk('td-help', '?'), aim = mk('td-aim'); tip.hidden = true; aim.hidden = true; tip.id = 'tdTip'; aim.id = 'tdAim'; help.dataset.cb = 'td:help';
  // last, so every button inside wins a click: a click on the bar between buttons lands on the bar, not on the ground under it
  const hit = mk('td-hit'); hit.dataset.cb = 'td:bar';
  bar.append(groups, tip, aim, help, hit);
  ui.insertBefore(bar, h.$('ccur'));
  s = { bar, tip, help, groups, aim, mnote: null, placed: false, cardKey: '', pickKey: '', rects: [], rectKey: '', dirty: true, wipes: [], pick: {}, last: 0, cdWas: new Map(), blink: new Map(), slimWas: false, roundWas: false, altWas: false, topWas: false, hurtWas: false, openAt: 0, openG: 0, ordered: false, home: null };
  ST.set(hud, s); return s;
}
/** Moves the HUD's picked panel, card and key row into the belt (and gives them the belt's classes), or puts them back as they were. */
function place(h: HudIn, s: State, slim: boolean) {
  if (slim === s.placed) return; s.placed = slim;
  const cpan = h.$('cpan'), ccard = h.$('ccard'), keys = h.$('ckeysBar');
  if (slim) {
    s.home = { cpan: [cpan.parentNode!, cpan.nextSibling, cpan.className], ccard: [ccard.parentNode!, ccard.nextSibling, ccard.className], keys: [keys.parentNode!, keys.nextSibling, keys.className] };
    cpan.className = 'td-pick'; ccard.className = 'td-card'; keys.className = 'td-keys';
    s.bar.insertBefore(ccard, s.groups); s.bar.insertBefore(cpan, ccard); s.bar.insertBefore(keys, s.groups);
  } else if (s.home) {
    for (const [e, [par, next, cls]] of [[cpan, s.home.cpan], [ccard, s.home.ccard], [keys, s.home.keys]] as [HTMLElement, [Node, Node | null, string]][]) { e.className = cls; par.insertBefore(e, next && next.parentNode === par ? next : null); }
  }
  // what the HUD remembered writing into them belongs to the other layout now
  const c = (h as any).cache as Map<string, string>; for (const id of ['cpan', 'ccard', 'ckeysBar']) { c.delete(id); c.delete('h:' + id); }
  s.cardKey = s.pickKey = ''; s.dirty = true;
}

const isMake = (id: string) => /^(tr|up|bd|ba):/.test(id);
/** The price written in a button's words ("60 ore · 50 Flux"), as numbers for the cost chip. */
const priceIn = (sub: string): [number, number] | null => { const m = /(\d+) ore(?: · (\d+) Flux)?/.exec(sub); return m ? [+m[1], +(m[2] || 0)] : null; };
const short = (label: string) => label.replace(/ \(.*\)$/, '');

function slot(h: HudIn, C: Game['cmd'], b: Btn, i: number, s: State, now: number): string {
  const ab = b.id.startsWith('ab:'), make = isMake(b.id), cls = ['cb', ab ? 'td-a' : make ? 'td-m' : 'td-o'];
  if (b.off) cls.push('off'); if (b.on) cls.push('on'); if (i === C.padFocus) cls.push('pf'); if ((s.blink.get(b.id) || 0) > now) cls.push('blink');
  let pic = '';
  if (ab) { const [, kind, key] = b.id.split(':'), a = abilityOf(kind, key);
    pic = hasPic(key) ? `<img src="${icon(key)}" alt="">` : `<img class="pt" src="${h.portraits[kind] || ''}" alt=""><img class="mk" src="${aimMark((a?.target || 'self') as any)}" alt="">`; }
  else if (b.id.startsWith('tr:')) pic = `<img class="pt" src="${h.portraits[b.icon || ''] || ''}" alt="">`;
  else if (b.id.startsWith('bd:')) { const p = bpic(h, b.icon || ''); pic = p ? `<img src="${p}" alt="">` : `<img src="${icon('build')}" alt="">`; }
  else { const p = icon(ORDER_PIC(b.id)); pic = p ? `<img src="${p}" alt="">` : `<b class="td-w">${esc(short(b.label))}</b>`; }
  let extra = '';
  if (ab && (b.cd || 0) > 0) extra += `<u class="cd"></u><s class="cdn">${Math.ceil(b.cd!)}</s>`;
  if (ab && (b.of || 0) > 1) extra += `<em class="n">${b.ready || 0}/${b.of}</em>`;
  if (make) { const p = priceIn(b.sub); if (p) extra += `<em class="c">${p[0] ? `<b>${p[0]}</b>` : ''}${p[1] ? `<i>${p[1]}</i>` : ''}</em>`; }
  return `<div class="${cls.join(' ')}" data-cb="${b.id}">${pic}${extra}<span class="k">${keyName(b.key)}</span><i class="nm">${esc(short(b.label))}</i><span class="td-sr">${esc(b.label)}: ${esc(b.off || b.sub)}</span></div>`;
}

/** Whether any picked body is in a fight now: hit in the last moments, or shooting at something. */
function fighting(g: Game) { for (const u of g.cmd.sel) if (g.time - u.lastHit < 2.5 || (u.target && (u.target as any).alive && (u.target as any).team !== u.team)) return true; return false; }

function card(h: HudIn, g: Game, s: State, now: number) {
  const C = g.cmd, cards = C.card, fight = fighting(g);
  // A wait that has just run out blinks the slot white once.
  for (const b of cards) { if (!b.id.startsWith('ab:')) continue; const was = s.cdWas.get(b.id) || 0, cd = b.cd || 0; if (was > 0 && cd <= 0) s.blink.set(b.id, now + .45); s.cdWas.set(b.id, cd); }
  const key = cards.map((b, i) => `${b.id}|${b.key}|${b.off ? 1 : 0}${b.on ? 1 : 0}${i === C.padFocus ? 1 : 0}|${b.cd ? Math.ceil(b.cd) : 0}|${b.ready ?? ''}/${b.of ?? ''}|${(s.blink.get(b.id) || 0) > now ? 1 : 0}`).join(';') + (fight ? '#f' : '') + '#' + (cards.length ? '' : ck('fp'));
  if (key === s.cardKey) return; s.cardKey = key; s.dirty = true;
  const idx = new Map(cards.map((b, i) => [b, i])), orders = cards.filter(b => !b.id.startsWith('ab:') && !isMake(b.id) && b.id !== 'jump');
  const abs = cards.filter(b => b.id.startsWith('ab:')), makes = cards.filter(b => isMake(b.id)), jump = cards.find(b => b.id === 'jump');
  const grp = (list: Btn[]) => list.length ? `<div class="td-grp">${list.map(b => slot(h, C, b, idx.get(b)!, s, now)).join('')}</div>` : '';
  const parts = [grp(makes), grp(orders), grp(abs)].filter(Boolean);
  const round = jump ? `<div class="cb td-jump${fight ? ' fight' : ''}${idx.get(jump) === C.padFocus ? ' pf' : ''}" data-cb="jump"><span class="k">${keyName(jump.key)}</span><b>Jump<br>in</b><span class="td-sr">Jump in: ${esc(jump.sub)}</span></div>`
    : `<div class="cb td-jump" data-cb="td:fp"><span class="k">${keyName(ck('fp'))}</span><b>Back<br>in</b><span class="td-sr">Back in: back to your own body</span></div>`;
  h.set('ccard', parts.join('<div class="td-sep"></div>') + `<div class="td-jumpw">${round}<p class="td-lead">Lead in person: stronger crew</p></div>`, true);
  s.wipes = [...h.$('ccard').querySelectorAll<HTMLElement>('.cd')].map(el => ({ el, id: (el.parentElement as HTMLElement).dataset.cb || '' }));
}

const lo = (f: number) => f < .35 ? ' lo' : '';
function pick(h: HudIn, g: Game, s: State) {
  const C = g.cmd; let key = '', html = '', cls = 'td-pick';
  if (C.selB) {
    const b = C.selB, q = b.queue, sells = b.built && g.sells(b) && b.kind !== 'mothercap';
    key = `b:${b.id}:${b.built}:${sells ? q.map(e => e.kind).join() : ''}:${b.kind === 'mothercap' ? (b.buds || 0) + '/' + q.length : ''}`; cls += ' bld';
    if (key !== s.pickKey) {
      html = `<div class="td-face"><img src="${bpic(h, b.kind)}" alt=""></div><div class="td-info"><b class="td-nm">${BLD[b.kind].name}</b><div class="td-hp"><i></i><span></span></div></div>`;
      if (sells) html += `<div class="queue">${[0, 1, 2, 3, 4].map(i => { const e = q[i]; return e ? `<div class="qs" data-cb="q:${i}"><img src="${h.portraits[e.kind] || ''}" alt=""><span>${UNIT[e.kind].name}</span>${i === 0 ? '<em></em>' : ''}</div>` : '<div class="qs none"></div>'; }).join('')}</div>`;
      else if (b.kind === 'mothercap') html += `<p class="td-st">${b.buds || 0} Bud${b.buds === 1 ? '' : 's'} ripe${q.length ? ` · ${q.length} hatching` : ''}</p>`;
    }
  } else if (C.sel.size === 1) {
    const u = [...C.sel][0]; key = `u:${u.id}:${u.maxEnergy ? 1 : 0}`;
    if (key !== s.pickKey) html = `<div class="td-face"><img src="${h.portraits[u.kind] || ''}" alt=""></div><div class="td-info"><b class="td-nm">${UNIT[u.kind].name}</b><div class="td-hp"><i></i><span></span></div>${u.maxEnergy ? '<div class="td-en"><i></i></div>' : ''}<em class="td-st"></em></div>`;
  } else if (C.sel.size) {
    const us = [...C.sel].sort((a, b) => (isWorker(a.kind) ? 1 : 0) - (isWorker(b.kind) ? 1 : 0) || a.kind.localeCompare(b.kind) || a.id - b.id), many = us.length > 12, show = many ? us.slice(0, 11) : us;
    key = 'm:' + show.map(u => u.id).join() + ':' + us.length;
    if (key !== s.pickKey) html = `<div class="td-many">${show.map(u => `<div class="td-pp" data-cb="td:p:${u.id}"><img src="${h.portraits[u.kind] || ''}" alt=""><i><b></b></i></div>`).join('')}${many ? `<div class="td-more">+${us.length - 11}</div>` : ''}</div>`;
  } else {
    const bases = g.ownB(FACTION[g.myTeam].hq, true, g.myTeam).map(b => h.saturation(g, b));
    key = 'n:' + bases.map(b => `${b.n}/${b.want}/${b.cls}/${b.word}`).join();
    if (key !== s.pickKey) html = `<div class="td-none"><b class="td-nm">${bases.length ? 'Your bases' : 'No base'}</b>${bases.slice(0, 3).map((b, i) => `<span class="sat ${b.cls}">Base ${i + 1}: ${b.n}/${b.want} workers · ${b.word}</span>`).join('')}</div>`;
  }
  if (key !== s.pickKey) {
    s.pickKey = key; s.dirty = true; const el = h.$('cpan'); h.set('cpan', html, true); if (el.className !== cls) el.className = cls;
    const q = <T extends Element>(sel: string) => el.querySelector<HTMLElement>(sel) as unknown as T | undefined;
    s.pick = { hp: q('.td-hp i'), hpT: q('.td-hp span'), en: q('.td-en i'), st: q('.td-st'), q0: q('.qs em') };
    if (C.sel.size > 1) { const byId = new Map([...C.sel].map(u => [u.id, u])); s.pick.pps = [...el.querySelectorAll<HTMLElement>('.td-pp')].map(e => [e.querySelector('b') as HTMLElement, byId.get(+(e.dataset.cb || '').slice(5))!]).filter(p => p[1]) as [HTMLElement, Unit][]; }
  }
  // what moves every frame
  const P = s.pick, w = (e: HTMLElement | undefined, f: number) => { if (!e) return; const v = (Math.max(0, Math.min(1, f)) * 100).toFixed(1) + '%'; if (e.style.width !== v) e.style.width = v; const c = lo(f).trim(); if (e.className !== c) e.className = c; };
  const txt = (e: HTMLElement | undefined, t: string) => { if (e && e.textContent !== t) e.textContent = t; };
  if (C.selB) { const b = C.selB; w(P.hp, b.hp / b.maxHp); txt(P.hpT, b.built ? `${Math.ceil(b.hp)} / ${b.maxHp}` : `Going up · ${Math.floor(b.progress * 100)}%`);
    const e = b.queue[0]; if (P.q0 && e) { const v = `${Math.floor((1 - e.t / UNIT[e.kind].time) * 360)}deg`; if (P.q0.style.getPropertyValue('--p') !== v) P.q0.style.setProperty('--p', v); } }
  else if (C.sel.size === 1) { const u = [...C.sel][0], sh = u.maxShield ? ` +${Math.ceil(u.shield)}` : ''; w(P.hp, u.hp / u.maxHp); txt(P.hpT, `${Math.ceil(u.hp)} / ${u.maxHp}${sh}`); if (u.maxEnergy) w(P.en, (u.energy || 0) / u.maxEnergy);
    const sw = statusWords(u); if (P.st) { txt(P.st, sw ? sw[0] : isWorker(u.kind) ? (u.carrying > 0 ? `Carrying ${Math.floor(u.carrying)} ore` : '') : ''); const c = 'td-st' + (sw ? ' ' + sw[1] : ''); if (P.st.className !== c) P.st.className = c; } }
  else if (P.pps) for (const [e, u] of P.pps) w(e, u.alive ? u.hp / u.maxHp : 0);
}

/** The words for the slot under the cursor. */
function tipFor(g: Game, id: string): string {
  const C = g.cmd, kb = (k: string) => k ? `<span class="k">${keyName(k)}</span>` : '';
  if (id === 'td:fp') return `<h5>Back in${kb(ck('fp'))}</h5><p>Back to your own body.</p><p>Crew near you fight better.</p>`;
  if (id === 'td:bar' || id === 'td:help') return '';
  if (id.startsWith('q:')) { const b = C.selB, e = b?.queue[+id.slice(2)]; return e ? `<h5>${UNIT[e.kind].name}</h5><p>${+id.slice(2) === 0 ? 'Training now.' : 'Waiting its turn.'}</p><p>Click: take it off. The price comes back.</p>` : ''; }
  if (id.startsWith('td:p:')) { const u = [...C.sel].find(x => x.id === +id.slice(5)); return u ? `<h5>${UNIT[u.kind].name}</h5><p>${Math.ceil(u.hp)} of ${u.maxHp} health.</p><p>Click: pick just this one. Ctrl: all of this kind.</p>` : ''; }
  if (id.startsWith('td:g:')) { const i = +id.slice(5), G = C.groups[i], n = (i + 1) % 10, us = G.us.filter(u => C.mine(u)); return `<h5>Group ${n}${kb('Digit' + n)}</h5><p>${us.length ? us.length + (us.length === 1 ? ' body' : ' bodies') : G.b ? BLD[G.b.kind].name : 'Empty'}.</p><p>Click: pick them. Twice: look there.</p>`; }
  const b = C.card.find(x => x.id === id); if (!b) return '';
  const p = priceIn(b.sub), rest = p ? b.sub.replace(/^[^·]*ore(?: · \d+ Flux)?( · )?/, '') : b.sub;
  return `<h5>${esc(b.label)}${kb(b.key)}</h5>` + (p ? `<p class="cost">${p[0]} ore${p[1] ? ` · ${p[1]} Flux` : ''}</p>` : '') + (rest ? `<p>${esc(rest)}</p>` : '') + (id === 'jump' ? '<p>Crew near you fight better.</p>' : '') + (b.off ? `<p class="why">${esc(b.off)}</p>` : '');
}

/** The key hints: a short list, shown the first few times the view is opened, then folded into the "?" chip. */
function keysHtml(g: Game) {
  const k = (code: string, what: string) => `<span><span class="k">${keyName(code)}</span>${what}</span>`;
  return [k('Wheel', 'Zoom, all the way in to jump'), k('Mouse2', 'Go, fight, mine, build'), k('ShiftLeft', '+ right click: then that'), k('ControlLeft', '+ number: keep a group'),
    k('Mouse1', 'Hold to slide'), k(ck('map'), 'Map'), !g.story ? k(ck('scout'), 'Scout') : '', k(ck('fp'), 'Back to your body'), k('AltLeft', 'Hold: names'), k('Slash', 'Hold: these keys')].filter(Boolean).join('');
}
function aimHtml(C: Game['cmd']) {
  const a = C.aim; if (!a) return '';
  if (a.k === 'stake') return `<b>Click</b> stake out the ${BLD[a.b].name} · <b>R</b> turn · <b>Right click</b> stop`;
  const what = a.k === 'move' ? 'where to go' : a.k === 'attack' ? 'a foe, or ground to fight on the way' : a.k === 'patrol' ? 'the far end' : a.k === 'gather' ? 'a seam' : a.k === 'board' ? 'a carrier' : a.k === 'ab' ? `where to use ${a.name}` : 'the rally point';
  return `<b>Click</b> ${what} · <b>Shift</b> more · <b>Right click</b> stop`;
}

/** Measures where every clickable thing on the belt is, in HUD pixels, so the hover card can find it without asking the page each frame. */
function measure(h: HudIn, s: State) {
  const R = h.root.getBoundingClientRect(), k = h.scale || 1;
  s.rects = [...s.bar.querySelectorAll<HTMLElement>('[data-cb]')].map(e => { const r = e.getBoundingClientRect(); return { id: e.dataset.cb || '', x0: (r.left - R.left) / k, y0: (r.top - R.top) / k, x1: (r.right - R.left) / k, y1: (r.bottom - R.top) / k }; }).filter(r => r.x1 > r.x0);
  s.dirty = false;
}

/** Whether a spot (HUD pixels) is on the belt, from the rectangles measured when it last changed. */
export function onBelt(hud: Hud, x: number, y: number) { const s = ST.get(hud); if (!s || s.bar.hidden) return false; for (const r of s.rects) if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) return true; return false; }

/** The belt, called by the HUD's command view each frame. Returns true when it drew the bar, so the HUD skips the old panel and card. */
/** The body left behind is being hurt: hit in the last second, or under 30% health. From above this replaces the first-person red haze. */
export function meHurt(g: Game) { const me = g.me; return !!me && me.alive && (g.time - me.lastHit < 1 || me.hp / me.maxHp < .3); }

export function belt(hud: Hud, g: Game): boolean {
  const h = hin(hud), C = g.cmd, s = state(hud), now = performance.now() / 1000;
  // from above the first-person hurt haze is off (style.ts), and the round button's rim pulses red instead
  const top = !!SW.hurt; if (top !== s.topWas) { s.topWas = top; h.root.classList.toggle('td-top', top); }
  const hurt = top && meHurt(g); if (hurt !== s.hurtWas) { s.hurtWas = hurt; s.bar.classList.toggle('td-hurt', hurt); }
  const slim = PREF.bar === 'slim' && !!SW.belt && !C.map && !C.caster, round = slim && !!SW.mini;
  if (slim !== s.slimWas) { s.slimWas = slim; h.root.classList.toggle('td-slim', slim); }
  if (round !== s.roundWas) { s.roundWas = round; h.root.classList.toggle('td-round', round); }
  place(h, s, slim);
  if (!slim) { if (!s.bar.hidden) s.bar.hidden = true; return false; }
  if (s.bar.hidden) s.bar.hidden = false;
  // a fresh opening of the view counts toward the hints shown unasked
  if (now - s.last > .6) { PREF.opens++; savePrefs(); s.openAt = now; s.openG = g.time; s.ordered = false; } s.last = now;
  if (g.rmb || g.pressed.has('Mouse2') || C.aim) s.ordered = true;
  h.vis('cnote', false); h.vis('caim', false); h.vis('cpan', true); h.vis('ccard', true);
  pick(h, g, s); card(h, g, s, now);
  if (SW.groups) { if (groupsRow(h, g, s.groups)) s.dirty = true; } else if (s.groups.firstChild) { s.groups.innerHTML = ''; s.dirty = true; }
  const K = g.keys, alt = K.has('AltLeft') || K.has('AltRight'); if (alt !== s.altWas) { s.altWas = alt; s.bar.classList.toggle('td-alt', alt); }
  // the clock wipes
  if (s.wipes.length) for (const w of s.wipes) { const b = C.card.find(x => x.id === w.id), a = b && abilityOf(b.id.split(':')[1], b.id.split(':')[2]), max = b?.cdMax || a?.cd || 1, f = b && b.cd ? Math.max(0, Math.min(1, b.cd / max)) : 0, v = (f * 360).toFixed(0) + 'deg'; if (w.el.style.getPropertyValue('--p') !== v) w.el.style.setProperty('--p', v); }
  const rk = `${h.W}|${h.H}|${h.scale}`; if (s.dirty || rk !== s.rectKey) { s.rectKey = rk; measure(h, s); }
  // what the cursor is on
  let on = ''; for (const r of s.rects) if (C.cx >= r.x0 && C.cx <= r.x1 && C.cy >= r.y0 && C.cy <= r.y1) { on = r.id; if (r.id !== 'td:bar') break; }
  const tip = on ? tipFor(g, on) : '';
  h.set('tdTip', tip, true); s.tip.hidden = !tip;
  if (tip) { const r = s.rects.find(x => x.id === on)!, br = s.bar.getBoundingClientRect(), R = h.root.getBoundingClientRect(), k = h.scale || 1, left = (br.left - R.left) / k, bw = br.width / k;
    const x = Math.max(-left + 8, Math.min(bw - 280, (r.x0 + r.x1) / 2 - left - 140)); const v = x.toFixed(0) + 'px'; if (s.tip.style.left !== v) s.tip.style.left = v; }
  // the key hints: the first three openings, or while "?" is pointed at or / is held
  // the first three openings show them for 8 s (of play or of the clock, whichever runs out first) or until the first order
  const fresh = PREF.opens <= 3 && (!SW.keys || (now - s.openAt < HINT_T && g.time - s.openG < HINT_T && !s.ordered));
  const hints = fresh || on === 'td:help' || K.has('Slash');
  h.set('ckeysBar', hints ? keysHtml(g) : '', true); h.vis('ckeysBar', hints && !tip && !C.aim);
  const ah = aimHtml(C); h.set('tdAim', ah, true); s.aim.hidden = !ah || !!tip;
  return true;
}

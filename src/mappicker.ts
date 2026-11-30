// The Maps screen of Skirmish: one tall card per skirmish map in place of the old row of map buttons (which stay in the page, hidden,
// so every id and test that clicks them still works). Picking a card plays that map's opening flight full screen behind the menu
// (src/flyover.ts); its last shot, the whole map turning slowly, stays behind the map card, which has the sizes, who starts where,
// the ore fields and Play. A map already watched goes straight to the last shot; Watch intro plays it again.
// The cards come from MAPS, so a map added later gets a card with nothing changed here. Each card shows assets/menu/map-<base>.webp
// when there is one (the build puts it in the CSS as --map<base>), and otherwise a picture of the map taken from the game itself.
import { MAPS, MAP, SIDE, FACTION, SIZES, baseOf, sizeOf, compass, homeXZ } from './data';
import { fly, strokesOf, drawStrokes, hookWideShot } from './flyover';
import { THEMES } from './theme';
import type { Game } from './game';

export interface PickerHost {
  game(): Game; fresh(): void; start(): void; pickMap(i: number): void; pickSize(s: number): void; mapI(): number;
  /** Which side the player picked (0 Ironhold, 1 Veyl, 2 Gloam): Ironhold holds the home end, anyone else the far end. */ sideI(): number;
  matchFacs(): number[]; artGate(facs: number[], later: () => void): boolean; audio(): void; low(): boolean;
  /** The canvas the game draws on, for taking a card's picture. */ canvas: HTMLCanvasElement;
}
/** The maps that get a card: every map that is not a story job's or a team map. */
export const skirmishMaps = () => MAPS.map((m, i) => ({ m, i })).filter(x => !x.m.set && !x.m.ring);
const SEEN = 'ore-intro-seen', PIC = 'ore-mappic-2-';
const seen = (): Record<string, 1> => { try { return JSON.parse(localStorage.getItem(SEEN) || '{}') || {}; } catch { return {}; } };
const markSeen = (code: number) => { try { const s = seen(); s[code % 100] = 1; localStorage.setItem(SEEN, JSON.stringify(s)); } catch { /* no storage */ } };
/** The hour a map's clock starts at, in words. */
const hourWord = (h: number) => h < 6.5 ? 'Before dawn' : h < 10.5 ? 'Morning' : h < 13.5 ? 'Noon' : h < 16.8 ? 'Afternoon' : h < 18.8 ? 'Evening' : h < 20.5 ? 'Dusk' : 'Night';
const css = (name: string) => { try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); } catch { return ''; } };

const CSS = `
#mpStrip{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:18px;margin:6px 0 16px;padding:4px 12px 10px 4px}
#mpStrip .mpc{position:relative;width:100%;aspect-ratio:16/10;padding:0;border:4px solid var(--ink);background:#1b1822 center/cover no-repeat;box-shadow:6px 6px 0 var(--ink);transform:skewX(-2deg);cursor:pointer;overflow:hidden;color:var(--paper);text-align:left;font:inherit;transition:transform .15s,box-shadow .15s}
#mpStrip .mpc:hover{transform:skewX(-2deg) translate(-2px,-3px);box-shadow:9px 9px 0 var(--ink)}
#mpStrip .mpc:focus-visible{outline:4px solid var(--teal);outline-offset:3px}
#mpStrip .mpc.on{box-shadow:6px 6px 0 var(--yel),0 0 0 3px var(--yel)}
#mpStrip .mpc canvas.nm{position:absolute;left:3%;bottom:30%;width:88%;height:34%;z-index:1}
#mpStrip .mpc::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(14,13,20,0) 35%,rgba(14,13,20,.55) 62%,rgba(14,13,20,.94) 100%);pointer-events:none}
#mpStrip .mpc .pl{position:absolute;z-index:1;left:14px;right:14px;bottom:36px;font-family:var(--cond);font-weight:700;font-size:clamp(12px,1vw,15px);line-height:1.15;letter-spacing:.1em;text-transform:uppercase;color:var(--paper);text-shadow:1px 1px 0 var(--ink)}
#mpStrip .mpc .fx{position:absolute;z-index:1;left:12px;right:12px;bottom:10px;display:flex;gap:6px;flex-wrap:wrap}
#mpStrip .mpc .fx span{font-family:var(--cond);font-weight:700;font-size:11px;line-height:1;letter-spacing:.14em;text-transform:uppercase;padding:4px 7px 3px;background:rgba(14,13,20,.8);border:2px solid var(--ink);color:var(--muted)}
#mpStrip .mpc .fx span b{color:var(--paper);font-weight:700}
#mpStrip .mpc .seen{position:absolute;z-index:1;top:8px;right:10px;font-family:var(--cond);font-weight:700;font-size:11px;letter-spacing:.2em;text-transform:uppercase;padding:2px 6px;background:var(--ink);color:var(--muted)}
/* The Skirmish screen with the cards as its main thing: who plays, compact, above them; sizes and variants under them; the team maps a
   quieter row below that. */
#pSkirm.mpL .fpan:first-of-type .diff button small{display:none}
#pSkirm.mpL .fpan:first-of-type .diff button{padding:5px 10px;font-size:14px}
#pSkirm.mpL .fpan:first-of-type{display:grid;grid-template-columns:minmax(0,.62fr) minmax(0,1.38fr);gap:8px 12px;align-items:stretch}
#pSkirm.mpL .fpan:first-of-type>h4,#pSkirm.mpL .fpan:first-of-type>#teams{grid-column:1/-1}
#pSkirm.mpL .fpan:first-of-type .slot{margin:0;padding-top:6px;padding-bottom:6px}
#pSkirm.mpL .fpan:first-of-type .slot-b{transform:scale(.72);transform-origin:center left}
#pSkirm.mpL .fpan:first-of-type .slot-w{font-size:20px}
#pSkirm.mpL .fpan:first-of-type .diff{display:flex!important;flex-wrap:wrap;gap:6px}
#pSkirm.mpL .mpTeam{margin:14px 0 4px;font-family:var(--cond);font-weight:700;font-size:12px;letter-spacing:.3em;text-transform:uppercase;color:var(--muted)}
#pSkirm.mpL #maps button{opacity:.82;font-size:13px;padding:5px 10px} #pSkirm.mpL #maps button small{font-size:10px}
#maps.mpRest{margin-top:0}
#mpCard{position:absolute;z-index:6;top:5vh;right:3vw;bottom:5vh;width:min(420px,34vw);display:flex;flex-direction:column;gap:12px;padding:20px 22px 18px;background:rgba(21,19,28,.94);border:5px solid var(--ink);box-shadow:9px 9px 0 var(--ink);color:var(--paper);transform:translateX(calc(100% + 6vw));transition:transform .7s cubic-bezier(.2,.8,.2,1);overflow-y:auto;font-family:var(--cond)}
#mpCard.on{transform:none}
#mpCard canvas.ttl{width:100%;height:96px;flex:0 0 auto}
#mpCard .place{margin:-6px 0 2px;font-weight:700;font-size:15px;letter-spacing:.18em;text-transform:uppercase;color:var(--muted)}
#mpCard h5{margin:4px 0 0;font-family:var(--cond);font-weight:700;font-size:12px;letter-spacing:.3em;text-transform:uppercase;color:var(--muted)}
#mpCard .szs{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#mpCard .szs button{font:inherit;font-weight:700;font-size:15px;letter-spacing:.08em;text-transform:uppercase;text-align:left;padding:7px 10px;color:var(--paper);background:var(--panel);border:3px solid var(--ink);cursor:pointer;box-shadow:3px 3px 0 var(--ink)}
#mpCard .szs button small{display:block;font-size:11px;letter-spacing:.06em;color:var(--muted)}
#mpCard .szs button.on{background:var(--yel);color:var(--ink)} #mpCard .szs button.on small{color:var(--ink)}
#mpCard .who{display:flex;flex-direction:column;gap:6px;font-size:16px;font-weight:600}
#mpCard .who b{font-family:var(--display);font-weight:400;font-size:20px;letter-spacing:.03em;margin-right:6px} #mpCard .who .y b{color:var(--yel)} #mpCard .who .f b{color:var(--teal)}
#mpCard .ores{font-size:16px;font-weight:600} #mpCard .ores b{font-family:var(--display);font-weight:400;font-size:26px;color:var(--ore);margin-right:6px}
#mpCard .acts{margin-top:auto;display:flex;flex-wrap:wrap;align-items:center;gap:14px 18px;padding-top:6px}
#mpCard .acts .go{font-size:clamp(24px,2.6vw,34px)}
#mpCard .lnk{font:inherit;font-weight:700;font-size:14px;letter-spacing:.2em;text-transform:uppercase;background:none;border:0;border-bottom:2px solid currentColor;padding:2px 0;color:var(--paper);cursor:pointer}
#mpCard .lnk:hover{color:var(--yel)} #mpCard .lnk.back{color:var(--muted)}
#mpCard .bug{min-height:0;display:flex;justify-content:flex-end}
`;

/** Takes a picture of a map for its card: the map's last shot, drawn once by the game into its own canvas and kept as a small JPEG. */
function snap(H: PickerHost, base: number): string {
  const g = H.game(), sideP = H.sideI() === 0 ? SIDE.home : SIDE.out, sideE = sideP === SIDE.home ? SIDE.out : SIDE.home;
  fly.start(g, { P: sideP, E: sideE, last: true, pic: true }); fly.step(2, true);
  const src = H.canvas, w = src.width, h = src.height, cw = Math.round(Math.min(w, h * 1.6)), ch = Math.round(cw / 1.6), out = document.createElement('canvas'); out.width = 480; out.height = 300;
  out.getContext('2d')!.drawImage(src, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, 480, 300); fly.stop();
  let url = ''; try { url = out.toDataURL('image/jpeg', .78); localStorage.setItem(PIC + base, url); } catch { /* no storage: the picture lasts for this visit */ }
  return url;
}

export function initPicker(H: PickerHost) {
  if (!document.getElementById('mpCss')) { const s = document.createElement('style'); s.id = 'mpCss'; s.textContent = CSS; document.head.appendChild(s); }
  const maps = document.getElementById('maps')!, strip = document.createElement('div'); strip.id = 'mpStrip'; strip.setAttribute('role', 'group'); strip.setAttribute('aria-label', 'Map');
  maps.parentElement!.insertBefore(strip, maps); maps.classList.add('mpRest');
  // Sizes and variants straight under the cards, then the team maps as a quieter row of their own (every element keeps its id).
  { const sec = maps.parentElement!, row = document.getElementById('sizes')?.closest('.row'); if (row && row.parentElement === sec) sec.insertBefore(row, maps);
    const h = document.createElement('h5'); h.className = 'mpTeam'; h.textContent = 'Team maps'; sec.insertBefore(h, maps); document.getElementById('pSkirm')?.classList.add('mpL'); }
  // The old buttons for the skirmish maps go out of sight; the team maps keep theirs in the second row.
  const old = Array.from(maps.querySelectorAll('button')) as HTMLButtonElement[], cards = new Map<number, HTMLButtonElement>(), pics = new Map<number, string>();
  old.forEach((b, i) => { const base = +(b.dataset.b ?? i); if (!MAPS[base]?.ring && !MAPS[base]?.set) b.hidden = true; });
  const nameOn = (cv: HTMLCanvasElement, txt: string) => {
    const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth * dpr || 400, Hh = cv.clientHeight * dpr || 120; cv.width = W; cv.height = Hh; const c = cv.getContext('2d')!; c.clearRect(0, 0, W, Hh);
    const P = strokesOf(txt.toUpperCase(), 100, 1400); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of P) for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const k = Math.min(W * .9 / (x1 - x0), Hh * .8 / (y1 - y0)); c.save(); c.translate(W / 2 - (x0 + x1) / 2 * k, Hh / 2 - (y0 + y1) / 2 * k); c.rotate(-.03); c.scale(k, k);
    for (const [d, col] of [[5, '#ff4f9a'], [2.5, '#0e0d14'], [0, '#ffc21a']] as [number, string][]) { c.fillStyle = col; drawStrokes(c, P, d * dpr / k, d * dpr / k, P.length); } c.restore();
  };
  const paint = (base: number) => { const el = cards.get(base); if (!el) return; const v = css('--map' + base), u = pics.get(base); el.style.backgroundImage = v || (u ? `url(${u})` : ''); };
  const build = () => {
    strip.innerHTML = ''; cards.clear(); const s = seen();
    for (const { m, i } of skirmishMaps()) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'mpc'; b.dataset.b = String(i); b.setAttribute('aria-label', `${m.name}: ${m.blurb}`);
      const th = THEMES[(m as any).theme || ''] || null, hr = th?.light?.clock?.start, wx = th?.light?.weather?.pool?.[0]?.[0] as string | undefined;
      const facts = [hr !== undefined ? `<span><b>${hourWord(hr)}</b></span>` : '', wx ? `<span><b>${wx}</b></span>` : '', `<span><b>${SIZES[0].sites}</b> fields</span>`].join('');
      b.innerHTML = `<canvas class="nm"></canvas><span class="pl">${(m as any).place || m.blurb}</span><span class="fx">${facts}</span>${s[i] !== undefined || Object.keys(s).some(k => +k % 10 === i) ? '<span class="seen">Seen</span>' : ''}`;
      b.addEventListener('click', () => choose(i)); strip.appendChild(b); cards.set(i, b);
      try { const u = localStorage.getItem(PIC + i); if (u) pics.set(i, u); } catch { /* no storage */ }
      paint(i); requestAnimationFrame(() => nameOn(b.querySelector('canvas.nm') as HTMLCanvasElement, m.name));
    }
    mark();
  };
  const mark = () => { const cur = baseOf(H.mapI()); for (const [i, b] of cards) { b.classList.toggle('on', i === cur); b.setAttribute('aria-pressed', String(i === cur)); } };

  // ---- the map card, over the last shot
  const card = document.createElement('aside'); card.id = 'mpCard'; card.setAttribute('aria-label', 'Map');
  card.innerHTML = `<canvas class="ttl"></canvas><p class="place"></p><h5>Size</h5><div class="szs" role="group" aria-label="Map size"></div><h5>Who starts where</h5><div class="who"></div><h5>Ore</h5><div class="ores"></div>
    <div class="acts"><button class="go" id="mpPlay" type="button">Play</button><button class="lnk" id="mpWatch" type="button">Watch intro</button><button class="lnk back" id="mpBack" type="button">Back</button></div><div class="bug" id="mpBug"></div>`;
  (document.getElementById('game') || document.body).appendChild(card);
  const inset = (): [number, number] => { if (!card.classList.contains('on')) return [0, 0]; const r = card.getBoundingClientRect(), W = innerWidth || 1; return [Math.min(.5, (W - r.left + 12) / W), 0]; };
  const sides = () => { const P = H.sideI() === 0 ? SIDE.home : SIDE.out; return { P, E: P === SIDE.home ? SIDE.out : SIDE.home }; };
  const fill = () => {
    const g = H.game(), { P, E } = sides(), [mx, mz] = MAP.mid || [0, 0], where = (t: number) => { const [x, z] = homeXZ(t); return compass(x - mx, z - mz); };
    nameOn(card.querySelector('canvas.ttl') as HTMLCanvasElement, MAP.name);
    (card.querySelector('.place') as HTMLElement).textContent = (MAP as any).place || MAP.blurb;
    const sz = sizeOf(H.mapI()), szs = card.querySelector('.szs') as HTMLElement;
    szs.innerHTML = [1, 0, 2, 3].map(s => `<button type="button" data-s="${s}" class="${s === sz ? 'on' : ''}" aria-pressed="${s === sz}">${SIZES[s].name}<small>${SIZES[s].blurb}</small></button>`).join('');
    (card.querySelector('.who') as HTMLElement).innerHTML = `<div class="y"><b>${FACTION[P].name}</b>you, at the ${where(P)} end</div><div class="f"><b>${FACTION[E].name}</b>${MAP.hid ? 'somewhere out there: send a scout' : `them, at the ${where(E)} end`}</div>`;
    const n = (MAP.sites || []).length; (card.querySelector('.ores') as HTMLElement).innerHTML = `<b>${n}</b>ore field${n === 1 ? '' : 's'} to take`;
  };
  const showCard = () => { fill(); card.classList.add('on'); markSeen(H.mapI()); (card.querySelector('#mpPlay') as HTMLElement).focus({ preventScroll: true }); };
  const hideCard = () => card.classList.remove('on');
  const menu = () => document.getElementById('menu')!;

  /** Plays the intro on a clean world, or only its last shot. */
  const run = (last: boolean) => {
    if (!H.artGate(H.matchFacs(), () => run(last))) return;
    H.audio(); fly.stop(); H.fresh(); const { P, E } = sides(); hideCard();
    menu().hidden = true;
    fly.start(H.game(), { P, E, low: H.low(), last, onCard: showCard, inset, onSkip: () => run(true) });
    if (last) setTimeout(() => { if (fly.on) showCard(); }, 500);
  };
  const choose = (base: number) => { H.pickMap(base); mark(); run(!!seen()[H.mapI() % 100]); };
  const back = () => { fly.stop(); hideCard(); H.fresh(); menu().hidden = false; H.game().hud.show(false); mark(); (cards.get(baseOf(H.mapI())) as HTMLElement)?.focus({ preventScroll: true }); };
  card.addEventListener('click', e => {
    const t = e.target as HTMLElement, s = t.closest('[data-s]') as HTMLElement | null;
    if (s) { H.pickSize(+s.dataset.s!); run(true); return; }
    if (t.closest('#mpPlay')) { const g0 = H.game(), cam = g0.cam.position.clone(), q = g0.cam.quaternion.clone(); fly.stop(); hideCard(); H.fresh(); H.start(); const g = H.game(); if (g.phase === 'play') { g.menuPos.copy(cam); g.menuQuat.copy(q); } return; }
    if (t.closest('#mpWatch')) { run(false); return; }
    if (t.closest('#mpBack')) back();
  });
  addEventListener('keydown', e => { if (card.classList.contains('on') && e.code === 'Escape') { e.preventDefault(); back(); } });

  /** Takes the missing pictures for the cards (each one means building that map's world once, so it waits until asked or idle). */
  const pictures = (all = false) => {
    const cur = H.mapI(), todo = skirmishMaps().filter(({ i }) => all || (!css('--map' + i) && !pics.has(i))); if (!todo.length) return 0;
    for (const { i } of todo) { H.pickMap(i); const u = snap(H, i); if (u) pics.set(i, u); }
    H.pickMap(cur); H.fresh(); for (const { i } of todo) paint(i); return todo.length;
  };
  // The story's wide shot: the job's own world, built as the job would build it, from the side the player plays there.
  hookWideShot(base => { fly.stop(); H.fresh(); const g = H.game(); if ((MAP.base ?? -1) !== base) return null; const P = g.myTeam; return { g, P, E: P === SIDE.home ? SIDE.out : SIDE.home }; }, () => H.fresh());
  build(); setInterval(mark, 600);
  // Pictures are taken by themselves a little after the Skirmish screen first shows, when nothing is being played (and never under a
  // test driver, whose pages are timed; the picture tool asks for them itself).
  if (!(navigator as any).webdriver) { const idle = setInterval(() => { const p = document.getElementById('pSkirm'); if (p && !p.hidden && !menu().hidden && H.game().phase === 'menu') { clearInterval(idle); setTimeout(() => { if (!menu().hidden && H.game().phase === 'menu') pictures(); }, 900); } }, 1000); }
  return { fly, choose, back, run, pictures, showCard, card, strip, mark, seen, clearSeen: () => { try { localStorage.removeItem(SEEN); } catch { /* none */ } build(); } };
}

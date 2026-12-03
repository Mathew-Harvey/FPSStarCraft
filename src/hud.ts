// The heads-up display: plain HTML over the canvas, laid out in a 900-unit-tall space and scaled to fit.
import { coverLive } from './cover';
import type { Closed } from './career';
import { drawMap as drawGround } from './terrain';
import { sheetFurniture, drawSheet, type Sheet } from './mapsheet';
import * as THREE from 'three';
import type { Game } from './game';
import { UNIT, BLD, FACTION, SIDE, fac, foeOf, atHome, homeXZ, Kind, Unit, Building, MAP, MAPS, OUTPOST, VHOME, ROAD, NORTH_PATH, roadPt, isWorker, OVERTIME } from './data';
import { keyName, abilityWords } from './card';
import { emblem } from './emblems';
import { abilitiesOf, abilityOf, whyNot } from './core/ability';
import { isFriend, multi, enemiesOf } from './core/sides';
import { cone, conePx } from './gunplay';
import { KINDS, shownKey } from './sides/table';
import { KIT } from './kit';
import { fixedKeys } from './keys';
import { kitRow, rowHtml, radialHtml, chargedHud, kitLine, ironLine, abilityKeyText } from './kitshow';
import { meterOf, pidOf, radialNow, radialOf, kitState } from './kitplay';
import { sideLine } from './sides/drive';
import { sideCross } from './sides/show';
import { viewKind, heldItem } from './loot/play';
import { foundLabel, lootDots } from './loot/show';
import { sfx } from './audio';
import { deathCard, deathLine, feelHud, lostStatic, deathTag, DEATH_VIEW, wallBetween } from './feel';
import { OPT, flashK, famOf, shapeFor, crossSvg, colorSet } from './options';
import { sayLine } from './subs';
import { FlowShow, pingMap } from './flowshow';
const capW = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const V = new THREE.Vector3();
/** An enemy body's health bar and side pip over it while the crosshair is near it (stage 15): within `deg` degrees of the crosshair anywhere
 *  from its feet to its bar, out to `reach` metres, with nothing between (the ground, rock, a building or cover: src/feel.ts wallBetween). */
export const AIM_BAR = { deg: 3, reach: 80 };
const AIM_D = new THREE.Vector3(), AIM_E = new THREE.Vector3();
function aimedAt(g: Game, u: Unit) {
  const ox = u.pos.x - AIM_E.x, oz = u.pos.z - AIM_E.z, y0 = (u.pos.y || 0) + (u.alt || 0), top = UNIT[u.kind].headY + .95, lim = Math.cos(AIM_BAR.deg * Math.PI / 180); let on = false;
  for (let i = 0; i <= 4 && !on; i++) { const oy = y0 + top * i / 4 - AIM_E.y; if ((ox * AIM_D.x + oy * AIM_D.y + oz * AIM_D.z) / Math.hypot(ox, oy, oz) >= lim) on = true; }
  return on && !wallBetween(g, AIM_E.x, AIM_E.y, AIM_E.z, u.pos.x, y0 + (UNIT[u.kind].bodyY ?? 1), u.pos.z);
}
interface Floater { el: HTMLElement; pos: THREE.Vector3; t: number; life: number; cls: string; word: string; n: number; bump: number; /** A damage number: its running total, whether any of it was a weak-point hit, and when it last grew. */ sum?: number; crit?: boolean; at?: number }
/** Hit feedback dials: how long rapid hits on one body keep adding to one number, how near (m) two hits must land to count as one body,
 *  how long weak-point hits keep climbing the bell and how many steps it climbs, and how long the kill mark holds. */
export const HITS = { merge: .6, near: 1.6, chain: 3, steps: 6, killHold: .35 };
// ---- slim HUD (stage 7): settings and dials
/** HUD settings from Options (src/main.ts): the HUD's size (1 is the size it was laid out at), the margin kept clear inside each screen edge
 *  (a share of the screen height, 0 to .08), when the key hints show ('always', 'first' = the first minutes of the first matches and when a
 *  new key becomes useful, 'never'), how many matches this player has played past `SLIM.counts` seconds, and what to call when that grows. */
export const HUDSET = { scale: 1, safe: 0, hints: 'first' as 'always' | 'first' | 'never', matches: 0, onCount: null as null | (() => void) };
/** Slim first person HUD dials, in seconds of match time: how long the banner and objectives stay open after they change (and at the start),
 *  how long the body's name shows after a swap, the minutes and number of matches the key hints show for, how long they come back when a new
 *  key becomes useful, how long a match must run to count, and how long the screen-edge note shows when the cursor is freed and when it turns
 *  the view (and how many times a match). */
export const SLIM = { open: 6, name: 3, hintMins: 3, hintMatches: 3, newHint: 8, counts: 120, edge: 5, edgeAgain: 2.5, edgeTimes: 3 };
// ---- end slim HUD

/** A clear one-pixel picture, for a body with no portrait drawn yet: better than the last body's face. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/** The ammo box of a body that fights (not a worker): the number or state (`n`), whether it is low, and the words under it (`l`), which
 *  name the body's weapon and its right mouse slot from its kit row (src/kit.ts), or a found gun's name. Exported for test/kitwords.ts. */
export function weaponWords(g: Game): { n: string; low: boolean; l: string } {
  const me = g.me!, vt = fac(me.team) === 1, gt = fac(me.team) === 2;
  if (KINDS[me.kind] && !(heldItem(g)?.kind === 'gun')) { const L = sideLine(g); return { n: L.n, low: false, l: L.l }; }
  if (gt) return { n: g.chargeT > 0 ? '<small>Charging</small>' : g.vWind > 0 ? '<small>...</small>' : g.fireCd > 0 && me.kind !== 'blister' ? '<small>...</small>' : '<small>Ready</small>', low: false,
    l: me.kind === 'blister' ? kitLine(me.kind, '', ': click and this body bursts, then you need a new body') : kitLine(me.kind, g.vCd > 0 ? Math.ceil(g.vCd) + 's' : '') };
  if (vt) return { n: g.vWind > 0 ? '<small>Winding</small>' : g.fireCd > 0 ? '<small>...</small>' : '<small>Ready</small>', low: false, l: kitLine(me.kind, g.vCd > 0 ? Math.ceil(g.vCd) + 's' : '') };
  const w = g.weapon(), mag = w?.mag || 0;
  return { n: g.reloadT > 0 ? '<small>Reloading</small>' : mag ? `${g.ammo}<small> / ${mag}</small>` : '<small>Ready</small>', low: !!mag && g.ammo <= mag / 4 && g.reloadT <= 0, l: foundLabel(g) || ironLine(g) };
}
export class Hud {
  /** The kit row's wipe for a slot the body's drive code runs: the longest wait seen since it was last ready stands for the whole. */
  private kitFull: Record<string, number> = {};
  private codeWait(g: Game, code: string): [number, number] { const w = Math.max(0, code === 'AltLeft' ? g.hopCd : code === 'KeyT' || code === 'KeyR' ? g.vCd : code === 'KeyC' ? g.nadeCd : 0), f = this.kitFull;
    if (w <= 0) f[code] = 0; else if (w > (f[code] || 0)) f[code] = w; return [w, f[code] || 0]; }
  W = 1600; H = 900; scale = 1; /** The crosshair's gap from the middle, in HUD pixels, as last drawn. */ private crossG = 5;
  portraits: Record<string, string> = {};
  /** The map's small pictures: a kind of body, or 'b:' and a kind of building, seen from above (drawn by mapIcons in main.ts). `half` on each is half the width of ground the picture covers, in metres. */
  icons: Record<string, HTMLCanvasElement> = {};
  /** Colour-blind friendly team colours. */
  cb = false;
  /** Set when keys are rebound: turns the default key printed in a prompt into the key the player chose. */
  keyLabel: ((k: string) => string) | null = null;
  private els = new Map<string, HTMLElement>(); private anchors: HTMLElement;
  /** Status tags over bodies (slowed, stunned, hidden and so on). */
  private sts: HTMLElement[] = [];
  /** Finds a part of this HUD. Split screen has two HUDs with the same parts, so the search starts inside this one. */
  private $(id: string): HTMLElement { let e = this.els.get(id); if (!e) { e = (this.root.querySelector('#' + id) as HTMLElement | null) || document.getElementById(id)!; this.els.set(id, e); } return e; }
  private cache = new Map<string, string>();
  private bars: HTMLElement[] = []; private barFill: HTMLElement[] = []; private labs: HTMLElement[] = [];
  private floats: Floater[] = []; private pingPos = new THREE.Vector3(); private pingT = 0;
  private seenBox: { t: number; g: Game; b: number[] } | null = null;
  private hurtA = 0; private dirA = 0; private hitT = 0; private miniT = 0; private last = 0; private feedN = 0;
  private mini: CanvasRenderingContext2D; private fogCv: HTMLCanvasElement | null = null; private sheets: (Sheet | undefined)[] = []; private fogHatch: HTMLCanvasElement | null = null; private hatchPat: CanvasPattern | null = null; private fogImg: ImageData | null = null;

  constructor(private root: HTMLElement = document.getElementById('hud')!) {
    this.anchors = this.$('anchors'); this.mini = (this.$('mini') as HTMLCanvasElement).getContext('2d')!;
    for (let i = 0; i < 48; i++) { const b = document.createElement('div'); b.className = 'hb'; const f = document.createElement('i'); b.appendChild(f); b.hidden = true; this.anchors.appendChild(b); this.bars.push(b); this.barFill.push(f); }
    for (let i = 0; i < 32; i++) { const t = document.createElement('div'); t.className = 'st'; t.hidden = true; this.anchors.appendChild(t); this.sts.push(t); }
    for (let i = 0; i < 24; i++) { const l = document.createElement('div'); l.className = 'lab'; l.hidden = true; l.appendChild(document.createElement('div')); this.anchors.appendChild(l); this.labs.push(l); }
  }
  /** The smallest screen, in HUD pixels, the HUD is laid out for. Touch screens use a smaller one so the text is big enough to read. */
  fit: [number, number] = [1280, 900];
  setSize(w: number, h: number, x = 0, y = 0) {
    this.scale = Math.min(h / this.fit[1], w / this.fit[0]) * HUDSET.scale; this.W = w / this.scale; this.H = h / this.scale;   // slim HUD (stage 7): times the Options HUD size
    const s = this.root.style; s.setProperty('--sa', (HUDSET.safe * this.H).toFixed(1) + 'px'); s.width = this.W + 'px'; s.height = this.H + 'px'; s.transform = `scale(${this.scale})`; s.left = x + 'px'; s.top = y + 'px';
  }
  show(on: boolean) { this.root.hidden = !on; }
  /** Changes the names of the keys printed in prompts, and redraws every prompt with them. */
  relabel(f: ((k: string) => string) | null) { this.keyLabel = f; this.cache.clear(); }
  reset() { this.$('feed').innerHTML = ''; for (const f of this.floats) f.el.remove(); this.floats = []; this.cache.clear(); this.pingT = 0; this.hurtA = 0; this.titleCard('', '', ''); this.$('end').hidden = true; this.$('lost').hidden = true; }

  /** Sets text or HTML only when it has changed, so the page is not rebuilt every frame. */
  /** Rewrites tips that name keys, for a touch screen. */
  words: ((s: string) => string) | null = null;
  private set(id: string, v: string, html = false) { if (this.cache.get(id) === v) return; this.cache.set(id, v); const e = this.$(id); if (this.words && (id === 'objs' || id === 'goal')) v = this.words(v); if (html) e.innerHTML = this.keyLabel ? v.replace(/<(b|span class="k"[^>]*)>(TAB|Tab|Space|RMB|MMB|[A-Z])<\//g, (_m, tag, k) => `<${tag}>${this.keyLabel!(k === 'TAB' ? 'Tab' : k)}</`) : v; else e.textContent = v; }
  private cls(id: string, v: string) { const k = 'c:' + id; if (this.cache.get(k) === v) return; this.cache.set(k, v); this.$(id).className = v; }
  private vis(id: string, on: boolean) { const k = 'h:' + id; const v = on ? '1' : '0'; if (this.cache.get(k) === v) return; this.cache.set(k, v); this.$(id).hidden = !on; }
  private img(id: string, kind: string) { const k = 'i:' + id; if (this.cache.get(k) === kind) return; this.cache.set(k, kind); const src = this.portraits[kind]; (this.$(id) as HTMLImageElement).src = src || BLANK; if (!src) this.cache.delete(k); }

  feed(who: string, msg: string, cls = '') {
    if (who && cls !== 'chat' && this.root.id === 'hud') sayLine(who, msg);   // subtitles for spoken lines (src/subs.ts), player one's HUD only
    const box = this.$('feed'), d = document.createElement('div'); if (cls) d.className = cls; const b = document.createElement('b'); b.textContent = who; d.appendChild(b); d.appendChild(document.createTextNode(this.words ? this.words(msg) : msg)); box.appendChild(d);
    while (box.children.length > 4) box.firstElementChild!.remove();
    setTimeout(() => d.classList.add('old'), 6500); setTimeout(() => d.remove(), 7200);
  }
  damage(pos: THREE.Vector3, text: string, cls = '') {
    // A big fight used to bury itself under its own words: every fall wrote a full-size KO! and thirty of them hid the bodies. Now a word
    // that lands beside the same word still on screen is counted onto it ("KO! ×4"), which reads as one beat and leaves the fight in view.
    const big = cls === 'ko' || cls === 'kobad';
    if (big) for (const f of this.floats) if (f.cls === cls && f.word === text && f.t > f.life * .3 && (f.pos.x - pos.x) ** 2 + (f.pos.z - pos.z) ** 2 < 64) {
      f.n++; f.el.textContent = `${text} ×${f.n}`; f.t = Math.min(f.life * .85, f.t + .3); f.bump = 1; return; }
    // Damage numbers: rapid hits on the same body add up into one number that grows, so automatic fire reads as one climbing figure.
    // A weak-point hit turns the number gold and bigger. It starts again after `HITS.merge` seconds without a hit.
    const num = /^(CRIT )?(\d+)$/.exec(text); let crit = false, val = 0;
    if (num && (cls === '' || cls === 'crit' || cls === 'shield')) {
      const now = performance.now() / 1000; val = +num[2]; crit = !!num[1] || cls === 'crit';
      for (const f of this.floats) if (f.sum !== undefined && now - f.at! < HITS.merge && (f.pos.x - pos.x) ** 2 + (f.pos.z - pos.z) ** 2 < HITS.near * HITS.near) {
        f.sum += val; f.crit = f.crit || crit; f.at = now; f.n++; f.bump = 1; f.t = Math.max(f.t, f.life * .88); f.pos.set(pos.x, pos.y, pos.z);
        f.el.textContent = String(Math.round(f.sum)); f.el.className = 'fl out num' + (f.crit ? ' crit' : cls === 'shield' ? ' shield' : ''); return; }
      text = String(val); cls = 'num' + (crit ? ' crit' : cls === 'shield' ? ' shield' : '');
    }
    if (this.floats.length > 28) { const f = this.floats.shift()!; f.el.remove(); }
    const el = document.createElement('div'); el.className = 'fl out ' + cls; el.textContent = text; el.style.opacity = '0'; this.anchors.appendChild(el);
    const life = big ? 1.1 : num ? .8 : .75; this.floats.push({ el, pos: pos.clone().add(V.set((Math.random() - .5) * .5, 0, (Math.random() - .5) * .5)), t: life, life, cls, word: text, n: 1, bump: 0, ...(num ? { sum: val, crit, at: performance.now() / 1000 } : {}) });
  }
  hurt(ang: number | null) { this.hurtA = Math.min(1, this.hurtA + .55); if (ang !== null) { this.dirA = 1; this.$('hurtDir').style.transform = `rotate(${(-ang).toFixed(2)}rad)`; } }
  /** The mark over the crosshair when a shot lands. A kill gets a bigger one that an ordinary hit in the same breath does not replace. */
  /** A weak-point hit (`crit`) adds a red ring and rings a bell that climbs a step for each weak-point hit in a row (`HITS`). A kill
   *  (`kill`) is wider and holds longer; given the body's `name` and the `range` in metres it also writes a short kill line under the crosshair. */
  hitmark(crit: boolean, kill = false, name = '', range = -1) {
    const now = performance.now() / 1000;
    if (crit) { this.chain = now - this.chainT < HITS.chain ? Math.min(HITS.steps, this.chain + 1) : 1; this.chainT = now; if (!kill) sfx.chain(this.chain); }
    if (kill && name) this.killLine(name, crit, range);
    if (!kill && this.killMark && this.hitT > .08) return; this.killMark = kill; this.hitT = kill ? HITS.killHold : .15; this.hitFlip = !this.hitFlip; this.cls('hitm', 'hitm' + (kill ? ' kill' : '') + (crit ? ' crit' : '') + (this.hitFlip ? ' a' : ' b'));
  }
  private killMark = false; private hitFlip = false; private chain = 0; private chainT = -9; private klEl: HTMLElement | null = null; private klTimer = 0;
  /** The short line under the crosshair when the player kills: who, "WEAK POINT" if it was one, and how far. */
  killLine(name: string, weak: boolean, range: number) {
    let e = this.klEl; if (!e) { e = this.klEl = document.createElement('div'); e.className = 'killline out'; e.id = 'killline'; this.root.appendChild(e); }
    e.innerHTML = ''; const b = document.createElement('b'); b.textContent = name.toUpperCase(); e.appendChild(b);
    if (weak) { const w = document.createElement('i'); w.textContent = 'WEAK POINT'; e.appendChild(w); }
    if (range >= 0) { const r = document.createElement('span'); r.textContent = Math.round(range) + ' m'; e.appendChild(r); }
    e.hidden = false; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; clearTimeout(this.klTimer); this.klTimer = setTimeout(() => { e!.hidden = true; }, 1500) as any;
  }
  streak(text: string) { const e = this.$('streak'); e.textContent = text; e.hidden = false; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; clearTimeout(this.streakTimer); this.streakTimer = setTimeout(() => { e.hidden = true; }, 1300) as any; }
  private streakTimer = 0;
  ping(p: THREE.Vector3, text = 'Squad moving here') { this.pingPos.copy(p); this.pingT = 3; this.pingText = text; }
  private pingText = 'Squad moving here';
  titleCard(kind: string, name: string, quip: string) { const e = this.$('tcard'); if (!name) { e.hidden = true; return; } this.$('tcName').textContent = name; this.$('tcQuip').textContent = quip; this.$('tcSide').textContent = (UNIT[kind as Kind]?.team || 0) === 2 ? 'The Gloam · a mouth of the swarm' : UNIT[kind as Kind]?.team ? 'Veyl Chorus · a voice you borrow' : 'Ironhold Charter · now under your control'; const src = this.portraits[kind]; if (src) (this.$('tcImg') as HTMLImageElement).src = src; e.hidden = false; }
  /** The player's own row on the end screen (src/career.ts). An empty row hides it. */
  showYou(c: Closed | null) {
    const box = this.$('endYou'); box.hidden = !c; if (!c) return;
    this.$('endYouStats').innerHTML = c.you.map(s => `<div class="${s.fresh ? 'best' : ''}"><b>${s.n}</b><span>${s.label}</span>${s.was !== undefined ? `<small>${s.fresh ? 'was' : 'best'} ${s.was}</small>` : ''}</div>`).join('');
    const e = this.$('endEarned'); e.hidden = !c.earned.length; e.textContent = c.earned.length ? `Challenge${c.earned.length > 1 ? 's' : ''} met: ${c.earned.map(x => x.name).join(', ')}. ${c.done} of ${c.of} done.` : '';
  }
  showEnd(g: Game) {
    this.showYou(null);
    this.$('endTip').hidden = true;
    this.$('endTitle').textContent = g.won ? (g.story ? 'Job done' : 'Paid in full') : 'Shift over'; this.$('endTitle').className = 'logo sm' + (g.won ? '' : ' bad');
    this.$('endLine').textContent = g.won && g.story ? g.story.outro : !g.won && g.story?.fail ? (typeof g.story.fail === 'function' ? g.story.fail(g) : g.story.fail) : g.won ? (fac(foeOf(g.myTeam)) === 0 ? 'The other crew\'s last Headframe is scrap. The Charter only needed one of you.' : fac(foeOf(g.myTeam)) === 2 ? 'Every Mother Cap is mulch and the green carpet is drying out. The Charter thanks you with a smaller invoice.' : 'Every Choir Stone is gravel. The Charter thanks you with a smaller invoice.') : g.story && fac(g.myTeam) === 1 ? 'Your last Choir Stone is gravel. The job is lost.' : g.story && fac(g.myTeam) === 2 ? 'Your last Mother Cap is mulch. The job is lost.' : 'The Headframe is scrap. The Charter will be billing your next of kin.';
    if (g.story) { /* a story job keeps its own closing line, whichever side the player was on */ }
    else if (fac(g.myTeam) === 2) { this.$('endTitle').textContent = g.won ? 'The valley is soil' : 'Withered'; this.$('endLine').textContent = g.won ? 'Every Headframe is chewed to scrap. The Bloom runs to the horizon, and the Gloam are fat and quiet.' : 'Every Mother Cap is mulch. The Bloom is drying out, but spores are patient.'; }
    else if (fac(g.myTeam)) { this.$('endTitle').textContent = g.won ? 'The last verse' : 'Out of tune'; this.$('endLine').textContent = g.won ? 'Every Headframe is scrap and the valley is quiet again. The Chorus holds the note.' : 'Every Choir Stone is gravel. The singing has stopped, for now.'; }
    if (g.byPoints && !g.story) this.$('endLine').textContent = `${Math.round(OVERTIME.limit / 60)} minutes, and nobody broke. ${g.won ? 'Your side destroyed more value than the enemy did, so the shift is yours on points.' : 'The enemy destroyed more value than your side did, so the shift is theirs on points.'}`;
    if (!g.won) {
      // Say what did the damage and what answers it, so a loss teaches something.
      const top = Object.entries(!atHome(g.myTeam) ? g.stats.lostToV : g.stats.lostTo).sort((a, b) => b[1] - a[1])[0], why: Record<string, string> = {
        thornspire: 'Most of your crew fell to Thorn Spires. A Longshot out-ranges them: clear the Spires before the squad walks in.',
        choir: 'Most of your crew fell beside the Choir Stones, which sting anything near them. Bring a Patch and break one Stone at a time.',
        cantor: 'Most of your crew fell to Cantors. They have to reach you first: rifles and Watchposts cut them down on the way in.',
        lancer: 'Most of your crew fell to Lancers. They wear down a Gantry and anything standing still, so put a Breacher in front and a Longshot behind.',
        snapper: 'Most of your crew fell to Snappers. They come cheap and in pairs: a Breacher in front and a grenade into the pack beats them.', quillback: 'Most of your crew fell to Quillbacks. They spit from range and back off, so a Longshot or a Gantry out-trades them.', blister: 'Most of your crew fell to Blisters. Shoot them before they arrive and do not bunch up.', mulcher: 'Most of your crew fell to a Mulcher. It charges in a straight line: step aside, then pour fire into it.', stinger: 'Most of your crew fell to Stinger Stalks. They only reach close: Longshots and Gantries can clear them from outside.', mothercap: 'Most of your crew fell beside a Mother Cap. Its fronds lash anything near, so break the outlying buildings first.',
        warden: 'Most of your crew fell to a Warden. It walks through Breachers and Gantries: bring Longshots and a mixed squad.' };
      const vwhy: Record<string, string> = { watchpost: 'Most of the Chorus fell to Watchposts. Lancers out-range a crowd of Cantors on a tower: send them first, or go round by the ridge.', headframe: 'Most of the Chorus fell beside a Headframe. Its rivet gun is slow: bring enough voices to finish it in one march.', longshot: 'Longshots picked the Chorus apart. Cantors close the distance fast; send them in first and keep the Lancers behind.', gantry: 'A Gantry broke the Chorus. Lancers wear it down from range, and a Warden walks straight through it.', breacher: 'Breachers held the line. Lancers shoot over the shields, and a Warden\'s slam ignores them.' };
      const gwhy: Record<string, string> = { watchpost: 'Most of the swarm fell to Watchposts. Blisters break a tower cheaply: send three at once.', headframe: 'Most of the swarm fell beside a Headframe. Bring Quillbacks to work it down from range.', breacher: 'Breachers held the line. Quillbacks shoot over the shields, and a Mulcher charge knocks them aside.', gantry: 'A Gantry stomped the swarm. Spread out, and send Blisters into it.', linesman: 'Linesmen shot the swarm down on the way in. Pounce from behind cover, and grow Thick Hide early.' };
      const tip = fac(g.myTeam) === 2 ? (top && gwhy[top[0]]) || 'More mouths win. Keep every Mother Cap ripening Buds, root a second Cap early, and swarm when the Swarm Lead asks.' : fac(g.myTeam) ? (top && vwhy[top[0]]) || 'A mixed Chorus beats any one answer. Grow a second Brood Pit early, learn Keener Edges, and march when the Chorus Lead asks.' : top && why[top[0]];
      // The lesson goes on a note of its own, beside a picture of what did the damage.
      if (tip) { this.$('endTipText').textContent = tip; const src = top && this.portraits[top[0]]; const im = this.$('endTipImg') as HTMLImageElement; im.hidden = !src; if (src) im.src = src; this.$('endTip').hidden = false; }
    }
    if (g.won) this.$('endTip').hidden = true;
    try { this.endCard(g); } catch (e) { console.warn('end card', e); }
    const m = Math.floor(g.time / 60), s = Math.floor(g.time % 60);
    this.$('endStats').innerHTML = [[`${m}:${String(s).padStart(2, '0')}`, 'Shift length'], [Math.floor(!atHome(g.myTeam) ? g.stats.minedV : g.stats.mined), fac(g.myTeam) === 2 ? 'Ore chewed' : fac(g.myTeam) ? 'Ore hummed' : 'Ore dug'], [g.stats.built, 'Buildings up'], [g.stats.kills, !atHome(g.myTeam) ? (fac(g.myTeam) === 2 ? 'Gloam lost' : fac(g.myTeam) ? 'Voices lost' : 'Crew lost') : fac(SIDE.out) === 2 ? 'Gloam squashed' : fac(SIDE.out) ? 'Veyl dropped' : 'Rivals dropped'], [g.stats.lost, !atHome(g.myTeam) ? (fac(g.myTeam) ? 'Crew broken' : 'Rivals dropped') : 'Crew lost']].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('');
    this.$('end').hidden = false; this.show(false);
  }

  private project(p: THREE.Vector3, cam: THREE.Camera) { V.copy(p).project(cam); if (V.z > 1 || V.z < -1 || Math.abs(V.x) > 1.15 || Math.abs(V.y) > 1.2) return false; V.x = (V.x * .5 + .5) * this.W; V.y = (-V.y * .5 + .5) * this.H; return true; }

  update(g: Game, cam: THREE.Camera) {
    const now = performance.now() / 1000, dt = Math.min(.1, now - this.last || .016); this.last = now;
    const me = g.me; if (!me) return;
    const C = g.cmd, cv = C.on, tab = g.tab, lost = g.staticT > 0 && !cv, ref = cv ? C.focus : me.pos;
    if (this.cache.get('cv') !== (cv ? '1' : '0')) { this.cache.set('cv', cv ? '1' : '0'); this.root.classList.toggle('cmdv', cv); } this.command(g, cv);
    this.vis('hudMain', !tab && (!lost || !cv)); this.flag('dead', lost); this.vis('jump', tab); this.vis('lost', lost && lostStatic(g) > 0);   /* after a death only while the noise lasts: then the view turns to the killer (src/feel.ts DEATH) */ this.vis('anchors', !lost);   // dead in first person: only the minimap stays (its line to the killer, stage 8b)
    // top row
    const side = g.myTeam, F = FACTION[side], cash = g.cash(side); this.set('ore', String(Math.floor(cash)));
    // Supply is out of 200 at most, however many supply buildings stand. Flux is the second resource; it reads 0 until the side has any.
    const used = g.supplyUsed(side), cap = Math.min(200, g.supplyCap(side)); this.set('sup', `${used}/${cap}`); this.cls('resSup', used >= cap ? 'low' : '');
    this.set('flux', String(Math.floor(g.flux(side))));
    // The driven body's abilities: key, name, and what stops it now (energy or the wait).
    // Stage 9a: every body has the kit row instead (src/kitshow.ts): one icon per slot with its key, the wait as a wipe, the charged move's ring last.
    if (KIT[me.kind]) { const on = !cv && !tab; this.vis('abil', on); this.cls('abil', 'abil kit');
      if (on) { const m = meterOf(g, pidOf(g, me)), ks = kitState(g), cells = kitRow(me.kind, k => [me.abCd?.[k] ?? 0, abilityOf(me.kind, k)?.cd ?? 0], k => { const w = whyNot(g, me, k, { x: me.pos.x, z: me.pos.z }); return w === 'energy' || w === 'busy' || w === 'cannot act' ? abilityWords(w, abilityOf(me.kind, k)!, me) : w === 'cooldown' || w === 'refused' || w === 'range' || w === 'aim' || w === 'target' ? '' : w; }, g.kitOff ? 0 : m, c => this.codeWait(g, c));
        this.set('abil', rowHtml(me.kind, g.kitOff ? cells.filter(c => c.slot !== 'q') : cells, ks.full && Math.floor(g.time * 2) % 2 === 0), true); }
      const rad = radialNow(g); this.vis('kitRad', on && rad.open); if (on && rad.open) this.set('kitRad', radialHtml(radialOf(me.kind), rad.pick), true); }
    else { const list = !cv && !tab ? abilitiesOf(me.kind) : []; this.vis('abil', list.length > 0); this.vis('kitRad', false); this.cls('abil', 'abil');
      if (list.length) this.set('abil', list.map(a => { const w = whyNot(g, me, a.key, { x: me.pos.x, z: me.pos.z }), why = w === 'energy' || w === 'cooldown' || w === 'busy' || w === 'cannot act' ? abilityWords(w, a, me) : '', cd = me.abCd?.[a.key] ?? 0;
        return `<div class="${why ? 'off' : ''}" style="--cd:${(cd > 0 && a.cd ? Math.min(1, cd / a.cd) : 0).toFixed(2)}"><span class="k">${abilityKeyText(me.kind, a.key, shownKey(me.kind, a.hotkey))}</span><b>${a.name}</b><small>${why || [a.energy ? a.energy + ' energy' : '', a.cd ? a.cd + ' s' : ''].filter(Boolean).join(' · ') || 'Ready'}</small>${cd > 0 && a.cd ? `<i style="width:${(100 - cd / a.cd * 100).toFixed(0)}%"></i>` : ''}</div>`; }).join(''), true); }
    if (g.won) this.$('endTip').hidden = true;
    try { this.endCard(g); } catch (e) { console.warn('end card', e); }
    const m = Math.floor(g.time / 60), s = Math.floor(g.time % 60); { const ot = g.overtime(); this.set('clock', `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` + (ot > 0 ? `<small>Overtime · buildings take +${Math.round(ot * 100)}%</small>` : ''), true); this.cls('clock', 'clock d out' + (ot > 0 ? ' ot' : '')); }
    const D = g.dir, S = D.side(side), pb = S.playbook, ph = pb.idx;
    // The squad's playbook means nothing until there is a squad: in the first minutes (and all of Job 1) it was a strip of jargon over the tutorial.
    this.vis('play', ph > 0 || !!S.plan || g.army(side).length > 0); this.set('play', `<b>${pb.name}</b>` + pb.steps.map((n, i) => `<span class="${i === ph ? 'on' : i < ph ? 'dn' : ''}">${n}</span>`).join(''), true);
    const st = g.stones().length, sq = g.army(side).length, hfs = g.ownB('headframe').length; { const n = g.ledCount(); this.set('whoSub', 'You · ' + F.name + (n ? ` · leading ${n}` : '')); } const foe = foeOf(side), fq = FACTION[foe].hq, nq = g.ownB(fq, false, foe).length; const clock = g.story && g.ms.clock !== undefined && g.ms.clock >= 0 ? ` · <em>${g.story.clockLabel || 'Clock'} ${Math.floor(g.ms.clock / 60)}:${String(Math.floor(g.ms.clock % 60)).padStart(2, '0')}</em>` : '';
    // On a hidden map the count is of the ones your side has seen: the true count would tell you they had expanded before any scout did.
    const nk = MAP.hid ? g.intel.known(side).filter(b => b.kind === fq).length : nq;
    if (g.eco && !g.story && MAP.hid && !g.intel.knows(side)) this.set('goal', `Find the ${FACTION[foe].short} · <em>nobody has seen them</em>` + (sq ? ` · ${['Squad', 'Chorus', 'Swarm'][fac(side)]} ${sq}` : ''), true);
    else if (g.eco && !g.story && multi()) { const n = enemiesOf(g.myTeam).filter(t => !g.outOf.includes(t)).reduce((k, t) => k + g.hqs(t, false).length, 0); this.set('goal', `Break every enemy home building · <em>${n} standing</em>` + (sq ? ` · ${['Squad', 'Chorus', 'Swarm'][fac(side)]} ${sq}` : ''), true); }
    else if (g.eco && !g.story) this.set('goal', `${['Break', 'Silence', 'Squash'][fac(foe)]} ${nk > 1 ? 'every ' + BLD[fq].name : 'the ' + BLD[fq].name} · <em>${MAP.hid ? nk ? nk + ' seen' : 'not seen yet' : nk + ' standing'}</em>` + (sq ? ` · ${['Squad', 'Chorus', 'Swarm'][fac(side)]} ${sq}` : ''), true); else if (g.story) { const next = D.objectives().find(o => !o.done); this.set('goal', (next ? next.text : 'Job done') + clock + (sq ? ` · ${['Squad', 'Chorus', 'Swarm'][fac(side)]} ${sq}` : ''), true); } else this.set('goal', `${SIDE.out === 2 ? 'Squash the Mother Caps' : 'Smash the Choir Stones'} · <em>${st} left</em>` + (sq ? ` · Squad ${sq}` : ''), true);
    this.set('qm', `<span class="k" style="font-size:15px">G</span> ${F.voice} <b>${S.auto ? 'Auto' : 'Off'}</b>`, true); this.cls('qm', 'qm c out' + (S.auto ? '' : ' off'));
    // who
    this.set('whoName', UNIT[me.kind].name + (KIT[me.kind] ? ` · ${KIT[me.kind].role}` : ''));   // the role word (stage 9a) shows with the name after a swap
    this.img('whoImg', me.kind); this.set('whoHp', String(Math.max(0, Math.ceil(me.hp))));
    const hpw = Math.max(0, me.hp / me.maxHp * 100).toFixed(0); if (this.cache.get('hpw') !== hpw) { this.cache.set('hpw', hpw); const b = this.$('whoBar'); b.style.width = hpw + '%'; b.style.background = +hpw < 35 ? 'var(--red)' : 'var(--grn)'; }
    // tools
    const rig = isWorker(me.kind), vt = fac(me.team) === 1, gt = fac(me.team) === 2; this.vis('slots', rig); this.vis('ammo', !rig);
    if (rig) this.set('slots', `<div class="${g.tool === 1 ? 'on' : ''}"><b>1</b><span>${KIT[me.kind]?.main.name || 'Drill'}${g.tool === 1 && KIT[me.kind] ? ' · RMB ' + KIT[me.kind].second.name : ''}</span></div><div class="${me.carrying >= g.packCap(me.team) ? 'on' : ''}"><b>${me.carrying}</b><span>/ ${g.packCap(me.team)} ore in the ${gt ? 'belly' : vt ? 'sling' : 'pack'}</span></div><div class="${g.tool === 2 ? 'on' : ''}"><b>2</b><span>${gt ? 'Root' : vt ? 'Grow' : 'Build'}</span></div>`, true);
    else { const W = weaponWords(g); this.set('ammoN', W.n, true); this.cls('ammoN', 'n d out' + (W.low ? ' low' : '')); this.set('ammoL', W.l, true); }
    // The crosshair's four lines (or the ring) sit at the edge of the gun's true spread, worked out from the camera's field of view
    // (src/gunplay.ts). Aimed through iron sights the sight is the mark: the lines only show once the spread opens wider than the sight's ring.
    { const c = cone(g), fov = (cam as THREE.PerspectiveCamera).fov || 68, want = c >= 0 ? conePx(c, fov, this.H) : 5.4 * (1 + g.bloom * .9 + (me.moving ? .12 : 0));
      this.crossG += (want - this.crossG) * .6; const px = this.crossG.toFixed(1), vk = viewKind(g), iron = (vk === 'linesman' || vk === 'patch') && g.ads > .6;
      const sideOn = !!KINDS[me.kind] && !(heldItem(g)?.kind === 'gun') && !g.cmd.on;
      // Options' crosshair (src/options.ts): a shape other than Game default for this body's weapon family is drawn in its own layer, and
      // the game's lines and ring are hidden. The scope stays (it is the sight, not a crosshair). Its gap follows the spread when Show spread is on.
      const scope = vk === 'longshot' && g.ads > .6, shp = scope ? 0 : shapeFor(famOf(vk, KINDS[vk]?.style)), cust = shp > 0;
      this.cls('cross', 'cross' + (sideOn || cust ? ' off' : '') + (vk === 'breacher' || vk === 'gantry' ? ' ring' : iron ? (this.crossG < 9 ? ' sight' : ' sight wide') : scope ? ' scope' : ''));
      { const hc = OPT.hitColor; if (this.cache.get('hitc') !== hc) { this.cache.set('hitc', hc); const e = this.$('hitm').style; if (hc) { e.setProperty('--paper', hc); e.setProperty('--red', hc); } else { e.removeProperty('--paper'); e.removeProperty('--red'); } } }   // Options: hit mark colour
      this.vis('ccross', cust); if (cust) { const sv = crossSvg(shp, Math.max(0, Math.round(this.crossG - 5.4))); if (this.cache.get('ccross') !== sv) { this.cache.set('ccross', sv); this.$('ccross').innerHTML = `<svg viewBox="-60 -60 120 120" width="120" height="120">${sv}</svg>`; } }
      if (this.cache.get('crossG') !== px) { this.cache.set('crossG', px); this.$('cross').style.setProperty('--g', px + 'px'); }
      // A driven Veyl or Gloam fighter has its own crosshair (src/sides/show.ts): its charge, heat or gland, chain and lock, drawn over the middle.
      const sv = sideOn ? sideCross(g, fov, this.H) : ''; this.vis('scross', !!sv); if (sv && this.cache.get('scross') !== sv) { this.cache.set('scross', sv); this.$('scross').innerHTML = `<svg viewBox="-80 -80 160 160" width="160" height="160">${sv}</svg>`; } }
    const building = rig && g.tool === 2, blist = FACTION[me.team].builds; this.vis('build', building);
    if (building) this.set('buildRows', blist.map((k, i) => { const lock = !g.unlocked(k, me.team), miss = g.missing(k, me.team); return `<div class="${i === g.buildSel ? 'on' : ''}${lock ? ' lock' : cash < BLD[k].cost ? ' no' : ''}"><span>${BLD[k].name}<small>${lock ? (miss.length ? 'Needs ' + miss.map(n => BLD[n].name).join(' and ') : 'Not on this job') : BLD[k].blurb}</small></span><span>${lock ? 'locked' : BLD[k].cost + ' ore'}</span></div>`; }).join(''), true);
    this.vis('prompt', !!g.prompt && !building); if (g.prompt) this.set('prompt', g.prompt, true);
    this.set('hint', `<span><span class="k">TAB</span> Swap${g.jumpCd > 0 ? ` <span class="cd">${g.jumpCd.toFixed(1)}s</span>` : ''}</span>` + (g.lastBody?.alive ? (fixedKeys() ? `<span><span class="k">TAB</span> tap: Last body</span>` : `<span><span class="k">Q</span> Last body</span>`) : '') + (g.army(side).some(u => u !== me) ? `<span><span class="k">V</span> ${D.following(S) ? 'Send squad home' : 'Squad on me'}</span><span><span class="k">MMB</span> Send</span>` : '') + (!g.story ? `<span><span class="k">H</span> Scout</span>` : '') + `<span><span class="k">N</span> Command</span><span><span class="k">M</span> Map</span>`, true);
    // squad callout and countdown
    const co = S.callout; this.vis('callout', !!co && !tab);
    if (co) { this.set('callKeys', co.keys.map(k => `<span><b>${k[0]}</b>${k[1]}</span>`).join(''), true); this.set('callWho', co.who); this.set('callText', co.text, true); this.img('callImg', F.lead); this.$('callTm').style.width = Math.max(0, co.t / co.dur * 100) + '%'; }
    const cnt = S.plan?.phase === 'count'; this.vis('count', !!cnt); if (cnt) { this.set('countN', (fac(side) === 2 ? 'SWARM IN ' : fac(side) ? 'SING IN ' : 'GO IN ') + Math.ceil(S.plan!.t)); this.set('countL', S.plan!.label); }
    const raid = !side && !g.eco && D.raidIn < 15 && g.stones().length > 0 && !co && !cnt; this.vis('raid', raid); if (raid) this.set('raid', `Raid in ${Math.max(0, Math.ceil(D.raidIn))} · ${D.raidDir === 'north' ? capW(MAP.flankName) : capW(MAP.road)}`);
    const objs = D.objectives(), teach = g.story ? true : !(objs[0].done && objs[1].done && objs[2].done) && g.time < 600; this.vis('objs', teach && !building && !C.map); if (teach) this.set('objs', `<h6>${g.story ? g.story.tag + ' · ' + g.story.name : fac(side) ? 'First verse' : 'First shift'}</h6>` + objs.map((o, i) => `<div class="${o.done ? 'dn' : i === objs.findIndex(x => !x.done) ? 'nx' : ''}">${o.text}</div>`).join(''), true);
    let boss: Unit | null = null; for (const u of g.units) if (u.alive && (u.kind === 'warden' || u.kind === 'gantry') && u.team !== side && u.pos.distanceTo(me.pos) < 70) { boss = u; break; }
    this.vis('boss', !!boss && !co && !cnt && !raid); if (boss) { this.$('bossHp').style.width = (boss.hp / boss.maxHp * 100).toFixed(1) + '%'; this.$('bossSh').style.width = (boss.shield / boss.maxShield * 100).toFixed(1) + '%'; }
    // jump cards
    if (tab) this.set('cards', g.tabList.length ? g.tabList.map((e, i) => `<div class="card${i === g.tabSel ? ' on' : ''}${e.alert ? ' alert' : ''}"><div class="frame"><img src="${this.portraits[e.unit.kind] || ''}" alt=""></div><div class="n d">${e.label}</div><div class="t">${e.task}</div><div class="bar"><i style="width:${(e.hp * 100).toFixed(0)}%;background:${e.hp < .35 ? 'var(--red)' : 'var(--grn)'}"></i></div><span class="k">${i + 1}</span></div>`).join('') : '<div class="none">Nobody else to jump into yet. Train someone first.</div>', true);
    // effects
    this.dirA = Math.max(0, this.dirA - dt * 1.1); this.$('hurtDir').style.opacity = Math.min(1, this.dirA * 2.2).toFixed(2);   /* held at full for about half a second, then fades */ this.hurtA = Math.max(0, this.hurtA - dt * 1.2); this.$('hurt').style.opacity = (this.hurtA + (me.hp / me.maxHp < .3 ? .25 + Math.sin(now * 6) * .1 : 0)).toFixed(2);
    this.feel(g, cv);   // stage 8b: low health edge, break flash and mark, death card
    this.killTag(g, cam);   // stage 15: the tag over the killer while the body is lost
    if (this.hitT > 0) { this.hitT -= dt; this.$('hitm').style.opacity = this.hitT > 0 ? '1' : '0'; }

    // world-anchored bars
    let bi = 0, li = 0, si = 0;
    // From high up a full-size bar is wider than the body under it, so bars and status tags shrink as the view lifts.
    const zs = cv ? Math.max(.45, 1 - Math.max(0, C.z - .15) * .85) : 1, zsc = zs < .99 ? ` scale(${zs.toFixed(2)})` : '';
    const bar = (p: THREE.Vector3, y: number, frac: number, cls: string) => { if (bi >= this.bars.length) return; V.set(p.x, y, p.z); const q = V.clone(); if (!this.project(q, cam)) return; const b = this.bars[bi]; if (b.className !== cls) b.className = cls; b.hidden = false; b.style.transform = `translate(${V.x.toFixed(1)}px,${V.y.toFixed(1)}px)${zsc}`; this.barFill[bi].style.width = Math.max(0, Math.min(1, frac)) * 100 + '%'; bi++; };
    // A label over a body or building is kept out of the corners the HUD uses: the purse, clock and goal list top right (down to 400) and
    // the minimap top left (down to 240), so a building near the top of the screen does not write over them.
    const lab = (p: THREE.Vector3, y: number, html: string) => { if (li >= this.labs.length) return; const q = new THREE.Vector3(p.x, y, p.z); if (!this.project(q, cam)) return; const l = this.labs[li]; l.hidden = false; const lx = Math.max(150, Math.min(this.W - 150, V.x)); l.style.transform = `translate(${lx.toFixed(1)}px,${Math.max(lx > this.W - 400 ? 400 : lx < 330 ? 240 : 130, V.y).toFixed(1)}px)`; const k = 'l' + li; if (this.cache.get(k) !== html) { this.cache.set(k, html); l.firstElementChild!.innerHTML = html; } li++; };
    if (g.seam) lab(V.set(g.seam.x, 0, g.seam.z).clone(), 3, `<div class="mark ping out">Rich seam · ${Math.round(Math.hypot(g.seam.x - me.pos.x, g.seam.z - me.pos.z))}m</div>`);
    // stage 15: in first person an enemy body near the crosshair (AIM_BAR.deg, out to AIM_BAR.reach m, not behind ground or a wall) shows its
    // health bar and its side's pip even at full health and past the usual 40 m
    const aimOn = !cv && !tab && me.alive && g.staticT <= 0; if (aimOn) { cam.getWorldDirection(AIM_D); AIM_E.setFromMatrixPosition(cam.matrixWorld); }
    for (const u of g.units as Unit[]) {
      if (!u.alive || u === me && !tab && !cv || !u.obj.visible) continue; const d = u.pos.distanceTo(ref), sel = cv && C.sel.has(u);
      const aimed = aimOn && u.team !== g.myTeam && !isFriend(u.team, g.myTeam) && d <= AIM_BAR.reach && aimedAt(g, u);
      if (aimed) { const y = UNIT[u.kind].headY + .75; if (u.maxShield && u.shield > 0) bar(u.pos, y + .22, u.shield / u.maxShield, 'hb s'); bar(u.pos, y, u.hp / u.maxHp, 'hb e pip s' + fac(u.team)); continue; }
      if (u.pilot && u !== me && g.names[u.pilot] && d < (u.team === g.myTeam ? 120 : 30)) lab(u.pos, UNIT[u.kind].headY + 1.25, `<div class="mark out" style="color:var(--yel)">${g.names[u.pilot]}</div>`);
      if (!tab && !sel && d > Math.max(70, cv ? C.h * 2.2 : 0)) continue;
      if (u.status && u.status.length && si < this.sts.length) { const w = statusWords(u); if (w) { V.set(u.pos.x, UNIT[u.kind].headY + 1.15, u.pos.z); if (this.project(V, cam)) { const t = this.sts[si++]; t.hidden = false; t.style.transform = `translate(${V.x.toFixed(1)}px,${V.y.toFixed(1)}px)${zsc}`; const cls = 'st ' + w[1]; if (t.className !== cls) t.className = cls; if (t.textContent !== w[0]) t.textContent = w[0]; } } }
      const hurtU = u.hp < u.maxHp || u.shield < u.maxShield; if (u.team === g.myTeam && !hurtU && !tab && !sel) continue; if (u.team !== g.myTeam && !hurtU && d > 40) continue;
      const y = UNIT[u.kind].headY + .75;
      if (u.maxShield && u.shield > 0) bar(u.pos, y + .22, u.shield / u.maxShield, 'hb s');
      bar(u.pos, y, u.hp / u.maxHp, u.team === g.myTeam ? 'hb' : isFriend(u.team, g.myTeam) ? 'hb f' : 'hb e');
      // Energy, for bodies that cast: under the health bar, own side only.
      { const me2 = u as any; if (me2.maxEnergy > 0 && u.team === g.myTeam) bar(u.pos, y - .2, me2.energy / me2.maxEnergy, 'hb n'); }
    }
    const foeT = foeOf(side), near = g.nearestStone(me.pos), nearHF = g.eco ? g.ownB(FACTION[foeT].hq, false, foeT).filter(b => g.fog.seen(b.pos.x, b.pos.z)).sort((a, b) => a.pos.distanceTo(me.pos) - b.pos.distanceTo(me.pos))[0] : null;
    for (const b of g.buildings as Building[]) {
      if (!b.alive || !b.obj.visible) continue; const d = cv ? 1 : b.pos.distanceTo(me.pos);
      if (!b.built) { bar(b.pos, BLD[b.kind].h + 1.2, b.progress, 'hb big p'); if (d < 60) lab(b.pos, BLD[b.kind].h + 1.6, `<div class="mark" style="color:var(--cyan)">${BLD[b.kind].name} ${Math.floor(b.progress * 100)}%</div>`); }
      else if (b.hp < b.maxHp && (d < 90 || tab)) bar(b.pos, b.h + 1.2, b.hp / b.maxHp, b.team === g.myTeam ? 'hb big' : isFriend(b.team, g.myTeam) ? 'hb big f' : 'hb big e');
      if (cv && b.team === side && b.built) {
        // From above, each of the player's buildings says what it is making, and each base how its seams are worked.
        const q = b.queue, hq = b.kind === FACTION[side].hq, sat = hq ? this.saturation(g, b) : null;
        const parts = [C.selB === b ? BLD[b.kind].name : '', q.length && b.kind !== 'mothercap' ? `${UNIT[q[0].kind].name} ${Math.floor((1 - q[0].t / UNIT[q[0].kind].time) * 100)}%${q.length > 1 ? ' · +' + (q.length - 1) : ''}` : '', sat ? `<span class="sat ${sat.cls}">Workers ${sat.n}/${sat.want} · ${sat.word}</span>` : ''].filter(Boolean);
        if (parts.length && (C.selB === b || d < 200)) lab(b.pos, b.h + 2.4, `<div class="mark plate" style="color:var(--cyan)">${parts.join('<br>')}</div>`);
      }
      if (b.kind === 'wardpylon' && d < 110 && !tab && !building && !cv) lab(b.pos, b.h + 1.6, `<div class="mark out" style="color:var(--cyan)">Ward Pylon · shielding the base</div>`);
      if (!g.eco && b.kind === FACTION[SIDE.out].hq && b.team === SIDE.out && !side && d > 45 && !tab && !building && !cv && g.fog.seen(b.pos.x, b.pos.z)) lab(b.pos, b.h + 2, `<div class="mark out">${b === near ? (SIDE.out === 2 ? 'Mother Caps · ' : 'Choir Stones · ') + Math.round(d) + 'm' : ''}</div>`);
      if (b === nearHF && d > 45 && !tab && !building && !cv) lab(b.pos, b.h + 3, `<div class="mark out">${BLD[b.kind].name} · ${Math.round(d)}m</div>`);
      if (b.kind === FACTION[side].hq && b.team === side && g.time - b.lastHit < 6 && (d > 30 || cv)) lab(b.pos, b.h + 3, `<div class="mark out" style="color:var(--red)">${BLD[b.kind].name} under attack</div>`);
    }
    if (building) { const k = blist[g.buildSel] || blist[0]; lab(g.placePos, BLD[k].h + 1.4, `<div class="tag${g.placeOK ? '' : ' bad'}"><span class="d" style="font-size:30px;color:${g.placeOK ? 'var(--cyan)' : 'var(--red)'}">${BLD[k].name}</span> <span class="d" style="font-size:24px;color:var(--ore);margin-left:14px">${BLD[k].cost} ore</span><div class="c" style="font-size:14px">${g.placeOK ? 'Click place · R rotate · Right-click cancel' : cash < BLD[k].cost ? 'Not enough ore' : 'Can\'t build there'}</div></div>`); }
    if (this.pingT > 0) { this.pingT -= dt; lab(this.pingPos, 1.5, `<div class="mark ping out">${this.pingText}</div>`); }
    for (let i = bi; i < this.bars.length; i++) if (!this.bars[i].hidden) this.bars[i].hidden = true;
    for (let i = li; i < this.labs.length; i++) if (!this.labs[i].hidden) this.labs[i].hidden = true;
    for (let i = si; i < this.sts.length; i++) if (!this.sts[i].hidden) this.sts[i].hidden = true;
    // floating numbers
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]; f.t -= dt; if (f.t <= 0) { f.el.remove(); this.floats.splice(i, 1); continue; }
      const k = 1 - f.t / f.life, q = new THREE.Vector3(f.pos.x, f.pos.y + k * 1.1, f.pos.z);
      if (!this.project(q, cam)) { f.el.style.opacity = '0'; continue; }
      // Words are sized by how far off they are, so one across the yard or under the command view does not cover the bodies it is about.
      const far = Math.max(.3, Math.min(1, 15 / Math.max(1, cam.position.distanceTo(q)))); f.bump = Math.max(0, f.bump - dt * 6);
      const pop = (k < .15 ? .6 + k / .15 * .6 : 1.2 - Math.min(1, (k - .15) * 2) * .2) * far * (1 + f.bump * .25 + Math.min(.4, (f.n - 1) * .06)); f.el.style.opacity = k > .7 ? ((1 - k) / .3).toFixed(2) : '1'; f.el.style.transform = `translate(${V.x.toFixed(1)}px,${V.y.toFixed(1)}px) translate(-50%,-50%) scale(${pop.toFixed(2)}) rotate(-6deg)`;
    }
    this.slim(g, cv);   // slim HUD (stage 7)
    (this.flowS ||= new FlowShow(this.root)).frame(g, cam, this.W, this.H);   // stage 13: scoreboard, pings, call-out wheel, swap choices, the 3-2-1 (src/flowshow.ts)
    // minimap
    this.miniT -= dt; if (this.miniT <= 0) { this.miniT = .12; this.drawMap(g, this.mini, false); if (C.map) this.drawMap(g, this.big || (this.big = (this.$('bigmapC') as HTMLCanvasElement).getContext('2d')!), true); this.crew(g); }
  }

  // ---- stage 8b: the low health edge, a guard breaking, and the death card (src/feel.ts works them out; src/style.css "stage 8b")
  private dcEl: HTMLElement | null = null; private flowS: FlowShow | null = null;
  private feel(g: Game, cv: boolean) {
    const F = feelHud(g), h = this.$('hurt'), r = (n: number) => n.toFixed(2);
    // In first person the red of a hit and the dark of low health are two layers on the screen edge (CSS variables on the hurt layer).
    const fk = flashK(); h.style.setProperty('--hurt', r(this.hurtA * fk)); h.style.setProperty('--low', r(cv ? 0 : F.low * fk));
    { let red = h.querySelector('#lowRed') as HTMLElement | null; if (!red) { red = document.createElement('b'); red.id = 'lowRed'; red.className = 'lowred'; h.appendChild(red); } red.style.opacity = r(cv ? 0 : F.red * fk); }   /* the red edge of low health (stage 14, src/feel.ts LOW_RED) */   /* Options: Screen flash (src/options.ts) */
    const fl = this.$('brkFlash'); if (fl) { const k = F.flash >= 0 ? F.flashK * fk : 0; this.cls('brkFlash', 'brk s' + Math.max(0, F.flash)); fl.style.opacity = r(k); }
    // the shooter's mark round the crosshair for CUE.mark seconds when its hit broke a guard (src/feel.ts)
    this.vis('brkm', F.mark >= 0 && !cv); if (F.mark >= 0) { this.cls('brkm', 'brkm s' + F.mark); this.$('brkm').style.opacity = r(Math.min(1, F.markK * 1.6)); }
    // the charged move on the driver's own screen (stage 14, src/kitshow.ts chargedHud): the screen edge in the family's colour, pulsing, and a
    // card low in the middle with the family and move names and a bar of the time left; the middle of the screen stays clear
    { const q = cv ? null : chargedHud(g); if (q) this.vis('prompt', false);   /* the charged card sits where the prompt does: the prompt waits */ let ce = this.root.querySelector('#chgEdge') as HTMLElement | null, cc = this.root.querySelector('#chgCard') as HTMLElement | null;
      if (q && !ce) { ce = document.createElement('div'); ce.id = 'chgEdge'; ce.className = 'chgedge'; this.root.appendChild(ce); cc = document.createElement('div'); cc.id = 'chgCard'; cc.className = 'chgcard'; this.root.appendChild(cc); }
      if (ce && cc) { ce.hidden = cc.hidden = !q; if (q) { ce.style.setProperty('--cc', q.css); cc.style.setProperty('--cc', q.css); ce.style.opacity = r(Math.min(1, q.edge * Math.max(.35, fk)));
        const key = `${q.fam}|${q.name}|${q.wind ? 1 : q.done ? 2 : 0}|${Math.ceil(q.secs)}`; if (this.cache.get('chg') !== key) { this.cache.set('chg', key); cc.innerHTML = `<b>${q.fam}</b><span>${q.name}</span><em>${q.wind ? 'Starting' : q.done ? 'Done' : `${Math.ceil(q.secs)} s left`}</em><i><u></u></i>`; }
        (cc.querySelector('u') as HTMLElement).style.width = (q.left * 100).toFixed(1) + '%'; } } }
    // the death card, large and centred low (stage 14): who, with what, how far, a weak point or not, the damage both ways and the three biggest sources
    const c = cv ? null : deathCard(g); let e = this.dcEl;
    if (c && !e) { e = this.dcEl = document.createElement('div'); e.id = 'deathcard'; this.root.appendChild(e); }
    if (e) { const lost = !!c && g.staticT > 0 && !!g.me && !g.me.alive, key = c ? c.at + '|' + c.lines.join('|') + (lost ? '|lost' : '') : ''; if (this.cache.get('dc') !== key) { this.cache.set('dc', key); e.className = 'deathcard' + (c ? ' s' + Math.max(0, c.side) : ''); e.innerHTML = ''; if (c) { const [a, ...rest] = c.lines; const b = document.createElement('b'); b.textContent = a; e.appendChild(b); for (const l of rest) { const d = document.createElement('div'); d.textContent = l; e.appendChild(d); } if (lost) { const p = document.createElement('p'); p.textContent = 'Press Space to take the next body now.'; e.appendChild(p); } } } e.hidden = !c; }
  }
  // ---- stage 15: the killer's tag while the body is lost (src/feel.ts deathTag): "KILLER · name · n m" in its side's colour, drawn over
  // everything (so it shows through walls) at the killer's place on the screen; when the killer is off the screen or behind the camera the tag
  // is pinned to the screen's edge (DEATH_VIEW.edge pixels in) in the killer's direction, with an arrow pointing the way.
  private ktEl: HTMLElement | null = null;
  private killTag(g: Game, cam: THREE.Camera) {
    const t = deathTag(g); let e = this.ktEl; if (!t) { if (e && !e.hidden) e.hidden = true; return; }
    if (!e) { e = this.ktEl = document.createElement('div'); e.id = 'killTag'; e.innerHTML = '<i></i><span></span>'; this.root.appendChild(e); }
    const txt = `KILLER · ${t.name} · ${t.dist} m`, sp = e.lastElementChild as HTMLElement; if (sp.textContent !== txt) sp.textContent = txt;
    // the killer in the camera's own space: in front when z is below 0
    cam.updateMatrixWorld(); V.set(t.x, t.y, t.z).applyMatrix4(cam.matrixWorldInverse); const front = V.z < -.1; V.set(t.x, t.y, t.z).project(cam);
    let nx = V.x, ny = V.y; if (!front) { nx = -nx; ny = -ny; if (Math.hypot(nx, ny) < 1e-3) ny = -1; }   // behind: the way to turn is the other side
    const W = this.W, H = this.H, hx = W / 2 - DEATH_VIEW.edgeX, hy = H / 2 - DEATH_VIEW.edgeY; let x = nx * W / 2, y = -ny * H / 2, pin = !front || Math.abs(x) > hx || Math.abs(y) > hy;
    if (pin) { const k = Math.min(hx / Math.max(1e-6, Math.abs(x)), hy / Math.max(1e-6, Math.abs(y))); if (!front || k < 1) { x *= k; y *= k; } }
    const cls = 'killtag s' + t.side + (pin ? ' pin' : ''); if (e.className !== cls) e.className = cls; e.hidden = false;
    e.style.transform = `translate(${(x + W / 2).toFixed(1)}px,${(y + H / 2).toFixed(1)}px)`;
    // the arrow sits just outside the words' box, on the side toward the killer
    { const a = Math.atan2(y, x), c = Math.cos(a), s = Math.sin(a), r = Math.min(sp.offsetWidth / 2 / Math.max(1e-3, Math.abs(c)), sp.offsetHeight / 2 / Math.max(1e-3, Math.abs(s))) + 16;
      (e.firstElementChild as HTMLElement).style.transform = `translate(${(c * r).toFixed(1)}px,${(s * r).toFixed(1)}px) translate(-50%,-50%) rotate(${a.toFixed(3)}rad)`; }
    e.dataset.pin = pin ? '1' : '0';
  }
  /** The death card's text as shown (for the tests): empty when none. */
  deathText() { return this.dcEl && !this.dcEl.hidden ? this.dcEl.innerText || this.dcEl.textContent || '' : ''; }

  // ---- slim HUD (stage 7): what the first person HUD shows, and when. Sizes and places are in src/style.css under "slim HUD".
  /** Set by src/main.ts each frame: 0 while the mouse is captured, 1 while the cursor is free (holding it at a screen edge turns the view), 2 while it is turning the view. */
  edge = 0;
  private sl = { g: null as Game | null, t: 0, open: 0, name: 0, me: -1, key: '', hint: 0, seen: new Set<string>(), seeded: false, m0: 0, counted: false, edge: 0, edgeT: -1, edgeN: 0 };
  /** The kit row sits above the key hint strip (stage 14): the strip wraps to a second line when it has many keys (a seat body with a squad,
   *  say), so its height is read whenever its words change and the row is lifted by that much (--hintH, used in src/style.css). */
  private hintRoom(on: boolean) { if (!on) return; const k = (this.cache.get('hint') || '') + '|' + this.scale; if (this.cache.get('hintRoomK') === k) return; const h = this.$('hint').offsetHeight; if (!h) return; this.cache.set('hintRoomK', k); this.root.style.setProperty('--hintH', h + 'px'); }
  private flag(name: string, on: boolean) { const k = 'f:' + name, v = on ? '1' : '0'; if (this.cache.get(k) === v) return; this.cache.set(k, v); this.root.classList.toggle(name, on); }
  /** Whether the key hints row is showing (src/main.ts and the tests read it). */
  hintsShown = false;
  private slim(g: Game, cv: boolean) {
    const S = this.sl, t = g.time, me = g.me!;
    // a new match (or one started again): everything opens once, the name shows, the hints start over
    if (S.g !== g || t < S.t - 1) { S.g = g; S.open = t + SLIM.open; S.name = t + SLIM.name; S.me = me.id; S.key = ''; S.hint = 0; S.seen.clear(); S.seeded = false; S.m0 = HUDSET.matches; S.counted = false; S.edge = 0; S.edgeT = -1; S.edgeN = 0; }
    S.t = t;
    if (!S.counted && t > SLIM.counts && !this.root.classList.contains('p2')) { S.counted = true; HUDSET.matches++; HUDSET.onCount?.(); }
    if (me.id !== S.me) { S.me = me.id; S.name = t + SLIM.name; }
    // The banner and the objectives open for a few seconds when what they say changes, and while the Show HUD key is held.
    const D = g.dir, pb = D.side(g.myTeam).playbook, key = pb.name + pb.idx + '|' + D.objectives().map(o => o.text + (o.done ? '+' : '')).join('|');
    if (key !== S.key) { if (S.key) S.open = Math.max(S.open, t + SLIM.open); S.key = key; }
    const hold = !cv && g.keys.has('KeyU'), open = hold || t < S.open;
    // Key hints: always, never, or in the first minutes of the first matches and for a while after a key that was not in the row joins it.
    const keys = (this.cache.get('hint') || '').match(/class="k">[^<]+/g) || []; let fresh = false;
    for (const k of keys) if (!S.seen.has(k)) { S.seen.add(k); fresh = true; }
    if (fresh && S.seeded) S.hint = t + SLIM.newHint; if (keys.length) S.seeded = true;
    const mode = HUDSET.hints, hints = hold || mode === 'always' || (mode === 'first' && ((S.m0 < SLIM.hintMatches && t < SLIM.hintMins * 60) || t < S.hint));
    this.hintsShown = hints && !cv;
    // The screen-edge note: when the cursor is first freed, and again briefly when the edge starts turning the view (a few times a match).
    if (this.edge && !S.edge) S.edgeT = t + SLIM.edge; if (this.edge === 2 && S.edge !== 2 && S.edgeN < SLIM.edgeTimes && t > S.edgeT) { S.edgeN++; S.edgeT = t + SLIM.edgeAgain; } S.edge = this.edge;
    this.vis('edgeNote', !!this.edge && t < S.edgeT);
    this.flag('slim', !cv); this.flag('slimo', open); this.flag('named', t < S.name); this.flag('hintson', hints); this.hintRoom(hints); this.flag('teach', this.cache.get('h:objs') === '1' && !g.story);
  }
  // ---- end slim HUD

  private crew(g: Game) {
    const el = this.$('crew'); if (!g.net) { if (!el.hidden) el.hidden = true; return; }
    const html = Object.keys(g.names).map(k => { const id = +k, u = (g.units as Unit[]).find(x => x.alive && x.pilot === id), s = g.score[id] || [0, 0, 0]; return `<div class="${id === g.net!.id ? 'me' : ''}${g.teams[id] ? ' v' : ''}"><b>${g.names[id]}</b><span>${u ? UNIT[u.kind].name : 'Down'}</span><em>${s[0]} kills · ${s[1]} ore</em></div>`; }).join('');
    if (this.cache.get('crew') !== html) { this.cache.set('crew', html); el.innerHTML = html; } el.hidden = false;
  }
  private big: CanvasRenderingContext2D | null = null; private wasMap = false; private face = ''; private bm = { x0: 0, z0: 0, k: 1, l: 0, t: 0, w: 1, h: 1 }; private hatchBig: HTMLCanvasElement | null = null;
  /** The command view's own parts: the cursor, the box being dragged, what is picked, and the full map. */
  private command(g: Game, on: boolean) {
    this.vis('cmdUI', on); if (!on) return; const C = g.cmd, map = C.map;
    this.$('ccur').style.transform = `translate(${C.cx.toFixed(1)}px,${C.cy.toFixed(1)}px)`;
    const bx = C.box; this.vis('cbox', !!bx); if (bx) { const s = this.$('cbox').style; s.left = bx[0] + 'px'; s.top = bx[1] + 'px'; s.width = bx[2] - bx[0] + 'px'; s.height = bx[3] - bx[1] + 'px'; }
    this.vis('bigmap', map); this.vis('cpan', !map); if (map !== this.wasMap) { this.wasMap = map; this.miniT = 0; }
    if (map) { const w = Math.min(this.W - 140, (this.H - 190) / .6923), h = w * .6923, l = (this.W - w) / 2, t = (this.H - h) / 2 - 6, k = `${w.toFixed(0)}|${l.toFixed(0)}|${t.toFixed(0)}`; this.bm.l = l; this.bm.t = t; this.bm.w = w; this.bm.h = h; if (this.cache.get('bmR') !== k) { this.cache.set('bmR', k); const s = this.$('bigmap').style; s.left = l + 'px'; s.top = t + 'px'; s.width = w + 'px'; s.height = h + 'px'; } }
    if (!C.mapPt) C.mapPt = (x, y) => { const m = this.bm, lx = (x - m.l) / m.w * 260, lz = (y - m.t) / m.h * 180; return lx < 0 || lz < 0 || lx > 260 || lz > 180 ? null : [m.x0 + lx / m.k, m.z0 + lz / m.k]; };
    // what is picked
    let html = '';
    if (C.selB) {
      const b = C.selB, q = b.queue, r = C.rally.get(b);
      html = `<h4>${BLD[b.kind].name}</h4><div class="hpl"><i style="width:${(b.hp / b.maxHp * 100).toFixed(0)}%"></i></div>` + (!b.built ? `<p>Going up · ${Math.floor(b.progress * 100)}%</p>` : '');
      // The queue: five slots, the first one filling as it trains. A click on a slot takes it off and pays the ore back.
      if (b.built && g.sells(b) && b.kind !== 'mothercap') html += `<div class="queue">${[0, 1, 2, 3, 4].map(i => { const e = q[i]; return e ? `<div class="qs" data-cb="q:${i}" title="Click to cancel"><img src="${this.portraits[e.kind] || ''}" alt=""><span>${UNIT[e.kind].name}</span>${i === 0 ? `<em><i style="width:${Math.floor((1 - e.t / UNIT[e.kind].time) * 100)}%"></i></em>` : ''}</div>` : '<div class="qs none"></div>'; }).join('')}</div>`;
      if (b.kind === 'mothercap') html += `<p>${b.buds || 0} Bud${b.buds === 1 ? '' : 's'} ripe${q.length ? ` · ${q.length} hatching` : ''}</p>`;
      if (b.built && g.sells(b)) html += `<p>${r ? (r.ore !== undefined ? 'Rally: new workers go to a seam' : r.id ? 'Rally: new bodies go to a body' : 'Rally: new bodies gather at a spot') : 'No rally point: new bodies stay by the door'}<br><b>Right click</b> set the rally point</p>`;
      else if (b.built) html += '<p>Nothing to order here</p>';
    }
    else if (C.sel.size) {
      const by = new Map<Kind, number>(); let hp = 0, max = 0; for (const u of C.sel) { by.set(u.kind, (by.get(u.kind) || 0) + 1); hp += u.hp; max += u.maxHp; }
      const queued = [...C.sel].reduce((n, u) => n + (C.queue.get(u)?.length || 0), 0);
      html = `<h4>${C.sel.size === 1 ? UNIT[[...by.keys()][0]].name : C.sel.size + ' picked'}</h4><div class="hpl"><i style="width:${(hp / Math.max(1, max) * 100).toFixed(0)}%"></i></div>` + (C.sel.size > 1 ? `<div class="kinds">${[...by].map(([k, n]) => `<span>${UNIT[k].name} ×${n}</span>`).join('')}</div>` : '') + `<p><b>Right click</b> go, attack, mine or build${queued ? ` · ${queued} more order${queued > 1 ? 's' : ''} lined up` : ''}<br><b>Shift</b> + right click adds an order after the last one<br><b>Ctrl</b> + a number keeps them as a group</p>`;
    } else {
      const bases = g.ownB(FACTION[g.myTeam].hq, true, g.myTeam).map(b => this.saturation(g, b));
      html = `<h4>Command view</h4><p>Click one of yours, or drag a box round several.<br>Click a building to order from it.<br><b>F1</b> idle worker · <b>F2</b> every fighter</p>` + (bases.length ? `<div class="bases">${bases.map((s, i) => `<span class="sat ${s.cls}">Base ${i + 1}: ${s.n}/${s.want} workers · ${s.word}</span>`).join('')}</div>` : '');
    }
    this.set('cpan', html, true);
    // The command card: one button per order, with its key, greyed with the reason when it cannot be given now.
    const cards = C.card; this.vis('ccard', !map && cards.length > 0);
    if (cards.length) this.set('ccard', cards.map((b, i) => `<div class="cb${b.off ? ' off' : ''}${b.on ? ' on' : ''}${i === C.padFocus ? ' pf' : ''}" data-cb="${b.id}"><span class="k">${keyName(b.key)}</span>${b.icon && this.portraits[b.icon] ? `<img src="${this.portraits[b.icon]}" alt="">` : ''}<b>${b.label}</b><small>${b.off || b.sub}</small></div>`).join(''), true);
    const aim = C.aim; this.set('caim', aim ? (aim.k === 'stake' ? `<b>Click</b> stake out the ${BLD[aim.b].name} · <b>R</b> turn it · <b>Shift</b> keep staking · <b>Right click</b> stop` : `<b>Click</b> ${aim.k === 'move' ? 'where to go' : aim.k === 'patrol' ? 'the far end of the patrol' : aim.k === 'gather' ? 'a seam to work' : aim.k === 'board' ? 'one of our carriers or bunkers to get into' : aim.k === 'ab' ? `where to use ${aim.name}` : 'the rally point: ground, a body or a seam'} · <b>Shift</b> line up more · <b>Right click</b> stop`) : '', true); this.vis('caim', !!aim);
    this.set('cnote', map ? '<b>Click</b> look there · <b>Right click</b> send the picked crew · <b>M</b> close' : `Your crew fight without your bonus while you are up here`, true);
    this.set('ckeysBar', map ? '' : '<span><span class="k">Wheel</span> Zoom, all the way in to jump</span><span><span class="k">MMB</span> Hold to slide</span><span><span class="k">M</span> Map</span>' + (!g.story ? '<span><span class="k">H</span> Scout</span>' : '') + '<span><span class="k">N</span> Back to your body</span>', true);
  }
  /** How a base's seams are worked: two workers a seam is full, three is all a seam can use. */
  saturation(g: Game, hq: Building) {
    const seams = g.ores.filter(o => o.amount > 0 && Math.hypot(o.pos.x - hq.pos.x, o.pos.z - hq.pos.z) < 26), want = seams.length * 2, most = seams.length * 3;
    // The match itself knows which seam each worker is on. A copy of the match (online, or the split screen and Veyl and Gloam skirmishes,
    // which run as a local host) is only sent where each body stands, so there a worker counts when it is at work by one of these seams or
    // within 30 m of this home building and not inside anything.
    const near = (u: Unit) => !u.inside && (Math.hypot(u.pos.x - hq.pos.x, u.pos.z - hq.pos.z) < 30 || seams.some(o => Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) < 6));
    const n = g.units.filter(u => u.alive && u.team === hq.team && isWorker(u.kind) && (g.net ? near(u)
      : (u.node && seams.includes(u.node)) || (u.pref && seams.includes(u.pref)) || (u.state === 'toHQ' && Math.hypot(u.pos.x - hq.pos.x, u.pos.z - hq.pos.z) < 30))).length;
    const cls = !seams.length ? 'dry' : n > most ? 'over' : n >= want ? 'full' : 'short', word = !seams.length ? 'no ore left' : n > most ? `${n - most} too many` : n >= want ? 'full' : `${want - n} short`;
    return { n, want, most, cls, word };
  }
  /** The card button or queue slot under a spot in HUD pixels, by its id, or null. */
  /** A point on the page (CSS pixels) in HUD pixels, where the command view keeps its cursor. */
  toHud(x: number, y: number): [number, number] { const R = this.root.getBoundingClientRect(); return [(x - R.left) / this.scale, (y - R.top) / this.scale]; }
  cardAt(x: number, y: number): string | null {
    if (this.root.hidden) return null; const R = this.root.getBoundingClientRect(), cx = R.left + x * this.scale, cy = R.top + y * this.scale;
    for (const e of this.root.querySelectorAll<HTMLElement>('#cmdUI [data-cb]')) { const r = e.getBoundingClientRect(); if (r.width && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) return e.dataset.cb || null; }
    return null;
  }
  /** The end screen's card: both badges with the loser's stamped, the whole map as it ended, and what was still standing on your side. */
  private endCard(g: Game) {
    const you = g.myTeam, me = fac(you), foeT = enemiesOf(you)[0] ?? foeOf(you), foe = fac(foeT), won = g.won;
    const side = (f: number, mine: boolean) => { const lost = mine ? !won : won; return `${emblem(f)}<i class="stamp${lost ? '' : ' ok'}">${lost ? (mine ? 'Scrapped' : 'Broken') : g.byPoints ? 'On points' : 'Paid'}</i><b>${FACTION[f].name}</b><small>${mine ? 'You' : 'Them'}</small>`; };
    this.$('ecYou').innerHTML = side(me, true); this.$('ecYou').className = 'mc-side you' + (won ? '' : ' lost');
    this.$('ecFoe').innerHTML = side(foe, false); this.$('ecFoe').className = 'mc-side' + (won ? ' lost' : '');
    const m = Math.floor(g.time / 60); this.$('ecTag').textContent = `${MAP.name} · ${m} min`;
    this.preview(g, (this.$('ecMap') as HTMLCanvasElement).getContext('2d')!, you, true);
    const count = new Map<string, number>(); for (const u of g.units) if (u.alive && u.team === you) count.set(u.kind, (count.get(u.kind) || 0) + 1);
    const kinds = [...count].filter(([k]) => this.portraits[k]).sort((a, b) => (isWorker(a[0] as Kind) ? 1 : 0) - (isWorker(b[0] as Kind) ? 1 : 0) || b[1] - a[1]).slice(0, 5);
    this.$('ecCrewL').textContent = kinds.length ? 'Standing at the whistle' : 'Nobody left standing';
    this.$('ecCrew').innerHTML = kinds.map(([k, n]) => `<figure><img src="${this.portraits[k]}" alt=""><figcaption>${UNIT[k as Kind].name} <i>x${n}</i></figcaption></figure>`).join('');
  }
  /** The menu's picture of the map about to be played: the survey sheet with every base, ore field and building on it, as the full map
   *  draws them. On a hidden map only your own end is drawn, framed as the full map frames it before the other base is found. */
  preview(g: Game, c: CanvasRenderingContext2D, you = g.myTeam, all = false) {
    const q = 4; c.setTransform(q, 0, 0, q, 0, 0);
    const hid = !!MAP.hid && !all, [mhx, mhz] = homeXZ(you), reach = Math.hypot(VHOME.x, VHOME.z) + 45;
    const pts = hid ? [[mhx - reach * 1.45, mhz - reach], [mhx + reach * 1.45, mhz + reach]] : [[0, 0], [OUTPOST.x, OUTPOST.z], ...NORTH_PATH, ...(MAP.sites || [])], bx0 = Math.min(...pts.map(p => p[0])) - 26, bx1 = Math.max(...pts.map(p => p[0])) + 26, bz0 = Math.min(...pts.map(p => p[1])) - 22, bz1 = Math.max(...pts.map(p => p[1])) + 22;
    const S = 260, span = Math.max(bx1 - bx0, (bz1 - bz0) / .69), x0 = (bx0 + bx1) / 2 - span / 2, z0 = (bz0 + bz1) / 2 - span * .345, k = S / span, X = (x: number) => (x - x0) * k, Z = (z: number) => (z - z0) * k;
    const near = (x: number, z: number) => !hid || Math.hypot(x - mhx, z - mhz) < 95;
    { const roads = hid ? MAP.roads || [] : [[...roadPt(4), ...roadPt(ROAD.len + 6)]], key = ['p', MAP.name, x0.toFixed(1), z0.toFixed(1), k.toFixed(4), g.props.length, coverLive(g)].join('|');
      let sh = this.sheets[2]; if (!sh || sh.key !== key) sh = this.sheets[2] = { key, cv: drawSheet({ S, H: 180, q, X, Z, k, props: g.props, roads, big: true, title: MAP.name, sub: '', blank: false }) };
      c.drawImage(sh.cv, 0, 0, S, 180); }
    drawGround(c, X, Z, k, g.myTeam, near);
    if (hid) { c.fillStyle = 'rgba(33,22,20,.82)'; c.beginPath(); c.rect(0, 0, S, 180); c.arc(X(mhx), Z(mhz), 95 * k, 0, 7, true); c.fill('evenodd'); }
    for (const o of g.ores) { if (o.amount <= 0 || !near(o.pos.x, o.pos.z)) continue; const ox = X(o.pos.x), oz = Z(o.pos.z), r = 2.4; c.fillStyle = '#b8f58c'; c.strokeStyle = '#0e0d14'; c.lineWidth = .6; c.beginPath(); c.moveTo(ox, oz - r); c.lineTo(ox + r * .8, oz); c.lineTo(ox, oz + r); c.lineTo(ox - r * .8, oz); c.closePath(); c.fill(); c.stroke(); }
    const IC = this.icons, foeCol = ['#35e0c8', '#35e0c8', '#c58bff'];
    for (const b of g.buildings) {
      if (!b.alive || !near(b.pos.x, b.pos.z)) continue; const mine = b.team === you, col = mine ? '#ffc21a' : isFriend(b.team, you) ? FRIEND : foeCol[fac(b.team)];
      const im = IC['b:' + b.kind] as any, size = Math.max(14, (im ? im.half * 2 : Math.max(b.hx, b.hz) * 2.4) * k * 2.4), r = size / 2, x = X(b.pos.x), y = Z(b.pos.z);
      c.save(); c.translate(x, y); c.rotate(-b.obj.rotation.y); c.fillStyle = col; c.strokeStyle = '#0e0d14'; c.lineWidth = .5; c.globalAlpha = .92; c.fillRect(-r * .8, -r * .8, r * 1.6, r * 1.6); c.globalAlpha = 1; c.strokeRect(-r * .8, -r * .8, r * 1.6, r * 1.6); if (im) c.drawImage(im, -r, -r, size, size); c.restore();
    }
    sheetFurniture(c, S, 180, k, MAP.name, (hid ? 'Their end is not on the sheet yet' : 'Charter survey') + ' · grid 50 m');
    const name = (x: number, z: number, t: string, col: string) => { c.font = `700 6.4px ${this.face || (this.face = getComputedStyle(this.root).fontFamily || 'sans-serif')}`; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 2; c.strokeStyle = '#0e0d14'; c.strokeText(t, X(x), Z(z)); c.fillStyle = col; c.fillText(t, X(x), Z(z)); };
    for (const b of g.buildings) { if (!b.alive || b.kind !== FACTION[b.team].hq || !near(b.pos.x, b.pos.z)) continue; const mine = b.team === you; name(b.pos.x, b.pos.z - b.hz - 5 / k, mine ? (all ? 'YOU' : 'YOU START HERE') : isFriend(b.team, you) ? 'ALLY' : all ? 'THEM' : 'THEY START HERE', mine ? '#ffc21a' : isFriend(b.team, you) ? FRIEND : foeCol[fac(b.team)]); }
  }
  private drawMap(g: Game, c: CanvasRenderingContext2D, big: boolean) {
    const q = big ? 4 : 2; c.setTransform(q, 0, 0, q, 0, 0);
    // framed on everything worth finding: the yard, the outpost, both routes and every ore field
    // On a hidden map the frame gives nothing away: before the other base is found it holds only ground your side has seen (below).
    // Once they are found it slides over to sit between the two bases.
    const hid = !!MAP.hid, I = g.intel, mi = I.ix(g.myTeam), knows = I.knows(g.myTeam), [mhx, mhz] = homeXZ(g.myTeam), [fhx, fhz] = homeXZ(foeOf(g.myTeam));
    const reach = Math.hypot(VHOME.x, VHOME.z) + 45, fcx = knows ? (mhx + fhx) / 2 : mhx, fcz = knows ? (mhz + fhz) / 2 : mhz;
    // The frame holds the ground your side has seen (and the other base, once found), with room round it, so your own base is not a speck
    // in a sea of hatching. It only ever widens, in 25 m steps, so the sheet under it is redrawn rarely and the map never jumps about.
    if (hid) { const t = performance.now(); if (!this.seenBox || this.seenBox.g !== g || t - this.seenBox.t > 1000) { const f = g.fog, n = f.n, C = f.cells; let i0 = n, i1 = -1, j0 = n, j1 = -1;
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (C[j * n + i]) { if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
        const q25 = (v: number, up: boolean) => (up ? Math.ceil : Math.floor)(v / 25) * 25, old = this.seenBox?.g === g ? this.seenBox : null;
        let x0 = i1 < 0 ? mhx : f.x0 + i0 * 4, x1 = i1 < 0 ? mhx : f.x0 + (i1 + 1) * 4, z0 = i1 < 0 ? mhz : f.z0 + j0 * 4, z1 = i1 < 0 ? mhz : f.z0 + (j1 + 1) * 4;
        if (knows) { x0 = Math.min(x0, fhx - 30); x1 = Math.max(x1, fhx + 30); z0 = Math.min(z0, fhz - 30); z1 = Math.max(z1, fhz + 30); }   // once found, their base is in the frame too
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = Math.max(x1 - x0 + 120, 220), h = Math.max(z1 - z0 + 90, 150);   // room past the edge to send a scout into
        x0 = q25(cx - w / 2, false); x1 = q25(cx + w / 2, true); z0 = q25(cz - h / 2, false); z1 = q25(cz + h / 2, true);
        if (old) { x0 = Math.min(x0, old.b[0]); x1 = Math.max(x1, old.b[1]); z0 = Math.min(z0, old.b[2]); z1 = Math.max(z1, old.b[3]); }
        this.seenBox = { t, g, b: [x0, x1, z0, z1] }; } }
    const sb = this.seenBox?.b, pts = hid && sb ? [[sb[0] + 26, sb[2] + 22], [sb[1] - 26, sb[3] - 22]] : hid ? [[fcx - reach * 1.45, fcz - reach], [fcx + reach * 1.45, fcz + reach]] : [[0, 0], [OUTPOST.x, OUTPOST.z], ...NORTH_PATH, ...(MAP.sites || [])], bx0 = Math.min(...pts.map(p => p[0])) - 26, bx1 = Math.max(...pts.map(p => p[0])) + 26, bz0 = Math.min(...pts.map(p => p[1])) - 22, bz1 = Math.max(...pts.map(p => p[1])) + 22;
    const S = 260, span = Math.max(bx1 - bx0, (bz1 - bz0) / .69), x0 = (bx0 + bx1) / 2 - span / 2, z0 = (bz0 + bz1) / 2 - span * .345, k = S / span, X = (x: number) => (x - x0) * k, Z = (z: number) => (z - z0) * k;
    const fog = g.fog; fog.update(g, .12);
    // The ground is a surveyor's sheet (src/mapsheet.ts), drawn once for this frame of the map and kept.
    { const roads = hid ? MAP.roads || [] : [[...roadPt(4), ...roadPt(ROAD.len + 6)]], live = g.spires.length + coverLive(g), key = [big, MAP.name, x0.toFixed(1), z0.toFixed(1), k.toFixed(4), live, fac(g.myTeam)].join('|'), slot = big ? 1 : 0;
      let sh = this.sheets[slot]; if (!sh || sh.key !== key) sh = this.sheets[slot] = { key, cv: drawSheet({ S, H: 180, q, X, Z, k, props: g.props, roads, big, title: MAP.name, sub: '', blank: false }) };
      c.drawImage(sh.cv, 0, 0, S, 180); }
    if (!hid) { c.fillStyle = 'rgba(53,224,200,.16)'; c.beginPath(); c.arc(X(OUTPOST.x - 2 * ROAD.dx), Z(OUTPOST.z - 2 * ROAD.dz), 20 * k, 0, 7); c.fill(); }
    c.fillStyle = 'rgba(255,194,26,.13)'; c.beginPath(); c.arc(X(hid ? mhx : 0), Z(hid ? mhz : 0), 30 * k, 0, 7); c.fill();
    drawGround(c, X, Z, k, g.myTeam, (x, z) => fog.seen(x, z));   // terrain (J): high ground, ramps, rock walls, vents, beacons
    // the fog: black where nobody has been, dimmed where nobody is looking now
    { const n = fog.n, cv = this.fogCv || (this.fogCv = document.createElement('canvas')); if (cv.width !== n) { cv.width = cv.height = n; this.fogImg = null; } const cx = cv.getContext('2d')!, img = this.fogImg || (this.fogImg = cx.createImageData(n, n)), d = img.data;
      for (let i = 0; i < fog.cells.length; i++) { const v = fog.cells[i]; d[i * 4] = 22; d[i * 4 + 1] = 15; d[i * 4 + 2] = 14; d[i * 4 + 3] = v === 2 ? 0 : v === 1 ? 105 : 236; }
      cx.putImageData(img, 0, 0);
      // Ground nobody has seen is hatched like the blank part of a survey sheet, rather than left as a black slab.
      const hc = big ? this.hatchBig || (this.hatchBig = document.createElement('canvas')) : this.fogHatch || (this.fogHatch = document.createElement('canvas')); if (hc.width !== S * q) { hc.width = S * q; hc.height = 180 * q; } const hx = hc.getContext('2d')!; hx.setTransform(q, 0, 0, q, 0, 0);
      if (!this.hatchPat) { const t = document.createElement('canvas'); t.width = t.height = 9; const tg = t.getContext('2d')!; tg.fillStyle = '#211614'; tg.fillRect(0, 0, 9, 9); tg.strokeStyle = '#3d2a24'; tg.lineWidth = 1.1; tg.beginPath(); tg.moveTo(-1, 10); tg.lineTo(10, -1); tg.moveTo(-1, 1); tg.lineTo(1, -1); tg.moveTo(8, 10); tg.lineTo(10, 8); tg.stroke(); this.hatchPat = hx.createPattern(t, 'repeat'); }
      hx.globalCompositeOperation = 'source-over'; hx.clearRect(0, 0, S, 180); hx.imageSmoothingEnabled = true; if (hid) { hx.fillStyle = 'rgba(22,15,14,.925)'; hx.fillRect(0, 0, S, 180); hx.clearRect(X(fog.x0), Z(fog.z0), n * 4 * k, n * 4 * k); }   // past the edge of the world is as unknown as anywhere else
      hx.drawImage(cv, X(fog.x0), Z(fog.z0), n * 4 * k, n * 4 * k);
      hx.globalCompositeOperation = 'source-in'; hx.setTransform(1, 0, 0, 1, 0, 0); hx.fillStyle = this.hatchPat || '#211614'; hx.fillRect(0, 0, hc.width, hc.height); c.drawImage(hc, 0, 0, S, 180); }   // hatched in screen pixels, so the rules are as fine on the full map as on the small one
    const sheetSub = ['Ironhold Charter survey', 'Chorus listening chart', 'Root memory'][fac(g.myTeam)] + ' · grid 50 m';
    for (const o of g.ores) { if (o.amount <= 0 || !fog.seen(o.pos.x, o.pos.z)) continue; const ox = X(o.pos.x), oz = Z(o.pos.z), r = big ? 2.4 : 3.4; c.fillStyle = '#b8f58c'; c.strokeStyle = '#0e0d14'; c.lineWidth = big ? .6 : 1; c.beginPath(); c.moveTo(ox, oz - r); c.lineTo(ox + r * .8, oz); c.lineTo(ox, oz + r); c.lineTo(ox - r * .8, oz); c.closePath(); c.fill(); c.stroke(); }
    if (g.loot) lootDots(g, c, X, Z, big);   // guns on the ground, in their grade's colours (src/loot/show.ts)
    c.lineWidth = 1.5; c.strokeStyle = '#0e0d14';
    // Buildings and bodies are small pictures of themselves seen from above (mapIcons in main.ts), each on a pad of its owner's colour.
    // A kind with no picture yet (its art still on the way) keeps the plain square or dot.
    const IC = this.icons, pic = (key: string, x: number, y: number, size: number, rot: number, col: string, dim = false): boolean => {
      const im = IC[key]; if (!im) return false; const r = size / 2, bld = key[1] === ':';
      c.save(); c.translate(x, y); if (rot) c.rotate(rot); c.fillStyle = col; c.strokeStyle = '#0e0d14'; c.lineWidth = big ? .5 : .9; c.globalAlpha = dim ? .55 : .92;
      c.beginPath(); if (bld) c.rect(-r * .8, -r * .8, r * 1.6, r * 1.6); else c.arc(0, 0, r * .72, 0, 7); c.fill(); c.globalAlpha = 1; c.stroke();
      if (dim) c.globalAlpha = .6; c.drawImage(im, -r, -r, size, size); c.restore(); return true; };
    const bSize = (kind: string, hx: number, hz: number) => { const im = IC['b:' + kind] as any; return Math.max(big ? 11 : 14, (im ? im.half * 2 : Math.max(hx, hz) * 2.4) * k * (big ? 1.5 : 1.8)); };
    const uSize = (kind: string) => { const im = IC[kind] as any; return Math.max(big ? 8.5 : 9, Math.min(big ? 18 : 16, (im ? im.half * 2 : 2) * k * (big ? 3.6 : 5))); };
    // Allies' buildings (a team game): in blue, always known.
    for (const b of g.buildings) { if (!b.alive || b.team === g.myTeam || !isFriend(b.team, g.myTeam)) continue; if (pic('b:' + b.kind, X(b.pos.x), Z(b.pos.z), bSize(b.kind, b.hx, b.hz), -b.obj.rotation.y, FRIEND)) continue; const w = Math.max(5, b.hx * 2 * k), h = Math.max(5, b.hz * 2 * k); c.fillStyle = FRIEND; c.fillRect(X(b.pos.x) - w / 2, Z(b.pos.z) - h / 2, w, h); c.strokeRect(X(b.pos.x) - w / 2, Z(b.pos.z) - h / 2, w, h); }
    for (const b of g.buildings) { if (!b.alive || b.team !== g.myTeam) continue; if (pic('b:' + b.kind, X(b.pos.x), Z(b.pos.z), bSize(b.kind, b.hx, b.hz), -b.obj.rotation.y, b.built ? '#ffc21a' : '#7ef0ff', !b.built)) continue; const w = Math.max(5, b.hx * 2 * k), h = Math.max(5, b.hz * 2 * k); c.fillStyle = b.built ? '#ffc21a' : '#7ef0ff'; c.fillRect(X(b.pos.x) - w / 2, Z(b.pos.z) - h / 2, w, h); c.strokeRect(X(b.pos.x) - w / 2, Z(b.pos.z) - h / 2, w, h); }
    // Their buildings are drawn as your side last saw them: a new one shows when somebody looks at it, and a fallen one stays until somebody looks again.
    for (const r of I.seen[mi].values()) { const B = BLD[r.kind], w = Math.max(5, B.hx * 2 * k), h = Math.max(5, B.hz * 2 * k); if (pic('b:' + r.kind, X(r.x), Z(r.z), bSize(r.kind, B.hx, B.hz), 0, r.kind === 'reedgate' ? '#c58bff' : '#35e0c8')) continue; c.fillStyle = r.kind === 'reedgate' ? '#c58bff' : '#35e0c8'; c.fillRect(X(r.x) - w / 2, Z(r.z) - h / 2, w, h); c.strokeRect(X(r.x) - w / 2, Z(r.z) - h / 2, w, h); }
    for (const u of g.units) { if (!u.alive || (u === g.me && !g.cmd.on) || (u.team !== g.myTeam && !isFriend(u.team, g.myTeam) && !fog.sees(u.pos.x, u.pos.z))) continue; const foeU = u.team !== g.myTeam, ally = foeU && isFriend(u.team, g.myTeam); const CS = colorSet(), ucol = ally ? CS.ally : foeU ? (u.kind === 'tender' ? '#c58bff' : CS.foe) : isWorker(u.kind) ? CS.mine : '#f4ead2';   /* Options: colour set (src/options.ts) */ if (u.inside) continue; if (pic(u.kind, X(u.pos.x), Z(u.pos.z), uSize(u.kind), -u.yaw, ucol)) continue; c.fillStyle = ucol; c.beginPath(); c.arc(X(u.pos.x), Z(u.pos.z), u.kind === 'warden' ? 5 : foeU ? 2.6 : 2.2, 0, 7); c.fill(); c.strokeStyle = '#0e0d14'; c.lineWidth = big ? .5 : .9; c.stroke(); }
    if (g.seam) { c.strokeStyle = '#5dff7a'; c.lineWidth = 3; c.beginPath(); c.arc(X(g.seam.x), Z(g.seam.z), 6 + g.time % 1 * 6, 0, 7); c.stroke(); c.fillStyle = '#5dff7a'; c.beginPath(); c.arc(X(g.seam.x), Z(g.seam.z), 3, 0, 7); c.fill(); }
    pingMap(g, c, X, Z);   // stage 13 pings (src/flowshow.ts)
    for (const u of g.units) if (u.alive && u.pilot && u !== g.me && u.team === g.myTeam) { c.fillStyle = '#ffc21a'; c.strokeStyle = '#0e0d14'; c.lineWidth = 1.5; c.beginPath(); c.arc(X(u.pos.x), Z(u.pos.z), 3.6, 0, 7); c.fill(); c.stroke(); }
    const D = g.dir; if (g.myTeam === SIDE.home && !g.eco && (D.raidIn < 15 || D.raidLive) && g.stones().length && Math.floor(performance.now() / 300) % 2) { c.fillStyle = '#ff4b3a'; c.strokeStyle = '#0e0d14'; c.lineWidth = 2; c.beginPath(); { const n = NORTH_PATH.length, p = D.raidDir === 'north' ? [(NORTH_PATH[n - 1][0] + NORTH_PATH[n - 2][0]) / 2, (NORTH_PATH[n - 1][1] + NORTH_PATH[n - 2][1]) / 2] : roadPt(62), a = Math.atan2(-p[1], -p[0]); c.moveTo(X(p[0]) + Math.cos(a) * 9, Z(p[1]) + Math.sin(a) * 9); c.lineTo(X(p[0]) + Math.cos(a + 2.4) * 8, Z(p[1]) + Math.sin(a + 2.4) * 8); c.lineTo(X(p[0]) + Math.cos(a - 2.4) * 8, Z(p[1]) + Math.sin(a - 2.4) * 8); } c.closePath(); c.fill(); c.stroke(); }
    if (this.pingT > 0) { c.strokeStyle = colorSet().ping; c.lineWidth = 2; c.beginPath(); c.arc(X(this.pingPos.x), Z(this.pingPos.z), 5, 0, 7); c.stroke(); }
    if (hid) { const rd = I.read(g.myTeam), txt = knows ? 'THEM: ' + rd.short.toUpperCase() : 'NOT FOUND · H SENDS A SCOUT'; c.fillStyle = 'rgba(14,13,20,.82)'; c.fillRect(0, big ? 172 : 161, S, big ? 8 : 19); c.fillStyle = knows ? '#35e0c8' : '#ffc21a'; c.font = `700 ${big ? 5.6 : 14}px "Barlow Condensed", sans-serif`; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText(txt, big ? 4 : 8, big ? 176.2 : 171); c.textBaseline = 'alphabetic'; }
    const me = g.me, C = g.cmd;
    // picked bodies are ringed, and the ground the command view is looking at is framed
    if (C.on) { c.strokeStyle = '#7ef0ff'; c.lineWidth = big ? .7 : 1; for (const u of C.sel) { c.beginPath(); c.arc(X(u.pos.x), Z(u.pos.z), IC[u.kind] ? uSize(u.kind) * .42 : 4, 0, 7); c.stroke(); } }
    if (C.on && !C.map) { const p = new THREE.Vector3(), pts: number[][] = []; for (const [sx, sy] of [[0, 0], [this.W, 0], [this.W, this.H], [0, this.H]]) if (C.ground(sx, sy, p)) pts.push([X(p.x), Z(p.z)]); if (pts.length === 4) { c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); pts.forEach((pt, i) => i ? c.lineTo(pt[0], pt[1]) : c.moveTo(pt[0], pt[1])); c.closePath(); c.stroke(); } }
    if (me && me.alive && !(C.on && g.net && me.pilot !== g.net.id)) { c.save(); c.translate(X(me.pos.x), Z(me.pos.z)); c.rotate(-g.yaw); c.fillStyle = '#fff'; c.strokeStyle = '#0e0d14'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, 8); c.lineTo(5, -5); c.lineTo(0, -2); c.lineTo(-5, -5); c.closePath(); c.fill(); c.stroke(); c.restore(); }
    // stage 8b: for a few seconds after a death, a line from where the body fell to its killer (only the way the hit came from if the
    // killer could not be seen there), and a cross where it fell
    { const dl = deathLine(g); if (dl) { const x = X(dl.x), z = Z(dl.z), len = Math.hypot(dl.kx - dl.x, dl.kz - dl.z), f = dl.line || len < 1 ? 1 : Math.min(1, 14 / len), kx = X(dl.x + (dl.kx - dl.x) * f), kz = Z(dl.z + (dl.kz - dl.z) * f), s = big ? 2.4 : 3.4;
      c.save(); c.lineCap = 'round'; c.strokeStyle = '#0e0d14'; c.lineWidth = big ? 2.6 : 4; c.beginPath(); c.moveTo(x, z); c.lineTo(kx, kz); c.stroke(); c.strokeStyle = '#ff4b3a'; c.lineWidth = big ? 1.2 : 2; c.setLineDash(dl.line ? [] : [3, 3]); c.beginPath(); c.moveTo(x, z); c.lineTo(kx, kz); c.stroke(); c.setLineDash([]);
      c.lineWidth = big ? 1.2 : 2; c.beginPath(); c.moveTo(x - s, z - s); c.lineTo(x + s, z + s); c.moveTo(x + s, z - s); c.lineTo(x - s, z + s); c.stroke(); if (dl.line) { c.beginPath(); c.arc(kx, kz, s * 1.2, 0, 7); c.stroke(); } c.restore(); } }
    if (!big) return;
    sheetFurniture(c, S, 180, k, MAP.name, sheetSub);
    // the full map names what is on it
    this.bm.x0 = x0; this.bm.z0 = z0; this.bm.k = k;
    const name = (x: number, z: number, t: string, col: string) => { c.font = `700 5.6px ${this.face || (this.face = getComputedStyle(this.root).fontFamily || 'sans-serif')}`; t = t.toUpperCase(); c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 1.8; c.strokeStyle = '#0e0d14'; c.strokeText(t, X(x), Z(z)); c.fillStyle = col; c.fillText(t, X(x), Z(z)); };
    for (const b of g.buildings) { if (!b.alive || b.team !== g.myTeam || b.kind !== FACTION[b.team].hq) continue; name(b.pos.x, b.pos.z - b.hz - 4 / k, BLD[b.kind].name, '#ffc21a'); }
    // theirs as the crew last saw them
    for (const r of I.seen[mi].values()) { if (r.kind !== FACTION[foeOf(g.myTeam)].hq) continue; name(r.x, r.z - BLD[r.kind].hz - 4 / k, 'Enemy ' + BLD[r.kind].name, '#35e0c8'); }
    if (me && me.alive) name(me.pos.x, me.pos.z + 12 / k, g.net?.watch ? g.names[me.pilot] || 'Watching' : 'You', '#fff');
  }
}

/** What a body's statuses say over its head, most telling first, and whether that is bad or good for the body. */
const ST_WORDS: Record<string, [string, string]> = { stun: ['Stunned', 'bad'], root: ['Rooted', 'bad'], blind: ['Blind', 'bad'], slow: ['Slowed', 'bad'], burning: ['Burning', 'bad'], borrowed: ['Taken over', 'bad'], revealed: ['Seen', 'bad'], lifted: ['Lifted', 'bad'], shielded: ['Shielded', 'good'], dug: ['Dug in', 'good'], unseen: ['Hidden', 'good'] };
const ST_ORDER = ['stun', 'borrowed', 'root', 'lifted', 'blind', 'slow', 'burning', 'revealed', 'shielded', 'dug', 'unseen'];
export function statusWords(u: Unit): [string, string] | null {
  const on = (u.status || []).filter(x => x.t > 0).map(x => x.k as string); if (!on.length) return null;
  on.sort((a, b) => ST_ORDER.indexOf(a) - ST_ORDER.indexOf(b));
  const first = ST_WORDS[on[0]] || [on[0], ''], more = on.length > 1 ? ' +' + (on.length - 1) : '';
  return [first[0] + more, first[1]];
}

/** Allies in a team game, on the map and their health bars. */
const FRIEND = '#5ab4ff';

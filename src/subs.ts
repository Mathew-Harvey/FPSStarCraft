// Stage 10 subtitles (Options, Seeing and hearing): spoken lines, and with "Speech and sounds" short bracketed lines for important sounds
// with where they come from ("[footsteps, left]", "[charged move, behind]"), at most three lines at once, under the middle of the screen.
// The sounds come from the placed-sound system in src/audio.ts (HEARD). For show only: the browser's HUD, never the match server.
import { HEARD, type Place } from './audio';
import { OPT } from './options';

/** The words for each sound name the placed-sound system plays (src/audio.ts PLACED and playAt's classes). Anything not named is not
 *  captioned: hits, ricochets and the like come too often to be worth a line. */
export const SOUND_WORDS: Record<string, string> = {
  step: 'footsteps', stepAt: 'footsteps', shot: 'gunfire', turret: 'turret fire', zap: 'gunfire', spit: 'spitting', cannon: 'cannon fire', blast: 'blast', boom: 'explosion',
  dash: 'dash', charge: 'charged move', slash: 'blades', bite: 'biting', throw: 'something thrown', whine: 'incoming', callout: 'callout', hatch: 'hatching', trained: 'new arrival', built: 'building finished',
  'at:world': 'ability', 'at:body': 'charged move', 'at:boom': 'explosion', 'at:gun': 'gunfire',
};
/** How long a line stays (seconds), and the most lines at once. */
export const SUBS = { hold: 2.6, speech: 4.5, most: 3, reach: 45 };
interface Line { key: string; html: string; t: number; snd: boolean }
const lines: Line[] = [];
let shown = '';
/** Where a placed sound is, in words. */
export const sideOf = (p: Place) => (p.front ?? 1) > .55 ? 'ahead' : (p.front ?? 1) < -.55 ? 'behind' : p.pan < 0 ? 'left' : 'right';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function add(key: string, html: string, hold: number, snd: boolean) {
  const old = lines.find(l => l.key === key); if (old) { old.t = Math.max(old.t, hold); old.html = html; return; }
  lines.push({ key, html, t: hold, snd }); while (lines.length > SUBS.most) { const i = lines.findIndex(l => l.snd); lines.splice(i >= 0 ? i : 0, 1); }
}
/** A spoken line (a voice in the feed). */
export function sayLine(who: string, msg: string) { if (OPT.subs < 1 || !msg) return; add('say:' + who + msg, `${who ? `<b>${esc(who)}:</b> ` : ''}${esc(msg)}`, SUBS.speech, false); }
/** A sound heard in first person. */
export function heardLine(name: string, p: Place) {
  if (OPT.subs < 2) return; const w = SOUND_WORDS[name]; if (!w || p.d > SUBS.reach || p.gain < .01) return;
  const side = sideOf(p); add('snd:' + w + side, `[${w}, ${side}]`, SUBS.hold, true);
}
/** Clears every line (a new match, or subtitles switched off). */
export function clearSubs() { lines.length = 0; }
/** Counts the lines down and draws them into `el` (the HUD's subtitle box). */
export function subsFrame(dt: number, el: HTMLElement | null) {
  dt = Math.min(dt, .1);   // a stalled frame (a slow machine, a page in the background) does not take a line away before it was shown
  for (let i = lines.length - 1; i >= 0; i--) { lines[i].t -= dt; if (lines[i].t <= 0) lines.splice(i, 1); }
  if (!el) return; const html = OPT.subs ? lines.map(l => `<div class="${l.snd ? 'snd' : ''}">${l.html}</div>`).join('') : '';
  if (html !== shown) { shown = html; el.innerHTML = html; } el.hidden = !html;
}
/** Starts listening to the placed-sound system. */
export function startSubs() { HEARD.fn = heardLine; }

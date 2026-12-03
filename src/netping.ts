// The delay to the match server, shown while online (stage 12). Every half second the page asks the server for an answer ('pi', with a
// number and the page's own last measured delay); the server answers at once ('po', with the delay each player in the lobby last told it),
// outside the match's ticks, so asking never changes a match or a replay. A question with no answer after a second counts as lost.
// An older server never answers: the page then shows nothing and never warns.
//
// The HUD shows the delay in milliseconds and a mark when questions are being lost, in the bottom left corner above the frame counter
// (Options, Video: Show connection: Off, Number, Number and graph), and a plain warning line while the delay stays over PING.warnMs or the
// loss over PING.warnLoss for PING.warnFor seconds. Show only: nothing here runs on the match server or with no page.
import type { Net } from './net';
import { OPT } from './options';

/** Every dial for the delay read-out. Seconds unless named. */
export const PING = {
  /** How often the page asks. */ every: .5,
  /** A question with no answer after this long is lost. */ lost: 1,
  /** How many of the last questions the loss is counted over. */ keep: 20,
  /** The warning line: delay over this many milliseconds, or loss over this share, for this long. */ warnMs: 150, warnLoss: .05, warnFor: 3,
  /** How many delays the graph shows (one a question). */ graph: 40,
};
interface Ask { n: number; at: number; done: boolean; lost: boolean }
export interface PingState {
  /** Questions not yet answered or lost, and the outcome of the last PING.keep (true lost). */ out: Ask[]; last: boolean[];
  /** The last delay (ms), eased; -1 before the first answer. */ ms: number;
  /** The last few delays for the graph (ms). */ hist: number[];
  /** Whether this server answers at all. */ heard: boolean; next: number; n: number;
  /** Each player's delay as the server last passed it on, by player id (the Tab scoreboard's hook, stage 13). */ peers: Record<number, number>;
  /** Since when (s) the connection has been bad, or -1. */ badSince: number;
}
const S = new WeakMap<Net, PingState>();
export const pingOf = (net: Net) => { let s = S.get(net); if (!s) S.set(net, s = { out: [], last: [], ms: -1, hist: [], heard: false, next: 0, n: 0, peers: {}, badSince: -1 }); return s; };
const now = () => performance.now() / 1000;
/** The share of the last questions that went unanswered (0 before any answer). */
export function lossOf(s: PingState) { if (!s.heard || !s.last.length) return 0; return s.last.filter(x => x).length / s.last.length; }
/** A player's delay as the server passed it on (ms), for the Tab scoreboard when it lands (stage 13); undefined when not known. */
export const peerPing = (net: Net, pid: number) => pingOf(net).peers[pid];

/** Every frame while in a match: ask when it is time, and count the questions that waited too long as lost. */
export function pingTick(net: Net) {
  if (!net.open) return; const s = pingOf(net), t = now();
  for (const a of s.out) if (!a.done && t - a.at > PING.lost) { a.done = a.lost = true; s.last.push(true); }
  s.out = s.out.filter(a => !a.done); while (s.last.length > PING.keep) s.last.shift();
  if (t < s.next) return; s.next = t + PING.every;
  const n = ++s.n; s.out.push({ n, at: t, done: false, lost: false }); net.send({ t: 'pi', n, ms: Math.max(0, Math.round(s.ms)) });
}
/** The server's answer. */
export function pong(net: Net, m: any) {
  const s = pingOf(net), a = s.out.find(x => x.n === m.n); s.heard = true;
  if (m.pp && typeof m.pp === 'object') for (const k of Object.keys(m.pp)) { const v = +m.pp[k]; if (isFinite(v)) s.peers[+k] = v; }
  if (!a || a.done) return; a.done = true; s.last.push(false); while (s.last.length > PING.keep) s.last.shift();
  const ms = (now() - a.at) * 1000; s.ms = s.ms < 0 ? ms : s.ms + (ms - s.ms) * .3; s.hist.push(ms); while (s.hist.length > PING.graph) s.hist.shift();
}
/** The warning line's words, or '' when the connection is fine (or has not been bad for long enough). */
export function warnOf(s: PingState, t = now()) {
  const loss = lossOf(s), bad = s.heard && (s.ms > PING.warnMs || loss > PING.warnLoss);
  if (!bad) { s.badSince = -1; return ''; } if (s.badSince < 0) s.badSince = t; if (t - s.badSince < PING.warnFor) return '';
  return loss > PING.warnLoss ? `Connection is losing packets (${Math.round(loss * 100)}%). Other players may jump about.` : `High delay to the server (${Math.round(s.ms)} ms). Shots and movement may lag.`;
}

/** Every frame: the corner read-out and the warning line, or both hidden when offline or switched off. */
export function pingHud(net: Net | null, live: boolean) {
  if (typeof document === 'undefined') return; const el = document.getElementById('ping'), wl = document.getElementById('pingWarn'); if (!el || !wl) return;
  const s = net && live && net.open ? pingOf(net) : null, mode = OPT.ping;
  if (!s || !s.heard || !mode) { el.hidden = true; wl.hidden = true; return; }
  const loss = lossOf(s); el.hidden = false;
  const txt = `${s.ms < 0 ? '...' : Math.round(s.ms)} ms${loss > 0 ? ` · ${Math.round(loss * 100)}% lost` : ''}`;
  const span = el.querySelector('span') as HTMLElement | null; if (span) span.textContent = txt; else el.textContent = txt;
  el.classList.toggle('bad', s.ms > PING.warnMs || loss > PING.warnLoss);
  const cv = el.querySelector('canvas') as HTMLCanvasElement | null;
  if (cv) { cv.hidden = mode !== 2; if (mode === 2) drawGraph(cv, s); }
  const w = warnOf(s); wl.hidden = !w; if (w) wl.textContent = w;
}
function drawGraph(cv: HTMLCanvasElement, s: PingState) {
  const c = cv.getContext('2d'); if (!c) return; const W = cv.width, H = cv.height, top = Math.max(200, ...s.hist); c.clearRect(0, 0, W, H);
  c.strokeStyle = 'rgba(255,255,255,.25)'; c.beginPath(); const y150 = H - PING.warnMs / top * H; c.moveTo(0, y150); c.lineTo(W, y150); c.stroke();
  c.strokeStyle = '#e8d9b8'; c.beginPath(); s.hist.forEach((v, i) => { const x = i / (PING.graph - 1) * W, y = H - Math.min(1, v / top) * H; i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke();
}

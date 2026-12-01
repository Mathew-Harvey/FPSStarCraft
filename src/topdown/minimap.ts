// The round map in the top left of the command view: the whole world circle (the middle of the map and how far anyone can walk), with
// no skew. The ground is the survey sheet the old map uses, drawn once for the circle and kept; on top, ten times a second, the dark
// where nobody has been, ore, buildings as small squares, bodies as dots, the ground the view is looking at, and red rings where
// something of ours is being hurt. A left click on it looks there and a right click sends the picked crew (command.ts, through
// Command.miniPt). The old rectangle stays in first person, on the full map and with the Classic setting.
import * as THREE from 'three';
import type { Game } from '../game';
import type { Hud } from '../hud';
import { MAP, FACTION, SIDE, NORTH_PATH, roadPt, ROAD, fac, foeOf, isWorker } from '../data';
import { keyName } from '../card';
import { ck } from '../keys';
import { drawSheet } from '../mapsheet';
import { drawMap as drawGround } from '../terrain';
import { isFriend } from '../core/sides';
import { hin, meHurt } from './belt';
import { SW } from './prefs';

const S = 214, Q = 2, INK = '#0e0d14', FRIEND = '#5ab4ff';
interface M { pt: (x: number, y: number) => [number, number] | null; cv: HTMLCanvasElement; c: CanvasRenderingContext2D; note: HTMLElement; sheet: HTMLCanvasElement | null; sf: F | null; key: string; fog: HTMLCanvasElement; img: ImageData | null; on: boolean;
  f: F; R: number; Rt: number; home: [number, number]; at: number; was: number }
const MM = new WeakMap<Hud, M>();
const TMP = new THREE.Vector3();

/** How the circle frames the world (stage J4 of strategy-arpg/gap-round2.md): it holds what is known, not the whole world. `D` is the
 *  farthest own building or ground seen before within MINI.yard times that (round 3: own bodies no longer count, and show as rim arrows
 *  when outside), from the middle of the own home buildings; the radius is 1.25 D, never under
 *  90 m nor over the whole world, worked out once a second and eased at 1.5 a second. The centre slides from the home buildings to the
 *  world's middle as the radius grows to the whole. */
export const MINI = { k: 1.25, min: 90, ease: 1.5, every: 1, sheetPad: 1.12, unknownA: 150, hiddenA: 250, yard: 1.5, min3: 75 };
interface F { ox: number; oz: number; R: number; k: number; X: (x: number) => number; Z: (z: number) => number }
const mk = (ox: number, oz: number, R: number): F => { const k = (S / 2) / R; return { ox, oz, R, k, X: (x: number) => S / 2 + (x - ox) * k, Z: (z: number) => S / 2 + (z - oz) * k }; };
const full = () => (MAP.rad || 200) * 1.03;
/** The whole world circle, as before (the round map with the J4 switch off). */
function whole(): F { const [ox, oz] = MAP.mid || [0, 0]; return mk(ox, oz, full()); }

function setup(hud: Hud, g: Game): M {
  let m = MM.get(hud); if (m) return m; const h = hin(hud), ui = h.$('cmdUI');
  const box = document.createElement('div'); box.className = 'td-mini'; const cv = document.createElement('canvas'); cv.width = cv.height = S * Q; box.appendChild(cv);
  const note = document.createElement('div'); note.className = 'td-mnote';
  ui.insertBefore(note, ui.firstChild); ui.insertBefore(box, ui.firstChild);
  // The command view turns a cursor spot on the circle into a spot on the ground (null off the circle, or while the circle is not up).
  const pt = (x: number, y: number) => { const mm = MM.get(hud); if (!mm || !mm.on) return null; const r = box.getBoundingClientRect(), R = h.root.getBoundingClientRect(), s = h.scale || 1;
    const cx = (r.left - R.left) / s + r.width / s / 2, cy = (r.top - R.top) / s + r.height / s / 2, rad = r.width / s / 2 - 3, dx = x - cx, dy = y - cy; if (!r.width || dx * dx + dy * dy > rad * rad) return null;
    const f = mm.f; return [f.ox + dx / rad * (S / 2) / f.k, f.oz + dy / rad * (S / 2) / f.k] as [number, number]; };
  m = { pt, cv, c: cv.getContext('2d')!, note, sheet: null, sf: null, key: '', fog: document.createElement('canvas'), img: null, on: false, f: whole(), R: 0, Rt: 0, home: [0, 0], at: -9, was: 0 }; MM.set(hud, m);
  return m;
}

/** Called by the HUD where it redraws the minimap (ten times a second). True when the round map is up and drawn, so the old one is skipped. */
export function mini(hud: Hud, g: Game): boolean {
  const C = g.cmd, root = hin(hud).root, on = root.classList.contains('td-round') && C.on && !C.map;
  if (!on) { const m = MM.get(hud); if (m) m.on = false; return false; }
  const m = setup(hud, g); m.on = true; if (C.miniPt !== m.pt) C.miniPt = m.pt; draw(m, hud, g); return true;
}

function draw(m: M, hud: Hud, g: Game) {
  const h = hin(hud), c = m.c, fog = g.fog, team = g.myTeam, C = g.cmd, I = g.intel, mi = I.ix(team), hid = !!MAP.hid;
  fog.update(g, .12);
  const f = m.f = SW.fit ? fit(m, g) : whole(), { X, Z, k } = f;
  c.setTransform(Q, 0, 0, Q, 0, 0); c.clearRect(0, 0, S, S);
  c.save(); c.beginPath(); c.arc(S / 2, S / 2, S / 2, 0, 7); c.clip();
  // the ground, kept
  // the survey sheet is drawn for a frame a little wider than the circle and kept until the radius has changed by a tenth, or the
  // centre has slid so far that the kept sheet would not cover the circle; between redraws it is scaled and moved to fit
  const key = [MAP.name, MAP.mid?.join(), MAP.rad, g.props.length, g.spires.length, fac(team), Math.round(Math.log(f.R) / Math.log(1.1))].join('|');
  const sf0 = m.sf, off = sf0 ? Math.hypot(sf0.ox - f.ox, sf0.oz - f.oz) + f.R > sf0.R * .99 : true;
  if (!m.sheet || m.key !== key || off) { m.key = key; const roads = MAP.roads || [[...roadPt(4), ...roadPt(ROAD.len + 6)]], sf = m.sf = mk(f.ox, f.oz, Math.min(full() * MINI.sheetPad, f.R * MINI.sheetPad));
    m.sheet = drawSheet({ S, H: S, q: Q, X: sf.X, Z: sf.Z, k: sf.k, props: g.props, roads, big: false, title: MAP.name, sub: '', blank: false }); }
  { const sf = m.sf!, sc = k / sf.k; c.drawImage(m.sheet, S / 2 + (sf.ox - f.ox) * k - S / 2 * sc, S / 2 + (sf.oz - f.oz) * k - S / 2 * sc, S * sc, S * sc); }
  drawGround(c, X, Z, k, team, (x, z) => fog.seen(x, z));
  // the dark: unknown ground near black, ground seen before under a veil
  { const n = fog.n, cv = m.fog; if (cv.width !== n) { cv.width = cv.height = n; m.img = null; } const cx = cv.getContext('2d')!, img = m.img || (m.img = cx.createImageData(n, n)), d = img.data;
    for (let i = 0; i < fog.cells.length; i++) { const v = fog.cells[i]; d[i * 4] = 10; d[i * 4 + 1] = 9; d[i * 4 + 2] = 14; d[i * 4 + 3] = v === 2 ? 0 : v === 1 ? 118 : hid ? MINI.hiddenA : SW.fit ? MINI.unknownA : 232; }
    cx.putImageData(img, 0, 0); c.imageSmoothingEnabled = true;
    // past the fog's own square is as unknown as anywhere
    c.fillStyle = 'rgb(10,9,14)'; const fx = X(fog.x0), fz = Z(fog.z0), fw = n * 4 * k; c.beginPath(); c.rect(0, 0, S, S); c.rect(fx, fz, fw, fw); c.fill('evenodd');
    c.drawImage(cv, fx, fz, fw, fw); }
  // ore
  for (const o of g.ores) { if (o.amount <= 0 || !fog.seen(o.pos.x, o.pos.z)) continue; const x = X(o.pos.x), y = Z(o.pos.z), r = 2.6; c.fillStyle = '#b8f58c'; c.strokeStyle = INK; c.lineWidth = .8; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r * .8, y); c.lineTo(x, y + r); c.lineTo(x - r * .8, y); c.closePath(); c.fill(); c.stroke(); }
  // buildings: small squares, ours yellow, allies blue, theirs as the crew last saw them
  const sq = (x: number, y: number, col: string, big: boolean, dim = false) => { const s = big ? 7 : 5; c.globalAlpha = dim ? .6 : 1; c.fillStyle = col; c.fillRect(x - s / 2, y - s / 2, s, s); c.globalAlpha = 1; c.strokeStyle = INK; c.lineWidth = 1; c.strokeRect(x - s / 2, y - s / 2, s, s); };
  for (const b of g.buildings) { if (!b.alive) continue; if (b.team === team) sq(X(b.pos.x), Z(b.pos.z), b.built ? '#ffc21a' : '#7ef0ff', b.kind === FACTION[team].hq, !b.built); else if (isFriend(b.team, team)) sq(X(b.pos.x), Z(b.pos.z), FRIEND, b.kind === FACTION[b.team].hq); }
  for (const r of I.seen[mi].values()) sq(X(r.x), Z(r.z), r.kind === 'reedgate' ? '#c58bff' : '#35e0c8', r.kind === FACTION[foeOf(team)].hq);
  // bodies: dots, ours paper, workers green, foes pink, allies blue; picked ones ringed
  for (const u of g.units) {
    if (!u.alive || u.inside) continue; const foe = u.team !== team, ally = foe && isFriend(u.team, team); if (foe && !ally && !fog.sees(u.pos.x, u.pos.z)) continue;
    const col = ally ? FRIEND : foe ? (u.kind === 'tender' ? '#c58bff' : h.root.ownerDocument.body.classList.contains('cb') ? '#ff9d1a' : '#ff4f9a') : isWorker(u.kind) ? '#8be04e' : '#f4ead2';
    c.fillStyle = col; c.beginPath(); c.arc(X(u.pos.x), Z(u.pos.z), u.kind === 'warden' ? 3.4 : 1.7, 0, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = .7; c.stroke();
  }
  c.strokeStyle = '#7ef0ff'; c.lineWidth = 1.1; for (const u of C.sel) { c.beginPath(); c.arc(X(u.pos.x), Z(u.pos.z), 3.4, 0, 7); c.stroke(); }
  for (const u of g.units) if (u.alive && u.pilot && u !== g.me && u.team === team) { c.fillStyle = '#ffc21a'; c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.arc(X(u.pos.x), Z(u.pos.z), 3, 0, 7); c.fill(); c.stroke(); }
  // the body left behind
  const me = g.me; if (me && me.alive && !(g.net && me.pilot !== g.net.id)) { const hurt = SW.hurt && meHurt(g), ph = hurt ? (performance.now() / 1000 / 1.2) % 1 : 0;
    if (hurt) { c.strokeStyle = `rgba(255,75,58,${(1 - ph).toFixed(2)})`; c.lineWidth = 2; c.beginPath(); c.arc(X(me.pos.x), Z(me.pos.z), 6 + ph * 9, 0, 7); c.stroke(); }
    c.save(); c.translate(X(me.pos.x), Z(me.pos.z)); c.rotate(-g.yaw); if (hurt) c.scale(1 + .35 * Math.sin(ph * Math.PI), 1 + .35 * Math.sin(ph * Math.PI)); c.fillStyle = hurt && ph < .5 ? '#ffb0a6' : '#fff'; c.strokeStyle = INK; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, 6); c.lineTo(4, -4); c.lineTo(0, -1.5); c.lineTo(-4, -4); c.closePath(); c.fill(); c.stroke(); c.restore(); }
  // what wants looking at: a hurt spot (three seconds), pings, a raid coming
  const t = performance.now() / 1000, a = C.alert;
  if (a && g.time - a.t < 3) { const ph = (t * 1.6) % 1; c.strokeStyle = `rgba(255,75,58,${1 - ph})`; c.lineWidth = 2.2; c.beginPath(); c.arc(X(a.x), Z(a.z), 4 + ph * 10, 0, 7); c.stroke(); c.strokeStyle = '#ff4b3a'; c.lineWidth = 1.5; c.beginPath(); c.arc(X(a.x), Z(a.z), 4, 0, 7); c.stroke(); }
  for (const p of g.pings) { c.strokeStyle = '#ffc21a'; c.lineWidth = 1.8; c.beginPath(); c.arc(X(p.x), Z(p.z), 3 + (8 - p.t) % 1 * 6, 0, 7); c.stroke(); }
  if (g.seam) { c.strokeStyle = '#5dff7a'; c.lineWidth = 2; c.beginPath(); c.arc(X(g.seam.x), Z(g.seam.z), 4 + g.time % 1 * 5, 0, 7); c.stroke(); }
  const D = g.dir; if (team === SIDE.home && !g.eco && (D.raidIn < 15 || D.raidLive) && g.stones().length && Math.floor(t / .3) % 2) { const n = NORTH_PATH.length, p = D.raidDir === 'north' ? [(NORTH_PATH[n - 1][0] + NORTH_PATH[n - 2][0]) / 2, (NORTH_PATH[n - 1][1] + NORTH_PATH[n - 2][1]) / 2] : roadPt(62), an = Math.atan2(-p[1], -p[0]), x = X(p[0]), y = Z(p[1]);
    c.fillStyle = '#ff4b3a'; c.strokeStyle = INK; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x + Math.cos(an) * 7, y + Math.sin(an) * 7); c.lineTo(x + Math.cos(an + 2.4) * 6, y + Math.sin(an + 2.4) * 6); c.lineTo(x + Math.cos(an - 2.4) * 6, y + Math.sin(an - 2.4) * 6); c.closePath(); c.fill(); c.stroke(); }
  // the ground the view is looking at
  { const pts: number[][] = [], W = h.W, H = h.H; for (const [sx, sy] of [[0, 0], [W, 0], [W, H], [0, H]]) if (C.ground(sx, sy, TMP)) pts.push([X(TMP.x), Z(TMP.z)]);
    if (pts.length === 4) { c.strokeStyle = INK; c.lineWidth = 3; c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 1.3; c.stroke(); } }
  c.restore();
  // own bodies outside the circle (scouts, a far push): a small arrow on the rim pointing their way, at most one per 64th of a turn
  if (SW.fit && SW.mini3 !== 0) { const seen = new Set<number>(), out = (x: number, y: number, col: string) => { const dx = x - S / 2, dy = y - S / 2, d = Math.hypot(dx, dy); if (d <= S / 2 - 4) return; const a = Math.atan2(dy, dx), key = Math.round(a / (Math.PI / 32)); if (seen.has(key)) return; seen.add(key);
      const r = S / 2 - 6, px = S / 2 + Math.cos(a) * r, py = S / 2 + Math.sin(a) * r; c.save(); c.translate(px, py); c.rotate(a); c.fillStyle = col; c.strokeStyle = INK; c.lineWidth = 1.1; c.lineJoin = 'round'; c.beginPath(); c.moveTo(4.5, 0); c.lineTo(-3, 3.6); c.lineTo(-1.5, 0); c.lineTo(-3, -3.6); c.closePath(); c.fill(); c.stroke(); c.restore(); };
    if (a && g.time - a.t < 3) out(X(a.x), Z(a.z), '#ff4b3a');   // a hurt spot past the rim, first so it wins its place
    if (me && me.alive && !(g.net && me.pilot !== g.net.id)) out(X(me.pos.x), Z(me.pos.z), '#fff');
    for (const u of g.units) if (u.alive && !u.inside && u.team === team && u !== me) out(X(u.pos.x), Z(u.pos.z), isWorker(u.kind) ? '#8be04e' : '#f4ead2'); }
  // a faint compass ring just inside the edge
  c.strokeStyle = 'rgba(244,234,210,.35)'; c.lineWidth = 1; c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 7, 0, 7); c.stroke();
  c.fillStyle = INK; c.beginPath(); c.moveTo(S / 2, 2); c.lineTo(S / 2 + 5, 11); c.lineTo(S / 2 - 5, 11); c.closePath(); c.fill(); c.fillStyle = '#f4ead2'; c.beginPath(); c.moveTo(S / 2, 4); c.lineTo(S / 2 + 3, 9.5); c.lineTo(S / 2 - 3, 9.5); c.closePath(); c.fill();
  // on a hidden map, what is known of them, under the circle
  const txt = hid ? (I.knows(team) ? 'Them: ' + I.read(team).short : `Not found · ${keyName(ck('scout'))} sends a scout`) : '';
  if (m.note.textContent !== txt) m.note.textContent = txt; m.note.classList.toggle('on', !!txt);
}

/** The frame that holds what is known (see MINI), eased toward its target, which is worked out once a second. */
function fit(m: M, g: Game): F {
  const now = performance.now() / 1000, dt = Math.max(0, Math.min(1, now - (m.was || now))); m.was = now;
  const team = g.myTeam, Rf = full(), [mx, mz] = MAP.mid || [0, 0];
  // round 3: with the yard alone setting the frame the floor is 75 m (a Vast map's yard at 4 min is about 45 m across: 64 px, not 53)
  const lo = SW.mini3 !== 0 ? MINI.min3 : MINI.min;
  if (now - m.at >= MINI.every || !m.R) {
    m.at = now; const hqs = g.buildings.filter(b => b.alive && b.team === team && b.kind === FACTION[team].hq);
    let hx = 0, hz = 0; if (hqs.length) { for (const b of hqs) { hx += b.pos.x; hz += b.pos.z; } hx /= hqs.length; hz /= hqs.length; } else if (g.me) { hx = g.me.pos.x; hz = g.me.pos.z; } else { hx = mx; hz = mz; }
    m.home = [hx, hz]; let D2 = 0; const far = (x: number, z: number) => { const d = (x - hx) * (x - hx) + (z - hz) * (z - hz); if (d > D2) D2 = d; };
    for (const b of g.buildings) if (b.alive && b.team === team) far(b.pos.x, b.pos.z);
    const fog = g.fog, n = fog.n, cs = 4;
    if (SW.mini3 !== 0) {
      // round 3 (stage N4): the yard sets the frame, not the scouts. Ground seen before counts only within 1.5 times the farthest own
      // building; bodies do not count at all (one far scout made the yard a 30 px blob). Bodies outside the circle show as arrows on its rim.
      const lim2 = D2 * MINI.yard * MINI.yard;
      for (let i = 0; i < fog.cells.length; i++) if (fog.cells[i]) { const x = fog.x0 + (i % n + .5) * cs, z = fog.z0 + (Math.floor(i / n) + .5) * cs; if ((x - hx) * (x - hx) + (z - hz) * (z - hz) <= lim2) far(x, z); }
    } else {
      for (const u of g.units) if (u.alive && u.team === team) far(u.pos.x, u.pos.z);
      for (let i = 0; i < fog.cells.length; i++) if (fog.cells[i]) far(fog.x0 + (i % n + .5) * cs, fog.z0 + (Math.floor(i / n) + .5) * cs);
    }
    m.Rt = Math.max(lo, Math.min(Rf, MINI.k * Math.sqrt(D2))); if (!m.R) m.R = m.Rt;
  }
  m.R += (m.Rt - m.R) * Math.min(1, MINI.ease * dt);
  const t = Rf > lo ? Math.max(0, Math.min(1, (m.R - lo) / (Rf - lo))) : 1, ox = m.home[0] + (mx - m.home[0]) * t, oz = m.home[1] + (mz - m.home[1]) * t;
  (globalThis as any).__oreMini = { R: +m.R.toFixed(1), Rt: +m.Rt.toFixed(1), full: +Rf.toFixed(1), ox: +ox.toFixed(1), oz: +oz.toFixed(1) };
  return mk(ox, oz, m.R);
}

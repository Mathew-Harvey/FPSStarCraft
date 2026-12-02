// Match flow in first person (stage 13), the part that is drawn: the scoreboard while its key is held, ping marks in the world and on
// the minimap, the call-out wheel, the "Swap to" choices under the death card, the 3-2-1 at the start, and the best moment replay at the
// end. src/flow.ts works out what these say. All of it is for show: nothing here is made on a server or host (g.evq) or without a page,
// nothing is made before it is first needed, and nothing here changes the match.
import * as THREE from 'three';
import type { Game } from './game';
import { UNIT, FACTION, fac, type Unit } from './data';
import { peerPing, pingOf } from './netping';
import { colorSet, OPT } from './options';
import { fk, keyText, useId } from './keys';
import { sfx } from './audio';
import { board, pingsNow, wheelOf, CALLS, callText, swapChoices, swapSel, bestOf, BEST, COUNT, holdOf, shows, type Best, type Ping, type Pose } from './flow';
import { flashLamp } from './light';

/** The keys, by the ids they are bound under (src/keys.ts FP_BINDS): hold for the scoreboard, tap for a ping, hold for the call-out wheel. */
export const FLOW_KEYS = { board: 'CapsLock', ping: 'KeyB', wheel: 'Digit5' };
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const V = new THREE.Vector3();
const SIDE_CLS = ['s0', 's1', 's2'];
/** Where a ping mark keeps off the crosshair (stage 15): a mark within `wide` HUD pixels (of 1600 x 900) left or right of the middle and
 *  `clear` above or below it is drawn with its words ending `clear` pixels above the middle (its icon over them), not on the crosshair. */
export const PING_SHOW = { wide: 170, clear: 44 };
/** A short word for each kind of mark, drawn in its icon. */
const ICON: Record<string, string> = { foe: '!', bld: '#', drop: '+', ground: 'v', ore: 'o' };

/** One HUD's flow parts (split screen has two HUDs). */
export class FlowShow {
  private el = new Map<string, HTMLElement>(); private marks: HTMLElement[] = []; private cache = new Map<string, string>();
  constructor(private root: HTMLElement) { }
  private part(id: string, cls: string, parent: HTMLElement = this.root): HTMLElement { let e = this.el.get(id); if (!e) { e = document.createElement('div'); e.className = cls; e.dataset.flow = id; e.hidden = true; parent.appendChild(e); this.el.set(id, e); } return e; }
  private html(e: HTMLElement, k: string, v: string) { if (this.cache.get(k) === v) return; this.cache.set(k, v); e.innerHTML = v; }
  private show(e: HTMLElement | undefined, on: boolean) { if (e && e.hidden === on) e.hidden = !on; }
  /** Each frame from Hud.update. `W` and `H` are the HUD's own size in its pixels. */
  frame(g: Game, cam: THREE.Camera, W: number, H: number) {
    if (!shows(g)) return; const me = g.me; if (!me) return;
    const play = g.phase === 'play', cv = g.cmd.on;
    // the scoreboard: while its key is held
    const held = play && g.keys.has(FLOW_KEYS.board); if (held || this.el.has('board')) this.board(g, held);
    // ping marks: in the world (first person) with a distance; the minimap draws its own (pingMap)
    const list = play && !g.tab ? pingsNow(g) : [], anchors = this.root.querySelector('#anchors') as HTMLElement | null; let n = 0;
    if (list.length && anchors && !cv) for (const p of list) { if (n >= 12) break; const y = p.kind === 'foe' ? (UNIT[(g.units.find(u => u.id === p.tid) as Unit | undefined)?.kind || 'linesman']?.headY ?? 2) + 1.4 : p.kind === 'bld' ? 6 : 1.6;
      V.set(p.x, (g.units.find(u => u.id === p.tid)?.pos.y ?? 0) + y, p.z).project(cam); if (V.z > 1 || V.z < -1) continue; const x = Math.max(110, Math.min(W - 110, (V.x * .5 + .5) * W)); let yy = (-Math.max(-.92, Math.min(.92, V.y)) * .5 + .5) * H;
      // a mark over the crosshair is lifted clear of it (stage 15): its words end PING_SHOW.clear HUD pixels above the middle of the screen
      if (Math.abs(x - W / 2) < PING_SHOW.wide && yy > H / 2 - PING_SHOW.clear && yy < H / 2 + PING_SHOW.clear) yy = H / 2 - PING_SHOW.clear;
      const e = this.marks[n] || (this.marks[n] = (() => { const d = document.createElement('div'); d.className = 'fping'; anchors.appendChild(d); return d; })()); n++;
      const d = Math.round(Math.hypot(p.x - me.pos.x, p.z - me.pos.z)), cls = `fping k-${p.kind}${p.danger ? ' danger' : ''}`; if (e.className !== cls) e.className = cls;
      const CS = colorSet(), col = p.danger || p.kind === 'foe' ? CS.foe : CS.ping; e.style.setProperty('--pc', col); e.style.transform = `translate(${x.toFixed(1)}px,${yy.toFixed(1)}px)`;
      this.html(e, 'm' + (n - 1), `<i>${p.danger ? '!!' : ICON[p.kind]}</i><span>${esc(p.danger ? 'Danger' : p.text.replace(/ \(squad sent\)$/, ''))} · ${d} m</span>`); e.hidden = false; }
    for (let i = n; i < this.marks.length; i++) this.show(this.marks[i], false);
    // the call-out wheel, while its key is held
    const w = wheelOf(g); if (w.open || this.el.has('wheel')) this.wheel(g, w.open && play, w.sel);
    // the next body, under the death card while the body is lost
    const dead = play && !cv && g.staticT > 0; if (dead || this.el.has('swap')) this.swap(g, dead);
    // the 3-2-1 at the start
    const ct = play && !cv ? countOf(g) : null; if (ct || this.el.has('count')) this.count(g, ct);
  }
  private board(g: Game, on: boolean) {
    const e = this.part('board', 'fboard'); this.show(e, on); if (!on) return;
    const net = g.net, B = board(g, pid => { if (!net) return -1; const v = pid === net.id ? pingOf(net).ms : peerPing(net, pid); return typeof v === 'number' && v >= 0 ? Math.round(v) : -1; }), CS = colorSet();
    const dl = B.rows.some(r => r.ping >= 0);   // the delay column only when a player has one (online, not split screen or offline)
    const num = (n: number) => n >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n));
    const rows = B.rows.map(r => `<tr class="${SIDE_CLS[r.side]}${r.me ? ' me' : ''}${r.bot ? ' bot' : ''}"><td class="nm"><i style="background:${r.me ? CS.mine : r.team === g.myTeam || !r.bot && g.teams?.[r.pid] === g.myTeam ? CS.ally : CS.foe}"></i>${esc(r.name)}</td><td>${esc(FACTION[r.team]?.short || '')}</td><td>${esc(r.body)}</td><td>${r.s.k}</td><td>${r.s.d}</td><td>${num(r.s.dmg)}</td><td>${num(r.s.heal)}</td><td>${num(r.s.ore)}</td><td>${r.s.bk}</td><td>${r.meter >= 0 ? `<b class="mtr"><u style="width:${r.meter}%;background:${CS.charged}"></u></b>${r.meter}%` : ''}</td>${dl ? `<td>${r.ping >= 0 ? r.ping + ' ms' : ''}</td>` : ''}</tr>`).join('');
    const sup = B.supply.map(s => `<span class="${SIDE_CLS[s.side]}">${esc(s.name)} supply <b>${s.used}/${s.cap}</b></span>`).join('');
    this.html(e, 'board', `<h3 class="${SIDE_CLS[B.side]}">Scoreboard</h3><table><thead><tr><th>Player</th><th>Side</th><th>Body</th><th>Kills</th><th>Deaths</th><th>Damage</th><th>Healing</th><th>Ore</th><th>Buildings</th><th>Charged move</th>${dl ? '<th>Delay</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>`
      + `<div class="fbfoot"><span>Clock <b>${B.clock}</b></span>${sup}</div>${B.goal ? `<div class="fbgoal">${esc(B.goal)}</div>` : ''}`);
    e.className = 'fboard ' + SIDE_CLS[B.side];
  }
  private wheel(g: Game, on: boolean, sel: number) {
    const e = this.part('wheel', 'fwheel'); this.show(e, on); if (!on) return;
    const items = CALLS.map((_, i) => { const a = i * Math.PI / 4, x = Math.sin(a) * 230, y = -Math.cos(a) * 165; return `<div class="fw${i === sel ? ' on' : ''}" style="transform:translate(${x.toFixed(0)}px,${y.toFixed(0)}px) translate(-50%,-50%)">${esc(callText(g, i))}</div>`; }).join('');
    this.html(e, 'wheel', `${items}<div class="fwmid">${sel >= 0 ? 'Let go to send' : 'Move the mouse to pick'}</div>`); e.className = 'fwheel ' + SIDE_CLS[fac(g.myTeam)];
  }
  private swap(g: Game, on: boolean) {
    const e = this.part('swap', 'fswap'); const list = on ? swapChoices(g) : []; this.show(e, on && list.length > 0); if (!on || !list.length) return;
    const me = g.me!, sel = swapSel(g), use = keyText(fk(useId()));
    this.html(e, 'swap', `<b>Swap to</b>${list.map((u, i) => `<div class="${i === sel ? 'on' : ''}"><span class="k">${i + 1}</span>${esc(UNIT[u.kind]?.name || u.kind)} <small>${Math.round(u.pos.distanceTo(me.pos))} m · ${Math.round(u.hp / u.maxHp * 100)}%</small></div>`).join('')}<p><span class="k">${esc(use)}</span> or <span class="k">Space</span> take it now · wheel or number picks</p>`);
    e.className = 'fswap ' + SIDE_CLS[fac(g.myTeam)];
  }
  private count(g: Game, c: { n: number; k: number } | null) {
    const e = this.part('count', 'fcount'); this.show(e, !!c); if (!c) return;
    const t = c.n > 0 ? String(c.n) : 'Go'; if (this.cache.get('cn') !== t) { this.cache.set('cn', t); e.textContent = t; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; sfx.count(c.n, fac(g.myTeam)); }
    e.className = 'fcount ' + SIDE_CLS[fac(g.myTeam)];
  }
}
/** The 3-2-1: the number showing (3, 2, 1, then 0 for "Go") while a person's match holds at its start, else null. Off in Options (OPT.count). */
export function countOf(g: Game): { n: number; k: number } | null {
  // only a match that held for it (src/flow.ts holdMatch): never in the practice range or online. The numbers count the hold down; "Go"
  // shows for COUNT.go seconds once the match clock runs.
  const h = holdOf(g); if (!OPT.count || h === null) return null;
  if (h > 0) return { n: Math.min(3, Math.ceil(h / COUNT.step)), k: COUNT.step - (h % COUNT.step || COUNT.step) };
  return g.time < COUNT.go ? { n: 0, k: g.time } : null;
}
/** The minimap's marks (Hud.drawMap): a ring for each ping, the enemy ones in the enemy colour. */
export function pingMap(g: Game, c: CanvasRenderingContext2D, X: (x: number) => number, Z: (z: number) => number) {
  if (!shows(g)) return; const list = pingsNow(g); if (!list.length) return; const CS = colorSet(), t = g.pipe.time;
  for (const p of list) { c.strokeStyle = p.danger || p.kind === 'foe' ? CS.foe : CS.ping; c.lineWidth = p.danger ? 3.2 : 2.4; c.beginPath(); c.arc(X(p.x), Z(p.z), 4 + (t - p.at) % 1 * 7, 0, 7); c.stroke(); c.fillStyle = c.strokeStyle; c.beginPath(); c.arc(X(p.x), Z(p.z), 2.4, 0, 7); c.fill(); }
}

// ---------------------------------------------------------------- the best moment replay
/** A recorded body brought back for the replay: its figure (the same model the match draws for its kind) and a stand-in record that
 *  poseGhost reads, so it walks, aims, swings and flashes as it did. */
interface Ghost { o: THREE.Object3D; u: Unit; dead: number }
interface Play { g: Game; best: Best; t: number; hold: number; bare?: boolean; ghosts: Map<number, Ghost>; hidden: THREE.Object3D[]; el: HTMLElement; done: () => void; kills: number; at: number; vm: Map<string, boolean> }
const PLAY = new WeakMap<Game, Play>();
/** True while the best moment replay is showing for this game. */
export const replaying = (g: Game) => PLAY.has(g);
/** At the end of a match with a person in it: plays the best moment if there is one and Options allows (OPT.best). `done` is called when it
 *  ends or is skipped, at once when there is nothing to play. Returns true when it started. */
export function playBest(g: Game, host: HTMLElement, done: () => void): boolean {
  const b = OPT.best && shows(g) ? bestOf(g) : null; if (!b || b.frames.length < 2) { done(); return false; }
  const el = document.createElement('div'); el.className = 'fbest ' + SIDE_CLS[b.side]; el.id = 'bestPlay';
  const name = UNIT[b.kind]?.name || 'Your body', what = b.what || '';
  el.innerHTML = `<div class="fbcard"><small>Best moment</small><b>${esc(name)}</b><span>${esc(what)}${b.kills ? ` · ${b.kills} kill${b.kills > 1 ? 's' : ''}` : ''}</span></div><div class="fbk" id="bestKills"></div><div class="fbbar"><u></u></div><button type="button" class="mini-btn fbskip" id="bestSkip">Skip (Space)</button>`;
  host.appendChild(el);
  const p: Play = { g, best: b, t: 0, hold: -1, ghosts: new Map(), hidden: [], el, done, kills: 0, at: b.frames[0].t, vm: new Map() };
  for (const k in g.vm) p.vm.set(k, g.vm[k].visible);
  for (const u of g.units) if (u.obj.visible) { u.obj.visible = false; p.hidden.push(u.obj); }
  PLAY.set(g, p); (el.querySelector('#bestSkip') as HTMLElement).onclick = () => stopBest(g); return true;
}
/** For the tests and pictures: holds the replay at `t` seconds in (the shots of the last 0.12 s before it are drawn again each frame), or
 *  lets it run on with a negative `t`. With `bare`, the replay draws no shots, hits, deaths or view model (as it was before stage 14). */
export function holdBest(g: Game, t: number, bare = false) { const p = PLAY.get(g); if (!p) return false; p.hold = t; p.bare = bare; return true; }
/** Ends the replay (skipped or run out): the ghost bodies go, the real ones come back, and the caller's `done` runs. */
export function stopBest(g: Game) {
  const p = PLAY.get(g); if (!p) return; PLAY.delete(g);
  for (const h of p.ghosts.values()) g.scene.remove(h.o); for (const o of p.hidden) o.visible = true; for (const [k, v] of p.vm) if (g.vm[k]) g.vm[k].visible = v; p.el.remove(); p.done();
}
/** Each frame while the replay shows (from Game.render): moves the camera and the ghost bodies to the recorded frame and draws. */
export function bestFrame(g: Game, dt: number): boolean {
  const p = PLAY.get(g); if (!p) return false; const F = p.best.frames, t0 = F[0].t, len = F[F.length - 1].t - t0; if (p.hold >= 0) { p.t = p.hold; p.at = Math.min(p.at, t0 + p.hold - .12); } else p.t += dt;
  if (p.t >= len || p.t >= BEST.len + 1) { stopBest(g); return false; }
  const at = t0 + p.t; let i = 0; while (i < F.length - 2 && F[i + 1].t < at) i++; const a = F[i], b = F[i + 1], k = Math.max(0, Math.min(1, (at - a.t) / Math.max(1e-3, b.t - a.t)));
  const cam = g.cam; cam.position.set(a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k, a.p[2] + (b.p[2] - a.p[2]) * k);
  cam.quaternion.set(a.q[0], a.q[1], a.q[2], a.q[3]).slerp(new THREE.Quaternion(b.q[0], b.q[1], b.q[2], b.q[3]), k); cam.fov = a.fov + (b.fov - a.fov) * k; cam.near = .06;
  // bodies: each one in this frame, slid toward its place in the next, posed by the match's own posing; one missing from the next frame falls
  // over (it died or left)
  const seen = new Set<number>(), nb = new Map(b.b.map(x => [x[0], x])), live: Unit[] = [];   // live: the ones in this frame and the next
  for (const q of a.b) {
    seen.add(q[0]); let h = p.ghosts.get(q[0]);
    if (!h) { let o: THREE.Object3D; try { o = g.ghostFigure(q[1], q[2]); } catch { continue; } o.traverse(m => { m.frustumCulled = false; }); g.scene.add(o); h = { o, u: ghostUnit(o, q), dead: 0 }; p.ghosts.set(q[0], h); }
    const n = nb.get(q[0]), u = h.u; h.o.visible = true;
    if (n) { u.pos.set(q[3] + (n[3] - q[3]) * k, q[4] + (n[4] - q[4]) * k, q[5] + (n[5] - q[5]) * k); u.yaw = q[6] + Math.atan2(Math.sin(n[6] - q[6]), Math.cos(n[6] - q[6])) * k; if (!h.dead) h.o.rotation.y = u.yaw;
      u.moving = !!(q[8] ?? 0); u.flashT = q[9] ? .05 : 0; u.pitch = q[10] ?? 0; u.swing = (q[11] ?? 0) + ((n[11] ?? 0) - (q[11] ?? 0)) * k; u.state = (q[12] ?? 'idle') as Unit['state']; h.dead = 0; h.o.rotation.set(0, u.yaw, 0); live.push(u); }
    else { h.dead = Math.min(1, h.dead + dt * 2.5); h.o.position.set(q[3], q[4] - h.dead * .4, q[5]); h.o.rotation.set(0, q[6], h.dead * 1.4); }
  }
  for (const [id, h] of p.ghosts) if (!seen.has(id)) h.o.visible = false;
  // the brought-back bodies posed as the record says: legs swinging while they walked, arms up to their aim, the swing of a blade or bite,
  // the gun's flash while it fired, a small bob
  for (const u of live) poseGhost(u, dt, g.time);
  // what happened between the last drawn frame and this one: shots with their streaks and gun flashes, hits landing, deaths
  for (const e of p.bare ? [] : p.best.shown) { if (e.t <= p.at || e.t > at) continue; const A = new THREE.Vector3(...e.a);
    if (e.k === 's' && e.b) { const B = new THREE.Vector3(...e.b); g.fx.shot.tracer(A, B, e.mat || new THREE.MeshBasicMaterial(), e.w ?? .07); flashLamp(A.x, A.y, A.z, 7 + (e.w ?? .07) * 26, [1, .75, .4], .11); }
    else if (e.k === 'h') { g.fx.star(A, .55, 0, .09); g.fx.spray(A, V.set(0, 1, 0), 5, 1, 5); }
    else if (e.k === 'd') { g.fx.star(A, 1.3, 5, .14); g.fx.spray(A, V.set(0, 1, 0), 14, 4, 7, 1.1); } }
  p.at = at; g.fx.update(dt);
  // the view model as it was: the same ones showing, where they sat under the camera, with their flash
  for (const k in g.vm) g.vm[k].visible = false; const vr = p.bare ? [] : a.vm || [];
  for (const v of vr) { const o = g.vm[v.k]; if (!o) continue; const at = new Map(v.ids.map((id, i) => [id, i]));   // by each part's own id: parts come and go (a dropped magazine), so their order is no guide
    o.traverse(x => { const i = at.get(x.id); if (i === undefined) return; const j = i * 11, n = v.n; x.visible = n[j] > 0; x.position.set(n[j + 1], n[j + 2], n[j + 3]); x.quaternion.set(n[j + 4], n[j + 5], n[j + 6], n[j + 7]); x.scale.set(n[j + 8], n[j + 9], n[j + 10]); }); }
  if (g.vmBox && a.box && a.box[0] > .05 && a.box[0] < 20) { g.vmBox.scale.set(a.box[0], a.box[0], 1); g.vmBox.position.set(a.box[1], a.box[2], 0); }
  // the kills counted up as they come (bodies that drop out of the record in front of the camera)
  const bar = p.el.querySelector('.fbbar u') as HTMLElement | null; if (bar) bar.style.width = (p.t / len * 100).toFixed(1) + '%';
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(); V.set(0, 0, -20).applyQuaternion(cam.quaternion).add(cam.position);
  (g as any).lamps?.(cam.position); g.pipe.static = 0; g.pipe.sat = 1;
  try { g.pipe.draw(g.scene, cam, V.clone(), 130); } catch (e) { const bad: string[] = []; g.scene.traverse(o => { if (o.children.some(c => !c)) bad.push(o.type + ':' + o.name); }); console.warn('best moment replay frame not drawn', String(e), bad.slice(0, 4).join(', ')); stopBest(g); return false; }
  return true;
}
/** A stand-in record for a brought-back body, from one recorded pose: what poseGhost reads. Nothing in the match sees it. */
function ghostUnit(o: THREE.Object3D, q: Pose): Unit {
  const rig = (o.userData.rig || {}) as Unit['rig'];
  return { id: -q[0], kind: q[1], team: q[2], pilot: 0, nx: q[3], nz: q[5], pos: new THREE.Vector3(q[3], q[4], q[5]), yaw: q[6], hp: 1, maxHp: 1, shield: 0, maxShield: 0, obj: o, rig, ring: new THREE.Object3D(), alive: true, speed: 0, moving: false, phase: Math.random() * 6, cd: 0, think: 0, target: null,
    order: { type: 'guard', x: q[3], z: q[5] }, lastHit: -99, state: 'idle', timer: 0, carrying: 0, node: null, site: null, dashCd: 0, dashT: 0, swing: 0, slot: 0, flashT: 0, pop: 0, wind: 0, windX: 0, windZ: 0, kx: 0, kz: 0, pitch: 0, brace: false } as unknown as Unit;
}
/** Poses one brought-back body from its record (the same rig parts the match's own posing moves). */
function poseGhost(u: Unit, dt: number, t: number) {
  const r = u.rig as any, o = u.obj, ease = Math.min(1, dt * 14); if (u.moving) u.phase += dt * 11; const s = u.moving ? Math.sin(u.phase) * .75 : 0;
  o.position.set(u.pos.x, u.pos.y + (u.moving ? Math.abs(Math.cos(u.phase)) * .07 : 0), u.pos.z);
  if (r?.legL && r?.legR) { r.legL.rotation.x += (s - r.legL.rotation.x) * ease; r.legR.rotation.x += (-s - r.legR.rotation.x) * ease; }
  if (r?.body) r.body.rotation.x += ((u.moving ? .1 : 0) + u.swing * .2 - r.body.rotation.x) * ease;
  if (r?.arms) r.arms.rotation.x += (-u.pitch * .8 - u.swing * .1 - r.arms.rotation.x) * ease;
  if (r?.armL) r.armL.rotation.x = u.moving ? Math.sin(u.phase) * .12 : 0;
  if (r?.head) r.head.rotation.x = u.swing * .35;
  if (r?.flash) { r.flash.visible = u.flashT > 0; if (u.flashT > 0) r.flash.rotation.z = t * 40; }
  if (!r?.legL) o.position.y += Math.sin(t * 2.4 + u.id) * .05;
}

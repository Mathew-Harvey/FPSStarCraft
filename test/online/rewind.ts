// Rewound hit checks (stage 12, src/rewind.ts), in Node with no server and no browser, on the same simulation the match server runs.
// A staged connection is played out tick by tick: the host moves a target and sends a snapshot every second tick, the snapshot reaches a
// player's screen half the delay later, the screen draws the target between snapshots (src/netmove.ts, the real client code on a test
// clock), the player fires a centred shot at the body as drawn, and the claim reaches the host half the delay after that.
// For one body of each side as shooter and as target: the centred shot meets the target's rewound shapes and misses its shapes as they are
// when the claim lands; a target leaving reach (a gun at the edge of its range, a swing at arm's length) is refused without rewind and stands
// with it; a claim 400 ms old is checked at 250 ms; impossible claims are still refused; an older browser's claim and report still work;
// and a match with rewound claims plays back to the same world.
// Run with: node tools/run-ts.mjs test/online/rewind.ts
import { noHud, noPipe } from '../../server/shim';
import { Game } from '../../src/game';
import { initHeadless } from '../../src/gfx';
import { DIFFS, UNIT, setMap, setSides, Kind, Unit } from '../../src/data';
import { ARMS, SLACK, checkClaim, dropped } from '../../src/net-arms';
import { serverCmd, serverMove, Wire } from '../../src/netgame';
import { REWIND, REWOUND, keepHistory, poseAt, rewindFor, aimMeets } from '../../src/rewind';
import { kitState, kitTick } from '../../src/kitplay';
import { arcStep, NADE_G } from '../../src/arc';
import * as THREE from 'three';
import { NETCLOCK, hearClock, hearBody, smoothBody, viewTime } from '../../src/netmove';
import { Match, playBack, worldHash, type Seat } from '../../src/match';

initHeadless();
const fail: string[] = []; const check = (ok: boolean, what: string) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const TICK = 1 / 30;

function match(home: number, out: number) {
  setMap(0); setSides(home, out); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; (g as any).truce = true; for (const u of g.units) u.pilot = 0; g.human = g.human.map(() => true);
  return g;
}
/** A clear strip of ground `len` metres long running north (+z), with nothing within 3 m of its line. */
function strip(g: Game, len: number): [number, number] {
  const segD = (px: number, pz: number, x: number, z: number) => { const t = Math.max(0, Math.min(len, pz - z)); return Math.hypot(px - x, pz - (z + t)); };
  const hqs = g.buildings.filter(b => b.alive).map(b => [b.pos.x, b.pos.z]);
  for (let i = 0; i < 40000; i++) { const x = -230 + Math.random() * 460, z = -240 + Math.random() * (480 - len);
    if (hqs.some(([bx, bz]) => segD(bx, bz, x, z) < 40)) continue;
    if (g.props.some(p => p.alive && segD(p.x, p.z, x, z) < p.r + 3)) continue; return [x, z]; }
  throw new Error('no clear strip of ground on this map');
}
/** A clear square of ground, `r` metres round, away from both bases and any scenery. */
function openGround(g: Game, r: number): [number, number] {
  const hqs = g.buildings.filter(b => b.alive).map(b => [b.pos.x, b.pos.z]);
  for (let i = 0; i < 40000; i++) { const x = -230 + Math.random() * 460, z = -230 + Math.random() * 460;
    if (hqs.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < r + 40)) continue;
    if (g.props.some(p => p.alive && Math.hypot(p.x - x, p.z - z) < p.r + r)) continue; return [x, z]; }
  throw new Error('no clear ground on this map');
}
const still = (u: Unit) => { u.order = { type: 'guard', x: u.pos.x, z: u.pos.z }; u.target = null; u.pilot = 99; u.moving = false; u.think = 1e9; };

/** One staged connection. `move(t)` places the target at match time t each tick (the host). The screen gets snapshots `delay / 2` after they
 *  go out and draws at 60 frames a second; at `fireAt` (match time) it fires a centred shot at the target's chest as drawn, and the claim
 *  reaches the host `delay / 2` later. Returns what the host sees when the claim arrives. */
function stage(g: Game, by: Unit, t: Unit, delay: number, move: (tm: number) => [number, number], fireAt: number) {
  const cg = {} as Game, cu = { pos: { x: t.pos.x, z: t.pos.z }, yaw: t.yaw, kind: t.kind, alt: 0 } as unknown as Unit;
  let clock = 0; NETCLOCK.now = () => clock;
  const outbox: { at: number; tm: number; x: number; z: number; yaw: number }[] = []; let claim: { at: number; vt: number; yaw: number; pitch: number; drawn: [number, number] } | null = null;
  const t0 = g.time; let frame = 0, res: any = null;
  for (let tick = 0; tick < 30 * (fireAt + 2) && !res; tick++) {
    // the host: the claim first if it has arrived (inputs go in before the tick runs), then the world moves on and the history is kept
    if (claim && clock >= claim.at) {
      by.yaw = claim.yaw; by.pitch = claim.pitch;
      const back = rewindFor(g, t, claim.vt), now = g.time;
      res = { back, now, vt: claim.vt, drawn: claim.drawn, at: [t.pos.x, t.pos.z], meetsBack: aimMeets(g, by, t, back), meetsNow: aimMeets(g, by, t, null) };
      break;
    }
    const [x, z] = move(g.time - t0 + TICK); t.yaw = Math.atan2(x - t.pos.x, z - t.pos.z) || t.yaw; t.pos.x = x; t.pos.z = z;
    g.time += TICK; keepHistory(g);
    if (tick % 2 === 1) outbox.push({ at: clock + TICK + delay / 2, tm: g.time, x: Math.round(t.pos.x * 10) / 10, z: Math.round(t.pos.z * 10) / 10, yaw: t.yaw });
    // the screen: two frames a tick
    for (let f = 0; f < 2; f++) {
      clock += TICK / 2; frame++;
      while (outbox.length && outbox[0].at <= clock) { const s = outbox.shift()!; hearClock(cg, s.tm, clock); hearBody(cg, cu, s.tm, s.x, s.z, s.yaw, 0); }
      smoothBody(cg, cu, TICK / 2);
      if (!claim && g.time - t0 >= fireAt && isFinite(viewTime(cg))) {
        const st = UNIT[t.kind], ey = UNIT[by.kind].eye, dx = cu.pos.x - by.pos.x, dz = cu.pos.z - by.pos.z, d = Math.hypot(dx, dz);
        const aimY = Math.max(st.bodyY, (st.bodyY + st.headY) / 2 * .8);
        claim = { at: clock + delay / 2, vt: viewTime(cg), yaw: Math.atan2(dx, dz), pitch: Math.atan2(aimY + (t.pos.y || 0) - ey - (by.pos.y || 0), d), drawn: [cu.pos.x, cu.pos.z] };
      }
    }
  }
  NETCLOCK.now = () => performance.now() / 1000;
  return res;
}

/** A side whose guns all reach further than a strip of ground (the Gloam's quills fly as far as they go): the gun's case is a body that
 *  steps behind a rock just before the claim lands. Where the line of sight is lost is found by probing; the body crosses it at 7 m/s. */
function coverCase(g: Game, s: number, v: number, kind: Kind) {
  const rock = g.props.filter(p => p.alive && p.solid && p.kind === 'rock' && p.h > 3 && p.r > 1.8 && p.r < 10 && Math.hypot(p.x, p.z) > 30).sort((a, b) => b.r - a.r)[0];
  if (!rock) { check(false, `${NAME[s]} ${kind}: found a big rock for the cover case`); return; }
  const sx = rock.x - rock.r - 8, tx = rock.x + rock.r + 8, open = (z: number) => { const p = g.spawn(kind, s, sx, rock.z), q = g.spawn(TARGET[v], v, tx, z); still(p); still(q); q.hp = q.maxHp = 1e5; const ok = checkClaim(g, p, q, 10) > 0; p.alive = q.alive = false; g.units = g.units.filter(u => u.alive); return ok; };
  let edge = NaN; for (let dz = 0; dz < 40; dz += .1) if (open(rock.z + dz)) { edge = dz; break; }
  if (!isFinite(edge) || edge < 1.5) { check(false, `${NAME[s]} ${kind}: the ${rock.name} hides a body behind it (open from ${edge} m)`); return; }
  for (const delay of [.1, .2]) {
    const lag = Math.min(REWIND.cap, delay + REWIND.interp), fire = 1.0, land = fire + delay / 2 + 1 / 30;
    // at the drawn time the body is half a metre into the open; when the claim lands it is well behind the rock
    const z0 = rock.z + edge + .5 + 7 * (land - lag), run = (tm: number) => [tx, Math.max(rock.z, z0 - 7 * tm)] as [number, number];
    const by = g.spawn(kind, s, sx, rock.z), by2 = g.spawn(kind, s, sx, rock.z), t = g.spawn(TARGET[v], v, tx, z0); still(by); still(by2); still(t); t.hp = t.maxHp = 1e5; t.shield = 0;
    const r = stage(g, by, t, delay, run, fire); if (!r) { check(false, `${NAME[s]} ${kind}: the claim arrived`); continue; }
    const without = checkClaim(g, by2, t, 10, undefined, null), withB = checkClaim(g, by, t, 10, undefined, r.back);
    check(without === 0 && withB === 10, `${NAME[s]} ${kind} at ${NAME[v]} ${TARGET[v]}: ${delay * 1000} ms, a body that steps behind a ${rock.name} is refused without rewind and stands with it (in the open from ${edge.toFixed(1)} m off the rock's middle; ${(t.pos.z - rock.z).toFixed(1)} m now, ${(r.back.z - rock.z).toFixed(1)} m rewound)`);
    by.alive = by2.alive = t.alive = false; g.units = g.units.filter(u => u.alive);
  }
}

// ---------------------------------------------------------------- 1. each side shooting each side
const SHOOT: Record<number, { gun: Kind; swing: Kind }> = { 0: { gun: 'linesman', swing: 'rigger' }, 1: { gun: 'lancer', swing: 'cantor' }, 2: { gun: 'quillback', swing: 'snapper' } };
const TARGET: Record<number, Kind> = { 0: 'linesman', 1: 'cantor', 2: 'snapper' };
const NAME = ['Ironhold', 'Veyl', 'Gloam'];
let replayable: [number, number] | null = null;
for (const [a, b] of [[0, 1], [0, 2], [1, 2]] as [number, number][]) {
  const g = match(a, b); const [ox, oz] = openGround(g, 30); if (!replayable) replayable = [ox, oz];
  for (const [s, v] of [[a, b], [b, a]]) {
    const tag = `${NAME[s]} ${SHOOT[s].gun} at ${NAME[v]} ${TARGET[v]}`;
    // (a) a centred shot at a body strafing across the line of fire, 20 m out, at 7 m/s, turning every 1.4 s
    for (const delay of [.1, .2]) {
      const by = g.spawn(SHOOT[s].gun, s, ox, oz - 10), t = g.spawn(TARGET[v], v, ox, oz + 10); still(by); still(t); t.hp = t.maxHp = 1e5; t.shield = 0;
      const strafe = (tm: number) => { const p = tm % 2.8, k = p < 1.4 ? p : 2.8 - p; return [ox - 4.9 + 7 * k, oz + 10] as [number, number]; };
      const r = stage(g, by, t, delay, strafe, 1.0);
      const lag = r ? r.now - r.vt : 0, want = Math.min(REWIND.cap, delay + REWIND.interp);
      check(!!r && !!r.back && Math.abs(lag - (delay + REWIND.interp)) < .04, `${tag}, ${delay * 1000} ms: the claim carries the drawn time, ${Math.round(lag * 1000)} ms behind the host (delay plus ${REWIND.interp * 1000} ms drawn behind)`);
      check(!!r && r.meetsBack && !r.meetsNow, `${tag}, ${delay * 1000} ms: the centred shot meets the rewound shapes (rewound ${Math.round(want * 1000)} ms; drawn ${r && Math.hypot(r.drawn[0] - r.back.x, r.drawn[1] - r.back.z).toFixed(2)} m from the rewound spot) and misses the body where it is when the claim lands (${r && Math.hypot(r.at[0] - r.drawn[0], r.at[1] - r.drawn[1]).toFixed(2)} m away)`);
      by.alive = t.alive = false; g.units = g.units.filter(u => u.alive);
    }
    // (b) the target runs straight away at 7 m/s and leaves reach just before the claim lands: a gun at the edge of its range, and a swing
    // the gun: the side's first aimed attack whose longest reach (among the rows that can carry the claim) is one a strip of ground can hold
    const top = (k: string) => [...(ARMS[k] || [])].filter(x => x.hit >= 10).sort((p, q) => q.range - p.range)[0];
    const gun = ([SHOOT[s].gun, ...Object.keys(ARMS)] as Kind[]).find(k => UNIT[k] && (UNIT[k].team || 0) === s && !UNIT[k].air && top(k)?.aim && top(k).range <= 160)!;
    for (const [kind, label] of [[gun, 'gun'], [SHOOT[s].swing, 'swing']] as [Kind, string][]) {
      // the claim is 10 damage, which any of the body's attacks may carry: the edge is the longest reach among them
      if (!kind) { coverCase(g, s, v, SHOOT[s].gun); continue; }
      const m = top(kind); if (!m) { check(false, `${kind} has an attack row`); continue; }
      for (const delay of [.1, .2]) {
        const rad = UNIT[TARGET[v]].rad, edge = m.range + SLACK + rad, lagS = Math.min(REWIND.cap, delay + REWIND.interp), fire = 1.0;
        // where it is when the claim is drawn is edge - .3 m; where it is when the claim lands, past the edge
        const [sx, sz] = m.range > 20 ? strip(g, edge + 12) : [ox, oz - 10];
        const start = edge - .3 - 7 * fire, run = (tm: number) => [sx, sz + Math.max(0, start + 7 * tm)] as [number, number];
        const by = g.spawn(kind, s, sx, sz), t = g.spawn(TARGET[v], v, sx, sz + start); still(by); still(t); t.hp = t.maxHp = 1e5; t.shield = 0;
        const by2 = g.spawn(kind, s, sx, sz); still(by2);
        const r = stage(g, by, t, delay, run, fire); if (!r) { check(false, `${tag} ${label}: the claim arrived`); continue; }
        const amt = Math.min(m.hit, 10), before = { ...dropped };
        const without = checkClaim(g, by2, t, amt, undefined, null), withB = checkClaim(g, by, t, amt, undefined, r.back);
        const reachNow = Math.hypot(t.pos.x - by.pos.x, t.pos.z - by.pos.z) - rad, reachBack = Math.hypot(r.back.x - by.pos.x, r.back.z - by.pos.z) - rad;
        check(without === 0 && withB === amt, `${NAME[s]} ${kind} at ${NAME[v]} ${TARGET[v]}: ${m.name} ${delay * 1000} ms, a body leaving reach is refused without rewind and stands with it (${reachNow.toFixed(1)} m now, ${reachBack.toFixed(1)} m rewound ${Math.round(lagS * 1000)} ms; limit ${(m.range + SLACK).toFixed(1)} m${without ? '; stood without' : ''}${withB ? '' : '; refused with: ' + JSON.stringify(Object.fromEntries(Object.entries(dropped).filter(([k, n]) => n !== (before as any)[k])))})`);
        by.alive = by2.alive = t.alive = false; g.units = g.units.filter(u => u.alive);
      }
    }
  }
}

// ---------------------------------------------------------------- 2. the cap, and claims that must still be refused
{
  const g = match(0, 1); const [ox, oz] = openGround(g, 30);
  const ln = g.spawn('linesman', 0, ox, oz - 10), w = g.spawn('warden', 1, ox, oz + 10); still(ln); still(w); w.hp = w.maxHp = 1e5;
  for (let i = 0; i < 40; i++) { w.pos.x = ox + i * .2; g.time += TICK; keepHistory(g); }
  const now = g.time, old = rewindFor(g, w, now - .4), capped0 = REWOUND.capped;
  check(!!old && Math.abs(old.t - (now - REWIND.cap)) < 1e-6 && Math.abs(old.x - (w.pos.x - .2 * 30 * REWIND.cap)) < .05, `a claim 400 ms old is checked where the body was 250 ms ago (rewound to ${old ? Math.round((now - old.t) * 1000) : '?'} ms, x ${old?.x.toFixed(2)} against ${(w.pos.x - .2 * 30 * REWIND.cap).toFixed(2)})`);
  rewindFor(g, w, now - .4); check(REWOUND.capped === capped0 + 1, 'and it is counted as capped');
  const fut = rewindFor(g, w, now + 5); check(!!fut && Math.abs(fut.x - w.pos.x) < 1e-6, 'a view time from the future is checked where the body is now');
  // impossible claims, each with a view time
  const vt = now - .2;
  check(checkClaim(g, ln, w, 400, undefined, rewindFor(g, w, vt)) === 0, 'a rifle hit for 400 is still dropped as too hard with a view time');
  let n = 0; for (let i = 0; i < 40; i++) n += checkClaim(g, ln, w, 15, undefined, rewindFor(g, w, vt));
  check(n <= 260, `forty rifle hits in one instant with a view time: still only a burst's worth (${n} of 600)`);
  const rg = g.spawn('rigger', 0, ox, oz - 10); still(rg);
  check(checkClaim(g, rg, w, 10, undefined, rewindFor(g, w, vt)) === 0, 'a drill hit on a body 20 m away is dropped with a view time');
  // a body that ran 40 m in the last quarter second is not where an honest screen drew it: only 250 ms of its history counts
  const far = g.spawn('cantor', 1, ox + 60, oz); still(far); far.hp = far.maxHp = 1e5; for (let i = 0; i < 31; i++) { g.time += TICK; keepHistory(g); }
  check(checkClaim(g, rg, far, 10, undefined, rewindFor(g, far, g.time - 3)) === 0, 'a drill claim on a body 60 m away, sent with a view time 3 s old, is dropped (the body has been that far for a second)');
  // line of sight: a body hidden behind a big rock for the whole second is still refused, rewound or not
  const rock = g.props.filter(p => p.alive && p.solid && p.kind === 'rock' && p.h > 3 && p.r > 1.8 && p.r < 10 && Math.hypot(p.x, p.z) > 30).sort((a, b) => b.r - a.r)[0];
  if (rock) {
    const ls = g.spawn('longshot', 0, rock.x - rock.r - 8, rock.z), tgt = g.spawn('warden', 1, rock.x + rock.r + 8, rock.z); still(ls); still(tgt); tgt.hp = tgt.maxHp = 1e5;
    for (let i = 0; i < 31; i++) { g.time += TICK; keepHistory(g); }
    check(checkClaim(g, ls, tgt, 58, undefined, rewindFor(g, tgt, g.time - .2)) === 0, `a Long Rifle hit through a ${rock.name} on a body that stood behind it all along is dropped with a view time`);
    // the trade: it stepped behind the rock 150 ms ago, from a spot in the open: inside the cap it still counts
    const ls2 = g.spawn('longshot', 0, rock.x - rock.r - 8, rock.z), out = g.spawn('warden', 1, rock.x + rock.r + 8, rock.z + rock.r + 9); still(ls2); still(out); out.hp = out.maxHp = 1e5;
    for (let i = 0; i < 31; i++) { g.time += TICK; keepHistory(g); }
    out.pos.z = rock.z; for (let i = 0; i < 4; i++) { g.time += TICK; keepHistory(g); }
    const before = checkClaim(g, ls2, out, 58, undefined, null);
    const hid = checkClaim(g, ls2, out, 58, undefined, rewindFor(g, out, g.time - .2)), late = checkClaim(g, ls2, out, 58, undefined, rewindFor(g, out, g.time - .13 + 1 / 30 * 0));
    check(before === 0 && hid === 58, `a body that stepped behind the ${rock.name} 130 ms ago is refused without rewind and hit with it (the trade inside the cap)`);
    void late;
  } else check(false, 'found a big rock to test line of sight');
  // the claim on a body the side was not sent is still dropped, whatever view time it carries
  const wire = new Wire(g); g.teams = { 1: 0 }; const hid = g.units.find(u => u.alive && u.team === 1 && Math.hypot(u.pos.x - ln.pos.x, u.pos.z - ln.pos.z) > 150)!; const hp0 = hid.hp + hid.shield;
  wire.begin([0, 1]); wire.snap(0); const un0 = dropped.unseen || 0; serverCmd(g, 1, ln, ['dm', hid.id, 15, 0, 0, g.time - .1]);
  check(hid.hp + hid.shield === hp0 && (dropped.unseen || 0) > un0, 'a claim with a view time on a body the side cannot see is dropped');
}

// ---------------------------------------------------------------- 3. older browsers, and replays
{
  const g = match(0, 1); const [ox, oz] = openGround(g, 30);
  const ln = g.spawn('linesman', 0, ox, oz - 10), w = g.spawn('cantor', 1, ox, oz + 10); still(ln); still(w); w.hp = w.maxHp = 1e5; w.shield = 0; ln.pilot = 1; g.teams = { 1: 0 };
  for (let i = 0; i < 10; i++) { g.time += TICK; keepHistory(g); }
  serverMove(g, ln, [ox, oz - 10, 0, 0, 1]); const hp0 = w.hp; serverCmd(g, 1, ln, ['dm', w.id, 15, 0]);
  check(w.hp < hp0, 'an older browser\'s claim with no view time (four fields) still stands');
  const h1 = w.hp; serverCmd(g, 1, ln, ['dm', w.id, 15, 0, 0]); check(w.hp < h1, 'and one with a gun code of 0 and no view time');
  const h2 = w.hp, c0 = REWOUND.claims; serverCmd(g, 1, ln, ['dm', w.id, 15, 0, 0, 'soon']); check(w.hp < h2 && REWOUND.claims === c0, 'a view time that is not a number is ignored and the claim checked as before');
}
{
  // a short match with a player whose claims carry view times, recorded, then played back: the same world, tick for tick
  const seats = (): Seat[] => [{ id: 1, name: 'A', team: 0, unit: null, inbox: [] }, { id: 2, name: 'V', team: 1, unit: null, inbox: [] }];
  const m = new Match({ map: 0, diff: 1, out: 1, seed: 4242, clock: 1700000000000 }, seats(), () => { /* nobody */ }, 'test', true);
  for (let i = 0; i < 900; i++) {
    const p = m.seats[0], u = p.unit, foes = m.g.units.filter(x => x.alive && x.team === 1);
    if (u && u.alive && i % 3 === 0) { const f = foes.sort((a, b) => Math.hypot(a.pos.x - u.pos.x, a.pos.z - u.pos.z) - Math.hypot(b.pos.x - u.pos.x, b.pos.z - u.pos.z))[0];
      const me = [Math.round(u.pos.x * 10) / 10, Math.round(u.pos.z * 10) / 10, 0, 0, 1, 0, i % 9 === 0 ? 2 : 1, i % 9 === 0 ? 0 : 6];
      p.inbox.push({ t: 'in', me, c: f ? [['dm', f.id, 9, 0, 0, Math.round((m.g.time - .18) * 1000) / 1000]] : [] }); }
    if (m.step()) break;
  }
  const rec = m.finish('stopped'), h = worldHash(m.g), r = playBack(rec);
  check(r.drift < 0 && r.hash === h && r.match.tick === rec.end!.tick, `a match with rewound claims and movement reports plays back to the same world (${rec.log.filter(e => e[0] === 'i').length} inputs, ${rec.end!.tick} ticks, ${h} / ${r.hash}${r.drift >= 0 ? ', drifts at tick ' + r.drift : ''})`);
}
// ---------------------------------------------------------------- 4. thrown charges and grenades start as of the thrower's view time (stage 14)
// One thrown weapon a side: Ironhold's Blast Pack (Breacher), the Veyl's Chime Burst (Lancer), the Gloam's Burst Pod (Shellback). Each bursts
// a second after it is thrown. The ask arrives with the view time the thrower's screen was drawing; the host's charge goes off a second after
// that (no earlier than the cap allows), so it lands when and where the thrower saw it. Then the Linesman's grenade, sent on to the other
// screens moved along its arc by the same time.
for (const [side, kind, key] of [[0, 'breacher', 'k_i_pack'], [1, 'lancer', 'k_v_chime'], [2, 'shellback', 'k_g_pod']] as [number, Kind, string][]) {
  const g = match(side, (side + 1) % 3); const [ox, oz] = openGround(g, 30); g.teams = { 1: side };
  const ask = (vt?: number) => { const u = g.spawn(kind, side, ox, oz - 8); still(u); u.pilot = 1; u.energy = 999; const w = g.spawn('linesman' as Kind, (side + 1) % 3, ox, oz + 2); still(w); w.hp = w.maxHp = 1e5; w.shield = 0;
    for (let i = 0; i < 10; i++) { g.time += TICK; keepHistory(g); }
    const t0 = g.time, n0 = kitState(g).blasts.length; serverCmd(g, 1, u, vt === undefined ? ['ab', u.id, key, ox, oz + 2, 0] : ['ab', u.id, key, ox, oz + 2, 0, Math.round((t0 - vt) * 1000) / 1000]);
    const b = kitState(g).blasts[n0]; let hitT = -1; const hp0 = w.hp;
    for (let i = 0; i < 60 && hitT < 0; i++) { g.time += TICK; kitTick(g, TICK); if (w.hp < hp0) hitT = g.time - t0; }
    u.alive = false; u.hp = 0; w.alive = false; w.hp = 0; return { at: b ? b.at - t0 : NaN, hitT }; };
  const now = ask(.15), old = ask(), far = ask(.4);
  check(Math.abs(now.at - (1 - .15)) < 1e-3 && now.hitT > 0 && Math.abs(now.hitT - .85) <= TICK + 1e-6, `${kind}'s ${key.slice(4)} thrown 150 ms before the ask arrives bursts 0.85 s after it, a second after the thrower threw it, and hits (${now.at.toFixed(3)} s, hit at ${now.hitT.toFixed(3)} s)`);
  check(Math.abs(old.at - 1) < 1e-6 && old.hitT > 0, `an older browser's ask with no view time bursts a full second after it arrives, as before (${old.at.toFixed(3)} s)`);
  check(Math.abs(far.at - (1 - REWIND.cap)) < 1e-6, `an ask 400 ms old is started at the cap, ${REWIND.cap * 1000} ms (${far.at.toFixed(3)} s)`);
}
{
  const g = match(0, 1); const [ox, oz] = openGround(g, 30); g.teams = { 1: 0 }; const ln = g.spawn('linesman', 0, ox, oz); still(ln); ln.pilot = 1;
  const P = [ox, 2, oz, 0, 4.5, 19, 0, 1], back = .15;
  g.evq!.length = 0; serverCmd(g, 1, ln, ['pj', ...P, Math.round((g.time - back) * 1000) / 1000]); const e = g.evq!.find(x => x[0] === 'pj') as number[];
  g.evq!.length = 0; serverCmd(g, 1, ln, ['pj', ...P]); const e0 = g.evq!.find(x => x[0] === 'pj') as number[];
  // where the thrower's grenade is `back` seconds after it was thrown
  const p = new THREE.Vector3(P[0], P[1], P[2]), v = new THREE.Vector3(P[3], P[4], P[5]); for (let i = 0; i < 9; i++) arcStep(p, v, NADE_G, back / 9);
  check(!!e && Math.abs(e[1] - p.x) <= .06 && Math.abs(e[2] - p.y) <= .06 && Math.abs(e[3] - p.z) <= .06 && Math.abs(e[6] - v.z) <= .06 && Math.abs(e[5] - v.y) <= .06, `a grenade sent on with a view time 150 ms back starts where the thrower's is now (${e?.slice(1, 7).join(', ')} vs ${[p.x, p.y, p.z, v.x, v.y, v.z].map(n => n.toFixed(2)).join(', ')})`);
  check(!!e0 && e0.slice(1, 9).join() === P.join(), 'an older browser\'s grenade (eight fields) is sent on as it came');
}
void replayable; void poseAt;
console.log(fail.length ? `\n${fail.length} FAILED` : '\nall rewind checks passed'); process.exit(fail.length ? 1 : 0);

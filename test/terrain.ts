// Checks for the ground: high ground and ramps, the cliffs round each natural and the rock wall that seals its back way in, island fields,
// Flux vents, bright seams and Survey Beacons. Every skirmish map is checked for a fair layout (each piece has its twin at the other end), and a
// few matches check that bodies keep to ramps, cannot see or shoot up a cliff with nobody of theirs up there, and see from a beacon they hold.
// Runs in Node with no browser, on the same simulation the match server runs. Run with: npm run test:terrain
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, MAP, MAPS, SIZES, VHOME, setMap, setSides, swapEnd, LAYOUT } from '../src/data';
import { TER, STEP, BEACON, h, zone, sees, flat, segD } from '../src/terrain';
import { TEAM_LAYOUTS, turn } from '../src/teammaps';
import { starterPlan, planCode, parsePlan, checkPlan, usePlan, planMap } from '../src/mapcode';
import { PK, MADE, reachable } from '../src/terrain';

initHeadless();
const fail: string[] = []; const check = (ok: boolean, what: string) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
let seed = 23; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
function match(map: number, home = 0, out = 2) {
  setMap(map); setSides(home, out); const g = new Game(noPipe(), noHud, DIFFS[1], map, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; for (const u of g.units) u.pilot = 0; g.human = g.human.map(() => false);
  return g;
}
const run = (g: Game, secs: number, each?: () => void) => { for (let i = 0; i < secs * 30 && g.phase !== 'over'; i++) { each?.(); g.update(1 / 30); g.evq!.length = 0; } };
/** Every skirmish map code: three maps, four sizes, a Vast map turned a few ways. */
const CODES: number[] = []; for (let size = 0; size < SIZES.length; size++) for (const base of [0, 1, 2, 8, 9]) for (const turn of size === 3 ? [1, 9, 17] : [0]) CODES.push(base + 10 * size + 100 * turn);
const near = (a: number[], b: number[], tol = .3) => Math.hypot(a[0] - b[0], a[1] - b[1]) < tol;

// 1. Fair by symmetry. With the fair layout (any match two economies fight), every ridge, ramp, vent, beacon, rock wall and island field has a
//    twin turned round the middle of the map, so each end has the same ground the same walk from home.
{
  let bad: string[] = [], ramps = 0, maps = 0, all = { ledge: 0, ridge: 0, island: 0, vents: 0, beacons: 0, walls: 0, bright: 0 };
  setSides(0, 2);
  for (const code of CODES) { LAYOUT.fair = true; setMap(code); maps++; const name = `${code} ${MAPS[code % 10].name} ${SIZES[Math.floor(code / 10) % 10].name}`;
    for (const R of TER.ridges) { const [ax, az] = swapEnd(R.ax, R.az), [bx, bz] = swapEnd(R.bx, R.bz); const t = TER.ridges.find(q => q.kind === R.kind && Math.abs(q.r - R.r) < .01 && Math.abs(q.h - R.h) < .01 && ((near([q.ax, q.az], [ax, az]) && near([q.bx, q.bz], [bx, bz])) || (near([q.ax, q.az], [bx, bz]) && near([q.bx, q.bz], [ax, az]))));
      if (!t || t.ramps.length !== R.ramps.length || !R.ramps.every(m => t.ramps.some(n => near([n.tx, n.tz], swapEnd(m.tx, m.tz)) && near([n.fx, n.fz], swapEnd(m.fx, m.fz))))) bad.push(name + ' ridge'); all[R.kind]++; ramps += R.ramps.length; }
    // A vent with no twin is fair only if it is the same walk from both bases (the vents of a field in the middle).
    for (const v of TER.vents) if (!TER.vents.some(w => near(w, swapEnd(v[0], v[1]))) && Math.abs(Math.hypot(v[0], v[1]) - Math.hypot(v[0] - VHOME.x, v[1] - VHOME.z)) > 4.5) bad.push(name + ' vent ' + v);
    for (const b of TER.beacons) if (!TER.beacons.some(c => near([c.x, c.z], swapEnd(b.x, b.z)))) bad.push(name + ' beacon');
    for (const w of TER.walls) if (!TER.walls.some(q => near(q, swapEnd(w[0], w[1])) && Math.abs(q[3] - w[3]) < .01)) bad.push(name + ' wall');
    for (const f of TER.fields) if (!TER.fields.some(q => near([q.x, q.z], swapEnd(f.x, f.z)))) bad.push(name + ' island field');
    for (const B of TER.bars) if (!TER.bars.some(q => q.kind === B.kind && Math.abs(q.r - B.r) < .01 && near([q.ax, q.az], swapEnd(B.ax, B.az)) && near([q.bx, q.bz], swapEnd(B.bx, B.bz)))) bad.push(name + ' bar');
    if (TER.bright.length && !(TER.bright.length === 2 && MAP.sites![TER.bright[1]][2] === 1 && TER.bright[1] === TER.bright[0] + 1)) bad.push(name + ' bright');
    // Vents: two by each base, two by every field. Beacons in pairs.
    if (TER.vents.length !== 4 + 2 * MAP.sites!.length + 2 * TER.fields.length) bad.push(`${name} has ${TER.vents.length} vents`);
    all.vents += TER.vents.length; all.beacons += TER.beacons.length; all.walls += TER.walls.length; all.bright += TER.bright.length;
    if (!TER.ridges.some(R => R.ramps.length)) bad.push(name + ' has no high ground with a ramp');
  }
  check(!bad.length, `all ${maps} skirmish maps: every ridge, ramp, vent, beacon, rock wall, island field, trunk wall and lava channel has its twin at the other end${bad.length ? ' (' + bad.slice(0, 6).join('; ') + ')' : ''}`);
  console.log(`  over those maps: ${all.ledge} ledges, ${all.ridge} natural ridge pieces, ${all.island} islands, ${ramps} ramps, ${all.vents} vents, ${all.beacons} beacons, ${all.walls} rock walls, ${all.bright / 2} bright pairs`);
  check(all.island > 0 && all.walls > 0 && all.beacons > 0 && all.bright > 0, 'the maps between them have island fields, rock walls, beacons and bright seams');
  // The same code gives the same ground every time, and the match's own dice are not touched.
  LAYOUT.fair = true; setMap(1); const a = JSON.stringify(TER.ridges.map(r => [r.ax, r.az])); const s0 = seed; setMap(21); setMap(1); check(JSON.stringify(TER.ridges.map(r => [r.ax, r.az])) === a && seed === s0, 'the same map code lays the same ground, and laying it draws nothing from the dice');
  // Islands only on Large and Vast maps; story maps stay flat.
  let small = 0; for (const code of [0, 1, 2, 10, 11, 12]) { setMap(code); small += TER.fields.length; } setMap(3); const story = TER.ridges.length + TER.vents.length;
  check(small === 0 && story === 0, 'Small and Medium maps have no island field, and a story map keeps its flat ground');
}

// 2. Height and footing. The top of a ridge is its height, a ramp climbs evenly, buildings need flat ground off the ramps and the vents.
{
  setSides(0, 2); LAYOUT.fair = true; setMap(1); const R = TER.ridges.find(r => r.kind === 'ledge' && r.ramps.length)!, m = R.ramps[0];
  const mid = [(R.ax + R.bx) / 2, (R.az + R.bz) / 2];
  let even = true; for (let t = 0; t <= m.len; t += .5) { const y = h(m.tx + m.ux * t, m.tz + m.uz * t), want = R.h * (1 - t / m.len); if (Math.abs(y - want) > .01) even = false; }
  check(Math.abs(h(mid[0], mid[1]) - R.h) < .01 && h(m.fx + m.ux * 2, m.fz + m.uz * 2) === 0 && even, `a ledge stands ${R.h} m up and its ramp climbs evenly from the ground to the top`);
  check(zone(mid[0], mid[1]) === R.group && zone(m.fx + m.ux * 2, m.fz + m.uz * 2) === -1, 'the top and the ground below are told apart');
  const [vx, vz] = TER.vents[0]; check(flat(mid[0], mid[1], 2, 2) && !flat(m.tx + m.ux * m.len / 2, m.tz + m.uz * m.len / 2, 2, 2) && !flat(vx, vz, 2, 2) && flat(vx, vz, 2, 2, true), 'buildings go on flat ground off the ramps and the vents (a vent building may stand on its vent)');
  const nx = -m.uz, nz = m.ux, rim = [mid[0] + (R.r + .1) * Math.sign((m.tx - mid[0]) * nx + (m.tz - mid[1]) * nz || 1) * nx, 0]; void rim;
}

// 3. Walking. A body cannot walk up or off a cliff; it walks up a ramp. Sent to a spot on top, the computer walks it round to the ramp and up.
{
  const g = match(1); const R = TER.ridges.find(r => r.kind === 'ledge' && r.ramps.length)!, m = R.ramps[0], mx = (R.ax + R.bx) / 2, mz = (R.az + R.bz) / 2;
  // Straight at the cliff, on the side away from the ramp.
  const ox = mx - m.ux * (R.r + 6), oz = mz - m.uz * (R.r + 6), u = g.spawn('linesman', 0, ox, oz); u.order = { type: 'guard', x: ox, z: oz };
  for (let i = 0; i < 60; i++) { const dx = mx - u.pos.x, dz = mz - u.pos.z, d = Math.hypot(dx, dz); u.pos.x += dx / d * .2; u.pos.z += dz / d * .2; g.collide(u, mx, mz); }
  check(u.pos.y < STEP && segD(u.pos.x, u.pos.z, R.ax, R.az, R.bx, R.bz) >= R.r - .05, `a body pushed straight at a cliff stays at the foot (${u.pos.y.toFixed(1)} m up, ${segD(u.pos.x, u.pos.z, R.ax, R.az, R.bx, R.bz).toFixed(1)} m from the line of the ledge)`);
  // Up the ramp by hand.
  const w = g.spawn('linesman', 0, m.fx + m.ux * 3, m.fz + m.uz * 3); for (let i = 0; i < 400; i++) { const dx = mx - w.pos.x, dz = mz - w.pos.z, d = Math.hypot(dx, dz); if (d < .5) break; w.pos.x += dx / d * .15; w.pos.z += dz / d * .15; g.collide(w, mx, mz); }
  check(Math.abs(w.pos.y - R.h) < .05 && Math.hypot(w.pos.x - mx, w.pos.z - mz) < 1, `a body walks up the ramp onto the top (${w.pos.y.toFixed(2)} m up)`);
  // And off the far edge: it stays up.
  for (let i = 0; i < 80; i++) { w.pos.x -= m.ux * .2; w.pos.z -= m.uz * .2; g.collide(w, w.pos.x - m.ux, w.pos.z - m.uz); }
  check(Math.abs(w.pos.y - R.h) < .05, 'a body walking off the far edge stops at the lip');
  // The computer: sent from below to the top, it goes round by the ramp.
  const a = g.spawn('linesman', 0, ox, oz); let t = 0; for (; t < 40 * 30; t++) { g.time += 1 / 30; if (t % 15 === 0) g.poseUnits(0); g.moveTo(a, mx, mz, 1 / 30); if (Math.hypot(a.pos.x - mx, a.pos.z - mz) < 1 && a.pos.y > R.h - .1) break; }
  check(a.pos.y > R.h - .1, `sent to the top from the far side, a body walks round to the ramp and up it (${(t / 30).toFixed(1)} s)`);
  // And back down to where it started.
  let t2 = 0; for (; t2 < 40 * 30; t2++) { if (g.moveTo(a, ox, oz, 1 / 30)) break; }
  check(a.pos.y < .01 && Math.hypot(a.pos.x - ox, a.pos.z - oz) < 1, `sent back down, it takes the ramp (${(t2 / 30).toFixed(1)} s)`);
}

// 4. Sight up a cliff. A side below cannot pick a target up on high ground until something of its own is up there or a beacon it holds sees it.
{
  const g = match(1); const R = TER.ridges.find(r => r.kind === 'ledge' && r.ramps.length)!, m = R.ramps[0], mx = (R.ax + R.bx) / 2, mz = (R.az + R.bz) / 2;
  for (const u of g.units) if (u.team !== 0 || u.kind !== 'rigger') u.alive = u.team === 0;   // clear the far side out
  const up = g.spawn('snapper', g.units.find(u => u.team !== 0)?.team ?? 1, mx, mz), low = g.spawn('linesman', 0, m.fx + m.ux * 5, m.fz + m.uz * 5);
  g.poseUnits(0);
  check(Math.abs(up.pos.y - R.h) < .05 && !sees(0, low.pos.y, up.pos.x, up.pos.z, up.pos.y) && g.acquire(low, 40, 0) === null, 'a body below cannot see or shoot at an enemy up on the ledge');
  check(sees(up.team, up.pos.y, low.pos.x, low.pos.z, low.pos.y) && g.acquire(up, 40, 0) === low, 'the body up top sees and shoots down');
  const friend = g.spawn('linesman', 0, mx + .8, mz); g.poseUnits(0);
  check(sees(0, low.pos.y, up.pos.x, up.pos.z, up.pos.y) && g.acquire(low, 40, 0) === up, 'once one of its own is up there, the body below sees and shoots up');
  friend.alive = false; g.units = g.units.filter(u => u.alive); g.poseUnits(0);
  // The fog: the cells on top are not seen from below.
  g.myTeam = 0; g.fog.update(g, 1, true); check(!g.fog.sees(mx, mz) && g.fog.sees(low.pos.x, low.pos.z), 'on the map the top of the ledge stays dark to a side with nobody up there');
}

// 5. Survey Beacons: stand beside one and your side sees 40 m round it, high ground included; the map shows it.
{
  const g = match(21); const B = TER.beacons[0]; check(!!B, 'Switchback Large has a Survey Beacon');
  if (B) { for (const u of g.units) if (u.team !== 0) u.alive = false; g.units = g.units.filter(u => u.alive);
    const far = g.spawn('linesman', 0, B.x + 30, B.z), foe = g.spawn('snapper', 1, B.x - 30, B.z); g.poseUnits(0); g.myTeam = 0; g.fog.update(g, 1, true);
    const before = g.fog.sees(foe.pos.x, foe.pos.z) || !!(B.held & 1);
    const by = g.spawn('linesman', 0, B.x + BEACON.REACH - 1, B.z); g.poseUnits(0); g.fog.update(g, 1, true);
    check(!before && !!(B.held & 1) && g.fog.sees(foe.pos.x, foe.pos.z) && !g.fog.sees(B.x - 50, B.z), `a body beside the beacon lets its side see ${BEACON.SEE} m round it, and no further`);
    by.alive = false; far.alive = false; g.units = g.units.filter(u => u.alive); g.poseUnits(0); check(!(B.held & 1), 'walk away and the beacon goes dark for that side'); }
}

// 6. The natural's rock wall stops a body until it is broken; then the way is open.
{
  setSides(0, 2); LAYOUT.fair = true; const code = [1, 2, 21, 22].find(c => { setMap(c); return TER.walls.length > 0; })!; const g = match(code);
  const [wx, wz, a] = TER.walls[0], [nx, nz] = MAP.sites![0], ox = wx + Math.cos(a) * 9, oz = wz + Math.sin(a) * 9, u = g.spawn('linesman', 0, ox, oz);
  for (let i = 0; i < 400; i++) { const dx = nx - u.pos.x, dz = nz - u.pos.z, d = Math.hypot(dx, dz); u.pos.x += dx / d * .1; u.pos.z += dz / d * .1; g.collide(u, nx, nz); }
  const blocked = Math.hypot(u.pos.x - nx, u.pos.z - nz) > 15;
  for (const p of g.props) if (p.name === 'Rock wall' && Math.hypot(p.x - wx, p.z - wz) < 8) g.damageProp(p, 1e5, null);
  for (let i = 0; i < 400; i++) { const dx = nx - u.pos.x, dz = nz - u.pos.z, d = Math.hypot(dx, dz); if (d < 1) break; u.pos.x += dx / d * .1; u.pos.z += dz / d * .1; g.collide(u, nx, nz); }
  check(blocked && Math.hypot(u.pos.x - nx, u.pos.z - nz) < 6, `map ${code}: the rock wall across the natural's back way stops a body walking straight in, and once broken it walks through`);
}

// 7. Every field can be walked to from home, and island fields cannot.
{
  // Props (rock spires, the wrecked hauler) are left out: this is about the cliffs. The clock is moved on by hand, as a match would.
  for (const code of [1, 22, 531]) { const g = match(code); g.spires = []; const fields = (MAP.sites || []).map(s => [s[0], s[1]]); let missed: number[] = [];
    fields.forEach(([x, z], i) => { const r = g.spawn('rigger', 0, 3, 3); let ok = false; for (let t = 0; t < 120 * 30; t++) { g.time += 1 / 30; g.poseUnits(0); g.moveTo(r, x, z, 1 / 30, 3); if (Math.hypot(r.pos.x - x, r.pos.z - z) < 6) { ok = true; break; } } if (!ok) missed.push(i); r.alive = false; });
    check(!missed.length, `map ${code}: a Rigger walks from the yard to every ore field${missed.length ? ' (not ' + missed.join(', ') + ')' : ''}`);
    for (const f of TER.fields) { const r = g.spawn('rigger', 0, 3, 3); for (let t = 0; t < 90 * 30; t++) { g.time += 1 / 30; if (t % 15 === 0) g.poseUnits(0); g.moveTo(r, f.x, f.z, 1 / 30, 3); } check(r.pos.y < STEP, `map ${code}: nobody walks onto the island field at ${Math.round(f.x)}, ${Math.round(f.z)}`); r.alive = false; }
  }
}

// 8. Bright seams carry more per load.
{
  const g = match(1); const bright = g.ores.filter(o => (o.rich || 1) > 1); check(bright.length > 0 && bright.length % 2 === 0, `Switchback has bright seams (${bright.length}), in matched pairs`);
}

// 9. Team maps. Crossing has four starts and Wheel eight; everything on them is the same for every start: each ridge, ramp, vent, beacon, rock
//    wall, field and ore seam turned one start round lands on another. Every start layout (2v2, 3v3, 4v4, free for all) is fair by the same turn.
{
  const RING: number[] = []; for (const b of MAPS.map((m, i) => m.ring ? i : -1).filter(i => i >= 0)) for (let size = 0; size < SIZES.length; size++) RING.push(b + 10 * size);
  let bad: string[] = [], counts: string[] = []; setSides(0, 2);
  for (const code of RING) { LAYOUT.fair = true; setMap(code); const n = MAP.ring!, name = `${code} ${MAPS[code % 10].name} ${SIZES[Math.floor(code / 10) % 10].name}`, T1 = (x: number, z: number) => turn(MAP, 1, x, z);
    for (const R of TER.ridges) { const a = T1(R.ax, R.az), b = T1(R.bx, R.bz); const t = TER.ridges.find(q => q.kind === R.kind && Math.abs(q.r - R.r) < .01 && ((near([q.ax, q.az], a) && near([q.bx, q.bz], b)) || (near([q.ax, q.az], b) && near([q.bx, q.bz], a))));
      if (!t || !R.ramps.every(m => t.ramps.some(o => near([o.tx, o.tz], T1(m.tx, m.tz)) && near([o.fx, o.fz], T1(m.fx, m.fz))))) bad.push(name + ' ridge'); }
    for (const v of TER.vents) if (!TER.vents.some(w => near(w, T1(v[0], v[1]), .5))) bad.push(name + ' vent');
    for (const b of TER.beacons) if (!TER.beacons.some(c => near([c.x, c.z], T1(b.x, b.z)))) bad.push(name + ' beacon');
    for (const w of TER.walls) if (!TER.walls.some(q => near(q, T1(w[0], w[1])))) bad.push(name + ' wall');
    for (const f of TER.fields) if (!TER.fields.some(q => near([q.x, q.z], T1(f.x, f.z)))) bad.push(name + ' island field');
    // An empty main base is a start nobody holds in a one on one match: it stands where a start stands, so it is checked with the starts.
    for (const [i, st] of MAP.sites!.entries()) if (!(MAP.mains || []).includes(i) && !MAP.sites!.some(q => near(q, T1(st[0], st[1]), .3))) bad.push(name + ' field');
    for (const i of MAP.mains || []) if (!MAP.starts!.some(q => near(q, MAP.sites![i], .3))) bad.push(name + ' empty base');
    for (const st of MAP.starts!) if (!MAP.starts!.some(q => near(q, T1(st[0], st[1]), .1))) bad.push(name + ' start');
    if (MAP.starts!.length !== n) bad.push(name + ' starts');
    if (!TER.ridges.some(R => R.ramps.length) || !TER.beacons.length) bad.push(name + ' has no high ground or no beacon');
    counts.push(`${name.split(' ').slice(1).join(' ')}: ${TER.ridges.length} ridges, ${TER.walls.length} walls, ${TER.vents.length} vents, ${TER.beacons.length} beacons, ${TER.fields.length} island fields`);
    // Seams as the match lays them.
    if (code % 10 === 6 || code === 7) { const g = match(code); const ores = g.ores.map(o => [o.pos.x, o.pos.z]); const miss = ores.filter(([x, z]) => !ores.some(q => near(q, T1(x, z), 1.5))).length; if (miss) bad.push(`${name}: ${miss} seams with no turned copy`); }
  }
  check(!bad.length, `all ${RING.length} team maps: every start has the same ground, fields, seams, vents, beacons and walls${bad.length ? ' (' + [...new Set(bad)].slice(0, 6).join('; ') + ')' : ''}`);
  for (const c of counts) console.log('  ' + c);
  // Start layouts: same team sizes, no start twice, and each team is the first one turned round.
  let lay: string[] = [];
  for (const [nn, list] of Object.entries(TEAM_LAYOUTS)) { const n = +nn; for (const L of list) { const key = (t: number[]) => [...t].sort((a, b) => a - b).join(','), used = L.teams.flat();
    if (new Set(used).size !== used.length || used.some(i => i < 0 || i >= n)) lay.push(L.name + ' reuses a start');
    for (const t of L.teams) if (!Array.from({ length: n }, (_, r) => key(L.teams[0].map(i => (i + r) % n))).includes(key(t)) || t.length !== L.teams[0].length) lay.push(`${n} starts ${L.name}`); } }
  check(!lay.length && TEAM_LAYOUTS[4].length >= 3 && TEAM_LAYOUTS[8].some(L => L.name === '4v4'), `team start layouts (2v2, 3v3, 4v4, free for all) are fair by the turn${lay.length ? ' (' + lay.join('; ') + ')' : ''}`);
  // Every field on a team map can be walked to from start 0.
  { const g = match(26); g.spires = []; const missed: number[] = []; (MAP.sites || []).forEach(([x, z], i) => { const r = g.spawn('rigger', 0, 3, 3); let ok = false; for (let t = 0; t < 150 * 30; t++) { g.time += 1 / 30; g.poseUnits(0); g.moveTo(r, x, z, 1 / 30, 3); if (Math.hypot(r.pos.x - x, r.pos.z - z) < 6) { ok = true; break; } } if (!ok) missed.push(i); r.alive = false; });
    check(!missed.length, `Crossing Large: a Rigger walks from the yard to every field${missed.length ? ' (not ' + missed.join(', ') + ')' : ''}`); }
}

// 10. The map maker. Every new map passes the check and comes back the same from its code; a field nobody can walk to, a far base on top of the
//     yard and high ground on a base are turned away; a made map plays; and putting it away gives the map back as it was.
{
  setSides(0, 2); LAYOUT.fair = true; setMap(1); const plain = JSON.stringify(TER.ridges.map(r => [r.ax, r.az]));
  let bad: string[] = [], longest = 0;
  for (let b = 0; b < 3; b++) for (let s = 0; s < 3; s++) { const P = starterPlan(b, s), c = planCode(P), Q = parsePlan(c); longest = Math.max(longest, c.length);
    if (!Q || JSON.stringify(Q) !== JSON.stringify(P)) bad.push(`${b}/${s} code`); const v = checkPlan(Q!); if (!v.ok) bad.push(`${b}/${s}: ${v.problems.join(' ')}`);
    if (TER.ridges.length !== 2 || TER.beacons.length !== 1 || TER.vents.length !== 2 || (MAP.sites || []).length !== 4) bad.push(`${b}/${s} pieces`); }
  check(!bad.length && longest < 120, `a new made map on every map and size passes the check, and its code (at most ${longest} letters) gives the same map back${bad.length ? ' (' + bad.slice(0, 3).join('; ') + ')' : ''}`);
  // A field ringed by ridges with no way up or round.
  const P = starterPlan(2, 0), [fx, fz] = [P.items[0][1], P.items[0][2]], ring: number[][] = [];
  for (let i = 0; i < 8; i++) { const a0 = i / 8 * 6.2832, a1 = (i + 1) / 8 * 6.2832; ring.push([PK.ridge, fx + Math.cos(a0) * 22, fz + Math.sin(a0) * 22, fx + Math.cos(a1) * 22, fz + Math.sin(a1) * 22]); }
  const shut = checkPlan({ ...P, items: [...P.items, ...ring] });
  const near0 = checkPlan({ ...P, out: [40, 20] }), onBase = checkPlan({ ...P, items: [...P.items, [PK.ledge, 10, 10, 20, 10, 8]] });
  check(!shut.ok && shut.problems.some(p => p.includes('cannot be walked to')), 'a field shut in by ridges with no ramp is turned away');
  check(!near0.ok && !onBase.ok && onBase.problems.some(p => p.includes('High ground')), 'a far base on top of the yard, and high ground on a base, are turned away');
  // With a rock wall across the only way in, the field still counts as reachable: the wall can be broken.
  const walled = checkPlan({ ...P, items: [...P.items, ...ring.slice(1), [PK.wall, fx + Math.cos(.3927) * 20.3, fz + Math.sin(.3927) * 20.3, Math.round(.3927 * 180 / Math.PI), 12]] });
  check(walled.problems.every(p => !p.includes('cannot be walked to')) && !reachable(0, 0, fx, fz) && TER.walls.length === 2, 'a field behind a rock wall counts as reachable, since the wall can be broken (and the wall does block the way while it stands)');
  // A made map plays: the ground is the plan's, the match runs, and the ground stays with the match when another map is laid in between (as a server does).
  const v = checkPlan(P), code = MADE.code; const g = match(planMap(P)); const madeKey = TER.key; run(g, 60);
  usePlan(null); setMap(1); usePlan(code); setMap(planMap(P)); g.pin();
  check(v.ok && g.phase === 'play' && TER.key === madeKey && TER.ridges.length === 2 && g.made.code === code, `a made map plays, and its match lays its own ground again after another map (phase ${g.phase}, ${TER.ridges.length} ridges)`);
  usePlan(null); setMap(1); check(JSON.stringify(TER.ridges.map(r => [r.ax, r.az])) === plain, 'putting the made map away gives the map back as it was');
}

// 9. A body standing exactly where it is told to stop short of nothing (a ramp waypoint sets the stop to 0) stays a number. It used to divide
//    by zero there: its position went NaN, the bodies steering by it followed, and a won match ran to the time limit (stream L).
{
  const g = match(0), u = g.spawn('rigger' as any, 0, 10, 10), x = u.pos.x, z = u.pos.z;
  const arrived = g.moveTo(u, x, z, 1 / 30, 0);
  check(Number.isFinite(u.pos.x) && Number.isFinite(u.pos.z) && u.pos.x === x && u.pos.z === z && arrived, `a body already on its stop point stays put and arrives (${u.pos.x}, ${u.pos.z})`);
}

// 10. Ground nobody walks on: the trunk walls of Capwood and the lava of the Slagworks. Only those two maps have any. A body pushed straight at it stays
//     on its own side; the computer walks every lane from one base to the other (the road, the flank and the flank's twin across the map), with every
//     solid prop standing, and a Rigger reaches every ore field.
{
  let others = 0; for (const code of [0, 1, 2, 10, 21, 32, 6, 7, 531]) { LAYOUT.fair = true; setMap(code); others += TER.bars.length; }
  check(others === 0, 'no other map has trunk walls or lava');
  for (const code of [8, 9, 18, 29, 938, 939]) {
    const g = match(code), [fx, fz] = swapEnd(0, 0), name = `map ${code} ${MAP.name}`;
    const B = TER.bars.find(b => Math.hypot(b.bx - b.ax, b.bz - b.az) > 12 && Math.hypot((b.ax + b.bx) / 2, (b.az + b.bz) / 2) < 140)!;
    if (code < 20) { const mx = (B.ax + B.bx) / 2, mz = (B.az + B.bz) / 2, l = Math.hypot(B.bx - B.ax, B.bz - B.az), nx = -(B.bz - B.az) / l, nz = (B.bx - B.ax) / l, u = g.spawn('linesman', 0, mx + nx * (B.r + 4), mz + nz * (B.r + 4));
      for (let i = 0; i < 120; i++) { u.pos.x -= nx * .2; u.pos.z -= nz * .2; g.collide(u, mx - nx * 20, mz - nz * 20); }
      check(segD(u.pos.x, u.pos.z, B.ax, B.az, B.bx, B.bz) >= B.r - .05 && (u.pos.x - mx) * nx + (u.pos.z - mz) * nz > 0, `${name}: a body pushed straight at the ${B.kind === 'lava' ? 'lava' : 'trunk wall'} stays on its own side`); }
    // the lanes: the road, the flank, and the flank turned round the middle (the third lane), each walked from the yard to the far base
    const fl = [...MAP.flank].reverse(), lanes: [string, number[][]][] = [['road', [[fx, fz]]], ['flank', [...fl.map(p => [p[0], p[1]]), [fx, fz]]], ['far flank', [...MAP.flank.map(p => swapEnd(p[0], p[1])).filter(([x, z]) => !TER.ridges.some(R => segD(x, z, R.ax, R.az, R.bx, R.bz) < R.r + 4)), [fx, fz]]]];   // the far flank is no bot's path: a point of it on high ground is left out
    for (const [lane, pts] of lanes) { const l0 = Math.hypot(pts[0][0], pts[0][1]) || 1, u = g.spawn('linesman', 0, pts[0][0] / l0 * 16, pts[0][1] / l0 * 16); let k = 0, t = 0; for (; t < 150 * 30 && k < pts.length; t++) { g.time += 1 / 30; if (t % 15 === 0) g.poseUnits(0); const [x, z] = pts[k]; g.moveTo(u, x, z, 1 / 30, 3); g.collide(u, x, z); if (Math.hypot(u.pos.x - x, u.pos.z - z) < (k === pts.length - 1 ? 12 : 8)) k++; }
      check(k === pts.length, `${name}: the computer walks the ${lane} from the yard to the far base (${(t / 30).toFixed(0)} s${k < pts.length ? `, stuck at ${Math.round(u.pos.x)}, ${Math.round(u.pos.z)} on the way to point ${k}` : ''})`); u.alive = false; }
    const fields = (MAP.sites || []).map(s => [s[0], s[1]]); let missed: number[] = [];
    fields.forEach(([x, z], i) => { const r = g.spawn('rigger', 0, 3, 3); let ok = false; for (let t = 0; t < 150 * 30; t++) { g.time += 1 / 30; if (t % 15 === 0) g.poseUnits(0); g.moveTo(r, x, z, 1 / 30, 3); g.collide(r, x, z); if (Math.hypot(r.pos.x - x, r.pos.z - z) < 7) { ok = true; break; } } if (!ok) missed.push(i); r.alive = false; });
    check(!missed.length, `${name}: a Rigger walks from the yard to every ore field${missed.length ? ' (not ' + missed.map(i => `${i} at ${fields[i].map(Math.round)}`).join(', ') + ')' : ''}`);
  }
}

void VHOME;
console.log(fail.length ? `\n${fail.length} FAILED` : '\nALL PASS'); process.exit(fail.length ? 1 : 0);

// The cover kit (src/cover.ts), headless: rule 1 (a match nobody plays in gets no cover and draws no dice), the layout on every map (mirrored,
// clear of worker walks and bot lanes), real cover against shots, bot shots, bot sight and blasts, the perch and its height bonus, breaking,
// and seeded bot walks in matches a person plays in (side on auto): no bot stuck on cover, and the ore banked close to the same match without it.
// Run: node tools/run-ts.mjs test/cover.ts [walks]   (walks: how many seeded walks, 30 by default; 0 skips them)
import * as THREE from 'three';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless, reseed, rnd } from '../src/gfx';
import { DIFFS, UNIT, MAP, VHOME, VAST, setMap, setSides, setTeamGame, mapCode, startXZ, swapEnd, type Unit, type Prop } from '../src/data';
import { FACTION as F_ } from '../src/data';
import { clearMatch, type TeamPlan } from '../src/core/sides';
import { turn as ringTurn } from '../src/teammaps';
import * as T from '../src/terrain';
import { COVER, placeCover, layout, upK, coverDmg, coverNormal, type CoverKind, type CoverHint } from '../src/cover';
import { eyeOf } from '../src/moveplay';
import { reachK, REACH } from '../src/factions/ironhold/rules';
initHeadless();
for (let t = 6; t < 24; t++) if (!F_[t]) F_[t] = F_[t % 3];
/** The seeded bot-only match's result line, as test/gunplay.ts has it (rule 1). */
const BOT_MD5 = '9a8eec0c25fabce9e6802dd8ebd8d007';
const WALKS = process.argv[2] === undefined ? 30 : +process.argv[2], FROM = +(process.argv[3] || 0);
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
let seed = 5; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
/** A match on `code` with a person on the home side (people: the sides a person plays). */
const match = (code = 0, home = 0, out = 2, people = [0]) => {
  clearMatch(); setMap(code); const [H, O] = setSides(home, out); const g = new Game(noPipe(), noHud, DIFFS[1], code, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; (g as any).introT = 0; for (const u of g.units) u.pilot = 0; g.human = g.human.map((_, t) => people.includes(t === H ? 0 : t === O ? 1 : -1));
  return { g, H, O };
};
const frame = (g: Game, held: string[] = [], dt = 1 / 30) => { if ((g as any).phase === 'card') (g as any).phase = 'play'; g.keys.clear(); for (const k of held) g.keys.add(k); g.mdx = g.mdy = 0; g.update(dt); g.evq!.length = 0; };
const frames = (g: Game, n: number, held: string[] = []) => { for (let i = 0; i < n; i++) frame(g, held); };
/** Flat open ground: no solid rock, building, body, ore or slope (litter and loose boulders there are cleared) within `rx` metres along x and `rz` along z. */
function open(g: Game, rx = 40, rz = 16): [number, number] {
  const inBox = (px: number, pz: number, x: number, z: number, r: number) => Math.abs(px - x) < rx + r && Math.abs(pz - z) < rz + r;
  for (let i = 0; i < 40000; i++) { const x = -320 + Math.random() * 640, z = -320 + Math.random() * 640; if (Math.hypot(x - VHOME.x / 2, z - VHOME.z / 2) > (MAP.rad || 300) * .7) continue;
    if (g.buildings.some(b => inBox(b.pos.x, b.pos.z, x, z, 25)) || g.units.some(u => inBox(u.pos.x, u.pos.z, x, z, 15)) || g.ores.some(o => inBox(o.pos.x, o.pos.z, x, z, 6))) continue;
    if (g.props.some(p => p.alive && p.solid && inBox(p.x, p.z, x, z, p.r + 3))) continue;
    let flat = true; for (let a = -rx; a <= rx && flat; a += 2) for (let b = -rz; b <= rz && flat; b += 2) if (T.h(x + a, z + b) !== 0 || T.near(x + a, z + b, 1)) flat = false; if (!flat) continue;
    for (const p of g.props) if (p.alive && inBox(p.x, p.z, x, z, p.r + 3)) g.clearProp(p);   // litter and boulders go, so nothing else is in the rays' way
    return [x, z]; }
  throw new Error('no open ground');
}
/** Lays the pieces asked for (the map's cover hint list, src/cover.ts), at heading 0: u along +x, v along +z. */
function lay(g: Game, list: CoverHint[]) { (MAP as any).cover = list; try { placeCover(g); } finally { delete (MAP as any).cover; } return g.cover!.list.filter(p => p.cover!.side === 0); }
/** Finds open ground and lays the pieces there, offsets (dx, dz, kind) from it; looks again when a piece or its mirror copy does not fit. */
function layOpen(g: Game, list: [CoverKind, number, number][]): { x: number; z: number; ps: Prop[] } {
  for (let k = 0; k < 40; k++) { const [x, z] = open(g), n0 = g.props.length, ps = lay(g, list.map(([kind, dx, dz]) => [kind, x + dx, z + dz, 0] as CoverHint));
    if (ps.length === list.length) return { x, z, ps }; g.props.length = n0; g.cover = null; }
  throw new Error('no room for the test pieces');
}
const eyeY = (g: Game) => g.me!.pos.y + eyeOf(g, g.me!);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const rayHit = (g: Game, o: THREE.Vector3, to: THREE.Vector3, skip: Unit | null = null) => { const d = to.clone().sub(o), L = d.length(); d.normalize(); return g.ray(o, d, L + 20, -1, skip); };
/** Distance from a point to a piece's footprint box. */
const toBox = (p: Prop, x: number, z: number) => { const pc = p.cover!, dx = x - pc.x, dz = z - pc.z, u = dx * pc.c + dz * pc.s, v = -dx * pc.s + dz * pc.c; return Math.hypot(Math.max(0, Math.abs(u) - pc.hu), Math.max(0, Math.abs(v) - pc.hv)); };
const segBox = (p: Prop, a: number[], b: number[]) => { let m = 1e9; const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / .25)); for (let i = 0; i <= n; i++) m = Math.min(m, toBox(p, a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)); return m; };
const drive = (g: Game, u: Unit) => { g.possess(u, true); (g as any).safeT = 0; u.hp = u.maxHp = 1e6; frames(g, 3); };

// ---------------------------------------------------------------- 1. rule 1
{
  // a bot-only match: nothing calls placeCover, so no pieces, and the seeded match's result line is the same as before the cover kit
  const { g } = match(0, 0, 1, []); for (let i = 0; i < 60 * 30; i++) frame(g);
  check(!g.cover && !g.props.some(p => p.cover), 'a bot-only match has no cover state and zero pieces after a minute');
  const r = spawnSync('node', ['tools/run-ts.mjs', 'tools/review.ts', '{"home":0,"out":2,"map":1,"seed":2,"mins":4}'], { encoding: 'utf8' }), line = (r.stdout || '').trim(), sum = createHash('md5').update(line + '\n').digest('hex');
  check(sum === BOT_MD5, `a seeded bot-only match comes out byte for byte as before (md5 ${sum})`);
  // laying cover draws nothing from the match's dice or from Math.random
  const m = match(1, 0, 1); reseed(4242); const real = Math.random; let calls = 0; Math.random = () => { calls++; return real(); };
  placeCover(m.g); Math.random = real; const a = rnd(); reseed(4242); const b = rnd();
  check(a === b && calls === 0 && m.g.cover!.list.length > 0, `placeCover lays ${m.g.cover!.list.length} pieces and draws nothing from the match dice (next draw ${a.toFixed(6)} = ${b.toFixed(6)}) or Math.random (${calls} calls)`);
  // the same map and seed lay the same pieces on every screen, and another seed lays them differently
  const m2 = match(1, 0, 1); placeCover(m2.g); const m3 = match(1, 0, 1); placeCover(m3.g, 7);
  check(JSON.stringify(layout(m.g)) === JSON.stringify(layout(m2.g)) && JSON.stringify(layout(m3.g)) !== JSON.stringify(layout(m.g)), 'the same map and seed always give the same layout; another seed gives another');
}

// ---------------------------------------------------------------- 2. the layout on every map
{
  const codes: number[] = []; for (let b = 0; b < 6; b++) { for (let s = 0; s < VAST; s++) codes.push(mapCode(b, s)); codes.push(mapCode(b, VAST) + 100, mapCode(b, VAST) + 1300); }
  let worstM = 0, badM = '', badC = '', badK = '', minN = 99, maxN = 0, nPerch = 0, worstR = 1e9, worstL = 1e9;
  for (const code of codes) {
    const { g } = match(code, 0, 1); placeCover(g); const L = g.cover!.list, by = [0, 0], kinds: Record<string, number> = {};
    for (const p of L) { by[p.cover!.side]++; kinds[p.cover!.kind + p.cover!.side] = (kinds[p.cover!.kind + p.cover!.side] || 0) + 1; }
    for (const p of L) if (p.cover!.side === 0) { const q = L.find(o => o.cover!.side === 1 && o.cover!.slot === p.cover!.slot); const [mx, mz] = swapEnd(p.x, p.z); const d = q ? Math.hypot(q.x - mx, q.z - mz) : 1e9; if (d > worstM) worstM = d; if (d > .5 && !badM) badM = `${code} ${p.cover!.kind}`; }
    if (by[0] !== by[1] && !badC) badC = `${code}: ${by[0]} against ${by[1]}`;
    minN = Math.min(minN, by[0]); maxN = Math.max(maxN, by[0]); if (kinds.perch0) nPerch++;
    // clearances, worked out here from the map: each start's walk to its ore and each field's, the lanes from start to start and to the middle
    const S = [startXZ(0), swapEnd(...startXZ(0))], mid = [VHOME.x / 2, VHOME.z / 2], routes: number[][][] = [], lanes: number[][][] = [];
    for (const s of [...S, ...(MAP.sites || []).map(q => [q[0], q[1]])]) for (const o of g.ores) if (Math.hypot(o.pos.x - s[0], o.pos.z - s[1]) < 42) routes.push([s, [o.pos.x, o.pos.z]]);
    lanes.push([S[0], S[1]], [S[0], mid], [S[1], mid]);
    for (const p of L) { for (const [a, b] of routes) { const d = segBox(p, a, b); if (d < worstR) worstR = d; if (d < COVER.routeClear - .05 && !badK) badK = `${code} ${p.cover!.kind} ${d.toFixed(2)} m from a worker walk`; }
      for (const [a, b] of lanes) { const d = segBox(p, a, b); if (d < worstL) worstL = d; if (d < COVER.laneClear - .05 && !badK) badK = `${code} ${p.cover!.kind} ${d.toFixed(2)} m from a lane`; } }
  }
  check(!badC, `every 1v1 map (${codes.length} layouts: six maps, four sizes, two turns of Vast) gives both sides the same count of pieces (${minN} to ${maxN} a side) ${badC}`);
  check(!badM, `each piece's copy on the far side is its mirror image to within 0.5 m (worst ${worstM.toFixed(3)} m) ${badM}`);
  check(nPerch >= codes.length - 2, `the middle has a perch on ${nPerch} of ${codes.length} layouts`);
  check(!badK, `no piece within ${COVER.routeClear} m of a worker's walk (closest ${worstR.toFixed(2)} m) or ${COVER.laneClear} m of a lane (closest ${worstL.toFixed(2)} m) ${badK}`);
  // the team maps: every side gets the same pieces, turned round the middle
  const plans: [string, TeamPlan, number][] = [['Crossing 2v2', { n: 4, groups: [[0, 1], [2, 3]], facs: [0, 1, 2, 0] }, 6], ['Wheel 4v4', { n: 8, groups: [[0, 1, 2, 3], [4, 5, 6, 7]], facs: [0, 1, 2, 0, 1, 2, 0, 1] }, 7]];
  for (const [name, plan, code] of plans) {
    clearMatch(); setMap(code); setTeamGame(plan); const g = new Game(noPipe(), noHud, DIFFS[1], code, null, null, true); g.noRender = true; g.evq = []; g.phase = 'play';
    placeCover(g); const L = g.cover!.list, n = plan.n, by = Array(n).fill(0); for (const p of L) by[p.cover!.side]++; let worst = 0;
    for (const p of L) if (p.cover!.side === 0) for (let i = 1; i < n; i++) { const q = L.find(o => o.cover!.side === i && o.cover!.slot === p.cover!.slot), [x, z] = ringTurn(MAP, i, p.x, p.z); worst = Math.max(worst, q ? Math.hypot(q.x - x, q.z - z) : 1e9); }
    check(by.every(k => k === by[0]) && by[0] > 0 && worst < .5, `${name}: every side gets ${by[0]} pieces, each a turned copy of the first side's to within 0.5 m (worst ${worst.toFixed(3)} m)`);
    setTeamGame(null);
  }
}

// ---------------------------------------------------------------- 3. real cover: rays, the driven body behind a low wall, bot shots and sight
{
  const { g, H, O } = match(20, 0, 2); const { x, z, ps: [wall, block, screen] } = layOpen(g, [['low', 0, 0], ['tall', 30, 0], ['screen', -30, 0]]);
  const hitsProp = (h: any, p: Prop) => !!h && h.prop === p;
  check(hitsProp(rayHit(g, V(x, .9, z - 12), V(x, .9, z + 12)), wall) && hitsProp(rayHit(g, V(x + .8, .9, z + 12), V(x + .8, .9, z - 12)), wall), 'a chest-height ray (0.9 m) is stopped by the low wall, from either side');
  check(!hitsProp(rayHit(g, V(x, 1.25, z - 12), V(x, 1.25, z + 12)), wall), 'a ray over the top (1.25 m) is not');
  check(hitsProp(rayHit(g, V(x + 30, 2.2, z - 12), V(x + 30, 2.2, z + 12)), block) && hitsProp(rayHit(g, V(x - 30, 2.6, z - 12), V(x - 30, 2.6, z + 12)), screen) && hitsProp(rayHit(g, V(x - 33, .4, z + 12), V(x - 33, .4, z - 12)), screen), 'a tall block (at 2.2 m) and a sight screen (at 2.6 m and 0.4 m) stop rays');
  check(!rayHit(g, V(x + 30, 2.75, z - 12), V(x + 30, 2.75, z + 12)) && !rayHit(g, V(x - 30, 3.1, z - 12), V(x - 30, 3.1, z + 12)), 'and rays just over their tops go by');
  // the driven Rifle crouches behind the wall (on the +z side); the far side is -z
  const me = g.spawn('linesman', H, x, z + .3 + UNIT.linesman.rad * .75 + .15); drive(g, me); g.yaw = 0; frames(g, 20, ['ControlLeft']);
  const fan = (from: THREE.Vector3) => { let body = 0, low = 0, weak = 0, n = 0, wallN = 0; for (let h = .05; h <= 2.2; h += .05) for (const dx of [-.35, -.15, 0, .15, .35]) { n++; const hh = rayHit(g, from, V(me.pos.x + dx, h, me.pos.z)); if (hh?.unit === me) { body++; const at = from.clone().add(V(me.pos.x + dx, h, me.pos.z).sub(from).normalize().multiplyScalar(hh.dist)); if (at.y < COVER.low.h) low++; if (hh.part === 'weak') weak++; } else if (hitsProp(hh, wall)) wallN++; } return { body, low, weak, n, wallN }; };
  for (const dist of [12, 30]) { const f = fan(V(x, 1.58, z - dist)); check(f.body === 0 && f.wallN > f.n / 3, `crouched behind the low wall, none of ${f.n} rays from a standing eye ${dist} m off on the far side touches the body (${f.wallN} hit the wall, the rest go over)`); }
  { const f = fan(V(x, 1.58 + 3, z - 30)); check(f.body > 0, `from 3 m higher up (a perch), the same crouched body can be hit (${f.body} of ${f.n} rays)`); }
  frames(g, 25); const f = fan(V(x, 1.58, z - 30));
  check(f.body > 0 && f.low === 0 && f.weak > 0, `standing, it is hit only above the wall's top: head and shoulders (${f.body} rays touch it, ${f.weak} in the weak point, ${f.low} below ${COVER.low.h} m)`);
  // a bot's shot at it: stopped by the wall while it crouches, through while it stands
  const foe = g.spawn('linesman', O, x, z - 25); foe.hp = foe.maxHp = 1e6; foe.target = me; frames(g, 20, ['ControlLeft']); foe.target = me;
  const h0 = me.hp, w0 = wall.hp; g.damage(me, 10, foe); check(me.hp === h0 && wall.hp < w0, `a bot's shot at the crouched body hits the wall instead (body ${h0 - me.hp}, wall -${(w0 - wall.hp).toFixed(1)})`);
  frames(g, 25); foe.target = me; const h1 = me.hp; g.damage(me, 10, foe); check(me.hp < h1, `the same shot at the standing body lands (-${(h1 - me.hp).toFixed(1)})`);
  // bot sight: a bot looking for something to shoot does not pick the crouched body behind the wall; standing, it does
  frames(g, 20, ['ControlLeft']); let picked = false; for (let i = 0; i < 90; i++) { frame(g, ['ControlLeft']); me.hp = 1e6; if (foe.target === me) picked = true; }
  let seen = false; for (let i = 0; i < 90; i++) { frame(g); me.hp = 1e6; if (foe.target === me) seen = true; }
  check(!picked && seen, `a bot 25 m off does not choose the crouched body as a target (${picked ? 'it did' : 'it did not'}); it chooses it once it stands (${seen})`);
  // a blast on the far side of the tall block is mostly stopped; the same blast in the open is not
  const a = g.spawn('linesman', O, x + 30, z + 1.6), b = g.spawn('linesman', O, x + 60, z + 1.6); for (const u of [a, b]) { u.hp = u.maxHp = 1e6; u.cd = 99; }
  g.explode(V(x + 30, .5, z - 3), H, 60, 8, me); g.explode(V(x + 60, .5, z - 3), H, 60, 8, me);
  const la = 1e6 - a.hp, lb = 1e6 - b.hp; check(la > 0 && Math.abs(la / lb - COVER.blastShield) < .02, `a grenade's blast behind a tall block deals ${(la / lb * 100).toFixed(0)}% of what it deals in the open (${la.toFixed(1)} against ${lb.toFixed(1)})`);
  // the bullet hole goes on the face that was hit
  const n = new THREE.Vector3(); coverNormal(wall, x, .6, z - .3, n); check(n.z < -.99, 'a hit on the wall\'s far face gets that face\'s normal for its mark');
  check(g.surfOf(wall) === 'rock' && g.surfOf(block) === 'metal' && g.surfOf(screen) === 'metal', `bullet impacts use the right surface: the concrete low wall gives ${g.surfOf(wall)}, the crate block and the sheet screen ${g.surfOf(block)}`);
}

// ---------------------------------------------------------------- 4. the perch: walking up, the eye up there, the reach bonus, and a fall when it breaks
{
  const { g, H, O } = match(20, 0, 2); const { x, z, ps: [perch] } = layOpen(g, [['perch', 0, 0]]); const pc = perch.cover!, ramp = pc.parts.find(q => q.rise)!, deck = pc.parts[0];
  const me = g.spawn('linesman', H, x + ramp.cu - ramp.hu - 1.5, z + ramp.cv); drive(g, me);
  const loc = () => [me.pos.x - pc.x, me.pos.z - pc.z];
  g.yaw = Math.PI / 2; let peak = 0; for (let i = 0; i < 30 * 6 && loc()[0] < ramp.cu + ramp.hu + .4; i++) { frame(g, ['KeyW']); peak = Math.max(peak, me.pos.y); }
  check(loc()[0] >= ramp.cu + ramp.hu && me.pos.y > pc.gy + COVER.perch.h - .05, `the driven body walks up the ramp to the landing (${me.pos.y.toFixed(2)} m up)`);
  g.yaw = Math.PI; for (let i = 0; i < 30 * 4 && loc()[1] > deck.cv; i++) frame(g, ['KeyW']); frames(g, 10);
  const eye = eyeY(g), want = pc.gy + COVER.perch.h + UNIT.linesman.eye;
  check(Math.abs(loc()[1] - deck.cv) < 1 && Math.abs(eye - want) < .05, `and onto the deck, its eye ${eye.toFixed(2)} m up (deck ${COVER.perch.h} m + eye ${UNIT.linesman.eye} m = ${want.toFixed(2)})`);
  // a rail keeps it on: walking at the deck's back edge, it stays up
  g.yaw = 0; frames(g, 30 * 2, ['KeyW']); check(me.pos.y > pc.gy + COVER.perch.h - .05, 'walking at the far rail, it stays on the deck');
  // the reach bonus: 2 m or more over the target's ground stretches the rifle's reach by a quarter; 1 m does not
  const y = me.pos.y; check(upK(g, me, x + 50, z, y - 2) === COVER.upK && upK(g, me, x + 50, z, y - 1) === 1 && upK(g, me, x + 50, z) === COVER.upK, `standing 2 m over its target's ground the reach multiplier is ${upK(g, me, x + 50, z, y - 2)}; 1 m over it is ${upK(g, me, x + 50, z, y - 1)}`);
  const end = REACH.linesman[1]; check(reachK('linesman', end + 5, 1) === 0 && reachK('linesman', end + 5, COVER.upK) > 0 && reachK('linesman', end * COVER.upK, COVER.upK) === 0, `the Rifle's shot is spent at ${end} m from level ground and at ${end * COVER.upK} m from the perch`);
  // a bot on the ground does not walk up the ramp: it is held off the piece's whole box
  const bot = g.spawn('linesman', O, x + ramp.cu, z + ramp.cv); bot.hp = bot.maxHp = 1e6; g.collide(bot, x, z); check(toBox(perch, bot.pos.x, bot.pos.z) > .1 && bot.pos.y === T.h(bot.pos.x, bot.pos.z), 'a bot put on the ramp is pushed off the perch\'s footprint, onto the ground');
  bot.alive = false;
  // the perch breaks: the rider falls to the ground
  g.damageProp(perch, 1e6, null); let air = false; for (let i = 0; i < 60; i++) { frame(g); if (g.footY > .5) air = true; }
  check(!perch.alive && air && Math.abs(me.pos.y + g.footY - T.h(me.pos.x, me.pos.z)) < .02, `when the perch breaks its rider falls ${COVER.perch.h} m and lands on the ground (feet at ${(me.pos.y + g.footY).toFixed(2)})`);
}

// ---------------------------------------------------------------- 5. breaking: each piece's health, its damage states, and what breaks it fast
{
  const kinds: CoverKind[] = ['low', 'tall', 'perch', 'screen'], rifle = 15, nade = 75; let ok = true, gone = true; const notes: string[] = [];
  for (const kind of kinds) {
    const { g } = match(20, 0, 2); const { x, z, ps: [p] } = layOpen(g, [[kind, 0, 0]]); const hp = (COVER as any)[kind].hp; let hits = 0; const stages: number[] = [];
    while (p.alive && hits < 1000) { g.damageProp(p, rifle, null); hits++; if (p.cover!.stage !== (stages[stages.length - 1] ?? 0)) stages.push(p.cover!.stage); }
    const want = Math.ceil(hp / coverDmg(rifle, false)); if (hits !== want || stages.join() !== '1,2') ok = false; if (p.alive || rayHit(g, V(x, .5, z - 12), V(x, .5, z + 12))?.prop === p) gone = false;
    notes.push(`${kind} ${hp} hp: ${hits} rifle hits (states ${stages.join(', ')})`);
  }
  check(ok, `each piece breaks at its health, showing both damage states on the way: ${notes.join('; ')}`);
  check(gone, 'a broken piece is gone: shots go through where it stood');
  check(COVER.low.hp < COVER.screen.hp && COVER.screen.hp < COVER.tall.hp && COVER.tall.hp < COVER.perch.hp, 'the low wall is the weakest piece and the perch the strongest');
  const n = (amt: number, blast: boolean) => Math.ceil(COVER.low.hp / coverDmg(amt, blast));
  check(n(nade, true) <= 2 && n(30, false) < n(rifle, false) / 2.5, `explosives and heavy guns break cover fast, rifles slowly: a low wall takes ${n(nade, true)} grenades at their middle, ${n(30, false)} 30-point heavy shots, ${n(rifle, false)} rifle hits`);
}

// ---------------------------------------------------------------- 6. seeded bot walks in matches a person plays in, side on auto
if (WALKS > 0) {
  const maps = [0, 1, 2, 3, 4, 5, 10, 11, 12, 13, 14, 15, 20, 21, 22]; const sides: [number, number][] = [[0, 1], [0, 2], [1, 2], [1, 0], [2, 0], [2, 1]];
  /** The pieces this walk's map gets, laid in a match of their own: the same check runs on the match without cover against where they would be. */
  const ghosts = (code: number, home: number, out: number) => { const s0 = seed, { g } = match(code, home, out); placeCover(g); seed = s0; return g.cover!.list.map(p => ({ ...p, cover: { ...p.cover! } }) as Prop); };
  const walk = (i: number, cover: boolean) => {
    const code = maps[i % maps.length], [home, out] = sides[i % sides.length], ghost = cover ? [] : ghosts(code, home, out);
    seed = 1000 + i * 77; const { g, H } = match(code, home, out); g.dir.side(H).auto = true; if (cover) placeCover(g);
    const pieces = () => cover ? g.cover!.list.filter(p => p.alive) : ghost;
    const watch = new Map<Unit, { x: number; z: number; t: number }>(); let stuck = 0, worst = 0, what = '', meet = 0, inside = 0;
    for (let f = 0; f < 8 * 60 * 30 && g.phase !== 'over'; f++) {
      frame(g);
      if (f % 15 === 0) for (const u of g.units) {
        if (!u.alive || u.air || u === g.me) { watch.delete(u); continue; }
        const ps = pieces(), ds = ps.map(p => toBox(p, u.pos.x, u.pos.z)), d = Math.min(...ds), q = ps[ds.indexOf(d)], near = u.moving && d < UNIT[u.kind].rad * .75 + .6, w = watch.get(u);
        if (d <= 0 && cover) { inside++; if (process.env.COVER_LOG) console.log(`  inside: map ${code} ${g.time.toFixed(0)} s ${u.kind} ${JSON.stringify(u.order)} ${u.state}`); }
        if (!near) { watch.delete(u); continue; } meet++;
        if (!w || Math.hypot(u.pos.x - w.x, u.pos.z - w.z) > 1.5) { watch.set(u, { x: u.pos.x, z: u.pos.z, t: g.time }); continue; }
        const t = g.time - w.t; if (t > worst) { worst = t; what = `${u.kind} at ${u.pos.x.toFixed(0)}, ${u.pos.z.toFixed(0)}`; }
        if (t > 5) { stuck++; watch.delete(u); const pc = q.cover!, L = (x: number, z: number) => `${((x - pc.x) * pc.c + (z - pc.z) * pc.s).toFixed(1)}, ${(-(x - pc.x) * pc.s + (z - pc.z) * pc.c).toFixed(1)}`;
          if (process.env.COVER_LOG) console.log(`  held${cover ? '' : ' (no cover)'}: map ${code} ${g.time.toFixed(0)} s ${u.kind} ${u.id} by a ${pc.kind} (half ${pc.hu} x ${pc.hv}) at ${L(u.pos.x, u.pos.z)} in its frame; ${u.order.type} to ${L(u.order.x ?? 0, u.order.z ?? 0)}${u.order.path?.length ? ' by ' + L(u.order.path[0][0], u.order.path[0][1]) : ''}, state ${u.state}`); }
      }
    }
    const ore = g.stats.bySide.reduce((a, b) => a + (b || 0), 0);
    return { code, ore, mins: g.time / 60, over: g.phase === 'over', stuck, worst, what, meet, inside, n: g.cover ? g.cover.list.length : 0 };
  };
  let meet = 0, inside = 0, stuck = 0, stuck0 = 0, worst = 0, what = '', on = 0, off = 0, ended = 0, far = 0; const rows: string[] = [];
  for (let i = FROM; i < FROM + WALKS; i++) { const a = walk(i, true), b = walk(i, false); stuck += a.stuck; stuck0 += b.stuck; meet += a.meet; inside += a.inside; if (a.worst > worst) { worst = a.worst; what = `${a.what} on map ${a.code}`; } on += a.ore; off += b.ore; if (a.over || a.mins >= 7.99) ended++;
    const k = b.ore ? a.ore / b.ore : 1; if (Math.abs(k - 1) > .1) far++; rows.push(`${a.code}:${a.n}p ${a.ore}/${b.ore}${a.over ? ' end' : ''}`); }
  console.log(`  walks (map:pieces ore with cover/without): ${rows.join(', ')}`);
  check(stuck === 0, `${WALKS} seeded walks with a person's side on auto: no bot held against a piece of cover for more than 5 s (${stuck} times; longest ${worst.toFixed(1)} s, ${what || 'none'}; ${meet} looks at a walking bot touching a piece, every half second; the same check on the matches without cover, against where the pieces would stand, finds ${stuck0})`);
  check(inside === 0, `no bot ever stands inside a piece (${inside} looks)`);
  check(ended === WALKS, `every walk ends or reaches minute 8 (${ended} of ${WALKS})`);
  check(Math.abs(on / off - 1) <= .1, `ore banked in all ${WALKS} walks is within 10% of the same matches with Cover off (${on} against ${off}, ${((on / off - 1) * 100).toFixed(1)}%; ${far} single matches differ by more than 10%)`);
}
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);

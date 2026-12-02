// Stage 9a, headless: one kit shape for every drivable body (src/kit.ts). Every kind in UNIT has a row with all six slots; every ability a
// body had is in a slot or kept as an extra; the Fixed keys are C, E, Q, F, Left Alt and no two actions share a key in either set; old saves
// (key sets 2, 3 and 4, with clashes) come through with every key doing one thing; each side has bodies in every role; every new ability is
// driven only; a scripted fight shows the kit raises damage a second and effective health by no more than 20% for three bodies a side; the
// charged-move meter fills at a like pace for a cheap and a costly body; the charged moves start, deal their damage where the rules run and
// are refused to bots; a seeded bot match comes out as it did before this stage. Run: node tools/run-ts.mjs test/kit.ts
import * as THREE from 'three';
import { spawnSync } from 'node:child_process';
import { noHud, noPipe } from '../server/shim';
import { Game } from '../src/game';
import { initHeadless } from '../src/gfx';
import { DIFFS, UNIT, setMap, setSides, type Kind, type Unit } from '../src/data';
import { clearMatch } from '../src/core/sides';
import { abilitiesOf, abilityOf, whyNot } from '../src/core/ability';
import { eyeOf } from '../src/moveplay';
import * as T from '../src/terrain';
import { KIT, NEW, SLOTS, ROLES, CHARGED, FAMILY, chargedOf, kitGain, dpsOf, METER, SLOT_KEY, oldKeys, fillMul } from '../src/kit';
import { KB, loadKeys, fpKeysNow, fixedKeys, FP_BINDS, logical } from '../src/keys';
import { kitState, meterOf } from '../src/kitplay';
import { costOf } from '../src/core/econ';
import { MOVED } from '../src/sides/table';
initHeadless();
let fails = 0; const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) fails++; };
let seed = 11; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const NAMES = ['Ironhold', 'Veyl', 'Gloam'];

// ---------------------------------------------------------------- 1. the table
{ const kinds = Object.keys(UNIT), noRow = kinds.filter(k => !KIT[k]), part: string[] = [], lost: string[] = [], wrongSide: string[] = [];
  for (const k of kinds) { const r = KIT[k]; if (!r) continue; if (r.side !== (UNIT as any)[k].team) wrongSide.push(k);
    for (const s of ['main', 'second', 'c', 'e', 'move'] as const) { const sl = r[s]; if (!sl || !sl.name || !(sl.ab || sl.code || sl.kit)) part.push(`${k}.${s}`); if (sl?.ab && !abilitiesOf(k).some(a => a.key === sl.ab)) part.push(`${k}.${s}=${sl.ab}?`); if (sl?.kit && !NEW[sl.kit]) part.push(`${k}.${s}=${sl.kit}?`); }
    if (!chargedOf(k)) part.push(`${k}.q`);
    const held = new Set([r.main, r.second, r.c, r.e, r.move].map(s => s.ab).filter(Boolean) as string[]); for (const x of r.extra || []) held.add(x);
    for (const a of abilitiesOf(k)) if (!held.has(a.key)) lost.push(`${k}:${a.key}`); }
  check(noRow.length === 0, `every drivable kind (${kinds.length}) has a kit row${noRow.length ? ': missing ' + noRow.join(', ') : ''}`);
  check(part.length === 0, `every row has all six slots filled with something that exists${part.length ? ': ' + part.join(', ') : ''}`);
  check(lost.length === 0, `no ability a body had is lost: each is in a slot or kept as an extra${lost.length ? ': ' + lost.join(', ') : ''}`);
  check(wrongSide.length === 0, `each row is on its kind's side${wrongSide.length ? ': ' + wrongSide.join(', ') : ''}`);
  const radial = kinds.filter(k => KIT[k]?.extra), small = radial.filter(k => abilitiesOf(k).length < 3);
  check(small.length === 0, `the hold-C radial only on bodies with three or more abilities (${radial.join(', ')})`);
  // stage 5 moved some abilities off right mouse or R (MOVED): each is in the C or E slot now, under the key its drive code reads
  // (or, on a body with three abilities, on the hold-C radial: the keeper's Seed Cap)
  const movedAb = (k: string) => abilitiesOf(k).find(a => (a.hotkey.startsWith('Mouse') || a.hotkey.startsWith('Key') ? a.hotkey : 'Key' + a.hotkey) === MOVED[k].from)?.key;
  const notIn = Object.keys(MOVED).filter(k => ![KIT[k].c, KIT[k].e].some(s => s.code === MOVED[k].to) && !(KIT[k].extra || []).includes(movedAb(k) || '-'));
  check(notIn.length === 0, `every ability stage 5 moved (MOVED: ${Object.keys(MOVED).join(', ')}) sits in the C or E slot or on the radial${notIn.length ? ': not ' + notIn.join(', ') : ''}`);
  // roles: every side has Line, Flank, Heavy and Support, and Air where it has fliers; workers are Support
  for (const side of [0, 1, 2]) { const ks = kinds.filter(k => KIT[k]?.side === side), has = (ro: string) => ks.filter(k => KIT[k].role === ro).length, fliers = ks.some(k => (UNIT as any)[k].air);
    const need = ROLES.filter(ro => ro !== 'Air' || fliers), miss = need.filter(ro => !has(ro));
    check(miss.length === 0, `${NAMES[side]}: bodies in every role (${need.map(ro => ro + ' ' + has(ro)).join(', ')})`); }
  const wk = ['rigger', 'tender', 'grazer'].filter(k => KIT[k].role !== 'Support'); check(wk.length === 0, 'the workers are Support');
  const notDriven = Object.keys(NEW).filter(id => NEW[id].drivenOnly !== true); check(notDriven.length === 0, `every new ability is marked drivenOnly (${Object.keys(NEW).length})`);
  check(Object.keys(CHARGED).length === 3 && [0, 1, 2].every(s => ROLES.every(ro => !!(CHARGED as any)[s][ro])), '15 charged moves: one per side and role');
  check([0, 1, 2].every(s => ROLES.every(ro => (CHARGED as any)[s][ro].wind >= .6)), 'every charged move winds up for at least 0.6 s');
  check(new Set(Object.values(FAMILY).map(f => f.name)).size === 3, `three family names: ${Object.values(FAMILY).map(f => f.name).join(', ')}`);
  // no bot ever sees a new ability: none is listed by abilitiesOf, all are found by key only for the body whose kit holds them
  const listed = kinds.filter(k => abilitiesOf(k).some(a => a.key.startsWith('k_') || a.key === 'q')); check(listed.length === 0, 'no new ability or charged move is listed in abilitiesOf (no brain, autocast or command card sees them)');
  check(!!abilityOf('breacher', 'k_i_plate') && !abilityOf('linesman', 'k_i_plate') && !abilityOf('breacher', 'k_v_glass'), 'a new ability is found by key only on the bodies whose kit holds it');
}

// ---------------------------------------------------------------- 2. keys
const reset = () => { for (const m of [KB.fp, KB.fx, KB.cmd]) for (const k of Object.keys(m)) delete m[k]; KB.ab = 'fixed'; KB.layout = 'name'; };
const dupes = (o: Record<string, string>) => { const seen = new Map<string, string>(), out: string[] = []; for (const [id, k] of Object.entries(o)) { if (seen.has(k)) out.push(`${seen.get(k)} and ${id} on ${k}`); seen.set(k, id); } return out; };
const both = () => { const f = (KB.ab = 'fixed', dupes(fpKeysNow())), c = (KB.ab = 'classic', dupes(fpKeysNow())); KB.ab = 'fixed'; return [...f.map(x => 'Fixed: ' + x), ...c.map(x => 'Classic: ' + x)]; };
{ reset(); check(fixedKeys(), 'the Fixed ability keys are the default');
  const k = fpKeysNow(); check(k.KeyC === 'KeyC' && k.KeyE === 'KeyE' && k.KeyQ === 'KeyQ' && k.KeyF === 'KeyF' && k.AltLeft === 'AltLeft' && SLOT_KEY.c === 'KeyC' && SLOT_KEY.e === 'KeyE' && SLOT_KEY.q === 'KeyQ' && SLOT_KEY.move === 'AltLeft', 'the Fixed set: C ability one, E ability two, Q charged move, F use, Left Alt movement');
  const d = both(); check(d.length === 0, `no two actions share a key in either set${d.length ? ': ' + d.join('; ') : ''}`);
  KB.ab = 'classic'; const c = fpKeysNow(); check(FP_BINDS.every(b => c[b.id] === b.def) && c.Backquote === 'Backquote', 'Classic is every key as before, plus the charged move on the backquote key'); KB.ab = 'fixed';
  // old saves. Each: what the player had moved, the key set it was saved with; after loading, every key does one thing in both sets.
  const cases: [string, any, number, (fx: Record<string, string>, fp: Record<string, string>) => boolean][] = [
    ['set 2: the dash under its old id Space, moved to E', { Space: 'KeyE', KeyE: 'Space' }, 1, (fx, fp) => fp.AltLeft === 'KeyE' && fp.KeyE === 'AltLeft' && fx.KeyE !== 'KeyE' && fx.KeyF === 'AltLeft'],
    ['set 3: the rack under its old id L, Use moved to Q', { KeyL: 'KeyL', KeyE: 'KeyQ', KeyQ: 'KeyE' }, 2, (fx, fp) => fp.Digit4 === 'KeyL' && fx.KeyF === 'KeyQ' && fx.KeyQ !== 'KeyQ' && fx.KeyE === 'KeyE'],
    ['set 4: Swap moved to C (the grenade took F), Last body on Y', { KeyF: 'KeyC', KeyC: 'KeyF', KeyQ: 'KeyY' }, 4, (fx, fp) => fp.KeyF === 'KeyC' && fx.KeyF === 'KeyC' && fx.KeyC === 'KeyF' && fx.KeyQ === 'KeyQ' && fx.KeyE === 'KeyE'],
    ['set 4: Jump moved onto Q, Reload onto E', { Space: 'KeyQ', KeyQ: 'Space', KeyR: 'KeyE', KeyE: 'KeyR' }, 4, (fx, fp) => fp.Space === 'KeyQ' && fx.Space === 'KeyQ' && fx.KeyR === 'KeyE' && fx.KeyF === 'KeyR' && fx.KeyE === 'KeyK' && fx.KeyQ === 'KeyJ'],
    ['set 4: Ping moved onto the backquote key', { KeyB: 'Backquote', KeyK: 'KeyK' }, 4, (_fx, fp) => fp.KeyB === 'Backquote' && fp.Backquote === 'KeyK'],
  ];
  for (const [what, save, ver, ok] of cases) { reset(); loadKeys(save, {}, 'name', ver); const fx = { ...fpKeysNow() }; KB.ab = 'classic'; const fp = { ...fpKeysNow() }; KB.ab = 'fixed'; const d2 = both();
    check(ok(fx, fp) && d2.length === 0, `old save, ${what}: keeps its choices, no clash${d2.length ? ' (' + d2.join('; ') + ')' : ''} · Fixed C ${fx.KeyC} E ${fx.KeyE} Q ${fx.KeyQ} F ${fx.KeyF}`); }
  reset(); loadKeys({}, {}, 'name', 5, { KeyE: 'KeyY' }, 'classic'); check(KB.ab === 'classic' && KB.fx.KeyE === 'KeyY', 'a set 5 save keeps its Fixed keys and its choice of set');
  KB.ab = 'fixed'; check(logical('KeyY') === 'KeyE' && logical('KeyE') === 'Unbound', 'a moved Fixed key reads as its action, and the key it left reads as nothing'); reset();
}

// ---------------------------------------------------------------- 3. a scripted fight
const match = (home: number, out: number) => {
  clearMatch(); setMap(0); const [H, O] = setSides(home, out); const g = new Game(noPipe(), noHud, DIFFS[1], 0, null, null, true);
  g.noRender = true; g.evq = []; g.me = null; g.phase = 'play'; (g as any).introT = 0; for (const u of g.units) u.pilot = 0; g.human = g.human.map((_, t) => t === H);
  return { g, H, O };
};
function open(g: Game): [number, number] {
  for (let i = 0; i < 20000; i++) { const x = -200 + Math.random() * 400, z = -200 + Math.random() * 400; if (Math.hypot(x, z) < 50) continue;
    if (g.buildings.some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 70) || g.units.some(u => Math.hypot(u.pos.x - x, u.pos.z - z) < 70)) continue;
    if (g.props.some(p => p.alive && Math.hypot(p.x - x, p.z - (z + 10)) < p.r + 20)) continue;
    let flat = true; for (let k = -6; k <= 26 && flat; k += 2) for (const dx of [-4, 0, 4]) if (T.h(x + dx, z + k) !== 0) flat = false; if (!flat) continue; return [x, z]; }
  throw new Error('no open ground');
}
interface Fight { dealt: number; lost: number; full: number; casts: number; g: Game; me: Unit; died: number }
/** Drives `kind` against a body that stands still and hits back at `hurt` of the driven body's health a second. `kit`: C and E pressed on
 *  their waits (and Q when full, if `q`). `tough`: the driven body does not die (its health is put back each frame). */
function fight(kind: string, secs: number, o: { kit?: boolean; q?: boolean; hurt?: number; tough?: boolean; dummy?: Kind } = {}): Fight {
  seed = 11; const side = KIT[kind].side, { g, H, O } = match(side, side === 0 ? 2 : 0), [x, z] = open(g);
  const me = g.spawn(kind as Kind, H, x, z); if ((UNIT as any)[kind].air) me.alt = 4; g.possess(me, true); (g as any).safeT = 0; (g as any).phase = 'play';
  const melee = /Blade|Bite|Tusk|Slam|Chew|Drill|Sing/.test(KIT[kind].main.name) && kind !== 'reedwalker', D = melee ? 2.2 : /Flame|Spout|Spray/.test(KIT[kind].main.name) ? 4 : 12;
  const tk: Kind = o.dummy || ((UNIT as any)[kind].air && side !== 0 ? 'hopper' : side === 0 ? 'mulcher' : 'linesman'), t = g.spawn(tk, O, x, z + D + UNIT[tk].rad); t.pilot = 99; t.hp = t.maxHp = 1e7; t.shield = 0;
  let dealt = 0, lost = 0, casts = 0, full = -1, died = -1; const hurt = o.hurt ?? 0, dmg0 = g.damage.bind(g);
  (g as any).damage = (to: any, amt: number, from: any, crit?: boolean) => { const h0 = to.hp; const r = dmg0(to, amt, from, crit); if (from === me && to === t) dealt += Math.max(0, h0 - to.hp); return r; };
  const hp0 = me.hp; let hitT = 0;
  for (let f = 0; f < secs * 30; f++) {
    t.pos.set(x, t.pos.y, z + D + UNIT[tk].rad); t.target = null; t.cd = 9; t.moving = false; t.hp = 1e7; me.pos.x = x; me.pos.z = z;
    const eye = new THREE.Vector3(me.pos.x, eyeOf(g, me) + (me.alt || 0) + me.pos.y, me.pos.z), p = new THREE.Vector3(t.pos.x, t.pos.y + UNIT[tk].bodyY * .9, t.pos.z), d = p.sub(eye);
    g.yaw = Math.atan2(d.x, d.z); g.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    g.keys.clear(); g.lmb = f % 20 < 17; g.rmb = false; if (f % 4 === 0) g.pressed.add('Mouse0'); if (g.ammo <= 0 && g.reloadT <= 0 && (UNIT as any)[kind].team === 0) g.pressed.add('KeyR');
    if (o.kit && f % 10 === 5) { for (const k of ['KeyC', 'KeyE']) { const sl = KIT[kind][k === 'KeyC' ? 'c' : 'e']; if (sl.kit && !((me.abCd?.['k_' + sl.kit] ?? 0) > 0)) { g.pressed.add(k); g.keys.add(k); casts++; } } }
    if (o.q && meterOf(g, 0) >= 1) { g.pressed.add('KeyQ'); }
    if (hurt && g.time >= hitT) { hitT = g.time + .5; const h0 = me.hp; g.damage(me, me.maxHp * hurt * .5, t); lost += Math.max(0, h0 - me.hp); }
    if (o.tough) me.hp = me.maxHp;
    g.mdx = g.mdy = 0; if ((g as any).phase === 'card') (g as any).phase = 'play'; g.update(1 / 30); g.evq!.length = 0;
    if (full < 0 && meterOf(g, 0) >= 1) full = g.time;
    if (!me.alive || g.me !== me) { died = f / 30; break; }
  }
  if (!o.tough) lost = hp0 - me.hp + 0;
  return { dealt, lost, full, casts, g, me, died };
}
// KIT_DPS=1: print each body's scripted damage a second in this fight (how IRON_DPS in src/kit.ts was measured) and stop
if (process.env.KIT_DPS) { for (const k of Object.keys(KIT).filter(k => KIT[k].side === +(process.env.KIT_DPS || 0) - 1)) { try { const f = fight(k, 40, { hurt: METER.takeRef, tough: true }); console.log(k, (f.dealt / 40).toFixed(1)); } catch (e) { console.log(k, 'err', String(e).slice(0, 80)); } } process.exit(0); }
// the balance guard: three bodies a side with new abilities, played with and without them
if (!process.env.KIT_ONLY) { const HURT = +(process.env.KIT_HURT || 1 / 9); const SAMPLE: Record<number, string[]> = { 0: ['breacher', 'dustbike', 'piledriver'], 1: ['chord', 'bell', 'mute'], 2: ['mulcher', 'snapper', 'gnatwing'] };
  for (const side of [0, 1, 2]) for (const k of SAMPLE[side]) {
    const a = fight(k, 40), b = fight(k, 40, { kit: true }), gain = b.dealt / Math.max(1, a.dealt) - 1;
    // effective health: how much longer the body lives under the same steady fire (about 18 s without the kit), the kit cast on its waits
    const h = fight(k, 90, { hurt: HURT }), hk = fight(k, 90, { hurt: HURT, kit: true }), eh = (hk.died < 0 ? 90 : hk.died) / Math.max(1, h.died < 0 ? 90 : h.died) - 1, c = costOf(k as Kind), w = kitGain(k, dpsOf(k, c[0] + c[1]));
    check(a.dealt > 0 && gain <= .2 && eh <= .2 && b.casts > 0, `${NAMES[side]} ${k}: the kit adds ${(gain * 100).toFixed(1)}% damage (${Math.round(a.dealt)} to ${Math.round(b.dealt)} in 40 s) and ${(eh * 100).toFixed(1)}% effective health (lives ${h.died.toFixed(1)} s, ${hk.died.toFixed(1)} s with it); worked out ${(w.dmg * 100).toFixed(1)}% and ${(w.ehp * 100).toFixed(1)}%; both at most 20%`);
  }
  const over = Object.keys(KIT).filter(k => { const c = costOf(k as Kind), w = kitGain(k, dpsOf(k, c[0] + c[1])); return w.dmg > .2 || w.ehp > .2; });
  check(over.length === 0, `worked out for every body: no kit adds more than 20% damage or effective health${over.length ? ': ' + over.join(', ') : ''}`);
}
// the meter: a cheap and a costly body of each side fill it at a like pace (within 25%) when fighting steadily, once each body's side and role
// multiplier (METER.mul, set from scripted matches in stage 14 so each side and role fills about as often in a match) is taken out
if (!process.env.KIT_ONLY) { const PAIRS: [string, string][] = [['linesman', 'gantry'], ['cantor', 'reedwalker'], ['snapper', 'mulcher']];
  for (const [cheap, dear] of PAIRS) { const a = fight(cheap, 200, { hurt: METER.takeRef, tough: true }), b = fight(dear, 200, { hurt: METER.takeRef, tough: true }), fa = a.full * fillMul(cheap), fb = b.full * fillMul(dear), r = a.full > 0 && b.full > 0 ? Math.max(fa, fb) / Math.min(fa, fb) : 99;
    const ca = costOf(cheap as Kind), cb = costOf(dear as Kind);
    check(r <= 1.25, `the meter: ${cheap} (${ca[0] + ca[1]} worth) full in ${a.full.toFixed(0)} s, ${dear} (${cb[0] + cb[1]} worth) in ${b.full.toFixed(0)} s; times their multipliers ${fa.toFixed(0)} and ${fb.toFixed(0)}: within 25% (x${r.toFixed(2)})`); }
}
// the charged move: starts with a wind-up, deals its damage where the rules run, empties the meter, and is refused to a bot and to a part meter
{ for (const [kind, side] of [['linesman', 0], ['cantor', 1], ['quillback', 2]] as [string, number][]) {
    const f = fight(kind, 2), g = f.g, me = f.me, s = kitState(g); s.meter.set(0, .5);
    check(!!whyNot(g, me, 'q', { x: me.pos.x, z: me.pos.z }), `${NAMES[side]} ${kind}: the charged move is refused at half a meter`);
    s.meter.set(0, 1); check(!whyNot(g, me, 'q', { x: me.pos.x, z: me.pos.z }), `${NAMES[side]} ${kind}: and goes at a full one`);
    const bot = g.spawn(kind as Kind, me.team, me.pos.x + 3, me.pos.z); check(!!whyNot(g, bot, 'q', { x: bot.pos.x, z: bot.pos.z }) && !!whyNot(g, bot, 'k_' + (KIT[kind].e.kit || KIT[kind].c.kit || 'x'), { x: bot.pos.x, z: bot.pos.z }), `${NAMES[side]} ${kind}: a body nobody drives can cast neither the charged move nor a new ability`);
  }
  const C: string[] = [];
  for (const side of [0, 1, 2]) for (const ro of ROLES) { const kind = Object.keys(KIT).find(k => KIT[k].side === side && KIT[k].role === ro && !['hauldrone', 'shaftmine', 'staketurret', 'stingerwalk', 'puffwalk', 'husk', 'pup', 'drifter', 'lookoutsac', 'hopper', 'surveyor', 'ferry', 'listener', 'choirmaster', 'grazer', 'tender', 'rigger', 'flakwalker'].includes(k))!;
    if (process.env.KIT_ONLY && !process.env.KIT_ONLY.split(',').includes(kind)) continue;
    C.push(kind);
    // fill the meter by hand at the start, then press Q: the run must deal more than the plain fight (a move whose shells walk ahead along
    // the aim, stage 15, has its target 3 m past where the first one lands, inside the walk)
    const plain = fightQ(kind, false), q = fightQ(kind, true), c = (CHARGED as any)[side][ro];
    const dmgMove = c.kind === 'pulses' || c.kind === 'ring' || c.kind === 'zap';
    check(q.started && q.meter === 0 && (dmgMove ? q.dealt > plain.dealt * 1.25 : q.effect), `${NAMES[side]} ${ro} (${kind}): ${c.name} starts on Q at a full meter, empties it, and ${dmgMove ? `deals more (${Math.round(plain.dealt)} plain, ${Math.round(q.dealt)} with it in 10 s)` : 'puts its effect on'}`);
  }
}
function fightQ(kind: string, useQ: boolean) {
  seed = 11; const side = KIT[kind].side, { g, H, O } = match(side, side === 0 ? 2 : 0), [x, z] = open(g);
  const me = g.spawn(kind as Kind, H, x, z); if ((UNIT as any)[kind].air) me.alt = 4; g.possess(me, true); (g as any).safeT = 0;
  const cq = (CHARGED as any)[side][KIT[kind].role], heal = cq.kind === 'heal', near = KIT[kind].role === 'Air' ? 0 : cq.at === 'ahead' ? cq.ahead + 1 : 3, t = g.spawn(side === 0 ? 'mulcher' : 'linesman', O, x, z + near + 2); t.pilot = 99; t.hp = t.maxHp = 1e7;
  let dealt = 0, started = false, effect = false; const dmg0 = g.damage.bind(g); (g as any).damage = (to: any, amt: number, from: any, crit?: boolean) => { const h0 = to.hp; const r = dmg0(to, amt, from, crit); if (from === me && to === t) dealt += Math.max(0, h0 - to.hp); return r; };
  kitState(g).meter.set(0, 1); let meter = 1; const half = me.maxHp * .4;   // a healing move is checked on a hurt body: its health must climb
  for (let f = 0; f < 300; f++) { t.pos.set(x, t.pos.y, z + near + 2); t.target = null; t.cd = 9; t.hp = 1e7; me.pos.x = x; me.pos.z = z; if (!heal) me.hp = me.maxHp; else if (f === 0) me.hp = half; g.yaw = 0; g.pitch = -.3; g.keys.clear(); g.lmb = false;
    if (useQ && f === 2) g.pressed.add('KeyQ'); g.mdx = g.mdy = 0; if ((g as any).phase === 'card') (g as any).phase = 'play'; g.update(1 / 30); g.evq!.length = 0;
    if (f === 3) { started = kitState(g).runs.length > 0; meter = meterOf(g, 0); }
    if (f === 60) effect = heal ? me.hp > half + me.maxHp * .1 : !!(me as any).kit || (me.status || []).some(s => s.k === 'unseen' || s.k === 'shielded') || g.units.some(u => u.team === me.team && (u as any).kit?.g); }
  return { dealt, started: useQ ? started : false, meter, effect };
}

// ---------------------------------------------------------------- 4. a bot match nobody plays is as it was
if (!process.env.KIT_ONLY) { const spec = '{"home":0,"out":1,"map":0,"seed":3,"mins":12}', before = { res: 'DRAW', t: 720, mined: [2646, 4499], I: { army: 0, work: 1, hq: 1, bld: 12, ore: 0, sup: '1/28' }, O: { army: 7, work: 18, hq: 1, bld: 13, ore: 174, sup: '33/44' } };   // tools/sim.ts on the tree before stage 9a
  const r = spawnSync('node', ['tools/run-ts.mjs', 'tools/sim.ts', spec], { encoding: 'utf8' }), row = JSON.parse((r.stdout || '{}').trim().split('\n').pop() || '{}');
  const same = row.res === before.res && row.t === before.t && JSON.stringify(row.mined) === JSON.stringify(before.mined) && JSON.stringify(row.I) === JSON.stringify(before.I) && JSON.stringify(row.O) === JSON.stringify(before.O);
  check(same, `a seeded bot match (tools/sim.ts ${spec}) comes out as before this stage: ${row.res} at ${row.t} s, mined ${JSON.stringify(row.mined)}`); }

console.log(fails ? `${fails} FAILED` : 'all kit checks pass'); process.exit(fails ? 1 : 0);

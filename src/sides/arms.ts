// What a driven Veyl or Gloam fighter can claim online (src/net-arms.ts), worked out on the server from the same numbers the driven attack
// uses (table.ts, and the Tuning or Graft's own numbers from its code, src/loot/items.ts sideStats). Nothing here comes from the player's
// browser: the charge, the heat, the gland, the lock and the chain are bounded by what their timing allows.
//   - each attack's row bounds one hit by its best case (full lock, a true note, a chain's last swing, a pounce from above) on the weak point,
//     with the ring of a good vent and the tricks that raise a hit, and its rate by the attack's shortest wait;
//   - a heat or gland row also carries `pool` and `sus`: the most one full bar (or gland, spat on the beat) can deal before it must vent or
//     rest, and what it can keep up per second cycling bar and vent at the best pace. A browser that ignores its heat runs out of pool.
// Pure: no Game, no three.js. If an attack in drive.ts changes, its row here follows from the same table, and test/online/claims.ts and
// test/sides.ts fire every row.
import { KINDS, STYLE, RES, GLAND, LUNGE, POUNCE, THROW, type Style } from './table';
import { STOCK, sideStats, type TuneItem } from '../loot/items';
import type { Move } from '../net-arms';

const M = (name: string, range: number, hit: number, n: number, every: number, aim = false, bld?: number, one = 1, pool?: number, sus?: number): Move => ({ name, range, hit, n, every, aim, bld, one, pool, sus });
/** The Veyl air levels and the Gloam Spit and Flier Bite lines at their most: the server's own multiplier (net-arms.ts mulOf) leaves them out. */
const AIR = 1.15 * 1.12 * 1.1, GLINE = 1.25 * 1.2 * 1.15;
/** How far a thrown glob can carry from the eye (flat ground, best angle, its lift as well), plus room. */
const throwReach = (s: 'quill' | 'spit' | 'lob', k: number) => (THROW[s].speed * k + THROW[s].up) ** 2 / THROW[s].grav * 1.15 + 6;   /* the lift (THROW.up) counted as if it were all along the throw: more than it can add */
const aimed: Partial<Record<Style, boolean>> = { beam: true, bolt: true, pulse: true, quill: true };

/** The rows a driven body of this kind has with `it` drawn (its family's stock when null). */
export function sideMoves(kind: string, it: TuneItem | null = null): Move[] {
  const r = KINDS[kind]; if (!r) return []; it = it || STOCK[r.family] as TuneItem;
  const st = sideStats(it, kind), S = STYLE[r.style], tr = (id: string) => it!.tricks.find(t => t.id === id)?.strength || 0, veyl = S.side === 1;
  const lvl = (veyl ? (r.air ? AIR : 1) : (r.air || S.pool === 'gland' ? GLINE : 1)) * (veyl ? RES.ringK : 1) * (1 + tr('softspot')) * (1 + 3 * tr('pack'));
  const crit = st.crit * Math.max(1, (S.weakHi ?? S.weak) / S.weak) + tr('brightedge') + tr('eyebite');
  const top = st.hit * S.top * (1 + tr('ripe')) * lvl, hit = top * crit, bld = top * (r.bld ?? .6);
  const ts = (r.style === 'quill' || r.style === 'spit' || r.style === 'lob') ? r.style : null, reach = ts ? Math.max(st.reach, throwReach(ts, 1 + tr('longleap'))) : r.style === 'slam' && kind === 'warden' ? 3.4 + 4.6 * 1.25 + 2 : st.reach + 2;
  // the pool: uses one full bar or gland allows (a gland spat on the beat goes twice as far), and the best steady rate cycling it
  let pool: number | undefined, sus: number | undefined;
  if (S.pool !== 'none') {
    const uses = Math.ceil(1 / S.cost * it.pool * (S.pool === 'gland' ? 1 / GLAND.cleanK : 1)) + 2, cycle = S.pool === 'heat' ? Math.max(1, uses - 2) * st.every + RES.win[0] * it.vent : st.every;
    const per = S.pool === 'heat' ? (uses - 2) / cycle : Math.min(1 / st.every, (1 / it.vent + (tr('deeproot') || 0)) / (S.cost * GLAND.cleanK / it.pool));
    pool = top * crit * S.n * uses; sus = top * crit * S.n * per * 1.25;
  }
  const every = st.every * (tr('frenzy') ? .5 : 1);   // Frenzy cuts the wait after a chain step or a quick spit
  const out: Move[] = [M(S.name.toLowerCase(), reach, hit, S.n, every, !!aimed[r.style], bld, 1, pool, sus)];
  if (r.style === 'blade') out.push(M('lunge', st.reach + LUNGE.dist + 2, st.hit * LUNGE.mul * lvl * crit, 1, LUNGE.cd / Math.max(.5, it.pool)));
  if (r.style === 'bite') out.push(M('pounce', st.reach + (POUNCE.d0 + POUNCE.d1) * (1 + tr('longleap')) + 2, st.hit * (POUNCE.mul0 + POUNCE.mul1) * (1 + tr('ripe')) * lvl * crit, 1, POUNCE.cd / it.pool));
  if (r.splash) out.push(M('beam splash', reach + r.splash, st.hit * .5 * lvl, 6, st.every));
  if (ts && THROW[ts].splash) out.push(M('splash', reach + THROW[ts].splash + 2, st.hit * THROW[ts].splashK * (1 + tr('wideburst')) * (1 + tr('ripe')) * lvl, S.n - 1, every));
  // the tricks that deal damage of their own
  if (tr('through')) out.push(M('trick through', reach + 16, st.hit * tr('through') * lvl, 1, r.style === 'beam' ? st.every : st.every * .5));
  if (tr('echo')) out.push(M('trick echo', reach + 4, st.hit * S.top * tr('echo') * lvl, 1, r.style === 'beam' ? .5 : st.every * .5));
  if (tr('overtone')) out.push(M('trick overtone', 6, st.hit * S.top * tr('overtone') * lvl, 10, RES.win[0] * it.vent * .8));
  if (tr('secondmouth')) out.push(M('trick second mouth', reach + 7, top * tr('secondmouth'), 1, st.every * .5));
  return out;
}
/** Every styled kind's stock rows, for the server table (veyl/arms.ts, gloam/arms.ts lay them over the old rows). */
export const SIDE_ARMS = () => Object.fromEntries(Object.keys(KINDS).map(k => [k, sideMoves(k)]));

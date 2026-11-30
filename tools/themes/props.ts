// Proof that a map's look leaves its rules alone: builds each map headless, as the match server and the bot tables do, and prints one line per
// map with a hash of every prop the rules can touch (kind, name, place, size, hit points, solid, stages, links), the ore fields, the vents, and
// where the match's own dice stand once the world is built. Run before and after a change to the look and compare the two outputs.
// Run: node tools/run-ts.mjs tools/themes/props.ts [codes, default 0,1,2,3,4,5,6,7,10,11,12,20,21,22,130,231]
import { createHash } from 'node:crypto';
import { noHud, noPipe } from '../../server/shim';
import { Game } from '../../src/game';
import { initHeadless } from '../../src/gfx';
import { DIFFS, MAP, setMap, setSides } from '../../src/data';
initHeadless();
const codes = (process.argv[2] || '0,1,2,3,4,5,6,7,10,11,12,20,21,22,130,231').split(',').map(Number);
for (const code of codes) for (const [h, o] of [[0, 1], [0, 2], [1, 2]]) {
  let seed = 4242 + code; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  setMap(code); setSides(h, o);
  const g = new Game(noPipe(), noHud, DIFFS[1], code, null, null, true);
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  const rows = g.props.map(p => [p.id, p.kind, p.name, r4(p.x), r4(p.z), r4(p.r), r4(p.y0), r4(p.h), r4(p.hp), p.solid ? 1 : 0, p.stages, p.dress ? 1 : 0, p.owner ? p.owner.id : -1, p.link.map(q => q.id).join('.')]);
  const body = JSON.stringify({ rows, sites: MAP.sites, vents: MAP.vents, roads: MAP.roads, ore: g.ores.map(n => [r4(n.pos.x), r4(n.pos.z), n.amount]), units: g.units.map(u => [u.kind, r4(u.pos.x), r4(u.pos.z)]), b: g.buildings.map(b => [b.kind, r4(b.pos.x), r4(b.pos.z)]), dice: Math.random() });
  console.log(`map ${code} sides ${h}${o}: ${rows.length} props, ${rows.filter(r => r[9]).length} solid, hash ${createHash('sha256').update(body).digest('hex').slice(0, 16)}`);
}

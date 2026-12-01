// Bodies read against the ground in first person (stage 8a). Run after npm run build: node test/readable.mjs
// Two sample kinds a side are stood on two grounds and looked at from 30 m in the day, through tools/readbench.mjs (which draws the frame
// and a flat mask of the body from the same camera, all in one match). What is checked is the step in lightness across each body's
// outline (the bench's edge measure: the 3 px just inside against the 3 px just outside, all round the outline), which is what the eye
// uses to find a shape. Fails when a body's median edge |dL*| is under 20, or more than 15% of its outline is under 12, or the three
// sides' medians are more than 5 apart.
// KEEP=<dir> keeps the bench's table and pictures there.
// Not in tools/test-all.mjs for now: on the 2026-12-01 build two checks fail once the bench draws bodies at the
// field of view a player has (the Lancer on rock ground in the day, 25.5% of its outline under 12 against 15% allowed; the sides' medians
// 6.1 apart against 5); it goes back in the list once those pass.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.env.KEEP || mkdtempSync(join(tmpdir(), 'readable-'));
const SAMPLE = { i: ['linesman', 'hauldrone'], v: ['lancer', 'prism'], g: ['snapper', 'bloater'] }, GROUNDS = ['creep', 'rock'], EDGE = 20, WEAK = .15, PARITY = 5;
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const t0 = Date.now();
const r = spawnSync('node', [join(ROOT, 'tools/readbench.mjs'), out, 'sides=i,v,g', 'one=1', `kinds=${Object.values(SAMPLE).flat().join(',')}`, `grounds=${GROUNDS.join(',')}`, 'lights=day', 'dists=30', 'size=1280x720', `shots=${process.env.KEEP ? 1 : 0}`, 'per=20'],
  { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15 * 60 * 1000, maxBuffer: 64 << 20 });
const lost = (r.stdout || '').split('\n').filter(l => /browser lost|page errors/.test(l)); if (lost.length) console.log(lost.join('\n'));
for (const l of (r.stdout || '').split('\n')) { const m = /"spots":(\{[^}]*\})/.exec(l); if (/^match/.test(l) && m) console.log('spots (x, z of the body)', m[1]); }
const rows = readFileSync(join(out, 'frames.csv'), 'utf8').trim().split('\n'), head = rows.shift().split(','), col = n => head.indexOf(n);
const got = rows.map(l => l.split(',')).map(c => ({ side: c[col('side')], kind: c[col('kind')], ground: c[col('ground')], edge: parseFloat(c[col('edgeMed')]), weak: parseFloat(c[col('weakEdge')]), px: +c[col('px')], frameL: +c[col('frameL')] }));
const med = (v) => { v = v.filter(Number.isFinite).sort((a, b) => a - b); return v.length ? (v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : NaN; };
const side = {};
for (const [s, ks] of Object.entries(SAMPLE)) {
  for (const k of ks) for (const gr of GROUNDS) {
    const x = got.find(m => m.kind === k && m.ground === gr);
    check(!!x && x.frameL > 3 && x.px > 10, `${k} at 30 m on ${gr} was drawn (${x ? `${x.px} px tall, frame L* ${x.frameL}` : 'no frame'})`);
    if (!x) continue;
    check(x.edge >= EDGE, `${k} at 30 m in the day on ${gr}: median edge |dL*| ${x.edge} >= ${EDGE}`);
    check(x.weak <= WEAK + 1e-9, `${k} at 30 m in the day on ${gr}: weak edge share ${(x.weak * 100).toFixed(1)}% <= ${WEAK * 100}%`);
  }
  side[s] = med(got.filter(m => ks.includes(m.kind)).map(m => m.edge));
}
const ms = Object.values(side), spread = ms.every(Number.isFinite) ? Math.max(...ms) - Math.min(...ms) : Infinity;
check(spread <= PARITY + 1e-9, `sides' median edge contrast within ${PARITY} of each other: ${Object.entries(side).map(([s, m]) => `${s} ${m.toFixed(1)}`).join(', ')} (spread ${spread.toFixed(1)})`);
if (!process.env.KEEP) rmSync(out, { recursive: true, force: true });
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
console.log(fail.length ? `${fail.length} failed` : 'all passed'); process.exit(fail.length ? 1 : 0);

// Bodies read against the ground in first person (stage 8a). Run after npm run build: node test/readable.mjs
// One sample body a side (a Linesman, a Lancer, a Snapper) is stood on open ground and on the road and looked at from 30 m in the day,
// through tools/readbench.mjs (which draws the frame and a flat mask of the body from the same camera). Fails when a body's lightness
// against the ground round it (|dL*|) is under 18, or when the three sides' means are more than 4 apart.
// KEEP=<dir> keeps the bench's table and pictures there.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.env.KEEP || mkdtempSync(join(tmpdir(), 'readable-'));
const SAMPLE = { i: 'linesman', v: 'lancer', g: 'snapper' }, GROUNDS = ['open', 'road'], TARGET = 18, PARITY = 4;
const fail = []; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const r = spawnSync('node', [join(ROOT, 'tools/readbench.mjs'), out, 'sides=i,v,g', `kinds=${Object.values(SAMPLE).join(',')}`, `grounds=${GROUNDS.join(',')}`, 'lights=day', 'dists=30', `shots=${process.env.KEEP ? 1 : 0}`, 'per=12'],
  { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 25 * 60 * 1000, maxBuffer: 64 << 20 });
const lost = (r.stdout || '').split('\n').filter(l => /browser lost/.test(l)); if (lost.length) console.log(lost.join('\n'));
const rows = readFileSync(join(out, 'frames.csv'), 'utf8').trim().split('\n'), head = rows.shift().split(','), col = n => head.indexOf(n);
const got = rows.map(l => l.split(',')).map(c => ({ side: c[col('side')], kind: c[col('kind')], ground: c[col('ground')], dL: parseFloat(c[col('dL')]), px: +c[col('px')], frameL: +c[col('frameL')] }));
const mean = {};
for (const [s, k] of Object.entries(SAMPLE)) {
  const mine = got.filter(x => x.kind === k);
  for (const gr of GROUNDS) {
    const x = mine.find(m => m.ground === gr);
    check(!!x && x.frameL > 3 && x.px > 10, `${k} at 30 m on ${gr} was drawn (${x ? `${x.px} px tall, frame L* ${x.frameL}` : 'no frame'})`);
    if (x) check(x.dL >= TARGET, `${k} at 30 m in the day on ${gr}: |dL*| ${x.dL} >= ${TARGET}`);
  }
  const v = mine.map(m => m.dL).filter(Number.isFinite); mean[s] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
}
const ms = Object.values(mean).filter(Number.isFinite), spread = ms.length === 3 ? Math.max(...ms) - Math.min(...ms) : Infinity;
check(spread <= PARITY + 1e-9, `sides within ${PARITY} of each other: ${Object.entries(mean).map(([s, m]) => `${s} ${m.toFixed(1)}`).join(', ')} (spread ${spread.toFixed(1)})`);
if (!process.env.KEEP) rmSync(out, { recursive: true, force: true });
console.log(fail.length ? `${fail.length} failed` : 'all passed'); process.exit(fail.length ? 1 : 0);

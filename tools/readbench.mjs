// How well each body reads against the ground behind it, seen in first person. For every kind of body a person can meet, one body is stood
// on a stretch of ground and looked at from a driven body's eyes at 10, 30 and 60 m, on each kind of ground the maps have, in the day, at
// dusk and in a dust storm. Each frame is drawn twice: once as the game draws it, and once with the body flat white on black and everything
// else flat grey (the sky left black), from the same camera. From the two pictures the script works out, for the body and for a ring of
// ground round it (pixels 1 to 3 body heights from the body's middle that are neither body nor sky):
//   L*      mean CIE lightness of each, and |dL*| between them
//   dE      CIE76 colour distance between their mean colours
//   noise   the standard deviation of a Laplacian of L* inside the body (eroded 2 px, so its own outline is left out) and inside the ring
//   shape   perimeter squared over area of the body's mask (lower is a simpler shape), and the head's height in pixels (the head group)
//   edge    along the body's outline: at each boundary pixel of the mask, the mean L* of the 3 px just inside (along the outline's inward
//           normal) against the 3 px just outside; edgeMed is the median |dL*| over the outer outline (slits under 6 px wide inside the shape are left out), weakEdge the share of it under 12
// It writes frames.csv (one row a frame) and summary.md (worst first) to the folder given, plus a picture of each frame to <out>/frames/.
// Bodies are held by wrapping g.update (never __ore.hold, which leaves frames black). One browser at a time.
//
// Run: node tools/readbench.mjs <out> [sides=i,v,g] [grounds=road,open,rock,creep,veyl] [lights=day,dusk,storm] [dists=10,30,60] [kinds=a,b] [shots=1] [size=1600x900]
//   A row already in <out>/frames.csv is not taken again, so a run that stops can be started again with the same line.
//   set={json} merges dials into the page's read rules (src/gfx.ts READ) first, for trying a setting without a build.
//   one=1 takes every side in one match (Ironhold against the Gloam, the Veyl art fetched as well): quicker, for test/readable.mjs.
//   only=kind:ground,... takes just those kinds on just those grounds (kinds= and grounds= must still name them).
//   shots=0 keeps no pictures (faster). DIST=<path to a dist folder> measures another build. BROWSER=<path> runs another Chromium binary.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(ROOT, 'package.json')); const { chromium } = require('playwright');

const OUT = process.argv[2]; if (!OUT) { console.log('usage: node tools/readbench.mjs <out> [sides=i,v,g] [grounds=...] [lights=...] [dists=...] [kinds=...] [shots=1]'); process.exit(1); }
const opt = Object.fromEntries(process.argv.slice(3).map(a => a.split('=')));
const SIDES = (opt.sides || 'i,v,g').split(','), GROUNDS = (opt.grounds || 'road,open,rock,creep,veyl').split(','), LIGHTS = (opt.lights || 'day,dusk,storm').split(','), DISTS = (opt.dists || '10,30,60').split(',').map(Number);
const ONLY = opt.kinds ? opt.kinds.split(',') : null, PAIRS = opt.only ? opt.only.split(',') : null, SHOTS = opt.shots !== '0', [W, H] = (opt.size || '1600x900').split('x').map(Number);   // size=1280x720 for a quicker run
const LIGHT = { day: [14, 'clear'], dusk: [18.8, 'clear'], storm: [14, 'dust'] };
const FAC = { i: 0, v: 1, g: 2 };
mkdirSync(join(OUT, 'frames'), { recursive: true });
const CSV = join(OUT, 'frames.csv'), COLS = ['side', 'kind', 'air', 'ground', 'light', 'dist', 'lv', 'px', 'area', 'bodyL', 'ringL', 'dL', 'dE', 'bodyNoise', 'ringNoise', 'shape', 'headPx', 'ringN', 'skyL', 'dLsky', 'frameL', 'edgeMed', 'weakEdge', 'edgeN'];
if (!existsSync(CSV)) writeFileSync(CSV, COLS.join(',') + '\n');
const done = new Set(readFileSync(CSV, 'utf8').trim().split('\n').slice(1).map(l => l.split(',').slice(1, 6).filter((_, i) => i !== 1).join('|')));
const key = (k, gr, li, d) => [k, gr, li, d].join('|');

// The page's side of the bench: set up once per match.
function setup() {
  const g = __ore.game; g.introT = 0; g.drawT = 0; globalThis.__oreLOD.crowd = false;   // a far crowd draws bodies as one instanced mesh, which the mask cannot tell apart
  const T = g.me.team, foeT = window.__benchFoe;
  const me = g.spawn('linesman', T, g.me.pos.x, g.me.pos.z); g.possess(me, true); g.phase = 'play';
  const B = window.B = { frozen: true, body: null, cam: [0, 0], look: [0, 0, 0], patch: null, t0: 400.3 };
  const up0 = window.__realUpdate || g.update.bind(g);
  g.update = (dt) => { if (B.frozen) return; if (g.phase === 'card') g.phase = 'play'; const u = B.body;
    g.me.pos.x = B.cam[0]; g.me.pos.z = B.cam[1]; g.me.hp = g.me.maxHp; g.me.moving = false;
    if (u && u.alive) { u.pos.x = B.at[0]; u.pos.z = B.at[1]; u.nx = B.at[0]; u.nz = B.at[1]; u.cd = 9; u.moving = false; u.target = g.me; u.order = { type: 'guard', x: B.at[0], z: B.at[1] }; u.yaw = Math.atan2(B.cam[0] - B.at[0], B.cam[1] - B.at[1]); u.hp = u.maxHp; }
    const ex = B.at[0] - B.cam[0], ez = B.at[1] - B.cam[1]; g.yaw = Math.atan2(ex, ez); g.pitch = Math.atan2(B.midY - B.eyeY, Math.hypot(ex, ez));
    g.lmb = g.rmb = false; g.mdx = g.mdy = 0; for (const k in g.vm) g.vm[k].scale.setScalar(.0001);
    return up0(Math.min(dt, B.dtMax || 1 / 30)); };
  const dm0 = g.damage.bind(g); g.damage = (t, a, f, c) => { if (t === g.me || t === B.body) return; return dm0(t, a, f, c); };
  // Spots: a body's spot is good when the 64 m line back to the camera and 8 m past the body are clear of props (scrub only right on the line),
  // the line stays off high ground (for the flat grounds), and no building stands within 35 m.
  const clear = (x, z, dx, dz, len, pad = 2.2) => { for (const p of g.props) if (p.alive && p.kind !== 'mesa') { const px = p.x - x, pz = p.z - z, t = px * dx + pz * dz, side = p.kind === 'plant' ? Math.min(.8, pad) : pad; if (t > -side - p.r && t < len + side + p.r && Math.abs(px * dz - pz * dx) < side + p.r) return false; }
    for (const o of g.ores || []) { const ox = o.pos.x - x, oz = o.pos.z - z, t = ox * dx + oz * dz; if (t > -6 && t < len + 6 && Math.abs(ox * dz - oz * dx) < 6) return false; } return true; };
  const oreD = (x, z) => { let m = 1e9; for (const o of g.ores || []) m = Math.min(m, Math.hypot(o.pos.x - x, o.pos.z - z)); return m; };
  const TER = __ore.ter(), offHigh = (x, z, dx, dz, len, pad) => { for (let s = 0; s <= len; s += 2) { const px = x + dx * s, pz = z + dz * s; for (const R of TER.ridges) { const ax = R.bx - R.ax, az = R.bz - R.az, L2 = ax * ax + az * az || 1, t = Math.max(0, Math.min(1, ((px - R.ax) * ax + (pz - R.az) * az) / L2)), d = Math.hypot(px - R.ax - ax * t, pz - R.az - az * t); if (d < R.r + pad) return false; for (const m of R.ramps) if (Math.hypot(px - (m.tx + m.fx) / 2, pz - (m.tz + m.fz) / 2) < m.len / 2 + m.w + pad) return false; } } return true; };
  const bDist = (x, z) => { let m = 1e9; for (const b of g.buildings) if (b.alive) m = Math.min(m, Math.hypot(b.pos.x - x, b.pos.z - z) - Math.max(b.hx, b.hz)); return m; };
  const hq = g.buildings.find(b => b.team === T), eh = g.buildings.find(b => b.team === foeT);
  let dx = eh.pos.x - hq.pos.x, dz = eh.pos.z - hq.pos.z; const L = Math.hypot(dx, dz); dx /= L; dz /= L;
  const xs = g.props.filter(p => p.kind !== 'mesa').map(p => p.x), zs = g.props.filter(p => p.kind !== 'mesa').map(p => p.z);
  const X0 = Math.min(...xs) + 20, X1 = Math.max(...xs) - 20, Z0 = Math.min(...zs) + 20, Z1 = Math.max(...zs) - 20, mx = (hq.pos.x + eh.pos.x) / 2, mz = (hq.pos.z + eh.pos.z) / 2;
  const camOK = (x, z, ux, uz) => [10, 30, 62].every(d => bDist(x - ux * d, z - uz * d) > 14);
  const good = (x, z, ux, uz, flat) => bDist(x, z) > 35 && oreD(x, z) > 22 && camOK(x, z, ux, uz) && clear(x - ux * 64, z - uz * 64, ux, uz, 72) && (!flat || offHigh(x - ux * 64, z - uz * 64, ux, uz, 72, 4));
  const S = {}, roadU = __ore.mats.ground.uniforms, roads = roadU.uRoads.value.slice(0, roadU.uRoadN.value), RW = roadU.uRoadW.value;
  const roadD = (x, z) => { let m = 1e9; for (const s of roads) { const ax = s.z - s.x, az = s.w - s.y, L2 = ax * ax + az * az || 1, t = Math.max(0, Math.min(1, ((x - s.x) * ax + (z - s.y) * az) / L2)); m = Math.min(m, Math.hypot(x - s.x - ax * t, z - s.y - az * t)); } return m; };
  // open ground: off the road, as near the middle of the map as can be had
  const cands = []; for (let x = X0; x <= X1; x += 6) for (let z = Z0; z <= Z1; z += 6) cands.push([x, z, Math.hypot(x - mx, z - mz)]); cands.sort((a, b) => a[2] - b[2]);
  for (const [x, z] of cands) { if (!S.open && roadD(x, z) > RW + 14 && good(x, z, dx, dz, true)) { S.open = { at: [x, z], dir: [dx, dz] }; continue; }
    if (S.open && !S.creep && roadD(x, z) > RW + 14 && Math.hypot(x - S.open.at[0], z - S.open.at[1]) > 24 && good(x, z, dx, dz, true)) { S.creep = { at: [x, z], dir: [dx, dz], creep: 1 }; break; } }
  // road: on the painted road, looking along it
  // (the road runs between the two bases, so the camera may look along it at a slant: the body still stands on it and the road runs on behind)
  for (const s of roads) { if (S.road) break; const ax = s.z - s.x, az = s.w - s.y, len = Math.hypot(ax, az); if (len < 60) continue; const ux0 = ax / len, uz0 = az / len;
    const ts = []; for (let t = 8; t < len - 8; t += 3) ts.push(t); ts.sort((a, b) => Math.hypot(s.x + ux0 * a - mx, s.y + uz0 * a - mz) - Math.hypot(s.x + ux0 * b - mx, s.y + uz0 * b - mz));
    for (const sg of [1, -1]) for (const an of [0, .2, -.2, .35, -.35, .5, -.5, .62, -.62]) { if (S.road) break; const c = Math.cos(an), sn = Math.sin(an), ux = sg * (ux0 * c - uz0 * sn), uz = sg * (uz0 * c + ux0 * sn);
      for (const t of ts) { const x = s.x + ux0 * t, z = s.y + uz0 * t; const why = bDist(x, z) <= 22 ? 'b' : oreD(x, z) <= 15 ? 'o' : !camOK(x, z, ux, uz) ? 'B' : !clear(x - ux * 64, z - uz * 64, ux, uz, 72, 1.2) ? 'c' : !offHigh(x - ux * 64, z - uz * 64, ux, uz, 72, 3) ? 'h' : '';
        S.roadWhy = (S.roadWhy || '') + why; if (!why) { S.road = { at: [x, z], dir: [ux, uz] }; break; } } } }
  // rock: the body at the foot of a cliff, the camera straight out from the cliff face (off any ramp)
  { const rs = TER.ridges.filter(R => !R.island && R.h >= 3.5);
    for (const R of rs) { if (S.rock) break; const ax = R.bx - R.ax, az = R.bz - R.az, len = Math.hypot(ax, az) || 1, ux = ax / len, uz = az / len;
      for (const side of [1, -1]) for (let t = 0; t <= 1 && !S.rock; t += .25) { const nx = -uz * side, nz = ux * side, x = R.ax + ax * t + nx * (R.r + 2.2), z = R.az + az * t + nz * (R.r + 2.2);
        if (R.ramps.some(m => Math.hypot(x - m.fx, z - m.fz) < 16 || Math.hypot(x - m.tx, z - m.tz) < 16)) continue;
        if (bDist(x, z) > 30 && oreD(x, z) > 22 && clear(x + nx * 66, z + nz * 66, -nx, -nz, 66) && offHigh(x + nx * 8, z + nz * 8, nx, nz, 58, 2)) S.rock = { at: [x, z], dir: [-nx, -nz], ridge: R.id }; } } }
  S.veyl = S.open;
  // Bodies of the match that stand on a line chosen are taken away, rather than the line refused: where the match's bodies happen to
  // stand when it is held still varies from run to run, so refusing lines for them gave a different spot (and backdrop) in some runs.
  for (const s of Object.values(S)) if (s && s.dir) for (const u of g.units) if (u.alive && u !== g.me) { const ox = u.pos.x - (s.at[0] - s.dir[0] * 66), oz = u.pos.z - (s.at[1] - s.dir[1] * 66), t = ox * s.dir[0] + oz * s.dir[1];
    if (t > -6 && t < 80 && Math.abs(ox * s.dir[1] - oz * s.dir[0]) < 6) { u.alive = false; g.scene.remove(u.obj); } }
  window.SPOTS = S;
  return { roadWhy: S.roadWhy, T, foeT, spots: Object.fromEntries(Object.entries(S).filter(([k]) => k !== 'roadWhy').map(([k, v]) => [k, v && v.at.map(Math.round)])), w: __ore.pipe.w, h: __ore.pipe.h };
}

// One body of one kind on the ground named, held still.
function place(kind, ground) {
  const g = __ore.game, B = window.B, S = window.SPOTS[ground]; if (!S) return 'no spot';
  if (B.body) { B.body.alive = false; g.scene.remove(B.body.obj); B.body = null; }
  if (B.patch) { g.scene.remove(B.patch); B.patch = null; }
  B.at = S.at; B.dir = S.dir; B.cam = [S.at[0] - S.dir[0] * 30, S.at[1] - S.dir[1] * 30];
  const u = g.spawn(kind, window.__benchFoe, S.at[0], S.at[1]); u.home = S.at; B.body = u;
  // Always-cloaked kinds (Mute, Listener) are measured as they look once revealed (solid); a Shard dies without its Lyre, so it gets a stand-in one.
  if (kind === 'mute' || kind === 'listener') (u.status || (u.status = [])).push({ k: 'revealed', t: Infinity });
  if (kind === 'shard') u.lyre = { alive: true, pos: u.pos, target: null };
  if (S.creep) { const p = __ore.gloamBloom(7, 15); p.position.set(S.at[0], u.pos.y, S.at[1]); g.scene.add(p); B.patch = p; }
  B.frozen = false; g.noRender = true; for (let i = 0; i < 50; i++) g.update(1 / 30); g.noRender = false; B.frozen = true;
  return 'ok';
}

// Takes one frame from `d` metres in the light named and measures it. Returns the numbers and (if asked) the picture.
function shoot(d, hour, wx, keep, masks) {
  const g = __ore.game, B = window.B, P = __ore.pipe, R = P.renderer, gl = R.getContext(), u = B.body;
  const tm = [performance.now()]; g.hourFix = hour; g.wxFix = wx;
  B.cam = [B.at[0] - B.dir[0] * d, B.at[1] - B.dir[1] * d];
  // the body's middle height and the eye height, read after a step so the terrain heights are in
  // (stepped until the camera is still: it eases toward the eye, and after a jump from another ground 12 steps left it metres short,
  // so a body on the second ground was measured from further than `d`)
  B.frozen = false; g.noRender = true; { let last = null; for (let i = 0; i < 400; i++) { g.update(1 / 30); B.eyeY = g.cam.position.y; B.midY = u.pos.y + (u.alt || 0) + (__ore.reg.UNIT[u.kind].bodyY || 1);
    const c = g.cam.position, m = last ? Math.hypot(c.x - last[0], c.y - last[1], c.z - last[2]) : 1; last = [c.x, c.y, c.z]; if (i >= 12 && m < 1e-3) break; } }
  // the first frame of a session: one drawn step long enough (0.1 s) for the camera's field of view to reach what it eases toward (it
  // starts from the menu's), since it moves only on drawn steps and the bench draws one a frame (it was still narrower, so bodies
  // larger, for the first several frames of a run)
  if (!B.fovOk) { g.noRender = false; B.dtMax = .1; g.update(.1); B.dtMax = 0; B.fovOk = true; }
  tm.push(performance.now()); P.time = B.t0; g.noRender = false; P.must = true; g.update(1 / 60); B.frozen = true;
  const w = P.renderer.domElement.width, h = P.renderer.domElement.height;
  const BUF = B.buf && B.buf.n === w * h ? B.buf : (B.buf = { n: w * h, px: new Uint8Array(w * h * 4), mask: new Uint8Array(w * h * 4), L: new Float32Array(w * h), A: new Float32Array(w * h), B: new Float32Array(w * h), cls: new Uint8Array(w * h) });
  const px = BUF.px; R.setRenderTarget(null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  tm.push(performance.now()); const pic = keep ? P.renderer.domElement.toDataURL('image/jpeg', .86) : null;
  // the mask: the body flat (head apart), everything else flat grey, the sky left black
  const Mat = u.ring.material.constructor;   // the selection ring's plain material class (three.js is not on the page)
  if (!B.mats) { const C = (r, gg, b) => { const m = new Mat({ toneMapped: false }); m.color.setRGB(r / 255, gg / 255, b / 255); return m; }; B.mats = { body: C(255, 255, 255), head: C(255, 0, 0), other: C(0, 0, 255) }; }
  if (!B.rt) { const RT = P.rtC.constructor; B.rt = new RT(w, h); }
  const swap = [], hide = [], inBody = new Set(); let lvSeen = 0;
  u.obj.updateMatrixWorld(true);
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  u.obj.traverse(o => { if (o.isMesh && shown(o) && g.cam.layers.test(o.layers)) { let head = false; for (let p = o; p && p !== u.obj; p = p.parent) if (p.name === 'head' || p.name === 'halo') head = true; inBody.add(o); lvSeen = Math.max(lvSeen, o.userData.lv || 0); swap.push([o, o.material]); o.material = head ? B.mats.head : B.mats.body; } });
  g.scene.traverse(o => { if (inBody.has(o) || !o.visible) return; if (o.isPoints || o.isLine || o.isSprite) { hide.push(o); o.visible = false; return; } if (!o.isMesh) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!m || m.blending === 2 || m.depthWrite === false || m.side === 1 && m.uniforms && m.uniforms.uStars) { hide.push(o); o.visible = false; return; }
    swap.push([o, o.material]); o.material = B.mats.other; });
  const bg = g.scene.background, cc = u.ring.material.color.clone(); R.getClearColor(cc); const ca = R.getClearAlpha();
  g.scene.background = null; R.setRenderTarget(B.rt); R.setClearColor(0x000000, 1); R.clear(true, true, true); R.render(g.scene, g.cam);
  const mask = BUF.mask; R.readRenderTargetPixels(B.rt, 0, 0, w, h, mask); R.setRenderTarget(null); R.setClearColor(cc, ca);
  tm.push(performance.now()); for (const [o, m] of swap) o.material = m; for (const o of hide) o.visible = true; g.scene.background = bg;
  // CIE L*a*b* of the drawn frame
  const N = w * h, Lb = BUF.L, Ab = BUF.A, Bb = BUF.B, lin = (c) => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }, LUT = new Float32Array(256); for (let i = 0; i < 256; i++) LUT[i] = lin(i);
  const f = (t) => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; let frameL = 0;
  for (let i = 0; i < N; i++) { const r = LUT[px[i * 4]], gg = LUT[px[i * 4 + 1]], b = LUT[px[i * 4 + 2]]; const X = (r * .4124 + gg * .3576 + b * .1805) / .95047, Y = r * .2126 + gg * .7152 + b * .0722, Z = (r * .0193 + gg * .1192 + b * .9505) / 1.08883;
    const fx = f(X), fy = f(Y), fz = f(Z); Lb[i] = 116 * fy - 16; Ab[i] = 500 * (fx - fy); Bb[i] = 200 * (fy - fz); frameL += Lb[i]; }
  frameL /= N;
  // classes: 1 body, 2 head (also body), 3 other (ground and props), 0 sky
  const cls = BUF.cls; let x0 = w, x1 = -1, y0 = h, y1 = -1, area = 0, hy0 = h, hy1 = -1;
  for (let i = 0; i < N; i++) { const r = mask[i * 4], gg = mask[i * 4 + 1], b = mask[i * 4 + 2]; const c = r > 200 && gg > 200 ? 1 : r > 200 ? 2 : b > 200 ? 3 : 0; cls[i] = c;
    if (c === 1 || c === 2) { const x = i % w, y = (i / w) | 0; area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (c === 2) { if (y < hy0) hy0 = y; if (y > hy1) hy1 = y; } } }
  const out = { lv: lvSeen, px: 0, area, frameL: +frameL.toFixed(1), pic, tm };
  if (masks) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x2 = c.getContext('2d'), im = x2.createImageData(w, h), PAL = [[0, 0, 0], [255, 255, 255], [255, 60, 60], [70, 70, 110]];
    for (let i = 0; i < N; i++) { const o = ((h - 1 - ((i / w) | 0)) * w + i % w) * 4, q = PAL[cls[i]]; im.data[o] = q[0]; im.data[o + 1] = q[1]; im.data[o + 2] = q[2]; im.data[o + 3] = 255; } x2.putImageData(im, 0, 0); out.mpic = c.toDataURL('image/png'); }
  if (!area) return out;
  const bh = y1 - y0 + 1, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; out.px = bh; out.headPx = hy1 >= 0 ? hy1 - hy0 + 1 : 0;
  const isB = (i) => cls[i] === 1 || cls[i] === 2;
  let per = 0, sL = 0, sA = 0, sB = 0, rL = 0, rA = 0, rB = 0, rn = 0, kL = 0, kn = 0;
  const lap = (i) => 4 * Lb[i] - Lb[i - 1] - Lb[i + 1] - Lb[i - w] - Lb[i + w];
  const bLap = [], rLap = [];
  const r0 = bh, r1 = 3 * bh;
  const yA = Math.max(2, Math.floor(cy - r1)), yB = Math.min(h - 3, Math.ceil(cy + r1)), xA = Math.max(2, Math.floor(cx - r1)), xB = Math.min(w - 3, Math.ceil(cx + r1));
  for (let y = Math.max(2, y0 - 1); y <= Math.min(h - 3, y1 + 1); y++) for (let x = Math.max(2, x0 - 1); x <= Math.min(w - 3, x1 + 1); x++) { const i = y * w + x; if (!isB(i)) continue;
    sL += Lb[i]; sA += Ab[i]; sB += Bb[i]; if (!isB(i - 1) || !isB(i + 1) || !isB(i - w) || !isB(i + w)) per++;
    let inner = true; for (let dy = -2; dy <= 2 && inner; dy++) for (let dx = -2; dx <= 2; dx++) if (!isB(i + dy * w + dx)) { inner = false; break; }
    if (inner) bLap.push(lap(i)); }
  for (let y = yA; y <= yB; y++) for (let x = xA; x <= xB; x++) { const i = y * w + x, dd = Math.hypot(x - cx, y - cy); if (dd < r0 || dd > r1) continue;
    if (cls[i] === 3) { rL += Lb[i]; rA += Ab[i]; rB += Bb[i]; rn++; if (cls[i - 1] === 3 && cls[i + 1] === 3 && cls[i - w] === 3 && cls[i + w] === 3 && cls[i - w - 1] === 3 && cls[i + w + 1] === 3) rLap.push(lap(i)); }
    else if (cls[i] === 0) { kL += Lb[i]; kn++; } }
  const sd = (a) => { if (a.length < 6) return -1; let m = 0; for (const v of a) m += v; m /= a.length; let s = 0; for (const v of a) s += (v - m) ** 2; return Math.sqrt(s / a.length); };
  sL /= area; sA /= area; sB /= area;
  Object.assign(out, { bodyL: +sL.toFixed(1), shape: +(per * per / area).toFixed(1), bodyNoise: +sd(bLap).toFixed(2), ringN: rn });
  // the edge: what the eye uses to find a shape is the step in lightness across its outline, not the mean of the whole body
  { const es = [];
    for (let y = Math.max(4, y0); y <= Math.min(h - 5, y1); y++) for (let x = Math.max(4, x0); x <= Math.min(w - 5, x1); x++) { const i = y * w + x; if (!isB(i) || (isB(i - 1) && isB(i + 1) && isB(i - w) && isB(i + w))) continue;
      // the outward normal: away from the body pixels in the 5x5 round this one
      let nx = 0, ny = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (isB(i + dy * w + dx)) { nx -= dx; ny -= dy; }
      const nl = Math.hypot(nx, ny); if (nl < 1e-3) continue; nx /= nl; ny /= nl;
      // only the outer outline counts: a slit under 6 px wide inside the shape (inside a halo ring, between a shoulder piece and the chest)
      // has the body on its far side and is filled by the ink line; the eye finds the shape by its outer outline
      let slit = false; for (let k = 1; k <= 6 && !slit; k++) { const xs = Math.round(x + nx * k), ys = Math.round(y + ny * k); if (xs < 0 || ys < 0 || xs >= w || ys >= h) break; if (isB(ys * w + xs)) slit = true; }
      if (slit) continue;
      let si = 0, ni = 0, so = 0, no = 0;
      for (let k = 1; k <= 3; k++) { const xi = Math.round(x - nx * (k - 1)), yi = Math.round(y - ny * (k - 1)), xo = Math.round(x + nx * k), yo = Math.round(y + ny * k);
        const a = yi * w + xi, b = yo * w + xo; if (isB(a)) { si += Lb[a]; ni++; } if (!isB(b)) { so += Lb[b]; no++; } }
      if (ni && no) es.push(Math.abs(si / ni - so / no)); }
    if (es.length >= 8) { es.sort((a, b) => a - b); Object.assign(out, { edgeMed: +es[es.length >> 1].toFixed(1), weakEdge: +(es.filter(v => v < 12).length / es.length).toFixed(3), edgeN: es.length }); } }
  tm.push(performance.now()); out.tm = tm.slice(1).map((t, i) => Math.round(t - tm[i]));
  if (rn > 20) { rL /= rn; rA /= rn; rB /= rn; Object.assign(out, { ringL: +rL.toFixed(1), dL: +Math.abs(sL - rL).toFixed(1), dE: +Math.hypot(sL - rL, sA - rA, sB - rB).toFixed(1), ringNoise: +sd(rLap).toFixed(2) }); }
  if (kn > 20) { kL /= kn; Object.assign(out, { skyL: +kL.toFixed(1), dLsky: +Math.abs(sL - kL).toFixed(1) }); }
  return out;
}

const DIST = process.env.DIST;
async function page() {
  const { serveDist, testPage } = await import(join(ROOT, 'test/page.mjs'));
  if (!DIST) return testPage().then(u => u.replace('?art=all', ''));
  // another build: serve its folder the same way
  const { createServer } = await import('node:http');
  const srv = createServer((req, res) => { const p = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'play.html', file = join(DIST, p); if (!file.startsWith(DIST) || !existsSync(file)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': { html: 'text/html', js: 'text/javascript', webp: 'image/webp', wasm: 'application/wasm' }[p.split('.').pop()] || 'application/octet-stream' }); res.end(readFileSync(file)); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); srv.unref(); void serveDist; return `http://127.0.0.1:${srv.address().port}/play.html`;
}

const PROF = process.env.PROFILE || join(tmpdir(), 'readbench-' + process.pid);
async function session(map, grounds, kindsOf, foeF) {
  rmSync(PROF, { recursive: true, force: true });
  // its own profile folder: a browser started with Playwright's default profile can be closed under us by other jobs on the machine that tidy those away
  const b = await chromium.launchPersistentContext(PROF, { ...(process.env.BROWSER ? { executablePath: process.env.BROWSER } : {}), viewport: { width: W, height: H }, args: ['--js-flags=--max-old-space-size=2200', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const errs = [];
  try {
    const p = b.pages()[0] || await b.newPage(); p.setDefaultTimeout(600000);
    p.on('pageerror', e => errs.push(e.message.slice(0, 300)));
    p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 600)); });   // a shader that does not compile is reported here
    // set= is merged in as the page's read rules are made (some are read once, when a far model is first unpacked), and again below
    if (opt.set) await b.addInitScript((js) => { const put = (t, v) => { for (const k in v) { if (v[k] && typeof v[k] === 'object' && !Array.isArray(v[k]) && t[k] && typeof t[k] === 'object') put(t[k], v[k]); else if (Array.isArray(v[k]) && Array.isArray(t[k]) && v[k].some(x => x && typeof x === 'object')) v[k].forEach((x, i) => x && typeof x === 'object' ? put(t[k][i], x) : (t[k][i] = x)); else t[k] = v[k]; } };
      Object.defineProperty(globalThis, '__oreRead', { configurable: true, get() { return undefined; }, set(R) { put(R, JSON.parse(js)); Object.defineProperty(globalThis, '__oreRead', { value: R, writable: true, configurable: true }); } }); }, opt.set);
    await p.goto(await page()); await p.waitForFunction('window.__ore && __ore.game');
    await p.evaluate(() => { localStorage.setItem('ore-else', JSON.stringify({ q: 3 })); }); await p.reload(); await p.waitForFunction('window.__ore && __ore.game');
    await p.waitForTimeout(800);
    // Always Ironhold (driven) against the Gloam: every kind looked at is stood on the Gloam's team. A body wears no team colour outside a
    // mirror match (game.ts tintMirror), so a Veyl or Ironhold body on that team looks as it does on its own.
    await p.evaluate(([map, foeF]) => { __ore.turn = 1; __ore.setFree(true); __ore.pickSide(0, foeF); __ore.pickMap(map); __ore.start(); }, [map, foeF]);
    await p.waitForFunction(() => __ore.game.me && __ore.game.phase !== 'menu', null, { timeout: 600000, polling: 1000 });
    // the game is held still at once (nothing drawn while the art comes in: a page drawing frames no one shows grows by tens of MB a second)
    await p.evaluate(() => { const g = __ore.game, up = g.update.bind(g); window.__realUpdate = up; g.update = () => { }; });
    // one=1: every side asked for is looked at in this one match; the art of a side not in it is fetched as well (test/readable.mjs)
    if (opt.one === '1') console.log('art', await p.evaluate(async (f) => { await window.__oreArtFor(f); return f; }, [0, 1, 2]));
    const foe = await p.evaluate(() => { const g = __ore.game; const t = [...new Set(g.units.map(u => u.team))].find(t => t !== g.me.team); window.__benchFoe = t; return t; });
    if (foe === undefined) throw new Error('no foe in this match');
    // only the two sides' art is fetched (all of it at once does not fit beside the other jobs on this machine): wait until it has all come
    { let n = -1, still = 0; for (let i = 0; i < 120 && still < 4; i++) { const m = await p.evaluate(() => performance.getEntriesByType('resource').length); still = m === n ? still + 1 : 0; n = m; await p.waitForTimeout(1000); } }
    await p.waitForTimeout(500);
    const info = await p.evaluate(setup);
    console.log('match', JSON.stringify(info));
    await p.evaluate(`window.place = ${place.toString()}; window.shoot = ${shoot.toString()};`);
    // set={...}: dials of the build's read rules (src/gfx.ts READ, on the page as __oreRead) for this run, merged in
    if (opt.set) console.log('set', await p.evaluate((js) => { const R = globalThis.__oreRead; if (!R) return 'this build has no __oreRead'; const put = (t, v) => { for (const k in v) { if (v[k] && typeof v[k] === 'object' && !Array.isArray(v[k]) && t[k] && typeof t[k] === 'object') put(t[k], v[k]); else if (Array.isArray(v[k]) && Array.isArray(t[k]) && v[k].some(x => x && typeof x === 'object')) v[k].forEach((x, i) => x && typeof x === 'object' ? put(t[k][i], x) : (t[k][i] = x)); else t[k] = v[k]; } }; put(R, JSON.parse(js)); return JSON.stringify(R); }, opt.set));
    const kinds = await p.evaluate(kindsOf); let taken = 0;
    for (const gr of grounds) {
      if (!info.spots[gr]) { console.log('no spot for', gr); continue; }
      for (const k of kinds) {
        if (ONLY && !ONLY.includes(k)) continue; if (PAIRS && !PAIRS.includes(k + ':' + gr)) continue;
        const todo = LIGHTS.flatMap(li => DISTS.map(d => [li, d])).filter(([li, d]) => !done.has(key(k, gr, li, d))); if (!todo.length) continue;
        if (taken >= MAXF) return true;   // a fresh browser for the rest: a page that has drawn many frames grows until it crashes
        const air = await p.evaluate((k) => !!__ore.reg.UNIT[k].air, k);
        const pr = await p.evaluate(([k, gr]) => { try { return place(k, gr); } catch (e) { return 'err ' + e.message; } }, [k, gr]); if (pr !== 'ok') { console.log(k, gr, pr); continue; }
        for (const [li, d] of todo) {
          let r = null;
          for (let t = 0; t < 4; t++) { r = await p.evaluate(([d, hw, keep, masks]) => shoot(d, hw[0], hw[1], keep, masks), [d, LIGHT[li], SHOTS, opt.masks === '1']); if (r.frameL > 3) break; console.log('black frame, again', k, gr, li, d); await p.waitForTimeout(400); }
          if (r.pic) writeFileSync(join(OUT, 'frames', `${k}-${gr}-${li}-${d}.jpg`), Buffer.from(r.pic.split(',')[1], 'base64'));
          if (r.mpic) writeFileSync(join(OUT, 'frames', `${k}-${gr}-${li}-${d}.mask.png`), Buffer.from(r.mpic.split(',')[1], 'base64')); delete r.mpic;
          const side = await p.evaluate((k) => __ore.reg.UNIT[k].team, k); const row = { side: 'ivg'[side], kind: k, air: air ? 1 : 0, ground: gr, light: li, dist: d, ...r }; delete row.pic;
          appendFileSync(CSV, COLS.map(c => row[c] ?? '').join(',') + '\n'); done.add(key(k, gr, li, d)); taken++;
          console.log(k, gr, li, d, 'px', r.px, 'dL', r.dL, 'edge', r.edgeMed, r.weakEdge, 'noise', r.bodyNoise, '/', r.ringNoise, 'frameL', r.frameL, 'ms', (r.tm || []).join('/'));
        }
      }
    }
  } finally { await b.close().catch(() => { }); if (errs.length) console.log('page errors:\n' + [...new Set(errs)].slice(0, 10).join('\n')); }
  return false;
}
const MAXF = +(opt.per || 30);
async function run(map, grounds, kindsOf, foeF) { for (let t = 0; t < 30; t++) { try { if (!await session(map, grounds, kindsOf, foeF)) return; } catch (e) { console.log('browser lost, starting again:', String(e.message).split('\n')[0].slice(0, 160)); } } }

// The kinds a person can meet in first person: every body of the side, but not the ones that are another body's pose (a set piledriver, a
// walker that is a Gantry with a flak gun) or that have no body of their own (a mine).
const SKIP = new Set(['piledriverset', 'gantryflak', 'flakwalker', 'shaftmine']);
// One match a side looked at, Ironhold driving: against the Gloam for Ironhold and Gloam bodies, against the Veyl for Veyl bodies, so the
// page holds only those two sides' art.
// Sides that share a match (Ironhold and Gloam bodies are both looked at against the Gloam) are taken in one browser, one after the other.
const kindsOf = (sides) => `Object.keys(__ore.reg.UNIT).filter(k => ${JSON.stringify(sides)}.includes(__ore.reg.UNIT[k].team) && !${JSON.stringify([...SKIP])}.includes(k)).sort((a, b) => ${JSON.stringify(sides)}.indexOf(__ore.reg.UNIT[a].team) - ${JSON.stringify(sides)}.indexOf(__ore.reg.UNIT[b].team))`;
const g0 = GROUNDS.filter(x => x !== 'veyl'), byFoe = new Map();
for (const x of SIDES) { const side = FAC[x], foeF = opt.one === '1' ? 1 : side === 1 ? 0 : 1; if (!byFoe.has(foeF)) byFoe.set(foeF, []); byFoe.get(foeF).push(side); }
for (const [foeF, sides] of byFoe) {
  if (g0.length) await run(0, g0, kindsOf(sides), foeF);
  if (GROUNDS.includes('veyl')) await run(2, ['veyl'], kindsOf(sides), foeF); }
rmSync(PROF, { recursive: true, force: true });
console.log('done', OUT);

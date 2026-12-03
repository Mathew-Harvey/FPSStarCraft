"""Reads the shipped model files back in, so a figure can be worked on without its sculpt.

`assets/mesh/<kind>.bin` keeps every part of a figure with its skin's name, its place in the figure's picture and its joint. That is
enough to repaint the picture (art/kit/clean.py) or to make lighter models from the full one, in a minute a figure and without Blender.
"""
import json
import os
import struct
import numpy as np

F = np.float32
MESH = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'mesh')


class Model:
    """head: the file's header. parts: one dict a mesh with part, group, mat, pos (V,3) in its joint's space, nrm (V,3), cav (V,), uv (V,2)
    with v up, tri (T,3)."""

    def __init__(self, head, parts, blob):
        self.head, self.parts, self.blob = head, parts, blob

    def pivot(self, group):
        g = {x['name']: x for x in self.head['groups']}
        return np.asarray(g[group]['pivot'], F) if group in g else np.zeros(3, F)

    def gscale(self, group):
        """A joint's own swell and those of the joints it hangs from."""
        g = {x['name']: x for x in self.head['groups']}
        s, q = 1.0, g.get(group)
        while q:
            s *= q.get('scale', 1.0) or 1.0
            q = g.get(q.get('parent'))
        return s

    def world(self, part):
        """A part's corners where they stand with the figure at rest (metres, the game's axes)."""
        g = {x['name']: x for x in self.head['groups']}
        p, q = part['pos'].copy(), g.get(part['group'])
        while q:                                   # a joint's scale swells it about its own pivot; its pivot is given in the figure's space
            par = g.get(q.get('parent'))
            p = p * (q.get('scale', 1.0) or 1.0) + (np.asarray(q['pivot'], F) - (np.asarray(par['pivot'], F) if par else 0))
            q = par
        return p * (self.head.get('scale') or 1.0)


def read(path):
    if not os.path.isabs(path) and not os.path.exists(path):
        path = os.path.join(MESH, path if path.endswith('.bin') else path + '.bin')
    raw = open(path, 'rb').read()
    hl = struct.unpack_from('<I', raw, 0)[0]
    head = json.loads(raw[4:4 + hl].decode())
    base = 4 + hl
    parts = []
    for m in head['meshes']:
        n, ni = m['nv'], m['ni']
        q = np.frombuffer(raw, np.uint16, n * 3, base + m['pos']).reshape(n, 3).astype(F)
        nq = np.frombuffer(raw, np.int8, n * 4, base + m['nrm']).reshape(n, 4)
        uq = np.frombuffer(raw, np.uint16, n * 2, base + m['uv']).reshape(n, 2).astype(F)
        ix = np.frombuffer(raw, np.uint16, ni, base + m['idx']).reshape(-1, 3).astype(np.int32)
        lo, hi = np.asarray(m['lo'], F), np.asarray(m['hi'], F)
        parts.append(dict(part=m['part'], group=m['group'], mat=m['mat'], glow=m.get('glow'), pos=lo + q / 65535 * (hi - lo), nrm=nq[:, :3].astype(F) / 127, cav=nq[:, 3].astype(F) / 15, uv=uq / 65535, tri=ix, rec=m))
    return Model(head, parts, raw[base:])


def write(path, model):
    """Writes a model back in the game's format (art/kit/build.py is the first writer of it)."""
    head = {k: v for k, v in model.head.items() if k != 'meshes'}
    head['meshes'] = []
    blob = bytearray()
    for p in model.parts:
        pos, lo, hi = p['pos'], p['pos'].min(0), p['pos'].max(0)
        q = np.round((pos - lo) / np.maximum(hi - lo, 1e-6) * 65535).astype(np.uint16)
        nq = np.clip(np.round(p['nrm'] * 127), -127, 127).astype(np.int8)
        cq = np.clip(np.round(p['cav'][:, None] * 15), -15, 15).astype(np.int8)
        uq = np.round(np.clip(p['uv'], 0, 1) * 65535).astype(np.uint16)
        m = {'part': p['part'], 'group': p['group'], 'mat': p['mat'], 'nv': int(len(pos)), 'ni': int(p['tri'].size), 'lo': [float(x) for x in lo], 'hi': [float(x) for x in hi]}
        if p.get('glow') is not None:
            m['glow'] = float(p['glow'])
        for k, arr in (('pos', q), ('nrm', np.concatenate([nq, cq], 1)), ('uv', uq), ('idx', p['tri'].reshape(-1).astype(np.uint16))):
            while len(blob) % 4:
                blob.append(0)
            m[k] = len(blob)
            blob += arr.tobytes()
        head['meshes'].append(m)
    js = json.dumps(head, separators=(',', ':')).encode()
    while len(js) % 4:
        js += b' '
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<I', len(js)))
        fh.write(js)
        fh.write(blob)


def raster(uvpx, res):
    """Which triangle owns each dot of a square picture, and the dot's place in it. uvpx: (T,3,2) in dots, y down. Dots just outside
    an edge are claimed too (by whichever triangle is nearest), so seams have no gaps."""
    tid = np.full((res, res), -1, np.int32)
    bary = np.zeros((res, res, 3), F)
    solid = np.zeros((res, res), bool)
    for t in range(len(uvpx)):
        a, b, c = uvpx[t].astype(np.float64)
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        x0, x1 = int(max(0, np.floor(min(a[0], b[0], c[0]) - 1))), int(min(res - 1, np.ceil(max(a[0], b[0], c[0]) + 1)))
        y0, y1 = int(max(0, np.floor(min(a[1], b[1], c[1]) - 1))), int(min(res - 1, np.ceil(max(a[1], b[1], c[1]) + 1)))
        if x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        w0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        w1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        w2 = 1 - w0 - w1
        area2 = abs(den)
        e0, e1, e2 = (.9 * np.hypot(*(q - r)) / area2 for q, r in ((b, c), (c, a), (a, b)))
        inside = (w0 >= 0) & (w1 >= 0) & (w2 >= 0)
        near = (w0 >= -e0) & (w1 >= -e1) & (w2 >= -e2) & ~inside
        sub_t, sub_s = tid[y0:y1 + 1, x0:x1 + 1], solid[y0:y1 + 1, x0:x1 + 1]
        take = inside | (near & ~sub_s & (sub_t < 0))
        if not take.any():
            continue
        sub_t[take] = t
        sub_s[inside] = True
        bary[y0:y1 + 1, x0:x1 + 1][take] = np.stack([w0, w1, w2], -1)[take]
    return tid, bary, solid


def layout(model, res):
    """Every part's triangles laid on the figure's picture. Returns the triangles' corners in dots (T,3,2), each triangle's part
    number, and the corner numbers (T,3) into that part."""
    uv, owner, tri = [], [], []
    for i, p in enumerate(model.parts):
        u = p['uv'][p['tri']].copy()
        u[..., 1] = 1 - u[..., 1]
        uv.append(u * res)
        owner.append(np.full(len(p['tri']), i, np.int32))
        tri.append(p['tri'])
    return np.concatenate(uv), np.concatenate(owner), tri

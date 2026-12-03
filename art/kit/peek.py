"""A quick look at a shipped figure wearing a picture, drawn here in plain numpy (no browser, no Blender).

It is not the game's renderer. It draws the figure standing at rest, lit in two flat tones with a black outline, at the sizes it has on a
1080-line screen at a few distances, on the game's sunlit sand and on its violet shadow. The picture is read at the smaller copy a
graphics card would pick at that size, so speckle and muddy averages show up here as they do in play. Good for judging a repaint in
seconds before spending minutes on real captures.

Run: python -m kit.peek <kind> <picture.webp|png> [out.png] [yaw degrees]
"""
import sys
import os
import numpy as np
from PIL import Image
from . import refit

F = np.float32
SAND, SHADE = np.array([.80, .56, .36], F), np.array([.20, .15, .34], F)


def mips(tex):
    out = [tex]
    while out[-1].shape[0] > 4:
        t = out[-1]
        out.append(t.reshape(t.shape[0] // 2, 2, t.shape[1] // 2, 2, 3).mean((1, 3)))
    return out


def sample(tex, u, v):
    H, W = tex.shape[:2]
    x = np.clip(u, 0, 1) * W - .5
    y = (1 - np.clip(v, 0, 1)) * H - .5
    x0, y0 = np.clip(np.floor(x).astype(int), 0, W - 1), np.clip(np.floor(y).astype(int), 0, H - 1)
    x1, y1 = np.minimum(x0 + 1, W - 1), np.minimum(y0 + 1, H - 1)
    fx, fy = np.clip(x - x0, 0, 1)[:, None], np.clip(y - y0, 0, 1)[:, None]
    return (tex[y0, x0] * (1 - fx) + tex[y0, x1] * fx) * (1 - fy) + (tex[y1, x0] * (1 - fx) + tex[y1, x1] * fx) * fy


def draw(model, tex, px_tall, yaw=25.0, bg=SAND, shade=.5, lit_dir=(-.5, .75, .45), in_shadow=False, ss=2, height=None, vcol=None):
    """Returns an (h, w, 3) picture of the figure px_tall dots high."""
    parts = model.parts
    P = [model.world(p) for p in parts]
    lo, hi = np.min([q.min(0) for q in P], 0), np.max([q.max(0) for q in P], 0)
    Hm = height or (hi[1] - lo[1])
    a = np.radians(yaw)
    right, up, fwd = np.array([np.cos(a), 0, -np.sin(a)], F), np.array([0, 1, 0], F), np.array([np.sin(a), 0, np.cos(a)], F)
    sc = px_tall * ss / Hm
    wm = max(hi[0] - lo[0], hi[2] - lo[2]) * 1.25
    Wp, Hp = int(wm * sc) + 8 * ss, int(px_tall * ss * 1.12) + 8 * ss
    cx, cz = (lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2
    zbuf = np.full((Hp, Wp), -1e9, F)
    col = np.zeros((Hp, Wp, 3), F)
    nbuf = np.zeros((Hp, Wp, 3), F)
    hit = np.zeros((Hp, Wp), bool)
    # which smaller copy of the picture: dots of picture per dot of screen
    T = mips(tex)
    Ld = np.asarray(lit_dir, F)
    Ld /= np.linalg.norm(Ld)
    for p, w in zip(parts, P):
        q = w - np.array([cx, lo[1], cz], F)
        sx, sy, sz = q @ right * sc + Wp / 2, Hp - 4 * ss - q @ up * sc, q @ fwd
        tri = p['tri']
        uv = p['uv']
        nr = p['nrm']
        A, B, C = tri[:, 0], tri[:, 1], tri[:, 2]
        # texel density of each triangle picks its copy
        e1, e2 = uv[B] - uv[A], uv[C] - uv[A]
        d_uv = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) * tex.shape[0] ** 2
        d_px = np.abs((sx[B] - sx[A]) * (sy[C] - sy[A]) - (sx[C] - sx[A]) * (sy[B] - sy[A])) / (ss * ss)
        lod = np.clip(np.round(.5 * np.log2(np.maximum(d_uv, 1e-9) / np.maximum(d_px, 1e-9))), 0, len(T) - 1).astype(int)
        for t in range(len(tri)):
            i, j, k = A[t], B[t], C[t]
            x0, x1 = int(max(0, np.floor(min(sx[i], sx[j], sx[k])))), int(min(Wp - 1, np.ceil(max(sx[i], sx[j], sx[k]))))
            y0, y1 = int(max(0, np.floor(min(sy[i], sy[j], sy[k])))), int(min(Hp - 1, np.ceil(max(sy[i], sy[j], sy[k]))))
            if x1 < x0 or y1 < y0:
                continue
            den = (sy[j] - sy[k]) * (sx[i] - sx[k]) + (sx[k] - sx[j]) * (sy[i] - sy[k])
            if abs(den) < 1e-9:
                continue
            X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
            w0 = ((sy[j] - sy[k]) * (X - sx[k]) + (sx[k] - sx[j]) * (Y - sy[k])) / den
            w1 = ((sy[k] - sy[i]) * (X - sx[k]) + (sx[i] - sx[k]) * (Y - sy[k])) / den
            w2 = 1 - w0 - w1
            ins = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
            if not ins.any():
                continue
            z = w0 * sz[i] + w1 * sz[j] + w2 * sz[k]
            zb = zbuf[y0:y1 + 1, x0:x1 + 1]
            take = ins & (z > zb)
            if not take.any():
                continue
            zb[take] = z[take]
            b0, b1, b2 = w0[take], w1[take], w2[take]
            n = b0[:, None] * nr[i] + b1[:, None] * nr[j] + b2[:, None] * nr[k]
            if vcol is not None:
                c = b0[:, None] * vcol[id(p)][i] + b1[:, None] * vcol[id(p)][j] + b2[:, None] * vcol[id(p)][k]
            else:
                u = b0 * uv[i, 0] + b1 * uv[j, 0] + b2 * uv[k, 0]
                v = b0 * uv[i, 1] + b1 * uv[j, 1] + b2 * uv[k, 1]
                c = sample(T[lod[t]], u, v)
            col[y0:y1 + 1, x0:x1 + 1][take] = c
            nbuf[y0:y1 + 1, x0:x1 + 1][take] = n
            hit[y0:y1 + 1, x0:x1 + 1][take] = True
    nl = nbuf @ Ld
    lit = (nl > .02) & (not in_shadow)
    tone = np.where(lit[..., None], 1.0, shade) * np.where(in_shadow, np.array([.82, .8, 1.0], F), np.ones(3, F))
    img = col * tone
    # outline: where the figure ends or steps back sharply
    from scipy import ndimage
    z = np.where(hit, zbuf, -50)
    e = np.zeros_like(z)
    for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        e = np.maximum(e, np.abs(z - np.roll(z, (dy, dx), (0, 1))))
    # the outside line always; the lines inside the figure only while it is big enough for them to be lines and not a black fill
    inner = (e > .07) & hit & ndimage.binary_erosion(hit, iterations=2) if px_tall >= 150 else np.zeros_like(hit)
    outer = hit ^ ndimage.binary_dilation(hit, iterations=max(1, int(round(.7 * ss * min(1.6, max(1.0, px_tall / 200))))))
    edge = outer | (ndimage.binary_dilation(inner, iterations=max(1, int(round(.3 * ss)))) if inner.any() else inner)
    img = np.where(hit[..., None], img, bg)
    img = np.where(edge[..., None], np.array([.05, .045, .075], F), img)
    return img.reshape(Hp // ss, ss, Wp // ss, ss, 3).mean((1, 3)) if ss > 1 and Hp % ss == 0 and Wp % ss == 0 else img[:Hp - Hp % ss, :Wp - Wp % ss].reshape(Hp // ss, ss, Wp // ss, ss, 3).mean((1, 3))


def sheet(kind, pictures, out, yaw=25.0, sizes=(420, 205, 80, 40), zoom=(1, 1, 3, 5)):
    """One row per picture: the figure at each size on sand (sunlit) and on shadow (in shade); small sizes are also shown enlarged."""
    model = refit.read(kind)
    rows = []
    for pic in pictures:
        tex = np.asarray(Image.open(pic).convert('RGB'), F) / 255
        cells = []
        for s, zf in zip(sizes, zoom):
            for bg, sh in ((SAND, False), (SHADE, True)):
                im = draw(model, tex, s, yaw, bg=bg, in_shadow=sh)
                im8 = Image.fromarray(np.clip(im * 255, 0, 255).astype(np.uint8))
                if zf > 1:
                    im8 = im8.resize((im8.width * zf, im8.height * zf), Image.NEAREST)
                cells.append(im8)
        h = max(c.height for c in cells)
        row = Image.new('RGB', (sum(c.width for c in cells) + 6 * len(cells), h), (24, 22, 30))
        x = 0
        for c in cells:
            row.paste(c, (x, h - c.height))
            x += c.width + 6
        rows.append(row)
    W = max(r.width for r in rows)
    img = Image.new('RGB', (W, sum(r.height for r in rows) + 8 * len(rows)), (24, 22, 30))
    y = 0
    for r in rows:
        img.paste(r, (0, y))
        y += r.height + 8
    img.save(out)
    return out


if __name__ == '__main__':
    kind = sys.argv[1]
    pics = [a for a in sys.argv[2:] if a.endswith(('.webp', '.png'))]
    out = [a for a in sys.argv[2:] if a.endswith('.jpg')]
    sheet(kind, pics, out[0] if out else f'/tmp/peek-{kind}.jpg')

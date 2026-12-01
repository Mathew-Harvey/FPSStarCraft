"""Repaints a figure's picture so the figure reads clean and bright at fighting range.

The first paint (art/kit/bake.py) laid pen hatching, stains, scratches and dust over every part and knocked the colour back. Close up
that reads as hand drawn. From seven metres out a screen dot covers three or four of the picture's, so the fine marks turn to speckle,
the many near-black strokes average the whole body down to a dark smudge, and against a shadow the figure is gone.

This pass works from the shipped files alone (art/kit/refit.py), part by part:
  - the paint of each part is sorted into its few real colours (a base tone, its light and dark step, any painted marking such as a
    chevron or a number), and each becomes one flat field with a smooth edge: the fine strokes inside it go;
  - a base tone is taken back toward the skin's designed colour, which the first paint had dulled (yellow plate had come out khaki);
  - only ink lines wide enough to survive at range are kept, and they are redrawn solid;
  - the gaps between the pieces of the picture are filled with the nearest piece's colour, so the smaller copies of the picture the
    graphics card makes for far-off figures do not pull black in from the gaps.

Run: python -m kit.clean <kind> [...]   (from art/; with no kinds, every painted figure). Reads assets/mesh/<kind>.webp as first painted
(kept as art/out/first/<kind>.webp the first time, so a second run starts from the same picture) and writes the new one in its place.
"""
import os
import sys
import numpy as np
from PIL import Image
from scipy import ndimage
from . import refit

F = np.float32
LUM = np.array([.299, .587, .114], F)
HERE = os.path.dirname(__file__)
FIRST = os.path.join(HERE, '..', 'out', 'first')
INK = np.array([.07, .062, .095], F)
# The dials of the repaint: the dark and light step of a part's base colour, how wide (in dots of a 1024 picture) the smoothing of a
# field's edge is, how wide a dark patch must be to count as a pool of shadow and not a line, how dark a pool is (a share of the base
# colour), and how strong a kept line is.
STEP, FIELD, POOL, DEEP, LINE = (.84, 1.1), 2.2, 3.0, .5, .9


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], F)


def flats():
    """The designed flat colour of each skin (the table art/kit/build.py keeps for its .blend previews)."""
    src = open(os.path.join(HERE, 'build.py')).read()
    a = src.index('TINT = {')
    return {k: hexc(v) for k, v in eval(src[a + 7:src.index('}', a) + 1]).items()}


# The colour each skin is painted in now. Where a skin is not listed its designed flat colour is used. These are chosen so that every
# side stands off the orange ground and its violet shadows: Ironhold in clear slate blue, pale steel and safety yellow; the Veyl in
# bright violet, cream and gold; the Gloam in strong leaf green, bone and teal caps.
# The hues follow the game's own skins (src/skins.ts and the sides' look files), which is what the first paint was sampled from.
PALETTE = {
    # Ironhold
    'fab': '#5a6ea8', 'fabT': '#c08a56', 'fabG': '#8a9a5c', 'fabR': '#d2452f', 'lea': '#8c5a3a', 'leaB': '#8c5a3a', 'leaN': '#8c5a3a',
    'nS': '#aab4c6', 'bS': '#aab4c6', 'pS': '#aab4c6', 'nD': '#5d6680', 'bD': '#5d6680', 'pD': '#5d6680', 'gunm': '#4a4f62', 'gunB': '#4a4f62',
    'rib': '#3a3c4c', 'sole': '#3a3440', 'rubber': '#3a3c4c', 'helm': '#f0ead6', 'helmD': '#5d6680', 'chest': '#ffc21a', 'pY': '#ffc21a', 'nY': '#ffc21a', 'bY': '#ffc21a', 'cY': '#ffc21a',
    'chestO': '#f58a1e', 'nO': '#f58a1e', 'pO': '#f58a1e', 'bO': '#f58a1e', 'helmO': '#f58a1e', 'chestR': '#f0ead6', 'pR': '#d2452f', 'tankT': '#3aa8a0',
    'haz': '#ffc21a', 'hazB': '#ffc21a', 'hazC': '#ffc21a', 'hard': '#ffc21a', 'tank': '#e2502f', 'skinF': '#f0b48a', 'skinD': '#b0734c', 'shield': '#aab4c6', 'drill': '#b4bccb',
    # Veyl
    'vD': '#5a48cc', 'vDp': '#5a48cc', 'vI': '#8470f2', 'vIp': '#8470f2', 'vL': '#e8e2fa', 'vG': '#f6c850',
    # Gloam
    'gH': '#86ac3e', 'gHn': '#86ac3e', 'gHp': '#86ac3e', 'gD': '#567a2e', 'gDn': '#567a2e', 'gV': '#dfe6a4', 'gB': '#f0e6cc', 'gBn': '#f0e6cc', 'gBc': '#f0e6cc', 'gBp': '#f0e6cc',
    'gC': '#3a968c', 'gCn': '#3a968c', 'gCb': '#3a968c', 'gMaw': '#5a1c2c',
}
# skins that glow keep their paint as it is
GLOW = ('visG', 'lens', 'red', 'teal', 'mag', 'cyan', 'violet', 'vC', 'vM', 'gG', 'gGb', 'gS', 'gEye')


def kmeans(x, k, w=None, it=14):
    """Plain k-means on colours, started from the spread of lightness so the answer does not depend on dice."""
    if len(x) <= k:
        return x.copy(), np.arange(len(x))
    L = x @ LUM
    c = np.stack([x[np.argsort(L)[int((i + .5) / k * len(x))]] for i in range(k)])
    for _ in range(it):
        d = ((x[:, None, :] - c[None]) ** 2).sum(-1)
        lab = d.argmin(1)
        for j in range(k):
            m = lab == j
            if m.any():
                c[j] = x[m].mean(0)
    return c, lab


def lift(c):
    """A painted colour that has no designed flat to go back to (a marking) is lightened and given its colour back."""
    c = np.clip(c, 0, 1)
    v = c.max(-1, keepdims=True)
    lo = c.min(-1, keepdims=True)
    v2 = np.clip(v ** .6 * 1.06, 0, 1)
    sat = np.clip((v - lo) / np.maximum(v, 1e-4) * 1.3, 0, 1)
    hue = (c - lo) / np.maximum(v - lo, 1e-4)                     # 0..1 per channel, 1 on the strongest
    return np.clip(v2 * (1 - sat * (1 - hue)), 0, 1)


def mode_filter(lab, k, r, mask):
    """Each dot takes the label most common round it (a soft-edged vote), which smooths the edge between two fields and removes specks."""
    best, out = None, lab.copy()
    for j in range(k):
        v = ndimage.gaussian_filter(((lab == j) & mask).astype(F), r)
        if best is None:
            best = v
            out[:] = 0
        else:
            m = v > best
            out[m] = j
            best = np.maximum(best, v)
    return out


def clean(kind, log=print, res_out=None, quality=88):
    path = os.path.join(refit.MESH, kind + '.webp')
    first = os.path.join(FIRST, kind + '.webp')
    if not os.path.exists(first):
        os.makedirs(FIRST, exist_ok=True)
        open(first, 'wb').write(open(path, 'rb').read())
    old = np.asarray(Image.open(first).convert('RGB'), F) / 255
    res = old.shape[0]
    model = refit.read(kind)
    uvpx, owner, _ = refit.layout(model, res)
    tid, bary, solid = refit.raster(uvpx, res)
    pm = np.where(tid >= 0, owner[np.maximum(tid, 0)], -1)
    cover = pm >= 0
    flat, pal = flats(), {k: hexc(v) for k, v in PALETTE.items()}
    out = old.copy()
    L = old @ LUM
    ink_all = np.zeros((res, res), F)
    S = res / 1024.0
    for i, p in enumerate(model.parts):
        m = pm == i
        n = int(m.sum())
        if n < 12:
            continue
        mat = p['mat']
        if mat in GLOW or (p.get('glow') or 0) > .3:
            continue
        px, lp = old[m], L[m]
        # what is ink: far darker than the part's own paint
        ref = np.percentile(lp, 70)
        dark = lp < max(.42 * ref, .05) if ref > .16 else lp < .5 * ref
        if dark.all() or (~dark).sum() < 8:
            base = px.mean(0)
            cols, lab_p = base[None], np.zeros(n, int)
        else:
            k = 3 if n > 400 else 2
            cols, lab_np = kmeans(px[~dark], k)
            lab_p = np.zeros(n, int)
            lab_p[~dark] = lab_np
            # ink dots vote with their neighbours below (they are not a field of their own)
        # the base tone is the lightest big field; the others are steps of it or markings
        share = np.bincount(lab_p[~dark] if (~dark).any() else lab_p, minlength=len(cols)) / max(1, (~dark).sum())
        Lc = cols @ LUM
        big = share > .12
        base_j = int(np.argmax(np.where(big, share, 0)))
        want = pal.get(mat, flat.get(mat))
        base = cols[base_j]
        new = np.zeros_like(cols)
        for j in range(len(cols)):
            r = Lc[j] / max(Lc[base_j], 1e-3)
            # same family of colour as the base (a light or dark step of it), or a marking of another colour
            a, b = cols[j] / max(Lc[j], 1e-3), base / max(Lc[base_j], 1e-3)
            hue_off = np.abs(a - b).max()
            if want is not None and hue_off < .34:
                step = 1.0 if abs(r - 1) < .13 else (STEP[0] if r < 1 else STEP[1])
                new[j] = np.clip(want * step + (step > 1) * .03, 0, 1)
            else:
                new[j] = lift(cols[j])
        deep = (want if want is not None else lift(base)) * DEEP + INK * (1 - DEEP) * .35
        # fields with smooth edges, the fine strokes gone
        lab_img = np.zeros((res, res), np.int32)
        lab_img[m] = lab_p
        ys, xs = np.nonzero(m)
        y0, y1, x0, x1 = max(0, ys.min() - 6), min(res, ys.max() + 7), max(0, xs.min() - 6), min(res, xs.max() + 7)
        sub_m = m[y0:y1, x0:x1]
        sub_valid = sub_m.copy()
        dk_img = np.zeros((res, res), bool)
        dk_img[m] = dark
        sub_valid &= ~dk_img[y0:y1, x0:x1]
        lab2 = mode_filter(lab_img[y0:y1, x0:x1], len(cols), FIELD * S, sub_valid)
        out[y0:y1, x0:x1][sub_m] = new[lab2[sub_m]]
        # The dark dots are two things. A wide pool is baked shadow (a fold, an armpit, under a strap): it becomes a deep step of the
        # part's own colour, so the part stays one colour from far off. A line that is wide enough to read at range stays ink. Thin
        # strokes fall away (they were opened out) and take their neighbours' colour.
        dsub = (dk_img[y0:y1, x0:x1] & sub_m).astype(F)
        pool = ndimage.grey_opening(dsub, footprint=disc(POOL * S))
        pool = np.clip(ndimage.gaussian_filter(pool, .8 * S) * 1.4, 0, 1) * sub_m
        line = ndimage.grey_opening(dsub, footprint=disc(1.25 * S)) * (pool < .5)
        sub = out[y0:y1, x0:x1]
        sub[sub_m] = (sub * (1 - pool[..., None]) + deep * pool[..., None])[sub_m]
        ink_all[y0:y1, x0:x1] = np.maximum(ink_all[y0:y1, x0:x1], line * sub_m)
    # ink goes on solid with a soft one-dot edge
    ink = np.clip(ndimage.gaussian_filter(ink_all, .55 * S) * 1.5 - .12, 0, 1) * cover * LINE
    out = out * (1 - ink[..., None]) + INK * ink[..., None]
    # soften the stair-steps between fields a touch, inside the pieces only
    w = cover.astype(F)
    sm = ndimage.gaussian_filter(out * w[..., None], (.5 * S, .5 * S, 0)) / np.maximum(ndimage.gaussian_filter(w, .5 * S), 1e-4)[..., None]
    out = np.where(cover[..., None], sm, out)
    # the gaps take the colour of the nearest piece
    idx = ndimage.distance_transform_edt(~cover, return_distances=False, return_indices=True)
    out = out[idx[0], idx[1]]
    img = Image.fromarray(np.clip(out * 255 + .5, 0, 255).astype(np.uint8))
    if res_out and res_out != res:
        img = img.resize((res_out, res_out), Image.LANCZOS)
    # no picture comes out heavier than the one it replaces (tools/artsize.mjs holds each figure to a size): flat fields with clean
    # edges stand a lower quality well
    budget = os.path.getsize(first) * 1.0
    for q in (quality, 84, 80, 76, 72, 68, 64):
        img.save(path, quality=q, method=6)
        if os.path.getsize(path) <= budget:
            break
    log(f'{kind}: {res} px, {len(model.parts)} parts, ink {ink.mean() / max(cover.mean(), 1e-6) * 100:.0f}% of the paint (was {(L[cover] < .12).mean() * 100:.0f}% dark), mean light {(out[cover] @ LUM).mean():.2f} (was {L[cover].mean():.2f}), {os.path.getsize(path) / 1024:.0f} KB')
    return out


def disc(r):
    n = int(np.ceil(r))
    y, x = np.mgrid[-n:n + 1, -n:n + 1]
    return (x * x + y * y) <= r * r + .25


def painted_kinds():
    return sorted(f[:-5] for f in os.listdir(refit.MESH) if f.endswith('.webp') and '.' not in f[:-5])


if __name__ == '__main__':
    kinds = [a for a in sys.argv[1:] if not a.startswith('-')] or painted_kinds()
    for k in kinds:
        clean(k)

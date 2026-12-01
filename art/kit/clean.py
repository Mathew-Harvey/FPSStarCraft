"""Repaints a figure's picture so the figure reads clean and bright at fighting range.

The first paint (art/kit/bake.py) laid pen hatching, stains, scratches and dust over every part and knocked the colour back. Close up
that reads as hand drawn. From seven metres out a screen dot covers three or four of the picture's, so the fine marks turn to speckle,
the many near-black strokes average the whole body down to a dark smudge, and against a shadow the figure is gone.

This pass works from the shipped files alone (art/kit/refit.py), part by part:
  - each part's base tone is taken back to the skin's own colour, which the first paint had dulled (yellow plate had come out khaki),
    and the old paint's light and dark is kept only as a gentle rise and fall of it: stains and dust flatten out;
  - a painted marking of another colour (a chevron, a number, a gold crack) keeps its colour, lightened;
  - a wide pool of baked shadow becomes a deep step of the part's colour, a wide ink line stays solid, and the thin strokes of
    hatching stay at half strength, so the pen work is there up close and does not add up to mud from far off;
  - the gaps between the pieces of the picture are filled with the nearest piece's colour, so the smaller copies of the picture the
    graphics card makes for far-off figures do not pull black in from the gaps.

Run: python -m kit.clean <kind> [...]   (from art/; with no kinds, every painted figure). It starts from the figure's first paint, read
out of the repository's history (see first_paint) and kept as art/out/first/<kind>.webp, so a second run starts from the same picture,
and writes the new picture to assets/mesh/<kind>.webp. Needs numpy, scipy and pillow only. Look at the result with kit.peek.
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
# where the first paint of each figure is kept: the commit on main before the repaint, and any figure baked later by its own commit
FIRST_REV, FIRST_AT = '4855637', {}
# The dials of the repaint. GAIN: how light the new base colour is against the table below. TONE: how much of the old paint's own
# light and dark is kept (0 flat, 1 all of it), within STEP (darkest, lightest). SMOOTH: how far that light and dark is smoothed,
# in dots of a 1024 picture. MARK: how far a dot's colour must be from the base to count as a marking, and LIGHT how many times
# lighter than the base. POOL: how wide a dark patch
# must be to count as a pool of shadow and not a line. DEEP: how dark a pool is (a share of the base colour). LINE and THIN: how
# strong a wide ink line and a thin stroke of hatching are kept.
GAIN, TONE, STEP, SMOOTH, MARK, LIGHT, POOL, DEEP, LINE, THIN = .9, .45, (.76, 1.12), 1.6, .3, 1.6, 3.0, .5, .95, .5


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
    'fab': '#5a6ea8', 'fabT': '#c08a56', 'fabG': '#7c8658', 'fabR': '#d2452f', 'lea': '#8c5a3a', 'leaB': '#8c5a3a', 'leaN': '#8c5a3a',
    'nS': '#aab4c6', 'bS': '#aab4c6', 'pS': '#aab4c6', 'nD': '#5d6680', 'bD': '#5d6680', 'pD': '#5d6680', 'gunm': '#4a4f62', 'gunB': '#4a4f62',
    'rib': '#3a3c4c', 'sole': '#3a3440', 'rubber': '#3a3c4c', 'helm': '#f0ead6', 'helmD': '#5d6680', 'chest': '#ffc21a', 'pY': '#ffc21a', 'nY': '#ffc21a', 'bY': '#ffc21a', 'cY': '#ffc21a',
    'chestO': '#f58a1e', 'nO': '#f58a1e', 'pO': '#f58a1e', 'bO': '#f58a1e', 'helmO': '#f58a1e', 'chestR': '#f0ead6', 'pR': '#d2452f', 'tankT': '#3aa8a0',
    'haz': '#ffc21a', 'hazB': '#ffc21a', 'hazC': '#ffc21a', 'hard': '#ffc21a', 'tank': '#e2502f', 'skinF': '#f0b48a', 'skinD': '#b0734c', 'shield': '#aab4c6', 'drill': '#b4bccb',
    # Veyl
    'vD': '#4a3ac0', 'vDp': '#4a3ac0', 'vI': '#6c58e4', 'vIp': '#6c58e4', 'vL': '#e2dcf4', 'vG': '#f6c850',
    # Gloam
    'gH': '#789a38', 'gHn': '#789a38', 'gHp': '#789a38', 'gD': '#4c6c2a', 'gDn': '#4c6c2a', 'gV': '#d2da9a', 'gB': '#eadfc0', 'gBn': '#eadfc0', 'gBc': '#eadfc0', 'gBp': '#eadfc0',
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


def first_paint(kind, path):
    """A figure's picture as bake.py first painted it. The shipped picture is the repainted one, and repainting that a second time
    would wear it down, so the first paint is read out of the repository's history: the commit named for the figure in FIRST_AT,
    else the last commit before this tool existed. A figure that was in neither (one baked since) is taken as it stands: commit its
    first paint, then name that commit in FIRST_AT before running this on it."""
    import subprocess
    rev = FIRST_AT.get(kind, FIRST_REV)
    r = subprocess.run(['git', 'show', f'{rev}:assets/mesh/{kind}.webp'], cwd=os.path.join(HERE, '..', '..'), capture_output=True)
    return r.stdout if r.returncode == 0 and len(r.stdout) > 1000 else open(path, 'rb').read()


def clean(kind, log=print, res_out=None, quality=88):
    path = os.path.join(refit.MESH, kind + '.webp')
    first = os.path.join(FIRST, kind + '.webp')
    if not os.path.exists(first):
        os.makedirs(FIRST, exist_ok=True)
        open(first, 'wb').write(first_paint(kind, path))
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
        ys, xs = np.nonzero(m)
        y0, y1, x0, x1 = max(0, ys.min() - 6), min(res, ys.max() + 7), max(0, xs.min() - 6), min(res, xs.max() + 7)
        sub_m, px, lp = m[y0:y1, x0:x1], old[y0:y1, x0:x1], L[y0:y1, x0:x1]
        # what is dark: far darker than the part's own paint
        ref = np.percentile(lp[sub_m], 70)
        thr = max(.42 * ref, .05) if ref > .16 else .5 * ref
        dark = (lp < thr) & sub_m
        lit = sub_m & ~dark
        if lit.sum() < 8:
            base, lit = px[sub_m].mean(0), sub_m
        else:
            # the base tone is the biggest of the part's few real colours
            cols, lab = kmeans(px[lit], 3 if n > 400 else 2)
            base = cols[int(np.argmax(np.bincount(lab, minlength=len(cols))))]
        Lb = max(float(base @ LUM), 1e-3)
        want = pal.get(mat, flat.get(mat))
        target = want * GAIN if want is not None else lift(base)
        # The paint's own light and dark is kept as a gentle rise and fall of the new colour (stains and dust flatten out, the big
        # shapes of the brushwork stay), read from the lit dots only so a stroke of ink does not drag its surroundings down.
        w = lit.astype(F)
        ts = ndimage.gaussian_filter(lp / Lb * w, SMOOTH * S) / np.maximum(ndimage.gaussian_filter(w, SMOOTH * S), 1e-3)
        ts = np.where(ndimage.gaussian_filter(w, SMOOTH * S) > .02, ts, 1.0)
        g = np.clip(1 + TONE * (ts - 1), STEP[0], STEP[1])
        new = target[None, None, :] * g[..., None]
        # A marking is paint of another colour than the base (a chevron, a number, a gold crack, a glowing vein). It keeps its own
        # colour, lightened, dot for dot, so thin drawn lines survive.
        hue_off = np.abs(px / np.maximum(lp, 1e-3)[..., None] - base / Lb).max(-1)
        mk = np.clip((hue_off - MARK) / .14, 0, 1) * lit * (lp > 1.3 * thr)
        # so is paint far lighter than the base whatever its colour (the cream warts on a teal cap, a white stencil on dark plate)
        mk = np.maximum(mk, np.clip((lp / Lb - LIGHT) / .35, 0, 1) * lit)
        new = new * (1 - mk[..., None]) + lift(px) * mk[..., None]
        # The dark dots are three things. A wide pool is baked shadow (a fold, an armpit, under a strap): it becomes a deep step of
        # the part's own colour, so the part stays one colour from far off. A line wide enough to read at range stays solid ink. The
        # thin strokes of hatching stay too, but lighter, so up close the pen work is there and from far off it does not add up to mud.
        deep = target * DEEP + INK * (1 - DEEP) * .35
        dsub = dark.astype(F)
        pool = ndimage.grey_opening(dsub, footprint=disc(POOL * S))
        pool = np.clip(ndimage.gaussian_filter(pool, .8 * S) * 1.4, 0, 1) * sub_m
        wide = ndimage.grey_opening(dsub, footprint=disc(1.25 * S)) * (pool < .5)
        thin = dsub * (wide < .5) * (pool < .5)
        new = new * (1 - pool[..., None]) + deep * pool[..., None]
        out[y0:y1, x0:x1][sub_m] = new[sub_m]
        ink_all[y0:y1, x0:x1] = np.maximum(ink_all[y0:y1, x0:x1], np.maximum(wide * LINE, thin * THIN) * sub_m)
    # ink goes on solid with a soft one-dot edge
    ink = np.clip(ndimage.gaussian_filter(ink_all, .4 * S) * 1.25 - .05, 0, 1) * cover
    out = out * (1 - ink[..., None]) + INK * ink[..., None]
    # soften the stair-steps between fields a touch, inside the pieces only
    w = cover.astype(F)
    sm = ndimage.gaussian_filter(out * w[..., None], (.35 * S, .35 * S, 0)) / np.maximum(ndimage.gaussian_filter(w, .35 * S), 1e-4)[..., None]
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
    for q in (quality, 84, 80, 76, 72, 68, 64, 60, 56, 52):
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

# Looks through a folder of video frames (f0000.jpg, f0001.jpg, ...) for big flat near-white or near-black patches: an unlit or
# untextured mesh, a clipped wall, a hole in the world. A patch is a connected run of pixels whose three channels are all above 235
# (or all below 18) and that covers more than `share` (8%) of the picture inside the letterbox bars. White in a frame lit by lightning
# or by the white flash of a cut is left out: flash.json in the folder (written by capture.mjs) holds each frame's flash, 0 to 1.
# Prints the count and the frames it found.
# Run with: python3 tools/intro/blobs.py <folder> [share=0.08]
import sys, os
import numpy as np
from PIL import Image
folder, share = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else .08
import json
try: FLASH = json.load(open(os.path.join(folder, 'flash.json')))
except Exception: FLASH = []
names = sorted(f for f in os.listdir(folder) if f.startswith('f') and f.endswith('.jpg'))
W, H = 320, 180

def biggest(mask):
    """The size of the largest 4-connected patch of a boolean mask, in pixels."""
    seen = np.zeros_like(mask); best = 0; h, w = mask.shape
    for y0, x0 in zip(*np.nonzero(mask)):
        if seen[y0, x0]: continue
        seen[y0, x0] = True; stack = [(y0, x0)]; n = 0
        while stack:
            y, x = stack.pop(); n += 1
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not seen[yy, xx]:
                    seen[yy, xx] = True; stack.append((yy, xx))
        best = max(best, n)
    return best

hits = []
for n in names:
    a = np.asarray(Image.open(os.path.join(folder, n)).convert('RGB').resize((W, H), Image.BILINEAR)).astype(np.int16)
    a = a[int(H * .14):int(H * .86)]                       # inside the letterbox bars
    area = a.shape[0] * a.shape[1]
    fi = int(n[1:5]) if n[1:5].isdigit() else -1; lit = any(0 <= j < len(FLASH) and FLASH[j] > .05 for j in range(fi - 4, fi + 1))   # a bolt's glare outlasts its flash a little
    for kind, m in (('white', (a > 235).all(2)), ('black', (a < 18).all(2))):
        if kind == 'white' and lit: continue
        if m.sum() > area * share:
            b = biggest(m)
            if b > area * share: hits.append(f'{n}:{kind}:{b / area:.3f}')
print(f'{len(hits)} frames with a near-white or near-black patch over {share:.0%} of {len(names)}' + (': ' + ' '.join(hits[:40]) if hits else ''))

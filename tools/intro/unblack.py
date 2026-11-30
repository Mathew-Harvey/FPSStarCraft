# Replaces any black frame in a folder of video frames (f0000.jpg, f0001.jpg, ...) with the frame before it. Software rendering now
# and then hands the screenshot an empty canvas; a whole black frame in the middle of a flight is never a real picture.
# Run with: python3 tools/intro/unblack.py <folder>
import sys, os, shutil
from PIL import Image, ImageStat
folder = sys.argv[1]
names = sorted(f for f in os.listdir(folder) if f.startswith('f') and f.endswith('.jpg'))
prev, fixed = None, 0
for n in names:
    path = os.path.join(folder, n)
    im = Image.open(path).convert('L'); h = im.height
    mid = im.crop((0, int(h * .14), im.width, int(h * .86)))   # inside the letterbox bars
    # an empty canvas: nearly all black, or black behind the page's own overlays (the red edge, the floating words)
    dark = sum(mid.histogram()[:10]) / (mid.width * mid.height)
    if (ImageStat.Stat(mid).mean[0] < 6 or dark > .5) and prev:
        shutil.copyfile(prev, path); fixed += 1
    else:
        prev = path
print(f'{fixed} black frames replaced of {len(names)}')

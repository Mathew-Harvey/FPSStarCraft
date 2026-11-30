# A contact sheet of one map's intro frames: <map>-00.jpg to <map>-39.jpg, eight across, each with its second written on it.
# Run with: python3 tools/intro/sheet.py <folder> <map slug>
import sys, os
from PIL import Image, ImageDraw
folder, slug = sys.argv[1], sys.argv[2]
frames = [os.path.join(folder, f'{slug}-{i:02d}.jpg') for i in range(40)]
frames = [f for f in frames if os.path.exists(f)]
W, H, across = 320, 180, 8
rows = (len(frames) + across - 1) // across
sheet = Image.new('RGB', (W * across + 4 * (across + 1), (H + 4) * rows + 4), (14, 13, 20))
d = ImageDraw.Draw(sheet)
for i, f in enumerate(frames):
    im = Image.open(f).convert('RGB').resize((W, H), Image.LANCZOS)
    x, y = 4 + (i % across) * (W + 4), 4 + (i // across) * (H + 4)
    sheet.paste(im, (x, y))
    d.rectangle([x, y, x + 30, y + 16], fill=(14, 13, 20)); d.text((x + 4, y + 2), f'{i:02d}s', fill=(255, 194, 26))
sheet.save(os.path.join(folder, f'{slug}-sheet.jpg'), quality=86)

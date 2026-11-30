# Tables and contact sheets from a tools/readbench.mjs run.
# Run: python3 tools/readbench-sheet.py <out folder> [before folder]
#   writes <out>/summary.md (worst first) and <out>/sheet-<side>-<light>.jpg: one row a kind, one column a ground, the 30 m frame cropped
#   round the body. With a before folder it also writes <out>/compare-<side>.jpg: before and after side by side for every kind at 30 m in the
#   day on that kind's worst ground (worst in the before run), and the summary gets before/after columns.
import csv, os, statistics, sys
from PIL import Image, ImageDraw

OUT = sys.argv[1]; BEFORE = sys.argv[2] if len(sys.argv) > 2 else None
SIDES = {'i': 'Ironhold', 'v': 'Veyl', 'g': 'Gloam'}
GROUNDS = ['road', 'open', 'rock', 'creep', 'veyl']; LIGHTS = ['day', 'dusk', 'storm']
TARGET = {'day': 18, 'dusk': 18, 'storm': 12}

def load(folder):
    rows = []
    with open(os.path.join(folder, 'frames.csv')) as f:
        for r in csv.DictReader(f):
            for k in ('dist', 'px', 'area', 'bodyL', 'ringL', 'dL', 'dE', 'bodyNoise', 'ringNoise', 'shape', 'headPx', 'skyL', 'dLsky', 'frameL'):
                try: r[k] = float(r[k])
                except (ValueError, KeyError): r[k] = None
            rows.append(r)
    return rows

def by(rows, **kw): return [r for r in rows if all(r[k] == v for k, v in kw.items())]
def med(v): v = [x for x in v if x is not None]; return statistics.median(v) if v else None
def f1(x): return '' if x is None else f'{x:.1f}'

def summary(rows, before=None):
    L = []
    kinds = sorted({(r['side'], r['kind'], r['air']) for r in rows})
    L.append('# Read bench: how each body reads against the ground (first person, 1600x900)\n')
    L.append('dL = |L* body - L* ring|, ring = ground pixels 1 to 3 body heights from the body (no sky). Targets at 30 m: dL >= 18 in day and dusk, >= 12 in storm, on every ground; body noise at 60 m <= ring noise; side medians within 4 of each other.\n')
    # per side: median and worst dL at 30 m, per light
    L.append('## Per side, 30 m: median / worst dL (ground bodies; fliers are measured against the sky, see their own column)\n')
    L.append('| side | light | median dL | worst dL (kind, ground) | frames under target | ' + ('before median | before worst |' if before else '') )
    L.append('|---|---|---|---|---|' + ('---|---|' if before else ''))
    for s in 'ivg':
        for li in LIGHTS:
            rs = [r for r in by(rows, side=s, light=li) if r['dist'] == 30 and r['air'] == '0' and r['dL'] is not None]
            if not rs: continue
            w = min(rs, key=lambda r: r['dL']); under = sum(1 for r in rs if r['dL'] < TARGET[li])
            line = f"| {SIDES[s]} | {li} | {f1(med([r['dL'] for r in rs]))} | {f1(w['dL'])} ({w['kind']}, {w['ground']}) | {under}/{len(rs)} |"
            if before:
                bs = [r for r in by(before, side=s, light=li) if r['dist'] == 30 and r['air'] == '0' and r['dL'] is not None]
                if bs: bw = min(bs, key=lambda r: r['dL']); line += f" {f1(med([r['dL'] for r in bs]))} | {f1(bw['dL'])} ({bw['kind']}, {bw['ground']}) |"
            L.append(line)
    # parity
    L.append('\n## Parity: side medians of dL at 30 m (all grounds), per light\n')
    for li in LIGHTS:
        ms = {s: med([r['dL'] for r in by(rows, side=s, light=li) if r['dist'] == 30 and r['air'] == '0']) for s in 'ivg'}
        ok = [m for m in ms.values() if m is not None]
        L.append(f"- {li}: " + ', '.join(f"{SIDES[s]} {f1(m)}" for s, m in ms.items()) + (f" (spread {max(ok) - min(ok):.1f}, {'within' if max(ok) - min(ok) <= 4 else 'OUTSIDE'} 4)" if ok else ''))
    # noise at 60 m
    L.append('\n## Noise at 60 m: body Laplacian sd against the ring\'s, per side (median over grounds and lights)\n')
    for s in 'ivg':
        rs = [r for r in by(rows, side=s) if r['dist'] == 60 and r['bodyNoise'] is not None and r['bodyNoise'] >= 0 and r['ringNoise'] is not None]
        if rs: L.append(f"- {SIDES[s]}: body {f1(med([r['bodyNoise'] for r in rs]))}, ring {f1(med([r['ringNoise'] for r in rs]))}, frames with body > ring: {sum(1 for r in rs if r['bodyNoise'] > r['ringNoise'])}/{len(rs)}")
    # every kind, worst first by its worst 30 m margin
    L.append('\n## Every kind, worst first (30 m: worst dL margin over grounds and lights; 60 m noise; 30 m shape)\n')
    L.append('| kind | side | worst 30 m dL (light, ground) | margin | med dL day | med dL dusk | med dL storm | 60 m noise body/ring | shape 30 m | px 30 m | head px 30 m |' + (' before worst dL | before margin |' if before else ''))
    L.append('|---|---|---|---|---|---|---|---|---|---|---|' + ('---|---|' if before else ''))
    items = []
    for s, k, air in kinds:
        rs = [r for r in by(rows, kind=k) if r['dist'] == 30 and r['dL'] is not None]
        if not rs: continue
        w = min(rs, key=lambda r: r['dL'] - TARGET[r['light']]); margin = w['dL'] - TARGET[w['light']]
        n60 = [r for r in by(rows, kind=k) if r['dist'] == 60 and r['bodyNoise'] is not None and r['bodyNoise'] >= 0]
        sh = med([r['shape'] for r in rs if r['light'] == 'day']); px = med([r['px'] for r in rs]); hp = med([r['headPx'] for r in rs])
        line = f"| {k}{' (flier)' if air == '1' else ''} | {SIDES[s]} | {f1(w['dL'])} ({w['light']}, {w['ground']}) | {margin:+.1f} | " + ' | '.join(f1(med([r['dL'] for r in rs if r['light'] == li])) for li in LIGHTS) + f" | {f1(med([r['bodyNoise'] for r in n60]))}/{f1(med([r['ringNoise'] for r in n60]))} | {f1(sh)} | {f1(px)} | {f1(hp)} |"
        if before:
            bs = [r for r in by(before, kind=k) if r['dist'] == 30 and r['dL'] is not None]
            if bs: bw = min(bs, key=lambda r: r['dL'] - TARGET[r['light']]); line += f" {f1(bw['dL'])} ({bw['light']}, {bw['ground']}) | {bw['dL'] - TARGET[bw['light']]:+.1f} |"
        items.append((margin, line))
    for _, line in sorted(items): L.append(line)
    return '\n'.join(L) + '\n'

def crop(folder, k, gr, li, d=30, w=300, h=220):
    p = os.path.join(folder, 'frames', f'{k}-{gr}-{li}-{d}.jpg')
    if not os.path.exists(p): return None
    im = Image.open(p); W, H = im.size
    return im.crop((W // 2 - w // 2, H // 2 - h // 2, W // 2 + w // 2, H // 2 + h // 2))

def sheets(rows):
    for s in 'ivg':
        kinds = sorted({r['kind'] for r in by(rows, side=s)})
        if not kinds: continue
        for li in LIGHTS:
            cw, ch, lab = 300, 220, 130
            im = Image.new('RGB', (lab + cw * len(GROUNDS), 24 + ch * len(kinds)), (20, 20, 24)); dr = ImageDraw.Draw(im)
            for j, gr in enumerate(GROUNDS): dr.text((lab + j * cw + 6, 6), gr, fill=(230, 230, 230))
            for i, k in enumerate(kinds):
                dr.text((6, 24 + i * ch + 6), k, fill=(230, 230, 230))
                for j, gr in enumerate(GROUNDS):
                    c = crop(OUT, k, gr, li)
                    if c: im.paste(c, (lab + j * cw, 24 + i * ch))
                    r = [x for x in by(rows, kind=k, ground=gr, light=li) if x['dist'] == 30]
                    if r and r[0]['dL'] is not None: dr.text((lab + j * cw + 6, 24 + i * ch + ch - 16), f"dL {r[0]['dL']:.0f}", fill=(255, 255, 80) if r[0]['dL'] >= TARGET[li] else (255, 90, 90))
            im.save(os.path.join(OUT, f'sheet-{SIDES[s].lower()}-{li}.jpg'), quality=82)

def compare(rows, before):
    for s in 'ivg':
        kinds = sorted({r['kind'] for r in by(before, side=s)})
        if not kinds: continue
        cw, ch, lab, cols = 300, 220, 150, 2
        per = 2; n = len(kinds); rws = (n + per - 1) // per
        im = Image.new('RGB', (per * (lab + cw * cols), 24 + ch * rws), (20, 20, 24)); dr = ImageDraw.Draw(im)
        for i, k in enumerate(kinds):
            bs = [r for r in by(before, kind=k, light='day') if r['dist'] == 30 and r['dL'] is not None]
            if not bs: continue
            gr = min(bs, key=lambda r: r['dL'])['ground']; x0 = (i % per) * (lab + cw * cols); y0 = 24 + (i // per) * ch
            dr.text((x0 + 6, y0 + 6), f'{k}\n{gr}', fill=(230, 230, 230))
            for j, (fo, rs) in enumerate([(BEFORE, before), (OUT, rows)]):
                c = crop(fo, k, gr, 'day')
                if c: im.paste(c, (x0 + lab + j * cw, y0))
                r = [x for x in by(rs, kind=k, ground=gr, light='day') if x['dist'] == 30]
                if r and r[0]['dL'] is not None: dr.text((x0 + lab + j * cw + 6, y0 + ch - 16), f"{'before' if j == 0 else 'after'} dL {r[0]['dL']:.0f}", fill=(255, 255, 80))
        im.save(os.path.join(OUT, f'compare-{SIDES[s].lower()}.jpg'), quality=82)

rows = load(OUT); before = load(BEFORE) if BEFORE else None
open(os.path.join(OUT, 'summary.md'), 'w').write(summary(rows, before))
sheets(rows)
if before: compare(rows, before)
print('wrote', OUT)

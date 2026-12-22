"""Cuts the later worlds' character sheets in art/gen/ into public/assets/creatures/<key>.png (256 x 256, transparent).

  <element>_sheet.png   ten creatures, 2 rows of 5   -> <element>_1..10
  <mix>_stages.png      four growth stages in a row  -> <mix>_s1..s4
Sheets are painted on magenta (or already see-through). White creatures survive this, which a white key would eat.
Run: python tools/cut-world-art.py ice_sheet slush_stages ...   (no names: every sheet listed below)
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _cutlib import components  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEN = os.path.join(ROOT, 'art', 'gen')
OUT = os.path.join(ROOT, 'public', 'assets', 'creatures')
SIZE = 256
SHEETS = ['ice_sheet', 'slush_stages', 'yeti_stages', 'aurora_stages']


def matte(im):
    a = np.asarray(im.convert('RGBA')).astype(float)
    if a[..., 3].min() < 20:
        return im.convert('RGBA')
    # Magenta: red AND blue stand above green. Only near the background, so rosy cheeks stay solid.
    spill = np.clip(np.minimum(a[..., 0], a[..., 2]) - a[..., 1], 0, 255)
    back = Image.fromarray(((spill > 150) * 255).astype('uint8'), 'L').filter(ImageFilter.MaxFilter(7))
    spill = np.where(np.asarray(back) > 0, spill, 0)
    alpha = np.clip(1 - spill / 225, 0, 1)
    alpha[alpha < 0.15] = 0
    for c in (0, 2):
        a[..., c] -= spill
    rgb = np.clip(a[..., :3] / np.maximum(alpha, 0.15)[..., None], 0, 255)
    return Image.fromarray(np.dstack([rgb, alpha * 255]).round().astype('uint8'), 'RGBA')


def square(piece):
    k = (SIZE - 8) / max(piece.size)
    piece = piece.resize((max(1, round(piece.width * k)), max(1, round(piece.height * k))), Image.LANCZOS)
    out = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    out.paste(piece, ((SIZE - piece.width) // 2, (SIZE - piece.height) // 2))
    return out


def cut(sheet):
    name, kind = sheet.rsplit('_', 1)
    grid = [[f'{name}_{r * 5 + c + 1}' for c in range(5)] for r in range(2)] if kind == 'sheet' else [[f'{name}_s{i}' for i in range(1, 5)]]
    im = matte(Image.open(os.path.join(GEN, f'{sheet}.png')))
    alpha = np.asarray(im.getchannel('A'))
    labels, found = components(alpha, min_area=12)
    # The biggest pieces are the bodies; loose bits (snowflakes, a tail tip) go with the nearest body.
    want = sum(len(row) for row in grid)
    bodies = sorted(found, key=lambda f: -f[1])[:want]
    rows = len(grid)
    bodies.sort(key=lambda f: (int(f[3][1] // (im.height / rows)), f[3][0]))
    names = [n for row in grid for n in row]

    def gap(box, x, y):
        return max(box[0] - x, 0, x - box[2]) ** 2 + max(box[1] - y, 0, y - box[3]) ** 2

    parts = {n: [b[0]] for n, b in zip(names, bodies)}
    taken = {b[0] for b in bodies}
    for lab, _, _, (cx, cy) in found:
        if lab not in taken:
            i = min(range(want), key=lambda k: gap(bodies[k][2], cx, cy))
            parts[names[i]].append(lab)
    for n in names:
        mask = Image.fromarray((np.isin(labels, parts[n]) * 255).astype('uint8'), 'L').filter(ImageFilter.MaxFilter(3))
        piece = im.copy()
        piece.putalpha(Image.fromarray(np.minimum(alpha, np.asarray(mask))))
        path = os.path.join(OUT, f'{n}.png')
        square(piece.crop(mask.getbbox())).save(path, optimize=True)
        print(n, os.path.getsize(path) // 1024, 'KB')


if __name__ == '__main__':
    for s in sys.argv[1:] or SHEETS:
        cut(s)

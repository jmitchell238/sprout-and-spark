"""Cuts the mix-creature stage sheets (art/gen/<hybrid>_stages.png: 4 growth stages in one row on white)
into public/assets/creatures/<hybrid>_s1..s4.png (256 x 256, transparent).

These sheets come back flat on white, so the white touching the border is keyed out (tools/_cutlib.key_white).
The four creatures are found by empty columns between them; if a stage is split in pieces, the closest
pieces are merged until four groups are left.
"""
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from _cutlib import key_white  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEN = os.path.join(ROOT, 'art', 'gen')
OUT = os.path.join(ROOT, 'public', 'assets', 'creatures')
SIZE = 256
HYBRIDS = ['steam', 'lava', 'lightning', 'mud', 'rain_cloud', 'dust_bunny']


def groups(alpha, n=4):
    occ = (alpha > 40).any(axis=0)
    runs, start = [], None
    for x, o in enumerate(list(occ) + [False]):
        if o and start is None:
            start = x
        if not o and start is not None:
            runs.append([start, x])
            start = None
    runs = [r for r in runs if r[1] - r[0] > 6]
    while len(runs) > n:
        gaps = [runs[i + 1][0] - runs[i][1] for i in range(len(runs) - 1)]
        i = int(np.argmin(gaps))
        runs[i] = [runs[i][0], runs[i + 1][1]]
        del runs[i + 1]
    # Touching creatures (glows overlap): split the widest group at its thinnest column.
    col = (alpha > 40).sum(axis=0)
    while 0 < len(runs) < n:
        i = max(range(len(runs)), key=lambda k: runs[k][1] - runs[k][0])
        x0, x1 = runs[i]
        a, b = x0 + (x1 - x0) // 5, x1 - (x1 - x0) // 5
        cut_x = a + int(np.argmin(col[a:b]))
        runs[i:i + 1] = [[x0, cut_x], [cut_x, x1]]
    return runs


def cut(name):
    im = key_white(Image.open(os.path.join(GEN, f'{name}_stages.png')).convert('RGB'))
    alpha = np.asarray(im.getchannel('A'))
    runs = groups(alpha)
    if len(runs) != 4:
        print('WARN', name, 'found', len(runs), 'groups')
    for i, (x0, x1) in enumerate(runs[:4], start=1):
        piece = im.crop((x0, 0, x1, im.height))
        bbox = piece.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
        piece = piece.crop(bbox)
        scale = (SIZE - 8) / max(piece.size)
        piece = piece.resize((max(1, round(piece.width * scale)), max(1, round(piece.height * scale))), Image.LANCZOS)
        square = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
        square.paste(piece, ((SIZE - piece.width) // 2, (SIZE - piece.height) // 2), piece)
        path = os.path.join(OUT, f'{name}_s{i}.png')
        square.save(path, optimize=True)
        print(f'{name}_s{i}', os.path.getsize(path) // 1024, 'KB')


if __name__ == '__main__':
    for h in HYBRIDS:
        cut(h)

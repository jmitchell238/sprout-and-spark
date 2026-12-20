"""Cuts the generated sheets in art/gen/ into public/assets/creatures/<id>.png (256 x 256, transparent).

The image tool hands these sheets back ALREADY cut out (real RGBA, soft glow halos), so the picture's own
alpha is the matte (Leafguard's load_matte idea): faint halo is dropped, the body edge is shrunk 1 px and
feathered. Each piece goes to the grid cell its centre falls in, so a flame or tail over a line is kept.
Run: python tools/cut-creature-art.py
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
# Alpha below this is glow halo, not body.
CUT = 150

LEVELS = [[1, 2, 3, 4, 5], [6, 7, 8, 9, 10]]
SHEETS = {
    'fire_sheet.png': [[f'fire_{n}' for n in row] for row in LEVELS],
    'water_sheet.png': [[f'water_{n}' for n in row] for row in LEVELS],
    'earth_sheet.png': [[f'earth_{n}' for n in row] for row in LEVELS],
    'air_sheet.png': [[f'air_{n}' for n in row] for row in LEVELS],
    'hybrids_sheet.png': [['steam', 'lava', 'lightning'], ['mud', 'rain_cloud', 'dust_bunny']],
    'props_sheet.png': [['egg', 'egg_lucky', 'sword']],
    'ui_sheet.png': [['book', 'map']],
}


def matte(im):
    a = np.asarray(im).copy()
    hard = np.where(a[..., 3] >= CUT, 255, 0).astype('uint8')
    alpha = Image.fromarray(hard, 'L').filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
    a[..., 3] = np.asarray(alpha)
    return Image.fromarray(a, 'RGBA')


def cut(sheet_name, grid):
    im = matte(Image.open(os.path.join(GEN, sheet_name)).convert('RGBA'))
    rows, cols = len(grid), len(grid[0])
    cw, ch = im.width / cols, im.height / rows
    alpha = np.asarray(im.getchannel('A'))
    labels, found = components(alpha, min_area=60)
    for r, row in enumerate(grid):
        for c, name in enumerate(row):
            keep = [lab for lab, _, _, (cx, cy) in found if int(cx // cw) == c and int(cy // ch) == r]
            mask = np.isin(labels, keep)
            if not mask.any():
                print('EMPTY', name)
                continue
            # Grow the mask a little so the feathered edge is not clipped, then cut that out.
            m = Image.fromarray((mask * 255).astype('uint8'), 'L').filter(ImageFilter.MaxFilter(5))
            piece = im.copy()
            piece.putalpha(Image.fromarray(np.minimum(alpha, np.asarray(m)), 'L'))
            piece = piece.crop(m.getbbox())
            scale = (SIZE - 8) / max(piece.size)
            piece = piece.resize((max(1, round(piece.width * scale)), max(1, round(piece.height * scale))), Image.LANCZOS)
            square = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
            square.paste(piece, ((SIZE - piece.width) // 2, (SIZE - piece.height) // 2), piece)
            path = os.path.join(OUT, f'{name}.png')
            square.save(path, optimize=True)
            print(name, os.path.getsize(path) // 1024, 'KB')


def main():
    os.makedirs(OUT, exist_ok=True)
    for sheet, grid in SHEETS.items():
        cut(sheet, grid)


if __name__ == '__main__':
    main()

"""Repairs what the white key gets wrong in the cut pictures (run it after cut-stage-art.py or cut-ui-art.py).

  HOLES: white the key could not reach because the picture encloses it (between legs, a shop window) becomes see-through.
         Each entry is a point inside the hole and how white a pixel must be to belong to it.
  SOLID: white parts of a character that the key ate from the edge (Steamy's face) are filled again: ovals
         (centre x, y, half width, half height) where the painting is kept as it was.
Safe to run twice: a repaired hole is already clear, and a filled part is already solid.
"""
import importlib
import os
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _cutlib import key_white  # noqa: E402

_stage = importlib.import_module('cut-stage-art')
groups, SIZE = _stage.groups, _stage.SIZE

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'public', 'assets')
HOLES = {
    'creatures/lava_s4.png': ([(95, 140)], 190),
    'creatures/mud_s2.png': ([(128, 230)], 200),
    'creatures/mud_s3.png': ([(130, 205)], 200),
    'creatures/mud_s4.png': ([(128, 210)], 200),
    'creatures/dust_bunny_s3.png': ([(97, 215), (161, 212)], 232),
    'creatures/lightning_s3.png': ([(168, 214), (134, 220)], 226),
    'creatures/lightning_s4.png': ([(110, 215), (154, 212)], 226),
    'ui/stall.png': ([(180, 140)], 215),
}
SOLID = {'creatures/steam_s1.png': [(141, 113, 55, 47)]}


def flood(ok, seeds):
    out = np.zeros_like(ok)
    todo = list(seeds)
    while todo:
        y, x = todo.pop()
        if 0 <= y < ok.shape[0] and 0 <= x < ok.shape[1] and ok[y, x] and not out[y, x]:
            out[y, x] = True
            todo += [(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)]
    return out


def nearest(ok, x, y, reach=14):
    ys, xs = np.nonzero(ok[max(0, y - reach):y + reach, max(0, x - reach):x + reach])
    if not len(ys):
        return None
    ys, xs = ys + max(0, y - reach), xs + max(0, x - reach)
    i = int(np.argmin((ys - y) ** 2 + (xs - x) ** 2))
    return int(ys[i]), int(xs[i])


def open_holes(im, points, white):
    a = np.asarray(im).astype(int)
    ok = (a[..., 3] > 128) & (a[..., :3].min(axis=2) > white)
    seeds = [p for p in (nearest(ok, x, y) for x, y in points) if p]
    hole = flood(ok, seeds)
    if hole.sum() < 60:
        return im, 0
    keep = Image.fromarray(np.where(hole, 0, 255).astype('uint8'), 'L').filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = im.copy()
    out.putalpha(Image.fromarray(np.minimum(np.asarray(im.getchannel('A')), np.asarray(keep))))
    return out, int(hole.sum())


def fill_solid(name, ovals):
    """Cut the stage again, but keep the painting's own pixels inside the ovals (given in the 256 px picture)."""
    kind, stage = os.path.basename(name)[:-4].rsplit('_s', 1)
    src = Image.open(os.path.join(ROOT, 'art', 'gen', f'{kind}_stages.png')).convert('RGB')
    keyed = key_white(src)
    x0, x1 = groups(np.asarray(keyed.getchannel('A')))[int(stage) - 1]
    alpha = keyed.getchannel('A').crop((x0, 0, x1, src.height))
    left, top, right, bottom = alpha.point(lambda v: 255 if v > 40 else 0).getbbox()
    alpha = alpha.crop((left, top, right, bottom))
    paint = src.crop((x0 + left, top, x0 + right, bottom))
    scale = (SIZE - 8) / max(paint.size)
    w, h = round(paint.width * scale), round(paint.height * scale)
    dx, dy = (SIZE - w) // 2, (SIZE - h) // 2
    mask = Image.new('L', paint.size, 0)
    for x, y, rx, ry in ovals:
        ImageDraw.Draw(mask).ellipse([(x - rx - dx) / scale, (y - ry - dy) / scale, (x + rx - dx) / scale, (y + ry - dy) / scale], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.5))
    piece = paint.convert('RGBA')
    piece.putalpha(ImageChops.lighter(alpha, mask))
    square = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    square.paste(piece.resize((w, h), Image.LANCZOS), (dx, dy))
    return square


if __name__ == '__main__':
    for name, (points, white) in HOLES.items():
        path = os.path.join(ASSETS, name)
        im, n = open_holes(Image.open(path).convert('RGBA'), points, white)
        if n:
            im.save(path, optimize=True)
        print(name, n, 'pixels opened')
    for name, ovals in SOLID.items():
        path = os.path.join(ASSETS, name)
        fill_solid(name, ovals).save(path, optimize=True)
        print(name, 'filled')

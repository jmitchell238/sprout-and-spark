"""Cuts the painted UI sheets in art/gen/ into public/assets/ui/*.png (transparent).

The sheets come back flat on white. White touching the border is keyed out; for the frame and the gold ring
the enclosed white middle is flooded out too (seeded at the piece centre).
  ui_frame.png  -> frame.png  (square wooden tray, used as a nine-slice)
  ui_props2.png -> tile.png, button.png, nest.png, ring.png  (one row of four)
  ui_bars.png   -> ribbon.png, shelf.png  (two rows)
  ui_fight.png  -> stand.png, stand_enemy.png, banner.png  (one row of three)
  bg_fight.png  -> bg/fight.jpg
  ui_shop.png   -> pot.png, stall.png  (one row of two)
  ui_swords.png -> swords.png
  ui_fast.png   -> fast.png  (one row of two: the golden one on the right is used)
  ui_crown.png  -> crown.png
  ui_gift.png   -> gift.png  (painted on magenta, not white)
  bg_board_snow.png, bg_fight_snow.png, bg_map_snow.png -> bg/*_snow.jpg  (Snowy Peaks)
  ui_tile_snow.png -> tile_snow.png  (Snowy Peaks board cell, painted on magenta; same size as tile.png)
Run: python tools/cut-ui-art.py  (everything), or with `fight` for only the swords and the fast-forward button, or with
`crown` for only the crown, or `gift` for only the daily gift,
or `snow`, `crystal`, `moon`, `dino`, `star`, `robot` or `candy` for only that world's backgrounds and tile.
"""
import os
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _cutlib import key_green, key_magenta  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEN = os.path.join(ROOT, 'art', 'gen')
OUT = os.path.join(ROOT, 'public', 'assets', 'ui')


def white_mask(a):
    return (a.min(axis=2) > 226) | ((a.min(axis=2) > 205) & (a.max(axis=2) - a.min(axis=2) < 20))


def flood(near, seeds):
    h, w = near.shape
    bg = np.zeros_like(near)
    q = deque(seeds)
    while q:
        y, x = q.popleft()
        if 0 <= y < h and 0 <= x < w and near[y, x] and not bg[y, x]:
            bg[y, x] = True
            q.extend([(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)])
    return bg


def key(im, centres=()):
    a = np.asarray(im.convert('RGB')).astype(int)
    near = white_mask(a)
    h, w = near.shape
    seeds = [(0, x) for x in range(w)] + [(h - 1, x) for x in range(w)] + [(y, 0) for y in range(h)] + [(y, w - 1) for y in range(h)]
    seeds += [(int(cy), int(cx)) for cx, cy in centres]
    bg = flood(near, seeds)
    alpha = Image.fromarray(np.where(bg, 0, 255).astype('uint8'), 'L').filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.0))
    out = im.convert('RGBA')
    out.putalpha(alpha)
    return out


def runs(occ, min_len=8):
    out, s = [], None
    for i, o in enumerate(list(occ) + [False]):
        if o and s is None:
            s = i
        if not o and s is not None:
            if i - s > min_len:
                out.append((s, i))
            s = None
    return out


def trim(im):
    return im.crop(im.getchannel('A').point(lambda v: 255 if v > 30 else 0).getbbox())


def save(im, name, max_side):
    k = min(1.0, max_side / max(im.size))
    if k < 1:
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    path = os.path.join(OUT, name)
    im.save(path, optimize=True)
    print(name, im.size, os.path.getsize(path) // 1024, 'KB')


def flat(name):
    im = Image.open(os.path.join(GEN, name)).convert('RGBA')
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
    bg.alpha_composite(im)
    return bg.convert('RGB')


def fight_buttons():
    save(trim(key(flat('ui_swords.png'))), 'swords.png', 384)
    fast = flat('ui_fast.png')
    cols = runs((np.asarray(key(fast).getchannel('A')) > 30).any(axis=0))
    if len(cols) != 2:
        print('WARN fast columns', cols)
    x0, x1 = cols[-1]
    save(trim(key(fast.crop((x0 - 4, 0, x1 + 4, fast.height)))), 'fast.png', 384)


def crown():
    save(trim(key(flat('ui_crown.png'))), 'crown.png', 320)


def gift():
    """Magenta is keyed by how much red AND blue stand above green; the same amount is taken out of the edge colors."""
    a = np.asarray(flat('ui_gift.png')).astype(float)
    spill = np.clip(np.minimum(a[..., 0], a[..., 2]) - a[..., 1], 0, 255)
    alpha = np.clip(1 - spill / 200, 0, 1)
    alpha[alpha < 0.12] = 0
    for c in (0, 2):
        a[..., c] -= spill
    rgb = np.clip(a / np.maximum(alpha, 0.12)[..., None], 0, 255)
    out = np.dstack([rgb, alpha * 255]).round().astype('uint8')
    save(trim(Image.fromarray(out, 'RGBA')), 'gift.png', 384)


def background(source, name):
    path = os.path.join(ROOT, 'public', 'assets', 'bg', name)
    Image.open(os.path.join(GEN, source)).convert('RGB').resize((1600, 900), Image.LANCZOS).save(path, quality=82)
    print('bg/' + name, 'written')


def world(tag, matte):
    for name in ('board', 'fight', 'map'):
        background(f'bg_{name}_{tag}.png', f'{name}_{tag}.jpg')
    # The same height as tile.png, and its width to within a pixel or two, so it sits in a cell the same way.
    piece = trim(matte(Image.open(os.path.join(GEN, f'ui_tile_{tag}.png'))))
    size = Image.open(os.path.join(OUT, 'tile.png')).size
    piece.resize(size, Image.LANCZOS).save(os.path.join(OUT, f'tile_{tag}.png'), optimize=True)
    print(f'tile_{tag}.png', size)


def main():
    os.makedirs(OUT, exist_ok=True)
    if 'gift' in sys.argv[1:]:
        gift()
        return
    if 'snow' in sys.argv[1:]:
        world('snow', key_magenta)
        return
    for tag in ('crystal', 'star', 'candy', 'saturn', 'mars', 'sun'):
        if tag in sys.argv[1:]:
            world(tag, key_green)
            return
    for tag in ('moon', 'dino', 'robot', 'space'):
        if tag in sys.argv[1:]:
            world(tag, key_magenta)
            return
    if 'crown' in sys.argv[1:]:
        crown()
        return
    fight_buttons()
    if 'fight' in sys.argv[1:]:
        return
    crown()
    gift()
    frame = Image.open(os.path.join(GEN, 'ui_frame.png'))
    save(trim(key(frame, [(frame.width / 2, frame.height / 2)])), 'frame.png', 512)

    props = Image.open(os.path.join(GEN, 'ui_props2.png'))
    first = np.asarray(key(props).getchannel('A'))
    cols = runs((first > 30).any(axis=0))
    names = ['tile.png', 'button.png', 'nest.png', 'ring.png']
    if len(cols) != 4:
        print('WARN props columns', cols)
    for (x0, x1), name in zip(cols, names):
        piece = props.crop((x0 - 4, 0, x1 + 4, props.height))
        centre = [(piece.width / 2, piece.height / 2)] if name == 'ring.png' else []
        save(trim(key(piece, centre)), name, 384)

    bars = Image.open(os.path.join(GEN, 'ui_bars.png'))
    alpha = np.asarray(key(bars).getchannel('A'))
    rows = runs((alpha > 30).any(axis=1))
    if len(rows) != 2:
        print('WARN bar rows', rows)
    for (y0, y1), name in zip(rows, ['ribbon.png', 'shelf.png']):
        save(trim(key(bars.crop((0, y0 - 4, bars.width, y1 + 4)))), name, 1600)

    background('bg_board2.png', 'board.jpg')
    world('snow', key_magenta)

    fight = Image.open(os.path.join(GEN, 'ui_fight.png'))
    cols = runs((np.asarray(key(fight).getchannel('A')) > 30).any(axis=0))
    if len(cols) != 3:
        print('WARN fight columns', cols)
    for (x0, x1), name, side in zip(cols, ['stand.png', 'stand_enemy.png', 'banner.png'], [384, 384, 1200]):
        save(trim(key(fight.crop((x0 - 4, 0, x1 + 4, fight.height)))), name, side)
    Image.open(os.path.join(GEN, 'bg_fight.png')).convert('RGB').resize((1600, 900), Image.LANCZOS).save(os.path.join(ROOT, 'public', 'assets', 'bg', 'fight.jpg'), quality=82)
    print('bg/fight.jpg written')

    shop = Image.open(os.path.join(GEN, 'ui_shop.png'))
    cols = runs((np.asarray(key(shop).getchannel('A')) > 30).any(axis=0))
    if len(cols) != 2:
        print('WARN shop columns', cols)
    for (x0, x1), name in zip(cols, ['pot.png', 'stall.png']):
        save(trim(key(shop.crop((x0 - 4, 0, x1 + 4, shop.height)))), name, 384)


if __name__ == '__main__':
    main()

"""Cuts the secret giant monsters (art/gen/thumpadon*.png, one creature each) into
public/assets/creatures/<id>.png (512 x 512, transparent, trimmed, centred, feet near the bottom).

Pictures that came back flat on white get the white touching the border keyed out (tools/_cutlib.key_white),
plus the listed pockets of background that the creature closes in (between legs, inside leaves). Seeds are
points in the source picture; other enclosed white (belly highlights) stays solid. Speck boxes are areas
with no white creature parts (trees, leaves), where every small white gap is background.

Frostadon (art/gen/icegiant.png) is painted on magenta, which is keyed out (a white key would eat his snow).

Storm and Mist already carry a real cut-out, so their own matte is kept (tools/_cutlib.load_matte):
flattening and re-keying them would eat Mist's pale smoke.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, os.path.dirname(__file__))
from _cutlib import components, key_green, key_magenta, key_white, load_flat, load_matte  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEN = os.path.join(ROOT, 'art', 'gen')
OUT = os.path.join(ROOT, 'public', 'assets', 'creatures')
SIZE = 512
MARGIN = 8

# id -> (source name, white threshold, or None to keep the source's own matte, or MAGENTA or GREEN, pocket seeds (x, y),
# speck boxes (x0, y0, x1, y1))
MAGENTA = 'magenta'
GREEN = 'green'
SECRETS = {
    'thumpadon': ('thumpadon_v5', 236, [(875, 890)], [(60, 830, 960, 940)]),
    'thumpadon_tidal': ('thumpadon_tidal', 240, [(576, 813)], []),
    'thumpadon_storm': ('thumpadon_storm', None, [], []),
    'thumpadon_grove': ('thumpadon_grove', 236, [(616, 837), (476, 221), (275, 593)], [(480, 20, 960, 235), (230, 850, 940, 990)]),
    'thumpadon_mist': ('thumpadon_mist', None, [], []),
    'thumpadon_frost': ('icegiant', MAGENTA, [], []),
    'thumpadon_crystal': ('crystalgiant', GREEN, [], []),
    'thumpadon_moon': ('moongiant', MAGENTA, [], []),
    'thumpadon_dino': ('dinogiant', MAGENTA, [], []),
    'thumpadon_star': ('stargiant', GREEN, [], []),
    'thumpadon_robot': ('robogiant', MAGENTA, [], []),
    'thumpadon_candy': ('candygiant', GREEN, [], []),
    'thumpadon_space': ('spacegiant', MAGENTA, [], []),
    'thumpadon_sun': ('sungiant', GREEN, [], []),
    'thumpadon_mars': ('marsgiant', GREEN, [], []),
    'thumpadon_saturn': ('saturngiant', GREEN, [], []),
    'thumpadon_prism': ('thumpadon_prism', 240, [(622, 886), (376, 777), (445, 703)], [(280, 810, 420, 850)]),
}


def clear_pockets(im, flat, seeds, boxes):
    """Make the enclosed near-white piece under each seed (and small gaps in the speck boxes) transparent, with the same feathered edge as key_white."""
    if not seeds and not boxes:
        return im
    near_white = np.asarray(flat).astype(int).min(axis=2) > 240
    labels, _ = components(np.where(near_white, 255, 0), min_area=1)
    wanted = []
    for x, y in seeds:
        if not labels[y, x]:
            print('WARN no white at seed', (x, y))
            continue
        wanted.append(labels[y, x])
    clear = np.isin(labels, wanted)
    speck = np.asarray(flat).astype(int).min(axis=2) > 200
    for x0, y0, x1, y1 in boxes:
        clear[y0:y1, x0:x1] |= speck[y0:y1, x0:x1]
    keep = Image.fromarray(np.where(clear, 0, 255).astype('uint8'), 'L')
    keep = keep.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.0))
    alpha = np.minimum(np.asarray(im.getchannel('A')), np.asarray(keep))
    im.putalpha(Image.fromarray(alpha, 'L'))
    return im


def cut(key, source, white, seeds, boxes):
    path = os.path.join(GEN, f'{source}.png')
    if white == MAGENTA:
        im = key_magenta(Image.open(path))
    elif white == GREEN:
        im = key_green(Image.open(path))
    elif white is None:
        im = load_matte(path)
    else:
        flat = load_flat(path)
        im = clear_pockets(key_white(flat, white), flat, seeds, boxes)
    piece = im.crop(im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
    scale = (SIZE - 2 * MARGIN) / max(piece.size)
    piece = piece.resize((max(1, round(piece.width * scale)), max(1, round(piece.height * scale))), Image.LANCZOS)
    square = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    square.paste(piece, ((SIZE - piece.width) // 2, SIZE - MARGIN - piece.height))
    out = os.path.join(OUT, f'{key}.png')
    square.save(out, optimize=True)
    print(key, piece.size, os.path.getsize(out) // 1024, 'KB')


if __name__ == '__main__':
    # Ids after the script name cut only those.
    for key in sys.argv[1:] or SECRETS:
        cut(key, *SECRETS[key])

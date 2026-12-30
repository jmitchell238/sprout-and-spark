"""Cuts a secret monster's action sheet (art/gen/<id>_anim.png, 4 columns x 3 rows: idle, stomp, roar, facing right) into
an atlas: public/assets/anim/<id>.png + .json (Phaser JSON hash, meta.origin = the feet point) and <id>_anchors.json
(where the blast leaves the mouth in every frame, the release frames and the standing body height).
Ported from Leafguard's sprite-sheet cutter.

  1. The picture's own alpha is used when it has one, so pale bellies and smoke get no holes; otherwise white is keyed.
  2. The biggest piece in each grid cell is the monster. Only pieces touching it are kept: the game draws its own blast.
  3. Feet are pinned, never the tail: the two soles in the idle row are the reference, and every frame is placed so that
     the soles it has on the ground land on theirs (a raised foot is ignored).
  4. Every frame shares one canvas with the feet point at the same place; the page is at most 2048 x 2048.
  5. A blast painted onto the sheet is taken off again (see PAINTED_BLASTS); art/gen itself is never edited.
Run: python tools/cut-secret-sheet.py <id> | all
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _cutlib import components, key_white, load_flat, load_matte  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEN = os.path.join(ROOT, 'art', 'gen')
OUT = os.path.join(ROOT, 'public', 'assets', 'anim')
IDS = ['thumpadon', 'thumpadon_tidal', 'thumpadon_storm', 'thumpadon_grove', 'thumpadon_mist', 'thumpadon_prism', 'thumpadon_frost', 'thumpadon_crystal', 'thumpadon_moon', 'thumpadon_dino', 'thumpadon_star', 'thumpadon_robot', 'thumpadon_candy', 'thumpadon_space', 'thumpadon_sun', 'thumpadon_mars', 'thumpadon_saturn']
# Sheets whose file in art/gen is not named <id>_anim.png.
SOURCES = {'thumpadon_frost': 'icegiant_anim', 'thumpadon_crystal': 'crystalgiant_anim', 'thumpadon_moon': 'moongiant_anim', 'thumpadon_dino': 'dinogiant_anim', 'thumpadon_star': 'stargiant_anim', 'thumpadon_robot': 'robogiant_anim', 'thumpadon_candy': 'candygiant_anim', 'thumpadon_space': 'spacegiant_anim', 'thumpadon_sun': 'sungiant_anim', 'thumpadon_mars': 'marsgiant_anim', 'thumpadon_saturn': 'saturngiant_anim'}


def source(monster):
    return os.path.join(GEN, f"{SOURCES.get(monster, monster + '_anim')}.png")
ACTIONS = ['idle', 'stomp', 'roar']
RELEASE = {'idle': None, 'stomp': 2, 'roar': 2}
COLS = 4
MAX_PAGE = 2048
MARGIN = 6
# A piece within this many source pixels of the body counts as touching it.
ATTACH_PX = 2
# Soles are looked for in this lowest part of the body; narrower runs of pixels (a claw, a hand) are not feet.
FEET_BAND = 0.08
FOOT_MIN_W = 30

# Where the mouth is in every frame, as (x, y) source pixels from the feet point (y is negative above the ground).
# Read off the cut atlas by eye: measure again if a sheet is repainted.
MOUTHS = {
    'thumpadon': {
        'idle': [(74, -212), (70, -227), (70, -227), (70, -198)],
        'stomp': [(68, -209), (64, -254), (84, -114), (71, -209)],
        'roar': [(96, -101), (96, -99), (80, -135), (74, -187)],
    },
    'thumpadon_tidal': {
        'idle': [(87, -187), (69, -212), (76, -234), (89, -184)],
        'stomp': [(73, -212), (13, -268), (113, -142), (81, -196)],
        'roar': [(78, -96), (95, -102), (123, -141), (72, -124)],
    },
    'thumpadon_storm': {
        'idle': [(69, -197), (61, -215), (71, -213), (71, -188)],
        'stomp': [(67, -203), (-14, -251), (105, -101), (66, -204)],
        'roar': [(65, -93), (67, -93), (141, -166), (67, -187)],
    },
    'thumpadon_grove': {
        'idle': [(124, -167), (126, -184), (119, -184), (127, -167)],
        'stomp': [(118, -183), (70, -235), (118, -119), (122, -183)],
        'roar': [(144, -113), (140, -115), (160, -137), (136, -137)],
    },
    'thumpadon_mist': {
        'idle': [(58, -258), (48, -261), (52, -262), (58, -248)],
        'stomp': [(46, -257), (50, -284), (134, -128), (56, -259)],
        'roar': [(124, -122), (122, -123), (144, -155), (134, -128)],
    },
    'thumpadon_frost': {
        'idle': [(66, -210), (62, -222), (70, -229), (69, -212)],
        'stomp': [(45, -226), (-16, -262), (90, -129), (58, -225)],
        'roar': [(102, -133), (102, -129), (110, -163), (106, -134)],
    },
    'thumpadon_crystal': {
        'idle': [(74, -220), (58, -226), (59, -229), (73, -217)],
        'stomp': [(58, -236), (-14, -262), (95, -142), (69, -224)],
        'roar': [(124, -122), (124, -115), (118, -164), (103, -145)],
    },
    'thumpadon_moon': {
        'idle': [(64, -227), (56, -237), (55, -243), (66, -218)],
        'stomp': [(49, -230), (-17, -247), (110, -121), (61, -231)],
        'roar': [(112, -100), (81, -220), (128, -169), (73, -198)],
    },
    'thumpadon_dino': {
        'idle': [(72, -223), (64, -234), (56, -238), (69, -217)],
        'stomp': [(42, -229), (17, -236), (108, -118), (65, -230)],
        'roar': [(110, -92), (104, -114), (108, -148), (96, -140)],
    },
    'thumpadon_star': {
        'idle': [(62, -218), (52, -230), (54, -234), (68, -214)],
        'stomp': [(60, -232), (-32, -260), (102, -120), (64, -226)],
        'roar': [(112, -106), (112, -101), (118, -128), (112, -101)],
    },
    'thumpadon_robot': {
        'idle': [(59, -232), (59, -232), (60, -232), (62, -231)],
        'stomp': [(31, -241), (-25, -270), (89, -134), (60, -233)],
        'roar': [(109, -141), (112, -133), (135, -165), (93, -173)],
    },
    'thumpadon_candy': {
        'idle': [(58, -238), (38, -245), (40, -246), (52, -230)],
        'stomp': [(36, -240), (-44, -260), (102, -152), (52, -240)],
        'roar': [(131, -108), (131, -108), (112, -145), (124, -120)],
    },
    'thumpadon_space': {
        'idle': [(60, -226), (52, -240), (54, -240), (62, -218)],
        'stomp': [(46, -244), (-22, -264), (102, -146), (56, -244)],
        'roar': [(115, -133), (116, -126), (130, -153), (110, -171)],
    },
    'thumpadon_sun': {
        'idle': [(58, -222), (39, -244), (42, -252), (56, -220)],
        'stomp': [(55, -232), (-37, -269), (100, -131), (54, -229)],
        'roar': [(111, -118), (109, -118), (130, -166), (56, -226)],
    },
    'thumpadon_mars': {
        'idle': [(65, -231), (51, -249), (58, -259), (64, -232)],
        'stomp': [(39, -256), (45, -272), (87, -172), (65, -244)],
        'roar': [(113, -134), (105, -121), (115, -155), (105, -135)],
    },
    'thumpadon_saturn': {
        'idle': [(64, -284), (58, -289), (56, -291), (64, -282)],
        'stomp': [(60, -287), (10, -305), (88, -232), (65, -286)],
        'roar': [(104, -200), (92, -228), (110, -234), (61, -285)],
    },
    'thumpadon_prism': {
        'idle': [(60, -194), (46, -209), (46, -211), (58, -192)],
        'stomp': [(56, -196), (-22, -224), (74, -114), (58, -192)],
        'roar': [(92, -94), (96, -100), (62, -132), (60, -186)],
    },
}


# A frame the soles put in the wrong place (crouched feet run together): moved by this many source pixels.
NUDGES = {('thumpadon_candy', 'roar', 2): (70, 0)}


# A blast painted from the mouth on a sheet, in source-sheet pixels (measure again if a sheet is repainted).
#   air:   a polygon in front of the mouth that is made transparent (the stream and its drops).
#   mouth: a polygon inside the open mouth; only the stream's yellow and orange pixels there (green above `green`,
#          blue below `blue`, so teeth, tongue and jaw stay) are painted over with the mouth colour around them.
PAINTED_BLASTS = {
    # roar_2: a lava stream from his throat.
    'thumpadon': [{
        'air': [(897, 781), (906, 778), (918, 766), (998, 762), (998, 888), (889, 888), (889, 822), (888, 812), (883, 805), (882, 795), (884, 787), (890, 782)],
        'mouth': [(850, 779), (866, 781), (880, 782), (890, 782), (884, 787), (882, 795), (883, 805), (877, 805), (866, 800), (852, 790), (844, 782)],
        'green': 112,
        'blue': 140,
    }],
}


# A stray pink patch painted on a pale belly: (box in source pixels), recoloured to the belly's cream.
PINK_SPOTS = {'thumpadon_dino': (840, 524, 878, 575)}


def mend_pink(rgba, monster):
    if monster not in PINK_SPOTS:
        return rgba
    x0, y0, x1, y1 = PINK_SPOTS[monster]
    arr = np.array(rgba)
    part = arr[y0:y1, x0:x1].astype(float)
    r, g = part[..., 0], part[..., 1]
    pink = (r > 105) & (g < r * 0.76) & (part[..., 3] > 128)
    shade = (0.45 * r + 0.55 * 190)[..., None] * np.array([1, 0.84, 0.58])
    part[..., :3] = np.where(pink[..., None], shade, part[..., :3])
    arr[y0:y1, x0:x1] = np.clip(part, 0, 255).round().astype('uint8')
    return Image.fromarray(arr, 'RGBA')


def remove_blasts(rgba, monster):
    arr = np.array(rgba)
    for blast in PAINTED_BLASTS.get(monster, []):
        def region(points):
            mask = Image.new('L', rgba.size, 0)
            ImageDraw.Draw(mask).polygon(points, fill=255)
            return np.asarray(mask) > 0

        arr[..., 3][region(blast['air'])] = 0
        inside = region(blast['mouth'])
        r, g, b = (arr[..., i].astype(int) for i in range(3))
        stream = inside & (g > blast['green']) & (b < blast['blue'])
        # Grow by a pixel to catch the soft edge, still sparing the teeth.
        grown = np.asarray(Image.fromarray((stream * 255).astype('uint8'), 'L').filter(ImageFilter.MaxFilter(3))) > 0
        stream = grown & inside & (b < blast['blue'])
        # Fill from the edges inwards with the average of the mouth pixels already around each one.
        colour = arr[..., :3].astype(float)
        known = (arr[..., 3] > 200) & ~stream & (g <= blast['green']) & (r > 90)
        todo = stream.copy()
        ys, xs = np.nonzero(todo)
        while len(ys):
            done = []
            for y, x in zip(ys, xs):
                near = known[y - 1:y + 2, x - 1:x + 2]
                if near.any():
                    done.append((y, x, colour[y - 1:y + 2, x - 1:x + 2][near].mean(axis=0)))
            if not done:
                break
            for y, x, c in done:
                colour[y, x], known[y, x], todo[y, x] = c, True, False
            ys, xs = np.nonzero(todo)
        arr[..., :3] = np.round(colour).astype('uint8')
    return Image.fromarray(arr, 'RGBA')


def load(path):
    alpha = np.asarray(Image.open(path).convert('RGBA'))[..., 3]
    real = float((alpha < 8).mean()) > 0.05
    print(os.path.basename(path), 'using its own alpha' if real else 'keying white')
    return load_matte(path) if real else key_white(load_flat(path))


def soles(alpha, labels, main):
    """The feet touching the bottom of the body: [(centre x, bottom y)] in sheet pixels, left to right."""
    label, _, (x0, y0, x1, y1), _ = main
    top = int(y1 - (y1 - y0) * FEET_BAND)
    band = (labels[top:y1, x0:x1] == label) & (alpha[top:y1, x0:x1] > 128)
    cols = np.nonzero(band.any(axis=0))[0]
    runs = np.split(cols, np.nonzero(np.diff(cols) > 6)[0] + 1)
    wide = [r for r in runs if r[-1] - r[0] >= FOOT_MIN_W] or [max(runs, key=len)]
    return [(x0 + (r[0] + r[-1] + 1) / 2, top + int(np.nonzero(band[:, r].any(axis=1))[0].max()) + 1) for r in wide]


def cut(monster):
    path = source(monster)
    rgba = mend_pink(remove_blasts(load(path), monster), monster)
    arr = np.asarray(rgba)
    alpha = arr[..., 3]
    cell_w, cell_h = arr.shape[1] / COLS, arr.shape[0] / len(ACTIONS)
    labels, found = components(alpha, min_area=20)
    cells = {}
    for c in found:
        key = (min(len(ACTIONS) - 1, int(c[3][1] / cell_h)), min(COLS - 1, int(c[3][0] / cell_w)))
        cells.setdefault(key, []).append(c)

    mains, feet = {}, {}
    for r in range(len(ACTIONS)):
        for n in range(COLS):
            if (r, n) not in cells:
                raise SystemExit(f'{monster}: nothing in row {r + 1}, column {n + 1}')
            mains[r, n] = max(cells[r, n], key=lambda c: c[1])
            feet[r, n] = [(x - n * cell_w, y - r * cell_h) for x, y in soles(alpha, labels, mains[r, n])]

    # The reference soles (cell pixels): the outermost two of each idle frame.
    left = np.median([feet[0, n][0] for n in range(COLS)], axis=0)
    right = np.median([feet[0, n][-1] for n in range(COLS)], axis=0)
    refs = [left, right]
    pin_x, pin_y = (left[0] + right[0]) / 2, max(left[1], right[1])
    body_h = float(np.median([mains[0, n][2][3] - mains[0, n][2][1] for n in range(COLS)]))
    body_w = float(np.median([mains[0, n][2][2] - mains[0, n][2][0] for n in range(COLS)]))
    body_left = float(max(n * cell_w + pin_x - mains[0, n][2][0] for n in range(COLS)))

    frames = []
    for r, action in enumerate(ACTIONS):
        for n in range(COLS):
            main = mains[r, n]
            near = Image.fromarray(((labels == main[0]) * 255).astype('uint8'), 'L').filter(ImageFilter.MaxFilter(2 * ATTACH_PX + 1))
            near = np.asarray(near) > 0
            comps = [c for c in cells[r, n] if c is main or near[labels == c[0]].any()]
            dropped = sum(c[1] for c in cells[r, n]) - sum(c[1] for c in comps)
            keep = Image.fromarray((np.isin(labels, [c[0] for c in comps]) * 255).astype('uint8'), 'L').filter(ImageFilter.MaxFilter(5))
            x0 = max(0, min(c[2][0] for c in comps) - 2)
            y0 = max(0, min(c[2][1] for c in comps) - 2)
            x1 = min(arr.shape[1], max(c[2][2] for c in comps) + 2)
            y1 = min(arr.shape[0], max(c[2][3] for c in comps) + 2)
            piece = arr.copy()
            piece[..., 3] = np.where(np.asarray(keep) > 0, alpha, 0)
            crop = Image.fromarray(piece, 'RGBA').crop((x0, y0, x1, y1))
            # Each sole on the ground is matched to the nearest reference sole; the frame moves by their average offset.
            matched = {}
            for x, y in feet[r, n]:
                i = int(abs(x - right[0]) < abs(x - left[0]))
                d = (x - refs[i][0], y - refs[i][1])
                if i not in matched or abs(d[0]) < abs(matched[i][0]):
                    matched[i] = d
            dx, dy = np.mean(list(matched.values()), axis=0)
            fx = n * cell_w + pin_x + dx - x0
            fy = r * cell_h + pin_y + dy - y0
            print(f'  {action}_{n}: soles {len(matched)}, shift ({dx:+.0f}, {dy:+.0f}), dropped {dropped} px of loose bits')
            nx, ny = NUDGES.get((monster, action, n), (0, 0))
            frames.append((action, n, crop, fx - nx, fy - ny))

    boxes = [(f[2].getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox(), f[3], f[4]) for f in frames]
    half = max(max(fx - b[0], b[2] - fx) for b, fx, _ in boxes)
    up = max(fy - b[1] for b, _, fy in boxes)
    down = max(0, max(b[3] - fy for b, _, fy in boxes))
    rows = len(ACTIONS)
    scale = min(1.0, (MAX_PAGE / COLS - 2 * MARGIN - 1) / (2 * half), (MAX_PAGE / rows - 2 * MARGIN - 1) / (up + down))
    cw = 2 * int(np.ceil(half * scale + MARGIN))
    base_y = int(np.ceil(up * scale + MARGIN))
    ch = base_y + int(np.ceil(down * scale + MARGIN))

    sheet = Image.new('RGBA', (cw * COLS, ch * rows), (0, 0, 0, 0))
    atlas, anchors = {}, {}
    mouth = MOUTHS[monster]
    for i, (action, n, crop, fx, fy) in enumerate(frames):
        im = crop if scale == 1.0 else crop.resize((round(crop.width * scale), round(crop.height * scale)), Image.LANCZOS)
        cell = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
        cell.paste(im, (round(cw / 2 - fx * scale), round(base_y - fy * scale)))
        gx, gy = (i % COLS) * cw, (i // COLS) * ch
        sheet.paste(cell, (gx, gy))
        atlas[f'{action}_{n}'] = {
            'frame': {'x': gx, 'y': gy, 'w': cw, 'h': ch},
            'rotated': False,
            'trimmed': False,
            'spriteSourceSize': {'x': 0, 'y': 0, 'w': cw, 'h': ch},
            'sourceSize': {'w': cw, 'h': ch},
        }
        a = anchors.setdefault(action, {'frames': 0, 'release': RELEASE[action], 'launch': []})
        a['frames'] += 1
        mx, my = mouth[action][n]
        a['launch'].append({'x': round(mx * scale, 1), 'y': round(my * scale, 1)})

    os.makedirs(OUT, exist_ok=True)
    png = os.path.join(OUT, monster + '.png')
    sheet.save(png, optimize=True)
    meta = {
        'app': 'sprout-and-spark',
        'image': monster + '.png',
        'format': 'RGBA8888',
        'size': {'w': sheet.width, 'h': sheet.height},
        'scale': '1',
        'origin': {'x': 0.5, 'y': round(base_y / ch, 4)},
    }
    with open(os.path.join(OUT, monster + '.json'), 'w', newline='\n') as f:
        json.dump({'frames': atlas, 'meta': meta}, f, indent=2)
    with open(os.path.join(OUT, monster + '_anchors.json'), 'w', newline='\n') as f:
        json.dump({'cell': {'w': cw, 'h': ch}, 'bodyHeight': round(body_h * scale, 1), 'bodyWidth': round(body_w * scale, 1), 'bodyLeft': round(body_left * scale, 1), 'actions': anchors}, f, indent=2)
    print(monster, 'cell', cw, 'x', ch, 'baseline', base_y, 'scale', round(scale, 3), 'atlas', sheet.size, os.path.getsize(png) // 1024, 'KB')


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in IDS + ['all']:
        raise SystemExit('usage: cut-secret-sheet.py ' + ' | '.join(IDS + ['all']))
    for monster in IDS if sys.argv[1] == 'all' else [sys.argv[1]]:
        if sys.argv[1] == 'all' and not os.path.exists(source(monster)):
            print(monster, 'has no sheet yet, skipped')
            continue
        cut(monster)


if __name__ == '__main__':
    main()

"""Shared helpers for the animation cut tools: flatten onto white, key the white out, find pieces."""
from collections import deque

import numpy as np
from PIL import Image, ImageFilter


def load_flat(path):
    """Open a generated picture and flatten any transparency onto white."""
    im = Image.open(path).convert('RGBA')
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
    bg.alpha_composite(im)
    return bg.convert('RGB')


def load_matte(path):
    """Open a generated picture that already carries a real cut-out (alpha is ~0 or ~250): keep its own matte.
    Use this for characters with white parts (a penguin belly, pale wings) that key_white would eat."""
    im = Image.open(path).convert('RGBA')
    a = np.asarray(im).copy()
    a[..., 3] = np.where(a[..., 3] > 128, 255, 0)
    out = Image.fromarray(a, 'RGBA')
    alpha = out.getchannel('A').filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out.putalpha(alpha)
    return out


def key_white(im, white=228):
    """Return an RGBA picture: white that touches the border is flooded out, the edge is feathered."""
    a = np.asarray(im).astype(int)
    near_white = (a.min(axis=2) > white) | ((a.min(axis=2) > 205) & (a.max(axis=2) - a.min(axis=2) < 20))
    h, w = near_white.shape
    bg = np.zeros_like(near_white)
    q = deque()
    for x in range(w):
        q.extend([(0, x), (h - 1, x)])
    for y in range(h):
        q.extend([(y, 0), (y, w - 1)])
    while q:
        y, x = q.popleft()
        if 0 <= y < h and 0 <= x < w and near_white[y, x] and not bg[y, x]:
            bg[y, x] = True
            q.extend([(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)])
    alpha = Image.fromarray(np.where(bg, 0, 255).astype('uint8'), 'L')
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.0))
    out = im.convert('RGBA')
    out.putalpha(alpha)
    return out


def components(alpha, min_area=40):
    """Label 8-connected pieces of an alpha mask. Returns (labels, [(label, area, bbox(x0,y0,x1,y1), centroid(x,y))])."""
    mask = alpha > 40
    h, w = mask.shape
    labels = np.zeros((h, w), dtype=np.int32)
    found = []
    n = 0
    for sy, sx in zip(*np.nonzero(mask)):
        if labels[sy, sx]:
            continue
        n += 1
        labels[sy, sx] = n
        q = deque([(sy, sx)])
        pts = []
        while q:
            y, x = q.popleft()
            pts.append((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not labels[yy, xx]:
                        labels[yy, xx] = n
                        q.append((yy, xx))
        if len(pts) >= min_area:
            ys = np.array([p[0] for p in pts])
            xs = np.array([p[1] for p in pts])
            found.append((n, len(pts), (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1), (float(xs.mean()), float(ys.mean()))))
    return labels, found


def key_magenta(im):
    """A picture painted on magenta (or already see-through) as RGBA. White creatures survive this."""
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


def key_green(im, warm=False, keep=False):
    """A picture painted on pure green (or already see-through) as RGBA, for purple and pink creatures.
    Green the painter left inside a creature: with `warm` (orange creatures) it is turned orange, with `keep`
    (turquoise creatures) it stays, else it is background."""
    a = np.asarray(im.convert('RGBA')).astype(float).copy()
    if a[..., 3].min() < 20:
        return im.convert('RGBA')
    r, g, b = (a[..., i].copy() for i in range(3))
    spill = np.clip(g - np.maximum(r, b), 0, 255)
    back = np.asarray(Image.fromarray(((spill > 150) * 255).astype('uint8'), 'L').filter(ImageFilter.MaxFilter(7))) > 0
    alpha = np.where(back, np.clip(1 - spill / 225, 0, 1), 1)
    if warm:
        # How green, 0 to 1; cream (much blue in it) is left alone, and blue-green counts as green.
        t = np.clip((g / np.maximum(r, 1) - 0.92) / 0.15, 0, 1) * np.clip((0.75 - b / np.maximum(g, 1)) / 0.2, 0, 1)
        t = np.maximum(t, np.clip((g - r - 12) / 25, 0, 1) * (g >= b * 0.9)) * ~back
        top = np.maximum(r, g)
        for i, k in enumerate((0.85, 0.42, 0.12)):
            a[..., i] = a[..., i] * (1 - t) + top * k * t
    elif not keep:
        alpha = np.where((spill > 18) & ~back, 0, alpha)
    alpha[alpha < 0.15] = 0
    a[..., 1] -= np.where(back, spill, 0)
    rgb = np.where(back[..., None], a[..., :3] / np.maximum(alpha, 0.15)[..., None], a[..., :3])
    rgb = np.clip(rgb, 0, 255)
    capped = np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2]))
    rgb[..., 1] = np.where(back, capped, rgb[..., 1]) if keep else capped
    return Image.fromarray(np.dstack([rgb, alpha * 255]).round().astype('uint8'), 'RGBA')

"""Makes the fight's speed and skip buttons from the painted fast-forward button (public/assets/ui/fast.png), by moving its
own painted arrows: fast1.png (one arrow), fast3.png (three) and skip.png (two arrows and a bar). fast.png itself is 2x."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

UI = Path(__file__).resolve().parent.parent / 'public/assets/ui'
src = Image.open(UI / 'fast.png').convert('RGBA')
px = np.asarray(src).astype(float)
X0, X1, Y0, Y1 = 98, 296, 112, 262  # a box of plain yellow around both arrows

box = px[Y0:Y1, X0:X1]

# The right-hand arrow: a triangle with round corners (center x, y and radius of each corner, in the picture's pixels).
CORNERS = [(208.7, 137.7, 13.7), (271.7, 188.3, 12.5), (208.7, 235.0, 13.7)]
AX0, AY0, AX1, AY1 = 192, 121, 288, 252
K = 8
big = Image.new('L', ((AX1 - AX0) * K, (AY1 - AY0) * K))
pen = ImageDraw.Draw(big)
pts = [((x - AX0) * K, (y - AY0) * K, r * K) for x, y, r in CORNERS]
pen.polygon([(x, y) for x, y, _ in pts], fill=255)
for i in range(3):
    (xa, ya, ra), (xb, yb, rb) = pts[i], pts[(i + 1) % 3]
    for t in np.linspace(0, 1, 600):
        x, y, r = xa + (xb - xa) * t, ya + (yb - ya) * t, ra + (rb - ra) * t
        pen.ellipse((x - r, y - r, x + r, y + r), fill=255)
arrow = src.crop((AX0, AY0, AX1, AY1))
arrow.putalpha(big.resize(arrow.size, Image.LANCZOS))

# The empty face: the box refilled from the yellow around it.
blank = px.copy()
h, w = box.shape[:2]
v, u = np.mgrid[0:h, 0:w]
v, u = v[..., None] / (h - 1), u[..., None] / (w - 1)
soft = np.asarray(src.filter(ImageFilter.GaussianBlur(3))).astype(float)
updown = soft[Y0, X0:X1][None] * (1 - v) + soft[Y1, X0:X1][None] * v
sides = soft[Y0:Y1, X0][:, None] * (1 - u) + soft[Y0:Y1, X1][:, None] * u
near = np.minimum(u, 1 - u) / (np.minimum(u, 1 - u) + np.minimum(v, 1 - v) + 1e-6)
fill = updown * near + sides * (1 - near)
grain = np.random.default_rng(1).normal(0, 2, (h, w, 1))
# Only around the two arrows and their shadows, with a soft edge, so no box shows.
cover = Image.new('L', src.size)
for dx in (0, -87):
    cover.paste(255, (AX0 + dx, AY0), arrow.getchannel('A'))
cover = cover.filter(ImageFilter.MaxFilter(23)).filter(ImageFilter.GaussianBlur(4))
m = np.asarray(cover).astype(float)[Y0:Y1, X0:X1, None] / 255
blank[Y0:Y1, X0:X1, :3] = np.clip((fill + grain) * m + box * (1 - m), 0, 255)[..., :3]
face = Image.fromarray(blank.astype('uint8'))

CX, CY = 195, 187


def button(name: str, pieces: list[Image.Image], step: int) -> None:
    out = face.copy()
    left = CX - ((len(pieces) - 1) * step + pieces[-1].width) // 2
    for i, p in enumerate(pieces):
        out.alpha_composite(p, (left + i * step, CY - p.height // 2))
    out.save(UI / name, optimize=True)


def sized(k: float) -> Image.Image:
    return arrow.resize((round(arrow.width * k), round(arrow.height * k)), Image.LANCZOS)


# The bar is a tall rounded piece in the arrows' own brown and orange.
bar = Image.new('RGBA', (120, 440))
d = ImageDraw.Draw(bar)
d.rounded_rectangle((0, 0, 119, 439), 36, fill=(134, 56, 10, 255))
d.rounded_rectangle((18, 18, 101, 421), 24, fill=(236, 106, 22, 255))
d.rounded_rectangle((26, 26, 50, 413), 12, fill=(248, 142, 48, 255))
bar = bar.resize((30, 110), Image.LANCZOS)

button('fast1.png', [sized(1.15)], 0)
button('fast3.png', [sized(0.78)] * 3, 62)
a = sized(0.85)
out = face.copy()
total = 66 + a.width + 4 + bar.width
for x, p in ((0, a), (66, a), (66 + a.width + 4, bar)):
    out.alpha_composite(p, (CX - total // 2 + x, CY - p.height // 2))
out.save(UI / 'skip.png', optimize=True)

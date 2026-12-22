"""Makes the Big Hatch's rainbow egg (public/assets/ui/egg_rainbow.png): the outline of the game's painted egg, enlarged, with
softly wavy rainbow bands, light from the upper left and the dark outline of the other pictures.

    python tools/make-rainbow-egg.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BANDS = [(255, 92, 92), (255, 160, 60), (255, 221, 70), (110, 214, 110), (74, 178, 255), (150, 118, 245), (246, 120, 200)]
SIDE = 640

alpha = Image.open(ROOT / 'public/assets/creatures/egg.png').convert('RGBA').getchannel('A')
left, top, right, bottom = alpha.point(lambda a: 255 if a > 128 else 0).getbbox()
alpha = alpha.crop((left - 6, top - 6, right + 6, bottom + 6))  # (outside the picture is see-through)
bw, bh = round(alpha.width * SIDE / alpha.height), SIDE
# Enlarged, smoothed and cut again, so the edge is crisp at the new size.
soft = np.array(alpha.resize((bw, bh), Image.BICUBIC).filter(ImageFilter.GaussianBlur(7))).astype(float)
solid = Image.fromarray(np.clip((soft - 118) * 12, 0, 255).astype(np.uint8))

yy, xx = np.mgrid[0:bh, 0:bw]
u, v = xx / bw - 0.5, yy / bh - 0.5
place = (v + 0.5 + 0.16 * u + 0.022 * np.sin(u * 13)) * len(BANDS)
lo = np.clip(np.floor(place - 0.5), 0, len(BANDS) - 1).astype(int)
hi = np.clip(lo + 1, 0, len(BANDS) - 1)
t = np.clip((place - 0.5 - lo - 0.36) / 0.28, 0, 1)[..., None]
bands = np.array(BANDS, float)
shade = 1.06 - 0.6 * np.clip((u + 0.12) ** 2 * 2.2 + (v + 0.14) ** 2 * 1.6, 0, 1) - 0.15 * np.clip(u + v, 0, 1)
rgb = (bands[lo] * (1 - t) + bands[hi] * t) * shade[..., None]
shine = np.exp(-(((u + 0.17) / 0.09) ** 2 + ((v + 0.25) / 0.08) ** 2))[..., None]
rgb = rgb + (255 - rgb) * 0.8 * shine
inner = np.array(solid.filter(ImageFilter.MinFilter(13)).filter(ImageFilter.GaussianBlur(1.5))).astype(float)[..., None] / 255
rgb = rgb * inner + np.array([92, 58, 40]) * (1 - inner)
out = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.array(solid)]).astype(np.uint8), 'RGBA')
path = ROOT / 'public/assets/ui/egg_rainbow.png'
out.save(path, optimize=True)
print(out.size, path.stat().st_size // 1024, 'KB')

"""Cut the six props out of their plain purple background.

The background is known at every point (it is one colour, a little darker here and there), so how much
of it shows through gives each edge its transparency. The body stays solid, and no purple is left on it.
Run: python3 scripts/cut-out-props.py, then python3 scripts/make-web-art.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ART = Path(__file__).resolve().parent.parent / "art"


def smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def soft(a, r):
    return np.asarray(Image.fromarray(np.clip(a * 255, 0, 255).astype("uint8")).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255


for name in ("paper-lined", "paper-folded", "paper-boat", "food-bowl", "skipping-stone", "lantern"):
    a = np.asarray(Image.open(ART / "originals" / f"{name}.png").convert("RGB")).astype(np.float32) / 255
    # Purple has more blue and red than green, also in its own shadow; the props never do.
    light = a.max(2)
    purple = (a[..., 2] - a[..., 1]) / np.maximum(light, 0.05)
    back = np.median(np.concatenate([purple[:40].ravel(), purple[-40:].ravel()]))
    alpha = 1 - smooth(0.18, 0.86, purple / back)
    # The largest piece only, and no holes in it.
    solid = Image.fromarray(((alpha > 0.5) * 255).astype("uint8")).filter(ImageFilter.MedianFilter(7))
    from PIL import ImageDraw

    seen = solid.convert("L")
    ImageDraw.floodfill(seen, (0, 0), 128)
    body = (np.asarray(seen) != 128).astype(np.float32)
    inner = smooth(0.80, 0.98, soft(body, 3.5))
    near = smooth(0.02, 0.2, soft(body, 5))
    alpha = np.maximum(alpha * near, inner)
    # Bring the edge in by a hair, so no rim of the background is left.
    alpha = np.clip((soft(alpha, 0.8) - 0.22) / 0.72, 0, 1)
    out = a.copy()
    # Whatever purple the edges caught goes back to the prop's own warm or grey tone.
    spill = np.clip(a[..., 2] - a[..., 1] * (1.0 if name in ("skipping-stone",) else 0.985), 0, 1) * (1 - inner * 0.0)
    out[..., 2] -= spill
    red = np.clip(a[..., 0] - a[..., 1] * 1.02, 0, 1) * np.clip(spill * 14, 0, 1)
    out[..., 0] -= red * 0.8
    out[alpha == 0] = 0
    Image.fromarray((np.dstack([np.clip(out, 0, 1), alpha]) * 255).round().astype("uint8")).crop(
        Image.fromarray((alpha * 255).astype("uint8")).getbbox()
    ).save(ART / "cutouts" / f"{name}.png", optimize=True)

"""Make the small web versions of the art the site uses.

Originals stay in art/ and are never served. Run: python3 scripts/make-web-art.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "pond"
OUT.mkdir(parents=True, exist_ok=True)

# Every koi shares this frame: nose, tail and spine sit in the same place.
KOI_BOX = (150, 197, 2590, 1317)  # 2440 x 1120, spine at the vertical centre


BODY, SPINE = 2213, 568  # nose to tail, and the spine's height, in that frame
# Half the body's width along its length, as shares of the body (the same as in lib/pond/koi.ts).
WIDTH_AT = (0, 0.02, 0.075, 0.13, 0.185, 0.24, 0.29, 0.345, 0.4, 0.455, 0.51, 0.563, 0.617, 0.67, 1)
WIDTH = (0.012, 0.036, 0.066, 0.08, 0.09, 0.0905, 0.089, 0.086, 0.08, 0.069, 0.052, 0.042, 0.031, 0.022, 0.022)


def smooth(lo: float, hi: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def scales() -> np.ndarray:
    """Overlapping scales wrapped around the back, from behind the head to the tail. 0 means no change."""
    y, x = np.mgrid[:1120, :2440].astype(np.float32)
    u = (2440 - x) / BODY
    side = (y - SPINE) / BODY / np.interp(u, WIDTH_AT, WIDTH)
    around = np.arcsin(np.clip(side, -1, 1)) / (np.pi / 2)
    row, step, reach = around * 7.0, 0.0205, 0.78
    along = u / step
    out = np.zeros_like(u)
    done = np.zeros(u.shape, bool)
    # Scales nearer the head lie on top, so try those first.
    for back in range(3, -2, -1):
        for shift in (0, 1):
            r0 = 2 * np.round((row - shift) / 2) + shift
            c0 = np.floor(along - shift * 0.5) - back + shift * 0.5 + 1
            d = np.hypot((along - c0) / 1.35, (row - r0) / 1.12) / reach
            here = (d < 1) & ~done
            out[here] = (0.42 * (1 - smooth(0.0, 0.8, d)) - 1.0 * smooth(0.74, 0.98, d))[here]
            done |= here
    fade = smooth(0.17, 0.235, u) * (1 - smooth(0.54, 0.64, u)) * (1 - smooth(0.72, 0.98, np.abs(side)))
    pattern = Image.fromarray(np.clip(out * 100 + 128, 0, 255).astype("uint8")).filter(ImageFilter.GaussianBlur(1.6))
    return (np.asarray(pattern).astype(np.float32) - 128) / 100 * fade


SCALES = scales()


def koi(name: str, width: int, scale_strength: float) -> None:
    """Richer orange, cleaner white and visible scales. The approved cutouts are left as they are."""
    fish = Image.open(ROOT / "art/cutouts" / f"{name}.png").convert("RGBA").crop(KOI_BOX)
    rgb = fish.convert("RGB")
    a = np.asarray(rgb).astype(np.float32)
    # Bring out the fine detail that is already in the skin.
    a += 0.6 * (a - np.asarray(rgb.filter(ImageFilter.GaussianBlur(9))).astype(np.float32))
    a = np.clip(a, 0, 255) / 255
    grey = a.mean(2, keepdims=True)
    chroma = (a.max(2, keepdims=True) - a.min(2, keepdims=True))
    colour = smooth(0.22, 0.50, chroma)
    white = (1 - smooth(0.10, 0.26, chroma)) * smooth(0.50, 0.75, grey)
    a = grey + (a - grey) * (1 + 0.22 * colour)
    a = a * (1 - white) + (0.35 * a + 0.65 * grey * np.array([1.045, 1.03, 1.0])) * white
    a *= 1 + SCALES[..., None] * scale_strength * (0.62 + 0.38 * colour)
    out = np.dstack([np.clip(a, 0, 1) * 255, np.asarray(fish.getchannel("A"))]).round().astype("uint8")
    size = (width, round(width * 1120 / 2440))
    Image.fromarray(out).resize(size, Image.LANCZOS).save(OUT / f"{name}.webp", quality=84, alpha_quality=90, method=6)


def shadow(name: str) -> None:
    alpha = Image.open(ROOT / "art/cutouts" / f"{name}.png").getchannel("A").crop(KOI_BOX)
    alpha.resize((488, 224), Image.LANCZOS).filter(ImageFilter.GaussianBlur(3.5)).save(
        OUT / f"{name}-shadow.webp", quality=80, method=6
    )


# Small colour corrections, so every pad is the same natural green and the lotuses agree.
# Red, green, blue, then how much to deepen the detail.
TONE = {
    "lily-pad-large": (0.88, 1.14, 0.78, 1.35), "lily-pad-medium": (0.80, 1.16, 0.74, 1.35),
    "lily-pad-small": (0.90, 1.08, 0.84, 1.35), "lily-pad-broad": (0.72, 0.82, 0.84, 1.15),
    "lily-pad-curled": (0.58, 0.72, 0.92, 1.15), "lily-pad-young": (0.62, 0.72, 0.92, 1.15),
    "lily-pad-trio": (0.64, 0.75, 0.92, 1.15),
    "lantern": (0.99, 1.02, 0.95, 1.35),
    "lotus-half-open": (1.06, 0.78, 0.92, 1.35), "lotus-open": (1.06, 0.80, 0.94, 1.35),
}


def cream(sheet: Image.Image, part: int = 70) -> Image.Image:
    """The newer papers come out a little pinker; bring them to the cream of our first sheet."""
    ours = np.asarray(Image.open(ROOT / "art/cutouts/paper-tall.png").convert("RGBA").resize((86, 124), Image.BOX)).astype(np.float32)
    goal = np.percentile(ours[ours[..., 3] > 250][:, :3], 70, axis=0)
    a = np.asarray(sheet).astype(np.float32)
    small = np.asarray(sheet.resize((90, 90), Image.BOX)).astype(np.float32)
    have = np.percentile(small[small[..., 3] > 250][:, :3], part, axis=0)
    a[..., :3] = np.clip(a[..., :3] * goal / have, 0, 255)
    return Image.fromarray(a.round().astype("uint8"))


def floating(name: str, size: int) -> None:
    """Centre the piece in a square with a clear border, so it can turn and cast a soft shadow."""
    piece = Image.open(ROOT / "art/cutouts" / f"{name}.png").convert("RGBA")
    if name in ("paper-folded", "paper-boat"):
        # The boat lies in its own shade, so only its lightest folds are compared.
        piece = cream(piece, 93 if name == "paper-boat" else 70)
    piece = piece.crop(piece.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox())
    if name in TONE:
        a = np.asarray(piece).astype(np.float32) / 255
        mid = np.median(a[a[..., 3] > 0.9][:, :3], 0)
        tone = np.array(TONE[name][:3])
        if TONE[name][3] < 1.2:
            # Pale folds and water drops have little green in them, so they stay a quiet pale green.
            strength = np.clip((1 - a[..., 2] / np.maximum(a[..., 1], 1e-3) - 0.18) / 0.30, 0, 1)[..., None]
            tone = np.array((0.66, 0.74, 0.64)) * (1 - strength) + tone * strength
        a[..., :3] = np.clip(mid * np.power(np.maximum(a[..., :3], 0) / mid, TONE[name][3]) * tone, 0, 1)
        piece = Image.fromarray((a * 255).round().astype("uint8"))
    inner = round(size * 0.84)
    piece.thumbnail((inner, inner), Image.LANCZOS)
    square = Image.new("RGBA", (size, size))
    square.paste(piece, ((size - piece.width) // 2, (size - piece.height) // 2))
    square.save(OUT / f"{name}.webp", quality=82, alpha_quality=90, method=6)


def paper(name: str, width: int) -> None:
    """The sheets and the folded letter keep their own shape; nothing turns them."""
    sheet = Image.open(ROOT / "art/cutouts" / f"{name}.png").convert("RGBA")
    if name == "paper-lined":
        sheet = cream(sheet)
    sheet.resize((width, round(width * sheet.height / sheet.width)), Image.LANCZOS).save(
        OUT / f"{name}.webp", quality=80, alpha_quality=88, method=6
    )


def floor() -> None:
    src = Image.open(ROOT / "art/originals/pebble-floor.png").convert("RGB")
    a = np.asarray(src).astype(np.float32)
    # Even out the light, so no part of the floor is brighter than another.
    low = np.asarray(src.filter(ImageFilter.GaussianBlur(160))).astype(np.float32)
    a = np.clip(a + (a.mean((0, 1)) - low) * 0.85, 0, 255).astype("uint8")
    # Take the grain off the stones but keep their edges crisp.
    Image.fromarray(a).filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.GaussianBlur(0.9)).resize((2200, 1228), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.5, 70, 2)).save(
        OUT / "floor.webp", quality=74, method=6
    )


for old in OUT.glob("lotus-rosette.webp"):
    old.unlink()
koi("kohaku", 1464, 0.17)
OTHERS = ("sanke", "showa", "ogon", "asagi", "bekko", "tancho", "platinum", "hi-utsuri", "shusui")
for other in OTHERS:
    # The Asagi, Platinum and Tancho already show their scales, and a Shusui has almost none.
    koi(other, 1100, {"asagi": 0.11, "platinum": 0.08, "tancho": 0.12, "shusui": 0.0}.get(other, 0.20))
for every in ("kohaku", *OTHERS):
    shadow(every)
    # The small ones in the row below the koi being chosen.
    Image.open(OUT / f"{every}.webp").resize((220, 101), Image.LANCZOS).save(OUT / f"{every}-small.webp", quality=82, method=6)
for piece, pixels in {
    "lily-pad-large": 720, "lily-pad-medium": 520, "lily-pad-small": 400,
    "lily-pad-broad": 640, "lily-pad-curled": 680, "lily-pad-fresh": 560, "lily-pad-young": 380, "lily-pad-trio": 480,
    "lotus-golden": 520, "lotus-bud": 320,
    "lotus-open": 400, "lotus-half-open": 380,
    "paper-folded": 320, "paper-boat": 460, "food-bowl": 340, "skipping-stone": 320, "lantern": 380,
    "petal-1": 128, "petal-2": 128, "petal-3": 128, "petal-4": 128,
}.items():
    floating(piece, pixels)
for sheet, pixels in {"paper-tall": 860, "paper-wide": 1500, "paper-lined": 960, "letter-folded": 400}.items():
    paper(sheet, pixels)
floor()
for f in sorted(OUT.iterdir()):
    print(f"{f.name:24}{f.stat().st_size / 1024:8.0f} KB")

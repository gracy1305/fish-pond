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


def koi(name: str) -> None:
    fish = Image.open(ROOT / "art/cutouts" / f"{name}.png").convert("RGBA").crop(KOI_BOX)
    fish.resize((1464, 672), Image.LANCZOS).save(OUT / f"{name}.webp", quality=86, alpha_quality=92, method=6)


def shadow(name: str) -> None:
    alpha = Image.open(ROOT / "art/cutouts" / f"{name}.png").getchannel("A").crop(KOI_BOX)
    alpha.resize((488, 224), Image.LANCZOS).filter(ImageFilter.GaussianBlur(6)).save(
        OUT / f"{name}-shadow.webp", quality=80, method=6
    )


def floor() -> None:
    src = Image.open(ROOT / "art/originals/pebble-floor.png").convert("RGB")
    a = np.asarray(src).astype(np.float32)
    # Even out the light, so no part of the floor is brighter than another.
    low = np.asarray(src.filter(ImageFilter.GaussianBlur(160))).astype(np.float32)
    a = np.clip(a + (a.mean((0, 1)) - low) * 0.85, 0, 255).astype("uint8")
    even = Image.fromarray(a)
    even.filter(ImageFilter.GaussianBlur(2.2)).resize((1920, 1072), Image.LANCZOS).save(
        OUT / "floor.webp", quality=74, method=6
    )
    even.filter(ImageFilter.GaussianBlur(13)).resize((960, 536), Image.LANCZOS).save(
        OUT / "floor-soft.webp", quality=80, method=6
    )


koi("kohaku")
shadow("kohaku")
floor()
for f in sorted(OUT.iterdir()):
    print(f"{f.name:24}{f.stat().st_size / 1024:8.0f} KB")

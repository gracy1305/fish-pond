import { clamp } from "./random";
import type { Point } from "./way";

/** A patch of water to leave free. */
export type Clearing = {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
  /** A small word standing alone, as on phones: koi may slip under it, just a little deeper. */
  alone?: boolean;
};
/** One word, link or arrow; seen once it is really on the screen. */
export type Text = Clearing & { seen: boolean };

/** How deep a koi goes to pass under a small word that stands alone: dimmer, but still there to see. */
export const SHALLOW = 0.4;

/** How far inside the clearing a point is; 0 outside it. */
export const inside = (c: Clearing, x: number, y: number) =>
  Math.max(Math.min(c.halfWidth - Math.abs(x - c.x), c.halfHeight - Math.abs(y - c.y)), 0);

export const wider = (c: Clearing, by: number): Clearing => ({ ...c, halfWidth: c.halfWidth + by, halfHeight: c.halfHeight + by });

/** The water that belongs to words, links and arrows. Koi, petals and flowers keep out of it. */
export class Keep {
  /** The texts as they are. */
  texts: Text[] = [];
  /** The same with room around them; one close to the bank takes all the water up to it. */
  room: Clearing[] = [];
  private half: Point = { x: 1, y: 1 };

  set(texts: Text[], half: Point) {
    this.texts = texts;
    this.half = half;
    this.room = texts.map((t) => {
      // Six of these with a wide berth would leave no open water on a phone.
      if (t.alone) return wider(t, 0.05);
      let [left, right, low, high] = [t.x - t.halfWidth - 0.25, t.x + t.halfWidth + 0.25, t.y - t.halfHeight - 0.2, t.y + t.halfHeight + 0.2];
      if (left + half.x < 1.2) left = -half.x - 4;
      if (half.x - right < 1.2) right = half.x + 4;
      if (low + half.y < 2) low = -half.y - 4;
      return { x: (left + right) / 2, y: (low + high) / 2, halfWidth: (right - left) / 2, halfHeight: (high - low) / 2 };
    });
  }

  /** The nearest place to this one that is clear of them all, for something this large. */
  out(at: Point, size: number, also: Clearing | null = null): Point {
    const all = also ? [...this.room, also] : this.room;
    const clear = (x: number, y: number) => all.every((c) => inside(wider(c, size), x, y) < 0.001);
    if (clear(at.x, at.y)) return at;
    // Straight out of one can be straight into the next, so every way out is weighed.
    const xs = [at.x, ...all.flatMap((c) => [c.x - c.halfWidth - size, c.x + c.halfWidth + size])].filter((x) => x === at.x || Math.abs(x) < this.half.x - 0.2);
    const ys = [at.y, ...all.flatMap((c) => [c.y - c.halfHeight - size, c.y + c.halfHeight + size])].filter((y) => y === at.y || Math.abs(y) < this.half.y - 0.2);
    let best = at;
    let least = Infinity;
    for (const x of xs)
      for (const y of ys) {
        const far = Math.hypot(x - at.x, y - at.y);
        if (far < least && clear(x, y)) {
          best = { x, y };
          least = far;
        }
      }
    // Nowhere is clear of everything: words matter most.
    return least === Infinity && also ? this.out(at, size) : best;
  }

  /** Whether this place is too close to them. */
  near(x: number, y: number, by: number) {
    return this.room.some((c) => inside(wider(c, by), x, y) > 0);
  }
}

/** Eases something loose out of the way of words, and back once they have gone. */
export class Shy {
  private x = 0;
  private y = 0;
  /** 1 while it can be seen; it melts away where words are, until it has drifted clear. */
  shown = 1;

  from(at: Point, size: number, keep: Keep, also: Clearing | null, dt: number): Point {
    const to = keep.out(at, size, also);
    const k = 1 - Math.exp(-dt / 0.9);
    this.x += (to.x - at.x - this.x) * k;
    this.y += (to.y - at.y - this.y) * k;
    const now = { x: at.x + this.x, y: at.y + this.y };
    const over = keep.texts.some((t) => t.seen && inside(wider(t, size * 0.6 + 0.08), now.x, now.y) > 0);
    this.shown = clamp(this.shown + (over ? -dt / 0.5 : dt / 1.6), 0, 1);
    return now;
  }
}

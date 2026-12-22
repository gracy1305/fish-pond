import { Vector4 } from "three";
import { clamp, seeded, smooth } from "./random";
import { Swimmer } from "./swim";

type Point = { x: number; y: number };
/** Where a small koi begins, its colour, and how long until the ripple gets there. */
export type Start = Point & { color: [number, number, number]; wait: number };

const MOST = 10;
const STEPS = 90;
/** Seconds from one end of their way to the other. */
const TRIP = 3.6;
const ALONE = { koi: [], visitor: null };
/** How far ahead of the school's middle each one swims, so they never form a line. */
const PLACES = [-0.5, 0.55, -1.0, 0.1, 1.0, -0.55, 0.6, -0.9, 0.35, -0.35];

/** The small koi the letters turn into. They leave together, spread out, and are gone. */
export class Shoal {
  readonly koi: Swimmer[];
  readonly tints: Vector4[];
  private waits: number[] = [];
  private paths: Point[][] = [];
  private lengths: number[] = [];
  private clock = Infinity;
  private last = 0;
  private count = 0;

  constructor(readonly length: number) {
    const random = seeded(23);
    this.koi = Array.from({ length: MOST }, () => new Swimmer({ length: length * (0.94 + 0.14 * random()), depth: 0.8, pace: 1, curiosity: 0 }, random));
    this.tints = this.koi.map(() => new Vector4(1, 1, 1, 1));
    this.koi.forEach((k) => (k.shown = 0));
  }

  get out() {
    return this.clock < this.last + 5;
  }

  /** From these places, away from where the water was touched. Returns the way they go, as an angle. */
  release(starts: Start[], from: Point, half: Point, others: Swimmer[]) {
    this.count = Math.min(starts.length, MOST);
    this.clock = 0;
    this.last = Math.max(...starts.map((s) => s.wait));
    const n = this.count;
    const mean = (k: "x" | "y") => starts.reduce((sum, s) => sum + s[k], 0) / (n || 1);
    const middle = { x: mean("x"), y: mean("y") };
    const wide = Math.max(...starts.map((s) => Math.abs(s.x - middle.x)), 1);
    const far = half.x > 6 ? 5.8 : 6;
    const heading = this.wayOut(middle, from, half, others, far);
    starts.slice(0, MOST).forEach((s, i) => {
      // Its own place in the school: side to side in the order of the letters, some ahead, some behind.
      const ahead = PLACES[i % PLACES.length];
      const at = (s.x - middle.x) / wide;
      const cos = Math.cos(heading);
      const sin = Math.sin(heading);
      const path: Point[] = [];
      for (let step = 0; step <= STEPS; step++) {
        const t = step / STEPS;
        // They draw together as they go, then each finds its own way.
        const open = 1 + 1.5 * smooth(t, 0.45, 1);
        const across = at * 1.55 * open * (sin >= 0 ? -1 : 1) + 0.35 * Math.sin(t * 2.6 + i);
        const along = far * t + ahead * open * 0.85;
        const together = smooth(t, 0, 0.5);
        const x = middle.x + cos * along - sin * across;
        const y = middle.y + sin * along + cos * across;
        const own = { x: s.x + cos * far * t, y: s.y + sin * far * t };
        path.push({ x: own.x + (x - own.x) * together, y: own.y + (y - own.y) * together });
      }
      this.paths[i] = path;
      this.waits[i] = s.wait;
      this.tints[i].set(...s.color, 1);
      const k = this.koi[i];
      k.setBounds(half.x + 4, half.y + 4);
      k.follow(null);
      k.place(s.x, s.y, Math.atan2(path[1].y - s.y, path[1].x - s.x));
      this.lengths[i] = path.reduce((sum, p, n) => sum + (n ? Math.hypot(p.x - path[n - 1].x, p.y - path[n - 1].y) : 0), 0);
      k.effort = 0.6;
      k.shown = k.sunk = 0;
    });
    return heading;
  }

  /** Away from the touched word, toward wherever the large koi are not. */
  private wayOut(middle: Point, from: Point, half: Point, others: Swimmer[], far: number) {
    const away = Math.atan2(middle.y - from.y, middle.x - from.x);
    const tall = half.y > half.x;
    let best = -Infinity;
    let heading = away;
    for (let i = 0; i < 24; i++) {
      const way = (i / 24) * Math.PI * 2;
      // Slantwise to the row of letters, so they are never nose to tail.
      let score = 0.9 * Math.cos(way - away) - 2.5 * smooth(Math.abs(Math.cos(way)), 0.72, 1);
      const x = middle.x + Math.cos(way) * far;
      const y = middle.y + Math.sin(way) * far;
      score -= 1.2 * Math.max(Math.abs(x) - half.x + (tall ? 0.6 : 1.4), 0) + 1.2 * Math.max(Math.abs(y) - half.y + 1.2, 0);
      for (const k of others) {
        for (const t of [0.35, 0.6, 0.85]) {
          const later = (1 + 3 * t) * k.speed;
          const d = Math.hypot(
            k.x + Math.cos(k.heading) * later - middle.x - Math.cos(way) * far * t,
            k.y + Math.sin(k.heading) * later - middle.y - Math.sin(way) * far * t,
          );
          score -= 1.7 * (1 - smooth(d, 1, 4)) * (1 - k.depth * 0.4);
        }
      }
      if (score > best) {
        best = score;
        heading = way;
      }
    }
    return heading;
  }

  update(dt: number) {
    if (!this.out) return;
    this.clock += dt;
    this.koi.slice(0, this.count).forEach((k, i) => {
      const age = this.clock - this.waits[i];
      if (age < 0) return;
      k.shown = smooth(age, 0.05, 0.6);
      // The first to form set off first, and the rest join them on the way.
      const under = this.clock - this.waits[i] * 0.8;
      k.sunk = clamp((under - 2.7 - 0.12 * (i % 4)) / 1.5, 0, 1);
      const speed = (this.lengths[i] / TRIP) * (0.12 + 0.88 * smooth(under, 0.25, 1.1)) * (1 - 0.35 * k.sunk);
      k.speed = speed;
      k.follow({ path: this.paths[i], speed });
      k.update(dt, ALONE);
    });
  }
}

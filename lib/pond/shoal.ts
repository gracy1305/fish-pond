import { Vector4 } from "three";
import { clamp, seeded, smooth } from "./random";
import type { Look } from "./school";
import { Swimmer } from "./swim";
import { ahead, bezier, lengthOf, type Point } from "./way";

/** Where a small koi begins, the colour of its letter, and how long until the ripple gets there. */
export type Start = Point & { color: [number, number, number]; wait: number };

/** One for each letter of "How's today?", in reading order. The same koi as in the pond, only small. */
export const SMALL: (Look & { art: string })[] = [
  { art: "kohaku" },
  { art: "sanke", mirror: true },
  { art: "tancho" },
  { art: "showa" },
  { art: "kohaku", mirror: true },
  { art: "ogon" },
  { art: "bekko" },
  { art: "kohaku" },
  { art: "sanke" },
  { art: "tancho", mirror: true },
];
/** Small, but large enough to see whose markings they have. */
const LENGTH = 1.24;
const ALONE = { koi: [], visitor: null };

type Trip = { wait: number; path: Point[]; length: number; lasts: number; hidden: boolean };

/** The small koi the letters turn into. Each leaves on its own, for the lily pads or the deep. */
export class Shoal {
  readonly koi: Swimmer[];
  readonly tints: Vector4[];
  private trips: Trip[] = [];
  private clock = Infinity;
  private ends = 0;
  private random = seeded(23);

  constructor() {
    this.koi = SMALL.map(() => new Swimmer({ length: LENGTH * (0.92 + 0.18 * this.random()), depth: 0.22, pace: 1, curiosity: 0 }, this.random));
    this.tints = this.koi.map(() => new Vector4(1, 1, 1, 1));
    this.koi.forEach((k) => (k.shown = 0));
  }

  get out() {
    return this.clock < this.ends;
  }

  /** Narrow screens have smaller koi. */
  set scale(scale: number) {
    this.koi.forEach((k, i) => (k.length = LENGTH * scale * (0.92 + 0.18 * ((i * 0.618) % 1))));
  }

  /** Slow 1 is the usual; more takes longer. Pads are where they can hide. */
  release(starts: Start[], half: Point, pads: Point[], slow = 1) {
    const { random } = this;
    const n = Math.min(starts.length, this.koi.length);
    this.clock = 0;
    this.trips = [];
    const used = new Map<Point, number>();
    const middle = starts.reduce((sum, s) => sum + s.x, 0) / (n || 1);
    const wide = Math.max(...starts.map((s) => Math.abs(s.x - middle)), 1);
    const first = random() * Math.PI * 2;
    starts.slice(0, n).forEach((s, i) => {
      // Every one its own way, all round, with the outer letters tending outward.
      const round = first + i * 2.4 + (random() - 0.5) * 0.7;
      const way = Math.atan2(Math.sin(round), Math.cos(round) + ((s.x - middle) / wide) * 0.8);
      let to: Point | null = null;
      let best = 0.62;
      for (const pad of pads) {
        const off = Math.abs(Math.atan2(Math.sin(Math.atan2(pad.y - s.y, pad.x - s.x) - way), Math.cos(Math.atan2(pad.y - s.y, pad.x - s.x) - way)));
        const d = Math.hypot(pad.x - s.x, pad.y - s.y);
        const cost = off + Math.max(d - 7.5, 0) * 0.2 + (used.get(pad) ?? 0) * 0.45;
        if (d > 2.5 && cost < best) {
          best = cost;
          to = pad;
        }
      }
      const hidden = to !== null;
      if (to) {
        used.set(to, (used.get(to) ?? 0) + 1);
        to = { x: to.x + (random() - 0.5) * 0.8, y: to.y + (random() - 0.5) * 0.8 };
      } else {
        const far = ahead(s, way, 3.4 + 2.6 * random());
        to = { x: clamp(far.x, -half.x + 0.9, half.x - 0.9), y: clamp(far.y, -half.y + 0.9, half.y - 0.9) };
      }
      const straight = Math.atan2(to.y - s.y, to.x - s.x);
      const d = Math.hypot(to.x - s.x, to.y - s.y);
      // Round to where it is going in a curve of its own, some wide and some nearly none.
      const curl = (random() < 0.5 ? -1 : 1) * (0.25 + 0.85 * random());
      const path = bezier([s, ahead(s, straight + curl, d * 0.4), ahead(to, straight - curl * 0.7 + Math.PI, d * 0.36), to]);
      const length = lengthOf(path);
      const lasts = clamp(length / 1.05, 3.6, 6.3) * (0.84 + 0.32 * random()) * slow;
      this.trips.push({ wait: s.wait + random() * 0.3, path, length, lasts, hidden });
      this.tints[i].set(...s.color, 1);
      const k = this.koi[i];
      k.setBounds(half.x + 4, half.y + 4);
      k.follow(null);
      k.place(s.x, s.y, straight + curl);
      k.effort = 0.6;
      k.shown = k.sunk = 0;
    });
    this.ends = Math.max(0, ...this.trips.map((t) => t.wait + t.lasts + 0.8));
  }

  update(dt: number) {
    if (!this.out) return;
    this.clock += dt;
    this.trips.forEach((trip, i) => {
      const k = this.koi[i];
      const age = this.clock - trip.wait;
      if (age < 0) return;
      k.shown = smooth(age, 0.05, 0.6);
      // The letter's colour gathers into the markings.
      this.tints[i].w = 1 - smooth(age, 0.5, 1.7);
      const fades = trip.hidden ? 0.9 : 2;
      k.sunk = clamp((age - trip.lasts + fades) / fades, 0, 1);
      // Gathers way, swims on calmly, and eases as it goes under.
      const speed = (trip.length / (trip.lasts - 0.9)) * (0.5 + 0.62 * smooth(age, 0, 0.6)) * (1 - 0.3 * k.sunk);
      k.speed = speed;
      k.follow({ path: trip.path, speed });
      k.update(dt, ALONE);
    });
  }
}

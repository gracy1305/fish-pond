import { clamp } from "./random";
import type { Swimmer } from "./swim";

/** Long, easy curves for koi that have somewhere to be. */
export type Point = { x: number; y: number };

export const bezier = (p: Point[], steps = 120): Point[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const u = 1 - t;
    const mix = (k: "x" | "y") => u ** 3 * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t ** 3 * p[3][k];
    return { x: mix("x"), y: mix("y") };
  });

export const lengthOf = (path: Point[]) => path.reduce((sum, p, i) => sum + (i ? Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0), 0);

export const ahead = (p: Point, way: number, far: number): Point => ({ x: p.x + Math.cos(way) * far, y: p.y + Math.sin(way) * far });

/** How far each point still is from the one at this place in the list. */
export const lengthsLeft = (path: Point[], end: number) => {
  const left = path.slice(0, end + 1).map(() => 0);
  for (let i = end - 1; i >= 0; i--) left[i] = left[i + 1] + Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y);
  return left;
};

/** A path made perfectly smooth, to be swum exactly: evenly spaced points, no sudden bends. */
export class Track {
  static readonly STEP = 0.05;
  readonly points: Point[] = [];
  readonly length: number;

  constructor(path: Point[], soft = 0.7) {
    const even: Point[] = [path[0]];
    let need = Track.STEP;
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]];
      const far = Math.hypot(b.x - a.x, b.y - a.y);
      let on = need;
      for (; on <= far; on += Track.STEP) even.push({ x: a.x + ((b.x - a.x) * on) / far, y: a.y + ((b.y - a.y) * on) / far });
      need = on - far;
    }
    // Each point becomes the middle of its neighbours, twice, so the bends begin and end gently.
    const wide = Math.round(soft / Track.STEP);
    const ease = (p: Point[]) =>
      p.map((_, i) => {
        const w = Math.min(wide, i, p.length - 1 - i);
        let [x, y] = [0, 0];
        for (let n = i - w; n <= i + w; n++) {
          x += p[n].x;
          y += p[n].y;
        }
        return { x: x / (2 * w + 1), y: y / (2 * w + 1) };
      });
    this.points = ease(ease(even));
    this.length = (this.points.length - 1) * Track.STEP;
  }

  at(far: number): Point & { heading: number } {
    const last = this.points.length - 1;
    const i = clamp(far / Track.STEP, 0, last - 0.001);
    const n = Math.floor(i);
    const [a, b] = [this.points[n], this.points[n + 1]];
    const [c, d] = [this.points[Math.max(n - 3, 0)], this.points[Math.min(n + 4, last)]];
    return { x: a.x + (b.x - a.x) * (i - n), y: a.y + (b.y - a.y) * (i - n), heading: Math.atan2(d.y - c.y, d.x - c.x) };
  }
}

/** A curve that leaves one way, arrives another, and comes to rest there. */
export class Way {
  readonly path: Point[];
  readonly length: number;
  private left: number[];
  private stop: number;

  constructor(from: Point, leaving: number, to: Point, arriving: number, first = 1, last = first) {
    const curve = bezier([from, ahead(from, leaving, first), ahead(to, arriving + Math.PI, last), to]);
    this.stop = curve.length - 1;
    // It goes on a little past the end, so a resting koi still faces the same way.
    this.path = [...curve, ...Array.from({ length: 20 }, (_, i) => ahead(to, arriving, (i + 1) * 0.15))];
    this.left = lengthsLeft(curve, this.stop);
    this.length = this.left[0];
  }

  /** The points up to where it ends. */
  get curve() {
    return this.path.slice(0, this.stop + 1);
  }

  /** How sharply it bends over the next stretch: 0 is straight. */
  bend(step: number) {
    return sharpest(this.path.slice(Math.min(step, this.stop - 12), Math.min(step, this.stop - 12) + 36).filter((_, i) => i % 4 === 0));
  }

  /** How far there is still to go from this step of the curve. */
  remaining(step: number) {
    return this.left[Math.min(step, this.stop)];
  }
}

/** Slower round the bends, slower and slower as it gets there, and then only its fins move. Says how far is left. Eager 1 is calm. */
export function bring(koi: Swimmer, way: Way, brisk: number, eager = 1, effort?: number, nimble?: number) {
  const left = way.remaining(koi.step);
  // A koi coasts for a while, so it has to ease off early.
  const easing = 0.45 * eager * left - 0.95 * koi.speed;
  koi.follow({ path: way.path, speed: clamp(Math.min(easing, (0.62 * eager ** 0.5) / Math.max(way.bend(koi.step), 0.01)), 0.012, brisk), effort, nimble });
  return left;
}

/** The sharpest turn along some points, as one over its radius. */
export const sharpest = (p: Point[]) => {
  let most = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const a = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x);
    const b = Math.atan2(p[i + 1].y - p[i].y, p[i + 1].x - p[i].x);
    const step = (Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y) + Math.hypot(p[i + 1].x - p[i].x, p[i + 1].y - p[i].y)) / 2;
    most = Math.max(most, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) / Math.max(step, 0.02));
  }
  return most;
};

/** Somewhere to end up, facing this way. The less it costs, the better it suits. */
export type Goal<T> = { at: Point; heading: number; cost: number; as: T };

/** The easiest curve to any of these places that a body this long can really swim, and in view. */
export function easiest<T>(from: Point, leaving: number, goals: Goal<T>[], length: number, half: Point): { way: Way; cost: number; as: T } {
  const gentle = 1 / (length * 0.42 + 0.2);
  const edge = { x: half.x - 0.3 - length * 0.16, y: half.y - 0.3 - length * 0.16 };
  let best = { cost: Infinity, first: 1, last: 1, goal: goals[0] };
  for (const goal of goals) {
    for (const first of [0.6, 1.6, 3, 4.6, 6.5]) {
      for (const last of [0.6, 1.6, 3, 4.6]) {
        const path = bezier([from, ahead(from, leaving, first), ahead(goal.at, goal.heading + Math.PI, last), goal.at], 24);
        const out = path.reduce((sum, q) => sum + Math.max(Math.abs(q.x) - edge.x, 0) + Math.max(Math.abs(q.y) - edge.y, 0), 0);
        const cost = goal.cost + lengthOf(path) + 9 * Math.max(sharpest(path) / gentle - 1, 0) + 2.5 * out;
        if (cost < best.cost) best = { cost, first, last, goal };
      }
    }
  }
  const { goal } = best;
  return { way: new Way(from, leaving, goal.at, goal.heading, best.first, best.last), cost: best.cost, as: goal.as };
}

import type { Post } from "./post";
import { clamp, smooth } from "./random";
import type { School } from "./school";
import type { Swimmer } from "./swim";
import type { Turns } from "./turns";
import { easiest, Track, type Goal, type Point } from "./way";

/** Where the page puts the small "yours", as shares of the pond, and whether it can be seen. */
export type Yours = { x: number; y: number; there: boolean };

/** How long "yours" stays once the koi is in the middle, in seconds. */
const STAYS = 4.4;
/** For this much longer a tap on it still opens its letter. */
const KNOWN = 12;
/** It is in the middle by then, however far it was. */
const SOONEST = 1.3;
const LATEST = 2.9;
/** How long it takes to go down, when only a part of it could be seen. */
const DOWN = 0.25;
/** Straight on past the end of its way, where it hangs and drifts. */
const ON = 2.85;

type Trip = { track: Track; far: number; from: number; takes: number; age: number; gone: number };

/**
 * This visitor's own koi. It swims like all the others, and nothing marks it. Only when it is looked
 * for does it come to the middle, say "yours" for a moment, and swim off again.
 */
export class Own {
  private koi: Swimmer | null = null;
  private trip: Trip | null = null;
  /** Out of sight, or on its way there, before it swims in from the side. */
  private under = false;
  private stays = 0;
  private known = 0;
  /** Nobody is choosing or playing. */
  free = true;
  readonly yours: Yours = { x: 0, y: 0, there: false };
  /** Told when there is a koi to find, or no longer. */
  onHas: () => void = () => {};

  constructor(private school: School, private post: Post, private turns: Turns, private plants: () => (Point & { reach: number })[]) {}

  /** This one is theirs from now on. */
  has(koi: Swimmer | null) {
    this.let();
    this.koi = koi;
    this.onHas();
  }

  get swimmer() {
    return this.koi;
  }

  /** It has just been found, so a tap on it opens its letter. */
  get found() {
    return this.known > 0 && this.free && !this.post.readable;
  }

  /** On its way to the middle, or there. */
  get looking() {
    return this.under || this.trip !== null;
  }

  /** Bring it to the middle, to be looked at. It always comes, and always as soon. */
  find(half: Point) {
    const { koi } = this;
    if (!koi || !this.free) return false;
    this.known = KNOWN;
    // Asked again: it is already coming, or stays a little longer.
    this.stays = STAYS;
    if (this.looking) return true;
    // A letter that is on its way can wait.
    this.post.aside(true);
    const changing = this.turns.finish(koi);
    if (changing || this.hidden(koi, half)) this.under = true;
    else this.go(half);
    return true;
  }

  private hidden(koi: Swimmer, half: Point) {
    if (koi.sunk > 0.2 || koi.dive > 0.4) return true;
    const body = [0.15, -0.12, -0.4].map((s) => ({ x: koi.x + Math.cos(koi.heading) * koi.length * s, y: koi.y + Math.sin(koi.heading) * koi.length * s }));
    const plants = this.plants();
    return body.filter((b) => Math.abs(b.x) > half.x || Math.abs(b.y) > half.y || plants.some((p) => Math.hypot(b.x - p.x, b.y - p.y) < p.reach * 0.9)).length >= 2;
  }

  /** Just outside the nearest edge, facing in. */
  private atEdge(koi: Swimmer, half: Point) {
    const out = koi.length * 0.3 + 0.1;
    const [toX, toY] = [half.x - Math.abs(koi.x), half.y - Math.abs(koi.y)];
    const side = (v: number) => (v < 0 ? -1 : 1);
    const at =
      toX < toY
        ? { x: side(koi.x) * (half.x + out), y: clamp(koi.y, -half.y * 0.45, half.y * 0.45) }
        : { x: clamp(koi.x, -half.x * 0.45, half.x * 0.45), y: side(koi.y) * (half.y + out) };
    koi.place(at.x, at.y, Math.atan2(-at.y, -at.x));
    koi.speed = 2.6;
    koi.effort = 0.8;
    koi.sunk = koi.dive = 0;
  }

  private go(half: Point) {
    const koi = this.koi!;
    const goals: Goal<null>[] = Array.from({ length: 16 }, (_, i) => {
      const heading = (i / 16) * Math.PI * 2;
      return { at: { x: Math.cos(heading) * 0.22 * koi.length, y: 0.06 * half.y + Math.sin(heading) * 0.22 * koi.length }, heading, cost: 0.8 * Math.abs(Math.sin(heading)), as: null };
    });
    const { way } = easiest(koi, koi.heading, goals, koi.length, { x: half.x + koi.length, y: half.y + koi.length });
    const track = new Track(way.path);
    const far = Math.max(track.length - ON, 0.3);
    koi.follow(null);
    koi.ridden = true;
    this.trip = { track, far, from: koi.speed, takes: clamp(far / 3.3, SOONEST, LATEST), age: 0, gone: 0 };
  }

  /** The pond has another size now. */
  resize() {
    if (this.looking) this.let();
  }

  /** Back to swimming as it likes. */
  let() {
    if (this.looking) {
      if (this.koi) {
        this.koi.ridden = false;
        this.koi.sunk = 0;
        this.koi.setOff();
      }
      this.school.clearing = null;
      this.post.aside(false);
    }
    this.under = false;
    this.trip = null;
    this.yours.there = false;
  }

  /** Its letter. */
  open(words: Parameters<Post["openMine"]>[1], from: string) {
    if (!this.koi) return false;
    this.let();
    this.known = 0;
    return this.post.openMine(this.koi, words, from);
  }

  update(dt: number, half: Point) {
    const { koi, yours, trip } = this;
    if (!koi) return;
    if (this.looking) {
      if (!this.free) {
        this.let();
        this.known = 0;
        return;
      }
      this.post.wait();
      // The others leave it the middle, so there is no doubt which one it is.
      this.school.clearing = { x: 0, y: 0, halfWidth: koi.length * 0.75, halfHeight: koi.length * 0.75 };
    }
    if (this.under) {
      koi.sunk = Math.min(koi.sunk + dt / DOWN, 1);
      if (Math.max(koi.sunk, koi.dive) < 1) return;
      this.under = false;
      this.atEdge(koi, half);
      this.go(half);
    } else if (trip) {
      trip.age += dt;
      const { far, from, takes } = trip;
      const u = Math.min(trip.age / takes, 1);
      // From the speed it had, up, and then slower and slower until only its fins move.
      const m = Math.min(from * takes, 2.4 * far);
      const at = u < 1 ? far * (3 * u * u - 2 * u ** 3) + m * (u ** 3 - 2 * u * u + u) + 0.06 * takes * (u ** 3 - u * u) : trip.gone + 0.06 * dt;
      const speed = Math.max((at - trip.gone) / dt, 0.05);
      trip.gone = Math.max(at, trip.gone);
      koi.ride(trip.track.at(trip.gone), speed, 0.14 + 0.3 * smooth(speed, 0, 1.5) + 0.1 * speed, dt);
      yours.there = u > 0.9;
      if (u >= 1) this.stays -= dt;
      if (this.stays < 0) this.let();
    } else if (this.known > 0) {
      this.known -= dt;
      // The question comes back once its koi has had a moment to swim off.
      if (this.known > KNOWN - 3) this.post.wait();
    }
    if (!yours.there) return;
    // Below it, whichever way it lies, so the word is never on the koi.
    const middle = { x: koi.x - Math.cos(koi.heading) * koi.length * 0.22, y: koi.y - Math.sin(koi.heading) * koi.length * 0.22 };
    const reach = Math.abs(Math.sin(koi.heading)) * koi.length * 0.5 + Math.abs(Math.cos(koi.heading)) * koi.length * 0.2 + 0.36;
    yours.x = clamp((middle.x / half.x + 1) / 2, 0.06, 0.94);
    yours.y = clamp((1 - (middle.y - reach) / half.y) / 2, 0.04, 0.96);
  }
}

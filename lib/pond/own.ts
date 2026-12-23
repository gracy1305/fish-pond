import type { Post } from "./post";
import { clamp } from "./random";
import type { School } from "./school";
import type { Swimmer } from "./swim";
import { bring, easiest, type Goal, type Point, type Way } from "./way";

/** Where the page puts the small "yours", as shares of the pond, and whether it can be seen. */
export type Yours = { x: number; y: number; there: boolean };

/** How long "yours" stays once the koi is in the middle, in seconds. */
const STAYS = 4;
/** For this much longer a tap on it still opens its letter. */
const KNOWN = 12;

/**
 * This visitor's own koi. It swims like all the others, and nothing marks it. Only when it is looked
 * for does it come to the middle, say "yours" for a moment, and swim off again.
 */
export class Own {
  private koi: Swimmer | null = null;
  private way: Way | null = null;
  private stays = 0;
  private known = 0;
  private wanted = false;
  /** Nobody is reading, choosing or playing. */
  free = true;
  readonly yours: Yours = { x: 0, y: 0, there: false };

  constructor(private school: School, private post: Post) {}

  /** This one is theirs from now on. */
  has(koi: Swimmer | null) {
    this.let();
    this.koi = koi;
  }

  get swimmer() {
    return this.koi;
  }

  /** It has just been found, so a tap on it opens its letter. */
  get found() {
    return this.known > 0 && this.free && !this.post.active;
  }

  /** Bring it to the middle, to be looked at. */
  find(half: Point) {
    const { koi } = this;
    // Still on its way out from under its pad: then it comes as soon as it is there.
    this.wanted = !!koi && koi.sunk > 0.6;
    if (!koi || this.wanted) return;
    const goals: Goal<null>[] = Array.from({ length: 12 }, (_, i) => {
      const heading = (i / 12) * Math.PI * 2;
      return { at: { x: Math.cos(heading) * 0.22 * koi.length, y: 0.06 * half.y + Math.sin(heading) * 0.22 * koi.length }, heading, cost: 1.6 * Math.abs(Math.sin(heading)), as: null };
    });
    this.way = easiest(koi, koi.heading, goals, koi.length, half).way;
    this.stays = STAYS;
    this.known = KNOWN;
  }

  /** Back to swimming as it likes. */
  let() {
    if (this.way) {
      this.koi?.follow(null);
      this.school.clearing = null;
    }
    this.wanted = false;
    this.way = null;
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
    const { koi, yours } = this;
    if (koi && this.way) {
      if (!this.free || this.post.active) {
        this.let();
        this.known = 0;
      } else {
        const left = bring(koi, this.way, 2.2, 1.3);
        yours.there = left < 0.5;
        // The others leave it the middle, so there is no doubt which one it is.
        this.school.clearing = { x: 0, y: 0, halfWidth: koi.length * 0.75, halfHeight: koi.length * 0.75 };
        if (yours.there) this.stays -= dt;
        this.post.wait();
        if (this.stays < 0) this.let();
      }
    } else if (this.wanted) {
      this.post.wait();
      if (!this.free || this.post.active) this.wanted = false;
      else if (koi && koi.sunk <= 0.6) this.find(half);
    } else if (this.known > 0) {
      this.known -= dt;
      // The question comes back once its koi has had a moment to swim off.
      if (this.known > KNOWN - 3) this.post.wait();
    }
    if (!koi || !yours.there) return;
    // Below it, whichever way it lies, so the word is never on the koi.
    const middle = { x: koi.x - Math.cos(koi.heading) * koi.length * 0.22, y: koi.y - Math.sin(koi.heading) * koi.length * 0.22 };
    const reach = Math.abs(Math.sin(koi.heading)) * koi.length * 0.5 + Math.abs(Math.cos(koi.heading)) * koi.length * 0.2 + 0.36;
    yours.x = clamp((middle.x / half.x + 1) / 2, 0.06, 0.94);
    yours.y = clamp((1 - (middle.y - reach) / half.y) / 2, 0.04, 0.96);
  }
}

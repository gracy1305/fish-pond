import type { PlaneGeometry, Scene, Texture, IUniform } from "three";
import type { Post } from "./post";
import { Lotus } from "./post";
import { clamp } from "./random";
import type { School } from "./school";
import { Sprite } from "./sheet";
import type { Swimmer } from "./swim";
import { bring, easiest, type Goal, type Point, type Way } from "./way";

/** Where the page puts the small "yours", as shares of the pond, and whether it can be seen. */
export type Yours = { x: number; y: number; there: boolean; said: boolean };

/** How long "yours" is there, and how long it is not, in seconds. */
const SAID = 5;
const QUIET = 13;

/**
 * This visitor's own koi. It swims with its bud, says "yours" now and then, and comes to the middle
 * when it is looked for.
 */
export class Own {
  private koi: Swimmer | null = null;
  private lotus: Lotus;
  private clock = 0;
  private way: Way | null = null;
  /** Stays in the middle this much longer. */
  private stays = 0;
  /** Nobody is reading, choosing or playing. */
  free = true;
  readonly yours: Yours = { x: 0, y: 0, there: false, said: false };

  constructor(private school: School, private post: Post, scene: Scene, art: (name: string) => Texture, shared: Record<string, IUniform>, square: PlaneGeometry) {
    this.lotus = new Lotus((name, tone, lift) => new Sprite(scene, square, art(name), shared, tone, lift));
    this.lotus.order = 6.4;
  }

  /** This one is theirs from now on. It says so soon. */
  has(koi: Swimmer | null) {
    this.koi?.follow(null);
    this.koi = koi;
    this.way = null;
    this.clock = QUIET - 4;
    this.lotus.leave();
  }

  get swimmer() {
    return this.koi;
  }

  /** Bring it to the middle, to be looked at. */
  find(half: Point) {
    const { koi } = this;
    if (!koi || koi.sunk > 0.6) return;
    const goals: Goal<null>[] = Array.from({ length: 12 }, (_, i) => {
      const heading = (i / 12) * Math.PI * 2;
      return { at: { x: Math.cos(heading) * 0.22 * koi.length, y: 0.1 * half.y + Math.sin(heading) * 0.22 * koi.length }, heading, cost: 0.8 * Math.abs(Math.sin(heading)), as: null };
    });
    this.way = easiest(koi, koi.heading, goals, koi.length, half).way;
    this.stays = 7;
  }

  /** Back to swimming as it likes. */
  let() {
    if (this.way) this.koi?.follow(null);
    this.way = null;
  }

  /** Its letter, out of its bud. */
  open(words: Parameters<Post["openMine"]>[2], from: string) {
    const { koi, lotus } = this;
    if (!koi || lotus.shown < 0.5) return false;
    this.let();
    if (!this.post.openMine(koi, lotus, words, from)) return false;
    // The post has its flower now; a new bud comes once the letter is away.
    lotus.shown = lotus.shownTo = 0;
    lotus.koi = null;
    return true;
  }

  update(dt: number, half: Point) {
    const { koi, lotus, yours } = this;
    const here = !!koi && koi.sunk < 0.3 && koi.dive < 0.4 && this.free && !this.post.active;
    if (koi && here && !lotus.koi && lotus.shown === 0) lotus.join(koi, koi.heading > 0 ? 1 : -1, 0, clamp(koi.length * 0.33, 0.8, 1.1));
    if (!here && lotus.koi) lotus.leave();
    lotus.update(dt, half, this.school.keep);
    if (koi && this.way) {
      if (!this.free || this.post.active) this.let();
      else {
        const left = bring(koi, this.way, 2.2, 1.3);
        if (left < 0.5) this.stays -= dt;
        if (this.stays < 0) this.let();
      }
    }
    this.clock += dt;
    if (this.clock > SAID + QUIET) this.clock = 0;
    const looked = this.way !== null;
    yours.there = here && lotus.shown > 0.5;
    // The word goes on the far side of the bud, so it never lies on the koi.
    const [dx, dy] = koi ? [lotus.x - koi.x, lotus.y - koi.y] : [0, -1];
    const far = Math.hypot(dx, dy) || 1;
    const word = { x: lotus.x + (dx / far) * (lotus.size * 0.5 + 0.42), y: lotus.y + (dy / far) * (lotus.size * 0.5 + 0.24) };
    yours.said = yours.there && (looked || this.clock > QUIET) && !this.school.keep.near(word.x, word.y, 0.1) && Math.abs(word.x) < half.x - 0.6 && Math.abs(word.y) < half.y - 0.4;
    yours.x = clamp((word.x / half.x + 1) / 2, 0.06, 0.94);
    yours.y = clamp((1 - word.y / half.y) / 2, 0.04, 0.96);
  }

  dispose() {
    this.lotus.sprites.forEach((s) => s.dispose());
  }
}

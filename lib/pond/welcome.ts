import type { Floating } from "./floating";
import type { Clearing } from "./keep";
import { clamp, type Random } from "./random";
import type { School } from "./school";
import type { Swimmer } from "./swim";
import { ahead, bezier, type Point } from "./way";
import { HELLO, type Letter, type Words } from "./words";

/** When the Kohaku reaches the welcome, in seconds. By then it has been read. */
const PASSES = 3.3;
/** How fast it swims past. */
const PASS = { wide: 2.75, tall: 2.2 };
/** When the first of the others comes in, and the last. */
const COMING = [0.9, 4.4];
/** For someone who has been here before, all of it takes about two seconds. */
const AGAIN = { coming: [0, 0.9], pads: 1.7, pace: 2.6 };

type Guest = { koi: Swimmer; wait: number; to: Point; speed: number; stage: "outside" | "coming" | "here" };

/** Empty water at first. Then "hi, i'm gracy", the koi one by one, the lily pads, and the Kohaku that takes the words with it. */
export class Welcome {
  private clock = 0;
  private guests: Guest[] = [];
  private starts = 0;
  private swims = false;
  /** The question may come up now. */
  ready = false;
  /** Seconds since then. */
  private since = 0;
  private over = false;

  constructor(
    private school: School,
    private words: Words,
    private floats: Floating[],
    /** Someone has been here before: no words, and all of it sooner. */
    readonly brief: boolean,
    private random: Random,
  ) {}

  /** The words come up as soon as there is water. */
  static greet(words: Words) {
    HELLO.forEach((line, n) => words.of(line).forEach((l, i) => words.raise(l, 0.25 + n * 0.75 + i * (n ? 0.014 : 0.05), 0.05, 0)));
  }

  /** Everyone waits outside. Head start: how long the words have been there already. */
  begin(half: Point, path: Point[], clearing: Clearing, start = 0) {
    const { school, random, brief, words } = this;
    const { kohaku } = school;
    this.clock = Math.min(start, COMING[0]);
    // Without a welcome to pass, the Kohaku simply comes in with the others.
    const others = school.koi.filter((k) => brief || k !== kohaku);
    const [first, last] = brief ? AGAIN.coming : COMING;
    // In no order anyone could guess.
    const order = others.map((_, i) => i).sort(() => random() - 0.5);
    this.guests = others.map((koi, i) => {
      const wait = first + ((last - first) * order[i]) / Math.max(others.length - 1, 1) + (brief ? 0 : 0.25 * random());
      const to = { x: koi.x, y: koi.y };
      koi.follow(null);
      koi.place((to.x < 0 ? -1 : 1) * (half.x + 2 * koi.length), to.y, 0);
      koi.ridden = true;
      return { koi, wait, to, speed: brief ? AGAIN.pace : 1.55 + 0.45 * random(), stage: "outside" };
    });
    const pads = this.floats.filter((f) => f.there);
    pads.forEach((f) => f.come(brief ? 0.1 * random() : 0.7 + 1.9 * random(), brief ? AGAIN.pads : 3.1 + 0.7 * random()));

    this.half = half;
    this.clearing = clearing;
    if (brief) {
      this.swims = this.ready = true;
      return;
    }
    const [a, b] = [path[0], path[1]];
    kohaku.follow(null);
    kohaku.place(a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x));
    kohaku.ridden = true;
    this.path = path;
    this.pass = half.x > 6 ? PASS.wide : PASS.tall;
    const box = words.box("more");
    this.starts = Math.max(PASSES - (box.left - a.x) / this.pass, 0);
  }
  private path: Point[] = [];
  private half: Point = { x: 1, y: 1 };
  private clearing: Clearing | null = null;
  private pass = 1;
  /** Where the others are going. */
  private taken: Point[] = [];

  /** In along a curve of its own, to the place it was given, or beside the words if that is where they are. */
  private wayIn({ koi, to: wish }: Guest) {
    const { half, random, school } = this;
    const words = [...school.keep.texts, ...(this.clearing ? [this.clearing] : [])];
    const over = (p: Point) => words.reduce((sum, w) => sum + Math.max(1.3 - Math.hypot(Math.max(Math.abs(p.x - w.x) - w.halfWidth, 0), Math.max(Math.abs(p.y - w.y) - w.halfHeight, 0)), 0), 0);
    const curve = (to: Point) => {
      const from = this.outside(to, half, koi.length);
      const way = Math.atan2(to.y - from.y, to.x - from.x);
      const far = Math.hypot(to.x - from.x, to.y - from.y);
      const curl = (random() < 0.5 ? -1 : 1) * (0.25 + 0.4 * random());
      return { from, heading: way + curl * 0.7, path: bezier([from, ahead(from, way + curl * 0.7, far * 0.35), ahead(to, way - curl + Math.PI, far * 0.35), to], 40) };
    };
    // Of many ways in, the one that crosses the fewest words, and ends where nobody else is going.
    let best = curve(wish);
    let least = Infinity;
    for (let n = 0; n < 70; n++) {
      const to = n ? { x: (random() * 2 - 1) * (half.x - 1.2), y: (random() * 2 - 1) * (half.y - 1.2) } : wish;
      const one = curve(to);
      const crossed = one.path.reduce((sum, p, i) => sum + (i % 4 ? 0 : over(p)), 0);
      const crowd = this.taken.reduce((sum, t) => sum + Math.max(3.6 - Math.hypot(t.x - to.x, t.y - to.y), 0), 0);
      const cost = 4 * over(to) + 1.2 * crossed + 1.6 * crowd + 0.25 * Math.hypot(to.x - wish.x, to.y - wish.y);
      if (cost < least) [least, best] = [cost, one];
    }
    this.taken.push(best.path[best.path.length - 1]);
    koi.place(best.from.x, best.from.y, best.heading);
    return best.path;
  }

  /** Just beyond the nearest edge, a little along from where it is going. */
  private outside(to: Point, half: Point, length: number): Point {
    const out = length * 0.8 + 0.3;
    const along = (this.random() - 0.5) * 3;
    const across = half.x - Math.abs(to.x) < half.y - Math.abs(to.y);
    return across
      ? { x: (to.x < 0 ? -1 : 1) * (half.x + out), y: clamp(to.y + along, -half.y * 0.8, half.y * 0.8) }
      : { x: clamp(to.x + along, -half.x * 0.8, half.x * 0.8), y: (to.y < 0 ? -1 : 1) * (half.y + out) };
  }

  private letters(): Letter[] {
    return this.brief ? [] : HELLO.flatMap((line) => this.words.of(line)).filter((l) => l.down === Infinity && l.up < Infinity);
  }

  /** Nobody has to wait for it: the words go at once, and whoever is still outside hurries. */
  skip() {
    if (this.over || this.ready) return;
    this.ready = true;
    for (const l of this.letters()) this.words.trail(l, 0.12, 0.02);
    for (const f of this.floats) f.hasten();
    this.guests.filter((g) => g.stage === "outside").sort((a, b) => a.wait - b.wait).forEach((g, i) => (g.wait = Math.min(g.wait, this.clock + 0.12 * i)));
    if (!this.swims) this.starts = Math.min(this.starts, this.clock);
  }

  /** Everyone is here. */
  get done() {
    return this.over;
  }

  update(dt: number) {
    if (this.over) return;
    this.clock += dt;
    if (this.ready) this.since += dt;
    const { kohaku } = this.school;
    const enter = (koi: Swimmer, path: Point[], speed: number) => {
      koi.ridden = false;
      koi.speed = speed;
      koi.effort = 0.7;
      koi.follow({ path, speed });
    };
    if (!this.swims && this.clock >= this.starts) {
      this.swims = true;
      enter(kohaku, this.path, this.pass);
    }
    for (const g of this.guests) {
      if (g.stage === "outside" && this.clock >= g.wait) {
        g.stage = "coming";
        enter(g.koi, this.wayIn(g), g.speed);
      } else if (g.stage === "coming") {
        // Another errand may have come up in the meantime.
        if (!g.koi.guided) g.stage = "here";
        else if (g.koi.arrived || this.clock > g.wait + 7) {
          g.koi.follow(null);
          g.koi.setOff();
          g.stage = "here";
        }
      }
    }
    const letters = this.letters();
    if (letters.length && this.swims) {
      // Each letter goes with the water behind its head.
      const at = ahead(kohaku, kohaku.heading, -kohaku.length * 0.06);
      const pull = kohaku.speed / this.pass;
      for (const l of letters) {
        if (at.x < l.x && this.since < 0.3 + 0.25 * (l.x - at.x)) continue;
        const side = clamp((l.y - at.y) / 1.2, -1, 1);
        const own = Math.sin(l.x * 5.3 + l.y * 3.1);
        this.words.trail(l, (0.62 + 0.22 * own) * pull, -0.2 * side + 0.1 * Math.cos(l.x * 4.1));
      }
      const { left, right } = this.words.box("more");
      if (at.x > left + (right - left) * 0.5) this.ready = true;
    }
    // Whatever happens, nobody is kept waiting.
    if (this.clock > PASSES + 4.5) this.skip();
    if (this.ready && this.swims && this.guests.every((g) => g.stage === "here")) this.over = true;
  }
}

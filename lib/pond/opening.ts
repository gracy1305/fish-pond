import type { Ring } from "./floating";
import { clamp } from "./random";
import type { School } from "./school";
import type { Clearing } from "./swim";
import { CHOICES, type Choice, type Line, type Words } from "./words";

/** What the page should offer: the choices, nothing, or the small question at the bottom. */
export type Phase = "arriving" | "asking" | "gone" | "resting";

/** How long the question waits for an answer, in seconds. */
export const PATIENCE = 20;

type Point = { x: number; y: number };

const bezier = (p: Point[], from = 0, to = 1): Point[] =>
  Array.from({ length: 121 }, (_, i) => {
    const t = from + ((to - from) * i) / 120;
    const u = 1 - t;
    const mix = (k: "x" | "y") => u ** 3 * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t ** 3 * p[3][k];
    return { x: mix("x"), y: mix("y") };
  });

/** The question's whole visit: up in the Kohaku's wake, afloat, and down again. */
export class Opening {
  phase: Phase = "arriving";
  /** Small rings that open under a word. */
  readonly rings: Ring[] = [];
  private clock = 0;
  private stage: "waiting" | "crossing" | "clearing" | "choices" | "afloat" | "leaving" | "done" = "waiting";
  private brief = false;
  private quiet = 0;
  private nextRing = 0;
  private path: Point[] = [];
  private half = { x: 0, y: 0 };
  private keepClear = true;

  constructor(
    private school: School,
    private words: Words,
    private say: (phase: Phase) => void,
    private touch: (x: number, y: number) => void,
  ) {}

  resize(halfWidth: number, halfHeight: number) {
    const turned = this.half.x !== 0 && Math.abs(this.half.x - halfWidth) > 0.3;
    this.half = { x: halfWidth, y: halfHeight };
    this.words.layout(halfWidth, halfHeight);
    this.path = this.crossing();
    if (this.keepClear) this.school.clearing = this.clearing();
    if (turned) this.skip();
  }

  /** The water the words need, with a little room around them. */
  private clearing(): Clearing {
    const top = this.words.box("question");
    const low = this.words.box("okay");
    const room = 0.6;
    const left = Math.min(top.left, this.words.box("heavy").left);
    const right = Math.max(top.right, this.words.box("good").right);
    return {
      x: (left + right) / 2,
      y: (top.top + low.bottom) / 2,
      halfWidth: (right - left) / 2 + room,
      halfHeight: (top.top - low.bottom) / 2 + room,
    };
  }

  /** One calm curve through the middle, with the words' line at its heart. */
  private crossing(): Point[] {
    const { x, y } = this.half;
    const line = this.words.box("question");
    const at = (line.top + line.bottom) / 2;
    if (x > 6) {
      // In from the left, over the middle, then round to the right and back below the words.
      const far = { x: x * 0.64, y: at - y * 0.22 };
      return [
        ...bezier([
          { x: -x * 1.02, y: at - y * 0.42 },
          { x: -x * 0.36, y: at - y * 0.10 },
          { x: x * 0.56, y: at + y * 0.42 },
          far,
        ]),
        ...bezier([
          far,
          { x: far.x + x * 0.04, y: far.y - y * 0.28 },
          { x: x * 0.52, y: at - y * 0.69 },
          { x: x * 0.10, y: at - y * 0.69 },
        ]).slice(1),
      ];
    }
    // A narrow pond has no room to cross level, so it climbs: in low on the left, out high on the right.
    const far = { x: x * 0.52, y: at + y * 0.42 };
    return [
      ...bezier([
        { x: -x * 0.66, y: at - y * 0.78 },
        { x: -x * 0.86, y: at + y * 0.10 },
        { x: x * 0.62, y: at - y * 0.12 },
        far,
      ]),
      ...bezier([
        far,
        { x: x * 0.48, y: at + y * 0.60 },
        { x: x * 0.24, y: at + y * 0.72 },
        { x: -x * 0.30, y: at + y * 0.70 },
      ]).slice(1),
    ];
  }

  /** Wait at the edge while the other koi settle around the empty middle. */
  prepare(brief: boolean) {
    this.brief = brief;
    const wide = this.half.x > 6;
    const start = this.path[Math.round((wide ? (brief ? 0.6 : 0.17) : brief ? 0.52 : 0.15) * 120)];
    const next = this.path[this.path.indexOf(start) + 1];
    const { kohaku } = this.school;
    kohaku.place(start.x, start.y, Math.atan2(next.y - start.y, next.x - start.x));
    kohaku.follow({ path: this.path, speed: 0.02 });
  }

  begin() {
    this.prepare(this.brief);
    this.clock = 0;
    this.say(this.phase);
  }

  get arriving() {
    return this.phase === "arriving";
  }

  private raiseChoices(wait: number) {
    CHOICES.forEach((line, n) => {
      this.words.of(line).forEach((l, i) => this.words.raise(l, wait + n * 0.32 + i * 0.05, 0, 0));
    });
    this.stage = "choices";
    this.clock = -wait;
  }

  /** Everything up at once, gently, for someone who does not want to wait. */
  skip() {
    if (!this.arriving) return;
    const { kohaku } = this.school;
    if (kohaku.guided && this.stage === "crossing") {
      // Already on its way: it dives out of the way, and comes up again beyond the words.
      const at = this.path.length - 30;
      const [up, next] = [this.path[at], this.path[at + 1]];
      kohaku.dive({ ...up, heading: Math.atan2(next.y - up.y, next.x - up.x) });
    } else if (kohaku.guided) {
      // Not there yet: it hovers where it is until the words have gone.
      kohaku.follow({ path: this.path, speed: 0.02 });
    }
    const waiting = this.words.of("question").filter((l) => !this.words.isUp(l));
    waiting.forEach((l, i) => this.words.raise(l, 0.25 + i * 0.035));
    this.raiseChoices(waiting.length ? 0.95 : 0.2);
    this.enter("asking");
  }

  private enter(phase: Phase) {
    this.phase = phase;
    this.quiet = 0;
    this.say(phase);
  }

  look(line: Line | null) {
    if (this.words.over === line) return;
    this.words.over = line;
    this.nextRing = 0;
  }

  /** The answer itself goes nowhere; for now every one simply shows the pond. */
  choose(choice: Choice) {
    if (this.phase !== "asking" && !this.arriving) return;
    const box = this.words.box(choice);
    const x = (box.left + box.right) / 2;
    const y = (box.top + box.bottom) / 2;
    this.touch(x, y);
    // Each letter goes as the ripple reaches it.
    this.lower((l) => 0.15 + Math.hypot(l.x - x, l.y - y) / 2.3);
    this.enter("gone");
  }

  private lower(wait: (l: { x: number; y: number }) => number) {
    this.look(null);
    if (this.school.kohaku.guided) this.school.kohaku.follow(null);
    for (const line of ["question", ...CHOICES] as Line[]) this.words.sink(line, wait);
    this.stage = "leaving";
    this.clock = 0;
  }

  /** The small question at the bottom was tapped: ask again, once the koi have made room. */
  again() {
    if (this.phase !== "resting") return;
    this.look(null);
    this.words.sink("again", (l) => Math.abs(l.x) * 0.15);
    this.keepClear = true;
    this.school.clearing = this.clearing();
    this.stage = "clearing";
    this.clock = 0;
    this.enter("arriving");
  }

  update(dt: number) {
    this.clock += dt;
    for (const ring of this.rings) ring.age += dt;
    while (this.rings.length && this.rings[0].age > 2.4) this.rings.shift();
    const { kohaku } = this.school;
    const { words } = this;
    if (kohaku.guided) kohaku.pose();

    if (this.stage === "waiting") {
      const pause = this.brief ? 0.4 : 1.3;
      kohaku.follow({ path: this.path, speed: 0.3 });
      if (this.clock > pause) {
        this.stage = "crossing";
        this.clock = 0;
        const line = words.box("question");
        kohaku.follow({ path: this.path, speed: clamp((line.right - line.left) / 3, 1.5, 1.7) });
      }
    } else if (this.stage === "crossing") {
      const tail = kohaku.tail;
      const letters = words.of("question");
      // Each letter comes up where the tail has just been, then settles into its place.
      for (const l of letters) {
        if (!words.isUp(l) && (tail.x > l.x - 0.25 || this.clock > 11)) {
          words.raise(l, 0, 0.12, clamp((tail.y - l.y) * 0.3, -0.45, 0.45));
        }
      }
      if (letters.every((l) => words.isUp(l))) {
        kohaku.follow({ path: this.path, speed: 1.15 });
        this.raiseChoices(1);
      }
    } else if (this.stage === "clearing") {
      if (this.clock > 0.8 && (!this.school.crowded || this.clock > 4)) {
        words.of("question").forEach((l, i) => words.raise(l, i * 0.12, 0.1, 0));
        this.raiseChoices(2.1);
      }
    } else if (this.stage === "choices") {
      if (this.arriving && this.clock > 0.3) this.enter("asking");
      if (this.clock > 1.5) this.stage = "afloat";
    } else if (this.stage === "leaving") {
      // Hold the koi back until the letters are nearly gone.
      if (this.clock > 1.6 && this.keepClear) {
        this.keepClear = false;
        this.school.clearing = null;
        this.school.invite();
      }
      if (this.clock > 3) {
        this.stage = "done";
        if (this.phase === "resting") words.of("again").forEach((l, i) => words.raise(l, i * 0.05));
      }
    }

    // At the end of its curve, the Kohaku chooses its own way again.
    if (kohaku.arrived) kohaku.follow(null);

    if (this.phase === "asking") {
      this.quiet = words.over ? 0 : this.quiet + dt;
      if (this.quiet > PATIENCE) {
        this.lower((l) => 0.5 + 0.5 * Math.sin(l.x * 2.1 + l.y));
        this.enter("resting");
      }
    }

    if (words.over) {
      this.nextRing -= dt;
      if (this.nextRing <= 0) {
        this.nextRing = 1.7;
        const box = words.box(words.over);
        this.rings.push({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, age: 0 });
      }
    }
  }
}

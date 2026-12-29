import { reaches, type Ring } from "./floating";
import { clamp } from "./random";
import type { School } from "./school";
import type { Shoal } from "./shoal";
import type { Clearing } from "./keep";
import { HOME, type Post } from "./post";
import { bezier, type Point } from "./way";
import type { Welcome } from "./welcome";
import { CHOICES, type Choice, type Line, type Words } from "./words";

/** What the page should offer: the choices, nothing, or the small question at the bottom of a pond nobody has answered. */
export type Phase = "arriving" | "asking" | "gone" | "resting";

/** How long the question waits for an answer, in seconds. */
export const PATIENCE = 20;
/** The ripple from an answer runs a little faster than others. */
const PACE = 2;

/** The question's whole visit: up as the Kohaku swims past, afloat, and away again. */
export class Opening {
  phase: Phase = "arriving";
  /** Small rings that open under a word. */
  readonly rings: Ring[] = [];
  private clock = 0;
  private stage: "welcome" | "coming" | "clearing" | "afloat" | "leaving" | "done" = "coming";
  /** When the choices can be used, and when colour starts to spread, on this clock. */
  private ready = 0;
  private paint = { from: 0, over: 1 };
  private hold = 1.6;
  private brief = false;
  private quiet = 0;
  private nextRing = 0;
  private path: Point[] = [];
  private half = { x: 0, y: 0 };
  private keepClear = true;
  /** Something else has the page just now, so nothing here moves on. */
  waits = false;
  private welcome: Welcome | null = null;

  constructor(
    private school: School,
    private words: Words,
    private shoal: Shoal,
    readonly post: Post,
    private pads: () => Point[],
    private say: (phase: Phase) => void,
    private touch: (x: number, y: number, pace?: number) => void,
  ) {}

  resize(halfWidth: number, halfHeight: number) {
    const turned = this.half.x !== 0 && Math.abs(this.half.x - halfWidth) > 0.3;
    this.half = { x: halfWidth, y: halfHeight };
    this.words.layout(halfWidth, halfHeight);
    if (this.stage !== "welcome") this.path = this.passing();
    if (this.keepClear) this.school.clearing = this.clearing();
    if (turned) this.skip();
  }

  /** The water the words need, with a little room around them. */
  private clearing(above = 0): Clearing {
    const top = this.words.box("question");
    const low = this.words.box("okay");
    const room = 0.55;
    const left = Math.min(top.left, this.words.box("heavy").left);
    const right = Math.max(top.right, this.words.box("good").right);
    return {
      x: (left + right) / 2,
      y: (top.top + above + low.bottom) / 2,
      halfWidth: (right - left) / 2 + room,
      halfHeight: (top.top + above - low.bottom) / 2 + room,
    };
  }

  /** One calm curve from the middle, just above the words, past "today?" and away. */
  private passing(): Point[] {
    const { x, y } = this.half;
    const lane = this.words.box("question").top + 1.05;
    if (x > 6) {
      const far = { x: x * 0.69, y: lane - y * 0.36 };
      return [
        ...bezier([{ x: -x * 0.1, y: lane - 0.12 }, { x: x * 0.2, y: lane + 0.3 }, { x: x * 0.64, y: lane + 0.4 }, far]),
        ...bezier([far, { x: x * 0.72, y: lane - y * 0.8 }, { x: x * 0.56, y: -y * 0.7 }, { x: 0, y: -y * 0.72 }]).slice(1),
        ...bezier([{ x: 0, y: -y * 0.72 }, { x: -x * 0.3, y: -y * 0.73 }, { x: -x * 0.5, y: -y * 0.62 }, { x: -x * 0.68, y: -y * 0.3 }]).slice(1),
      ];
    }
    // A narrow pond has no room to go on level, so it turns up and away.
    const far = { x: x * 0.34, y: lane + y * 0.27 };
    return [
      ...bezier([{ x: -x * 0.32, y: lane + 0.1 }, { x: x * 0.12, y: lane + 0.55 }, { x: x * 0.4, y: lane + y * 0.13 }, far]),
      ...bezier([far, { x: x * 0.32, y: lane + y * 0.42 }, { x: x * 0.05, y: y * 0.68 }, { x: -x * 0.3, y: y * 0.62 }]).slice(1),
    ];
  }

  /** From beyond the left edge, right under the welcome, and on round the pond. */
  private past(): Point[] {
    const { x, y } = this.half;
    const [top, low] = [this.words.box("hello"), this.words.box("more")];
    const lane = (top.top + low.bottom) / 2;
    const from = { x: -x - this.school.kohaku.length * 0.75 - 0.2, y: lane - 0.5 };
    if (x > 6) {
      const far = { x: x * 0.69, y: lane - y * 0.28 };
      return [
        ...bezier([from, { x: -x * 0.5, y: lane - 0.45 }, { x: -x * 0.12, y: lane - 0.1 }, { x: x * 0.24, y: lane + 0.2 }]),
        ...bezier([{ x: x * 0.24, y: lane + 0.2 }, { x: x * 0.48, y: lane + 0.4 }, { x: x * 0.68, y: lane + 0.25 }, far]).slice(1),
        ...bezier([far, { x: x * 0.7, y: far.y - y * 0.34 }, { x: x * 0.5, y: -y * 0.7 }, { x: 0, y: -y * 0.72 }]).slice(1),
        ...bezier([{ x: 0, y: -y * 0.72 }, { x: -x * 0.4, y: -y * 0.735 }, { x: -x * 0.5, y: -y * 0.62 }, { x: -x * 0.68, y: -y * 0.3 }]).slice(1),
      ];
    }
    const turn = { x: -x * 0.02, y: lane + 0.1 };
    const far = { x: x * 0.4, y: lane + y * 0.27 };
    return [
      ...bezier([from, { x: -x * 0.9, y: lane - 0.3 }, { x: -x * 0.4, y: lane - 0.1 }, turn]),
      ...bezier([turn, { x: x * 0.38, y: lane + 0.3 }, { x: x * 0.46, y: lane + y * 0.13 }, far]).slice(1),
      ...bezier([far, { x: x * 0.46, y: lane + y * 0.42 }, { x: x * 0.1, y: y * 0.7 }, { x: -x * 0.3, y: y * 0.64 }]).slice(1),
    ];
  }

  /** The Kohaku waits near the middle while the others settle around it. */
  prepare(brief: boolean) {
    this.brief = brief;
    const start = this.path[brief ? 22 : 8];
    const next = this.path[brief ? 23 : 9];
    const { kohaku } = this.school;
    kohaku.follow(null);
    kohaku.place(start.x, start.y, Math.atan2(next.y - start.y, next.x - start.x));
    kohaku.follow({ path: this.path, speed: 0.02 });
    // Nobody else in its way, either.
    this.school.clearing = this.clearing(1.7);
  }

  /** Nobody is here yet: the pond fills slowly, and the question comes last. */
  welcomes(welcome: Welcome, start: number) {
    this.brief = welcome.brief;
    this.welcome = welcome;
    this.stage = "welcome";
    this.path = this.past();
    const room = this.clearing();
    this.school.clearing = room;
    welcome.begin(this.half, this.path, room, start);
    this.say(this.phase);
  }

  /** Someone wants to go on: what is left of the welcome goes, and the question may come. */
  private onward() {
    this.welcome?.skip();
    if (this.stage === "welcome") this.stage = "coming";
  }

  begin() {
    this.prepare(this.brief);
    this.school.clearing = this.clearing();
    const { kohaku } = this.school;
    // Already swimming when the page opens.
    kohaku.speed = 1.3;
    kohaku.effort = 0.8;
    kohaku.follow({ path: this.path, speed: this.brief ? 2.1 : 1.9 });
    this.surface(this.brief ? 0.15 : 0.45, this.brief ? 0.6 : 1);
    this.stage = "coming";
    this.say(this.phase);
  }

  get arriving() {
    return this.phase === "arriving";
  }

  /** Bring everything up in turn: the letters, their colour, the choices, and the petal last. */
  private surface(wait: number, slow: number) {
    const { words } = this;
    words.wash = 0;
    const letters = words.of("question");
    letters.filter((l) => !words.isPetal(l)).forEach((l, i) => words.raise(l, wait + i * 0.13 * slow, 0.08, 0));
    letters.filter((l) => words.isPetal(l)).forEach((l) => words.raise(l, wait + 2.15 * slow, 0.16, 0.1));
    CHOICES.forEach((line, n) => {
      words.of(line).forEach((l, i) => words.raise(l, wait + (2.55 + n * 0.22) * slow + i * 0.035));
    });
    this.clock = 0;
    this.paint = { from: wait + 1.0 * slow, over: 1.9 * slow };
    this.ready = wait + 2.9 * slow;
  }

  /** Everything up at once, gently, for someone who does not want to wait. */
  skip() {
    if (!this.arriving) return;
    if (this.stage === "welcome") {
      this.onward();
      return this.surface(0.3, 0.42);
    }
    if (this.stage !== "coming") return;
    const share = 0.2;
    this.words.hurry(share);
    this.ready = this.clock + Math.max(this.ready - this.clock, 0) * share;
    this.paint = { from: this.clock + Math.max(this.paint.from - this.clock, 0.35) * share, over: 0.9 };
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

  /** The answer itself goes nowhere. It only decides how the letter comes. */
  choose(choice: Choice) {
    if (this.phase !== "asking" && !this.arriving) return;
    this.onward();
    const { words } = this;
    const box = words.box(choice);
    const x = (box.left + box.right) / 2;
    const y = (box.top + box.bottom) / 2;
    this.touch(x, y, PACE);
    if (this.school.kohaku.guided) this.school.kohaku.follow(null);
    // As the ripple reaches each letter, the letter softens and a small koi takes its place.
    const wait = (l: Point) => reaches(Math.hypot(l.x - x, l.y - y)) / PACE;
    const letters = words.of("question").filter((l) => !words.isPetal(l) && words.isUp(l));
    this.shoal.release(letters.map((l) => ({ x: l.x, y: l.y, color: words.colorOf(l), wait: wait(l) })), this.half, this.pads(), choice === "heavy" ? 1.3 : 1);
    this.post.begin(choice);
    // The large koi leave the small ones a little more room than the words had.
    const room = this.clearing();
    this.school.clearing = { ...room, halfWidth: room.halfWidth + 0.3, halfHeight: room.halfHeight + 0.5 };
    const petal = words.of("question").find((l) => words.isPetal(l)) ?? { x: 0, y: 1 };
    const d = Math.hypot(petal.x - x, petal.y - y) || 1;
    words.melt(wait, (petal.x - x) / d, (petal.y - y) / d);
    for (const line of CHOICES) words.sink(line, wait);
    this.go(choice === "heavy" ? 4.4 : 3.8);
    this.enter("gone");
  }

  /** Nobody has said how today is, but they have chosen something else: the question makes way. */
  dismiss() {
    if (this.phase === "gone") return;
    this.onward();
    const { words } = this;
    if (this.school.kohaku.guided) this.school.kohaku.follow(null);
    if (this.phase === "resting") words.sink("again", (l) => Math.abs(l.x) * 0.1);
    else for (const line of ["question", ...CHOICES] as Line[]) words.sink(line, (l) => 0.2 + 0.2 * Math.sin(l.x * 2.1 + l.y));
    this.post.begin("asked");
    this.go(1.2);
    this.enter("gone");
  }

  private go(hold: number) {
    this.look(null);
    this.stage = "leaving";
    this.clock = 0;
    this.hold = hold;
  }

  /** Back to the first screen, whatever is going on: the question comes again once the koi have made room. */
  again() {
    if (this.phase !== "resting" && this.phase !== "gone") return;
    this.look(null);
    this.words.sink("again", (l) => Math.abs(l.x) * 0.15);
    this.post.end();
    this.keepClear = true;
    this.school.clearing = this.clearing();
    this.stage = "clearing";
    this.clock = 0;
    this.enter("arriving");
  }

  update(dt: number) {
    this.clock += dt;
    if (this.waits) this.post.wait();
    for (const ring of this.rings) ring.age += dt;
    while (this.rings.length && this.rings[0].age > 2.4) this.rings.shift();
    const { kohaku } = this.school;
    const { words } = this;

    this.welcome?.update(dt);
    if (this.stage === "welcome" && this.welcome?.ready) {
      this.stage = "coming";
      if (this.brief) this.surface(0.15, 0.58);
      else this.surface(0, 0.68);
    }
    if (this.stage === "coming" || this.stage === "afloat") {
      // The orange comes off the Kohaku as its body passes the word, or in its own time without it.
      const { left, right } = words.colored;
      const body = kohaku.x - Math.cos(kohaku.heading) * kohaku.length * 0.12;
      const beside = kohaku.guided && this.clock > this.paint.from ? (body - left) / (right - left) : 0;
      const due = clamp(Math.max(beside, (this.clock - this.paint.from) / this.paint.over), 0, 1);
      words.wash = Math.min(Math.max(words.wash, due), words.wash + dt / 0.9);
      // Past the word, it eases off, so its turn stays in view.
      const turning = this.half.x > 6 ? kohaku.x > this.half.x * 0.3 : kohaku.x > this.half.x * 0.05;
      if (kohaku.guided && turning && !this.welcome?.brief) {
        // Once there are golden words about, it finds its own way round them.
        if (this.stage === "afloat") kohaku.follow(null);
        else kohaku.follow({ path: this.path, speed: 1.1 });
      }
    }
    if (this.stage === "coming" && this.clock > this.ready) {
      this.stage = "afloat";
      this.enter("asking");
    } else if (this.stage === "clearing") {
      if (this.clock > 0.6 && !this.post.closing && (!this.school.crowded || this.clock > 4)) {
        this.surface(0, 0.7);
        this.stage = "coming";
      }
    } else if (this.stage === "leaving") {
      // Hold the koi back until the letters are nearly gone.
      if (this.clock > this.hold && this.keepClear) {
        this.keepClear = false;
        this.school.clearing = null;
        this.school.invite();
      }
      if (this.phase === "gone" && !this.keepClear) this.school.clearing = this.post.clearing;
      if (this.phase === "gone") {
        // Whoever has not answered yet finds the question where it was. Everyone else goes back when they like.
        if (this.post.asked && this.post.idle > HOME) return this.again();
      } else if (this.clock > 3) {
        this.stage = "done";
        words.of("again").forEach((l, i) => words.raise(l, i * 0.05));
      }
    }

    // At the end of its curve, the Kohaku chooses its own way again.
    if (kohaku.arrived && this.phase !== "gone") kohaku.follow(null);

    if (this.phase === "asking") {
      this.quiet = words.over || this.waits ? 0 : this.quiet + dt;
      if (this.quiet > PATIENCE) {
        for (const line of ["question", ...CHOICES] as Line[]) words.sink(line, (l) => 0.5 + 0.5 * Math.sin(l.x * 2.1 + l.y));
        this.go(1.6);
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

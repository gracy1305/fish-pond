import type { BufferGeometry, IUniform, PlaneGeometry, Scene, Texture } from "three";
import { KoiView } from "./koi";
import type { Letters } from "./letters";
import { Lotus, type Post } from "./post";
import type { Quote } from "./quotes";
import { clamp, seeded, smooth } from "./random";
import type { School } from "./school";
import { FLOWER, PAPER, Sprite, type Sheet } from "./sheet";
import { Swimmer } from "./swim";
import { ahead, bring, easiest, lengthsLeft, sharpest, Way, type Goal, type Point } from "./way";

/** Free: waiting out of sight. In: arriving or keeping its place. Off: swimming away. Under: below the pads. Home: one of the pond's own now. */
type State = "free" | "in" | "off" | "under" | "home";
type Guest = { koi: Swimmer; view: KoiView; art: string; state: State; age: number; way: Way | null; at: Point };
type Stage = "none" | "koi" | "letter" | "sending" | "said";
type Trip = { path: Point[]; bends: number[]; left: number[]; away: number; side: 1 | -1; radius: number };

/** Two are always free while one keeps its place, and two may stay in the pond. */
const GUESTS = 5;
const STAY = 2;
/** When the words that end it have come, stayed about four seconds, and gone. */
export const SAID_FOR = 7;
/** When the koi sets off for the bud, on the clock of the farewell. */
const SETS_OFF = 0.3;

/**
 * Leaving a koi for someone. Koi take turns in the middle; the chosen one waits beside a blank
 * sheet; the letter is folded, sealed, and carried off in a bud.
 */
export class Leave {
  private stage: Stage = "none";
  private clock = 0;
  private time = 0;
  /** Falls to 0 when someone changes their mind. */
  private dim = 1;
  private back = false;
  private wait = 0;
  private want = "";
  private quote: Quote | null = null;
  private ink = 0;
  private guests: Guest[];
  private now: Guest | null = null;
  private lotus: Lotus;
  private letter: Sprite;
  private seal: Sprite;
  private trip: Trip | null = null;
  private half: Point = { x: 1, y: 1 };
  private random = seeded(Math.floor(Math.random() * 1e9));
  /** Told when the koi has gone under the pads, and when the words after it have gone too. */
  onSaid: (art: string) => void = () => {};
  onDone: () => void = () => {};
  /** Draws the pond once more, for when nothing moves. */
  redraw: () => void = () => {};

  constructor(
    private school: School,
    private sheet: Sheet,
    private page: Letters,
    private post: Post,
    private pads: () => (Point & { size: number })[],
    private art: (name: string) => Texture | undefined,
    scene: Scene,
    strip: BufferGeometry,
    shared: Record<string, IUniform>,
    square: PlaneGeometry,
    envelope: PlaneGeometry,
  ) {
    const picture = (name: string) => art(name) as Texture;
    this.lotus = new Lotus((name, tone, lift) => new Sprite(scene, square, picture(name), shared, tone, lift));
    this.letter = new Sprite(scene, envelope, picture("letter-folded"), shared, PAPER, 0.24);
    this.letter.order = 6.8;
    this.seal = new Sprite(scene, square, picture("petal-4"), shared, FLOWER, 0.08);
    this.seal.order = 6.85;
    this.guests = Array.from({ length: GUESTS }, (_, i) => {
      const koi = new Swimmer({ length: 3, depth: 0.12, pace: 0.9, curiosity: 0.7 }, this.random);
      const view = new KoiView(koi, strip, picture("kohaku"), picture("kohaku-shadow"), shared, { order: 5 + i });
      scene.add(view.shade, view.body);
      view.hide();
      return { koi, view, art: "kohaku", state: "free" as State, age: 0, way: null, at: { x: 0, y: 0 } };
    });
  }

  set seed(seed: number) {
    this.random = seeded(seed + 77);
  }

  get active() {
    return this.stage !== "none";
  }

  private get wide() {
    return this.half.x > this.half.y;
  }

  /** Large in the middle, and smaller once there is a letter beside it. */
  private get length() {
    if (this.stage === "koi") return this.wide ? 5.6 : Math.min(4.8, this.half.x * 1.14);
    if (this.stage === "letter") return this.wide ? 4.1 : 3.4;
    return this.wide ? 3.4 : 3.1;
  }

  resize(halfWidth: number, halfHeight: number) {
    this.half = { x: halfWidth, y: halfHeight };
    if (this.stage === "letter") this.sheet.layout(halfWidth, halfHeight);
    if (this.now?.state === "in" && this.stage !== "sending") this.settle(this.now);
    for (const g of this.guests) if (g.state !== "home") g.koi.setBounds(halfWidth + 9, halfHeight + 9);
  }

  begin(art: string) {
    // Time for the open letter to fold away, and for the others to leave the middle.
    this.wait = this.post.readable ? 2.1 : 1.1;
    this.post.pause(true);
    this.stage = "koi";
    this.clock = 0;
    this.dim = 1;
    this.back = false;
    this.quote = null;
    this.trip = null;
    this.want = art;
    this.post.hold = { x: 0, y: -0.09 * this.half.y, halfWidth: Math.min(4.2, this.half.x - 0.4), halfHeight: this.wide ? 2.8 : 3 };
  }

  /** Bring this one next. */
  show(art: string) {
    if (this.stage !== "koi") return;
    this.want = art;
    if (this.now && this.now.art !== art) {
      this.off(this.now);
      this.now = null;
    }
  }

  /** This one, then: the blank sheet comes up beside it. */
  choose(quote: Quote) {
    if (this.stage !== "koi") return;
    this.stage = "letter";
    this.clock = 0;
    this.ink = 0;
    this.quote = null;
    this.page.put(quote);
    this.sheet.layout(this.half.x, this.half.y);
    if (this.now) this.settle(this.now);
    const { x, y } = this.half;
    this.post.hold = { x: 0, y: this.wide ? -0.5 : 0, halfWidth: Math.min(x - 0.5, this.wide ? 6.6 : 4), halfHeight: this.wide ? 3 : y * 0.62 };
  }

  /** Other words on the same sheet. */
  turn(quote: Quote) {
    if (this.stage === "letter") this.quote = quote;
  }

  send() {
    if (this.stage !== "letter") return;
    this.stage = "sending";
    this.clock = 0;
    this.trip = null;
    this.post.hold = { x: 0, y: 0, halfWidth: Math.min(3.6, this.half.x - 0.4), halfHeight: 3.2 };
  }

  /** Never mind: everything drifts off, and the pond is as it was. */
  cancel() {
    if (!this.active || this.stage === "said") return;
    this.back = true;
    if (this.now) this.off(this.now);
    this.now = null;
    this.lotus.leave();
    this.post.pause(false);
  }

  /** Without movement: simply be there. */
  stay(art: string) {
    const guest = this.free();
    if (!guest || !this.art(art)) return;
    this.wear(guest, art);
    const { x, y } = this.half;
    const spots = [[0.55, -0.5], [-0.55, 0.5], [0.5, 0.45], [-0.5, -0.45], [0, -0.55]].map(([a, b]) => ({ x: a * x, y: b * y }));
    const room = (p: Point) => Math.min(...this.school.koi.map((k) => Math.hypot(k.x - p.x, k.y - p.y)));
    const at = spots.reduce((a, b) => (room(b) > room(a) ? b : a));
    guest.koi.sunk = 0;
    this.join(guest, at, Math.atan2(-at.y, -at.x));
    this.redraw();
  }

  private free() {
    return this.guests.find((g) => g.state === "free");
  }

  private wear(guest: Guest, art: string) {
    guest.art = art;
    guest.view.wear(this.art(art) as Texture, this.art(`${art}-shadow`) as Texture);
  }

  private bringIn(guest: Guest) {
    this.wear(guest, this.want);
    const { koi } = guest;
    koi.length = this.length;
    koi.setBounds(this.half.x + 9, this.half.y + 9);
    const y = 0.06 * this.half.y;
    // It rises out of deeper water on the right, already swimming.
    koi.place(this.wide ? 4.6 : this.half.x + 0.3, y + (this.random() - 0.5) * 1.2, Math.PI + (this.random() - 0.5) * 0.3);
    koi.speed = 2.2;
    koi.effort = 0.8;
    koi.sunk = koi.shown = 1;
    Object.assign(guest, { state: "in", age: 0 });
    this.settle(guest);
    this.now = guest;
  }

  /** Its place for now: the middle, or beside the sheet. */
  private settle(guest: Guest) {
    const { koi } = guest;
    const { half } = this;
    const L = this.length;
    let goals: Goal<null>[];
    if (this.stage === "koi") goals = [{ at: { x: -0.22 * L, y: 0.06 * half.y }, heading: Math.PI, cost: 0, as: null }];
    else if (this.wide) {
      // Upright beside the sheet, whichever way round is easier.
      goals = [-0.25, 0, 0.25].flatMap((lean) =>
        [1, -1].map((up) => {
          const heading = up * (Math.PI / 2) + lean;
          return { at: ahead({ x: -half.x * 0.62, y: 0.06 * half.y }, heading, 0.22 * L), heading, cost: Math.abs(lean), as: null };
        }),
      );
    } else {
      goals = [0, 0.15, -0.15].flatMap((lean) =>
        [1, -1].map((way) => ({ at: { x: way * 0.2 * L, y: half.y * 0.765 }, heading: (way > 0 ? 0 : Math.PI) + lean, cost: Math.abs(lean), as: null })),
      );
    }
    guest.way = easiest(koi, koi.heading, goals, L, { x: half.x + (this.stage === "koi" ? 6 : this.wide ? 0 : -0.9), y: half.y }).way;
    guest.at = guest.way.curve[guest.way.curve.length - 1];
  }

  private off(guest: Guest) {
    const { koi } = guest;
    const lean = (this.random() < 0.5 ? -1 : 1) * (0.15 + 0.25 * this.random());
    const heading = koi.heading + lean;
    guest.way = new Way(koi, koi.heading, ahead(koi, koi.heading + lean / 2, 9), heading, 2.4);
    Object.assign(guest, { state: "off", age: 0 });
  }

  private join(guest: Guest, at: Point, heading: number) {
    const { koi } = guest;
    koi.follow(null);
    koi.place(at.x, at.y, heading);
    koi.speed = 0.7;
    koi.effort = 0.5;
    koi.shown = 1;
    Object.assign(guest, { state: "home", age: 0 });
    this.school.join(koi, { art: guest.art, length: 2.9, depth: koi.depth, pace: koi.pace, curiosity: 0.7 });
    // The latest two stay; an earlier one swims off, so there is always room.
    const home = this.guests.filter((g) => g.state === "home").sort((a, b) => b.age - a.age);
    if (home.length > STAY) {
      this.school.part(home[0].koi);
      home[0].koi.setBounds(this.half.x + 9, this.half.y + 9);
      this.off(home[0]);
    }
  }

  /** To the bud in the middle, once round, then away under the nearest pad. */
  private plan(koi: Swimmer): Trip {
    const L = this.length;
    const radius = Math.max(L * 0.42 + 0.35, 1.7);
    const on = (angle: number): Point => ({ x: radius * Math.cos(angle), y: radius * Math.sin(angle) });
    const entries: Goal<{ angle: number; side: 1 | -1 }>[] = [];
    for (const side of [1, -1] as const) {
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2;
        entries.push({ at: on(angle), heading: angle + (side * Math.PI) / 2, cost: 0, as: { angle, side } });
      }
    }
    const start = easiest(koi, koi.heading, entries, L, this.half);
    const { angle, side } = start.as;
    const pads = this.pads();
    const under: Goal<null>[] = (pads.length ? pads : [{ x: this.half.x + 3, y: 0, size: 3 }]).flatMap((at) =>
      // A large pad hides it best.
      Array.from({ length: 8 }, (_, i) => ({ at, heading: (i / 8) * Math.PI * 2, cost: 2.5 * Math.max(3 - at.size, 0), as: null })),
    );
    // A little more or less than once round, whichever sets it up best to leave.
    const ends = [-0.3, 0, 0.3, 0.6, 1, 1.4, 1.9, 2.4].map((more) => {
      const round = Math.PI * 2 + more;
      const at = angle + side * round;
      const leave = easiest(on(at), at + (side * Math.PI) / 2, under, L, this.half);
      return { round, way: leave.way, cost: leave.cost + Math.max(more, 0) * radius };
    });
    const end = ends.reduce((a, b) => (b.cost < a.cost ? b : a));
    const circle = Array.from({ length: 160 }, (_, i) => on(angle + side * end.round * ((i + 1) / 160)));
    const path = [...start.way.curve, ...circle, ...end.way.path];
    const round = start.way.curve.length;
    const bends = path.map((_, i) => sharpest(path.slice(i, i + 30).filter((_, n) => n % 5 === 0)));
    return { path, bends, left: lengthsLeft(path, round + circle.length + end.way.curve.length - 1), away: round + circle.length, side, radius };
  }

  update(dt: number) {
    this.time += dt;
    this.clock += dt;
    for (const guest of this.guests) this.swim(guest, dt);
    this.lotus.update(dt, this.half);
    if (!this.active) return;

    if (this.back) this.dim = Math.max(this.dim - dt / 0.8, 0);
    else if (this.stage !== "said" && !this.now && (this.stage !== "koi" || this.clock > this.wait) && this.art(this.want)) {
      // Once the last one is well on its way.
      const guest = this.guests.some((g) => g.state === "off" && g.age < 0.7) ? null : this.free();
      if (guest) this.bringIn(guest);
    }

    if (this.stage === "letter") this.write(dt);
    if (this.stage === "sending") this.farewell(dt);
    if (this.stage === "said" && this.clock > SAID_FOR) {
      this.stage = "none";
      this.post.pause(false);
      this.onDone();
    }
    if (this.back && this.dim === 0) {
      this.stage = "none";
      this.back = false;
      this.letter.set(0, 0, 1, 0, 0);
      this.seal.set(0, 0, 1, 0, 0);
    }
  }

  private swim(guest: Guest, dt: number) {
    const { koi } = guest;
    guest.age += dt;
    if (guest.state === "free") return guest.view.hide();
    if (guest.state === "home") koi.sunk = Math.max(koi.sunk - dt / 2.2, 0);
    if (guest.state === "under") {
      koi.sunk = 1;
      if (guest.age > 4.5) this.join(guest, koi, Math.atan2(-koi.y, -koi.x));
    }
    if (guest.state === "off" && guest.way) {
      koi.speed += (3 - koi.speed) * (1 - Math.exp(-dt / 0.5));
      koi.follow({ path: guest.way.path, speed: 3 });
      koi.sunk = Math.max(koi.sunk, smooth(guest.age, 0.4, 2));
      if (guest.age > 2.2) {
        guest.state = "free";
        koi.follow(null);
      }
    }
    if (guest.state === "in") koi.length += (this.length - koi.length) * (1 - Math.exp(-dt / 1.1));
    if (guest.state === "in" && guest.way && !(this.trip && guest === this.now)) {
      koi.sunk = Math.min(koi.sunk, 1 - smooth(guest.age, 0.1, 1.3));
      const left = bring(koi, guest.way, 2.8, 2, 0.5, 1.2);
      if (left < 0.5) {
        // It keeps its place against the water, drifting a little, never quite still.
        const lean = (1 - Math.exp(-dt / 1.6)) * smooth(0.5 - left, 0, 0.4);
        koi.x += (guest.at.x + 0.09 * Math.sin(this.time * 0.61) - koi.x) * lean;
        koi.y += (guest.at.y + 0.07 * Math.sin(this.time * 0.47 + 1) - koi.y) * lean;
      }
    }
    if (guest.state === "in" || guest.state === "off") koi.update(dt, { koi: [], visitor: null });
  }

  private get sway() {
    return { x: 0.05 * Math.sin(this.time * 0.41), y: 0.06 * Math.sin(this.time * 0.33 + 1), turn: 0.011 * Math.sin(this.time * 0.29) };
  }

  /** The sheet beside the koi, and its words, which soak away before others come. */
  private write(dt: number) {
    const { sheet, sway, clock: t } = this;
    if (this.quote) {
      this.ink -= dt / 0.45;
      if (this.ink <= 0) {
        this.ink = 0;
        this.page.put(this.quote);
        sheet.layout(this.half.x, this.half.y, true);
        this.quote = null;
      }
    } else if (t > 1.5) this.ink = Math.min(this.ink + dt / 1.5, 1);
    sheet.ease(dt);
    const up = smooth(t, 0.7, 2);
    const { x, y } = sheet.middle;
    sheet.set(x + sway.x, y + sway.y - 0.8 * (1 - up), 0.88 + 0.12 * up, sway.turn, 1, 1, this.ink, smooth(t, 0.7, 1.25) * this.dim);
  }

  /** Folded, sealed with a petal, into the lotus, and away. */
  private farewell(dt: number) {
    const { sheet, letter, seal, lotus, sway, clock: t, wide } = this;
    const { x, y } = sheet.middle;
    const size = ((wide ? sheet.size.x : sheet.size.y) / 3) * 0.62;
    const swap = smooth(t, 1.45, 1.8);
    sheet.set(x + sway.x, y + sway.y, 1 - 0.38 * smooth(t, 0.3, 1.7), sway.turn, 1 - smooth(t, 0, 1.1), 1 - smooth(t, 0.55, 1.6), 1, (1 - swap) * this.dim);

    // An open lotus comes up in the middle and waits.
    if (!this.back && lotus.shownTo === 0 && t > 0.7 && t < 1) lotus.wait({ x: 0, y: 0 }, 2, 1.7);
    if (!this.back && t > 4.2 && lotus.shownTo) lotus.bloomTo = 0;

    const go = smooth(t, 2.7, 4.1);
    const at = { x: x + sway.x + (lotus.x - x - sway.x) * go, y: y + sway.y + (lotus.y - y - sway.y) * go + 0.3 * Math.sin(go * Math.PI) };
    const scale = 1 + ((lotus.size * 0.42) / size - 1) * go;
    const inside = (t < 4 ? 1 : smooth(lotus.bloom, 1.15, 1.8)) * this.dim;
    letter.set(at.x, at.y, size * scale, (wide ? 0 : Math.PI / 2) * (1 - go), swap * inside);
    // The petal comes down in a small arc, turning, and rests across the fold.
    const fall = smooth(t, 1.75, 2.65);
    const lift = (1 - fall) * 1.3;
    seal.set(at.x + lift * 0.8, at.y + lift + 0.02 * size, size * 0.34 * scale * (1 + 0.5 * (1 - fall)), 0.5 + 1.7 * (1 - fall), smooth(t, 1.75, 2.15) * inside, 0.35 * (1 - fall), 0.2 * (1 - fall));

    const guest = this.now;
    if (!guest || this.back) return;
    const { koi } = guest;
    if (!this.trip) {
      if (t < SETS_OFF) return;
      this.trip = this.plan(koi);
    }
    const { path, bends, left, away, side, radius } = this.trip;
    const step = koi.step;
    const near = Math.hypot(koi.x - lotus.x, koi.y - lotus.y);
    // It is there as the bud closes, and takes it along on the inside of its circle.
    if (!lotus.koi && lotus.bloom < 0.4 && near < radius + 0.25) lotus.take(koi, side);
    const patient = lotus.koi ? Infinity : 0.35 + 0.8 * Math.max(near - radius, 0);
    const turning = 0.98 / Math.max(bends[step], 0.05);
    koi.follow({ path, speed: Math.min(turning, patient, 2.3), nimble: 1.25 });
    if (step > away) lotus.order = 4.7;
    const to = left[Math.min(step, left.length - 1)];
    if (step > away && to < 1.3) {
      koi.sunk = Math.max(koi.sunk, 1 - to / 1.3, 0);
      lotus.shownTo = 0;
    }
    if (step > away && (to < 0.25 || koi.arrived)) {
      koi.sunk = 1;
      koi.follow(null);
      Object.assign(guest, { state: "under", age: 0 });
      lotus.leave();
      this.now = null;
      this.trip = null;
      this.stage = "said";
      this.clock = 0;
      this.onSaid(guest.art);
    }
  }

  /** Lay the koi out for this frame. */
  draw() {
    for (const g of this.guests) if (g.state !== "free") g.view.sync();
  }

  dispose() {
    this.guests.forEach((g) => g.view.dispose());
    [...this.lotus.sprites, this.letter, this.seal].forEach((s) => s.dispose());
  }
}

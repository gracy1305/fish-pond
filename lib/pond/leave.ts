import type { BufferGeometry, IUniform, PlaneGeometry, Scene, Texture } from "three";
import { KoiView } from "./koi";
import type { Letters } from "./letters";
import { Lotus, type Post } from "./post";
import { NATURAL } from "./kinds";
import type { Words } from "./mail";
import { clamp, seeded, smooth } from "./random";
import type { School } from "./school";
import type { Turns } from "./turns";
import { FLOWER, PAPER, Sprite, type Sheet } from "./sheet";
import { Swimmer } from "./swim";
import { ahead, bring, easiest, lengthOf, Track, Way, type Goal, type Point } from "./way";

/** Free: waiting out of sight. In: arriving or keeping its place. Past: swimming on, out of view. Off: slipping away into deep water. */
type State = "free" | "in" | "past" | "off";
type Guest = { koi: Swimmer; view: KoiView; art: string; color: string; state: State; age: number; way: Way | null; at: Point };
/** Koi: choosing it, and its color. Aside: it waits beside the list of who it is for. */
type Stage = "none" | "koi" | "aside" | "letter" | "sending" | "said";
/** The whole way as one track, how far along it is, and from where it leaves the circle. */
type Trip = { track: Track; gone: number; away: number; side: 1 | -1; radius: number };

/** One keeps its place while others swim out of view. */
const GUESTS = 5;
/** When the words that end it have come, stayed about four seconds, and gone. */
export const SAID_FOR = 4.6;
/** When the koi sets off for the bud, and when it is under the pads, on the clock of the farewell. */
const SETS_OFF = 0.2;
const GONE_BY = 8.3;
/** How fast one koi swims out of the middle and the next one in, in pond units a second. */
const PASSING = 4.8;

/**
 * Leaving a koi for someone. Koi take turns in the middle; the chosen one takes on a color, then waits
 * beside a blank sheet; the letter is folded, sealed, and carried off in a bud.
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
  private color = NATURAL;
  /** Other words, once the ones on the sheet have soaked away; null for a blank sheet. */
  private words: Words | null | undefined = undefined;
  /** Someone is writing, so the sheet lies still under their hand. */
  private still = false;
  private ink = 0;
  private guests: Guest[];
  private now: Guest | null = null;
  /** This visitor's koi, one of the pond's own from now on. */
  private settled: Swimmer | null = null;
  /** Told when this visitor's koi has its place among the others. */
  onSettled: (koi: Swimmer | null) => void = () => {};
  private lotus: Lotus;
  private letter: Sprite;
  private seal: Sprite;
  private trip: Trip | null = null;
  private half: Point = { x: 1, y: 1 };
  private random = seeded(Math.floor(Math.random() * 1e9));
  /** Told when the koi has gone under the pads, and when the words after it have gone too. */
  onSaid: () => void = () => {};
  /** Told which koi is the one in the middle now; null while one leaves and the next has not arrived. */
  onCentre: (art: string | null) => void = () => {};
  /** Asked for a picture that is not here yet. */
  onWant: (art: string) => void = () => {};
  private centre: string | null = null;
  onDone: () => void = () => {};

  constructor(
    private school: School,
    private sheet: Sheet,
    private page: Letters,
    private post: Post,
    private turns: Turns,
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
      return { koi, view, art: "kohaku", color: NATURAL, state: "free" as State, age: 0, way: null, at: { x: 0, y: 0 } };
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
    if (this.stage === "letter" || this.stage === "aside") return this.wide ? 4.1 : 3.4;
    return this.wide ? 3.4 : 3.1;
  }

  resize(halfWidth: number, halfHeight: number) {
    this.half = { x: halfWidth, y: halfHeight };
    if (this.stage === "letter") this.sheet.layout(halfWidth, halfHeight);
    if (this.now?.state === "in" && this.stage !== "sending") this.settle(this.now);
    for (const g of this.guests) g.koi.setBounds(halfWidth + 12, halfHeight + 12);
  }

  begin(art: string) {
    // Time for the open letter to fold away, and for the others to leave the middle.
    this.wait = this.post.readable ? 2.1 : 1.1;
    this.post.pause(true);
    this.stage = "koi";
    this.clock = 0;
    this.dim = 1;
    this.back = false;
    this.words = undefined;
    this.trip = null;
    this.color = NATURAL;
    this.want = art;
    this.post.hold = { x: 0, y: -0.09 * this.half.y, halfWidth: Math.min(4.2, this.half.x - 0.4), halfHeight: this.wide ? 2.8 : 3 };
  }

  /** Bring this one next. */
  show(art: string) {
    if (this.stage !== "koi") return;
    this.want = art;
    this.color = NATURAL;
    if (!this.art(art)) this.onWant(art);
    const { now } = this;
    if (!now || now.art === art) return;
    // Not in view yet: it can simply be the other one. Otherwise it swims on, and the next follows.
    if (now.koi.x - now.koi.length * 0.35 > this.half.x && this.art(art)) return this.wear(now, art);
    this.past(now);
    this.now = null;
  }

  /** The koi in the middle is the one whose body is there, not one that is still on its way. */
  private look() {
    const { now } = this;
    const here = this.stage === "koi" && !this.back && now && Math.abs(now.koi.x + 0.22 * now.koi.length) < now.koi.length * 0.42 ? now.art : null;
    if (here === this.centre) return;
    this.centre = here;
    if (this.stage === "koi") this.onCentre(here);
  }

  /** Its markings take on this color, over a moment. */
  dye(color: string) {
    this.color = color;
    if (this.stage !== "koi" || !this.now) return;
    this.want = this.now.art;
    this.now.color = color;
    this.now.view.dye(this.now.art, color, true);
  }

  /** This one, then: it swims aside, and there is room for who it is for. */
  aside() {
    if (this.stage !== "koi") return;
    if (this.now) this.want = this.now.art;
    this.stage = "aside";
    if (this.now) this.settle(this.now);
    const { x, y } = this.half;
    this.post.hold = { x: 0, y: this.wide ? -0.5 : 0, halfWidth: Math.min(x - 0.5, this.wide ? 6.6 : 4), halfHeight: this.wide ? 3 : y * 0.62 };
  }

  /** The sheet comes up beside it: blank but for who it is for, to write on. */
  open(blank: Words) {
    if (this.stage !== "aside") return;
    this.stage = "letter";
    this.clock = 0;
    this.ink = 0;
    this.words = undefined;
    this.still = true;
    this.page.put(blank);
    this.sheet.layout(this.half.x, this.half.y);
  }

  /** Other words on the same sheet, or none. */
  turn(words: Words | null) {
    if (this.stage !== "letter") return;
    this.words = words;
    this.still = !words || words.note !== undefined;
  }

  /** The page's words are on the sheet now: draw them as they were written, already dry. */
  written(gently: boolean) {
    this.words = undefined;
    this.sheet.layout(this.half.x, this.half.y, gently);
    this.ink = 1;
  }

  /** The page has moved the sheet, for a keyboard perhaps. */
  move() {
    if (this.stage === "letter") this.sheet.layout(this.half.x, this.half.y, true);
  }

  send() {
    if (this.stage !== "letter") return;
    this.stage = "sending";
    this.clock = 0;
    this.trip = null;
    this.post.hold = { ...this.heart, halfWidth: Math.min(3.6, this.half.x - 0.4), halfHeight: 3.2 };
  }

  /** Never mind: everything drifts off, and the pond is as it was. Once a letter is sent, it is sent. */
  cancel() {
    if (this.stage !== "koi" && this.stage !== "aside" && this.stage !== "letter") return;
    this.back = true;
    if (this.now) this.off(this.now);
    this.now = null;
    this.post.pause(false);
  }

  /** As many as can be left today: the letter folds away, and only the words come. */
  rest() {
    this.post.pause(true);
    this.post.hold = { x: 0, y: 0, halfWidth: Math.min(4.6, this.half.x - 0.4), halfHeight: 2 };
    this.stage = "said";
    this.clock = -1.6;
    this.back = false;
    this.want = "";
  }

  private free() {
    return this.guests.find((g) => g.state === "free");
  }

  private wear(guest: Guest, art: string) {
    guest.art = art;
    guest.color = this.color;
    guest.view.wear(this.art(art) as Texture, this.art(`${art}-shadow`) as Texture);
    guest.view.dye(art, this.color);
  }

  private bringIn(guest: Guest) {
    this.wear(guest, this.want);
    const { koi } = guest;
    const { half } = this;
    koi.length = this.length;
    koi.setBounds(half.x + 12, half.y + 12);
    // It glides in from the side, whole and already swimming.
    const out = half.x + koi.length * 0.8;
    const beside = this.stage !== "koi";
    if (beside && this.wide) koi.place(-out, 0.06 * half.y - 2.4, 0.5);
    else koi.place(out, (beside ? 0.765 : 0.06) * half.y + (this.random() - 0.5) * 1.1, Math.PI + (this.random() - 0.5) * 0.12);
    koi.speed = PASSING * 0.9;
    koi.effort = 0.8;
    koi.sunk = 0;
    koi.shown = 1;
    Object.assign(guest, { state: "in", age: 0 });
    this.settle(guest);
    this.now = guest;
  }

  /** Swims on out of view, the way it faces. */
  private past(guest: Guest) {
    const { koi } = guest;
    const to = { x: -this.half.x - koi.length * 1.1, y: koi.y + (this.random() - 0.5) * 1.6 };
    const far = Math.max((koi.x - to.x) * 0.4, 1);
    guest.way = new Way(koi, koi.heading, to, Math.PI, far);
    Object.assign(guest, { state: "past", age: 0 });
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
    guest.way = easiest(koi, koi.heading, goals, L, { x: half.x + (this.stage === "koi" || guest.age === 0 ? 12 : this.wide ? 0 : -0.9), y: half.y }).way;
    guest.at = guest.way.curve[guest.way.curve.length - 1];
  }

  private off(guest: Guest) {
    const { koi } = guest;
    const lean = (this.random() < 0.5 ? -1 : 1) * (0.15 + 0.25 * this.random());
    const heading = koi.heading + lean;
    guest.way = new Way(koi, koi.heading, ahead(koi, koi.heading + lean / 2, 9), heading, 2.4);
    Object.assign(guest, { state: "off", age: 0 });
  }

  /** Where the lotus waits: the middle, or nearer the koi on a tall screen. */
  private get heart(): Point {
    return { x: 0, y: this.wide ? 0 : 0.2 * this.half.y };
  }

  /** To the bud in the middle, once round, then away under the nearest pad. */
  private plan(koi: Swimmer): Trip {
    const L = this.length;
    const radius = Math.max(L * 0.42 + 0.25, 1.55);
    const { x, y } = this.heart;
    const on = (angle: number): Point => ({ x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) });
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
    // The way in and the way out are part of the same circle, so it is seen to go round just once.
    const winds = (path: Point[]) => {
      let sum = 0;
      for (let i = 1; i < path.length; i++) {
        const a = Math.atan2(path[i - 1].y - y, path[i - 1].x - x);
        const b = Math.atan2(path[i].y - y, path[i].x - x);
        sum += Math.atan2(Math.sin(b - a), Math.cos(b - a));
      }
      return sum * side;
    };
    const before = winds(start.way.curve);
    const ends = [-2.6, -2.2, -1.8, -1.4, -1, -0.6, -0.2, 0.2, 0.6].map((more) => {
      const round = Math.PI * 2 + more;
      const at = angle + side * round;
      const leave = easiest(on(at), at + (side * Math.PI) / 2, under, L, this.half);
      const whole = before + round + winds(leave.way.curve);
      return { round, way: leave.way, cost: leave.cost + round * radius + 8 * Math.max(5.9 - whole, 0) };
    });
    const end = ends.reduce((a, b) => (b.cost < a.cost ? b : a));
    const circle = Array.from({ length: 160 }, (_, i) => on(angle + side * end.round * ((i + 1) / 160)));
    const path = [...start.way.curve, ...circle, ...end.way.curve.slice(1)];
    const track = new Track(path);
    return { track, gone: 0, away: track.length * (1 - lengthOf(end.way.curve) / lengthOf(path)), side, radius };
  }

  update(dt: number) {
    this.time += dt;
    this.clock += dt;
    for (const guest of this.guests) this.swim(guest, dt);
    this.lotus.update(dt, this.half);
    // Whoever is choosing never loses sight of theirs: no other koi of that kind is about.
    const own = this.settled;
    this.school.hide(this.active ? [this.want, ...this.guests.filter((g) => g.state !== "free").map((g) => g.art)] : [], own);
    this.look();
    if (!this.active) return;

    if (this.back) this.dim = Math.max(this.dim - dt / 0.8, 0);
    else if (this.stage !== "said" && !this.now && (this.stage !== "koi" || this.clock > this.wait) && this.art(this.want)) {
      // Once the last one is well on its way.
      const L = this.length;
      const near = this.guests.some((g) => (g.state === "past" || g.state === "off") && g.koi.x > this.half.x - L * 0.5);
      const guest = near ? null : this.free();
      if (guest) this.bringIn(guest);
    }

    if (this.stage === "letter") this.write(dt);
    if (this.stage === "sending") this.farewell(dt);
    if (this.stage === "said" && this.clock > SAID_FOR) {
      this.stage = "none";
      this.settled = null;
      this.post.pause(false);
      this.onDone();
    }
    if (this.back && this.dim === 0) {
      this.stage = "none";
      this.back = false;
    }
  }

  private swim(guest: Guest, dt: number) {
    const { koi } = guest;
    guest.age += dt;
    if (guest.state === "free") return guest.view.hide();
    // On a tall screen its way up lies along the list, so it goes there under water.
    const under = !this.wide && guest === this.now && (this.stage === "aside" || this.stage === "letter") && koi.y < 0.6 * this.half.y;
    koi.dive += ((under ? 0.94 : 0) - koi.dive) * (1 - Math.exp(-dt / (under ? 0.45 : 0.7)));
    if (koi.dive < 0.002) koi.dive = 0;
    if (guest.state === "off" && guest.way) {
      koi.speed += (3 - koi.speed) * (1 - Math.exp(-dt / 0.5));
      koi.follow({ path: guest.way.path, speed: 3 });
      koi.sunk = Math.max(koi.sunk, smooth(guest.age, 0.4, 2));
      if (guest.age > 2.2) {
        guest.state = "free";
        koi.follow(null);
      }
    }
    if (guest.state === "past" && guest.way) {
      koi.speed += (PASSING - koi.speed) * (1 - Math.exp(-dt / 0.75));
      koi.follow({ path: guest.way.path, speed: koi.speed, effort: 0.95, nimble: 1.2 });
      if (koi.x < -this.half.x - koi.length * 0.85 || guest.age > 8) {
        guest.state = "free";
        koi.follow(null);
      }
    }
    if (guest.state === "in") koi.length += (this.length - koi.length) * (1 - Math.exp(-dt / 1.1));
    if (guest.state === "in" && guest.way && !(this.trip && guest === this.now)) {
      let left = guest.way.remaining(koi.step);
      if (this.stage === "koi") {
        // One long glide that eases off as it gets there.
        const speed = clamp(1.25 * left, 0.02, PASSING);
        koi.speed += (speed - koi.speed) * (1 - Math.exp(-dt / 0.3));
        koi.follow({ path: guest.way.path, speed, effort: 0.45 + 0.1 * speed, nimble: 1.2 });
      } else left = bring(koi, guest.way, 3.2, 2, 0.5, 1.2);
      if (left < 0.5) {
        // It keeps its place against the water, drifting a little, never quite still.
        const lean = (1 - Math.exp(-dt / 1.6)) * smooth(0.5 - left, 0, 0.4);
        koi.x += (guest.at.x + 0.09 * Math.sin(this.time * 0.61) - koi.x) * lean;
        koi.y += (guest.at.y + 0.07 * Math.sin(this.time * 0.47 + 1) - koi.y) * lean;
      }
    }
    if (guest.state !== "free" && !(this.trip && guest === this.now)) koi.update(dt, { koi: [], visitor: null });
  }

  private calm = 0;
  private get sway() {
    return { x: 0.05 * Math.sin(this.time * 0.41), y: 0.06 * Math.sin(this.time * 0.33 + 1), turn: 0.011 * Math.sin(this.time * 0.29) };
  }

  /** The sheet beside the koi, and its words, which soak away before others come. */
  private write(dt: number) {
    const { sheet, sway, clock: t } = this;
    if (this.words !== undefined) {
      this.ink -= dt / 0.45;
      if (this.ink <= 0) {
        this.ink = 0;
        this.page.put(this.words);
        sheet.layout(this.half.x, this.half.y, true);
        this.words = undefined;
      }
    } else if (t > 1.1) this.ink = Math.min(this.ink + dt / 1.5, 1);
    sheet.ease(dt);
    this.calm += ((this.still ? 0 : 1) - this.calm) * (1 - Math.exp(-dt / 0.8));
    const c = this.calm;
    const up = smooth(t, 0.7, 2);
    const { x, y } = sheet.middle;
    sheet.set(x + sway.x * c, y + sway.y * c - 0.8 * (1 - up), 0.88 + 0.12 * up, sway.turn * c, 1, 1, this.ink, smooth(t, 0.7, 1.25) * this.dim);
  }

  /** Folded, sealed with a petal, into the lotus, and away: all in about nine seconds. */
  private farewell(dt: number) {
    const { sheet, letter, seal, lotus, sway, clock: t, wide, heart } = this;
    const { x, y } = sheet.middle;
    const size = ((wide ? sheet.size.x : sheet.size.y) / 3) * 0.62;
    const swap = smooth(t, 1.15, 1.45);
    this.calm = Math.min(this.calm + dt / 1.2, 1);
    const c = this.calm;
    sway.x *= c;
    sway.y *= c;
    sway.turn *= c;
    sheet.set(x + sway.x, y + sway.y, 1 - 0.38 * smooth(t, 0.2, 1.35), sway.turn, 1 - smooth(t, 0, 0.9), 1 - smooth(t, 0.4, 1.25), 1, 1 - swap);

    // An open lotus comes up in the middle and waits, then closes around the letter.
    if (lotus.shownTo === 0 && t > 0.4 && t < 1) {
      lotus.wait(heart, 2, 1.6);
      lotus.quick = 2;
    }
    if (t > 2.95 && lotus.shownTo) lotus.bloomTo = 0;

    const go = smooth(t, 1.95, 3);
    const at = { x: x + sway.x + (lotus.x - x - sway.x) * go, y: y + sway.y + (lotus.y - y - sway.y) * go + 0.3 * Math.sin(go * Math.PI) };
    const scale = 1 + ((lotus.size * 0.42) / size - 1) * go;
    const inside = t < 2.9 ? 1 : smooth(lotus.bloom, 1.15, 1.8);
    letter.set(at.x, at.y, size * scale, (wide ? 0 : Math.PI / 2) * (1 - go), swap * inside);
    // The petal comes down in a small arc, turning, and rests across the fold.
    const fall = smooth(t, 1.35, 2.05);
    const lift = (1 - fall) * 1.3;
    seal.set(at.x + lift * 0.8, at.y + lift + 0.02 * size, size * 0.34 * scale * (1 + 0.5 * (1 - fall)), 0.5 + 1.7 * (1 - fall), smooth(t, 1.35, 1.65) * inside, 0.35 * (1 - fall), 0.2 * (1 - fall));

    const guest = this.now;
    if (!guest) return;
    const { koi } = guest;
    if (!this.trip) {
      if (t < SETS_OFF) return;
      this.trip = this.plan(koi);
    }
    const { trip } = this;
    const { track, away } = trip;
    // However far it is, it is away in the same time: gently at first, then one even glide.
    const pace = clamp((track.length - trip.gone) / Math.max(GONE_BY - t, 0.6), 0.8, 3.8);
    koi.speed += (pace - koi.speed) * (1 - Math.exp(-dt / 0.4));
    trip.gone += koi.speed * dt;
    koi.ride(track.at(trip.gone), koi.speed, 0.4 + 0.17 * koi.speed, dt);
    const leaving = trip.gone > away;
    const to = track.length - trip.gone;
    // It takes the bud along on the inside of its circle, as soon as that has closed.
    const near = Math.hypot(koi.x - lotus.x, koi.y - lotus.y) < trip.radius + 0.3;
    if (!lotus.koi && ((lotus.bloom < 0.4 && near) || leaving)) lotus.take(koi, trip.side);
    if (leaving) lotus.order = 4.7;
    if (leaving && to < 1.3) {
      koi.sunk = Math.max(koi.sunk, 1 - to / 1.3, 0);
      lotus.shownTo = 0;
    }
    if (to < 0.1) {
      koi.follow(null);
      guest.state = "free";
      guest.view.hide();
      lotus.leave();
      lotus.quick = 1;
      // In a moment it comes out again, and stays for the rest of the visit.
      this.settled = this.turns.settle({ art: guest.art, color: guest.color }, { x: koi.x, y: koi.y });
      this.onSettled(this.settled);
      this.now = null;
      this.trip = null;
      this.stage = "said";
      this.clock = 0;
      this.onSaid();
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

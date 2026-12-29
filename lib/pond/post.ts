import type { PlaneGeometry, Scene, Texture, IUniform } from "three";
import type { BudPlace, Letters } from "./letters";
import { NATURAL, type Koi } from "./kinds";
import type { Gift, Mail, Words } from "./mail";
import { clamp, seeded, smooth } from "./random";
import type { School } from "./school";
import type { Turns } from "./turns";
import { FLOWER, PAPER, Sprite, type Sheet } from "./sheet";
import { Shy, type Clearing, type Keep } from "./keep";
import type { Swimmer } from "./swim";
import { ahead, bring, easiest, Way, type Goal, type Point } from "./way";
import type { Choice } from "./words";

/** Asked: they chose something else to do, without saying how today is. */
export type Manner = Choice | "asked";

/** How long after the answer the way back, and to someone to talk to, is there, in seconds. */
export const LINKS_AFTER = 3.2;
/** And how long after the first letter comes out "another one" is. On an okay day the buds are there at once, and so is it. */
export const MORE_AFTER: Record<Choice, number> = { heavy: 6, okay: 0, good: 4.5 };

/** How soon the question is back, for someone who has not answered it. */
export const HOME = 1.2;

/** Leaning toward where something wants to be. */
const toward = (now: number, goal: number, dt: number, seconds: number) => now + (goal - now) * (1 - Math.exp(-dt / seconds));

type Make = (art: string, tone: number, lift: number) => Sprite;

/** One lotus that a koi brings: a bud, then half open, then wide. */
export class Lotus {
  x = 0;
  y = 0;
  /** 0 a bud, 1 half open, 2 wide open. */
  bloom = 0;
  bloomTo = 0;
  shown = 0;
  shownTo = 0;
  turn = 0.4;
  size = 1.5;
  koi: Swimmer | null = null;
  /** Which side of the koi it keeps to: 1 its left, -1 its right. */
  side: 1 | -1 = 1;
  /** From 0 to 1 over a moment, as it begins to go along with a koi. */
  private eager = 1;
  private sway = Math.random() * 6;
  /** Closes and opens this much faster. */
  quick = 1;
  private bud: Sprite;
  private half: Sprite;
  private open: Sprite;

  constructor(make: Make) {
    this.bud = make("lotus-bud", FLOWER, 0.26);
    this.half = make("lotus-half-open", FLOWER, 0.3);
    this.open = make("lotus-open", FLOWER, 0.32);
  }

  private beside(koi: Swimmer): Point {
    const off = koi.length * 0.13 + this.size * 0.46;
    return ahead(ahead(koi, koi.heading, koi.length * 0.06), koi.heading + (this.side * Math.PI) / 2, off);
  }

  /** Surfaces beside a koi, already there. */
  join(koi: Swimmer, side: 1 | -1, bloom: number, size: number) {
    this.koi = koi;
    this.side = side;
    this.size = size;
    this.bloom = this.bloomTo = bloom;
    this.shown = 0;
    this.shownTo = 1;
    const at = this.beside(koi);
    this.x = at.x;
    this.y = at.y;
    this.turn = koi.heading - Math.PI / 2;
  }

  /** Surfaces here and stays, on its own. */
  wait(at: Point, bloom: number, size: number) {
    this.order = 6.6;
    this.x = at.x;
    this.y = at.y;
    this.size = size;
    this.bloom = this.bloomTo = bloom;
    this.shown = 0;
    this.shownTo = 1;
  }

  /** Goes along with this koi from now on. */
  take(koi: Swimmer, side: 1 | -1) {
    this.koi = koi;
    this.side = side;
    this.eager = 0;
  }

  set order(order: number) {
    this.sprites.forEach((s) => (s.order = order));
  }

  /** Lets go and sinks out of sight. */
  leave() {
    this.koi = null;
    this.shownTo = 0;
  }

  /** Beside its koi, but never over the page's words. */
  update(dt: number, half: Point, keep?: Keep) {
    this.sway += dt;
    if (this.koi) {
      const beside = this.beside(this.koi);
      const to = keep ? keep.out(beside, this.size * 0.45) : beside;
      const edge = this.size * 0.45;
      this.eager = Math.min(this.eager + dt / 1.6, 1);
      const lag = 0.55 + 2.4 * (1 - this.eager) ** 2;
      this.x = toward(this.x, clamp(to.x, -half.x + edge, half.x - edge), dt, lag);
      this.y = toward(this.y, clamp(to.y, -half.y + edge, half.y - edge), dt, lag);
      if (this.bloom < 0.3) {
        const off = this.koi.heading - Math.PI / 2 - this.turn;
        this.turn += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-dt / 1.6));
      }
    }
    const gap = this.bloomTo - this.bloom;
    this.bloom += clamp(gap, -dt * 1.1 * this.quick, dt * 1.1 * this.quick);
    this.shown = clamp(this.shown + Math.sign(this.shownTo - this.shown) * dt * 0.85, 0, 1);
    const b = this.bloom;
    const s = this.size * (0.75 + 0.25 * smooth(this.shown, 0, 1));
    const turn = this.turn + 0.06 * Math.sin(this.sway * 0.5) + 0.25 * b;
    const [tx, ty] = [0.07 * Math.sin(this.sway * 0.9), 0.06 * Math.sin(this.sway * 0.7 + 1)];
    const show = smooth(this.shown, 0, 1);
    // Each stage grows out of the one before, so it opens rather than changes.
    this.bud.set(this.x, this.y, s * (0.86 + 0.25 * b), turn, show * (1 - smooth(b, 0.3, 0.75)), tx, ty);
    this.half.set(this.x, this.y, s * (0.52 + 0.46 * smooth(b, 0, 1) + 0.1 * smooth(b, 1, 1.6)), turn, show * smooth(b, 0.05, 0.45) * (1 - smooth(b, 1.3, 1.8)), tx, ty);
    this.open.set(this.x, this.y, s * (0.72 + 0.48 * smooth(b, 0.95, 2)), turn, show * smooth(b, 1.0, 1.45), tx, ty);
  }

  get sprites() {
    return [this.bud, this.half, this.open];
  }
}

/** Send a koi along a new way, from its first step. */
const send = (koi: Swimmer, way: Way, brisk: number): Errand => {
  koi.follow({ path: way.path, speed: brisk });
  return { koi, way, brisk };
};

/** How long to wait for a letter that is still on its way here before using one of ours. */
const LATE = 1.4;
type Errand = { koi: Swimmer; way: Way; brisk: number };
/** How long the koi waits before it comes, and by when its lotus opens, wherever it has got to. */
const WAIT = { heavy: 0.8, okay: 0, good: 0.45, asked: 0.45 };
const OPENS = { heavy: [2.7, 3.6], okay: [0, 0], good: [2.2, 2.9], asked: [2.2, 2.9] };
/** How briskly the letter comes out and its ink appears. */
const PACE = { heavy: 1.35, okay: 1.5, good: 1.5, asked: 1.5 };
type Stage = "none" | "waiting" | "coming" | "opening" | "out" | "open" | "folding";

/**
 * Every answer brings a letter. This carries it: a koi with a lotus, the lotus opening, the letter
 * floating out and unfolding, and later folding up and slipping away under the lily pads.
 */
export class Post {
  private stage: Stage = "none";
  private clock = 0;
  private choice: Manner | null = null;
  /** The visitor's own letter is the one on the sheet. */
  private mine: { words: Words; from: string } | null = null;
  /** Seconds since the letter came out; the links wait for it. */
  private since = -1;
  /** Seconds since the answer. */
  private spent = 0;
  private linked = false;
  private offered = false;
  /** Its koi has gone to rest beside the sheet. */
  private settled = false;
  private errand: Errand | null = null;
  private lotuses: Lotus[];
  private carriers: { koi: Swimmer; lotus: Lotus; since: number; gift: Gift | null }[] = [];
  /** The letter a stranger left that is being brought, or null for one of ours. */
  private gift: Gift | null = null;
  private waited = 0;
  private from: Lotus | null = null;
  private letter: Sprite;
  private leaving: Sprite;
  private gone = { x: 0, y: 0, toX: 0, toY: 0, size: 1, turn: 0, age: Infinity };
  private petals: { sprite: Sprite; at: Point; to: Point; turn: number; spin: number; age: number; size: number; shy: Shy }[];
  private half: Point = { x: 1, y: 1 };
  private nextBud = 0;
  private more = false;
  /** Someone tapped while waiting, and how much faster that makes everything just now. */
  private hurried = false;
  private haste = 1;
  /** Someone is leaving a koi, and needs this water. */
  private paused = false;
  hold: Clearing | null = null;
  private quiet = 0;
  private random = seeded(Math.floor(Math.random() * 1e9));
  private time = 0;
  /** -1 a heavy day, 0 as usual, 1 a good one. The engine eases the light toward it. */
  mood = 0;

  constructor(
    private school: School,
    private sheet: Sheet,
    private page: Letters,
    private pads: () => Point[],
    private mail: Mail | null,
    private turns: Turns,
    scene: Scene,
    art: (name: string) => Texture,
    shared: Record<string, IUniform>,
    square: PlaneGeometry,
    envelope: PlaneGeometry,
  ) {
    const make = (name: string, tone: number, lift: number, shape = square) => new Sprite(scene, shape, art(name), shared, tone, lift);
    this.lotuses = Array.from({ length: 4 }, () => new Lotus(make));
    this.letter = make("letter-folded", PAPER, 0.24, envelope);
    this.leaving = make("letter-folded", PAPER, 0.2, envelope);
    this.letter.order = 6.8;
    this.petals = Array.from({ length: 3 }, (_, i) => {
      const sprite = make(`petal-${(i % 4) + 1}`, FLOWER, 0.16);
      sprite.order = 6.5;
      return { sprite, at: { x: 0, y: 0 }, to: { x: 0, y: 0 }, turn: 0, spin: 0, age: -1, size: 0.4, shy: new Shy() };
    });
  }

  /** Make every new choice repeatable, for recordings. */
  set seed(seed: number) {
    this.random = seeded(seed);
  }

  resize(halfWidth: number, halfHeight: number) {
    this.half = { x: halfWidth, y: halfHeight };
    this.page.fit();
    this.sheet.layout(halfWidth, halfHeight);
  }

  private get wide() {
    return this.half.x > this.half.y;
  }

  /** The letter is there to be read, so a tap puts it away. */
  get readable() {
    return this.stage === "open" || (this.stage === "out" && this.clock > 3.2);
  }

  /** A letter is on its way. */
  get coming() {
    return ["waiting", "coming", "opening", "out"].includes(this.stage) && !this.readable;
  }

  /** A tap while waiting: a little faster, never a jump. */
  hurry() {
    this.hurried = true;
  }

  /** Someone looks for their own koi: a letter on its way waits, and comes once they have seen it. */
  aside(on: boolean) {
    if (on && !this.set && (this.stage === "coming" || this.stage === "opening")) {
      if (this.stage === "opening") this.kept = this.gift;
      this.free();
      this.from?.leave();
      this.letter.set(0, 0, 1, 0, 0);
      this.enter("waiting");
    }
    this.set = on;
  }
  private set = false;
  /** The letter that was already opening when it was set aside. */
  private kept: Gift | null = null;

  /** Give the water to someone leaving a koi, and take it back after. */
  pause(on: boolean) {
    this.paused = on;
    this.hold = null;
    this.quiet = 0;
    this.more = false;
    if (on) {
      this.close();
      this.free();
      this.lotuses.forEach((l) => l.leave());
      this.carriers = [];
      this.page.buds([]);
      this.link(false, false);
    } else {
      this.settled = false;
      this.nextBud = 2;
      const answered = this.choice !== null && !this.asked;
      this.link(answered, answered);
    }
  }

  /** Which of the words at the bottom are there. */
  private link(on: boolean, more: boolean) {
    this.linked = on;
    this.offered = more;
    this.page.links(on);
    this.page.more(more);
  }

  /** Koi that have a letter to look after. */
  get busy() {
    return [this.errand?.koi, ...this.carriers.map((c) => c.koi)];
  }

  /** Nobody has said how today is. */
  get asked() {
    return this.choice === "asked";
  }

  /** Something else still needs the middle: the question waits. */
  wait() {
    this.quiet = 0;
  }

  /** Seconds without a letter, once there has been one to read. */
  get idle() {
    return this.quiet;
  }

  /** The water the koi should leave free just now. */
  get clearing(): Clearing | null {
    if (this.paused) return this.hold;
    if (this.stage === "out" || this.stage === "open") {
      // They swim round the sheet, and now and then under its edge.
      const { x, y } = this.sheet.middle;
      const size = this.sheet.size;
      const under = this.wide ? 0.95 : 0.8;
      return { x, y, halfWidth: Math.max(size.x / 2 - under, 0.5), halfHeight: Math.max(size.y / 2 - under, 0.5) };
    }
    if (this.errand && (this.stage === "coming" || this.stage === "opening")) return { x: 0, y: 0, halfWidth: 1.9, halfHeight: 1.5 };
    return null;
  }

  private enter(stage: Stage) {
    if (stage === "open" || stage === "none") this.hurried = false;
    this.stage = stage;
    this.clock = 0;
  }

  private get heavy() {
    return this.choice === "heavy";
  }

  /** The next letter someone left that suits this moment. */
  private nextGift() {
    return this.mail?.next(this.heavy, this.carriers.map((c) => c.gift)) ?? null;
  }

  begin(choice: Manner) {
    this.choice = choice;
    this.mine = this.kept = null;
    this.mood = { heavy: -1, okay: 0, good: 1, asked: 0 }[choice];
    this.school.tempo = { heavy: 0.72, okay: 1, good: 1.14, asked: 1 }[choice];
    this.page.mood(choice);
    this.link(false, false);
    this.settled = false;
    this.since = -1;
    this.spent = 0;
    this.quiet = 0;
    this.more = false;
    this.waited = 0;
    if (choice === "okay" || choice === "asked") {
      this.enter("none");
      this.nextBud = 2.6;
      if (choice === "okay") void this.mail?.ask(3);
    } else {
      this.enter("waiting");
    }
    if (choice === "good") this.scatter();
  }

  /** The visitor's own letter comes up from beside their own koi. */
  openMine(koi: Swimmer, words: Words, from: string) {
    if (!this.choice || this.stage !== "none" || this.paused) return false;
    this.free();
    this.mine = { words, from };
    this.gift = null;
    this.from = null;
    this.page.put(words, from);
    this.sheet.layout(this.half.x, this.half.y);
    this.start = { x: koi.x, y: koi.y, size: 0.62, turn: 0 };
    this.enter("out");
    if (this.since < 0) this.since = 0;
    this.page.open(true);
    return true;
  }

  /** A letter that has been read is still drifting off. */
  get folding() {
    return this.gone.age < 100;
  }

  /** The sheet is still folding away in the middle. */
  get closing() {
    return this.stage === "folding";
  }

  /** A letter, or a koi with one, is here or on its way. */
  get active() {
    return this.stage !== "none" || this.more;
  }

  /** The stranger's letter being read should not be here: it goes, and nobody meets it again until it is checked. */
  report() {
    const { gift } = this.page;
    if (gift) this.mail?.report(gift);
    this.close();
  }

  /** Back to how it was before anyone answered. */
  end() {
    if (this.stage === "open" || this.stage === "out") this.close();
    // One that was just opening goes softly, too.
    else if (this.stage === "opening") this.fading = 1;
    this.choice = this.mine = null;
    this.mood = 0;
    this.school.tempo = 1;
    this.page.mood(null);
    this.link(false, false);
    this.quiet = 0;
    this.free();
    this.lotuses.forEach((l) => l.leave());
    this.carriers = [];
    this.page.buds([]);
    if (this.stage !== "folding") this.enter("none");
    if (!this.fading) this.letter.set(0, 0, 1, 0, 0);
    for (const p of this.petals) if (p.age >= 0) p.age = Math.max(p.age, 60);
  }

  private free() {
    this.errand?.koi.follow(null);
    this.errand = null;
  }

  /** A few petals drift in from the edge, one after another. */
  private scatter() {
    const { random, half } = this;
    this.petals.forEach((p, i) => {
      const from = this.wide ? { x: -half.x * (0.2 + 0.9 * random()), y: half.y + 0.4 } : { x: -half.x - 0.4, y: half.y * (0.1 + 0.8 * random()) };
      p.at = i % 3 === 2 ? { x: half.x + 0.4, y: -half.y * 0.6 * random() } : from;
      const angle = (i / 3) * Math.PI * 2 + random();
      p.to = { x: Math.cos(angle) * half.x * 0.72, y: Math.sin(angle) * half.y * 0.72 };
      p.turn = random() * 6;
      p.spin = (random() < 0.5 ? -1 : 1) * (0.1 + 0.12 * random());
      p.size = 0.34 + 0.14 * random();
      // Never more than five petals on the water: the last one waits until the question's has gone.
      p.age = i < 2 ? -1.2 - i * 1.4 : -17;
    });
  }

  /** Who may come on a heavy day: the gentle ones, near the surface. */
  private get gentle(): Swimmer[] {
    const { koi, fish } = this.school;
    return koi.filter((k, i) => k !== this.school.kohaku && !fish[i].own && fish[i].art !== "ogon" && k.length > 2.1 && k.depth < 0.7);
  }

  /** Where it waits beside the open sheet, with its lotus on the far side from the words. */
  private resting(side: 1 | -1): Goal<null>[] {
    const { box } = this.sheet;
    const { half } = this;
    const places: Goal<null>[] = [];
    if (this.wide) {
      for (const lean of [0, 0.35, 0.7]) for (const y of [0.05, 0.25, 0.4]) places.push({ at: { x: box.left - 1.45, y: half.y * y }, heading: side * (Math.PI / 2 + lean), cost: 0, as: null });
    } else {
      for (const lean of [-0.3, 0, 0.3]) for (const x of [-0.3, 0, 0.2]) places.push({ at: { x: half.x * x, y: box.top + 1.25 }, heading: (side > 0 ? 0 : Math.PI) + lean, cost: 0, as: null });
    }
    return places;
  }

  /** A letter may still be on its way here; give it a moment. */
  private late(dt: number) {
    if (!this.mail?.asks || this.nextGift() || this.waited > LATE) return false;
    this.waited += dt;
    return true;
  }

  private arrive() {
    const { heavy } = this;
    // The koi someone left brings the letter they chose.
    this.gift = this.kept ?? this.nextGift();
    this.kept = null;
    const bearer = this.gift && this.turns.now(this.gift.koi);
    if (!bearer) this.gift = null;
    this.waited = 0;
    const size = heavy ? 1.35 : 1.6;
    const rest = this.wide ? { x: this.sheet.box.left, y: 0 } : { x: 0, y: this.sheet.box.top };
    const plans = (bearer ? [bearer] : heavy && this.gentle.length ? this.gentle : [this.school.kohaku]).map((koi) => {
      const goals: Goal<1 | -1>[] = [];
      for (const side of [1, -1] as const) {
        for (let i = 0; i < 12; i++) {
          const heading = (i / 12) * Math.PI * 2;
          // The flower, not the koi, comes to the middle.
          const off = koi.length * 0.13 + size * 0.46;
          const at = ahead(ahead({ x: 0, y: 0.1 }, heading, -koi.length * 0.06), heading + (side * Math.PI) / 2, -off);
          goals.push({ at, heading, cost: 1.5 * (1 - Math.cos(heading - Math.atan2(rest.y - at.y, rest.x - at.x))), as: side });
        }
      }
      return { koi, ...easiest(koi, koi.heading, goals, koi.length, this.half) };
    });
    const { koi, way, as: side } = plans.reduce((a, b) => (b.cost < a.cost ? b : a));
    const lotus = this.lotuses[0];
    lotus.join(koi, side, heavy ? 0 : 1, size);
    this.from = lotus;
    this.errand = send(koi, way, clamp(way.length / (heavy ? 3.2 : 2.6), heavy ? 0.7 : 0.9, heavy ? 1.8 : 2.3));
    this.enter("coming");
  }

  private lead() {
    if (!this.errand) return Infinity;
    const { koi, way, brisk } = this.errand;
    return bring(koi, way, brisk * Math.min(this.haste, 1.3));
  }

  private openLetter(lotus: Lotus) {
    this.from = lotus;
    lotus.bloomTo = 2;
    this.page.write(this.gift, this.heavy);
    if (this.gift) this.mail?.open(this.gift);
    this.sheet.layout(this.half.x, this.half.y);
    this.enter("opening");
  }

  /** A bud beside a koi was chosen. */
  pick(index: number) {
    const carrier = this.carriers[index];
    if (this.choice !== "okay" || this.stage !== "none" || !carrier) return;
    const { koi, lotus } = carrier;
    this.mine = null;
    this.gift = carrier.gift;
    this.carriers.splice(index, 1);
    lotus.koi = koi;
    const way = new Way(koi, koi.heading, ahead(koi, koi.heading, 1.1), koi.heading);
    this.errand = send(koi, way, Math.min(koi.speed, 0.8));
    this.openLetter(lotus);
  }

  another() {
    if (!this.choice || this.paused) return;
    if (this.stage === "opening" || this.stage === "coming" || (this.stage === "out" && !this.readable)) return;
    this.more = true;
    this.mine = null;
    if (this.stage === "open" || this.stage === "out") this.close();
  }

  /** Fold the letter up and let it go. */
  close() {
    if (this.stage !== "open" && this.stage !== "out") return;
    this.page.open(false);
    this.enter("folding");
  }

  update(dt: number) {
    const { choice } = this;
    this.time += dt;
    this.haste = toward(this.haste, this.hurried && this.coming ? 1.9 : 1, dt, 0.4);
    const quick = dt * this.haste;
    this.clock += quick * (this.stage === "out" && choice ? PACE[choice] : 1);
    if (this.since >= 0) this.since += dt;
    this.spent += dt;
    if (this.set && this.stage === "waiting") this.clock = 0;
    if (this.stage === "waiting" && choice && this.clock > WAIT[choice] && !this.late(dt)) this.arrive();
    const left = this.lead();
    if (this.stage === "coming" && choice) {
      const [soonest, latest] = OPENS[choice];
      if ((left < 1.7 && this.clock > soonest) || this.clock > latest) this.openLetter(this.from!);
    }

    if (choice === "okay") this.tend(dt);
    if (choice && choice !== "asked" && !this.paused) {
      if (!this.linked && this.spent > LINKS_AFTER) this.link(true, false);
      else if (this.linked && !this.offered && (choice === "okay" || this.since > MORE_AFTER[choice])) this.link(true, true);
    }
    const reading = this.stage !== "none" || this.more || this.paused;
    const counts = choice === "okay" || choice === "asked" || (this.since >= 0 && choice !== null);
    this.quiet = counts && !reading ? this.quiet + dt : this.stage === "none" ? this.quiet : 0;

    // Asked for another: on an okay day, the next bud there is.
    if (this.set) {
      // First things first.
    } else if (this.more && this.stage === "none" && choice === "okay") {
      this.nextBud = Math.min(this.nextBud, 0);
      const ready = this.carriers.findIndex((c) => c.lotus.shown > 0.7);
      if (ready >= 0) {
        this.more = false;
        this.pick(ready);
      }
    } else if (this.more && this.stage === "none" && !this.errand && choice) {
      this.more = false;
      this.arrive();
    } else if (this.more && this.stage === "none" && this.late(dt)) {
      // Another letter is nearly here.
    } else if (this.more && this.stage === "none" && this.nextGift() && !this.brings(this.nextGift()!.koi, this.errand?.koi)) {
      // Someone else's koi brings the next one.
      this.more = this.settled = false;
      this.free();
      this.from?.leave();
      this.arrive();
    } else if (this.more && this.stage === "none") {
      // Otherwise a new bud comes up beside the same koi.
      this.more = false;
      this.waited = 0;
      this.gift = this.nextGift();
      const old = this.from;
      old?.leave();
      const next = this.lotuses.find((l) => l !== old && l.shown === 0) ?? this.lotuses[1];
      const koi = this.errand?.koi ?? this.school.kohaku;
      next.join(koi, old?.side ?? 1, choice === "heavy" ? 0 : 1, choice === "heavy" ? 1.35 : 1.6);
      this.openLetter(next);
      // It has to surface before it can open.
      this.clock = -1;
      next.bloomTo = next.bloom;
    }

    this.carry(dt);
    for (const lotus of this.lotuses) lotus.update(quick, this.half, choice === "okay" || !this.active ? this.school.keep : undefined);
    this.float(dt);
  }

  /** Whether this swimmer already looks like that koi. */
  private brings({ art, color }: Koi, koi: Swimmer | undefined) {
    const fish = koi && this.school.fish[this.school.koi.indexOf(koi)];
    return !!fish && fish.art === art && (fish.color ?? NATURAL) === color;
  }

  /** On an okay day a few koi always have a bud beside them. */
  private tend(dt: number) {
    if (this.paused || this.set) return;
    this.nextBud -= dt;
    if (this.nextBud <= 0 && this.carriers.length < 3 && !this.late(dt)) {
      this.nextBud = this.carriers.length < 2 ? 0.8 : 6;
      const taken = this.carriers.map((c) => c.koi);
      const lotus = this.lotuses.find((l) => l.shown === 0 && l.shownTo === 0);
      const { half } = this;
      const able = this.school.koi.filter((k, i) => !taken.includes(k) && k !== this.errand?.koi && !this.school.fish[i].own && this.school.fish[i].depth < 0.7 && k.length > 1.9);
      const inView = able.filter((k) => Math.abs(k.x) < half.x - 1.4 && Math.abs(k.y) < half.y - 1.4);
      // Buds with letters people left come first, each beside the koi they chose.
      let gift = lotus ? this.nextGift() : null;
      const bearer = gift && this.turns.now(gift.koi, this.errand ? [...taken, this.errand.koi] : taken);
      if (!bearer) gift = null;
      const koi = bearer ?? inView[Math.floor(this.random() * inView.length)];
      if (lotus && koi) {
        lotus.join(koi, this.random() < 0.5 ? 1 : -1, 0, 1.15);
        this.carriers.push({ koi, lotus, since: this.time, gift });
      }
    }
    const open = this.stage !== "none";
    this.page.buds(
      this.carriers.map(({ lotus }): BudPlace => {
        if (open || lotus.shown < 0.5) return null;
        const box = this.page.sheet.parentElement!.getBoundingClientRect();
        return { x: (lotus.x / this.half.x / 2 + 0.5) * box.width, y: (0.5 - lotus.y / this.half.y / 2) * box.height };
      }),
    );
  }

  /** The letter itself: resting in the flower, out, unfolding, inked, and away. */
  private carry(dt: number) {
    const { sheet, letter, from, clock: t } = this;
    const middle = sheet.middle;
    const wide = sheet.size.x > sheet.size.y;
    const small = 0.62;
    const sway = { x: 0.05 * Math.sin(this.time * 0.41), y: 0.06 * Math.sin(this.time * 0.33 + 1), turn: 0.011 * Math.sin(this.time * 0.29) };

    if (this.stage === "opening" && from) {
      if (t < 0) from.bloomTo = from.bloom;
      else from.bloomTo = 2;
      // Seen inside as the petals part.
      const seen = smooth(from.bloom, 1.15, 1.75);
      letter.order = 6.8;
      this.last = [from.x, from.y, from.size * 0.4 * (0.8 + 0.2 * seen), from.turn * 0.3, seen];
      letter.set(...this.last);
      if (from.bloom > 1.98 && t > 0.6) {
        this.enter("out");
        this.start = { x: from.x, y: from.y, size: from.size * 0.4, turn: from.turn * 0.3 };
        if (this.since < 0) this.since = 0;
        this.page.open(true);
        // Its koi moves aside to where it will rest.
        if (this.choice !== "okay" && this.errand && !this.settled) {
          this.settled = true;
          const { koi } = this.errand;
          const { way } = easiest(koi, koi.heading, this.resting(from.side), koi.length, this.half);
          this.errand = send(koi, way, clamp(way.length / 4.5, 0.6, 1.5));
        }
      }
    } else if (this.stage === "out" || this.stage === "open") {
      if (this.stage === "out") {
        const rise = smooth(t, 0, 1.7);
        const { start } = this;
        // The folded sheet is a third of the open one each way.
        const goal = (wide ? sheet.size.x : sheet.size.y) / 3;
        const x = start.x + (middle.x - start.x) * rise;
        const y = start.y + (middle.y - start.y) * rise + 0.35 * Math.sin(rise * Math.PI);
        const turn = start.turn * (1 - rise) + (wide ? 0 : (Math.PI / 2) * rise);
        const swap = smooth(t, 1.35, 1.75);
        letter.set(x, y, start.size + (goal * small - start.size) * rise, turn, (this.mine ? smooth(t, 0, 0.7) : 1) * (1 - smooth(t, 1.6, 1.85)));
        const scale = small + (1 - small) * smooth(t, 1.5, 3.9);
        sheet.set(x + sway.x * swap, y + sway.y * swap, scale, sway.turn * swap, smooth(t, 2.5, 4.0), smooth(t, 1.7, 3.2), clamp((t - 3.3) / 2.5, 0, 1), swap);
        if (this.choice === "okay" && t > 2.2 && this.errand) {
          this.free();
          from?.leave();
        }
        if (t > 6.2) this.enter("open");
      } else {
        sheet.set(middle.x + sway.x, middle.y + sway.y, 1, sway.turn, 1, 1, 1, 1);
        letter.set(0, 0, 1, 0, 0);
      }
    } else if (this.stage === "folding") {
      const x = middle.x + sway.x;
      const y = middle.y + sway.y;
      letter.set(0, 0, 1, 0, 0);
      const scale = 1 - 0.38 * smooth(t, 0.3, 1.7);
      const swap = smooth(t, 1.45, 1.8);
      sheet.set(x, y, scale, sway.turn, 1 - smooth(t, 0, 1.1), 1 - smooth(t, 0.55, 1.6), 1, 1 - swap);
      if (t > 1.45 && this.gone.age > 100) {
        const size = ((wide ? sheet.size.x : sheet.size.y) / 3) * small;
        const pad = this.nearestPad({ x, y });
        this.gone = { x, y, toX: pad.x, toY: pad.y, size, turn: wide ? 0 : Math.PI / 2, age: 0 };
      }
      if (t > 1.85) {
        this.enter("none");
        if (this.choice === "okay") this.nextBud = Math.max(this.nextBud, 3);
      }
    } else {
      sheet.set(0, 0, 1, 0, 0, 0, 0, 0);
    }

    if (this.fading > 0) {
      this.fading = this.stage === "none" ? Math.max(this.fading - dt / 0.7, 0) : 0;
      const [x, y, size, turn, seen] = this.last;
      if (this.stage === "none") letter.set(x, y, size, turn, seen * this.fading);
    }

    // Folded, it drifts off and slips under a lily pad.
    const { gone } = this;
    if (gone.age < 100) {
      gone.age += this.paused ? dt * 1.7 : dt;
      const go = smooth(gone.age, 0.1, 5.4);
      const shrink = 1 - 0.45 * smooth(gone.age, 0, 3);
      const bow = 0.5 * Math.sin(go * Math.PI);
      this.leaving.order = 4.8;
      this.leaving.set(gone.x + (gone.toX - gone.x) * go, gone.y + (gone.toY - gone.y) * go + bow, gone.size * shrink, gone.turn + 0.7 * go, smooth(gone.age, 0, 0.35) * (1 - smooth(gone.age, 4.9, 5.7)));
      if (gone.age > 5.8) gone.age = Infinity;
    }
  }

  /** A letter seen in its flower when everything was put away, and how much of it is left. */
  private fading = 0;
  private last: [number, number, number, number, number] = [0, 0, 1, 0, 0];
  private start = { x: 0, y: 0, size: 1, turn: 0 };

  private nearestPad(from: Point): Point {
    const pads = this.pads();
    return pads.reduce((a, b) => (Math.hypot(b.x - from.x, b.y - from.y) < Math.hypot(a.x - from.x, a.y - from.y) ? b : a), pads[0] ?? { x: this.half.x + 1, y: 0 });
  }

  private float(dt: number) {
    for (const p of this.petals) {
      if (p.age === -1) continue;
      p.age += dt;
      if (p.age < 0) continue;
      p.at.x = toward(p.at.x, p.to.x, dt, 7);
      p.at.y = toward(p.at.y, p.to.y, dt, 7);
      p.turn += p.spin * dt;
      const wave = this.time * 0.5 + p.size * 40;
      const at = p.shy.from(p.at, p.size * 0.6, this.school.keep, this.hold, dt);
      p.sprite.set(at.x + 0.12 * Math.sin(wave), at.y + 0.12 * Math.cos(wave * 0.8), p.size, p.turn, smooth(p.age, 0, 1) * (1 - smooth(p.age, 60, 66)) * p.shy.shown, 0.2 * Math.sin(wave), 0.2 * Math.cos(wave));
      if (p.age > 66) p.age = -1;
    }
  }

  dispose() {
    [...this.lotuses.flatMap((l) => l.sprites), this.letter, this.leaving, ...this.petals.map((p) => p.sprite)].forEach((s) => s.dispose());
    this.sheet.dispose();
  }
}

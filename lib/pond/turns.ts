import { KINDS, NATURAL, type Koi } from "./kinds";
import { clamp, seeded, smooth } from "./random";
import { suits, type School } from "./school";
import type { Swimmer } from "./swim";
import { easiest, type Goal, type Point, type Way } from "./way";

/** On its way to a lily pad; going deep where it is; out of sight; coming out from under a pad; or rising where it is. */
type Step = "going" | "deep" | "under" | "out" | "rising";
type Turn = { i: number; art: string; color: string; own: boolean; step: Step; clock: number; wait: number; way: Way | null; from: Point | null; stays: boolean };
type Pad = Point & { size: number };

/** How long one koi stays before the next takes its place, in seconds. */
const EVERY = 62;

/**
 * The koi people have left take turns. Every minute or so one slips under the lily pads and
 * another swims out. A visitor's own koi has its place for the whole visit.
 */
export class Turns {
  private turns: Turn[] = [];
  private next = EVERY;
  private half: Point = { x: 1, y: 1 };
  private random = seeded(Math.floor(Math.random() * 1e9));
  /** Kinds waiting their turn: those people have left first, and then ours. */
  private line: Koi[] = [];
  /** Koi busy with something else. */
  busy: () => (Swimmer | null | undefined)[] = () => [];

  constructor(private school: School, private pads: () => Pad[], private ready: (art: string) => boolean) {}

  set seed(seed: number) {
    this.random = seeded(seed + 311);
  }

  resize(halfWidth: number, halfHeight: number) {
    this.half = { x: halfWidth, y: halfHeight };
  }

  /** Fresh news of who has been left. If the pond has none of them yet, they start coming sooner. */
  welcome(koi: Koi[], already: boolean) {
    this.line = [...koi, ...KINDS.filter((k) => !koi.some((o) => o.art === k.art)).map((k) => ({ art: k.art, color: NATURAL }))];
    if (!already && koi.length) this.next = Math.min(this.next, 6);
  }

  private turning(i: number) {
    return this.turns.some((t) => t.i === i);
  }

  /** Places that may change hands now: never our large Kohaku, nor a visitor's own koi. */
  private free() {
    const busy = this.busy();
    return this.school.koi.map((_, i) => i).filter((i) => i > 0 && !this.school.fish[i].own && !this.turning(i) && !busy.includes(this.school.koi[i]) && !this.school.koi[i].guided);
  }

  private begin(i: number, art: string, how: Partial<Turn>) {
    this.turns.push({ i, art, color: NATURAL, own: false, step: "going", clock: 0, wait: 2.5, way: null, from: null, stays: false, ...how });
  }

  /** The place whose change fits this kind: a second one may come, but never a second Ogon. */
  private placeFor(art: string, places: number[]) {
    const { fish, koi } = this.school;
    const others = (i: number) => fish.filter((_, n) => n !== i).map((f) => f.art);
    const able = places.filter((i) => suits(art, others(i)));
    const edge = (i: number) => Math.max(Math.abs(koi[i].x) / this.half.x, Math.abs(koi[i].y) / this.half.y);
    // Whoever is out of sight already, or else nearest the bank.
    return able.sort((a, b) => koi[b].dive - koi[a].dive || edge(b) - edge(a))[0] as number | undefined;
  }

  /** Have a koi of this kind here, big enough to bring a letter. */
  call({ art, color }: Koi) {
    const { fish } = this.school;
    if (fish.some((f, i) => f.art === art && (f.color ?? NATURAL) === color && this.school.carries(i)) || !this.ready(art)) return;
    if (this.turns.some((t) => t.art === art && t.color === color && this.school.carries(t.i))) return;
    const i = this.placeFor(art, this.free().filter((n) => this.school.carries(n)));
    if (i !== undefined) this.begin(i, art, { color, way: this.toPad(this.school.koi[i]) });
  }

  /** The same, needed now: one goes deep where it is and rises as the other. */
  now({ art, color }: Koi, not: Swimmer[] = []): Swimmer | null {
    const { fish, koi } = this.school;
    const here = koi.findIndex((k, i) => fish[i].art === art && (fish[i].color ?? NATURAL) === color && !fish[i].own && this.school.carries(i) && !not.includes(k) && !this.turning(i));
    if (here >= 0) return koi[here];
    if (!this.ready(art)) return null;
    // One that was about to change can become this one at once.
    const coming = this.turns.find((t) => this.school.carries(t.i) && !t.own && !not.includes(koi[t.i]) && (t.art === art || suits(art, fish.filter((_, n) => n !== t.i).map((f) => f.art))));
    if (coming) this.turns.splice(this.turns.indexOf(coming), 1);
    const i = coming?.i ?? this.placeFor(art, this.free().filter((n) => this.school.carries(n) && !not.includes(koi[n])));
    if (i === undefined) return null;
    koi[i].follow(null);
    this.begin(i, art, { color, step: "deep", stays: true, wait: 0 });
    return koi[i];
  }

  /** A visitor's own koi comes back out from under the pad where it went, and stays. */
  settle({ art, color }: Koi, from: Point | null, wait = 3.6) {
    const { fish } = this.school;
    const busy = this.busy();
    const places = fish.map((_, i) => i).filter((i) => i > 0 && !busy.includes(this.school.koi[i]));
    const others = places.filter((i) => !fish[i].own);
    const pick = others.length ? others : places;
    // Only the newest is theirs; the one before it is one of the pond's now.
    for (const f of fish) f.own = false;
    const same = pick.filter((i) => fish[i].art === art);
    const i = same[0] ?? this.placeFor(art, pick) ?? pick[0];
    if (i === undefined) return null;
    this.turns = this.turns.filter((t) => t.i !== i);
    this.school.koi[i].follow(null);
    this.begin(i, art, { color, own: true, step: "deep", from, wait });
    return this.school.koi[i];
  }

  /** Somebody is looking for this koi: whatever change it was in the middle of is over now. Says whether there was one. */
  finish(koi: Swimmer) {
    const turn = this.turns.find((t) => this.school.koi[t.i] === koi);
    if (!turn) return false;
    if (turn.step === "going" || turn.step === "deep") this.school.change(turn.i, turn.art, turn.own, turn.color);
    this.turns.splice(this.turns.indexOf(turn), 1);
    koi.follow(null);
    return true;
  }

  /** Without movement: simply be there. */
  still({ art, color }: Koi) {
    const { fish } = this.school;
    const places = fish.map((_, i) => i).filter((i) => i > 0 && !fish[i].own);
    const i = places.find((n) => fish[n].art === art) ?? this.placeFor(art, places) ?? places[0] ?? 1;
    this.school.change(i, art, true, color);
  }

  private toPad(koi: Swimmer): Way | null {
    const pads = this.pads();
    if (!pads.length) return null;
    const goals: Goal<null>[] = pads.flatMap((at) => Array.from({ length: 8 }, (_, n) => ({ at, heading: (n / 8) * Math.PI * 2, cost: 2.5 * Math.max(3 - at.size, 0) + (this.school.keep.near(at.x, at.y, 0.2) ? 6 : 0), as: null })));
    return easiest(koi, koi.heading, goals, koi.length, this.half).way;
  }

  /** Under a good large pad, away from the others and from any words. */
  private wayOut(): Point {
    const { koi, keep } = this.school;
    const score = (p: Pad) => p.size + 0.5 * Math.min(4, ...koi.map((k) => Math.hypot(k.x - p.x, k.y - p.y))) - (keep.near(p.x, p.y, 0.4) ? 5 : 0) + this.random() * 1.5;
    const pads = this.pads().map((p) => ({ p, s: score(p) }));
    return pads.length ? pads.reduce((a, b) => (b.s > a.s ? b : a)).p : { x: this.half.x * 0.8, y: -this.half.y * 0.8 };
  }

  /** Calm: nobody is leaving a koi just now. */
  update(dt: number, calm: boolean) {
    if (calm) this.next -= dt;
    if (this.next <= 0 && !this.turns.length) {
      const free = this.free();
      const at = this.line.findIndex(({ art }) => this.ready(art) && !this.school.fish.some((f) => f.art === art));
      const any = at >= 0 ? at : this.line.findIndex(({ art }) => this.ready(art) && this.placeFor(art, free) !== undefined);
      this.next = any >= 0 ? EVERY * (0.85 + 0.3 * this.random()) : 5;
      if (any >= 0) {
        const [next] = this.line.splice(any, 1);
        const { art, color } = next;
        // Back to the end of the line, to come round again.
        this.line.push(next);
        const fits = free.filter((i) => this.placeFor(art, [i]) !== undefined);
        const i = fits[Math.floor(this.random() * fits.length)];
        if (i !== undefined) this.begin(i, art, { color, way: this.toPad(this.school.koi[i]) });
      }
    }
    for (const turn of [...this.turns]) this.step(turn, dt);
  }

  private step(turn: Turn, dt: number) {
    const koi = this.school.koi[turn.i];
    const enter = (step: Step) => {
      turn.step = step;
      turn.clock = 0;
    };
    turn.clock += dt;
    if (turn.step === "going") {
      if (!turn.way) return enter("deep");
      const left = turn.way.remaining(koi.step);
      koi.follow({ path: turn.way.path, speed: clamp(0.8 * koi.pace + 0.45, 0.9, 1.3) });
      koi.sunk = Math.max(koi.sunk, 1 - smooth(left, 0.1, 1.7));
      if (left < 0.15 || koi.arrived || turn.clock > 30) {
        koi.follow(null);
        enter("deep");
      }
    } else if (turn.step === "deep") {
      koi.sunk = Math.min(koi.sunk + dt / 0.7, 1);
      if (Math.max(koi.sunk, koi.dive) < 1) return;
      koi.sunk = 1;
      this.school.change(turn.i, turn.art, turn.own, turn.color);
      enter(turn.stays ? "rising" : "under");
    } else if (turn.step === "under") {
      if (turn.clock < turn.wait) return;
      const at = turn.from ?? this.wayOut();
      koi.place(at.x, at.y, Math.atan2(-at.y, -at.x) + (this.random() - 0.5) * 0.5);
      koi.speed = 0.7;
      koi.effort = 0.5;
      koi.invite();
      enter("out");
    } else {
      koi.sunk = Math.max(koi.sunk - dt / (turn.step === "out" ? 2.4 : 0.9), 0);
      if (koi.sunk === 0) this.turns.splice(this.turns.indexOf(turn), 1);
    }
  }
}

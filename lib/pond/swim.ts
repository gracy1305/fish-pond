import { inside, wider, type Clearing, type Keep } from "./keep";
import { clamp, drift, smooth, type Random } from "./random";

/** How a koi moves and decides. Nothing here draws, so long runs can be tested without a screen. */

/** The point on the body that follows the path, as a share of its length. */
export const PIVOT = 0.28;
export const COLUMNS = 56;
/** Where the picture's right and left edges fall along the body: 0 is the nose, 1 the tail tip. */
const FIRST = -0.0515;
const LAST = 1.0511;
const HISTORY = 128;

export const columnPlace = (c: number) => FIRST + ((LAST - FIRST) * c) / COLUMNS;

const turnBetween = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export type Nature = {
  /** Nose to tail, in pond units. */
  length: number;
  /** 0 near the surface, 1 near the stones. */
  depth: number;
  /** Its own natural speed; the Kohaku is 1. */
  pace: number;
  /** 0 ignores visitors entirely. */
  curiosity: number;
};

/** Where a cursor or resting finger is, in pond units. */
export type Visitor = { x: number; y: number };

/** Everyone and everything a koi minds: the others, a visitor, open water left free, and the page's words. */
export type Company = { koi: Swimmer[]; visitor: Visitor | null; clearing?: Clearing | null; keep?: Keep };

/** One long curve to follow, and how fast. */
export type Guide = {
  path: { x: number; y: number }[];
  speed: number;
  /** How strongly the tail beats; by itself, it follows the speed. */
  effort?: number;
  /** Follows a tight curve closely, turning at most this fast, in radians a second. */
  nimble?: number;
};

type Mood = "swim" | "glide" | "rest";

const MOODS: Record<Mood, { speed: number; effort: number; min: number; max: number }> = {
  swim: { speed: 1.05, effort: 1, min: 3.5, max: 7 },
  glide: { speed: 0.5, effort: 0.3, min: 3, max: 5.5 },
  rest: { speed: 0.06, effort: 0.08, min: 5, max: 8 },
};

const FIRST_TURNS = [-1, -0.62, -0.32, -0.1, 0.1, 0.32, 0.62, 1];
const THEN_TURNS = [-0.9, -0.3, 0.3, 0.9];
const PLAN_STEPS = 12;

export class Swimmer {
  length: number;
  readonly depth: number;
  /** 1 with its mouth wide open. */
  mouth = 0;
  readonly pace: number;
  x = 0;
  y = 0;
  heading: number;
  speed: number;
  turning = 0;
  mood: Mood = "swim";
  effort = 0.6;
  beat: number;
  finBeat: number;
  /** x, y and direction of the spine at every column, nose first. */
  readonly spine = new Float32Array((COLUMNS + 1) * 3);

  private readonly random: Random;
  private readonly curiosity: number;
  private readonly rhythm: number;
  velocityX = 0;
  velocityY = 0;
  private time = 0;
  private moodEnds: number;
  private half = { x: 8, y: 4.5 };
  private goalX = 0;
  private goalY = 0;
  private goalEnds = 0;
  private planned = 0;
  private nextPlan = 0;
  private lastMiddle = 0;
  private turnBack: "no" | "to open water" | "now" = "no";
  private turnBackEnds = 0;
  /** How far round it has gone without turning back, in radians. */
  private wound = 0;
  private bends = new Float32Array(HISTORY);
  private bendAt = 0;
  private bendClock = 0;
  private meander: (t: number) => number;
  private finDrift: (t: number) => number;

  /** 0 in its usual water, 1 gone into the dark below. */
  sunk = 0;
  /** 0 not there yet, 1 fully there. */
  shown = 1;
  /** The same as sunk, but for going under what must stay clear. */
  dive = 0;
  /** Something else moves it just now, step by step, with ride. */
  ridden = false;
  private guide: Guide | null = null;
  private along = 0;

  private noticeAt = 0;
  private curiousUntil = 0;
  private boredUntil = 0;
  private fright = 0;
  private frightAt = Infinity;
  private frightSize = 0;
  private fleeX = 0;
  private fleeY = 0;

  constructor(nature: Nature, random: Random) {
    this.random = random;
    this.length = nature.length;
    this.depth = nature.depth;
    this.pace = nature.pace;
    this.curiosity = nature.curiosity;
    this.heading = random() * Math.PI * 2;
    this.speed = 0.7 * nature.pace;
    this.beat = random() * 6;
    this.finBeat = random() * 6;
    // Smaller koi beat a little faster, and no two beat alike.
    this.rhythm = clamp(Math.pow(4.7 / nature.length, 0.3), 1, 1.25) * (0.94 + random() * 0.12);
    this.meander = drift(random, 15 + random() * 6);
    this.finDrift = drift(random, 8 + random() * 3);
    this.moodEnds = 2 + random() * 5;
    this.nextPlan = random() * 0.4;
    this.lastMiddle = -random() * 15;
  }

  setBounds(halfWidth: number, halfHeight: number) {
    // The same pond as before: whoever is just swimming in stays where it is.
    if (this.half.x === halfWidth && this.half.y === halfHeight) return;
    this.half.x = halfWidth;
    this.half.y = halfHeight;
    this.x = clamp(this.x, -halfWidth + 1, halfWidth - 1);
    this.y = clamp(this.y, -halfHeight + 1, halfHeight - 1);
    this.goalEnds = 0;
  }

  /** Swim exactly here, this moment, facing this way; the body bends as it would have. Instead of update. */
  ride(at: { x: number; y: number; heading: number }, speed: number, effort: number, dt: number) {
    this.time += dt;
    const turn = turnBetween(at.heading - this.heading);
    this.heading += turn;
    this.turning += (turn / dt - this.turning) * (1 - Math.exp(-dt / 0.12));
    this.speed = speed;
    this.effort += (effort - this.effort) * (1 - Math.exp(-dt / 0.5));
    this.x = at.x;
    this.y = at.y;
    this.velocityX = Math.cos(this.heading) * speed;
    this.velocityY = Math.sin(this.heading) * speed;
    this.flex(dt);
  }

  /** Follow one curve instead of choosing its own way; null lets it go. */
  follow(guide: Guide | null) {
    if (guide && guide.path !== this.guide?.path) this.along = 0;
    if (!guide && this.guide) this.goalEnds = this.nextPlan = this.wound = 0;
    this.guide = guide;
  }

  /** It has come to the end of its curve. */
  get arrived() {
    return !!this.guide && this.along >= this.guide.path.length - 2;
  }

  /** The tip of the tail, as last posed. */
  get tail() {
    return { x: this.spine[COLUMNS * 3], y: this.spine[COLUMNS * 3 + 1] };
  }

  /** Which step of its curve it has reached. */
  get step() {
    return this.along;
  }

  get guided() {
    return this.guide !== null;
  }

  /** Be here, facing this way, as if it had been swimming straight. */
  place(x: number, y: number, heading: number) {
    this.x = x;
    this.y = y;
    this.heading = heading;
    this.turning = this.wound = 0;
    this.velocityX = this.velocityY = 0;
    this.bends.fill(0);
  }

  /** Turn toward a point a little further along the curve. */
  private steer({ path, speed, nimble }: Guide) {
    const away = (i: number) => Math.hypot(path[i].x - this.x, path[i].y - this.y);
    while (this.along < path.length - 1 && away(this.along + 1) <= away(this.along)) this.along++;
    let ahead = this.along;
    while (ahead < path.length - 1 && away(ahead) < (nimble ? 0.9 : 1.5)) ahead++;
    const far = Math.max(away(ahead), 0.6);
    const off = turnBetween(Math.atan2(path[ahead].y - this.y, path[ahead].x - this.x) - this.heading);
    this.tightest = Math.min(1 / (this.length * 0.36), (nimble ?? 0.8) / Math.max(speed, 0.4));
    this.planned = clamp((2 * Math.sin(clamp(off, -1.5, 1.5))) / far / this.tightest, -1, 1);
  }

  /** Go and see the middle again, if it was only waiting for room. */
  invite() {
    this.lastMiddle = this.time - 60;
    this.goalEnds = 0;
  }

  /** Swim off somewhere else, after having been still. */
  setOff() {
    this.mood = "swim";
    this.moodEnds = this.time + 6;
    this.goalEnds = this.nextPlan = this.wound = 0;
  }

  /** Clear water between the koi and the screen's edge, so fins and tail stay in view. */
  private get margin() {
    return this.length * 0.2 + 0.42;
  }

  private inMiddle(x: number, y: number, size = 0.42) {
    return Math.hypot(x / this.half.x, y / this.half.y) < size;
  }

  get curious() {
    return this.time < this.curiousUntil;
  }

  get startled() {
    return this.fright > 0.12;
  }

  /** Whether any of its body lies over these words, or within this much of them. */
  over(c: Clearing, by: number) {
    const near = this.length + by;
    if (Math.abs(this.x - c.x) > c.halfWidth + near || Math.abs(this.y - c.y) > c.halfHeight + near) return false;
    this.pose();
    for (let n = 0; n <= COLUMNS; n += 4) {
      const share = n / COLUMNS;
      const wide = (share > 0.18 && share < 0.62 ? 0.15 : 0.05) * this.length + by;
      if (inside(wider(c, wide), this.spine[n * 3], this.spine[n * 3 + 1]) > 0) return true;
    }
    return false;
  }

  /** Something touched the water. Near koi leave, a moment after the ripple starts. Less than 1 only hurries them a little. */
  startle(x: number, y: number, much = 1) {
    const midX = this.x - Math.cos(this.heading) * this.length * 0.12;
    const midY = this.y - Math.sin(this.heading) * this.length * 0.12;
    const d = Math.hypot(midX - x, midY - y);
    const reach = 4.4;
    if (d > reach) return;
    this.frightSize = much * (1 - 0.55 * (d / reach));
    this.frightAt = this.time + 0.05 + d / 9;
    this.fleeX = x;
    this.fleeY = y;
  }

  private pickMood() {
    const r = this.random();
    // Swimming always melts into gliding; only a glide can settle into a rest.
    if (this.mood === "swim") this.mood = "glide";
    else if (this.mood === "glide") this.mood = r < 0.55 ? "rest" : "swim";
    else this.mood = r < 0.85 ? "swim" : "glide";
    // The middle is for passing through, not for stopping.
    if (this.mood === "rest" && this.inMiddle(this.x, this.y, 0.55)) this.mood = "swim";
    // Nor is right beside the bank, where a slow turn would swing the tail out of view.
    const bank = Math.min(this.half.x - Math.abs(this.x), this.half.y - Math.abs(this.y));
    if (this.mood === "rest" && bank < this.length * 0.5 && r < 0.4) this.mood = "glide";
    const { min, max } = MOODS[this.mood];
    this.moodEnds = this.time + min + this.random() * (max - min);
  }

  /** How far a full turn, begun here and heading this way, would stray outside open water. */
  private strays(x: number, y: number, way: number, side: number) {
    const wide = Math.max(this.length * 0.42, 1.6);
    const clear = wide + this.margin - this.length * 0.16;
    const overX = Math.abs(x - Math.sin(way) * side * wide) - Math.max(this.half.x - clear, 0.2);
    const overY = Math.abs(y + Math.cos(way) * side * wide) - Math.max(this.half.y - clear, 0.2);
    return Math.max(overX, 0) + Math.max(overY, 0);
  }

  /**
   * After a lap one way: first take a long line to where there is room, then turn back there.
   * Beside the bank there is only one way to turn, and circling the middle never ends.
   */
  private unwind(company: Company) {
    const round = Math.abs(this.wound);
    const back = -Math.sign(this.wound);
    if (round < 3) this.turnBack = "no";
    else if ((this.turnBack === "no" && round > 3.8) || (this.turnBack === "now" && this.time > this.turnBackEnds)) {
      this.turnBack = "to open water";
      this.turnBackEnds = 0;
    }
    if (this.turnBack !== "to open water") return;

    const near = Math.hypot(this.goalX - this.x, this.goalY - this.y);
    const enough = this.turnBackEnds && near < 1.6 ? 0.7 : 0.12;
    if (this.strays(this.x, this.y, this.heading, back) < enough) {
      this.turnBack = "now";
      this.turnBackEnds = this.time + 5;
      const across = Math.max(this.length * 0.42, 1.6) * 1.9;
      this.goalX = this.x - Math.sin(this.heading) * back * across;
      this.goalY = this.y + Math.cos(this.heading) * back * across;
      this.goalEnds = this.time + 4;
      this.nextPlan = 0;
      return;
    }
    if (this.time < this.turnBackEnds && near > 1) return;
    let least = Infinity;
    for (let i = 0; i < 40; i++) {
      const x = (this.random() * 2 - 1) * (this.half.x - this.margin - this.length * 0.2);
      const y = (this.random() * 2 - 1) * (this.half.y - this.margin - this.length * 0.2);
      const far = Math.hypot(x - this.x, y - this.y);
      if (far < 2.5) continue;
      const way = Math.atan2(y - this.y, x - this.x);
      const effort = this.barred(company, x, y) * 6 + this.strays(x, y, way, back) * 3 + Math.abs(turnBetween(way - this.heading)) * 1.2 + far * 0.12;
      if (effort < least) {
        least = effort;
        this.goalX = x;
        this.goalY = y;
      }
    }
    this.goalEnds = this.turnBackEnds = this.time + 6;
  }

  private pickGoal(company: Company) {
    const roomX = this.half.x - this.margin - this.length * 0.3;
    const roomY = this.half.y - this.margin - this.length * 0.3;
    const due = smooth(this.time - this.lastMiddle, 6, 20);
    // Take turns in the middle rather than all crossing at once.
    const crossing = company.koi.filter((k) => k !== this && k.inMiddle(k.x, k.y, 0.5)).length;
    const quiet = 1 / (1 + 0.7 * crossing);
    let best = -Infinity;
    for (let i = 0; i < 20; i++) {
      const x = (this.random() * 2 - 1) * roomX;
      const y = (this.random() * 2 - 1) * roomY;
      const wayX = x - this.x;
      const wayY = y - this.y;
      const far = Math.hypot(wayX, wayY);
      // Does the way there lead across the open middle?
      const along = clamp(-(this.x * wayX + this.y * wayY) / (far * far || 1), 0, 1);
      const pass = Math.hypot((this.x + wayX * along) / this.half.x, (this.y + wayY * along) / this.half.y);
      let score = Math.min(far, 7) * 0.5 + this.random() * 1.2;
      score -= this.barred(company, x, y) * 9;
      if (!company.clearing) score += (1 - smooth(pass, 0.1, 0.5)) * (0.8 + 3 * due) * quiet;
      if (this.inMiddle(x, y)) score -= 2.5;
      // After a while turning one way, somewhere on the other side is more inviting.
      const side = Math.sign(turnBetween(Math.atan2(wayY, wayX) - this.heading));
      if (side === Math.sign(this.wound)) score -= 5 * smooth(Math.abs(this.wound), 2, 5);
      for (const other of company.koi) {
        if (other === this) continue;
        // Look for quiet water, now and where the others are heading.
        score -= 2 * (1 - smooth(Math.hypot(other.x - x, other.y - y), 1, 5));
        score -= 2 * (1 - smooth(Math.hypot(other.goalX - x, other.goalY - y), 1, 5));
      }
      if (score > best) {
        best = score;
        this.goalX = x;
        this.goalY = y;
      }
    }
    this.goalEnds = this.time + 7 + this.random() * 6;
  }

  /** How much of the way there is not theirs to use. */
  private barred({ clearing, keep }: Company, x: number, y: number) {
    let sum = clearing ? this.blocked(clearing, x, y) : 0;
    for (const room of keep?.room ?? []) sum += this.blocked(room, x, y);
    return Math.min(sum, 2);
  }

  /** How much of the straight way there, body and all, would cross the clearing: 0 to 1. */
  private blocked(clearing: Clearing, x: number, y: number) {
    const wide = { ...clearing, halfWidth: clearing.halfWidth + 0.7, halfHeight: clearing.halfHeight + 0.7 };
    let hits = 0;
    for (let i = 1; i <= 6; i++) {
      if (inside(wide, this.x + ((x - this.x) * i) / 6, this.y + ((y - this.y) * i) / 6) > 0) hits++;
    }
    return hits / 6 + (inside(wide, x, y) > 0 ? 1 : 0);
  }

  private notice({ visitor, koi }: Company) {
    if (!visitor || this.curiosity <= 0) {
      this.noticeAt = 0;
      if (this.curious) {
        this.curiousUntil = 0;
        this.goalEnds = 0;
      }
      return;
    }
    if (this.curious || this.time < this.boredUntil || this.startled) return;
    if (Math.hypot(visitor.x - this.x, visitor.y - this.y) > 5 + 12 * this.curiosity) return;
    // A few come to look, never the whole school.
    if (koi.filter((k) => k.curious).length >= 3) return;
    if (!this.noticeAt) this.noticeAt = this.time + 0.4 + this.random() * 2.5 * (1.4 - this.curiosity);
    else if (this.time > this.noticeAt) {
      this.noticeAt = 0;
      this.curiousUntil = this.time + 14 + 12 * this.curiosity * this.random();
      this.boredUntil = this.curiousUntil + 8 + this.random() * 10;
      this.nextPlan = 0;
    }
  }

  /** Try a few gentle curves in the mind's eye, and keep the most comfortable. */
  private plan(company: Company) {
    const L = this.length;
    const scared = this.startled;
    const pace = Math.max(this.speed, 0.45 * this.pace);
    const tightest = Math.min(1 / (L * (scared ? 0.26 : 0.4)), (scared ? 1.7 : 0.52) / pace);
    const reach = Math.max(L * 1.3, 5);
    const step = reach / PLAN_STEPS;
    const lag = 1 - Math.exp(-step / (pace * (scared ? 0.3 : 0.85)));
    const roomX = this.half.x - this.margin;
    const roomY = this.half.y - this.margin;
    const now = this.turning / pace;
    // It slides sideways a little in every turn, so the way it travels trails the way it points.
    const slide = 1 - Math.exp(-step / (pace * (scared ? 0.35 : 0.7)));
    const course = this.speed > 0.15 ? Math.atan2(this.velocityY, this.velocityX) : this.heading;
    const before = Math.hypot(this.goalX - this.x, this.goalY - this.y);
    const restless = { no: 7, "to open water": 0, now: 18 }[this.turnBack] * (this.curious ? 0.4 : 1);
    const shy = this.curious ? 0.4 : this.turnBack === "no" ? 1 : 0.5;
    const pull = scared ? 4 : this.curious ? 4.5 : this.turnBack === "no" ? 1.9 : 5;
    let best = -Infinity;

    const rooms = (company.keep?.room ?? []).map((r) => wider(r, L * (r.alone ? 0.1 : 0.28)));
    if (company.clearing) rooms.push(company.clearing);
    // Rather than go round and round between the words, it slips under one.
    const bother = 1 - 0.9 * smooth(Math.abs(this.wound), 4, 7);
    const back = -Math.sign(this.wound);
    for (const first of FIRST_TURNS) {
      // Once it has found room to turn back, it does.
      if (this.turnBack === "now" && !scared && !this.curious && first * back < 0.3) continue;
      for (const then of THEN_TURNS) {
        let x = this.x;
        let y = this.y;
        let a = this.heading;
        let way = course;
        let k = now;
        let dizzy = 0;
        let cost = 0.35 * first * first + 0.12 * then * then + 0.3 * Math.abs(first - this.planned);
        for (let i = 1; i <= PLAN_STEPS; i++) {
          k += ((i <= PLAN_STEPS / 2 ? first : then) * tightest - k) * lag;
          a += k * step;
          dizzy += Math.max(Math.abs(this.wound + a - this.heading) - 3.8, 0);
          way += turnBetween(a - way) * slide;
          x += Math.cos(way) * step;
          y += Math.sin(way) * step;
          const cos = Math.cos(a);
          const sin = Math.sin(a);
          const behind = a - clamp(k * L, -1.6, 1.6) * 0.5;
          // Both ends matter: the nose, and the tail swinging round behind.
          const overX = Math.max(Math.abs(x + cos * L * PIVOT), Math.abs(x - Math.cos(behind) * L * 0.74), Math.abs(x) + L * 0.2) - roomX;
          const overY = Math.max(Math.abs(y + sin * L * PIVOT), Math.abs(y - Math.sin(behind) * L * 0.74), Math.abs(y) + L * 0.2) - roomY;
          const over = Math.max(overX, 0) + Math.max(overY, 0);
          if (over > 0) cost += 2.4 * over + 6 * over * over;

          for (const c of rooms) {
            const deep =
              inside(c, x + cos * L * PIVOT, y + sin * L * PIVOT) +
              inside(c, x - cos * L * 0.15, y - sin * L * 0.15) +
              inside(c, x - Math.cos(behind) * L * 0.42, y - Math.sin(behind) * L * 0.42) +
              inside(c, x - Math.cos(behind) * L * 0.7, y - Math.sin(behind) * L * 0.7);
            if (deep > 0) cost += (3 + 6 * deep) * bother * (c.alone ? 0.3 : 1);
          }

          const when = (i * step) / pace;
          for (const other of company.koi) {
            if (other === this) continue;
            const ox = other.x + (other.velocityX * when - Math.cos(other.heading) * other.length * 0.15);
            const oy = other.y + (other.velocityY * when - Math.sin(other.heading) * other.length * 0.15);
            const space = 0.5 * (L + other.length) + 3;
            const d2 = (x - ox) ** 2 + (y - oy) ** 2;
            if (d2 < space * space) {
              const close = 1 - Math.sqrt(d2) / space;
              // Different depths may cross; the same depth keeps more distance.
              const apart = Math.min(Math.abs(this.depth - other.depth) * 0.8, 0.35);
              const beside = Math.cos(a - other.heading) ** 2;
              cost += shy * close * close * 2.4 * (1 - apart * (1 - beside)) * (1 + 1.6 * beside);
            }
          }
        }
        const after = Math.hypot(this.goalX - x, this.goalY - y);
        cost -= ((before - after) / reach) * pull;
        // Going round and round the same way slowly becomes uncomfortable.
        // It counts at every step, or the koi would always plan to turn back later.
        cost += (restless * dizzy) / PLAN_STEPS;
        if (-cost > best) {
          best = -cost;
          this.planned = first;
        }
      }
    }
    return tightest;
  }

  private tightest = 0.37;
  private haste = 1;
  private leftCrowd = 0;
  private partX = 0;
  private partY = 0;

  /** When two lie along each other, the upper one moves on and the deeper one hangs back. */
  private giveWay(company: Company) {
    this.haste = 1;
    this.partX = this.partY = 0;
    let close = 0;
    for (const other of company.koi) {
      if (other === this) continue;
      const d = Math.hypot(
        this.x - Math.cos(this.heading) * this.length * 0.15 - other.x + Math.cos(other.heading) * other.length * 0.15,
        this.y - Math.sin(this.heading) * this.length * 0.15 - other.y + Math.sin(other.heading) * other.length * 0.15,
      );
      if (d < 2.3) close++;
      if (d > 0.3 * (this.length + other.length) || Math.abs(Math.cos(this.heading - other.heading)) < 0.75) continue;
      // Ease apart sideways, too.
      const side = Math.sign((this.x - other.x) * -Math.sin(this.heading) + (this.y - other.y) * Math.cos(this.heading)) || 1;
      this.partX -= Math.sin(this.heading) * side * 0.26;
      this.partY += Math.cos(this.heading) * side * 0.26;
      if (this.depth > other.depth) this.haste = 0.4;
      else {
        this.haste = 1.15;
        if (this.mood === "rest" && !this.curious) {
          this.mood = "swim";
          this.moodEnds = this.time + 4 + this.random() * 3;
        }
      }
    }
    // In a crowd, someone always wanders off to quieter water.
    if (close >= (this.curious ? 3 : 2) && this.time > this.leftCrowd + 6 && !this.startled) {
      this.leftCrowd = this.time;
      if (this.curious) {
        this.curiousUntil = 0;
        this.boredUntil = this.time + 6 + this.random() * 8;
      }
      this.mood = "swim";
      this.moodEnds = this.time + 4 + this.random() * 3;
      this.pickGoal(company);
    }
  }

  private cushionX = 0;
  private cushionY = 0;
  private easeX = 0;
  private easeY = 0;

  /** Beside the bank the water pushes back a little, so a swinging tail stays in view. */
  private feelBank({ clearing, keep }: Company) {
    this.pose();
    const rooms = clearing ? [...(keep?.room ?? []), clearing] : (keep?.room ?? []);
    let clearX = 0;
    let clearY = 0;
    const past = { left: 0, right: 0, down: 0, up: 0 };
    for (let c = 0; c <= COLUMNS; c += 4) {
      const wide = (c > COLUMNS * 0.2 && c < COLUMNS * 0.62 ? 0.17 : 0.05) * this.length;
      const x = this.spine[c * 3];
      const y = this.spine[c * 3 + 1];
      const acrossX = Math.abs(Math.sin(this.spine[c * 3 + 2])) * wide;
      const acrossY = Math.abs(Math.cos(this.spine[c * 3 + 2])) * wide;
      for (const clearing of rooms) {
        // The words push back in the same way, toward whichever side is nearer.
        const deepX = clearing.halfWidth + acrossX - Math.abs(x - clearing.x);
        const deepY = clearing.halfHeight + acrossY - Math.abs(y - clearing.y);
        if (deepX > 0 && deepY > 0) {
          if (deepX < deepY) clearX += Math.sign(x - clearing.x) * deepX;
          else clearY += Math.sign(y - clearing.y) * deepY;
        }
      }
      past.right = Math.max(past.right, x + acrossX - this.half.x + 0.45);
      past.left = Math.max(past.left, -x + acrossX - this.half.x + 0.45);
      past.up = Math.max(past.up, y + acrossY - this.half.y + 0.45);
      past.down = Math.max(past.down, -y + acrossY - this.half.y + 0.45);
    }
    this.cushionX = clamp((past.left - past.right) * 1.1 + clamp(clearX * 0.7, -0.5, 0.5), -0.5, 0.5);
    this.cushionY = clamp((past.down - past.up) * 1.1 + clamp(clearY * 0.7, -0.5, 0.5), -0.5, 0.5);
  }

  update(dt: number, company: Company) {
    this.time += dt;
    const t = this.time;
    const ease = (seconds: number) => 1 - Math.exp(-dt / seconds);

    if (t > this.frightAt) {
      this.frightAt = Infinity;
      this.fright = this.frightSize;
      const d = Math.hypot(this.x - this.fleeX, this.y - this.fleeY) || 1;
      this.goalX = clamp(this.x + ((this.x - this.fleeX) / d) * 5, -this.half.x * 0.85, this.half.x * 0.85);
      this.goalY = clamp(this.y + ((this.y - this.fleeY) / d) * 5, -this.half.y * 0.8, this.half.y * 0.8);
      this.goalEnds = t + 2.5;
      this.curiousUntil = 0;
      this.boredUntil = t + 5 + this.random() * 6;
      this.mood = "glide";
      this.moodEnds = t + 3 + this.random() * 3;
      this.nextPlan = 0;
    }
    this.fright *= Math.exp(-dt / 0.95);

    if (!this.guide) this.notice(company);
    if (t > this.moodEnds) this.pickMood();
    if (this.inMiddle(this.x, this.y, 0.4)) this.lastMiddle = t;

    let wantedSpeed = MOODS[this.mood].speed;
    let wantedEffort = MOODS[this.mood].effort;
    if (this.curious && company.visitor) {
      // Come and look from its own side, and stop a little short.
      const { x, y } = company.visitor;
      const d = Math.hypot(this.x - x, this.y - y) || 1;
      const short = this.length * PIVOT + 0.7;
      this.goalX = x + ((this.x - x) / d) * short;
      this.goalY = y + ((this.y - y) / d) * short;
      this.goalEnds = t + 1;
      const near = smooth(d - short, 0.1, 2.6);
      wantedSpeed = 0.07 + 0.7 * near;
      wantedEffort = 0.12 + 0.5 * near;
    } else {
      if (!this.startled && !this.guide) this.unwind(company);
      const arrived = Math.hypot(this.goalX - this.x, this.goalY - this.y) < 1.3;
      if (this.turnBack !== "to open water" && (t > this.goalEnds || (arrived && this.turnBack === "no"))) this.pickGoal(company);
    }

    if (this.guide) {
      this.steer(this.guide);
      this.wound = 0;
      this.haste = 1;
      this.partX = this.partY = 0;
      if (t > this.nextPlan) {
        // It may come in from the left, but it does not slip out anywhere.
        this.feelBank({ ...company, clearing: null, keep: undefined });
        this.cushionX = Math.min(this.cushionX, 0);
        this.nextPlan = t + 0.15;
      }
      wantedSpeed = this.guide.speed / this.pace;
      wantedEffort = Math.max(this.guide.effort ?? 0, 0.25 + 0.55 * wantedSpeed);
    } else if (t > this.nextPlan) {
      this.tightest = this.plan(company);
      this.giveWay(company);
      this.feelBank(company);
      this.nextPlan = t + (this.startled ? 0.12 : 0.3 + this.random() * 0.15);
    }

    const scared = this.startled;
    wantedSpeed = wantedSpeed * this.pace * this.haste + this.fright * 2.5;
    wantedEffort = Math.min(wantedEffort + this.fright * 1.1, 1.35);
    this.effort += (wantedEffort - this.effort) * ease(scared ? 0.25 : 1.1);
    // Water carries a koi: it gathers speed gently and loses it more slowly still.
    const settling = wantedSpeed > this.speed ? (scared ? 0.28 : this.guide ? 1.2 : 1.9) : this.speed > 1.2 * this.pace ? 0.8 : 2.1;
    this.speed += (wantedSpeed - this.speed) * ease(settling);

    const curve = (this.planned + (this.guide ? 0.03 : 0.16) * this.meander(t)) * this.tightest;
    const fastest = scared ? 1.7 : this.guide ? (this.guide.nimble ?? 0.8) : 0.52;
    const wanted = clamp(curve * Math.max(this.speed, 0.13 * this.pace), -fastest, fastest);
    this.turning += (wanted - this.turning) * ease(scared ? 0.3 : this.guide?.nimble ? 0.25 : this.guide ? 0.55 : 0.85);
    this.heading += this.turning * dt;
    if (Math.abs(this.turning) > 0.05 && this.turning * this.wound < 0) this.wound = 0;
    this.wound += this.turning * dt;

    // The body slides a little before it follows the head round.
    const slip = ease(scared || this.guide?.nimble ? 0.35 : 0.7);
    this.velocityX += (Math.cos(this.heading) * this.speed - this.velocityX) * slip;
    this.velocityY += (Math.sin(this.heading) * this.speed - this.velocityY) * slip;
    this.easeX += (this.cushionX + this.partX - this.easeX) * ease(0.6);
    this.easeY += (this.cushionY + this.partY - this.easeY) * ease(0.6);
    this.x += (this.velocityX + this.easeX) * dt;
    this.y += (this.velocityY + this.easeY) * dt;
    this.flex(dt);
  }

  /** Move the tail and fins on a little. */
  private flex(dt: number) {
    this.beat += Math.PI * 2 * (0.2 + 0.36 * this.effort + 0.5 * this.fright) * this.rhythm * dt;
    this.finBeat += Math.PI * 2 * (0.2 + 0.05 * this.finDrift(this.time)) * dt;

    // Remember how the body bent, so a turn travels from the head to the tail.
    this.bendClock += dt;
    while (this.bendClock >= 1 / 60) {
      this.bendClock -= 1 / 60;
      this.bendAt = (this.bendAt + 1) % HISTORY;
      const bend = (this.turning * this.length) / Math.max(this.speed, 0.5 * this.pace);
      this.bends[this.bendAt] = 1.6 * Math.tanh(bend / 1.6);
    }
  }

  private bendAgo(seconds: number) {
    const back = clamp(seconds * 60, 0, HISTORY - 2);
    const i = Math.floor(back);
    const f = back - i;
    const at = (n: number) => this.bends[(this.bendAt - n + HISTORY * 2) % HISTORY];
    return at(i) * (1 - f) + at(i + 1) * f;
  }

  /** Lay the spine out for this moment. */
  pose() {
    const L = this.length;
    const stroke = 0.2 + 0.8 * this.effort;
    const waves = Math.PI * 2 * 0.9;
    // Side-to-side travel of the spine: almost nothing at the head, most at the tail.
    const lean = (u: number) => {
      const w = clamp(u, 0, 1.05);
      const phase = this.beat - waves * u;
      const reach = 0.0035 + 0.088 * Math.pow(w, 2.1);
      const grow = 0.185 * Math.pow(w, 1.1);
      return Math.atan(-stroke * (grow * Math.sin(phase) - waves * reach * Math.cos(phase)));
    };
    const du = (LAST - FIRST) / COLUMNS;
    const ago = this.startled ? 0.6 : 1.3;
    const spine = this.spine;
    let px = 0;
    let py = 0;
    let pivotX = 0;
    let pivotY = 0;
    let angle = this.heading + lean(FIRST);
    let last = lean(FIRST);
    for (let c = 0; c <= COLUMNS; c++) {
      const u = columnPlace(c);
      if (c > 0) {
        const next = lean(u);
        // A turn bends the whole back half evenly, and eases off before the thin base of the tail.
        const give = smooth(u, 0.1, 0.5) * (1 - 0.6 * smooth(u, 0.7, 0.92));
        const bend = (next - last) / du - this.bendAgo(0.15 + Math.max(u, 0) * ago) * give;
        last = next;
        // No part may bend more sharply than a real spine would.
        const limit = 3.1 - 1.2 * smooth(u, 0.68, 0.9);
        angle += limit * Math.tanh(bend / limit) * du;
        px -= Math.cos(angle) * du * L;
        py -= Math.sin(angle) * du * L;
      }
      if (u <= PIVOT) {
        pivotX = px;
        pivotY = py;
      }
      spine[c * 3] = px;
      spine[c * 3 + 1] = py;
      spine[c * 3 + 2] = angle;
    }
    for (let c = 0; c <= COLUMNS; c++) {
      spine[c * 3] += this.x - pivotX;
      spine[c * 3 + 1] += this.y - pivotY;
    }
  }
}

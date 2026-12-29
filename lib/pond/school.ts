import { NATURAL, type Koi } from "./kinds";
import { clamp, type Random } from "./random";
import { inside, Keep, SHALLOW, type Clearing } from "./keep";
import { Swimmer, type Company, type Nature, type Visitor } from "./swim";

/** Two koi that share a picture swim as mirror images. The markings themselves are never changed. */
export type Look = { mirror?: boolean; color?: string };

/** Own: left by this visitor, and here for their whole visit. */
export type Fish = Nature & Look & { art: string; own?: boolean };

/**
 * The Kohaku is the largest and nearest the surface. There is only ever one Ogon and one Showa.
 * Order matters: smaller ponds take the first few, always with some young ones.
 */
export const FISH: Fish[] = [
  { art: "kohaku", length: 4.5, depth: 0, pace: 1, curiosity: 0.8 },
  { art: "showa", length: 3.55, depth: 0.28, pace: 0.88, curiosity: 0.95 },
  { art: "tancho", length: 3.25, depth: 0.42, pace: 0.94, curiosity: 0.6 },
  { art: "ogon", length: 2.85, depth: 0.55, pace: 0.82, curiosity: 0 },
  { art: "asagi", length: 3.0, depth: 0.68, pace: 0.76, curiosity: 0.7 },
  { art: "sanke", length: 1.95, depth: 0.34, pace: 0.78, curiosity: 0.9 },
  { art: "bekko", length: 1.75, depth: 0.6, pace: 0.74, curiosity: 0.6 },
  { art: "hi-utsuri", length: 2.7, depth: 0.5, pace: 0.8, curiosity: 0 },
  { art: "platinum", length: 2.35, depth: 0.8, pace: 0.7, curiosity: 0.45 },
  { art: "shusui", length: 1.65, depth: 0.2, pace: 0.76, curiosity: 0.5 },
  { art: "sanke", length: 3.1, depth: 0.74, pace: 0.8, curiosity: 0.4, mirror: true },
  { art: "kohaku", length: 2.3, depth: 0.86, pace: 0.68, curiosity: 0.55, mirror: true },
];

/**
 * How much water a screen shows, and how many koi have room in it. Koi look the same size on
 * most screens; very large monitors show a little more of the pond.
 */
export function roomFor(width: number, height: number) {
  const pixels = width * height;
  const short = Math.min(width, height);
  const shape = Math.max(width, height) / short;
  const area = 160 + 48 * clamp((pixels - 1.4e6) / 1.8e6, 0, 1);
  // On phones the words take more of the water, so there are fewer: open water matters more.
  const count = short < 600 ? (pixels < 2.4e5 ? 5 : 6) : pixels >= 1.9e6 ? 12 : shape < 1.5 && pixels < 1.2e6 ? 9 : 10;
  return { area, count };
}

/** Never two of these at once. */
export const ALONE = ["ogon", "showa"];

/** Whether one more of this kind would suit these. */
export const suits = (art: string, others: string[]) => others.filter((o) => o === art).length < (ALONE.includes(art) ? 1 : 2);

/**
 * Who swims today: our Kohaku, then koi people have left, in the places and sizes that suit the
 * pond. Where too few have been left, our own stay. The first letter's koi comes along, too.
 */
export function lineUp(count: number, left: Koi[], letter?: Koi): Fish[] {
  const fish: Fish[] = FISH.slice(0, count).map((f) => ({ ...f, mirror: false }));
  const waiting = [...left];
  const arts = [fish[0].art];
  const colors = [NATURAL];
  if (letter && (letter.art !== arts[0] || letter.color !== NATURAL)) {
    arts.push(letter.art);
    colors.push(letter.color);
    const same = waiting.findIndex((k) => k.art === letter.art && k.color === letter.color);
    if (same >= 0) waiting.splice(same, 1);
  }
  while (waiting.length && arts.length < count) {
    const { art, color } = waiting.shift() as Koi;
    if (!suits(art, arts)) continue;
    arts.push(art);
    colors.push(color);
  }
  // Our own fill the rest, starting with whichever kinds are not there yet.
  const spare = [...new Set([...fish.map((f) => f.art), ...FISH.map((f) => f.art)])].filter((art) => !arts.includes(art));
  while (arts.length < count) arts.push(spare.shift() ?? ["sanke", "kohaku", "asagi"].find((art) => suits(art, arts)) ?? "tancho");
  // With nobody's koi, each keeps the place it was made for.
  if (left.length || letter) fish.forEach((f, i) => Object.assign(f, { art: arts[i], color: colors[i] ?? NATURAL }));
  fish.forEach((f, i) => (f.mirror = fish.some((o, n) => n < i && o.art === f.art && !o.mirror)));
  return fish;
}

/** All the koi together. Knows nothing about drawing. */
export class School {
  readonly koi: Swimmer[];
  readonly keep = new Keep();
  private company: Company;

  constructor(readonly fish: Fish[], random: Random) {
    this.koi = fish.map((f) => new Swimmer(f, random));
    this.company = { koi: this.koi, visitor: null, keep: this.keep };
    this.random = random;
  }

  private random: Random;
  private scale = 1;
  private half = { x: 1, y: 1 };
  private placed = false;

  setBounds(halfWidth: number, halfHeight: number) {
    // Narrow screens get slightly smaller koi, so they still have room to turn.
    const scale = clamp(halfWidth / 5.3, 0.72, 1);
    this.scale = scale;
    this.half = { x: halfWidth, y: halfHeight };
    this.koi.forEach((k, i) => {
      k.length = this.fish[i].length * scale;
      k.setBounds(halfWidth, halfHeight);
    });
    if (this.placed) return;
    this.placed = true;
    // Start spread out: each koi takes the emptiest of a few spots.
    this.koi.forEach((k, i) => {
      let best = -1;
      for (let n = 0; n < 30; n++) {
        const x = (this.random() * 2 - 1) * halfWidth * 0.68;
        const y = (this.random() * 2 - 1) * halfHeight * 0.6;
        const room = Math.min(9, ...this.koi.slice(0, i).map((o) => Math.hypot(o.x - x, o.y - y)));
        if (room > best) {
          best = room;
          k.x = x;
          k.y = y;
        }
      }
    });
  }

  /** Koi come toward a visitor, but not onto the words. */
  set visitor(at: Visitor | null) {
    const { clearing } = this.company;
    this.company.visitor = at && ((clearing && inside(clearing, at.x, at.y) > 0) || this.keep.near(at.x, at.y, 0.8)) ? null : at;
  }

  /** Water to leave free for words; null gives it back. */
  set clearing(clearing: Clearing | null) {
    this.company.clearing = clearing;
    if (clearing) this.visitor = this.company.visitor;
  }

  get clearing() {
    return this.company.clearing ?? null;
  }

  /** Koi of these kinds stay out of sight just now, except the ones named here. */
  private away: { kinds: string[]; but: Swimmer | null } = { kinds: [], but: null };
  hide(kinds: string[], but: Swimmer | null = null) {
    this.away = { kinds, but };
  }

  /** This place in the pond belongs to another koi now. */
  change(i: number, art: string, own = false, color = NATURAL) {
    const fish = this.fish[i];
    fish.art = art;
    fish.color = color;
    fish.own = own;
    fish.mirror = this.fish.some((f, n) => n < i && f.art === art && !f.mirror);
    if (own) fish.length = Math.max(fish.length, 2.9);
    this.koi[i].length = fish.length * this.scale;
    this.onChange(i);
  }
  /** Told when a koi needs drawing anew. */
  onChange: (i: number) => void = () => {};

  /** A koi big enough, and near enough to the surface, to carry a letter. */
  carries(i: number) {
    return i === 0 || (this.fish[i].length >= 2.6 && this.fish[i].depth < 0.7);
  }

  /** The largest koi, who leads the way in. */
  get kohaku() {
    return this.koi[0];
  }

  /** Whether any whole koi is still in the clearing. */
  get crowded() {
    const { clearing } = this.company;
    return !!clearing && this.koi.some((k) => inside(clearing, k.x, k.y) > 0.2);
  }

  /** After the words have gone, the koi come back to the middle. */
  invite() {
    this.koi.forEach((k) => k.invite());
  }

  startle(x: number, y: number) {
    this.koi.forEach((k) => k.startle(x, y));
  }

  /** 1 is their usual pace; everything they do slows or quickens with it. */
  tempo = 1;

  private look = 0;
  /** Koi passing under words, and how deep. */
  private under = new Map<Swimmer, number>();

  update(dt: number) {
    for (const k of this.koi) if (!k.ridden) k.update(k.guided ? dt : dt * this.tempo, this.company);
    this.look -= dt;
    if (this.look <= 0) {
      // They swim round words. Should one still come too close, it goes deep until it is past.
      this.look = 0.12;
      // On a phone even koi on their way to a lily pad have no way round all the words.
      const phone = this.keep.texts.some((t) => t.alone);
      for (const k of this.koi) {
        const by = this.under.has(k) ? 0.16 : 0.1;
        // Going deep takes a moment, so it looks where it will be by then.
        const [x, y] = [k.velocityX, k.velocityY];
        const above = (k.guided && !phone) || k.ridden ? [] : this.keep.texts.filter((t) => t.seen && (k.over(t, t.alone ? 0.2 : by) || k.over({ ...t, x: t.x - x, y: t.y - y }, by) || (t.alone && k.over({ ...t, x: t.x - x / 2, y: t.y - y / 2 }, by))));
        if (above.length) this.under.set(k, above.every((t) => t.alone) ? SHALLOW : 1);
        else this.under.delete(k);
      }
    }
    this.koi.forEach((k, i) => {
      const to = k !== this.away.but && this.away.kinds.includes(this.fish[i].art) ? 1 : (this.under.get(k) ?? 0);
      k.dive = k.dive < to ? Math.min(k.dive + dt / 0.6, to) : Math.max(k.dive - dt / 1.6, to);
    });
  }
}

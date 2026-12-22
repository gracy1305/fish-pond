import { clamp, type Random } from "./random";
import { inside, Swimmer, type Clearing, type Company, type Nature, type Visitor } from "./swim";

export type Fish = Nature & { art: string; mirror?: boolean };

/**
 * The Kohaku is the largest and nearest the surface. There is only ever one Ogon and one Showa.
 * Order matters: smaller ponds take the first few.
 */
export const FISH: Fish[] = [
  { art: "kohaku", length: 5.64, depth: 0, pace: 1, curiosity: 0.8 },
  { art: "showa", length: 4.44, depth: 0.28, pace: 0.88, curiosity: 0.95 },
  { art: "sanke", length: 4.08, depth: 0.42, pace: 0.94, curiosity: 0.6 },
  { art: "ogon", length: 3.6, depth: 0.55, pace: 0.82, curiosity: 0 },
  { art: "asagi", length: 3.72, depth: 0.68, pace: 0.76, curiosity: 0.7 },
  { art: "bekko", length: 3.36, depth: 0.5, pace: 0.8, curiosity: 0 },
  { art: "sanke", length: 3.0, depth: 0.86, pace: 0.66, curiosity: 0.45, mirror: true },
  { art: "asagi", length: 3.0, depth: 0.78, pace: 0.7, curiosity: 0.55, mirror: true },
  { art: "bekko", length: 2.8, depth: 0.7, pace: 0.72, curiosity: 0.4, mirror: true },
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
  const count = short < 600 ? 5 : pixels >= 3.2e6 ? 9 : pixels >= 1.7e6 ? 8 : shape < 1.5 && pixels < 1.2e6 ? 6 : 7;
  return { area, count };
}

/** All the koi together. Knows nothing about drawing. */
export class School {
  readonly koi: Swimmer[];
  private company: Company;

  constructor(readonly fish: Fish[], random: Random) {
    this.koi = fish.map((f) => new Swimmer(f, random));
    this.company = { koi: this.koi, visitor: null };
    this.random = random;
  }

  private random: Random;
  private placed = false;

  setBounds(halfWidth: number, halfHeight: number) {
    // Narrow screens get slightly smaller koi, so they still have room to turn.
    const scale = clamp(halfWidth / 5.3, 0.72, 1);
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
    this.company.visitor = at && clearing && inside(clearing, at.x, at.y) > 0 ? null : at;
  }

  /** Water to leave free for words; null gives it back. */
  set clearing(clearing: Clearing | null) {
    this.company.clearing = clearing;
    if (clearing) this.visitor = this.company.visitor;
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

  update(dt: number) {
    for (const k of this.koi) k.update(dt, this.company);
  }
}

import { clamp, type Random } from "./random";
import { inside, Swimmer, type Clearing, type Company, type Nature, type Visitor } from "./swim";

/** Two koi that share a picture swim as mirror images. The markings themselves are never changed. */
export type Look = { mirror?: boolean };

export type Fish = Nature & Look & { art: string };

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
  const count = short < 600 ? 7 : pixels >= 1.9e6 ? 12 : shape < 1.5 && pixels < 1.2e6 ? 9 : 10;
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
    this.company.visitor = at && clearing && inside(clearing, at.x, at.y) > 0 ? null : at;
  }

  /** Water to leave free for words; null gives it back. */
  set clearing(clearing: Clearing | null) {
    this.company.clearing = clearing;
    if (clearing) this.visitor = this.company.visitor;
  }

  /** One more koi, left by a visitor, is part of the pond from now on. */
  join(koi: Swimmer, fish: Fish) {
    koi.length = fish.length * this.scale;
    koi.setBounds(this.half.x, this.half.y);
    this.koi.push(koi);
    this.fish.push(fish);
  }

  part(koi: Swimmer) {
    const i = this.koi.indexOf(koi);
    if (i < 0) return;
    this.koi.splice(i, 1);
    this.fish.splice(i, 1);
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

  update(dt: number) {
    for (const k of this.koi) k.update(k.guided ? dt : dt * this.tempo, this.company);
  }
}

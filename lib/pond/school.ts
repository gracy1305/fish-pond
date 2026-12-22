import { clamp, type Random } from "./random";
import { Swimmer, type Company, type Nature, type Visitor } from "./swim";

export type Fish = Nature & { art: string; mirror?: boolean };

/**
 * The Kohaku is the largest and nearest the surface. There is only ever one Ogon.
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
  { art: "showa", length: 3.12, depth: 0.78, pace: 0.7, curiosity: 0.55, mirror: true },
];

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

  set visitor(at: Visitor | null) {
    this.company.visitor = at;
  }

  startle(x: number, y: number) {
    this.koi.forEach((k) => k.startle(x, y));
  }

  update(dt: number) {
    for (const k of this.koi) k.update(dt, this.company);
  }
}

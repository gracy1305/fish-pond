export type Random = () => number;

/** The same seed always gives the same run, so a recording can be repeated. */
export function seeded(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Slow, smooth, never-repeating drift between about -1 and 1. */
export function drift(random: Random, slowest: number) {
  const parts = [1, 1.618, 2.414].map((k, i) => ({
    rate: ((Math.PI * 2) / slowest) * k * (0.9 + random() * 0.2),
    phase: random() * Math.PI * 2,
    size: [0.55, 0.3, 0.2][i],
  }));
  return (t: number) => parts.reduce((sum, p) => sum + p.size * Math.sin(p.rate * t + p.phase), 0);
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const smooth = (v: number, lo: number, hi: number) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

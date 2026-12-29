/** The koi someone can leave, in the order they swim in: the picture, and the name below it. */
export type Kind = {
  art: string;
  name: string;
  /** What a chosen color goes on: warm markings, dark ones, or softly over a plain koi. */
  marks: "warm" | "dark" | "plain";
  /** It has black in it already, so ink black is a lighter charcoal there, and its pattern stays. */
  black?: boolean;
};

export const KINDS: Kind[] = [
  { art: "kohaku", name: "Kohaku", marks: "warm" },
  { art: "tancho", name: "Tancho", marks: "warm" },
  { art: "asagi", name: "Asagi", marks: "warm" },
  { art: "sanke", name: "Sanke", marks: "warm" },
  { art: "hi-utsuri", name: "Hi Utsuri", marks: "warm", black: true },
  { art: "platinum", name: "Platinum", marks: "plain" },
  { art: "ogon", name: "Ogon", marks: "plain" },
  { art: "showa", name: "Showa", marks: "warm", black: true },
  { art: "shusui", name: "Shusui", marks: "warm" },
  { art: "bekko", name: "Bekko", marks: "dark" },
];

/** The colors a koi can have. The first is its own. */
export type Color = { id: string; name: string; rgb: [number, number, number] | null };

export const COLORS: Color[] = [
  { id: "natural", name: "natural", rgb: null },
  { id: "sunset-orange", name: "sunset orange", rgb: [0.86, 0.45, 0.24] },
  { id: "deep-red", name: "deep red", rgb: [0.6, 0.15, 0.12] },
  { id: "gold", name: "gold", rgb: [0.8, 0.61, 0.27] },
  { id: "blush-pink", name: "blush pink", rgb: [0.89, 0.64, 0.61] },
  { id: "indigo", name: "indigo", rgb: [0.2, 0.25, 0.43] },
  { id: "ink-black", name: "ink black", rgb: [0.12, 0.13, 0.15] },
];

/** One koi someone left: which kind, and in which color. */
export type Koi = { art: string; color: string };
export const NATURAL = "natural";

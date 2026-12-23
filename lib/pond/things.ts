/** The little things to do in the pond. Each one's code only loads when it is opened. */
export type Thing = "boat" | "food" | "stone" | "breathe" | "rain" | "lanterns" | "lilies";

export const THINGS: { id: Thing; name: string; art: string }[] = [
  { id: "boat", name: "let it go", art: "paper-boat" },
  { id: "food", name: "feed the koi", art: "food-bowl" },
  { id: "stone", name: "skip a stone", art: "skipping-stone" },
  { id: "breathe", name: "breathe with the lotus", art: "lotus-bud" },
  { id: "rain", name: "rain on the pond", art: "cloud" },
  { id: "lanterns", name: "night lanterns", art: "lantern" },
  { id: "lilies", name: "untangle the lilies", art: "lily-pad-small" },
];

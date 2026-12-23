/** The little things to do in the pond. Each one's code only loads when it is opened. */
export type Thing = "boat" | "food" | "breathe" | "rain" | "lanterns" | "lilies";

export const THINGS: { id: Thing; name: string; art: string }[] = [
  { id: "boat", name: "let it go", art: "paper-boat" },
  { id: "food", name: "feed the koi", art: "food-bowl" },
  { id: "breathe", name: "breathe", art: "lantern" },
  { id: "rain", name: "rain", art: "cloud" },
  { id: "lanterns", name: "lanterns", art: "lantern" },
  { id: "lilies", name: "untangle the lilies", art: "lily-pad-small" },
];

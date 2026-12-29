/** The little things to do in the pond. Each one's code only loads when it is opened. */
export type Thing = "boat" | "food" | "breathe" | "rain" | "lanterns" | "lilies";

export const THINGS: { id: Thing; name: string }[] = [
  { id: "boat", name: "let it go" },
  { id: "food", name: "feed the koi" },
  { id: "breathe", name: "breathe" },
  { id: "rain", name: "rain" },
  { id: "lanterns", name: "lanterns" },
  { id: "lilies", name: "untangle the lilies" },
];

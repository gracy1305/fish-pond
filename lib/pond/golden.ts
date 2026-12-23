import { make } from "./page-parts";
import { THINGS, type Thing } from "./things";

/** Something that grows in the pond, in shares of the page: its middle and how far it reaches. */
export type Plant = { x: number; y: number; wide: number; tall: number };
type Box = { left: number; right: number; top: number; bottom: number };

/** How long the same three stay where there is only room for three, in seconds. */
const STAY = 24;
/** Where each would like to be, in the order of THINGS. */
const HOMES = {
  wide: [[0.2, 0.25], [0.75, 0.27], [0.14, 0.52], [0.86, 0.54], [0.27, 0.73], [0.73, 0.72]],
  tall: [[0.27, 0.2], [0.72, 0.23], [0.2, 0.31], [0.8, 0.63], [0.27, 0.68], [0.66, 0.74]],
  few: [[0.3, 0.2], [0.66, 0.27], [0.42, 0.7], [0.7, 0.2], [0.32, 0.27], [0.56, 0.7]],
};
/** Water between two words, or a word and anything else, in pixels. */
const GAP = 14;

const meet = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const grow = (b: Box, by: number): Box => ({ left: b.left - by, right: b.right + by, top: b.top - by, bottom: b.bottom + by });

/**
 * The little things to do, as small golden words. Each has its own water, large enough to drift in,
 * so that none ever comes near another, near any other words, or over a plant. Koi swim round them.
 */
export function goldenOn(root: HTMLElement, around: { play: (thing: Thing, button: HTMLElement) => void; onMove: () => void; signal: AbortSignal }) {
  const { signal } = around;
  const words = THINGS.map(({ id, name }) => {
    const button = make("button", "thing", { "data-thing": id, click: (e) => around.play(id, e.currentTarget as HTMLElement) }, make("span", "", {}, name));
    return { id, button, box: null as Box | null };
  });
  const group = make("div", "things", { role: "group", "aria-label": "Little things to do" }, ...words.map((w) => w.button));
  (root.querySelector(".words") as HTMLElement).append(group);
  signal.addEventListener("abort", () => group.remove());

  let few = false;
  let round = 0;
  const now = (i: number) => !few || i % 6 < 3 === (round === 0);
  const show = () => {
    words.forEach((w, i) => w.button.toggleAttribute("data-out", !!w.box && now(i)));
    around.onMove();
  };

  /** Find each its own place. The boxes are words that can be on the page at the same time. */
  const place = (plants: Plant[], texts: Box[]) => {
    const { clientWidth: W, clientHeight: H } = root;
    few = Math.min(W, H) < 600;
    const homes = few ? HOMES.few : W > H ? HOMES.wide : HOMES.tall;
    const style = getComputedStyle(group);
    const [dx, dy] = ["--drift-x", "--drift-y"].map((n) => parseFloat(style.getPropertyValue(n)) || 0);
    const taken: Box[][] = [[], []];
    const green = plants.map((p) => ({ x: p.x * W, y: p.y * H, rx: p.wide * W + GAP, ry: p.tall * H + GAP }));
    // A box is clear of a round leaf if its nearest point is.
    const onLeaf = (b: Box) =>
      green.some((g) => {
        const [x, y] = [Math.min(Math.max(g.x, b.left), b.right) - g.x, Math.min(Math.max(g.y, b.top), b.bottom) - g.y];
        return (x / g.rx) ** 2 + (y / g.ry) ** 2 < 1;
      });
    const edge = few ? 8 : 26;
    words.forEach((w, i) => {
      const set = few && i >= 3 ? 1 : 0;
      const [w2, h2] = [w.button.offsetWidth / 2 + dx, w.button.offsetHeight / 2 + dy];
      const home = { x: homes[i][0] * W, y: homes[i][1] * H };
      const others = [...texts, ...taken[set]].map((b) => grow(b, GAP));
      let best: { box: Box; far: number } | null = null;
      for (let y = edge + h2; y <= H - edge - h2; y += 6)
        for (let x = edge + w2; x <= W - edge - w2; x += 6) {
          const far = Math.hypot(x - home.x, y - home.y);
          if (best && far >= best.far) continue;
          const box = { left: x - w2, right: x + w2, top: y - h2, bottom: y + h2 };
          if (others.some((o) => meet(box, o)) || onLeaf(box)) continue;
          best = { box, far };
        }
      // A very small screen may have no room for one; it is still in the list.
      w.box = best?.box ?? null;
      if (!best) return;
      taken[set].push(best.box);
      w.button.style.left = `${(best.box.left + best.box.right) / 2}px`;
      w.button.style.top = `${(best.box.top + best.box.bottom) / 2}px`;
    });
    show();
  };

  const turn = window.setInterval(() => {
    // Never from under somebody's hand, and not while nobody can see them.
    if (!few || !root.hasAttribute("data-calm") || group.matches(":focus-within, :has(:hover)")) return;
    round = 1 - round;
    show();
  }, STAY * 1000);
  signal.addEventListener("abort", () => clearInterval(turn));

  return {
    place,
    buttons: words.map((w) => w.button as HTMLElement),
    /** Where they are just now, as shares of the page. */
    get room(): Box[] {
      const { clientWidth: W, clientHeight: H } = root;
      // Only as much as is written; the room they drift in is part of the berth koi give them.
      const style = getComputedStyle(group);
      const [dx, dy] = ["--drift-x", "--drift-y"].map((n) => parseFloat(style.getPropertyValue(n)) + 8);
      return words.flatMap(({ box }, i) => (box && now(i) ? [{ left: (box.left + dx) / W, right: (box.right - dx) / W, top: (box.top + dy) / H, bottom: (box.bottom - dy) / H }] : []));
    },
  };
}

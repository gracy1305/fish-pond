import { make } from "./page-parts";
import { THINGS, type Thing } from "./things";

/** Something that grows in the pond, in shares of the page: its middle and how far it reaches. */
export type Plant = { x: number; y: number; wide: number; tall: number };
type Box = { left: number; right: number; top: number; bottom: number };

/** Where each would like to be, in the order of THINGS. */
const HOMES = {
  wide: [[0.2, 0.25], [0.75, 0.27], [0.14, 0.52], [0.86, 0.54], [0.27, 0.73], [0.73, 0.72]],
  tall: [[0.27, 0.2], [0.72, 0.23], [0.2, 0.31], [0.8, 0.63], [0.27, 0.68], [0.66, 0.74]],
};
/** On a phone, three above the question and three below the links: across the page, and down the water there. */
const ABOVE = [[0.47, 0.4], [0.74, 0.76], [0.22, 0.74]];
const BELOW = [[0.74, 0.14], [0.27, 0.34], [0.62, 0.62]];
/** How large they are on a phone, and how much water is between two. Little room takes the water first, then the size. */
const SIZES = [22, 20.5, 19, 18, 17];
const GAPS = [8, 3, 0];
/** Water between two words, or a word and anything else, in pixels. */
const GAP = 14;

const meet = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const same = (a: Box | null, b: Box | null) => !!a && !!b && Math.hypot(a.left - b.left, a.top - b.top) < 1;
const orders = (of: number[]): number[][] => (of.length < 2 ? [of] : of.flatMap((first) => orders(of.filter((o) => o !== first)).map((rest) => [first, ...rest])));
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
  let isLow = false;
  /** On a phone: where each is while the question is there, and while the links are at the bottom. */
  let spots: { asked: (Box | null)[]; low: (Box | null)[] } = { asked: [], low: [] };
  const put = (i: number, box: Box | null) => {
    const w = words[i];
    w.box = box;
    if (!box) return;
    w.button.style.left = `${(box.left + box.right) / 2}px`;
    w.button.style.top = `${(box.top + box.bottom) / 2}px`;
  };
  const show = () => {
    words.forEach((w) => w.button.toggleAttribute("data-out", !!w.box));
    around.onMove();
  };
  const drift = () => {
    const style = getComputedStyle(group);
    return ["--drift-x", "--drift-y"].map((n) => parseFloat(style.getPropertyValue(n)) || 0);
  };
  const leaves = (plants: Plant[], gap: number) => {
    const { clientWidth: W, clientHeight: H } = root;
    const green = plants.map((p) => ({ x: p.x * W, y: p.y * H, rx: p.wide * W + gap, ry: p.tall * H + gap }));
    // A box is clear of a round leaf if its nearest point is.
    return (b: Box) =>
      green.some((g) => {
        const [x, y] = [Math.min(Math.max(g.x, b.left), b.right) - g.x, Math.min(Math.max(g.y, b.top), b.bottom) - g.y];
        return (x / g.rx) ** 2 + (y / g.ry) ** 2 < 1;
      });
  };

  /**
   * On a phone all six are there at once, so their water is shared out more carefully: what can be tapped never
   * touches anything else that can, however they drift, and what is written stays off the leaves and the edge.
   */
  const placeFew = (plants: Plant[], around: { asked: Box[]; low: Box[] }) => {
    const { clientWidth: W, clientHeight: H } = root;
    const [dx, dy] = drift();
    const onLeaf = leaves(plants, 4);
    const [block] = around.asked;
    const wide = W > H;
    const bottom = H * 0.9;
    const wish = words.map((_, i) => {
      if (wide) return { x: HOMES.wide[i][0] * W, y: HOMES.wide[i][1] * H };
      const [x, y] = [...ABOVE, ...BELOW][i];
      return { x: x * W, y: i < 3 ? y * block.top : block.bottom + y * (bottom - block.bottom) };
    });
    const nearest = (i: number, home: { x: number; y: number }, texts: Box[], gap: number) => {
      const { button } = words[i];
      const [w2, h2] = [button.offsetWidth / 2 + dx, button.offsetHeight / 2 + dy + 1];
      const ink = { x: (button.firstElementChild as HTMLElement).offsetWidth / 2 + dx, y: parseFloat(getComputedStyle(button).fontSize) * 0.5 + dy + 1 };
      const taken = texts.map((b) => grow(b, gap));
      let best: { box: Box; far: number } | null = null;
      for (let y = 6 + h2; y <= H - 6 - h2; y += 4)
        for (let x = 10 + ink.x; x <= W - 10 - ink.x; x += 4) {
          const far = Math.hypot(x - home.x, y - home.y);
          if (best && far >= best.far) continue;
          const box = { left: x - w2, right: x + w2, top: y - h2, bottom: y + h2 };
          if (taken.some((o) => meet(box, o)) || onLeaf({ left: x - ink.x, right: x + ink.x, top: y - ink.y, bottom: y + ink.y })) continue;
          best = { box, far };
        }
      return best;
    };
    /** These words among these texts: whoever chooses first, all of them should end up near home. */
    const share = (of: number[], homes: { x: number; y: number }[], texts: Box[], gap: number) => {
      let best: { boxes: Map<number, Box>; far: number } | null = null;
      for (const order of orders(of)) {
        const boxes = new Map<number, Box>();
        let far = 0;
        for (const i of order) {
          const found = nearest(i, homes[i], [...texts, ...boxes.values()], gap);
          if (found) boxes.set(i, found.box);
          far += found ? found.far : 1e5;
        }
        if (!best || far < best.far) best = { boxes, far };
      }
      return best!.boxes;
    };
    let most = -1;
    for (const size of SIZES) {
      group.style.setProperty("--thing", `${size}px`);
      for (const gap of GAPS) {
        const top = share([0, 1, 2], wish, [...around.asked, ...(wide ? around.low : [])], gap);
        const above = [...top.values()];
        const asked = share([3, 4, 5], wish, [...around.asked, ...above], gap);
        // With the question gone they stay where they were, if they can.
        const homes = wish.map((h, i) => {
          const b = asked.get(i);
          return b ? { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 } : h;
        });
        const low = share([3, 4, 5], homes, [...around.low, ...above], gap);
        const count = Math.min(top.size + asked.size, top.size + low.size);
        if (count > most) {
          most = count;
          const all = (of: Map<number, Box>) => words.map((_, i) => top.get(i) ?? of.get(i) ?? null);
          spots = { asked: all(asked), low: all(low) };
        }
        if (count === 6) return;
      }
    }
  };
  const lay = () => (isLow ? spots.low : spots.asked).forEach((box, i) => put(i, box));

  /** Find each its own place. The boxes are words that can be on the page at the same time. */
  const place = (plants: Plant[], texts: { asked: Box[]; low: Box[]; any: Box[] }) => {
    const { clientWidth: W, clientHeight: H } = root;
    few = Math.min(W, H) < 600;
    if (few) {
      placeFew(plants, texts);
      lay();
      return show();
    }
    const homes = W > H ? HOMES.wide : HOMES.tall;
    const [dx, dy] = drift();
    const taken: Box[] = [];
    const onLeaf = leaves(plants, GAP);
    const edge = 26;
    words.forEach((w, i) => {
      const [w2, h2] = [w.button.offsetWidth / 2 + dx, w.button.offsetHeight / 2 + dy];
      const home = { x: homes[i][0] * W, y: homes[i][1] * H };
      const others = [...texts.any, ...taken].map((b) => grow(b, GAP));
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
      put(i, best?.box ?? null);
      if (best) taken.push(best.box);
    });
    show();
  };

  return {
    place,
    /** The links are about to move; on a phone, so are the words that would be in their way. */
    leave(on: boolean) {
      words.forEach((w, i) => w.button.toggleAttribute("data-away", on && few && !same(spots.asked[i], spots.low[i])));
    },
    /** The links are at the bottom now, or back under the question. */
    low(on: boolean) {
      if (isLow === on) return;
      isLow = on;
      if (few) lay();
    },
    buttons: words.map((w) => w.button as HTMLElement),
    /** Where they are just now, as shares of the page. */
    get room(): (Box & { alone: boolean })[] {
      const { clientWidth: W, clientHeight: H } = root;
      // Only as much as is written; the room they drift in is part of the berth koi give them.
      const [dx, dy] = drift().map((d) => d + 8);
      return words.flatMap(({ box }) => (box ? [{ left: (box.left + dx) / W, right: (box.right - dx) / W, top: (box.top + dy) / H, bottom: (box.bottom - dy) / H, alone: few }] : []));
    },
  };
}

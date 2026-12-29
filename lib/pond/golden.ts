import { make } from "./page-parts";
import { THINGS, type Thing } from "./things";

/** Something that grows in the pond, in shares of the page: its middle and how far it reaches. */
export type Plant = { x: number; y: number; wide: number; tall: number };
export type Box = { left: number; right: number; top: number; bottom: number };

/** The words of the first screen (the last only for someone who left a koi), and where each would like to be on a wide and on a tall page. */
const MAIN = [
  { id: "leave-one", name: "leave a koi", wide: [0.2, 0.25], tall: [0.33, 0.19] },
  { id: "read-letters", name: "read letters", wide: [0.77, 0.21], tall: [0.69, 0.265] },
  { id: "little-things", name: "little things to do", wide: [0.25, 0.72], tall: [0.36, 0.65] },
  { id: "about-gracy", name: "about gracy", wide: [0.74, 0.74], tall: [0.68, 0.74] },
  { id: "find-mine", name: "find my koi", wide: [0.5, 0.86], tall: [0.36, 0.82] },
];
/** The six little things, which have the pond to themselves. In the order of THINGS. */
const HOMES = {
  wide: [[0.28, 0.27], [0.62, 0.22], [0.45, 0.45], [0.74, 0.47], [0.24, 0.6], [0.56, 0.7]],
  tall: [[0.33, 0.2], [0.68, 0.27], [0.32, 0.37], [0.7, 0.46], [0.33, 0.56], [0.6, 0.66]],
};
/** How large they are on a phone, and how much water is between two. Little room takes the water first, then the size. */
const SIZES = [22, 20.5, 19, 18, 17];
const GAPS = [8, 3, 0];
/** Water between two words, or a word and anything else, in pixels. */
const GAP = 14;

const meet = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const grow = (b: Box, by: number): Box => ({ left: b.left - by, right: b.right + by, top: b.top - by, bottom: b.bottom + by });

type Word = { button: HTMLButtonElement; wide: number[]; tall: number[]; box: Box | null };

/**
 * Small golden words on the water. Each has its own water, large enough to drift in, so that none ever
 * comes near another, near any other words, or over a plant. Koi swim round them.
 */
function floating(root: HTMLElement, group: HTMLElement, words: Word[]) {
  let few = false;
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
  /** The nearest free water to where each would like to be, one after another. */
  const search = (plants: Plant[], texts: Box[], gap: number) => {
    const { clientWidth: W, clientHeight: H } = root;
    const [dx, dy] = drift();
    const onLeaf = leaves(plants, few ? 4 : GAP);
    const edge = few ? 10 : 26;
    const taken = texts.map((b) => grow(b, gap));
    return words.map(({ button, wide, tall }) => {
      const [homeX, homeY] = W > H ? wide : tall;
      const [w2, h2] = [button.offsetWidth / 2 + dx, button.offsetHeight / 2 + dy];
      // On a phone what is written stays off the leaves and the edge; what can be tapped may reach over them.
      const ink = few ? { x: (button.firstElementChild as HTMLElement).offsetWidth / 2 + dx, y: parseFloat(getComputedStyle(button).fontSize) * 0.5 + dy + 1 } : { x: w2, y: h2 };
      const step = few ? 4 : 6;
      let best: { box: Box; far: number } | null = null;
      for (let y = edge + h2; y <= H - edge - h2; y += step)
        for (let x = edge + ink.x; x <= W - edge - ink.x; x += step) {
          const far = Math.hypot(x - homeX * W, y - homeY * H);
          if (best && far >= best.far) continue;
          const box = { left: x - w2, right: x + w2, top: y - h2, bottom: y + h2 };
          if (taken.some((o) => meet(box, o)) || onLeaf({ left: x - ink.x, right: x + ink.x, top: y - ink.y, bottom: y + ink.y })) continue;
          best = { box, far };
        }
      if (best) taken.push(grow(best.box, gap));
      return best?.box ?? null;
    });
  };
  return {
    group,
    buttons: words.map((w) => w.button as HTMLElement),
    place(plants: Plant[], texts: Box[]) {
      few = Math.min(root.clientWidth, root.clientHeight) < 600;
      let boxes: (Box | null)[] = [];
      let most = -1;
      const all = words.filter((w) => !w.button.hidden).length;
      sizes: for (const size of few ? SIZES : [0]) {
        if (size) group.style.setProperty("--thing", `${size}px`);
        for (const gap of few ? GAPS : [GAP]) {
          const found = search(plants, texts, gap);
          const count = found.filter(Boolean).length;
          if (count > most) [most, boxes] = [count, found];
          if (count >= all) break sizes;
        }
      }
      words.forEach((w, i) => {
        const box = (w.box = w.button.hidden ? null : boxes[i]);
        // One without a place of its own still has to be reachable, in the middle of the page's lower part.
        w.button.style.left = `${box ? (box.left + box.right) / 2 : root.clientWidth / 2}px`;
        w.button.style.top = `${box ? (box.top + box.bottom) / 2 : root.clientHeight * 0.8}px`;
      });
    },
    /** Where they are just now, as shares of the page. */
    get room(): (Box & { alone: boolean })[] {
      const { clientWidth: W, clientHeight: H } = root;
      // Only as much as is written; the room they drift in is part of the berth koi give them.
      const [dx, dy] = drift().map((d) => d + 8);
      return words.flatMap(({ box }) => (box ? [{ left: (box.left + dx) / W, right: (box.right - dx) / W, top: (box.top + dy) / H, bottom: (box.bottom - dy) / H, alone: few }] : []));
    },
  };
}

/** The golden words of the first screen, and the little things to do that come in their place. */
export function goldenOn(root: HTMLElement, around: { play: (thing: Thing, button: HTMLElement) => void; signal: AbortSignal }) {
  const main = root.querySelector(".main-links") as HTMLElement;
  const first = floating(root, main, MAIN.map(({ id, wide, tall }) => ({ button: main.querySelector(`.${id}`) as HTMLButtonElement, wide, tall, box: null })));
  const buttons = THINGS.map(({ id, name }) => make("button", "thing", { "data-thing": id, click: (e) => around.play(id, e.currentTarget as HTMLElement) }, make("span", "", {}, name)));
  const group = make("div", "things floating", { role: "group", "aria-label": "Little things to do" }, ...buttons);
  main.after(group);
  around.signal.addEventListener("abort", () => group.remove());
  const things = floating(root, group, buttons.map((button, i) => ({ button, wide: HOMES.wide[i], tall: HOMES.tall[i], box: null })));
  return { first, things };
}

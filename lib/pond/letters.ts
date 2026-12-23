import { QUOTES, type Quote } from "./quotes";
import type { Choice } from "./words";

/** Remembers which letters this browser has shown, so none comes back too soon. Never an answer. */
const SEEN = "fish-pond-letters";

/** Where a bud's button sits, in page pixels from the top left. */
export type BudPlace = { x: number; y: number } | null;

/** The page's side of the letters: the real text, the quiet links and the buds' buttons. */
export type Letters = {
  readonly sheet: HTMLElement;
  /** Put the next quote on the sheet, not yet to be seen. */
  write(): void;
  /** Put this one on it. */
  put(quote: Quote): void;
  /** Make the sheet only as large as its words need. */
  fit(): void;
  open(open: boolean): void;
  links(shown: boolean): void;
  buds(places: BudPlace[]): void;
  mood(choice: Choice | null): void;
};

let seen: string[] | null = null;

/** Any quote that has not been shown yet; once all have, they begin again, but never with the same one. */
export function nextQuote(quotes: Quote[] = QUOTES, chance = Math.random): Quote {
  if (!seen) {
    try {
      const kept: unknown = JSON.parse(localStorage.getItem(SEEN) ?? "[]");
      seen = Array.isArray(kept) ? kept.filter((k) => typeof k === "string") : [];
    } catch {
      seen = [];
    }
  }
  const known = seen;
  let left = quotes.filter((q) => !known.includes(q.words));
  if (!left.length) {
    left = quotes.filter((q) => q.words !== known[known.length - 1]);
    known.length = 0;
  }
  const next = left[Math.floor(chance() * left.length)] ?? quotes[0];
  known.push(next.words);
  try {
    localStorage.setItem(SEEN, JSON.stringify(known));
  } catch {
    // Private windows may refuse; the list still lasts for this visit.
  }
  return next;
}

/** Straight marks in the file become curved ones on the paper. */
const curved = (text: string) => text.replace(/'/g, "’");

export function lettersOn(root: HTMLElement): Letters {
  const find = (name: string) => root.querySelector(name) as HTMLElement;
  const sheet = find(".letter");
  const buttons = [...root.querySelectorAll<HTMLElement>(".buds button")];
  const fit = () => {
    const [first, last] = [sheet.firstElementChild, sheet.lastElementChild] as HTMLElement[];
    for (let size = 0.66; size <= 1.001; size += 0.02) {
      sheet.style.setProperty("--fit", String(Math.min(size, 1).toFixed(2)));
      const tall = last.offsetTop + last.offsetHeight - first.offsetTop;
      const oneLine = last.offsetHeight < 1.7 * parseFloat(getComputedStyle(last).fontSize);
      if (oneLine && tall < sheet.offsetHeight * (sheet.offsetWidth > sheet.offsetHeight ? 0.7 : 0.72) && first.scrollWidth <= first.clientWidth) break;
    }
  };
  return {
    sheet,
    fit,
    write() {
      this.put(nextQuote());
    },
    put({ words, author, title }) {
      find(".letter blockquote").textContent = `“${curved(words)}”`;
      find(".letter .author").textContent = author;
      find(".letter cite").textContent = curved(title);
      fit();
    },
    open(open) {
      if (open) root.dataset.letter = "open";
      else delete root.dataset.letter;
    },
    links(shown) {
      if (shown) root.dataset.links = "";
      else delete root.dataset.links;
    },
    buds(places) {
      buttons.forEach((button, i) => {
        const at = places[i];
        button.hidden = !at;
        if (at) button.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -50%)`;
      });
    },
    mood(choice) {
      if (choice) root.dataset.mood = choice;
      else delete root.dataset.mood;
    },
  };
}

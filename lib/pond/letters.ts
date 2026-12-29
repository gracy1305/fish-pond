import type { Gift, Words } from "./mail";
import { QUOTES, type Quote } from "./quotes";
import { CHEERFUL, GENERAL, subjectOf } from "./subjects";
import type { Choice } from "./words";

/** Remembers which letters this browser has shown, so none comes back too soon. Never an answer. */
const SEEN = "fish-pond-letters";

/** Where a bud's button sits, in page pixels from the top left. */
export type BudPlace = { x: number; y: number } | null;

/** The page's side of the letters: the real text, the quiet links and the buds' buttons. */
export type Letters = {
  readonly sheet: HTMLElement;
  /** Put a letter on the sheet, not yet to be seen: the one a stranger left, or else the next of our own. */
  write(gift: Gift | null, heavy: boolean): void;
  /** Put these words on it, with a small line below: who left them, or who has found them. */
  put(words: Words | null, from?: string): void;
  /** The letter from a stranger that is on the sheet, if it is one. */
  readonly gift: Gift | null;
  /** Make the sheet only as large as its words need. */
  fit(): void;
  open(open: boolean): void;
  /** The way back, and to someone to talk to or a koi to leave. */
  links(shown: boolean): void;
  /** "another one". */
  more(shown: boolean): void;
  buds(places: BudPlace[]): void;
  /** Asked: nobody said how today is, but they chose something else to do. */
  mood(choice: Choice | "asked" | null): void;
};

let seen: number[] | null = null;

const known = () => {
  if (seen) return seen;
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(SEEN) ?? "[]");
    seen = Array.isArray(kept) ? kept.filter((k) => QUOTES.some((q) => q.id === k)) : [];
  } catch {
    seen = [];
  }
  return seen;
};

/** The numbers of the quotes shown lately. */
export const seenQuotes = () => [...new Set(known())];

/** This one is being shown. */
export function showing({ id }: Quote) {
  known().push(id);
  try {
    localStorage.setItem(SEEN, JSON.stringify(seen));
  } catch {
    // Private windows may refuse; the list still lasts for this visit.
  }
}

/** Our own quotes for this moment: only those that suit anyone, and on a heavy day not the cheerful ones. */
export const quotesFor = (heavy: boolean) => QUOTES.filter((q) => GENERAL.includes(q.id) && !(heavy && CHEERFUL.includes(q.id)));

/** Any quote that has not been shown yet; once all have, they begin again, but never with the same one. */
export function nextQuote(quotes: Quote[] = QUOTES, chance = Math.random): Quote {
  const shown = known();
  let left = quotes.filter((q) => !shown.includes(q.id));
  if (!left.length) {
    left = quotes.filter((q) => q.id !== shown[shown.length - 1]);
    // Only these begin again; the others have not had their turn.
    const again = quotes.map((q) => q.id);
    seen = shown.filter((id) => !again.includes(id));
  }
  return left[Math.floor(chance() * left.length)] ?? quotes[0];
}

export const STRANGER = "left by a stranger";
/** And under one they wrote themselves. */
export const YOURS = "you left this one";

/** Straight marks in the file become curved ones on the paper. */
const curved = (text: string) => text.replace(/'/g, "’");

/** How large a note is written, compared to a quote. */
export const noteSize = (text: string) => {
  const long = text.length + 14 * (text.match(/\n/g)?.length ?? 0);
  return long < 50 ? 1 : long < 90 ? 0.86 : long < 140 ? 0.76 : 0.66;
};

/** Make this sheet only as large as its words need. */
export function fitOn(sheet: HTMLElement) {
  const part = (name: string) => sheet.querySelector(name) as HTMLElement;
  const lines = [".about", "blockquote", ".author", ".title", ".from"].map(part).filter((e) => e.textContent && e.offsetHeight);
  const [quote, credit] = [part("blockquote"), part(".title")];
  if (!lines.length || !quote.textContent) return;
  const note = sheet.hasAttribute("data-note");
  const fits = () => {
    const last = lines[lines.length - 1];
    const tall = last.offsetTop + last.offsetHeight - lines[0].offsetTop;
    const oneLine = note || credit.offsetHeight < 1.7 * parseFloat(getComputedStyle(credit).fontSize);
    return oneLine && tall < sheet.offsetHeight * (sheet.offsetWidth > sheet.offsetHeight ? 0.74 : 0.76) && quote.scrollWidth <= quote.clientWidth;
  };
  // First more paper, and only if that is not enough, smaller writing.
  const most = note ? noteSize(quote.textContent) : 1;
  for (let text = most; text > 0.34; text -= 0.05) {
    sheet.style.setProperty("--text", text.toFixed(2));
    for (let size = text === most ? 0.66 : 1; size <= 1.001; size += 0.02) {
      sheet.style.setProperty("--fit", Math.min(size, 1).toFixed(2));
      if (fits()) return;
    }
  }
}

/** Put these words on this sheet, with a small line below. Someone's own words are only ever text. */
export function fill(sheet: HTMLElement, words: Words | null, from = "") {
  const part = (name: string) => sheet.querySelector(name) as HTMLElement;
  const { quote, note } = words ?? {};
  const subject = subjectOf(words?.subject);
  sheet.toggleAttribute("data-note", !quote);
  part(".about").textContent = subject ? `for someone who ${subject.name}` : "";
  part(".from").textContent = from;
  part("blockquote").textContent = quote ? `“${curved(quote.words)}”` : (note ?? "");
  part(".author").textContent = quote?.author ?? "";
  part("cite").textContent = quote ? curved(quote.title) : "";
  fitOn(sheet);
}

export function lettersOn(root: HTMLElement): Letters {
  const find = (name: string) => root.querySelector(name) as HTMLElement;
  const sheet = find(".letter");
  let gift: Gift | null = null;
  const buttons = [...root.querySelectorAll<HTMLElement>(".buds button")];
  const fit = () => fitOn(sheet);
  return {
    sheet,
    fit,
    get gift() {
      return gift;
    },
    write(next, heavy) {
      const words = next?.words ?? { quote: nextQuote(quotesFor(heavy)), subject: null };
      if (words.quote) showing(words.quote);
      this.put(words, next ? STRANGER : "");
      gift = next;
      root.toggleAttribute("data-stranger", !!next?.words.note);
    },
    put(words, from = "") {
      gift = null;
      root.removeAttribute("data-stranger");
      fill(sheet, words, from);
    },
    open(open) {
      if (open) root.dataset.letter = "open";
      else delete root.dataset.letter;
    },
    links(shown) {
      if (shown !== ("links" in root.dataset)) root.toggleAttribute("data-links", shown);
    },
    more(shown) {
      if (shown !== ("more" in root.dataset)) root.toggleAttribute("data-more", shown);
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

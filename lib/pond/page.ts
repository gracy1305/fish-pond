import type { Mode, PageText, Pond } from "./engine";
import { PATIENCE, RETURN, type Phase } from "./opening";
import { lettersOn, seenQuotes } from "./letters";
import { Mail } from "./mail";
import { leavingOn } from "./leaving";
import { LINKS_AFTER } from "./post";
import type { Choice, Line } from "./words";

/** Remembers only that someone has been here, so the opening can be shorter. Never an answer. */
const BEEN = "fish-pond-been";

export type PageOptions = {
  art?: (file: string) => string;
  seed?: number;
  mode?: Mode;
  brief?: boolean;
  /** Join the shared pond. Without it, everything stays on this device. */
  shared?: boolean;
  /** Move time by hand, for recordings. */
  manual?: boolean;
};

/** Day from seven to seven, by the visitor's own clock. */
export const modeNow = (): Mode => {
  const hour = new Date().getHours();
  return hour >= 7 && hour < 19 ? "day" : "night";
};

const beenHere = () => {
  try {
    const been = localStorage.getItem(BEEN) !== null;
    localStorage.setItem(BEEN, "1");
    return been;
  } catch {
    return false;
  }
};

/** Which words, links and arrows there are just now, and whether they can be seen yet. */
function textsOn(root: HTMLElement, still: boolean): PageText[] {
  const { phase, leave, links } = root.dataset;
  let names: string[] = [];
  let seen = true;
  if (leave === "koi") names = [".koi-name", ".this-one", ".before", ".after", ".never-mind"];
  else if (leave === "letter") names = [".send-one", ".before", ".after", ".never-mind"];
  else if (leave) names = [".found"];
  else if (phase === "resting") names = [".again"];
  else if (phase === "gone") {
    names = [".links > *"];
    seen = links !== undefined;
  } else {
    names = ["h1", ".choices button"];
    seen = phase === "asking";
  }
  // Without movement, the letter and the koi being chosen are part of the page.
  if (still && (leave === "koi" || leave === "letter")) names.push(".koi-picture");
  if (still && (leave === "letter" || root.dataset.letter === "open")) names.push(".letter");
  // Links keep their water before they show, so nobody has to leave it in a hurry.
  if (names[0] === ".links > *" && !seen) root.dataset.links = "";
  const page = root.getBoundingClientRect();
  const range = document.createRange();
  const texts = [...root.querySelectorAll(names.join())].map((e) => {
    const arrow = e.matches(".before") ? "before" : e.matches(".after") ? "after" : undefined;
    range.selectNodeContents(e);
    const r = (e.matches(".koi-picture, .letter") ? e : (e.querySelector("svg") ?? range)).getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, arrow };
  });
  if (names[0] === ".links > *" && !seen) delete root.dataset.links;
  return texts
    .filter((r) => r.width > 0)
    .map((r) => ({ left: (r.left - page.left) / page.width, right: (r.right - page.left) / page.width, top: (r.top - page.top) / page.height, bottom: (r.bottom - page.top) / page.height, seen, arrow: r.arrow }));
}

/** Joins the page's real text and buttons to the pond behind them. */
export async function openPage(root: HTMLElement, options: PageOptions = {}) {
  const canvas = root.querySelector("canvas") as HTMLCanvasElement;
  const toggle = root.querySelector<HTMLButtonElement>(".test-switch");
  const line = (name: Line) => root.querySelector(`[data-line="${name}"]`) as HTMLElement;
  const choices = [...root.querySelectorAll<HTMLButtonElement>("[data-choice]")];
  const stop = new AbortController();
  const { signal } = stop;
  const timers = new Set<number>();
  const later = (seconds: number, then: () => void) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      then();
    }, seconds * 1000);
    timers.add(id);
    return id;
  };

  let pond: Pond | null = null;
  let mode = options.mode ?? modeNow();
  let byHand = false;
  const showMode = () => {
    document.documentElement.dataset.mode = mode;
    if (toggle) toggle.textContent = mode === "night" ? "Day" : "Night";
    pond?.setMode(mode);
  };
  showMode();
  toggle?.addEventListener("click", () => {
    byHand = true;
    mode = mode === "night" ? "day" : "night";
    showMode();
  }, { signal });
  const clock = window.setInterval(() => {
    if (byHand || options.mode || mode === modeNow()) return;
    mode = modeNow();
    showMode();
  }, 60_000);

  const phase = () => root.dataset.phase as Phase;
  const show = (next: Phase) => {
    root.dataset.phase = next;
  };
  show("arriving");
  const art = options.art ?? ((file: string) => `/pond/${file}`);
  for (const [name, file] of [["petal", "petal-4"], ["paper-wide", "paper-wide"], ["paper-tall", "paper-tall"]]) {
    root.style.setProperty(`--${name}`, `url("${new URL(art(`${file}.webp`), location.href)}")`);
  }
  // With a keyboard, the way to close a letter comes next, and then the way to another.
  let byKeys = false;
  const page = lettersOn(root);
  const letters: typeof page = {
    ...page,
    open(on) {
      page.open(on);
      if (!byKeys || leaving.on) return;
      if (on) find(".put-away").focus({ preventScroll: true });
      else later(2.3, () => !leaving.on && root.querySelector<HTMLElement>(root.dataset.mood === "okay" ? (water() ? ".buds button:not([hidden])" : ".open-one") : ".another")?.focus({ preventScroll: true }));
    },
  };
  root.addEventListener("click", (e) => (byKeys = e.detail === 0 && e.target instanceof HTMLButtonElement), { signal, capture: true });
  const buds = [...root.querySelectorAll<HTMLButtonElement>(".buds button")];
  const find = (name: string) => root.querySelector(name) as HTMLElement;

  // Without moving water the same words simply fade in and out, and a timer does the waiting.
  let patience = 0;
  let unfold = 0;
  let quietLinks = 0;
  const plain = {
    wait() {
      clearTimeout(patience);
      patience = later(PATIENCE, () => (root.querySelector("[data-choice]:is(:hover, :focus)") ? plain.wait() : show("resting")));
    },
    ask(delay: number) {
      later(delay, () => {
        if (phase() !== "arriving") return;
        show("asking");
        plain.wait();
      });
    },
    skip() {
      if (phase() === "arriving") plain.ask(0);
    },
    choose(choice: Choice) {
      clearTimeout(patience);
      show("gone");
      letters.mood(choice);
      letters.links(false);
      pond?.setMood({ heavy: -1, okay: 0, good: 1 }[choice]);
      if (choice === "okay") return plain.rest();
      plain.letter(choice === "heavy" ? 2 : 1.2);
    },
    letter(delay: number) {
      clearTimeout(patience);
      clearTimeout(unfold);
      unfold = later(delay, () => {
        const gift = mail.gifts[0] ?? null;
        letters.write(gift);
        if (gift) mail.open(gift);
        letters.open(true);
        const choice = root.dataset.mood as Choice;
        if (root.dataset.links === undefined) quietLinks = later(LINKS_AFTER[choice], () => letters.links(true));
      });
    },
    close() {
      letters.open(false);
      plain.rest();
    },
    rest() {
      clearTimeout(patience);
      patience = later(RETURN, () => show("resting"));
    },
    again() {
      clearTimeout(patience);
      clearTimeout(unfold);
      clearTimeout(quietLinks);
      letters.open(false);
      letters.links(false);
      letters.mood(null);
      pond?.setMood(0);
      show("arriving");
      plain.ask(0.3);
    },
  };
  const water = () => (pond?.opening && root.dataset.words === "water" ? pond.opening : null);
  const mail = new Mail(options.shared ?? false, seenQuotes);
  const leaving = leavingOn(root, {
    letters,
    mail,
    water: () => (water() ? (pond?.leave ?? null) : null),
    stay: (koi) => pond?.stay(koi),
    art,
    later,
    begin() {
      // With moving water, the pond does this itself.
      if (water()) return;
      clearTimeout(patience);
      clearTimeout(unfold);
      letters.open(false);
      letters.links(false);
    },
    end() {
      if (water()) return;
      letters.links(true);
      plain.rest();
    },
    byKeys: () => byKeys,
    signal,
  });
  const skip = () => (water() ? water()?.skip() : plain.skip());

  for (const button of choices) {
    const choice = button.dataset.choice as Choice;
    const look = () => water()?.look(choice);
    const away = () => water()?.look(choices.includes(document.activeElement as HTMLButtonElement) ? ((document.activeElement as HTMLElement).dataset.choice as Choice) : null);
    button.addEventListener("pointerenter", look, { signal });
    button.addEventListener("pointerdown", look, { signal });
    button.addEventListener("pointerleave", away, { signal });
    button.addEventListener("focus", () => {
      // Reaching a choice with the keyboard brings it up at once.
      skip();
      look();
    }, { signal });
    button.addEventListener("blur", () => water()?.look(null), { signal });
    button.addEventListener("click", () => {
      button.blur();
      if (water()) water()?.choose(choice);
      else plain.choose(choice);
    }, { signal });
  }
  // Letters: a bud in the water, or the plain button that stands in for it when nothing moves.
  const reading = () => root.dataset.letter === "open";
  const putAway = () => {
    if (water()) water()?.post.close();
    else plain.close();
  };
  buds.forEach((button, i) => button.addEventListener("click", () => water()?.post.pick(i), { signal }));
  find(".open-one").addEventListener("click", () => plain.letter(0.1), { signal });
  find(".another").addEventListener("click", () => {
    if (water()) water()?.post.another();
    else {
      letters.open(false);
      plain.letter(1.2);
    }
  }, { signal });
  find(".put-away").addEventListener("click", putAway, { signal });
  line("again").addEventListener("click", () => {
    if (water()) water()?.again();
    else plain.again();
    line("question").focus({ preventScroll: true });
  }, { signal });
  window.addEventListener("resize", () => {
    letters.fit();
    clear();
  }, { signal });
  document.addEventListener("keydown", (e) => {
    if (leaving.on) return;
    if (reading() && e.key === "Escape") return putAway();
    if (phase() === "arriving" && ["Enter", " ", "Escape"].includes(e.key) && !(e.target instanceof HTMLButtonElement)) skip();
  }, { signal });

  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clear = () => pond?.keepClear(textsOn(root, !water()), leaving.kind);
  const watch = new MutationObserver(() => {
    clear();
    // Looking may have changed what is being watched, but only for that moment.
    watch.takeRecords();
  });
  watch.observe(root, { attributes: true, attributeFilter: ["data-phase", "data-links", "data-leave", "data-mood", "data-letter"] });
  // Names of koi are longer and shorter.
  watch.observe(root.querySelector(".koi-name") as HTMLElement, { childList: true });
  root.querySelector(".koi-picture")?.addEventListener("load", clear, { signal });

  const close = () => {
    watch.disconnect();
    stop.abort();
    clearInterval(clock);
    timers.forEach(clearTimeout);
    pond?.dispose();
    pond = null;
  };

  const brief = options.brief ?? beenHere();
  let closed = false;
  signal.addEventListener("abort", () => (closed = true));
  // A tap on the water skips the wait here too; with moving water the pond handles its own taps.
  root.addEventListener("click", (e) => {
    if (water() || leaving.on || e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
    if (reading()) plain.close();
    else plain.skip();
  }, { signal });
  try {
    const styled = (e: Element) => document.fonts.load(getComputedStyle(e).font, "How’s today?").catch(() => []);
    const [{ createPond }] = await Promise.all([
      // Three.js loads after the page itself, so the page never waits for it.
      import("./engine"),
      // Who has been left, if the answer comes soon. The pond never waits long for it.
      mail.begin(1200),
      styled(line("question")),
      styled(line("question").querySelector("em") as Element),
    ]);
    if (closed) return { close, pond: null };
    const made = await createPond(canvas, {
      mode,
      still,
      seed: options.seed,
      art: options.art,
      words: { root, brief, letters, mail, onPhase: show },
    });
    pond = made;
    if (closed) {
      close();
      return { close, pond: null };
    }
    pond.setMode(mode);
    clear();
    if (!still) root.dataset.words = "water";
    if (!options.manual) pond.start();
    canvas.dataset.ready = "";
  } catch (error) {
    if (closed) return { close, pond: null };
    console.warn("The pond could not start, showing still water.", error);
  }
  if (!water()) plain.ask(0.6);
  return { close, pond };
}

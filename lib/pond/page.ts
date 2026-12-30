import type { Mode, PageText, Pond } from "./engine";
import { PATIENCE, type Phase } from "./opening";
import { lettersOn, seenQuotes, YOURS } from "./letters";
import { Mail } from "./mail";
import { leavingOn } from "./leaving";
import { goldenOn } from "./golden";
import { aboutOn } from "./about";
import { paperOn } from "./paper";
import { HOME, LINKS_AFTER, MORE_AFTER } from "./post";
import { reportOn } from "./report";
import { make } from "./page-parts";
import type { Yours } from "./own";
import type { Thing } from "./things";
import type { Playing } from "./play";
import type { Choice, Line } from "./words";

/** Remembers only that someone has been here, so the opening can be shorter. Never an answer. */
const BEEN = "fish-pond-been";
/** How long the welcome stays when nothing moves, in seconds. */
const WELCOME = 3.4;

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

/** What is on the page at each step of leaving a koi. */
const AT: Record<string, string[]> = Object.fromEntries(
  ["koi", "color", "subject", "letter", "quote", "care"].map((step) => [step, step === "subject" ? [".for-whom", ".whom button", ".never-mind"] : [`.leaving [data-at~="${step}"]`]]),
);

/** Which words, links and arrows there are just now, and whether they can be seen yet. */
function textsOn(root: HTMLElement, still: boolean, golden: () => Omit<PageText, "seen">[]): PageText[] {
  const { phase, leave, links, play, things } = root.dataset;
  let names: string[] = [];
  let seen = true;
  if (play) names = [".play-foot button:not([hidden])", ".hint[data-shown]", ".no-one", ".let-go"];
  else if (leave && leave !== "sending" && leave !== "said" && leave !== "full") names = AT[leave];
  else if (leave) names = [".found"];
  else if (phase === "resting") names = [".again"];
  else if (things !== undefined) names = [".back"];
  else if (phase === "gone") {
    // Links keep their water before they show, so nobody has to leave it in a hurry.
    names = [".another", ".extras > *"];
    seen = links !== undefined;
  } else {
    names = ["h1", ".choices button"];
    seen = phase === "asking";
  }
  // Without movement, the letter and the koi being chosen are part of the page.
  if (still && names === AT[leave ?? ""]) names = [...names, ".koi-picture"];
  if (still && (["letter", "quote", "care"].includes(leave ?? "") || root.dataset.letter === "open")) names = [...names, ".letter"];
  // Read on the lined sheet, letters have buttons of their own under them.
  if (root.dataset.paper === "reading") [names, seen] = [[".reader :is(.place, .leave-next, .to-list)", ".reader .leaf"], true];
  const page = root.getBoundingClientRect();
  const range = document.createRange();
  const texts = [...root.querySelectorAll(names.join())].map((e) => {
    range.selectNodeContents(e);
    const r = (e.matches(".koi-picture, .letter, .row, .whom button") ? e : (e.querySelector("svg") ?? range)).getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
  });
  return [
    ...texts
      .filter((r) => r.width > 0)
      .map((r) => ({ left: (r.left - page.left) / page.width, right: (r.right - page.left) / page.width, top: (r.top - page.top) / page.height, bottom: (r.bottom - page.top) / page.height, seen })),
    // The golden words keep their water while they are out.
    ...((root.hasAttribute("data-calm") || phase === "arriving") && !leave && !play && !root.dataset.paper ? golden().map((g) => ({ ...g, seen: phase !== "arriving" })) : []),
  ];
}

/** The links under the questions, while those are out: the plants make room for them. */
function footOn(root: HTMLElement): PageText[] {
  if (root.dataset.paper !== "notes") return [];
  const page = root.getBoundingClientRect();
  return [...root.querySelectorAll(".asked footer button")].map((e) => {
    const r = e.getBoundingClientRect();
    return { left: (r.left - page.left) / page.width, right: (r.right - page.left) / page.width, top: (r.top - page.top) / page.height, bottom: (r.bottom - page.top) / page.height, seen: true };
  });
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
  let closed = false;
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

  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const phase = () => root.dataset.phase as Phase;
  /** With a keyboard, coming back to the first screen: what to go to once it is there. */
  let homeTo: string | null = null;
  const show = (next: Phase) => {
    root.dataset.phase = next;
    if (homeTo === null) return;
    if (next === "arriving") later(0.05, () => line("question").focus({ preventScroll: true }));
    else if (next === "asking") {
      const to = homeTo;
      homeTo = null;
      later(0.1, () => [document.body, line("question")].includes(document.activeElement as HTMLElement) && find(to).focus({ preventScroll: true }));
    }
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
    // Asked for anew each time: it changes with every letter.
    get gift() {
      return page.gift;
    },
    open(on) {
      const was = reading();
      page.open(on);
      if (was === on || !byKeys || leaving.on) return;
      if (on) find(".put-away").focus({ preventScroll: true });
      else later(2.3, () => !leaving.on && root.querySelector<HTMLElement>({ okay: water() ? ".buds button:not([hidden])" : ".another" }[root.dataset.mood ?? ""] ?? ".another")?.focus({ preventScroll: true }));
      if (!on && root.dataset.mood === "asked") homeTo = ".read-letters";
    },
  };
  root.addEventListener("click", (e) => (byKeys = e.detail === 0 && e.target instanceof HTMLButtonElement), { signal, capture: true });
  const buds = [...root.querySelectorAll<HTMLButtonElement>(".buds button")];
  const find = (name: string) => root.querySelector(name) as HTMLElement;

  // Without moving water the same words simply fade in and out, and a timer does the waiting.
  let patience = 0;
  let unfold = 0;
  let quietLinks = 0;
  let quietMore = 0;
  /** Everything at the bottom goes, or is there. */
  const offer = (on: boolean) => {
    [quietLinks, quietMore].forEach(clearTimeout);
    letters.links(on);
    letters.more(on);
  };
  let welcomed = 0;
  const plain = {
    /** The water is there. The welcome fades in and out, and then the koi and the plants are there, too. */
    welcome(brief: boolean) {
      const left = brief ? 0 : Math.max(WELCOME - (performance.now() - welcomed) / 1000, 0);
      patience = later(left, plain.arrive);
    },
    arrive() {
      clearTimeout(patience);
      delete root.dataset.welcome;
      pond?.unveil();
      plain.ask(0.9);
    },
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
      if (phase() !== "arriving") return;
      delete root.dataset.welcome;
      pond?.unveil();
      plain.ask(0);
    },
    choose(choice: Choice) {
      clearTimeout(patience);
      show("gone");
      letters.mood(choice);
      offer(false);
      quietLinks = later(LINKS_AFTER, () => letters.links(true));
      pond?.setMood({ heavy: -1, okay: 0, good: 1 }[choice]);
      if (choice === "okay") return plain.rest();
      plain.letter(choice === "heavy" ? 2 : 1.2);
    },
    letter(delay: number) {
      clearTimeout(patience);
      clearTimeout(unfold);
      unfold = later(delay, () => {
        const choice = root.dataset.mood as Choice;
        const gift = mail.next(choice === "heavy");
        letters.write(gift, choice === "heavy");
        if (gift) mail.open(gift);
        letters.open(true);
        if (root.dataset.more === undefined) quietMore = later(MORE_AFTER[choice], () => letters.more(true));
      });
    },
    close() {
      letters.open(false);
      plain.rest();
    },
    rest() {
      clearTimeout(patience);
      // Whoever has not answered yet finds the question where it was.
      if (root.dataset.mood === "asked") patience = later(HOME, plain.again);
    },
    /** Their own letter, or whatever else was asked for before saying how today is. */
    dismiss() {
      clearTimeout(patience);
      show("gone");
      if (!root.dataset.mood) letters.mood("asked");
      plain.rest();
    },
    again() {
      clearTimeout(patience);
      clearTimeout(unfold);
      letters.open(false);
      offer(false);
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
    onLeft: () => mine(),
    art,
    later,
    begin() {
      if (phase() !== "gone") (water() ?? plain).dismiss();
      // With moving water, the pond does the rest itself.
      if (water()) return;
      clearTimeout(patience);
      clearTimeout(unfold);
      letters.open(false);
      offer(false);
    },
    end() {
      if (water()) return;
      offer(root.dataset.mood !== "asked");
      plain.rest();
    },
    home() {
      if (!byKeys) return;
      if (["okay", "good"].includes(root.dataset.mood ?? "")) find(".leave-more").focus({ preventScroll: true });
      else homeTo = ".leave-one";
    },
    byKeys: () => byKeys,
    signal,
  });

  // This visitor's own koi: a quiet way to find it, and "yours" once it has been found.
  const yours = make("button", "yours", { "aria-label": "Your koi. Open your letter", hidden: true }, make("span", "", { "aria-hidden": "true" }, "yours"));
  const findMine = make("button", "golden find-mine", { hidden: true }, make("span", "", {}, "find my koi"));
  find(".words").append(yours);
  find(".main-links").append(findMine);
  signal.addEventListener("abort", () => [yours, findMine].forEach((e) => e.remove()));
  const mine = () => {
    // Only when there is a koi to find: its picture may still be on its way.
    root.toggleAttribute("data-mine", water() ? !!mail.own && !!pond?.own?.swimmer : !!mail.own);
    (findMine.firstElementChild as HTMLElement).textContent = pond && !still ? "find my koi" : "my letter";
    // It floats with the others, and needs water of its own as soon as it is there.
    if (findMine.hidden !== !root.hasAttribute("data-mine")) {
      findMine.hidden = !findMine.hidden;
      if (ready) return place();
    }
    pond?.gold?.read();
  };
  /** How many strangers have opened it. Nobody hears about none. */
  const foundBy = () => {
    const n = mail.own?.found ?? 0;
    return n ? `${n} ${n === 1 ? "person" : "people"} found your letter` : YOURS;
  };
  const onYours = ({ x, y, there }: Yours) => {
    if (yours.hasAttribute("data-said") !== there) {
      yours.toggleAttribute("data-said", there);
      clearTimeout(faded);
      if (there) yours.hidden = false;
      // It fades first.
      else faded = later(1.6, () => (yours.hidden = true));
    }
    if (there) yours.style.transform = `translate(${(x * canvas.clientWidth).toFixed(1)}px, ${(y * canvas.clientHeight).toFixed(1)}px) translate(-50%, -50%)`;
  };
  let faded = 0;
  const openMine = () => {
    const own = mail.own;
    if (!own || leaving.on || reading() || paper.open || about.open || root.dataset.play || root.dataset.things) return;
    const moving = water();
    if (moving) {
      if (phase() !== "gone") moving.dismiss();
      pond?.own?.open(own.words, foundBy());
      return;
    }
    if (phase() !== "gone") plain.dismiss();
    clearTimeout(patience);
    letters.put(own.words, foundBy());
    letters.open(true);
  };
  yours.addEventListener("click", openMine, { signal });
  findMine.addEventListener("click", () => {
    const moving = water();
    if (!moving) return openMine();
    pond?.gold?.ring(findMine);
    if (reading()) putAway();
    // It comes to the middle, so the question makes way.
    if (phase() !== "gone") moving.dismiss();
    pond?.own?.find(pond.half);
  }, { signal });

  let whenReady: (() => void) | null = null;
  let ready = false;
  /** Someone quicker than the pond gets what they asked for as soon as it is here. */
  const soon = (then: () => void) => () => (ready ? then() : void (whenReady = then));
  for (const name of [".leave-one", ".leave-more"]) find(name).addEventListener("click", soon(() => leaving.start()), { signal });
  const waits = () => {
    const moving = water();
    if (moving) moving.waits = paper.open || about.open || !!root.dataset.play || !!root.dataset.things;
  };
  const covered = (open: boolean) => {
    pond?.cover(open);
    waits();
    if (open && reading()) putAway();
    clear();
  };
  const paper = paperOn(root, find(".read-letters"), { art, mail, opened: covered, leave: soon(() => leaving.start()), byKeys: () => byKeys, signal });
  const about = aboutOn(root, find(".about-gracy"), { art, mail, opened: covered, byKeys: () => byKeys, signal });

  let playing: Playing | null = null;
  let ear: AudioContext | null = null;
  const golden = goldenOn(root, { play: (thing, button) => touch(thing, button), signal });
  const room = () => (root.dataset.things !== undefined ? golden.things.room : phase() === "gone" ? [] : golden.first.room);
  /** Everything else that can be on the page together with them, wherever it will be. */
  const place = () => {
    const page = root.getBoundingClientRect();
    const box = (names: string) => {
      const all = [...root.querySelectorAll(names)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      return all.length ? [{ left: Math.min(...all.map((r) => r.left)) - page.left, right: Math.max(...all.map((r) => r.right)) - page.left, top: Math.min(...all.map((r) => r.top)) - page.top, bottom: Math.max(...all.map((r) => r.bottom)) - page.top }] : [];
    };
    // Without moving water there is nothing to do in it.
    find(".little-things").hidden = ready && !pond?.stage;
    const plants = pond?.plants() ?? [];
    const own = box(".test-switch");
    golden.first.place(plants, [...box("h1, .choices"), ...box(".again"), ...own]);
    golden.things.place(plants, [...box(".back"), ...own]);
    pond?.gold?.read();
    clear();
  };
  /** The words of the first screen come apart, and the little things float out in their place. */
  const dust = (buttons: HTMLElement[]) => Math.max(0, ...buttons.map((b) => pond?.gold?.dissolve(b, 0.25) ?? 0));
  const openThings = () => {
    if (!pond?.stage || leaving.on || root.dataset.play || root.dataset.paper || root.dataset.things) return;
    const keys = byKeys;
    dust(golden.first.buttons);
    root.dataset.things = "soon";
    waits();
    (water() ?? plain).dismiss();
    if (!water()) [patience, unfold].forEach(clearTimeout);
    // A pad may have been moved since.
    golden.things.place(pond.plants(), [find(".back"), ...(toggle ? [toggle] : [])].map((e) => e.getBoundingClientRect()));
    pond.gold?.read();
    clear();
    later(0.7, () => {
      root.dataset.things = "out";
      if (keys) golden.things.buttons[0].focus({ preventScroll: true });
    });
  };
  find(".little-things").addEventListener("click", soon(openThings), { signal });
  /** The first screen again, from wherever they are. */
  const goBack = () => {
    if (leaving.on || root.dataset.play || root.dataset.things === "soon") return;
    const from = root.dataset.things;
    if (byKeys) homeTo = from ? ".little-things" : "h1";
    // What had the focus is on its way out.
    (document.activeElement as HTMLElement | null)?.blur();
    if (from) dust(golden.things.buttons);
    else dust([find(".another")]);
    delete root.dataset.things;
    waits();
    (water() ?? plain).again();
  };
  find(".back").addEventListener("click", goBack, { signal });
  /** A golden word comes apart first, and then what it stands for opens. */
  const touch = (thing: Thing, button: HTMLElement) => {
    if (!pond?.stage || leaving.on || root.dataset.play || root.dataset.things !== "out" || find(".words").inert) return;
    const keys = byKeys;
    listen();
    const wait = pond.gold?.dissolve(button) ?? 0;
    dust(golden.things.buttons.filter((b) => b !== button));
    if (!wait) return void play(thing);
    // On its way here in the meantime.
    void import("./play").catch(() => {});
    find(".words").inert = true;
    later(wait, () => {
      find(".words").inert = false;
      byKeys = keys;
      void play(thing);
    });
  };
  /** Sound may only begin from a tap or a key, which is now. */
  const listen = () => {
    try {
      ear ??= new AudioContext();
      void ear.resume().catch(() => {});
    } catch {
      ear = null;
    }
  };
  const calm = (on: boolean) => root.toggleAttribute("data-calm", on);
  const play = async (thing: Thing) => {
    if (!pond?.stage || leaving.on || root.dataset.play) return;
    const keys = byKeys;
    root.dataset.play = thing;
    delete root.dataset.things;
    waits();
    find(".words").inert = true;
    listen();
    const moving = water();
    if (phase() !== "gone") (moving ?? plain).dismiss();
    if (!moving) {
      letters.open(false);
      offer(false);
      [patience, unfold].forEach(clearTimeout);
    }
    const back = () => {
      playing = null;
      delete root.dataset.play;
      waits();
      find(".words").inert = false;
      if (!water()) plain.rest();
      // It is there again a moment later.
      if (keys) homeTo = ".little-things";
    };
    try {
      const { playOn } = await import("./play");
      if (closed || !pond) return;
      playing = await playOn(root, pond.stage, thing, ear, keys, back);
      clear();
    } catch (error) {
      console.warn("This could not be opened just now.", error);
      if (root.dataset.play) back();
    }
  };
  signal.addEventListener("abort", () => {
    playing?.end();
    void ear?.close().catch(() => {});
  });
  // Nothing sounds from a page nobody is looking at.
  document.addEventListener("visibilitychange", () => {
    if (ear && playing) void (document.hidden ? ear.suspend() : ear.resume()).catch(() => {});
  }, { signal });

  /** Tapped before everyone was here: then the rest comes sooner. */
  let hurry = false;
  const skip = () => {
    if (!ready) hurry = true;
    else (water() ?? plain).skip();
  };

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
    button.addEventListener("click", soon(() => {
      button.blur();
      // Every golden word goes with the question.
      dust(golden.first.buttons);
      (water() ?? plain).choose(choice);
    }), { signal });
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
  const report = reportOn(letters.sheet, () => byKeys, () => {
    const gift = water() ? null : letters.gift;
    later(1.5, () => {
      if (!reading()) return;
      if (water()) return water()?.post.report();
      if (gift) mail.report(gift);
      plain.close();
    });
  });
  signal.addEventListener("abort", report.remove);
  let reported = false;
  new MutationObserver(() => {
    // Each letter starts from the small word again.
    if (reading() !== reported && !(reported = reading())) later(1, () => reading() || report.reset());
  }).observe(root, { attributes: true, attributeFilter: ["data-letter"] });
  line("again").addEventListener("click", () => {
    (water() ?? plain).again();
    line("question").focus({ preventScroll: true });
  }, { signal });
  window.addEventListener("resize", () => {
    letters.fit();
    // Once the pond has its new size.
    later(0.12, place);
    playing?.resize();
  }, { signal });
  document.addEventListener("keydown", (e) => {
    if (leaving.on || paper.open || about.open || root.dataset.play) return;
    if (root.dataset.things && e.key === "Escape") {
      byKeys = true;
      return goBack();
    }
    if (reading() && e.key === "Escape") return putAway();
    if (phase() === "arriving" && ["Enter", " ", "Escape"].includes(e.key) && !(e.target instanceof HTMLButtonElement)) skip();
  }, { signal });

  // A phone's keyboard covers the lower half of the page, so the sheet moves up into what is left.
  const view = window.visualViewport;
  const keyboard = () => {
    const field = document.activeElement;
    const up = !!view && field instanceof HTMLTextAreaElement && root.contains(field) && view.height * view.scale < window.innerHeight * 0.78;
    root.toggleAttribute("data-keys", up);
    if (view) {
      root.style.setProperty("--see", `${view.height}px`);
      root.style.setProperty("--see-top", `${view.offsetTop}px`);
    }
    leaving.moved();
  };
  view?.addEventListener("resize", keyboard, { signal });
  view?.addEventListener("scroll", keyboard, { signal });
  root.addEventListener("focusout", () => later(0.05, keyboard), { signal });

  const clear = () => {
    const { leave, play, letter, mood } = root.dataset;
    // Without movement nothing tells when the water is free, so the page can see for itself.
    if (ready && !water()) calm(!leave && !play && !letter && !(phase() === "gone" && mood !== "asked"));
    pond?.keepClear(textsOn(root, !water(), room), leaving.kind, footOn(root));
  };
  // The golden words that are part of the water, and when each of them is there.
  const gilded = (made: Pond) => {
    const { gold } = made;
    if (!gold) return;
    const another = find(".another");
    gold.show = (button) => {
      const { leave, play, letter, paper, things, links, more } = root.dataset;
      if (leave || play || paper) return false;
      if (button === another) return phase() === "gone" && !things && links !== undefined && more !== undefined;
      if (letter === "open" || !root.hasAttribute("data-calm")) return false;
      if (golden.things.buttons.includes(button)) return things === "out";
      return phase() !== "gone" && phase() !== "arriving" && !button.hidden;
    };
    gold.take([...golden.first.buttons, ...golden.things.buttons], [another]);
    root.dataset.gold = "";
    for (const button of [...golden.first.buttons, ...golden.things.buttons, another]) {
      const on = () => gold.over(button, true);
      const off = () => gold.over(button, button.matches(":focus-visible"));
      button.addEventListener("pointerenter", on, { signal });
      button.addEventListener("pointerdown", on, { signal });
      button.addEventListener("pointerleave", off, { signal });
      button.addEventListener("pointercancel", off, { signal });
      button.addEventListener("focus", () => button.matches(":focus-visible") && on(), { signal });
      button.addEventListener("blur", () => gold.over(button, false), { signal });
    }
  };
  const watch = new MutationObserver(() => {
    clear();
    // Looking may have changed what is being watched, but only for that moment.
    watch.takeRecords();
  });
  watch.observe(root, { attributes: true, attributeFilter: ["data-phase", "data-links", "data-leave", "data-mood", "data-letter", "data-mine", "data-play", "data-things", "data-calm", "data-paper"] });
  // Names of koi are longer and shorter.
  watch.observe(root.querySelector(".koi-name") as HTMLElement, { childList: true });
  watch.observe(root.querySelector(".privacy") as HTMLElement, { childList: true });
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
  signal.addEventListener("abort", () => (closed = true));
  // A tap on the water skips the wait here too; with moving water the pond handles its own taps.
  root.addEventListener("click", (e) => {
    if (water() || leaving.on || root.dataset.paper || root.dataset.play || root.dataset.things || e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
    if (reading()) plain.close();
    else plain.skip();
  }, { signal });
  const onWater = () => {
    canvas.dataset.ready = "";
    welcomed = performance.now();
    if (still && !brief) root.dataset.welcome = "";
  };
  try {
    const styled = (e: Element) => document.fonts.load(getComputedStyle(e).font, "How’s today?").catch(() => []);
    const fonts = Promise.all([line("question"), line("question").querySelector("em") as Element].map(styled));
    // Who has been left, if the answer comes soon. The pond never waits long for it.
    const met = mail.begin(1200);
    // Three.js loads after the page itself, so the page never waits for it.
    const { createPond } = await import("./engine");
    if (closed) return { close, pond: null };
    const made = await createPond(canvas, {
      mode,
      still,
      seed: options.seed,
      art: options.art,
      manual: options.manual,
      words: { root, brief, letters, mail, fonts, met, onWater, onPhase: show, onYours, onHas: () => mine(), onOwn: openMine, onCalm: calm },
    });
    pond = made;
    if (closed) {
      close();
      return { close, pond: null };
    }
    pond.setMode(mode);
    clear();
    if (!still) root.dataset.words = "water";
    gilded(made);
    if (!options.manual) pond.start();
    mine();
  } catch (error) {
    if (closed) return { close, pond: null };
    console.warn("The pond could not start, showing still water.", error);
    delete canvas.dataset.ready;
    if (root.dataset.welcome === undefined) {
      welcomed = performance.now();
      if (!brief) root.dataset.welcome = "";
    }
  }
  ready = true;
  place();
  if (pond && (paper.open || about.open)) pond.cover(true);
  waits();
  (whenReady as (() => void) | null)?.();
  if (!water()) {
    mine();
    plain.welcome(brief);
    if (pond && mail.own) pond.stay(mail.own.koi);
  }
  if (hurry) skip();
  return { close, pond };
}

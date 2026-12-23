import type { Mode, PageText, Pond } from "./engine";
import { PATIENCE, type Phase } from "./opening";
import { lettersOn, seenQuotes } from "./letters";
import { Mail } from "./mail";
import { leavingOn } from "./leaving";
import { paperOn } from "./paper";
import { LINKS_AFTER, RETURN, type Manner } from "./post";
import { make } from "./page-parts";
import type { Yours } from "./own";
import { THINGS, type Thing } from "./things";
import type { Afloat } from "./afloat";
import type { Playing } from "./play";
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

/** What is on the page at each step of leaving a koi. */
const AT: Record<string, string[]> = Object.fromEntries(
  ["koi", "color", "subject", "letter", "quote", "care"].map((step) => [step, step === "subject" ? [".for-whom", ".whom button", ".never-mind"] : [`.leaving [data-at~="${step}"]`]]),
);

/** Which words, links and arrows there are just now, and whether they can be seen yet. */
function textsOn(root: HTMLElement, still: boolean): PageText[] {
  const { phase, leave, links, play } = root.dataset;
  let names: string[] = [];
  let seen = true;
  if (play) names = [".play-foot button:not([hidden])", ".hint[data-shown]", ".no-one", ".let-go"];
  else if (leave && leave !== "sending" && leave !== "said" && leave !== "full") names = AT[leave];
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
  if (still && names === AT[leave ?? ""]) names = [...names, ".koi-picture"];
  if (still && (["letter", "quote", "care"].includes(leave ?? "") || root.dataset.letter === "open")) names = [...names, ".letter"];
  if (root.hasAttribute("data-mine") && !leave && !play) names = [...names, ".find-mine"];
  // Links keep their water before they show, so nobody has to leave it in a hurry.
  if (names[0] === ".links > *" && !seen) root.dataset.links = "";
  const page = root.getBoundingClientRect();
  const range = document.createRange();
  const texts = [...root.querySelectorAll(names.join())].map((e) => {
    range.selectNodeContents(e);
    const r = (e.matches(".koi-picture, .letter, .row, .whom button") ? e : (e.querySelector("svg") ?? range)).getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
  });
  if (names[0] === ".links > *" && !seen) delete root.dataset.links;
  return texts
    .filter((r) => r.width > 0)
    .map((r) => ({ left: (r.left - page.left) / page.width, right: (r.right - page.left) / page.width, top: (r.top - page.top) / page.height, bottom: (r.bottom - page.top) / page.height, seen }));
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
    // Asked for anew each time: it changes with every letter.
    get gift() {
      return page.gift;
    },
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

  /** The subject chosen from the paper, if one was. */
  let about: string | null = null;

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
      about = null;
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
        const choice = root.dataset.mood as Manner;
        const gift = mail.next(choice === "heavy", about);
        letters.write(gift, choice === "heavy", about);
        if (gift) mail.open(gift, about);
        letters.open(true);
        if (root.dataset.links === undefined) quietLinks = later(LINKS_AFTER[choice], () => letters.links(true));
      });
    },
    close() {
      letters.open(false);
      plain.rest();
    },
    rest() {
      clearTimeout(patience);
      patience = later(root.dataset.mood === "asked" && !about ? RETURN / 6 : RETURN, () => show("resting"));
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
    onLeft: () => mine(),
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

  // This visitor's own koi: "yours", now and then, and a quiet way to find it.
  const yours = make("button", "yours", { "aria-label": "Your koi. Open your letter", hidden: true }, make("span", "", { "aria-hidden": "true" }, "yours"));
  const findMine = make("button", "find-mine", {}, "find my koi");
  find(".words").append(yours, findMine);
  signal.addEventListener("abort", () => [yours, findMine].forEach((e) => e.remove()));
  const mine = () => {
    root.toggleAttribute("data-mine", !!mail.own);
    findMine.textContent = pond && !still ? "find my koi" : "my letter";
  };
  /** How many strangers have opened it. Nobody hears about none. */
  const foundBy = () => {
    const n = mail.own?.found ?? 0;
    return n ? `${n} ${n === 1 ? "person" : "people"} found your letter` : "";
  };
  let told = false;
  const onYours = ({ x, y, there, said }: Yours) => {
    const quiet = !there || phase() === "asking";
    if (yours.hidden !== quiet) yours.hidden = quiet;
    if (!there) return;
    // The first time it is seen, it says so if someone has found the letter.
    if (said && !yours.dataset.said) {
      const by = told ? "" : foundBy();
      told ||= !!by;
      yours.firstElementChild!.textContent = by || "yours";
    }
    if (said) yours.dataset.said = "";
    else delete yours.dataset.said;
    yours.style.transform = `translate(${(x * canvas.clientWidth).toFixed(1)}px, ${(y * canvas.clientHeight).toFixed(1)}px) translate(-50%, -50%)`;
  };
  const openMine = () => {
    const own = mail.own;
    if (!own || leaving.on || reading() || paper.open || root.dataset.play) return;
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
    if (!water()) return openMine();
    pond?.own?.find(pond.half);
  }, { signal });

  // The folded paper in the corner, and what is written inside it.
  const paper = paperOn(root, {
    art,
    letters: () => mail.letters,
    notice: (noticed) => pond?.paper({ noticed }),
    opened(open) {
      pond?.paper({ away: open });
      if (open && reading()) putAway();
    },
    bring(subject) {
      about = subject;
      const moving = water();
      if (moving) {
        if (phase() === "gone") moving.post.bring(subject);
        else moving.dismiss(subject);
        return;
      }
      if (phase() !== "gone") plain.dismiss();
      letters.links(false);
      plain.letter(1.2);
      void mail.ask(1, subject);
    },
    play: (thing) => void play(thing),
    moves: () => pond !== null,
    signal,
  });

  // The little things to do: a few float in the pond, and one at a time can be opened.
  let playing: Playing | null = null;
  let ear: AudioContext | null = null;
  const things = make("div", "things", { role: "group", "aria-label": "Little things to do" });
  const floats = new Map(
    THINGS.map(({ id, name }) => {
      const button = make("button", "thing", { hidden: true, click: () => void play(id) }, make("span", "", {}, name));
      for (const e of ["pointerenter", "focus"]) button.addEventListener(e, () => pond?.notice(id));
      for (const e of ["pointerleave", "blur"]) button.addEventListener(e, () => pond?.notice(null));
      things.append(button);
      return [id, button] as const;
    }),
  );
  find(".words").append(things);
  signal.addEventListener("abort", () => things.remove());
  const onAfloat = (afloat: Afloat) =>
    floats.forEach((button, id) => {
      const at = afloat.find((a) => a.id === id);
      button.hidden = !at;
      if (!at) return;
      button.style.left = `${(at.x * 100).toFixed(2)}%`;
      button.style.top = `${(at.y * 100).toFixed(2)}%`;
      button.style.setProperty("--wide", `${(at.wide * 100).toFixed(2)}vw`);
    });
  const play = async (thing: Thing) => {
    if (!pond?.stage || leaving.on || root.dataset.play) return;
    const keys = byKeys;
    root.dataset.play = thing;
    find(".words").inert = true;
    pond.notice(null);
    // Sound may only begin from a tap or a key, which is now.
    try {
      ear ??= new AudioContext();
      void ear.resume().catch(() => {});
    } catch {
      ear = null;
    }
    const moving = water();
    if (phase() !== "gone") (moving ?? plain).dismiss();
    if (!moving) {
      letters.open(false);
      letters.links(false);
      [patience, unfold, quietLinks].forEach(clearTimeout);
    }
    const back = () => {
      playing = null;
      delete root.dataset.play;
      find(".words").inert = false;
      if (!water()) {
        letters.links(true);
        plain.rest();
      }
      // The corner is there again a moment later.
      if (keys) setTimeout(() => !closed && !root.dataset.play && find(".corner").focus({ preventScroll: true }), 120);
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
  // A letter a stranger wrote can be reported: asked once more, then it is put away until it has been checked.
  const report = make("div", "report");
  const reportStep = (step: "ask" | "sure" | "done") => {
    report.dataset.step = step;
    if (step === "ask") return report.replaceChildren(make("button", "", { "aria-label": "Report this letter", click: () => reportStep("sure") }, "report"));
    if (step === "done") return report.replaceChildren(make("span", "", { role: "status" }, "thank you. it’s put away."));
    const yes = make("button", "", { click: () => {
      const gift = water() ? null : letters.gift;
      reportStep("done");
      later(1.5, () => {
        if (!reading()) return;
        if (water()) return water()?.post.report();
        if (gift) mail.report(gift);
        plain.close();
      });
    } }, "yes");
    report.replaceChildren(make("span", "", {}, "report this letter?"), yes, make("button", "", { click: () => (reportStep("ask"), byKeys && report.querySelector("button")?.focus()) }, "no"));
    if (byKeys) yes.focus({ preventScroll: true });
  };
  reportStep("ask");
  letters.sheet.append(report);
  signal.addEventListener("abort", () => report.remove());
  let reported = false;
  new MutationObserver(() => {
    // Each letter starts from the small word again.
    if (reading() !== reported && !(reported = reading())) later(1, () => reading() || reportStep("ask"));
  }).observe(root, { attributes: true, attributeFilter: ["data-letter"] });
  line("again").addEventListener("click", () => {
    if (water()) water()?.again();
    else plain.again();
    line("question").focus({ preventScroll: true });
  }, { signal });
  window.addEventListener("resize", () => {
    letters.fit();
    clear();
    playing?.resize();
  }, { signal });
  document.addEventListener("keydown", (e) => {
    if (leaving.on || root.dataset.play) return;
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

  const clear = () => pond?.keepClear(textsOn(root, !water()), leaving.kind, !leaving.on && (phase() === "gone" || phase() === "resting"));
  const watch = new MutationObserver(() => {
    clear();
    // Looking may have changed what is being watched, but only for that moment.
    watch.takeRecords();
  });
  watch.observe(root, { attributes: true, attributeFilter: ["data-phase", "data-links", "data-leave", "data-mood", "data-letter", "data-mine", "data-play"] });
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
    if (water() || leaving.on || paper.open || root.dataset.play || e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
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
      words: { root, brief, letters, mail, onPhase: show, onYours, onOwn: openMine, onCorner: paper.place, onAfloat },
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
    mine();
  } catch (error) {
    if (closed) return { close, pond: null };
    console.warn("The pond could not start, showing still water.", error);
  }
  if (!water()) {
    mine();
    plain.ask(0.6);
    if (pond && mail.own) pond.stay(mail.own.koi);
  }
  return { close, pond };
}

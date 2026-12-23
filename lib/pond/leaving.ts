import type { Leave } from "./leave";
import { KINDS } from "./kinds";
import type { Letters } from "./letters";
import type { Left, Mail } from "./mail";
import { make } from "./page-parts";
import { QUOTES } from "./quotes";

/** How long the last words stay when nothing moves, in seconds. */
const SAID_FOR = 6.5;

const FOUND = "someone will find it.";
const FULL = "the pond is full of your kindness today.";

/** Full: this visitor has left as many as they can today, and is only told so. */
type Step = "koi" | "letter" | "sending" | "said" | "full";

type Around = {
  letters: Letters;
  /** The moving pond, when there is one. */
  water: () => Leave | null;
  mail: Mail;
  /** The still pond can only show that the koi is there. */
  stay: (art: string) => void;
  art: (file: string) => string;
  later: (seconds: number, then: () => void) => number;
  /** Clear the page of the open letter, and give it back afterwards. */
  begin: () => void;
  end: () => void;
  byKeys: () => boolean;
  signal: AbortSignal;
};

/** The page's side of leaving a koi: its words, buttons, keys and swipes. */
export function leavingOn(root: HTMLElement, around: Around) {
  const { letters, water, later, signal } = around;
  const find = (name: string) => root.querySelector(name) as HTMLElement;
  const name = find(".koi-name");
  const found = find(".found");
  const picture = find(".koi-picture") as HTMLImageElement;
  const [before, after] = [find(".before"), find(".after")];
  let step: Step | null = null;
  let koi = 0;
  let quote = 0;
  let timer = 0;
  /** The kind in the middle that everyone can see; its name is the one below it. */
  let seen: string | null = null;
  /** "This one" was pressed while the koi was still swimming in: it is chosen as soon as it is there. */
  let soon = false;
  /** What became of the koi just sent; usually known long before the words come. */
  let fate: Left | null = null;

  const focus = (to: string) => around.byKeys() && find(to).focus({ preventScroll: true });
  const go = (next: Step | null) => {
    step = next;
    if (next) root.dataset.leave = next;
    else delete root.dataset.leave;
    const what = next === "letter" ? "letter" : "koi";
    before.ariaLabel = `the ${what} before`;
    after.ariaLabel = `the next ${what}`;
  };
  // All ten, small, to tap directly.
  const small = KINDS.map(({ art, name }, i) =>
    make("button", "", { "aria-label": name, click: () => pick(i) }, make("img", "", { src: around.art(`${art}-small.webp`), alt: "", draggable: "false", decoding: "async" })),
  );
  const row = make("div", "row", { role: "group", "aria-label": "All ten koi" }, ...small);
  find(".leaving").insertBefore(row, find(".never-mind"));
  signal.addEventListener("abort", () => row.remove());

  /** This koi is in the middle now, or none is just yet. */
  const centre = (art: string | null) => {
    seen = art;
    root.toggleAttribute("data-between", art === null);
    if (art) name.textContent = KINDS.find((k) => k.art === art)?.name ?? "";
    if (art && soon && art === KINDS[koi].art) choose();
  };
  const showKoi = () => {
    const kind = KINDS[koi];
    small.forEach((b, i) => b.setAttribute("aria-pressed", String(i === koi)));
    soon = false;
    if (water()) return water()?.show(kind.art);
    picture.src = around.art(`${kind.art}.webp`);
    centre(kind.art);
  };
  const pick = (i: number) => {
    if (step !== "koi" || i === koi) return;
    koi = i;
    showKoi();
  };
  /** The one that can be seen, whichever was asked for since. */
  const choose = () => {
    if (step !== "koi") return;
    if (!seen) return void (soon = true);
    koi = KINDS.findIndex((k) => k.art === seen);
    go("letter");
    if (water()) water()?.choose(QUOTES[quote]);
    else letters.put(QUOTES[quote]);
    focus(".send-one");
  };
  const round = (at: number, by: number, all: unknown[]) => (at + by + all.length) % all.length;
  const turn = (by: 1 | -1) => {
    if (step === "koi") {
      koi = round(koi, by, KINDS);
      showKoi();
    } else if (step === "letter") {
      quote = round(quote, by, QUOTES);
      if (water()) water()?.turn(QUOTES[quote]);
      else letters.put(QUOTES[quote]);
    }
  };

  const said = () => {
    go("said");
    found.textContent = fate === "full" ? FULL : FOUND;
  };
  const done = () => {
    go(null);
    around.end();
    focus(".another");
    // The words are only taken away once they can no longer be seen.
    later(1.5, () => step === null && (found.textContent = ""));
  };

  const start = () => {
    if (step) return;
    clearTimeout(timer);
    around.begin();
    if (around.mail.full) {
      go("full");
      found.textContent = FULL;
      focus(".found");
      const moving = water();
      if (moving) {
        moving.onDone = done;
        moving.rest();
      } else timer = later(SAID_FOR + 1.5, done);
      return;
    }
    koi = 0;
    // Each time, the letters begin somewhere else.
    quote = Math.floor(Math.random() * QUOTES.length);
    found.textContent = "";
    go("koi");
    const moving = water();
    if (moving) {
      moving.onSaid = said;
      moving.onDone = done;
      moving.onCentre = centre;
      centre(null);
      moving.begin(KINDS[koi].art);
    }
    showKoi();
    focus(".this-one");
  };
  const nevermind = () => {
    if (step !== "koi" && step !== "letter") return;
    clearTimeout(timer);
    water()?.cancel();
    go(null);
    around.end();
    focus(".another");
  };

  find(".leave-one").addEventListener("click", start, { signal });
  before.addEventListener("click", () => turn(-1), { signal });
  after.addEventListener("click", () => turn(1), { signal });
  find(".never-mind").addEventListener("click", nevermind, { signal });
  find(".this-one").addEventListener("click", choose, { signal });
  find(".send-one").addEventListener("click", () => {
    if (step !== "letter") return;
    go("sending");
    focus(".found");
    fate = null;
    void around.mail.leave(KINDS[koi].art, QUOTES[quote]).then((how) => (fate = how));
    if (water()) return water()?.send();
    timer = later(1.8, () => {
      around.stay(KINDS[koi].art);
      said();
      timer = later(SAID_FOR, done);
    });
  }, { signal });

  // A swipe anywhere on the water: to the left is the next one.
  let from: { id: number; x: number; y: number } | null = null;
  root.addEventListener("pointerdown", (e) => {
    from = e.isPrimary && !(e.target instanceof Element && e.target.closest("button, a")) ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  }, { signal });
  root.addEventListener("pointerup", (e) => {
    if (!from || from.id !== e.pointerId) return;
    const x = e.clientX - from.x;
    if (Math.abs(x) > 36 && Math.abs(x) > 1.4 * Math.abs(e.clientY - from.y)) turn(x < 0 ? 1 : -1);
    from = null;
  }, { signal });
  document.addEventListener("keydown", (e) => {
    if (!step) return;
    if (e.key === "Escape") nevermind();
    else if (e.key === "ArrowRight") turn(1);
    else if (e.key === "ArrowLeft") turn(-1);
    else return;
    e.preventDefault();
  }, { signal });

  return {
    get on() {
      return step !== null;
    },
    /** The kind being chosen or sent just now. */
    get kind() {
      return step === null || step === "said" || step === "full" ? null : KINDS[koi].art;
    },
  };
}

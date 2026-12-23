import type { Leave } from "./leave";
import { KINDS } from "./kinds";
import type { Letters } from "./letters";
import type { Left, Mail } from "./mail";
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
  const showKoi = () => {
    const kind = KINDS[koi];
    name.textContent = kind.name;
    if (!water()) picture.src = around.art(`${kind.art}.webp`);
    water()?.show(kind.art);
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
      moving.onPass = (arrows) => (root.dataset.passing = arrows);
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
  find(".this-one").addEventListener("click", () => {
    if (step !== "koi") return;
    go("letter");
    if (water()) water()?.choose(QUOTES[quote]);
    else letters.put(QUOTES[quote]);
    focus(".send-one");
  }, { signal });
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

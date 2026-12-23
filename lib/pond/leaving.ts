import type { Leave } from "./leave";
import { hurting, LONGEST, plainText, troubleIn } from "./care";
import { COLORS, KINDS, NATURAL, type Koi } from "./kinds";
import { noteSize, type Letters } from "./letters";
import type { Left, Mail, Words } from "./mail";
import { make } from "./page-parts";
import { paintPicture } from "./paint";
import { QUOTES } from "./quotes";
import { type Subject, ANYONE, GENERAL, SUBJECTS, subjectOf } from "./subjects";

/** How long the last words stay when nothing moves, in seconds. */
const SAID_FOR = 6.5;
/** The count shows once this many letters are left. */
const COUNT_FROM = 40;

const FOUND = "someone will find it.";
const FULL = "the pond is full of your kindness today.";
const SORRY = "this one couldn’t go. thank you for writing it.";
const ASK = {
  details: "letters can’t carry links, numbers or ways to find someone. could you say it without?",
  unkind: "a few of these words could hurt someone. could you say it more softly?",
};

/** One question at a time: which koi, its color, who it is for, and its letter. Care: the writer may be hurting. Full: as many as can be left today. */
type Step = "koi" | "color" | "subject" | "letter" | "quote" | "care" | "sending" | "said" | "full";
const BESIDE: Step[] = ["subject", "letter", "quote", "care", "sending"];

type Around = {
  letters: Letters;
  /** The moving pond, when there is one. */
  water: () => Leave | null;
  mail: Mail;
  /** The still pond can only show that the koi is there. */
  stay: (koi: Koi) => void;
  /** This visitor has a koi in the pond now. */
  onLeft: () => void;
  art: (file: string) => string;
  later: (seconds: number, then: () => void) => number;
  /** Clear the page of the open letter, and give it back afterwards. */
  begin: () => void;
  end: () => void;
  byKeys: () => boolean;
  signal: AbortSignal;
};

const arrow = (name: string, d: string) => {
  const button = make("button", `turn ${name}`, { "data-at": "koi color quote" });
  button.innerHTML = `<svg viewBox="0 0 24 48" aria-hidden="true"><path d="${d}" /></svg>`;
  return button;
};

/** The page's side of leaving a koi: its words, buttons, keys and swipes. */
export function leavingOn(root: HTMLElement, around: Around) {
  const { letters, water, later, signal } = around;
  const find = (name: string) => root.querySelector(name) as HTMLElement;
  const found = find(".found");
  const { sheet } = letters;
  let step: Step | null = null;
  let koi = 0;
  let color = 0;
  /** Who it is for; null is anyone at all. */
  let subject: Subject | null = null;
  /** The lines from books they can choose from, and the one on the sheet. */
  let lineup = QUOTES;
  let quote = 0;
  let timer = 0;
  const about = find(".letter .about");
  let above = 0;
  /** The kind in the middle that everyone can see; its name is the one below it. */
  let seen: string | null = null;
  /** "This one" was pressed while the koi was still swimming in: it is chosen as soon as it is there. */
  let soon = false;
  /** What became of the koi just sent; usually known long before the words come. */
  let fate: Left | null = null;

  // Everything this needs on the page. Each says at which steps it is there.
  const picture = make("img", "koi-picture", { alt: "" });
  const plainPicture = new Image();
  const before = arrow("before", "M18 6 7 24l11 18");
  const after = arrow("after", "m6 6 11 18L6 42");
  const name = make("p", "koi-name", { id: "koi-name", "aria-live": "polite", "data-at": "koi color" });
  const thisOne = make("button", "this-one", { "aria-describedby": "koi-name", "data-at": "koi" }, "this one");
  const thisColor = make("button", "this-one this-color", { "aria-describedby": "koi-name", "data-at": "color" }, "this color");
  const small = KINDS.map(({ art, name }, i) =>
    make("button", "", { "aria-label": name, click: () => pick(i) }, make("img", "", { "data-src": around.art(`${art}-small.webp`), alt: "", draggable: "false", decoding: "async" })),
  );
  const row = make("div", "row", { role: "group", "aria-label": "All ten koi", "data-at": "koi" }, ...small);
  const drops = COLORS.map(({ name, rgb }, i) => {
    const drop = make("button", "", { "aria-label": name, click: () => dye(i) }, make("span", "drop"));
    if (rgb) drop.style.setProperty("--drop", `rgb(${rgb.map((v) => Math.round(v * 255)).join(" ")})`);
    else drop.firstElementChild?.append(make("img", "", { alt: "" }));
    return drop;
  });
  const colors = make("div", "row colors", { role: "group", "aria-label": "Colors", "data-at": "color" }, ...drops);
  const whom = make(
    "div", "whom", { role: "group", "aria-labelledby": "for-whom", "data-at": "subject" },
    make("p", "for-whom", { id: "for-whom" }, "for…"),
    make("button", "anyone", { click: () => choose(null) }, ANYONE),
    make("p", "or-whom", {}, "or someone who…"),
    ...SUBJECTS.map((s) => make("button", "", { click: () => choose(s.id) }, s.name)),
  );
  const paper = make("textarea", "write", { "aria-label": "Your letter", placeholder: "write something kind", maxlength: String(LONGEST), rows: "1", autocomplete: "off", "data-1p-ignore": true });
  const count = make("p", "count", { "aria-live": "polite", "data-at": "letter" });
  const kindly = make("p", "privacy", { "data-at": "letter" });
  const PRIVACY = "please don’t include names or private details. letters are read before they’re shared.";
  const sendNote = make("button", "send-one send-note", { "data-at": "letter" }, "send it");
  const sendOne = make("button", "send-one", { "data-at": "quote" }, "send this one");
  const instead = make("button", "instead", { "data-at": "letter" }, "use a line from a book instead");
  const ownWords = make("button", "instead", { "data-at": "quote" }, "write your own instead");
  const care = make(
    "div", "care", { role: "group", "aria-label": "Someone to talk to", "data-at": "care" },
    make("p", "", { role: "alert", tabindex: "-1" }, "this sounds really heavy. you don’t have to carry it alone, and someone kind is there to listen right now."),
    make("a", "", { href: "https://findahelpline.com", target: "_blank", rel: "noopener noreferrer" }, "find someone to talk to"),
    make("button", "", { click: () => write() }, "back to my letter"),
  );
  const never = make("button", "never-mind", { "data-at": "koi color subject letter quote care" }, "never mind");
  const all = [picture, before, name, after, thisOne, thisColor, row, colors, whom, count, kindly, sendNote, sendOne, instead, ownWords, care, never];
  find(".leaving").replaceChildren(...all);
  sheet.insertBefore(paper, find(".letter blockquote").nextSibling);
  signal.addEventListener("abort", () => paper.remove());

  const focus = (to: HTMLElement) => around.byKeys() && to.focus({ preventScroll: true });
  const go = (next: Step | null) => {
    step = next;
    // The ten small pictures are only fetched for someone who is leaving one.
    row.querySelectorAll<HTMLImageElement>("img[data-src]").forEach((img) => {
      img.src = img.dataset.src as string;
      delete img.dataset.src;
    });
    if (next) root.dataset.leave = next;
    else delete root.dataset.leave;
    root.toggleAttribute("data-beside", next !== null && BESIDE.includes(next));
    const what = next === "quote" ? "letter" : next === "color" ? "color" : "koi";
    before.ariaLabel = `the ${what} before`;
    after.ariaLabel = `the next ${what}`;
  };
  const art = () => KINDS[koi].art;

  /** This koi is in the middle now, or none is just yet. */
  const centre = (art: string | null) => {
    seen = art;
    root.toggleAttribute("data-between", art === null);
    if (art) name.textContent = KINDS.find((k) => k.art === art)?.name ?? "";
    if (art && soon && art === KINDS[koi].art) paint();
  };
  const still = () => {
    if (water()) return;
    const [kind, shade] = [art(), COLORS[color].id];
    const draw = () => kind === art() && shade === COLORS[color].id && (picture.src = shade === NATURAL ? plainPicture.src : paintPicture(plainPicture, kind, shade));
    const file = new URL(around.art(`${kind}.webp`), location.href).href;
    if (plainPicture.src === file && plainPicture.complete) return void draw();
    plainPicture.onload = draw;
    plainPicture.src = file;
  };
  const showKoi = () => {
    small.forEach((b, i) => b.setAttribute("aria-pressed", String(i === koi)));
    soon = false;
    color = 0;
    if (water()) return water()?.show(art());
    still();
    centre(art());
  };
  const pick = (i: number) => {
    if (step !== "koi" || i === koi) return;
    koi = i;
    showKoi();
  };

  /** This one. The one that can be seen, whichever was asked for since. Next, its color. */
  const paint = () => {
    if (step !== "koi") return;
    if (!seen) return void (soon = true);
    koi = KINDS.findIndex((k) => k.art === seen);
    (drops[0].querySelector("img") as HTMLImageElement).src = around.art(`${art()}-small.webp`);
    go("color");
    dye(0);
    focus(thisColor);
  };
  const dye = (i: number) => {
    if (step !== "color") return;
    color = i;
    drops.forEach((b, n) => b.setAttribute("aria-pressed", String(n === i)));
    name.textContent = COLORS[i].name;
    water()?.dye(COLORS[i].id);
    still();
  };

  /** Who is it for? */
  const ask = () => {
    if (step !== "color") return;
    go("subject");
    water()?.aside();
    focus(whom.querySelector("button") as HTMLElement);
  };
  const choose = (id: string | null) => {
    if (step !== "subject") return;
    subject = subjectOf(id);
    // Lines that suit this subject come first. For anyone at all, only the ones that suit anyone.
    const { quotes } = subject ?? { quotes: GENERAL };
    lineup = subject ? QUOTES : QUOTES.filter((q) => GENERAL.includes(q.id));
    quote = lineup.findIndex((q) => q.id === quotes[Math.floor(Math.random() * quotes.length)]);
    sheet.style.setProperty("--fit", "0.8");
    water()?.open(blank());
    write();
  };

  /** The blank sheet, or what has been written on it so far. */
  const write = () => {
    const from = step;
    go("letter");
    if (from !== "subject") water()?.turn(blank());
    if (!water()) letters.put(blank());
    say(null);
    grow();
    // On a phone the keyboard waits until the paper is touched.
    if (matchMedia("(hover: hover)").matches) later(from === "subject" && water() ? 1 : 0.1, () => step === "letter" && paper.focus({ preventScroll: true }));
  };
  const grow = () => {
    sheet.style.setProperty("--fit", "0.8");
    for (let size = noteSize(paper.value); size > 0.34; size -= 0.05) {
      sheet.style.setProperty("--text", size.toFixed(2));
      paper.style.height = "0";
      paper.style.height = `${paper.scrollHeight}px`;
      if (paper.scrollHeight < 0.64 * sheet.offsetHeight) break;
    }
    // The line above it moves as the letter grows.
    if (about.offsetTop !== above) water()?.move();
    above = about.offsetTop;
    const left = LONGEST - paper.value.length;
    count.textContent = left <= COUNT_FROM ? `${left} left` : "";
    sendNote.setAttribute("aria-disabled", String(!paper.value.trim()));
  };
  const say = (trouble: "details" | "unkind" | null) => {
    kindly.textContent = trouble ? ASK[trouble] : PRIVACY;
    kindly.toggleAttribute("data-asks", !!trouble);
    if (trouble) kindly.setAttribute("role", "alert");
    else kindly.removeAttribute("role");
  };
  const lines = () => {
    if (step !== "letter") return;
    go("quote");
    paper.blur();
    turn(0);
    focus(sendOne);
  };
  /** Only who it is for; the rest is theirs to write. */
  const blank = (): Words => ({ note: "", subject: subject?.id ?? null });
  const line = (): Words => ({ quote: lineup[quote], subject: subject?.id ?? null });

  const round = (at: number, by: number, all: unknown[]) => (at + by + all.length) % all.length;
  const turn = (by: 1 | -1 | 0) => {
    if (step === "koi") {
      koi = round(koi, by, KINDS);
      showKoi();
    } else if (step === "color") dye(round(color, by, COLORS));
    else if (step === "quote") {
      quote = round(quote, by, lineup);
      if (water()) water()?.turn(line());
      else letters.put(line());
    }
  };

  const said = () => {
    go("said");
    found.textContent = fate === "full" ? FULL : fate === "no" ? SORRY : FOUND;
    if (fate !== "full" && fate !== "no") around.onLeft();
  };
  const done = () => {
    go(null);
    around.end();
    focus(find(".leave-one"));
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
      focus(found);
      const moving = water();
      if (moving) {
        moving.onDone = done;
        moving.rest();
      } else timer = later(SAID_FOR + 1.5, done);
      return;
    }
    koi = color = 0;
    paper.value = "";
    found.textContent = "";
    go("koi");
    const moving = water();
    if (moving) {
      moving.onSaid = said;
      moving.onDone = done;
      moving.onCentre = centre;
      centre(null);
      moving.begin(art());
    }
    showKoi();
    focus(thisOne);
  };
  const nevermind = () => {
    if (step === null || ["sending", "said", "full"].includes(step)) return;
    clearTimeout(timer);
    paper.blur();
    paper.value = "";
    water()?.cancel();
    go(null);
    around.end();
    focus(find(".leave-one"));
  };

  /** A note is read here first, and again before it is kept. */
  const check = () => {
    if (step !== "letter") return;
    const note = plainText(paper.value);
    if (!note) return paper.focus();
    if (hurting(note)) {
      paper.blur();
      if (water()) water()?.turn(null);
      else letters.put(null);
      go("care");
      return (care.firstElementChild as HTMLElement).focus({ preventScroll: true });
    }
    const trouble = troubleIn(note);
    if (trouble === "details" || trouble === "unkind") return say(trouble);
    send({ note, subject: subject?.id ?? null });
  };
  const send = (words: Words) => {
    paper.blur();
    go("sending");
    focus(found);
    if (words.note) {
      // The same words in the same place, now as ink on the sheet.
      const typed = root.hasAttribute("data-keys");
      root.removeAttribute("data-keys");
      letters.put(words);
      water()?.written(!typed);
    }
    paper.value = "";
    fate = null;
    const left = { art: art(), color: COLORS[color].id };
    void around.mail.leave(left, words).then((how) => (fate = how));
    if (water()) return water()?.send();
    timer = later(1.8, () => {
      around.stay(left);
      said();
      timer = later(SAID_FOR, done);
    });
  };

  const press = (button: HTMLElement, then: () => void) => button.addEventListener("click", then, { signal });
  press(before, () => turn(-1));
  press(after, () => turn(1));
  press(never, nevermind);
  press(thisOne, paint);
  press(thisColor, ask);
  press(instead, lines);
  press(ownWords, write);
  press(sendNote, check);
  press(sendOne, () => step === "quote" && send(line()));
  press(sheet, () => step === "letter" && paper.focus({ preventScroll: true }));
  paper.addEventListener("input", () => {
    grow();
    say(null);
  }, { signal });

  // A swipe anywhere on the water: to the left is the next one.
  let from: { id: number; x: number; y: number } | null = null;
  root.addEventListener("pointerdown", (e) => {
    from = step && e.isPrimary && !(e.target instanceof Element && e.target.closest("button, a, textarea, .letter")) ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  }, { signal });
  root.addEventListener("pointerup", (e) => {
    if (!from || from.id !== e.pointerId) return;
    const x = e.clientX - from.x;
    if (Math.abs(x) > 36 && Math.abs(x) > 1.4 * Math.abs(e.clientY - from.y)) turn(x < 0 ? 1 : -1);
    from = null;
  }, { signal });
  document.addEventListener("keydown", (e) => {
    if (!step) return;
    // While writing, every key belongs to the letter; Escape only lets go of it.
    if (e.target === paper) return void (e.key === "Escape" && paper.blur());
    if (e.key === "Escape") nevermind();
    else if (e.key === "ArrowRight") turn(1);
    else if (e.key === "ArrowLeft") turn(-1);
    else return;
    e.preventDefault();
  }, { signal });

  return {
    start,
    get on() {
      return step !== null;
    },
    /** The kind being chosen or sent just now. */
    get kind() {
      return step === null || step === "said" || step === "full" ? null : art();
    },
    /** The sheet has moved, or changed its size. */
    moved() {
      if (step !== "letter") return;
      grow();
      water()?.move();
    },
    writing: () => step === "letter" && document.activeElement === paper,
  };
}

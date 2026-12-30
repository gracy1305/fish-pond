import { EMAIL, LINKEDIN } from "../socials";
import { askedOn } from "./asked";
import { hurting, LONGEST_QUESTION, plainText, troubleIn } from "./care";
import { askAgain, caring } from "./caring";
import type { Mail } from "./mail";
import { make } from "./page-parts";

/** The count shows once this many letters are left. */
const COUNT_FROM = 40;
const PRIVATE = "only gracy sees this, unless she answers it here.";
const SAID = {
  sent: "gracy will read this. if she answers, you’ll find it here.",
  full: "that’s all for today. there is always tomorrow.",
  later: "this couldn’t go just now. your words are still here, so please try again in a moment.",
  no: "this one couldn’t go. thank you for writing it.",
  here: "this is only a preview, so your question wasn’t sent.",
};
const ASK = askAgain("questions");

type View = "about" | "notes" | "ask" | "care" | "said";
const NAMES: Record<Exclude<View, "notes">, string> = { about: "About gracy", ask: "Ask gracy something", care: "Someone to talk to", said: "Your question" };
type Around = { art: (file: string) => string; mail: Mail; opened: (open: boolean) => void; byKeys: () => boolean; signal: AbortSignal };

/** Only a real web address. An empty one, or anything that is not a link, is left out. */
export const linkIn = (link: string) => (/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s[\]<>"]*)?$/i.test(link.trim()) ? link.trim() : "");
/** An email address put together from its two halves, or nothing if it would not be one. */
export const addressIn = ({ name, at }: { name: string; at: string }) => {
  const whole = [name.trim(), at.trim()].join("@");
  return /^[^\s@<>[\]"?&]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(whole) ? whole : "";
};

/** About gracy: a small sheet with why there is a pond and where else she is, the questions she has answered, and a blank sheet for a new one. */
export function aboutOn(root: HTMLElement, opener: HTMLElement, around: Around) {
  const { mail, signal } = around;
  let view: View | null = null;

  const why = make("p", "why", { id: "about-title", tabindex: "-1" }, "i made this pond because a kind word from a stranger can change a whole day.");
  const askMe = make("button", "ask-me", { click: () => show("notes") }, "ask me anything");
  const links = make("p", "socials");
  const copied = make("span", "copied", { role: "status" });
  /** The address is only on the page while the sheet is open. */
  const meet = (here: boolean) => {
    const [linkedin, email] = here ? [linkIn(LINKEDIN), addressIn(EMAIL)] : ["", ""];
    copied.textContent = "";
    links.hidden = !linkedin && !email;
    links.replaceChildren(
      ...(linkedin ? [make("a", "", { href: linkedin, target: "_blank", rel: "noopener noreferrer" }, "linkedin")] : []),
      ...(email ? [make("a", "", { href: `mailto:${email}` }, "email me"), make("span", "copy", {}, make("button", "", { click: () => void copy(email) }, "copy address"), copied)] : []),
    );
  };
  const copy = async (email: string) => {
    // Where it may not be copied, it can at least be read and chosen by hand.
    const done = await navigator.clipboard.writeText(email).then(() => "copied", () => email).catch(() => email);
    if (view === "about") copied.textContent = done;
  };

  const words = make("textarea", "ask-words", { "aria-label": "Your question", "aria-describedby": "ask-from ask-private", placeholder: "your question", maxlength: String(LONGEST_QUESTION), autocomplete: "off", "data-1p-ignore": true });
  const count = make("span", "count-left", { "aria-live": "polite" });
  const kindly = make("p", "private", { id: "ask-private" }, PRIVATE);
  const send = make("button", "send-question", { click: () => void go() }, "send it");
  const care = caring({}, "back to my question", () => show("ask"));
  const said = make("p", "said", { role: "status", tabindex: "-1" });
  const from = make("p", "letterhead", { id: "ask-from" }, make("span", "", {}, "to: gracy"), " ", make("span", "", {}, "from: anonymous"));

  const notes = askedOn({ art: around.art, mail, ask: () => show("ask"), close: () => close(), signal });

  const views = {
    about: make("div", "view", {}, why, askMe, links),
    ask: make("div", "view", {}, from, words, kindly, make("div", "send-row", {}, send, count)),
    care: make("div", "view", {}, care),
    said: make("div", "view", {}, said),
  };
  const fold = make("button", "fold", { click: () => back() });
  const sheet = make("div", "small-sheet", { role: "dialog", "aria-modal": "true", "aria-label": "About gracy" }, ...Object.values(views), fold);
  const back = () => (view === "about" ? close() : show("notes"));
  const veil: HTMLElement = make("div", "unfolded", { click: (e) => e.target === veil && back() }, notes.box, sheet);
  veil.inert = true;
  const pondWords = root.querySelector(".words") as HTMLElement;
  root.insertBefore(veil, pondWords.nextSibling);
  signal.addEventListener("abort", () => veil.remove());

  const first: Record<View, HTMLElement> = { about: why, ask: words, care: care.firstElementChild as HTMLElement, said, notes: notes.title };
  const show = (next: View) => {
    const last = view;
    view = next;
    veil.dataset.view = next;
    // The pond makes room for the links under the questions, too.
    root.dataset.paper = next === "notes" ? "notes" : "about";
    notes.box.hidden = next !== "notes";
    sheet.hidden = next === "notes";
    if (next !== "notes") {
      sheet.setAttribute("aria-label", NAMES[next]);
      fold.textContent = next === "about" ? "back to the pond" : "back to the questions";
    }
    for (const [name, box] of Object.entries(views)) box.hidden = name !== next;
    if (next === "ask") write();
    if (next === "notes") {
      // Coming back from the blank sheet, everything is where it was.
      if (last !== "about") return notes.askMe.focus({ preventScroll: true });
      notes.begin();
    }
    (next === "about" && last === "notes" && around.byKeys() ? askMe : first[next]).focus({ preventScroll: true });
  };
  const write = () => {
    const left = LONGEST_QUESTION - words.value.length;
    count.textContent = left <= COUNT_FROM ? `${left} left` : "";
    send.setAttribute("aria-disabled", String(!words.value.trim()));
  };
  const say = (text: string, asks: boolean) => {
    kindly.textContent = text;
    kindly.toggleAttribute("data-asks", asks);
    if (asks) kindly.setAttribute("role", "alert");
    else kindly.removeAttribute("role");
  };
  words.addEventListener("input", () => {
    write();
    say(PRIVATE, false);
  }, { signal });

  let sending = false;
  const go = async () => {
    if (sending) return;
    const question = plainText(words.value);
    if (!question) return words.focus();
    // The same care as with letters: whoever may be hurting comes first.
    if (hurting(question)) return show("care");
    const trouble = troubleIn(question);
    if (trouble === "details" || trouble === "unkind") return say(ASK[trouble], true);
    sending = true;
    const how = await mail.question(question);
    sending = false;
    if (view !== "ask") return;
    if (how === "later") return say(SAID.later, true);
    if (how === "sent") words.value = "";
    said.textContent = SAID[how];
    show("said");
  };

  const open = () => {
    if (view || root.dataset.leave || root.dataset.play || root.dataset.paper) return;
    root.dataset.paper = "about";
    veil.toggleAttribute("data-open", true);
    pondWords.inert = true;
    veil.inert = false;
    around.opened(true);
    meet(true);
    show("about");
  };
  const close = () => {
    if (!view) return;
    view = null;
    delete root.dataset.paper;
    veil.toggleAttribute("data-open", false);
    pondWords.inert = false;
    veil.inert = true;
    around.opened(false);
    meet(false);
    say(PRIVATE, false);
    if (around.byKeys()) opener.focus({ preventScroll: true });
  };
  opener.addEventListener("click", open, { signal });
  document.addEventListener("keydown", (e) => {
    if (!view || e.key !== "Escape") return;
    e.stopImmediatePropagation();
    // One step at a time.
    if (view === "about") close();
    else show(view === "care" ? "ask" : view === "notes" ? "about" : "notes");
  }, { signal });

  return {
    get open() {
      return view !== null;
    },
  };
}

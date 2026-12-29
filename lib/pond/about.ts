import { SOCIALS } from "../socials";
import { hurting, LONGEST_QUESTION, plainText, troubleIn } from "./care";
import { askAgain, caring } from "./caring";
import type { Mail } from "./mail";
import { make } from "./page-parts";

/** The count shows once this many letters are left. */
const COUNT_FROM = 40;
const PRIVATE = "only gracy sees this, unless she answers it here.";
const SAID = {
  sent: "thank you. gracy will read it.",
  full: "that’s all for today. there is always tomorrow.",
  later: "this couldn’t go just now. your words are still here, so please try again in a moment.",
  no: "this one couldn’t go. thank you for writing it.",
  here: "this is only a preview, so your question wasn’t sent.",
};
const ASK = askAgain("questions");

type View = "about" | "ask" | "care" | "said" | "answered";
type Around = { mail: Mail; opened: (open: boolean) => void; byKeys: () => boolean; signal: AbortSignal };

/** Only real addresses: an empty one, or anything that is not a link, is left out. */
export const linksIn = (list: { name: string; link: string }[]) =>
  list.flatMap(({ name, link }) => {
    const at = link.trim();
    return /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s[\]<>"]*)?$/i.test(at) ? [{ name, link: at }] : [];
  });

/** A small sheet about gracy: why there is a pond, a question for her, and where else she is. */
export function aboutOn(root: HTMLElement, opener: HTMLElement, around: Around) {
  const { mail, signal } = around;
  let view: View | null = null;

  const why = make("p", "why", { id: "about-title", tabindex: "-1" }, "i made this pond because a kind word from a stranger can change a whole day.");
  const askMe = make("button", "ask-me", { click: () => show("ask") }, "ask me anything");
  const toAnswers = make("button", "to-answers", { click: () => show("answered"), hidden: true }, "questions i’ve answered");
  const links = linksIn(SOCIALS).map(({ name, link }) => make("a", "", { href: link, target: "_blank", rel: "noopener noreferrer" }, name));
  const socials = make("p", "socials", { hidden: !links.length }, ...links);

  const words = make("textarea", "ask-words", { "aria-label": "Your question", "aria-describedby": "ask-private", placeholder: "ask me anything", maxlength: String(LONGEST_QUESTION), autocomplete: "off", "data-1p-ignore": true });
  const count = make("span", "count-left", { "aria-live": "polite" });
  const kindly = make("p", "private", { id: "ask-private" }, PRIVATE);
  const send = make("button", "send-question", { click: () => void go() }, "send it");
  const care = caring({}, "back to my question", () => show("ask"));
  const said = make("p", "said", { role: "status", tabindex: "-1" });
  const list = make("dl", "answers", { tabindex: "0", "aria-labelledby": "answers-title" });
  const title = make("h2", "", { id: "answers-title", tabindex: "-1" }, "questions i’ve answered");

  const views: Record<View, HTMLElement> = {
    about: make("div", "view", {}, why, askMe, toAnswers, socials),
    ask: make("div", "view", {}, words, kindly, make("div", "send-row", {}, send, count)),
    care: make("div", "view", {}, care),
    said: make("div", "view", {}, said),
    answered: make("div", "view", {}, title, list),
  };
  const fold = make("button", "fold", { click: () => close() }, "back to the pond");
  const sheet = make("div", "small-sheet", { role: "dialog", "aria-modal": "true", "aria-label": "About gracy" }, ...Object.values(views), fold);
  const veil: HTMLElement = make("div", "unfolded", { click: (e) => e.target === veil && close() }, sheet);
  veil.inert = true;
  const pondWords = root.querySelector(".words") as HTMLElement;
  root.insertBefore(veil, pondWords.nextSibling);
  signal.addEventListener("abort", () => veil.remove());

  const first: Record<View, HTMLElement> = { about: why, ask: words, care: care.firstElementChild as HTMLElement, said, answered: title };
  const show = (next: View) => {
    view = next;
    sheet.dataset.view = next;
    for (const [name, box] of Object.entries(views)) box.hidden = name !== next;
    if (next === "ask") write();
    first[next].focus({ preventScroll: true });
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
    show("about");
    // Only what gracy has answered and chosen to show ever comes here.
    void mail.answered().then((all) => {
      list.replaceChildren(...all.map(({ question, answer }) => make("div", "", {}, make("dt", "", {}, question), make("dd", "", {}, answer))));
      toAnswers.hidden = !all.length;
    });
  };
  const close = () => {
    if (!view) return;
    view = null;
    delete root.dataset.paper;
    veil.toggleAttribute("data-open", false);
    pondWords.inert = false;
    veil.inert = true;
    around.opened(false);
    say(PRIVATE, false);
    if (around.byKeys()) opener.focus({ preventScroll: true });
  };
  opener.addEventListener("click", open, { signal });
  document.addEventListener("keydown", (e) => {
    if (!view || e.key !== "Escape") return;
    e.stopImmediatePropagation();
    // One step at a time.
    if (view === "about" || view === "said") close();
    else show(view === "care" ? "ask" : "about");
  }, { signal });

  return {
    get open() {
      return view !== null;
    },
  };
}

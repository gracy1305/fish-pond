import type { Mail } from "./mail";
import { make } from "./page-parts";
import { readerOn } from "./reader";
import { SUBJECTS } from "./subjects";

type Around = {
  art: (file: string) => string;
  mail: Mail;
  opened: (open: boolean) => void;
  /** Leave a letter for the next person. */
  leave: () => void;
  byKeys: () => boolean;
  signal: AbortSignal;
};

/** The tall lined sheet behind "read letters": letters by subject. */
export function paperOn(root: HTMLElement, opener: HTMLElement, around: Around) {
  const { signal, mail } = around;
  let open = false;
  /** The line whose letters are being read. */
  let line: HTMLElement | null = null;

  const counts = SUBJECTS.map(() => make("span", "many"));
  const subjects = SUBJECTS.map((s, i) => make("li", "", {}, make("button", "", { click: (e) => read(s.id, e.currentTarget as HTMLElement) }, make("span", "", {}, s.name), counts[i])));
  const fold = make("button", "fold", { click: () => close() }, "back to the pond");
  const title = make("h2", "", { id: "letters-title", tabindex: "-1" }, "letters for someone who…");
  const sheet = make("div", "lined", { role: "dialog", "aria-modal": "true", "aria-labelledby": "letters-title" }, make("div", "page", {}, title, make("ul", "", { role: "list" }, ...subjects)), fold);
  const reader = readerOn({ mail, byKeys: around.byKeys, back: () => list(), leave: () => choose(around.leave), signal });
  const veil: HTMLElement = make("div", "unfolded", { click: (e) => e.target === veil && !line && close() }, sheet, reader.box);
  veil.inert = true;
  const words = root.querySelector(".words") as HTMLElement;
  root.insertBefore(veil, words.nextSibling);
  signal.addEventListener("abort", () => veil.remove());

  /** Only approved letters are counted. The visitor's own is there for them whether it is or not. */
  const count = () =>
    SUBJECTS.forEach(({ id }, i) => {
      const n = mail.letters[id] ?? 0;
      const own = mail.ownAbout(id).length > 0;
      counts[i].textContent = [own ? "yours" : "", n ? `${n} ${n === 1 ? "letter" : "letters"}` : ""].filter(Boolean).join(" + ");
    });
  const read = (subject: string, from: HTMLElement) => {
    line = from;
    root.dataset.paper = "reading";
    sheet.inert = true;
    reader.open(subject);
  };
  /** Back to the list, where they were. */
  const list = () => {
    reader.close();
    root.dataset.paper = "list";
    sheet.inert = false;
    count();
    if (around.byKeys()) line?.focus({ preventScroll: true });
    line = null;
  };
  const unfold = () => {
    if (open || root.dataset.leave || root.dataset.play || root.dataset.paper) return;
    open = true;
    count();
    // Only fetched once somebody unfolds it.
    sheet.style.setProperty("--lined", `url("${new URL(around.art("paper-lined.webp"), location.href)}")`);
    root.dataset.paper = "list";
    veil.toggleAttribute("data-open", true);
    sheet.inert = false;
    words.inert = true;
    veil.inert = false;
    around.opened(true);
    title.focus({ preventScroll: true });
  };
  const close = (back = true) => {
    if (!open) return;
    open = false;
    if (line) reader.close();
    line = null;
    delete root.dataset.paper;
    veil.toggleAttribute("data-open", false);
    words.inert = false;
    veil.inert = true;
    around.opened(false);
    if (back) opener.focus({ preventScroll: true });
  };
  const choose = (then: () => void) => {
    close(false);
    then();
  };

  opener.addEventListener("click", unfold, { signal });
  window.addEventListener("resize", () => line && reader.fit(), { signal });
  document.addEventListener("keydown", (e) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.stopImmediatePropagation();
      return line ? list() : close();
    }
    if (line) {
      if (e.key === "ArrowRight") reader.turn(1);
      else if (e.key === "ArrowLeft") reader.turn(-1);
      return;
    }
  }, { signal });

  return {
    get open() {
      return open;
    },
    close,
  };
}

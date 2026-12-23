import type { Mail } from "./mail";
import { make } from "./page-parts";
import { readerOn } from "./reader";
import { SUBJECTS } from "./subjects";
import { THINGS, type Thing } from "./things";

type Around = {
  art: (file: string) => string;
  mail: Mail;
  opened: (open: boolean) => void;
  /** Leave a letter for the next person. */
  leave: () => void;
  play: (thing: Thing) => void;
  /** Whether the pond can move, which the little things need. */
  moves: () => boolean;
  byKeys: () => boolean;
  signal: AbortSignal;
};

type Tab = "letters" | "things";

/** The tall lined sheet behind "read letters": letters by subject, and little things to do. */
export function paperOn(root: HTMLElement, opener: HTMLElement, around: Around) {
  const { signal, mail } = around;
  let open = false;
  /** The line whose letters are being read. */
  let line: HTMLElement | null = null;

  const tab = (id: Tab, name: string) => make("button", "tab", { role: "tab", id: `tab-${id}`, "aria-controls": `page-${id}`, click: () => show(id) }, name);
  const tabs = { letters: tab("letters", "letters"), things: tab("things", "little things to do") };
  const counts = SUBJECTS.map(() => make("span", "many"));
  const subjects = SUBJECTS.map((s, i) => make("li", "", {}, make("button", "", { click: (e) => read(s.id, e.currentTarget as HTMLElement) }, make("span", "", {}, s.name), counts[i])));
  const things = THINGS.map(({ id, name, art }) =>
    make(
      "li", "", {},
      make("button", "", { click: () => choose(() => around.play(id)) }, make("img", art === "cloud" ? "cloud" : id, { src: art === "cloud" ? CLOUD : around.art(`${art}.webp`), loading: "lazy", alt: "", draggable: "false" }), make("span", "", {}, name)),
    ),
  );
  const sorry = make("p", "sorry", { hidden: true }, "these need moving water, and this device can’t show it right now.");
  const pages = {
    letters: make("div", "page", { role: "tabpanel", id: "page-letters", "aria-labelledby": "tab-letters" }, make("h2", "", {}, "letters for someone who…"), make("ul", "", { role: "list" }, ...subjects)),
    things: make("div", "page", { role: "tabpanel", id: "page-things", "aria-labelledby": "tab-things" }, sorry, make("ul", "", { role: "list" }, ...things)),
  };
  const fold = make("button", "fold", { click: () => close() }, "back to the pond");
  const sheet = make("div", "lined", { role: "dialog", "aria-modal": "true", "aria-label": "Letters and little things to do" }, make("div", "tabs", { role: "tablist" }, tabs.letters, tabs.things), pages.letters, pages.things, fold);
  const reader = readerOn({ mail, byKeys: around.byKeys, back: () => list(), leave: () => choose(around.leave), signal });
  const veil: HTMLElement = make("div", "unfolded", { click: (e) => e.target === veil && !line && close() }, sheet, reader.box);
  veil.inert = true;
  const words = root.querySelector(".words") as HTMLElement;
  root.insertBefore(veil, words.nextSibling);
  signal.addEventListener("abort", () => veil.remove());

  const show = (id: Tab) => {
    for (const t of ["letters", "things"] as const) {
      tabs[t].setAttribute("aria-selected", String(t === id));
      tabs[t].tabIndex = t === id ? 0 : -1;
      pages[t].hidden = t !== id;
    }
  };
  show("letters");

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
    if (open || root.dataset.leave || root.dataset.play) return;
    open = true;
    count();
    const still = !around.moves();
    sorry.hidden = !still;
    things.forEach((li) => ((li.firstElementChild as HTMLButtonElement).disabled = still));
    // Only fetched once somebody unfolds it.
    sheet.style.setProperty("--lined", `url("${new URL(around.art("paper-lined.webp"), location.href)}")`);
    root.dataset.paper = "list";
    sheet.inert = false;
    words.inert = true;
    veil.inert = false;
    around.opened(true);
    (tabs.letters.tabIndex === 0 ? tabs.letters : tabs.things).focus({ preventScroll: true });
  };
  const close = (back = true) => {
    if (!open) return;
    open = false;
    if (line) reader.close();
    line = null;
    delete root.dataset.paper;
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
    if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && e.target instanceof HTMLElement && e.target.role === "tab") {
      const next = tabs.letters.tabIndex === 0 ? "things" : "letters";
      show(next);
      tabs[next].focus({ preventScroll: true });
    }
  }, { signal });

  return {
    get open() {
      return open;
    },
    close,
  };
}

/** A small cloud in ink, for the one thing that has no picture. */
const CLOUD = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><filter id="b"><feGaussianBlur stdDeviation="1.6"/></filter></defs><g fill="#3f6a70" fill-opacity=".62" filter="url(#b)"><circle cx="21" cy="30" r="10"/><circle cx="34" cy="24" r="13"/><circle cx="46" cy="32" r="9"/><rect x="13" y="29" width="41" height="12" rx="6"/></g><g stroke="#3f6a70" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"><path d="M23 46l-2 6M34 47l-2 7M45 46l-2 6"/></g></svg>')}`;

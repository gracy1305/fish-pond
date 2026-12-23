import type { Place } from "./corner";
import { make } from "./page-parts";
import { SUBJECTS } from "./subjects";
import { THINGS, type Thing } from "./things";

type Around = {
  art: (file: string) => string;
  /** How many letters people have left for each subject. */
  letters: () => Record<string, number>;
  /** It is being looked at, or unfolded. */
  notice: (noticed: boolean) => void;
  opened: (open: boolean) => void;
  /** Bring a letter about this. */
  bring: (subject: string) => void;
  play: (thing: Thing) => void;
  /** Whether the pond can move, which the little things need. */
  moves: () => boolean;
  signal: AbortSignal;
};

type Tab = "letters" | "things";

/** The small folded paper in the corner, and the tall lined sheet it unfolds into. */
export function paperOn(root: HTMLElement, around: Around) {
  const { signal } = around;
  let open = false;

  const corner = make(
    "button", "corner", { "aria-label": "Unfold the paper: letters, and little things to do", "aria-expanded": "false" },
    make("img", "", { src: around.art("paper-folded.webp"), alt: "", draggable: "false" }),
  );
  const tab = (id: Tab, name: string) => make("button", "tab", { role: "tab", id: `tab-${id}`, "aria-controls": `page-${id}`, click: () => show(id) }, name);
  const tabs = { letters: tab("letters", "letters"), things: tab("things", "little things to do") };
  const counts = SUBJECTS.map(() => make("span", "many"));
  const subjects = SUBJECTS.map((s, i) => make("li", "", {}, make("button", "", { click: () => choose(() => around.bring(s.id)) }, make("span", "", {}, s.name), counts[i])));
  const things = THINGS.map(({ id, name, art }) =>
    make(
      "li", "", {},
      make("button", "", { click: () => choose(() => around.play(id)) }, make("img", art === "cloud" ? "cloud" : "", { src: art === "cloud" ? CLOUD : around.art(`${art}.webp`), loading: "lazy", alt: "", draggable: "false" }), make("span", "", {}, name)),
    ),
  );
  const sorry = make("p", "sorry", { hidden: true }, "these need moving water, and this device can’t show it right now.");
  const pages = {
    letters: make("div", "page", { role: "tabpanel", id: "page-letters", "aria-labelledby": "tab-letters" }, make("h2", "", {}, "letters for someone who…"), make("ul", "", { role: "list" }, ...subjects)),
    things: make("div", "page", { role: "tabpanel", id: "page-things", "aria-labelledby": "tab-things" }, sorry, make("ul", "", { role: "list" }, ...things)),
  };
  const fold = make("button", "fold", { click: () => close() }, "fold the paper");
  const sheet = make("div", "lined", { role: "dialog", "aria-modal": "true", "aria-label": "Letters and little things to do" }, make("div", "tabs", { role: "tablist" }, tabs.letters, tabs.things), pages.letters, pages.things, fold);
  const veil: HTMLElement = make("div", "unfolded", { click: (e) => e.target === veil && close() }, sheet);
  veil.inert = true;
  const words = root.querySelector(".words") as HTMLElement;
  words.append(corner);
  root.insertBefore(veil, words.nextSibling);
  signal.addEventListener("abort", () => [corner, veil].forEach((e) => e.remove()));

  const show = (id: Tab) => {
    for (const t of ["letters", "things"] as const) {
      tabs[t].setAttribute("aria-selected", String(t === id));
      tabs[t].tabIndex = t === id ? 0 : -1;
      pages[t].hidden = t !== id;
    }
  };
  show("letters");

  const count = () => {
    const letters = around.letters();
    SUBJECTS.forEach(({ id }, i) => {
      const n = letters[id] ?? 0;
      counts[i].textContent = n > 0 ? `${n} ${n === 1 ? "letter" : "letters"}` : "";
    });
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
    root.dataset.paper = "";
    words.inert = true;
    veil.inert = false;
    corner.setAttribute("aria-expanded", "true");
    around.opened(true);
    (tabs.letters.tabIndex === 0 ? tabs.letters : tabs.things).focus({ preventScroll: true });
  };
  const close = (back = true) => {
    if (!open) return;
    open = false;
    delete root.dataset.paper;
    words.inert = false;
    veil.inert = true;
    corner.setAttribute("aria-expanded", "false");
    around.opened(false);
    if (back) corner.focus({ preventScroll: true });
    around.notice(false);
  };
  const choose = (then: () => void) => {
    close(false);
    then();
  };

  corner.addEventListener("click", unfold, { signal });
  for (const e of ["pointerenter", "focus"]) corner.addEventListener(e, () => around.notice(true), { signal });
  for (const e of ["pointerleave", "blur"]) corner.addEventListener(e, () => around.notice(false), { signal });
  document.addEventListener("keydown", (e) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.stopImmediatePropagation();
      return close();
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
    count,
    /** The pond draws the folded paper itself, here. */
    place({ x, y, wide }: Place) {
      corner.dataset.drawn = "";
      corner.style.setProperty("--x", `${(x * 100).toFixed(2)}%`);
      corner.style.setProperty("--y", `${(y * 100).toFixed(2)}%`);
      corner.style.setProperty("--wide", `${(wide * 100).toFixed(2)}vw`);
    },
  };
}

/** A small cloud in ink, for the one thing that has no picture. */
const CLOUD = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><filter id="b"><feGaussianBlur stdDeviation="1.6"/></filter></defs><g fill="#3f6a70" fill-opacity=".62" filter="url(#b)"><circle cx="21" cy="30" r="10"/><circle cx="34" cy="24" r="13"/><circle cx="46" cy="32" r="9"/><rect x="13" y="29" width="41" height="12" rx="6"/></g><g stroke="#3f6a70" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"><path d="M23 46l-2 6M34 47l-2 7M45 46l-2 6"/></g></svg>')}`;

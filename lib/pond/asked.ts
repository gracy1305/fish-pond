import type { Answered, Mail } from "./mail";
import { make } from "./page-parts";
import type { Topic } from "./topics";

const NOTHING = "nothing here yet. be the first to ask.";
const LATER = "these can’t be reached just now. please try again in a little while.";
/** More are fetched when this many pixels are left below. */
const AHEAD = 900;
const DAY = 86_400_000;

/** How long ago a day was, in quiet words. */
export function ago(day: string, now = Date.now()) {
  const days = Math.max(0, Math.floor(now / DAY) - Math.floor(Date.parse(day) / DAY));
  if (!Number.isFinite(days)) return "";
  const some = (n: number, what: string) => (n === 1 ? `a ${what} ago` : `${n} ${what}s ago`);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return some(days, "day");
  if (days < 30) return some(Math.floor(days / 7), "week");
  if (days < 365) return some(Math.floor(days / 30), "month");
  return some(Math.floor(days / 365), "year");
}

/** Shows as many whole words as there is room for. The rest stays in the page, for screen readers. */
function shorten(words: HTMLElement) {
  const all = words.textContent ?? "";
  words.textContent = all;
  const over = () => words.scrollHeight > words.clientHeight + 2;
  if (!over()) return false;
  const start = make("span", "start");
  const rest = make("span", "rest");
  words.replaceChildren(start, rest);
  // Every place where a word ends, without the comma or full stop after it.
  const ends = [...all.matchAll(/[^\s.,;:!?…–—-](?=[.,;:!?…–—-]*\s)/gu)].map((m) => m.index + m[0].length);
  const upTo = (end: number) => {
    start.textContent = all.slice(0, end);
    rest.textContent = all.slice(end);
  };
  let [fits, past] = [-1, ends.length];
  while (past - fits > 1) {
    const middle = (fits + past) >> 1;
    upTo(ends[middle]);
    if (over()) past = middle;
    else fits = middle;
  }
  // One endless word has nowhere better to be cut.
  if (fits < 0) words.textContent = all;
  else upTo(ends[fits]);
  return true;
}

type Around = { art: (file: string) => string; mail: Mail; ask: () => void; close: () => void; signal: AbortSignal };

/** The questions gracy has answered, on small paper notes over the water, one below another. */
export function askedOn(around: Around) {
  const { mail, signal } = around;
  let topic: Topic | null = null;
  let next: string | null = null;
  /** Changes when another list is wanted, so that a late answer to the last one is left out. */
  let turn = 0;
  let busy = false;
  const seen = new Set<string>();

  const title = make("h2", "", { id: "asked-title", tabindex: "-1" }, "ask me anything");
  const topics = make("div", "topics", { role: "group", "aria-label": "Topics", hidden: true });
  const list = make("ul", "", { role: "list" });
  const word = make("p", "none", { role: "status" });
  const pages = make("div", "notes", { tabindex: "0", role: "region", "aria-label": "Questions gracy has answered" }, list, word);
  const askMe = make("button", "ask-something", { click: () => around.ask() }, "ask me something");
  const box = make("div", "asked", { role: "dialog", "aria-modal": "true", "aria-labelledby": "asked-title", hidden: true }, make("header", "", {}, title, topics), pages, make("footer", "", {}, askMe, make("button", "", { click: () => around.close() }, "back to the pond")));

  const note = ({ id, question, answer, topic, asked }: Answered) => {
    const words = make("p", "words-of", {}, answer);
    const more = make("button", "more", { "aria-expanded": "false", hidden: true, click: () => {
      const open = more.getAttribute("aria-expanded") !== "true";
      more.setAttribute("aria-expanded", String(open));
      more.textContent = open ? "less" : "more";
      if (open) words.textContent = answer;
      else shorten(words);
    } }, "more");
    return make(
      "li", "", {},
      make("article", "", { "aria-labelledby": `asked-${id}` },
        make("h3", "", { id: `asked-${id}` }, question),
        make("p", "whose", {}, ["anonymous", ago(asked), topic].filter(Boolean).join(" · ")),
        make("div", "answer", {}, make("img", "", { src: around.art("kohaku-small.webp"), alt: "gracy’s answer:", width: "220", height: "101" }), words, more)),
    );
  };
  /** Only a long answer needs a "more". */
  const fit = () => {
    for (const more of list.querySelectorAll<HTMLElement>(".more")) {
      if (more.getAttribute("aria-expanded") === "true") continue;
      more.hidden = !shorten(more.previousElementSibling as HTMLElement);
    }
  };
  const choices = (all: Topic[]) => {
    const names: (Topic | null)[] = [null, ...all];
    topics.hidden = !all.length;
    topics.replaceChildren(...names.map((t) => make("button", "", { "aria-pressed": String(t === topic), click: (e) => {
      if (t === topic) return;
      topic = t;
      for (const b of topics.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
      void load(true);
    } }, t ?? "all")));
  };
  const load = async (anew: boolean) => {
    if (!anew && (busy || !next)) return;
    const mine = anew ? ++turn : turn;
    busy = true;
    pages.setAttribute("aria-busy", "true");
    const got = await mail.answered(topic, anew ? null : next);
    if (mine !== turn) return;
    busy = false;
    pages.removeAttribute("aria-busy");
    if (anew) {
      seen.clear();
      list.replaceChildren();
      pages.scrollTop = 0;
      word.textContent = got ? (got.answered.length ? "" : NOTHING) : LATER;
      if (got) choices(got.topics);
    }
    // Without an answer the next scroll tries again.
    if (!got) return;
    next = got.next;
    const fresh = got.answered.filter((a) => !seen.has(a.id));
    fresh.forEach((a) => seen.add(a.id));
    list.append(...fresh.map(note));
    fit();
    look();
  };
  const look = () => {
    if (!box.hidden && pages.scrollHeight - pages.scrollTop - pages.clientHeight < AHEAD) void load(false);
  };
  pages.addEventListener("scroll", look, { signal, passive: true });
  window.addEventListener("resize", () => {
    if (box.hidden) return;
    fit();
    look();
  }, { signal });

  // Its own letters are a different width from those it may start with.
  void document.fonts.ready.then(() => !signal.aborted && !box.hidden && fit());

  return {
    box,
    title,
    askMe,
    /** From the beginning, with whatever is new. */
    begin() {
      topic = next = null;
      word.textContent = "";
      topics.hidden = true;
      void load(true);
    },
  };
}

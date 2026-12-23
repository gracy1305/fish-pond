import { fill, fitOn, showing, STRANGER, YOURS } from "./letters";
import type { Gift, Mail, Words } from "./mail";
import { make } from "./page-parts";
import { QUOTES } from "./quotes";
import { reportOn } from "./report";
import { GENERAL, subjectOf } from "./subjects";

/** How long to wait for the pond before carrying on with our own, in milliseconds. */
const PATIENCE = 2500;
const DONE = "that’s all for now. leave one for the next person?";

type One = { key: string | null; words: Words; from: string; gift: Gift | null };

type Around = {
  mail: Mail;
  byKeys: () => boolean;
  /** Back to the list. */
  back: () => void;
  leave: () => void;
  signal: AbortSignal;
};

/** Everything there is about this subject, in the order to read it. Nothing is in it twice. */
export function inOrder(id: string, own: One[], gifts: Gift[], mail: Pick<Mail, "hasRead" | "again">): One[] {
  // Each quote once: the visitor's own, or one that somebody chose, or else ours.
  const here = new Set(own.map((o) => o.words.quote?.id));
  const others = gifts.filter((g) => !here.has(g.words.quote?.id ?? -1)).map((gift): One => ({ key: gift.words.quote ? `q${gift.words.quote.id}` : gift.id, words: gift.words, from: STRANGER, gift }));
  others.forEach((o) => here.add(o.words.quote?.id));
  const ours = (subjectOf(id)?.quotes ?? []).filter((q) => !here.has(q)).flatMap((q): One[] => {
    const quote = QUOTES.find((o) => o.id === q);
    return quote ? [{ key: `q${q}`, words: { quote, subject: id }, from: "", gift: null }] : [];
  });
  // People's own words before any quote, whoever chose it.
  const all = [...others.filter((o) => o.words.note), ...others.filter((o) => o.words.quote), ...ours];
  const keys = all.map((o) => o.key as string);
  // Whatever has been read waits until everything has been, and then they begin again.
  if (keys.every((k) => mail.hasRead(k))) mail.again(keys);
  const read = all.map((o) => mail.hasRead(o.key as string));
  return [...own, ...all.filter((_, i) => !read[i]), ...all.filter((_, i) => read[i])];
}

const arrow = (name: string, label: string, d: string) => {
  const button = make("button", `leaf ${name}`, { "aria-label": label });
  button.innerHTML = `<svg viewBox="0 0 24 48" aria-hidden="true"><path d="${d}" /></svg>`;
  return button;
};

/** One subject's letters, one after another: the visitor's own, then other people's, then the books'. */
export function readerOn(around: Around) {
  const { mail, signal } = around;
  const sheet = make(
    "article", "read", { "aria-live": "polite" },
    make("p", "about"), make("blockquote"), make("p", "author"), make("p", "title", {}, make("cite")), make("p", "from"),
  );
  const before = arrow("before", "the letter before", "M18 6 7 24l11 18");
  const after = arrow("after", "the next letter", "m6 6 11 18L6 42");
  const place = make("p", "place", { role: "status" });
  const leave = make("button", "golden leave-next", { click: () => around.leave() }, "leave a koi for someone");
  const back = make("button", "golden to-list", { click: () => around.back() }, "back to the list");
  const box = make("div", "reader", { role: "dialog", "aria-modal": "true" }, sheet, before, after, place, leave, back);

  let list: One[] = [];
  let at = 0;
  /** Which visit this is, so an answer that comes late is not mixed into another subject. */
  let visit = 0;
  let ready: Promise<void> = Promise.resolve();
  let timer = 0;
  const report = reportOn(sheet, around.byKeys, () => {
    const one = list[at];
    if (one?.gift) mail.report(one.gift);
    const now = visit;
    window.setTimeout(() => {
      if (now !== visit || !list.includes(one)) return;
      list = list.filter((o) => o !== one);
      show(at);
    }, 1500);
  });

  /** The page for this place in the list; one past the last says that that was all. */
  const write = () => {
    const one = list[at];
    const end = !one && list.length > 0;
    box.toggleAttribute("data-end", end);
    fill(sheet, one ? one.words : end ? { note: DONE, subject: null } : null, one?.from);
    sheet.toggleAttribute("data-reportable", !!one?.gift?.words.note);
    report.reset();
    before.disabled = at === 0;
    after.disabled = end;
    if (one?.key) {
      mail.reading(one.key);
      if (one.gift && one.gift.id !== one.key) mail.reading(one.gift.id);
      const { quote } = one.words;
      // Read here, so "How's today?" does not bring it again too soon.
      if (quote && GENERAL.includes(quote.id)) showing(quote);
    }
    count();
  };
  const count = () => (place.textContent = known && list[at] ? `${at + 1} of ${list.length}` : "");
  /** Whether everything for this subject is here. */
  let known = false;
  const show = (next: number, way: "on" | "off" | null = null) => {
    at = Math.min(Math.max(next, 0), list.length);
    clearTimeout(timer);
    if (!way) {
      delete sheet.dataset.goes;
      return write();
    }
    sheet.dataset.goes = way;
    timer = window.setTimeout(() => {
      write();
      sheet.dataset.goes = way === "on" ? "in" : "back";
      void sheet.offsetWidth;
      delete sheet.dataset.goes;
      // A button that has just been switched off would lose the keyboard's place.
      if (around.byKeys() && !box.contains(document.activeElement)) (after.disabled ? leave : after).focus({ preventScroll: true });
    }, 260);
  };
  const turn = (by: 1 | -1) => {
    const now = visit;
    void ready.then(() => {
      if (now !== visit || at + by < 0 || at + by > list.length) return;
      show(at + by, by > 0 ? "on" : "off");
    });
  };
  before.addEventListener("click", () => turn(-1), { signal });
  after.addEventListener("click", () => turn(1), { signal });

  // A swipe anywhere: to the left is the next one.
  let from: { id: number; x: number; y: number } | null = null;
  box.addEventListener("pointerdown", (e) => {
    from = e.isPrimary && !(e.target instanceof Element && e.target.closest("button")) ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  }, { signal });
  box.addEventListener("pointerup", (e) => {
    if (!from || from.id !== e.pointerId) return;
    const x = e.clientX - from.x;
    if (Math.abs(x) > 36 && Math.abs(x) > 1.4 * Math.abs(e.clientY - from.y)) turn(x < 0 ? 1 : -1);
    from = null;
  }, { signal });
  window.addEventListener("pagehide", () => mail.say(), { signal });

  return {
    box,
    turn,
    fit: () => list.length && fitOn(sheet),
    /** Open this subject. The visitor's own letters are there at once; the others a moment later. */
    open(id: string) {
      const subject = subjectOf(id);
      if (!subject) return;
      const now = ++visit;
      box.setAttribute("aria-label", `Letters for someone who ${subject.name}`);
      const own = mail.ownAbout(id).map(({ words }): One => ({ key: null, words, from: YOURS, gift: null }));
      list = own;
      known = false;
      show(0);
      ready = Promise.race([mail.about(id), new Promise<Gift[]>((done) => setTimeout(() => done([]), PATIENCE))]).then((gifts) => {
        if (now !== visit) return;
        list = inOrder(id, own, gifts, mail);
        known = true;
        if (own.length) count();
        else show(0);
      });
      if (around.byKeys()) after.focus({ preventScroll: true });
    },
    close() {
      visit++;
      clearTimeout(timer);
      mail.say();
    },
  };
}

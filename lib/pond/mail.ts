import { COLORS, KINDS, NATURAL, type Koi } from "./kinds";
import { QUOTES, type Quote } from "./quotes";
import { CHEERFUL, subjectOf } from "./subjects";
import { isTopic, type Topic } from "./topics";

/** What a letter says: one of our quotes, or someone's own words. And who it is for. */
export type Words = { quote: Quote; note?: undefined; subject: string | null } | { quote?: undefined; note: string; subject: string | null };
/** A koi someone left, on its way here with its letter. */
export type Gift = { id: string; koi: Koi; words: Words };
/** A question gracy has answered. "asked" is only the day. */
export type Answered = { id: string; question: string; answer: string; topic: Topic; asked: string };
/** Some of them, every topic there is something about, and where to go on, if there is more. */
export type Answers = { answered: Answered[]; topics: Topic[]; next: string | null };
/** What became of a koi: it is in the shared pond, the day's few are used up, it goes later, or the note cannot go. */
export type Left = "left" | "full" | "later" | "no";

/** This browser's own lists: koi it left, letters it has opened, and koi still waiting to go. */
const MINE = "fish-pond-mine";
const FOUND = "fish-pond-found";
const WAITING = "fish-pond-waiting";
/** What has been read in the lists by subject: letters by their number in the pond, our quotes as "q5". */
const READ = "fish-pond-read";
const KEPT = 100;

const kept = <T>(name: string, fits: (v: unknown) => v is T): T[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(name) ?? "[]");
    return Array.isArray(list) ? list.filter(fits) : [];
  } catch {
    return [];
  }
};
const keep = (name: string, list: unknown[], most = KEPT) => {
  try {
    localStorage.setItem(name, JSON.stringify(list.slice(-most)));
  } catch {
    // Private windows may refuse; then it lasts for this visit.
  }
};
const isText = (v: unknown): v is string => typeof v === "string";
/** A koi as it is sent and kept: only ids and the writer's words. */
type Parcel = { koi: string; color: string; subject: string | null; quote: number | null; note: string | null };
/** One this visitor left, on this device only: its number in the pond, once it is there, and when. */
type Mine = Parcel & { id: string | null; at: number };
const isParcel = (v: unknown): v is Parcel => {
  if (typeof v !== "object" || v === null) return false;
  const { koi, color, subject, quote, note } = v as Parcel;
  const words = note === null ? QUOTES.some((q) => q.id === quote) : isText(note) && note.length > 0 && quote === null;
  return KINDS.some((k) => k.art === koi) && COLORS.some((c) => c.id === color) && (subject === null || !!subjectOf(subject)) && words;
};
const isMine = (v: unknown): v is Mine => isParcel(v) && ((v as Mine).id === null || isText((v as Mine).id)) && typeof (v as Mine).at === "number";
/** Before koi had colors, only their numbers were kept. */
const isKept = (v: unknown): v is Mine | string => isText(v) || isMine(v);

const parcel = (koi: Koi, words: Words): Parcel => ({ koi: koi.art, color: koi.color, subject: words.subject, quote: words.quote?.id ?? null, note: words.note ?? null });
const opened = (p: Parcel): { koi: Koi; words: Words } => ({
  koi: { art: p.koi, color: p.color },
  words: p.note === null ? { quote: QUOTES.find((q) => q.id === p.quote) as Quote, subject: p.subject } : { note: p.note, subject: p.subject },
});

/**
 * The way to the shared pond. Whatever goes wrong there, this stays quiet: no letters come, and the
 * pond uses its own. It never says how someone's day is.
 */
export class Mail {
  /** Letters ready to be brought, best first. */
  readonly gifts: Gift[] = [];
  /** Koi people have left, to swim in the pond. */
  swimmers: Koi[] = [];
  /** How many approved letters there are for each subject. */
  letters: Record<string, number> = {};
  /** This visitor has left as many as they can today. */
  full = false;
  /** Told whenever letters, swimmers or numbers arrive. */
  onNews: () => void = () => {};
  private mine = kept(MINE, isKept);
  private found = kept(FOUND, isText);
  /** How many strangers have opened each of this visitor's letters. */
  private finds = new Map<string, number>();
  /** Opened, but the pond has not been told yet. */
  private opened: string[] = [];
  private asking: Promise<void> | null = null;

  /** Without a shared pond everything still works, on this device only. */
  constructor(private shared: boolean, private seen: () => number[]) {}

  private async send(what: string, body?: unknown) {
    const reply = await fetch(`/api/${what}`, {
      ...(body !== undefined && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(6000),
    });
    return { status: reply.status, ...(await reply.json()) };
  }

  /** Something may be here any moment. */
  get asks() {
    return this.asking !== null;
  }

  private get ids() {
    return this.mine.map((m) => (isText(m) ? m : m.id)).filter(isText);
  }

  /** The koi this visitor left last, with its letter. */
  get own() {
    const last = this.mine.findLast((m) => !isText(m)) as Mine | undefined;
    return last ? { ...opened(last), found: (last.id && this.finds.get(last.id)) || 0 } : null;
  }

  /** Everything this visitor has left about this subject, the newest first. */
  ownAbout(about: string) {
    return this.mine.filter((m): m is Mine => !isText(m) && m.subject === about).reverse().map((m) => ({ ...opened(m), found: (m.id && this.finds.get(m.id)) || 0 }));
  }

  /** The next letter for this moment, always one for anyone at all. Never a cheerful quote on a heavy day. */
  next(heavy: boolean, not: (Gift | null)[] = []) {
    return this.gifts.find((g) => !not.includes(g) && g.words.subject === null && !this.known(g.words) && !(heavy && CHEERFUL.includes(g.words.quote?.id ?? 0))) ?? null;
  }

  private read = kept(READ, isText);
  /** Has this been read since all of its subject began again? */
  hasRead(what: string) {
    return this.read.includes(what);
  }

  /** This one is on the paper now. Told to the pond once, however often it is read. */
  reading(what: string) {
    if (!this.read.includes(what)) this.read.push(what);
    keep(READ, this.read, 400);
    if (what.startsWith("q") || this.found.includes(what)) return;
    this.found.push(what);
    keep(FOUND, this.found);
    this.unsaid.push(what);
    if (this.unsaid.length >= 5) this.say();
  }

  /** All of these have been read: they may begin again. */
  again(what: string[]) {
    this.read = this.read.filter((w) => !what.includes(w));
    keep(READ, this.read, 400);
  }

  private unsaid: string[] = [];
  /** Tell the pond which ones were read, so that others get their turn. */
  say() {
    if (!this.shared || !this.unsaid.length) return;
    const ids = this.unsaid.splice(0, 20);
    void fetch("/api/read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }), keepalive: true }).catch(() => {});
  }

  /** What people have written for this subject, in the order to read it; none if the pond does not answer. */
  async about(subject: string): Promise<Gift[]> {
    if (!this.shared) return [];
    try {
      const isId = (w: string) => !w.startsWith("q");
      const { letters } = await this.send("letters", { about: subject, not: this.ids.slice(-100), read: this.read.filter(isId).slice(-200) });
      if (!Array.isArray(letters)) return [];
      const own = this.ids;
      return letters.filter((l) => isParcel(l) && l.subject === subject && isText((l as { id?: unknown }).id) && !own.includes((l as unknown as { id: string }).id)).map((l) => ({ id: l.id, ...opened(l) }));
    } catch {
      return [];
    }
  }

  /** Say hello: who is swimming, and a first letter in case it is needed. Waits only a moment. */
  async begin(patience: number) {
    if (!this.shared) return;
    const swimmers = this.send("pond").then(
      ({ koi, letters }) => {
        this.swimmers = Array.isArray(koi) ? koi.filter((k) => KINDS.some((kind) => kind.art === k?.koi)).map((k) => ({ art: k.koi, color: COLORS.some((c) => c.id === k.color) ? k.color : NATURAL })) : [];
        if (letters && typeof letters === "object") this.letters = letters;
        this.onNews();
      },
      () => {},
    );
    void this.sendWaiting().then(() => this.askAfter());
    await Promise.race([Promise.all([swimmers, this.ask(1)]), new Promise((r) => setTimeout(r, patience))]);
  }

  /** Have any strangers opened this visitor's letters? */
  private async askAfter() {
    const ids = this.ids.slice(-20);
    if (!ids.length) return;
    try {
      const { found } = await this.send("found", { ids });
      for (const id of ids) if (Number.isInteger(found?.[id])) this.finds.set(id, found[id]);
      this.onNews();
    } catch {
      // Then the pond simply does not say.
    }
  }

  /** Letters with a quote they had read already. */
  private passed: string[] = [];
  private known = ({ quote }: Words) => !!quote && this.seen().includes(quote.id);
  private pass(id: string) {
    this.passed.push(id);
    this.gifts.splice(this.gifts.findIndex((g) => g.id === id), 1);
  }

  /** Have this many letters ready. */
  ask(want: 1 | 2 | 3): Promise<void> {
    if (!this.shared) return Promise.resolve();
    if (this.asking) return this.asking.then(() => (this.gifts.length < want ? this.ask(want) : undefined));
    // A quote they have just read should not come back with somebody's koi: another letter comes instead.
    for (const gift of this.gifts.filter((g) => this.known(g.words))) this.pass(gift.id);
    const missing = want - this.gifts.length;
    if (missing <= 0 && !this.opened.length) return Promise.resolve();
    const found = this.opened.slice(0, 5);
    const not = [...new Set([...this.gifts.map((g) => g.id), ...this.passed.slice(-40), ...this.ids.slice(-90), ...this.found.slice(-100)])].slice(0, 200);
    const round = this.send("letter", { found, not, seen: this.seen(), want: Math.max(missing, 1) }).then(
      ({ letters, full }) => {
        this.full = full === true;
        if (!Array.isArray(letters)) return false;
        this.opened = this.opened.filter((id) => !found.includes(id));
        // Left from this very browser a moment ago, perhaps from another tab.
        const own = [...kept(MINE, isKept).map((m) => (isText(m) ? m : m.id)), ...this.ids];
        for (const one of letters) if (isParcel(one)) {
          const { id } = one as Parcel & { id: unknown };
          if (isText(id) && !own.includes(id) && !this.gifts.some((g) => g.id === id)) this.gifts.push({ id, ...opened(one) });
        }
        for (const gift of this.gifts.filter((g) => this.known(g.words))) this.pass(gift.id);
        this.onNews();
        return letters.length > 0;
      },
      () => false,
    );
    this.asking = round.then(() => {
      this.asking = null;
    });
    return this.asking;
  }

  /** This letter has been opened: remember it, tell the pond, and have another ready. */
  open(gift: Gift) {
    const i = this.gifts.indexOf(gift);
    if (i >= 0) this.gifts.splice(i, 1);
    this.found.push(gift.id);
    this.opened.push(gift.id);
    keep(FOUND, this.found);
    void this.ask(1);
  }

  /** Someone should look at this letter. It goes from the pond until they have. */
  report(gift: Gift) {
    if (this.shared) void this.send("report", { id: gift.id }).catch(() => {});
  }

  /** A question for gracy. It is not kept on this device, so if it cannot go, the page still has it. */
  async question(question: string): Promise<"sent" | "full" | "later" | "no" | "here"> {
    if (!this.shared) return "here";
    try {
      const { status, sent, no } = await this.send("ask", { question });
      return status === 429 ? "full" : no ? "no" : sent === true ? "sent" : "later";
    } catch {
      return "later";
    }
  }

  /** What gracy has answered and chosen to show, the newest first and a few at a time, or null if it cannot be read just now. */
  async answered(topic: Topic | null, after: string | null): Promise<Answers | null> {
    if (!this.shared) return { answered: [], topics: [], next: null };
    try {
      const asked = String(new URLSearchParams({ ...(topic && { topic }), ...(after && { after }) }));
      const { answered, topics, next } = await this.send(`answered${asked && `?${asked}`}`);
      if (!Array.isArray(answered)) return null;
      return {
        answered: answered.filter((a) => [a?.id, a?.question, a?.answer, a?.asked].every(isText) && a.answer.trim() !== "" && isTopic(a.topic)),
        topics: Array.isArray(topics) ? topics.filter(isTopic) : [],
        next: isText(next) ? next : null,
      };
    } catch {
      return null;
    }
  }

  /** Let a koi go. If the pond cannot be reached it waits here, and goes next time. */
  async leave(koi: Koi, words: Words): Promise<Left> {
    const one = parcel(koi, words);
    const mine: Mine = { ...one, id: null, at: Date.now() };
    const remember = () => {
      this.mine = [...kept(MINE, isKept).filter((m) => isText(m) || m.at !== mine.at), mine];
      keep(MINE, this.mine);
    };
    if (this.shared && this.full) return "full";
    const how = this.shared ? await this.release(one, (id) => (mine.id = id)) : "later";
    if (how === "left" || how === "later") remember();
    if (how === "later" && this.shared) keep(WAITING, [...kept(WAITING, isParcel), { ...one, at: mine.at }].slice(-5));
    return how;
  }

  private async release(one: Parcel, then: (id: string) => void): Promise<Left> {
    const { koi, color, subject, quote, note } = one;
    try {
      const { status, id, full, no } = await this.send("leave", { koi, color, subject, quote, note });
      if (status === 429) {
        this.full = true;
        return "full";
      }
      if (no) return "no";
      if (!isText(id)) return "later";
      this.full = full === true;
      then(id);
      const own = this.gifts.findIndex((g) => g.id === id);
      if (own >= 0) this.gifts.splice(own, 1);
      return "left";
    } catch {
      return "later";
    }
  }

  private async sendWaiting() {
    const waiting = kept(WAITING, isParcel) as (Parcel & { at?: number })[];
    if (!waiting.length) return;
    // Taken off the list first, so two tabs never send the same one.
    keep(WAITING, []);
    while (waiting.length) {
      const [one] = waiting;
      const how = await this.release(one, (id) => {
        this.mine = kept(MINE, isKept).map((m) => (!isText(m) && m.at === one.at ? { ...m, id } : m));
        if (!this.ids.includes(id)) this.mine.push(id);
        keep(MINE, this.mine);
      });
      if (how !== "left" && how !== "no") break;
      waiting.shift();
    }
    if (waiting.length) keep(WAITING, [...waiting, ...kept(WAITING, isParcel)].slice(0, 5));
  }
}

import { COLORS, KINDS, NATURAL, type Koi } from "./kinds";
import { QUOTES, type Quote } from "./quotes";
import { GLAD, subjectOf } from "./subjects";

/** What a letter says: one of our quotes, or someone's own words. And who it is for. */
export type Words = { quote: Quote; note?: undefined; subject: string | null } | { quote?: undefined; note: string; subject: string | null };
/** A koi someone left, on its way here with its letter. */
export type Gift = { id: string; koi: Koi; words: Words };
/** What became of a koi: it is in the shared pond, the day's few are used up, it goes later, or the note cannot go. */
export type Left = "left" | "full" | "later" | "no";

/** This browser's own lists: koi it left, letters it has opened, and koi still waiting to go. */
const MINE = "fish-pond-mine";
const FOUND = "fish-pond-found";
const WAITING = "fish-pond-waiting";
const KEPT = 100;

const kept = <T>(name: string, fits: (v: unknown) => v is T): T[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(name) ?? "[]");
    return Array.isArray(list) ? list.filter(fits) : [];
  } catch {
    return [];
  }
};
const keep = (name: string, list: unknown[]) => {
  try {
    localStorage.setItem(name, JSON.stringify(list.slice(-KEPT)));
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
  /** How many letters there are for each subject. */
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

  /** The next letter for this moment: about this subject, or anything, but never someone's good day on a heavy one. */
  next(heavy: boolean, about: string | null, not: (Gift | null)[] = []) {
    return this.gifts.find((g) => !not.includes(g) && (about ? g.words.subject === about : !(heavy && g.words.subject === GLAD))) ?? null;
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

  /** Have this many letters ready, about anything or about one subject. */
  ask(want: 1 | 2 | 3, about: string | null = null): Promise<void> {
    if (!this.shared) return Promise.resolve();
    const have = () => this.gifts.filter((g) => !about || g.words.subject === about).length;
    if (this.asking) return this.asking.then(() => (have() < want ? this.ask(want, about) : undefined));
    const missing = want - have();
    if (missing <= 0 && !this.opened.length) return Promise.resolve();
    const found = this.opened.slice(0, 5);
    const not = [...new Set([...this.gifts.map((g) => g.id), ...this.ids.slice(-90), ...this.found.slice(-100)])].slice(0, 200);
    const round = this.send("letter", { found, not, seen: this.seen(), want: Math.max(missing, 1), about }).then(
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
  open(gift: Gift, about: string | null = null) {
    const i = this.gifts.indexOf(gift);
    if (i >= 0) this.gifts.splice(i, 1);
    this.found.push(gift.id);
    this.opened.push(gift.id);
    keep(FOUND, this.found);
    void this.ask(1, about);
  }

  /** Someone should look at this letter. It goes from the pond until they have. */
  report(gift: Gift) {
    if (this.shared) void this.send("report", { id: gift.id }).catch(() => {});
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

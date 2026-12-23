import { KINDS } from "./kinds";
import { QUOTES, type Quote } from "./quotes";

/** A koi someone left, on its way here with the quote they chose. */
export type Gift = { id: string; koi: string; quote: Quote };
/** What became of a koi: it is in the shared pond, the day's few are used up, or it goes later. */
export type Left = "left" | "full" | "later";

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
type Waiting = { koi: string; quote: number };
const isWaiting = (v: unknown): v is Waiting => typeof v === "object" && v !== null && KINDS.some((k) => k.art === (v as Waiting).koi) && QUOTES.some((q) => q.id === (v as Waiting).quote);

/**
 * The way to the shared pond. Whatever goes wrong there, this stays quiet: no letters come, and the
 * pond uses its own. It never says how someone's day is.
 */
export class Mail {
  /** Letters ready to be brought, best first. */
  readonly gifts: Gift[] = [];
  /** Kinds of koi people have left, to swim in the pond. */
  swimmers: string[] = [];
  /** This visitor has left as many as they can today. */
  full = false;
  /** Told whenever a letter or swimmers arrive. */
  onNews: () => void = () => {};
  private mine = kept(MINE, isText);
  private found = kept(FOUND, isText);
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

  /** Nothing is ready, but something may be any moment. */
  get pending() {
    return this.asking !== null && !this.gifts.length;
  }

  /** Say hello: who is swimming, and a first letter in case it is needed. Waits only a moment. */
  async begin(patience: number) {
    if (!this.shared) return;
    const swimmers = this.send("pond").then(
      ({ koi }) => {
        this.swimmers = Array.isArray(koi) ? koi.filter((k) => KINDS.some((kind) => kind.art === k)) : [];
        this.onNews();
      },
      () => {},
    );
    void this.sendWaiting();
    await Promise.race([Promise.all([swimmers, this.ask(1)]), new Promise((r) => setTimeout(r, patience))]);
  }

  /** Have this many letters ready. */
  ask(want: 1 | 2 | 3): Promise<void> {
    if (!this.shared) return Promise.resolve();
    if (this.asking) return this.asking.then(() => (this.gifts.length < want ? this.ask(want) : undefined));
    const missing = want - this.gifts.length;
    if (missing <= 0 && !this.opened.length) return Promise.resolve();
    const found = this.opened.slice(0, 5);
    const not = [...new Set([...this.gifts.map((g) => g.id), ...this.mine.slice(-90), ...this.found.slice(-100)])].slice(0, 200);
    const round = this.send("letter", { found, not, seen: this.seen(), want: Math.max(missing, 1) }).then(
      ({ letters, full }) => {
        this.full = full === true;
        if (!Array.isArray(letters)) return false;
        this.opened = this.opened.filter((id) => !found.includes(id));
        for (const { id, koi, quote: number } of letters) {
          const quote = QUOTES.find((q) => q.id === number);
          // Left from this very browser a moment ago, perhaps from another tab.
          const own = kept(MINE, isText).includes(id) || this.mine.includes(id);
          if (quote && !own && isText(id) && KINDS.some((k) => k.art === koi)) this.gifts.push({ id, koi, quote });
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
  open(gift: Gift) {
    const i = this.gifts.indexOf(gift);
    if (i >= 0) this.gifts.splice(i, 1);
    this.found.push(gift.id);
    this.opened.push(gift.id);
    keep(FOUND, this.found);
    void this.ask(1);
  }

  /** Let a koi go. If the pond cannot be reached it waits here, and goes next time. */
  async leave(koi: string, quote: Quote): Promise<Left> {
    if (!this.shared) return "later";
    if (this.full) return "full";
    const how = await this.release({ koi, quote: quote.id });
    if (how === "later") keep(WAITING, [...kept(WAITING, isWaiting), { koi, quote: quote.id }].slice(-5));
    return how;
  }

  private async release(one: Waiting): Promise<Left> {
    try {
      const { status, id, full } = await this.send("leave", one);
      if (status === 429) {
        this.full = true;
        return "full";
      }
      if (!isText(id)) return "later";
      this.full = full === true;
      this.mine = [...kept(MINE, isText), id];
      keep(MINE, this.mine);
      const own = this.gifts.findIndex((g) => g.id === id);
      if (own >= 0) this.gifts.splice(own, 1);
      return "left";
    } catch {
      return "later";
    }
  }

  private async sendWaiting() {
    const waiting = kept(WAITING, isWaiting);
    if (!waiting.length) return;
    // Taken off the list first, so two tabs never send the same one.
    keep(WAITING, []);
    while (waiting.length) {
      if ((await this.release(waiting[0])) !== "left") break;
      waiting.shift();
    }
    if (waiting.length) keep(WAITING, [...waiting, ...kept(WAITING, isWaiting)].slice(0, 5));
  }
}

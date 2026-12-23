import { ask, note } from "@/lib/server/database";
import { answer, isKoi, isQuote, read, refuse } from "@/lib/server/message";
import { codeFor, EACH, leftToday, noteFor, TOGETHER } from "@/lib/server/visitor";

/** Leave a koi: only one of ours, with one of our quotes, and nothing else. */
export async function POST(request: Request) {
  const message = await read(request, ["koi", "quote"]);
  if (!message) return refuse();
  const { koi, quote } = message;
  if (!isKoi(koi) || !isQuote(quote)) return refuse();
  const count = leftToday(request);
  if (count >= EACH) return answer({ full: true }, 429);
  try {
    const left = await ask<{ id?: string; full?: boolean }>("leave_koi", { p_koi: koi, p_quote: quote, p_code: codeFor(request), p_most: TOGETHER });
    if (left.full) return answer({ full: true }, 429);
    // Paused: the browser keeps it and tries again another day.
    if (!left.id) return answer({ later: true });
    return answer({ id: left.id, full: count + 1 >= EACH }, 200, { "set-cookie": noteFor(request, count + 1) });
  } catch (error) {
    note(error);
    return answer({ later: true });
  }
}

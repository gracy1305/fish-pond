import { lengthOfNote, LONGEST, plainText, troubleIn } from "@/lib/pond/care";
import { ask, note as log } from "@/lib/server/database";
import { answer, isColor, isKoi, isQuote, isSubject, read, refuse, suits } from "@/lib/server/message";
import { codeFor, EACH, leftToday, noteFor, TOGETHER } from "@/lib/server/visitor";

/** Leave a koi: one of ours, in one of our colors, with one of our quotes or a note that will be read first. */
export async function POST(request: Request) {
  const message = await read(request, ["koi", "color", "subject", "quote", "note"]);
  if (!message) return refuse();
  const { koi, color, subject, quote, note } = message;
  if (!isKoi(koi) || !isColor(color) || !(subject === null || isSubject(subject))) return refuse();
  let words: string | null = null;
  if (typeof note === "string" && quote === null) {
    words = plainText(note);
    if (!words || lengthOfNote(words) > LONGEST) return refuse();
    // The page looked too, but only what is checked here can be trusted.
    if (troubleIn(words)) return answer({ no: true });
  } else if (note !== null || !isQuote(quote) || !suits(quote, subject)) return refuse();
  const count = leftToday(request);
  if (count >= EACH) return answer({ full: true }, 429);
  try {
    const left = await ask<{ id?: string; full?: boolean }>("leave_koi", {
      p_koi: koi, p_color: color, p_subject: subject, p_quote: quote, p_note: words, p_code: codeFor(request), p_most: TOGETHER,
    });
    if (left.full) return answer({ full: true }, 429);
    // Paused: the browser keeps it and tries again another day.
    if (!left.id) return answer({ later: true });
    return answer({ id: left.id, full: count + 1 >= EACH }, 200, { "set-cookie": noteFor(request, count + 1) });
  } catch (error) {
    log(error);
    return answer({ later: true });
  }
}

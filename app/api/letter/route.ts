import { ask, note } from "@/lib/server/database";
import { answer, areIds, isColor, isKoi, isQuote, isSubject, read, refuse } from "@/lib/server/message";
import { EACH, leftToday } from "@/lib/server/visitor";

type Letter = { id: string; koi: string; color: string; subject: string | null; quote: number | null; note: string | null };

/** The next letters for someone. Never says, and never asks, how their day is. */
export async function POST(request: Request) {
  const message = await read(request, ["found", "not", "seen", "want", "about"]);
  if (!message) return refuse();
  const { found, not, seen, want, about } = message;
  if (!areIds(found, 5) || !areIds(not, 200) || !Array.isArray(seen) || seen.length > 40 || !seen.every(isQuote) || ![1, 2, 3].includes(want as number) || !(about === null || isSubject(about))) return refuse();
  const full = leftToday(request) >= EACH;
  try {
    const letters = await ask<Letter[]>("next_letters", { p_not: not, p_seen: seen, p_found: found, p_want: want, p_about: about });
    return answer({ letters: letters.filter((l) => isKoi(l.koi) && isColor(l.color) && (l.note ? l.quote === null : isQuote(l.quote))), full });
  } catch (error) {
    note(error);
    return answer({ letters: null, full });
  }
}

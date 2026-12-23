import { ask, note } from "@/lib/server/database";
import { answer, areIds, isQuote, read, real, refuse, type Letter } from "@/lib/server/message";
import { EACH, leftToday } from "@/lib/server/visitor";

/** The next letters for someone, always ones written for anyone at all. Never says, and never asks, how their day is. */
export async function POST(request: Request) {
  const message = await read(request, ["found", "not", "seen", "want"]);
  if (!message) return refuse();
  const { found, not, seen, want } = message;
  if (!areIds(found, 5) || !areIds(not, 200) || !Array.isArray(seen) || seen.length > 40 || !seen.every(isQuote) || ![1, 2, 3].includes(want as number)) return refuse();
  const full = leftToday(request) >= EACH;
  try {
    const letters = await ask<Letter[]>("next_letters", { p_not: not, p_seen: seen, p_found: found, p_want: want });
    return answer({ letters: letters.filter((l) => real(l) && l.subject === null), full });
  } catch (error) {
    note(error);
    return answer({ letters: null, full });
  }
}

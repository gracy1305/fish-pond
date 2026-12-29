import { ask, note } from "@/lib/server/database";
import { answer, areIds, isSubject, read, real, refuse, type Letter } from "@/lib/server/message";

/** Every approved letter for one subject, up to a hundred, in the order they are to be read. */
export async function POST(request: Request) {
  const message = await read(request, ["about", "not", "read"]);
  if (!message) return refuse();
  const { about, not, read: known } = message;
  if (!isSubject(about) || !areIds(not, 100) || !areIds(known, 200)) return refuse();
  try {
    const letters = await ask<Letter[]>("subject_letters", { p_about: about, p_not: not, p_read: known, p_want: 100 });
    return answer({ letters: letters.filter((l) => real(l) && l.subject === about) });
  } catch (error) {
    note(error);
    return answer({ letters: null });
  }
}

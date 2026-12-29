import { lengthOfNote, LONGEST_QUESTION, plainText, troubleIn } from "@/lib/pond/care";
import { ask, note } from "@/lib/server/database";
import { answer, read, refuse } from "@/lib/server/message";
import { ASKED, codeFor, EACH, leftToday, noteFor, TOGETHER } from "@/lib/server/visitor";

/** A question for gracy. It is kept for her alone: nothing here, or anywhere else, gives it back. */
export async function POST(request: Request) {
  const message = await read(request, ["question"]);
  if (!message || typeof message.question !== "string") return refuse();
  const question = plainText(message.question);
  if (!question || lengthOfNote(question) > LONGEST_QUESTION) return refuse();
  // The page looked too, but only what is checked here can be trusted.
  if (troubleIn(question)) return answer({ no: true });
  const count = leftToday(request, ASKED);
  if (count >= EACH) return answer({ full: true }, 429);
  try {
    const { sent } = await ask<{ sent: boolean }>("ask_question", { p_question: question, p_code: codeFor(request), p_most: TOGETHER });
    if (!sent) return answer({ full: true }, 429);
    return answer({ sent: true }, 200, { "set-cookie": noteFor(request, count + 1, ASKED) });
  } catch (error) {
    note(error);
    return answer({ later: true });
  }
}

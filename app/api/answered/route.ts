import { ask, note } from "@/lib/server/database";
import { answer } from "@/lib/server/message";

export const dynamic = "force-dynamic";

/** The questions gracy has answered and marked as shown. The database gives nothing else. The same for everyone for a minute. */
export async function GET() {
  try {
    const all = await ask<{ question: string; answer: string }[]>("answered_questions", { p_want: 60 });
    const answered = all.filter((a) => a.question && a.answer?.trim()).map((a) => ({ question: a.question, answer: a.answer.trim() }));
    return answer({ answered }, 200, { "cache-control": "public, s-maxage=60, stale-while-revalidate=600" });
  } catch (error) {
    note(error);
    return answer({ answered: [] });
  }
}

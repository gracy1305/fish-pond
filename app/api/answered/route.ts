import { isTopic, TOPICS } from "@/lib/pond/topics";
import { ask, note } from "@/lib/server/database";
import { answer, areIds, refuse } from "@/lib/server/message";

export const dynamic = "force-dynamic";

/** How many come at a time. */
const PAGE = 12;

type Answered = { id: string; question: string; answer: string; topic: string; asked: string; at: string };

/**
 * The questions gracy has answered and marked as shown, the newest answer first. The database gives nothing else.
 * "topic" asks for only one, and "after" for what comes below the last one of the page before.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const topic = searchParams.get("topic");
  if (topic !== null && !isTopic(topic)) return refuse();
  const [at = null, id = null] = searchParams.get("after")?.split("~") ?? [];
  if (searchParams.has("after") && (!at || Number.isNaN(Date.parse(at)) || !areIds([id], 1))) return refuse();
  try {
    const { answered, more, topics } = await ask<{ answered: Answered[]; more: boolean; topics: string[] }>("answered_questions", { p_topic: topic, p_at: at, p_id: id, p_want: PAGE });
    const real = answered.filter((a) => a.question && a.answer?.trim() && isTopic(a.topic));
    const last = answered.at(-1);
    return answer(
      {
        answered: real.map((a) => ({ id: a.id, question: a.question, answer: a.answer.trim(), topic: a.topic, asked: a.asked })),
        topics: TOPICS.filter((t) => topics.includes(t)),
        next: more && last ? `${last.at}~${last.id}` : null,
      },
      200,
      // The same for everyone for a minute.
      { "cache-control": "public, s-maxage=60, stale-while-revalidate=60" },
    );
  } catch (error) {
    note(error);
    return answer({ later: true });
  }
}

import { ask, note } from "@/lib/server/database";
import { answer, areIds, read, refuse } from "@/lib/server/message";
import { codeFor, REPORTS } from "@/lib/server/visitor";

/** This note should not be here. It goes from the pond until it has been checked. */
export async function POST(request: Request) {
  const message = await read(request, ["id"]);
  if (!message || !areIds([message.id], 1)) return refuse();
  try {
    await ask("report_letter", { p_id: message.id, p_code: codeFor(request), p_most: REPORTS });
  } catch (error) {
    note(error);
  }
  // Always the same answer, so it says nothing about the letter.
  return answer({ thanks: true });
}

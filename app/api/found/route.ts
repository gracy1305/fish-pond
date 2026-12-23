import { ask, note } from "@/lib/server/database";
import { answer, areIds, read, refuse } from "@/lib/server/message";

/** How many people have opened the letters this browser left. It says which; nobody else knows those numbers. */
export async function POST(request: Request) {
  const message = await read(request, ["ids"]);
  if (!message || !areIds(message.ids, 20)) return refuse();
  try {
    return answer({ found: await ask<Record<string, number>>("found_counts", { p_ids: message.ids }) });
  } catch (error) {
    note(error);
    return answer({ found: {} });
  }
}

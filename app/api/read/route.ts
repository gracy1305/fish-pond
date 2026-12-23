import { ask, note } from "@/lib/server/database";
import { answer, areIds, read, refuse } from "@/lib/server/message";

/** These letters have been read, so others get their turn. It says which; never who read them. */
export async function POST(request: Request) {
  const message = await read(request, ["ids"]);
  if (!message || !areIds(message.ids, 20)) return refuse();
  try {
    await ask("letters_read", { p_ids: message.ids });
  } catch (error) {
    note(error);
  }
  // Always the same answer, so it says nothing about the letters.
  return answer({ thanks: true });
}

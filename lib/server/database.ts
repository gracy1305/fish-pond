import "server-only";

/** The shared pond's address and key live only on the server, never in anything a visitor downloads. */
const address = () => (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
export const secretKey = () => (process.env.SUPABASE_SECRET_KEY ?? "").trim();

/** Longer than this and the pond carries on with its own koi. */
const PATIENCE = 3000;

/** Ask one of the nine functions in supabase/setup.sql. Throws if it cannot be reached. */
export async function ask<T>(what: "leave_koi" | "next_letters" | "subject_letters" | "letters_read" | "swimming_koi" | "found_counts" | "report_letter" | "ask_question" | "answered_questions", details: Record<string, unknown>): Promise<T> {
  const [url, key] = [address(), secretKey()];
  if (!url || !key) throw new Error("no shared pond is set up yet");
  const reply = await fetch(`${url}/rest/v1/rpc/${what}`, {
    method: "POST",
    // Older keys are signed tokens and must be sent twice; newer ones only once.
    headers: { "content-type": "application/json", apikey: key, ...(key.startsWith("eyJ") && { authorization: `Bearer ${key}` }) },
    body: JSON.stringify(details),
    cache: "no-store",
    signal: AbortSignal.timeout(PATIENCE),
  });
  if (!reply.ok) throw new Error(`${what} answered ${reply.status}`);
  // Some have nothing to say.
  return reply.status === 204 ? (null as T) : reply.json();
}

/** For the server's own log. Never says anything about the visitor. */
export const note = (error: unknown) => console.warn("Shared pond:", error instanceof Error ? error.message : "unknown trouble");

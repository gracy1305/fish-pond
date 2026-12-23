import "server-only";
import { COLORS, KINDS } from "@/lib/pond/kinds";
import { QUOTES } from "@/lib/pond/quotes";
import { GENERAL, SUBJECTS } from "@/lib/pond/subjects";

const LONGEST = 12_000;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isKoi = (v: unknown): v is string => KINDS.some((k) => k.art === v);
export const isColor = (v: unknown): v is string => COLORS.some((c) => c.id === v);
export const isSubject = (v: unknown): v is string => SUBJECTS.some((s) => s.id === v);
export const isQuote = (v: unknown): v is number => QUOTES.some((q) => q.id === v);
/** One of our quotes that suits this: any for a subject, but only the general ones for anyone at all. */
export const suits = (quote: number, subject: string | null) => subject !== null || GENERAL.includes(quote);
export const areIds = (v: unknown, most: number): v is string[] => Array.isArray(v) && v.length <= most && v.every((id) => typeof id === "string" && ID.test(id));

/** A message from our own page with exactly these parts, or null for anything else. */
export async function read(request: Request, parts: string[]): Promise<Record<string, unknown> | null> {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return null;
  if (!request.headers.get("content-type")?.startsWith("application/json")) return null;
  if (Number(request.headers.get("content-length") ?? 0) > LONGEST) return null;
  try {
    const text = await request.text();
    if (text.length > LONGEST) return null;
    const message: unknown = JSON.parse(text);
    if (typeof message !== "object" || message === null || Array.isArray(message)) return null;
    const names = Object.keys(message);
    return names.length === parts.length && parts.every((p) => names.includes(p)) ? (message as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A letter as the database gives it. */
export type Letter = { id: string; koi: string; color: string; subject: string | null; quote: number | null; note: string | null };
/** Only what the page can show. */
export const real = (l: Letter) => isKoi(l.koi) && isColor(l.color) && (l.note ? l.quote === null : isQuote(l.quote));

export const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

export const refuse = () => answer({ error: "not something the pond knows" }, 400);

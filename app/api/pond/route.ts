import { ask, note } from "@/lib/server/database";
import { answer, isKoi } from "@/lib/server/message";

export const dynamic = "force-dynamic";

/** Which koi people have left are swimming just now. The same for everyone for a minute. */
export async function GET() {
  try {
    const koi = (await ask<unknown[]>("swimming_koi", { p_want: 40 })).filter(isKoi);
    return answer({ koi }, 200, { "cache-control": "public, s-maxage=60, stale-while-revalidate=600" });
  } catch (error) {
    note(error);
    return answer({ koi: [] });
  }
}

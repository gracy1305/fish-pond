import { ask, note } from "@/lib/server/database";
import { answer, isColor, isKoi, isSubject } from "@/lib/server/message";

export const dynamic = "force-dynamic";

type Now = { koi: { koi: string; color: string }[]; letters: Record<string, number> };

/** Which koi people have left are swimming just now, and how many letters there are. The same for everyone for a minute. */
export async function GET() {
  try {
    const { koi, letters } = await ask<Now>("swimming_koi", { p_want: 40 });
    return answer(
      { koi: koi.filter((k) => isKoi(k.koi) && isColor(k.color)), letters: Object.fromEntries(Object.entries(letters).filter(([subject]) => isSubject(subject))) },
      200,
      { "cache-control": "public, s-maxage=60, stale-while-revalidate=600" },
    );
  } catch (error) {
    note(error);
    return answer({ koi: [], letters: {} });
  }
}

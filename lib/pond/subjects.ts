/**
 * Who a letter is for, "for someone who…", and which of our quotes fit until people write their own.
 * The database knows these ids too; to add one, change the check on "subject" in supabase/setup.sql.
 */
export type Subject = { id: string; name: string; quotes: number[] };

export const SUBJECTS: Subject[] = [
  { id: "failed", name: "feels they failed today", quotes: [1, 9] },
  { id: "abandoned", name: "felt abandoned today", quotes: [2, 13] },
  { id: "tired", name: "is tired", quotes: [10, 4] },
  { id: "missing", name: "misses someone", quotes: [5] },
  { id: "scared", name: "is scared of what’s next", quotes: [7, 14] },
  { id: "starting", name: "is starting over", quotes: [11, 8] },
  { id: "invisible", name: "feels invisible", quotes: [6] },
  { id: "good-day", name: "had a good day", quotes: [3, 12] },
];

/** Never brought to someone whose day is heavy. */
export const GLAD = "good-day";

export const subjectOf = (id: string | null | undefined) => SUBJECTS.find((s) => s.id === id) ?? null;
/** Which subject one of our own quotes belongs to. */
export const subjectFor = (quote: number) => SUBJECTS.find((s) => s.quotes.includes(quote)) ?? null;

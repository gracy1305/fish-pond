/**
 * Who a letter is for, "for someone who…", and which of our quotes go with it.
 * The database knows these ids too; to add one, change the check on "subject" in supabase/setup.sql.
 * A letter can also be for anyone at all: then it has no subject.
 */
export type Subject = { id: string; name: string; quotes: number[] };

export const SUBJECTS: Subject[] = [
  { id: "failed", name: "feels they failed today", quotes: [1, 9, 19] },
  { id: "abandoned", name: "felt abandoned today", quotes: [2, 13, 20] },
  { id: "tired", name: "is tired", quotes: [10, 4, 18] },
  { id: "missing", name: "misses someone", quotes: [5, 15, 16, 17] },
  { id: "scared", name: "is scared of what’s next", quotes: [7, 14, 22] },
  { id: "starting", name: "is starting over", quotes: [11, 8, 21] },
  { id: "invisible", name: "feels invisible", quotes: [6, 23, 24] },
  { id: "good-day", name: "had a good day", quotes: [3, 12, 25] },
];

export const ANYONE = "anyone at all";
/** Quotes that suit anyone at all. Heavy, okay and good bring these. The database knows them too. */
export const GENERAL = [1, 3, 4, 6, 7, 8, 9, 10, 12, 13, 14];
/** The cheerful ones, never brought to someone whose day is heavy. */
export const CHEERFUL = [3, 12];

export const subjectOf = (id: string | null | undefined) => SUBJECTS.find((s) => s.id === id) ?? null;

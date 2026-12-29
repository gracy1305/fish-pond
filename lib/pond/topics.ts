/** What an answered question can be about, in the order the page shows them. The same list is in supabase/setup.sql. */
export const TOPICS = ["life", "work", "advice", "kind words", "anything"] as const;
export type Topic = (typeof TOPICS)[number];
export const isTopic = (v: unknown): v is Topic => (TOPICS as readonly unknown[]).includes(v);

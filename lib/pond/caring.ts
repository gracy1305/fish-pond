import { make } from "./page-parts";

/** What is said when some words cannot go as they are. What: "letters" or "questions". */
export const askAgain = (what: string) => ({
  details: `${what} can’t carry links, numbers or ways to find someone. could you say it without?`,
  unkind: "a few of these words could hurt someone. could you say it more softly?",
});

/** For someone who may be hurting. This comes before anything they were about to send. */
export const caring = (parts: Record<string, string>, back: string, goBack: () => void) =>
  make(
    "div", "care", { role: "group", "aria-label": "Someone to talk to", ...parts },
    make("p", "", { role: "alert", tabindex: "-1" }, "this sounds really heavy. you don’t have to carry it alone, and someone kind is there to listen right now."),
    make("a", "", { href: "https://findahelpline.com", target: "_blank", rel: "noopener noreferrer" }, "find someone to talk to"),
    make("button", "", { click: goBack }, back),
  );

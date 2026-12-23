import { make } from "./page-parts";

/** A letter a stranger wrote can be reported: asked once more, then it is put away until it has been checked. */
export function reportOn(sheet: HTMLElement, byKeys: () => boolean, report: () => void) {
  const box = make("div", "report");
  const step = (now: "ask" | "sure" | "done") => {
    box.dataset.step = now;
    if (now === "ask") return box.replaceChildren(make("button", "", { "aria-label": "Report this letter", click: () => step("sure") }, "report"));
    if (now === "done") return box.replaceChildren(make("span", "", { role: "status" }, "thank you. it’s put away."));
    const yes = make("button", "", { click: () => {
      step("done");
      report();
    } }, "yes");
    const no = make("button", "", { click: () => {
      step("ask");
      if (byKeys()) box.querySelector("button")?.focus();
    } }, "no");
    box.replaceChildren(make("span", "", {}, "report this letter?"), yes, no);
    if (byKeys()) yes.focus({ preventScroll: true });
  };
  step("ask");
  sheet.append(box);
  /** Each letter starts from the small word again. */
  return { reset: () => step("ask"), remove: () => box.remove() };
}

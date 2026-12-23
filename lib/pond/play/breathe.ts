import { make } from "../page-parts";
import { FLOWER } from "../sheet";
import { near, ease, sprite } from "./bits";
import { note } from "./sound";
import type { Play, Set } from "./stage";

const IN = 4;
const OUT = 6;

/** Breathe with the lotus: open for four, close for six, and never hold. */
export async function open({ stage, page, sound, say, onPage }: Set): Promise<Play> {
  await stage.load(["lotus-bud", "lotus-half-open", "lotus-open"]);
  const { half } = stage;
  const [bud, partly, full] = ["lotus-bud", "lotus-half-open", "lotus-open"].map((name, i) => sprite(stage, name, FLOWER, 0.5, 6.6 + i * 0.03));
  const middle = { x: 0, y: 0.1 * half.y };
  const wide = half.x > half.y;
  const size = wide ? 3.5 : 3.7;
  let shown = 0;
  let time = 0;
  stage.clear({ ...middle, halfWidth: 2.9, halfHeight: 3 });
  const words = [make("p", "breath", { "aria-hidden": "true" }, "in"), make("p", "breath", { "aria-hidden": "true" }, "out")];
  page.append(...words);
  const place = () => {
    const p = onPage({ x: 0, y: middle.y - (wide ? 2.5 : 2.7) });
    for (const w of words) Object.assign(w.style, { left: `${p.x}px`, top: `${p.y}px` });
  };
  place();
  say("Breathe in while it opens, and out while it closes. In for four, out for six.");
  stage.slow = 1;
  let clock = -1.4;
  let now: "in" | "out" | null = null;
  let round = 0;

  return {
    resize: place,
    update(dt) {
      clock += dt;
      // Everything around it settles to the same pace.
      stage.slow += (0.42 - stage.slow) * (1 - Math.exp(-dt / 3));
      if (clock >= IN + OUT) clock -= IN + OUT;
      const phase = clock < 0 ? null : clock < IN ? "in" : "out";
      if (phase !== now) {
        now = phase;
        words[0].toggleAttribute("data-shown", now === "in");
        words[1].toggleAttribute("data-shown", now === "out");
        // Said aloud for the first few, then left in peace.
        if (now && round < 6) say(now);
        if (now === "in") {
          round++;
          sound.rush(IN, 620, 0.022, IN * 0.8);
          sound.tone(note(2), 0.05, 3.6, 1.6);
          sound.tone(note(4), 0.032, 3.2, 2);
        } else if (now === "out") {
          stage.ring(middle.x, middle.y, 0.55, false, 0.55);
          sound.rush(OUT, 380, 0.024, 1.2);
          sound.tone(note(0), 0.055, 5.2, 0.9);
        }
      }
      const t = clock < 0 ? 0 : clock < IN ? clock / IN : 1 - (clock - IN) / OUT;
      const open = 0.5 - 0.5 * Math.cos(Math.PI * t);
      time += dt;
      shown = near(shown, 1, dt, 0.6);
      const { x, y } = middle;
      const turn = 0.12 + 0.35 * open + 0.03 * Math.sin(time * 0.4);
      const [tx, ty] = stage.still ? [0, 0] : [0.05 * Math.sin(time * 0.7), 0.05 * Math.sin(time * 0.55 + 1)];
      // Each stage grows out of the one before it, and the change between two is short.
      const first = ease((open - 0.07) / 0.13);
      const then = ease((open - 0.46) / 0.2);
      bud.set(x, y, size * (0.92 + 0.5 * open), turn, shown * (1 - ease((open - 0.12) / 0.12)), tx, ty);
      partly.set(x, y, size * (0.6 + 0.62 * open), turn, shown * first * (1 - ease((open - 0.62) / 0.14)), tx, ty);
      full.set(x, y, size * (0.68 + 0.52 * open), turn, shown * then, tx, ty);
    },
    dispose() {
      [bud, partly, full].forEach((s) => s.dispose());
    },
  };
}

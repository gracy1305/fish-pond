import { BORDER } from "../floating";
import { make } from "../page-parts";
import { PAPER } from "../sheet";
import { near, ease, sprite } from "./bits";
import { around, inside, lightOn, lit } from "./glow";
import { note } from "./sound";
import type { Play, Set } from "./stage";

const IN = 4;
const OUT = 6;

/** Breathe with a lantern: its light grows for four and softens for six, and never holds. */
export async function open({ stage, page, sound, say, onPage }: Set): Promise<Play> {
  await stage.load(["lantern"]);
  const { half } = stage;
  const pool = lightOn(stage, around, 4.35);
  const paper = sprite(stage, "lantern", PAPER, 0.4, 6.6);
  const seen = { value: 0 };
  const lantern = lightOn(stage, lit, 6.65, { uArt: { value: stage.picture("lantern") }, uSeen: seen });
  const candle = lightOn(stage, inside, 6.7);
  const middle = { x: 0, y: 0.1 * half.y };
  const wide = half.x > half.y;
  const size = wide ? 2.1 : 2.2;
  let shown = 0;
  let time = 0;
  stage.dusk = true;
  stage.clear({ x: 0, y: middle.y - 0.7, halfWidth: wide ? 3.1 : 2.7, halfHeight: wide ? 3.6 : 3.7 });
  const words = [make("p", "breath", { "aria-hidden": "true" }, "in"), make("p", "breath", { "aria-hidden": "true" }, "out")];
  page.append(...words);
  const place = () => {
    const p = onPage({ x: 0, y: middle.y - (wide ? 2.2 : 2.4) });
    for (const w of words) Object.assign(w.style, { left: `${p.x}px`, top: `${p.y}px` });
  };
  place();
  say("Breathe in while the light grows, and out while it softens. In for four, out for six.");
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
          sound.rush(OUT, 380, 0.024, 1.2);
          sound.tone(note(0), 0.055, 5.2, 0.9);
        }
      }
      // One breath is one curve: it slows into each turn, so there is never a corner in it.
      const t = clock < 0 ? 0 : clock < IN ? clock / IN : 1 - (clock - IN) / OUT;
      const breath = 0.5 - 0.5 * Math.cos(Math.PI * t);
      time += dt;
      shown = near(shown, 1, dt, 0.9);
      const { x } = middle;
      const y = middle.y + (stage.still ? 0 : 0.02 * Math.sin(time * 0.7));
      const grown = stage.still ? 1 : 1 + 0.06 * breath;
      // Its shadow on the water is the usual one; its paper is drawn here, as bright as the breath.
      paper.set(x, y, size * BORDER * grown, 0, ease(shown));
      paper.body.visible = false;
      seen.value = ease(shown);
      lantern.at.set(x, y, size * BORDER * grown, breath);
      const light = shown * (0.07 + 1.13 * breath);
      candle.at.set(x, y, size * (1.9 + 0.35 * breath), light * 0.6);
      // The light on the water reaches further as it grows.
      pool.at.set(x, y, size * (3.6 + 3.2 * breath), light);
    },
    dispose() {
      paper.dispose();
      for (const { mesh } of [pool, lantern, candle]) {
        mesh.removeFromParent();
        mesh.material.dispose();
      }
    },
  };
}

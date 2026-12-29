import { clamp } from "../random";
import { PAPER } from "../sheet";
import type { Point } from "../way";
import { cloudShape, drawn, near, sprite } from "./bits";
import { note } from "./sound";
import type { Play, Set } from "./stage";

/** Rain on the pond: every drop a ring and a note. */
export async function open({ stage, sound, hint, say }: Set): Promise<Play> {
  const { half, random } = stage;
  const shape = drawn(256, cloudShape);
  const cloud = sprite(stage, shape, PAPER, 0.0, 4.4);
  let at: Point = { x: 0, y: 0.15 * half.y };
  let to: Point = at;
  let raining = false;
  let due = 0;
  let time = 0;
  let shown = 0;
  let rested = 0;
  let last = -1;
  let begun = false;

  const drop = () => {
    const way = random() * Math.PI * 2;
    const far = 1.7 * Math.sqrt(random());
    const p = { x: clamp(at.x + Math.cos(way) * far * 1.15, -half.x, half.x), y: clamp(at.y + Math.sin(way) * far, -half.y, half.y) };
    const near = 1 - far / 2.4;
    stage.ring(p.x, p.y, 0.6 + 0.7 * random() * near, true, 1.1);
    // Left is low and right is high; never the same note twice in a row.
    let n = Math.round(6 + ((p.x / half.x + 1) / 2) * 11 + (random() - 0.5) * 3);
    if (n === last) n += random() < 0.5 ? 1 : -1;
    last = n;
    if (random() < 0.72) sound.tone(note(n), 0.05 * (0.5 + 0.5 * random()), 1.5);
    else sound.plop(0, 0.02);
  };

  hint("hold or drag to make it rain");
  return {
    down(p) {
      raining = true;
      to = p;
      due = 0;
      if (!begun) hint("");
      begun = true;
      say("It is raining.");
    },
    move(p) {
      if (raining || p.id < 0) to = p;
    },
    up() {
      raining = false;
      say("The rain has stopped.");
    },
    update(dt) {
      time += dt;
      rested = raining ? 0 : rested + dt;
      at = { x: near(at.x, to.x + 0.25 * Math.sin(time * 0.3), dt, 0.32), y: near(at.y, to.y + 0.15 * Math.sin(time * 0.23), dt, 0.32) };
      shown = near(shown, raining ? 1 : 0.62, dt, 0.6);
      cloud.set(at.x, at.y, 6.4, 0.04 * Math.sin(time * 0.2), shown * 0.85);
      cloud.body.visible = false;
      if (raining && (due -= dt) <= 0) {
        due = (stage.still ? 0.3 : 0.075) + random() * 0.09;
        drop();
      }
    },
    dispose() {
      cloud.dispose();
      shape.dispose();
    },
  };
}

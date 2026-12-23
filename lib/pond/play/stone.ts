import { BORDER } from "../floating";
import { clamp } from "../random";
import { PAPER } from "../sheet";
import { ahead, bezier, type Point } from "../way";
import { ease, near, sprite } from "./bits";
import { note } from "./sound";
import type { Play, Set, Touch } from "./stage";

/** Skip a stone. */
export async function open({ stage, sound, hint, say }: Set): Promise<Play> {
  await stage.load(["skipping-stone"]);
  const { half, school, random } = stage;
  const stone = sprite(stage, "skipping-stone", PAPER, 0.3, 6.9);
  const home = () => ({ x: 0, y: -half.y * (half.x > half.y ? 0.56 : 0.5) });
  let state: "ready" | "aiming" | "flying" | "sinking" | "gone" = "gone";
  let clock = 0;
  let at: Point = home();
  let turn = 0.3;
  let shown = 0;
  let way = Math.PI / 2;
  let fast = 0;
  let hop = 0;
  let hops = 0;
  let from: Point = at;
  let to: Point = at;
  let long = 0.5;
  let trail: (Touch & { t: number })[] = [];
  let time = 0;
  let thrown = false;
  let looking: { koi: (typeof school.koi)[number]; left: number } | null = null;

  const leap = () => {
    from = at;
    long = 0.56 * 0.88 ** hop;
    to = ahead(at, way, fast * long);
    fast *= 0.84;
    clock = 0;
  };
  const inside = (p: Point) => Math.abs(p.x) < half.x - 0.45 && Math.abs(p.y) < half.y - 0.45;

  const touch = () => {
    const power = 0.95 * 0.8 ** (hop - 1);
    stage.ring(at.x, at.y, power, hop > 4, 1.15);
    sound.plop(clamp(0.8 - 0.1 * hop, 0.15, 1), 0.13 * 0.84 ** hop);
    sound.tone(note(5 + hop), 0.035 * 0.9 ** hop, 1.4);
  };

  const sink = () => {
    state = "sinking";
    clock = 0;
    say(hops === 1 ? "It skipped once, and sank." : `It skipped ${hops} times, and sank.`);
    // Now and then somebody wants to know what that was.
    if (stage.still || looking || random() > 0.65) return;
    const koi = school.koi.filter((k) => !k.guided && k.sunk < 0.3).sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0];
    if (!koi) return;
    const toward = Math.atan2(at.y - koi.y, at.x - koi.x);
    const d = Math.hypot(at.x - koi.x, at.y - koi.y);
    const stop = ahead(at, toward + Math.PI, 0.28 * koi.length + 0.25);
    koi.follow({ path: bezier([koi, ahead(koi, koi.heading, Math.min(1.4, d * 0.4)), ahead(stop, toward + Math.PI, d * 0.35), stop]), speed: 1.7, nimble: 1.5 });
    looking = { koi, left: 6.5 };
  };

  const fling = (direction: number, speed: number) => {
    way = direction;
    // Hard enough to skip a few times, never so hard that it leaves the pond at once.
    const room = Math.min(Math.abs((half.x * 0.95 - Math.sign(Math.cos(way)) * at.x) / (Math.cos(way) || 1e-6)), Math.abs((half.y * 0.93 - Math.sign(Math.sin(way)) * at.y) / (Math.sin(way) || 1e-6)));
    fast = Math.min(clamp(speed, 2.9, 5.6), Math.max(room * 0.56, 2.2));
    hops = 0;
    hop = 0;
    state = "flying";
    if (!thrown) hint("");
    thrown = true;
    sound.rush(0.35, 1500, 0.02);
    leap();
  };

  hint("swipe to throw");
  return {
    down(p) {
      if (state !== "ready") return;
      trail = [{ ...p, t: time }];
      state = "aiming";
    },
    move(p) {
      if (state !== "aiming" || p.id !== trail[0].id) return;
      trail.push({ ...p, t: time });
      if (trail.length > 40) trail.splice(1, 1);
    },
    up(p) {
      if (state !== "aiming" || p.id !== trail[0].id) return;
      state = "ready";
      const h = home();
      if (p.id < 0) return fling(Math.atan2(p.y - h.y, p.x - h.x), 2.8 + 0.45 * Math.hypot(p.x - h.x, p.y - h.y));
      // Only the end of the swipe says how hard it was.
      const start = trail.findLast((q) => time - q.t > 0.13) ?? trail[0];
      const whole = Math.hypot(p.x - trail[0].x, p.y - trail[0].y);
      const d = Math.hypot(p.x - start.x, p.y - start.y);
      if (whole < 0.5) return hint("swipe to throw");
      const last = d > 0.15 ? start : trail[0];
      fling(Math.atan2(p.y - last.y, p.x - last.x), 2.5 + 0.22 * (Math.hypot(p.x - last.x, p.y - last.y) / Math.max(time - last.t, 0.05)));
    },
    update(dt) {
      time += dt;
      clock += dt;
      let high = 0;
      let size = 1;
      if (state === "gone") {
        shown = 0;
        if (clock > 0.9) {
          state = "ready";
          at = home();
          turn = random() * 0.8 - 0.4;
        }
      } else if (state === "ready" || state === "aiming") {
        shown = near(shown, 1, dt, 0.35);
        const h = home();
        const pull = state === "aiming" ? trail[trail.length - 1] : null;
        // It leans after the finger, but stays put until it is let go.
        const d = pull ? Math.hypot(pull.x - h.x, pull.y - h.y) : 0;
        const lean = Math.min(d * 0.16, 0.35);
        at = pull && d > 0.1 ? { x: near(at.x, h.x + ((pull.x - h.x) / d) * lean, dt, 0.1), y: near(at.y, h.y + ((pull.y - h.y) / d) * lean, dt, 0.1) } : { x: near(at.x, h.x, dt, 0.2), y: near(at.y, h.y, dt, 0.2) };
        high = state === "aiming" ? 0.25 : 0.05 + 0.04 * Math.sin(time * 1.1);
      } else if (state === "flying") {
        const t = clock / long;
        if (stage.still) {
          // Without travelling: it shows at each place it touches.
          shown = Math.sin(Math.min(t, 1) * Math.PI);
          at = to;
        } else {
          at = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
          high = 4 * t * (1 - t) * (hop === 0 ? 0.8 : 0.62 * 0.8 ** hop) + (hop === 0 ? 0.05 * (1 - t) : 0);
          turn -= dt * (5 + fast);
        }
        if (t >= 1) {
          at = to;
          if (!inside(at)) at = { x: clamp(at.x, -half.x + 0.45, half.x - 0.45), y: clamp(at.y, -half.y + 0.45, half.y - 0.45) };
          hop++;
          touch();
          if (fast < 1.35 || hop > 9 || !inside(to) || !inside(ahead(at, way, 0.5))) sink();
          else {
            hops++;
            leap();
          }
        }
      } else {
        // Down it goes, paler and smaller.
        const t = ease(clock / 1.5);
        shown = 1 - t;
        size = 1 - 0.35 * t;
        turn -= dt * 0.8 * (1 - t);
        if (clock > 1.7) {
          state = "gone";
          clock = 0;
        }
      }
      stone.lift = 0.1 + 0.75 * high;
      stone.set(at.x, at.y + 0.5 * high, 1.0 * BORDER * size * (1 + 0.28 * high), turn, shown, 0, 0.12 * high);
      if (looking && (looking.left -= dt) < 0) {
        looking.koi.follow(null);
        looking = null;
      }
    },
    dispose() {
      looking?.koi.follow(null);
      stone.dispose();
    },
  };
}

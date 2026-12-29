import { KoiView } from "../koi";
import { clamp } from "../random";
import type { Sprite } from "../sheet";
import { Swimmer } from "../swim";
import { ahead, bezier, type Point } from "../way";
import { ease, near, seen, sprite } from "./bits";
import { note } from "./sound";
import type { Play, Set } from "./stage";

const PADS = ["lily-pad-broad", "lily-pad-curled", "lily-pad-fresh", "lily-pad-medium", "lily-pad-young"];
const PAD = 0;
/** The part of a pad that hides what is under it, as a share of its size. */
const HIDES = 0.4;
/** And the part that still touches it. */
const TOUCHES = 0.47;

type Lily = Point & { art: string; size: number; turn: number; vx: number; vy: number; order: number; spin: number; sprite: Sprite };

/** Untangle the lilies, and a sleepy baby koi can swim off. */
export async function open({ stage, sound, hint, say, offer }: Set): Promise<Play> {
  const { half, random, school } = stage;
  // Any koi whose picture is already here can be the baby, but a bright one, so its tail can be seen.
  const bright = school.fish.map((f) => f.art).filter((a) => ["kohaku", "sanke", "ogon", "tancho", "platinum"].includes(a));
  const art = bright[Math.floor(random() * bright.length)] ?? "kohaku";
  await stage.load([...PADS, art, `${art}-shadow`]);
  const wide = half.x > half.y;
  const middle = { x: 0, y: 0.08 * half.y };
  const long = 1.75;
  const koi = new Swimmer({ length: long, depth: 0.3, pace: 0.9, curiosity: 0 }, random);
  koi.setBounds(half.x + 6, half.y + 6);
  const view = new KoiView(koi, stage.strip, stage.picture(art), stage.picture(`${art}-shadow`), stage.shared, { order: 3.5 });
  stage.scene.add(view.shade, view.body);
  stage.clear({ ...middle, halfWidth: Math.min(half.x - 0.6, 3.6), halfHeight: 3 });

  let lilies: Lily[] = [];
  let state: "asleep" | "waking" | "swimming" | "gone" = "asleep";
  let clock = 0;
  let time = 0;
  let shown = 0;
  let bed = { ...middle, heading: 0 };
  let held: { lily: Lily; id: number; dx: number; dy: number; x: number; y: number } | null = null;
  let top = 0;
  let once = false;

  const body = (from = 0, to = 0.56) => Array.from({ length: 7 }, (_, i) => ahead(bed, bed.heading, long * (0.28 - (from + ((to - from) * i) / 6))));
  const over = (p: Point, l: Point & { size: number }, share = HIDES) => Math.hypot(p.x - l.x, p.y - l.y) < l.size * share;

  /** A new tangle: all of the koi hidden but the tip of its tail. There is always open water to move them to. */
  const tangle = () => {
    lilies.forEach((l) => l.sprite.dispose());
    const many = 6 + Math.floor(random() * 3);
    let best: Omit<Lily, "sprite">[] = [];
    let least = Infinity;
    for (let n = 0; n < 900 && least > 0; n++) {
      bed = { ...middle, heading: random() * Math.PI * 2 };
      const hidden = body();
      const tips = [0.78, 0.88, 1].map((u) => ahead(bed, bed.heading, long * (0.28 - u)));
      const some = Array.from({ length: many }, (_, i) => {
        const at = i < 4 ? hidden[Math.round((i / 3) * 5)] : ahead(bed, bed.heading + (random() - 0.5) * 2.8, 0.3 + 0.8 * random());
        return { art: PADS[(i + n) % PADS.length], size: (wide ? 1.75 : 1.6) + 0.6 * random(), turn: random() * 6.28, x: at.x + (random() - 0.5) * 0.7, y: at.y + (random() - 0.5) * 0.7, vx: 0, vy: 0, order: i, spin: 0 };
      });
      const open = hidden.filter((p) => !some.some((l) => over(p, l))).length + 4 * some.filter((l) => tips.some((tip) => over(tip, l, 0.52))).length;
      if (open < least) {
        least = open;
        best = some;
      }
    }
    lilies = best.map((l) => ({ ...l, sprite: sprite(stage, l.art, PAD, 0.36, 6.7 + l.order * 0.03) }));
    top = many;
    koi.follow(null);
    koi.place(bed.x, bed.y, bed.heading);
    koi.shown = 1;
    koi.dive = 0;
    state = "asleep";
    clock = 0;
    shown = 0;
    held = null;
    offer(null);
    say(`${many} lily pads, and a small tail peeking out.`);
  };

  const wake = () => {
    state = "waking";
    clock = 0;
    held = null;
    hint("");
    say("It is free. The baby koi wakes, circles once, and swims off.");
    sound.tone(note(7), 0.05, 2);
    setTimeout(() => sound.tone(note(9), 0.05, 2.2), 260);
    setTimeout(() => sound.tone(note(12), 0.045, 2.6), 560);
  };
  const swimOff = () => {
    state = "swimming";
    clock = 0;
    const side = random() < 0.5 ? 1 : -1;
    const r = 1.35;
    // Once round, beginning the way it lies, and then away to the nearer side.
    const heart = ahead(bed, bed.heading + (side * Math.PI) / 2, r);
    const start = Math.atan2(bed.y - heart.y, bed.x - heart.x);
    const ring = Array.from({ length: 90 }, (_, i) => ({ x: heart.x + Math.cos(start + side * (i / 90) * 2 * Math.PI) * r * (1 + 0.12 * Math.sin((i / 90) * Math.PI)), y: heart.y + Math.sin(start + side * (i / 90) * 2 * Math.PI) * r }));
    const out = { x: (Math.cos(bed.heading) >= 0 ? 1 : -1) * (half.x + 2.5), y: heart.y + Math.sin(bed.heading) * 2 };
    koi.follow({ path: [...ring, ...bezier([bed, ahead(bed, bed.heading, 2), { x: out.x * 0.5, y: out.y }, out])], speed: 1.55, nimble: 1.6, effort: 0.75 });
  };

  tangle();
  hint("slide the lilies apart");
  return {
    down(p) {
      if (state !== "asleep" || held) return;
      const lily = lilies.filter((l) => Math.hypot(p.x - l.x, p.y - l.y) < l.size * 0.5).sort((a, b) => b.order - a.order)[0];
      if (!lily) return;
      held = { lily, id: p.id, dx: lily.x - p.x, dy: lily.y - p.y, x: p.x, y: p.y };
      lily.order = ++top;
      lily.sprite.order = 6.7 + Math.min(top * 0.03, 1.2);
      sound.plop(0.35, 0.03);
      if (p.id < 0) say("You have hold of a lily.");
    },
    move(p) {
      if (held && p.id === held.id) Object.assign(held, { x: p.x, y: p.y });
    },
    up(p) {
      if (!held || p.id !== held.id) return;
      if (p.id < 0) say("Let go.");
      held = null;
    },
    update(dt) {
      time += dt;
      clock += dt;
      shown = near(shown, state === "gone" ? 0 : 1, dt, 0.5);
      if (held) {
        const { lily } = held;
        const [x, y] = [clamp(held.x + held.dx, -half.x + 0.4, half.x - 0.4), clamp(held.y + held.dy, -half.y + 0.9, half.y - 0.4)];
        // A pad is heavy with water, so it comes after the hand.
        const [nx, ny] = [near(lily.x, x, dt, 0.09), near(lily.y, y, dt, 0.09)];
        lily.vx = clamp((nx - lily.x) / dt, -5, 5);
        lily.vy = clamp((ny - lily.y) / dt, -5, 5);
        lily.x = nx;
        lily.y = ny;
        lily.spin = near(lily.spin, 0.12 * (held.dx * lily.vy - held.dy * lily.vx), dt, 0.2);
        // Its stem tugs a little at the ones it lies against.
        for (const o of lilies) {
          const d = Math.hypot(o.x - lily.x, o.y - lily.y);
          const close = 1 - d / ((o.size + lily.size) * 0.34);
          if (o === lily || close <= 0) continue;
          o.vx = near(o.vx, lily.vx * 0.3 * close, dt, 0.18);
          o.vy = near(o.vy, lily.vy * 0.3 * close, dt, 0.18);
        }
        if (Math.hypot(lily.vx, lily.vy) > 1.2 && random() < dt * 2) stage.ring(lily.x, lily.y, 0.25, true, 1.2);
      }
      for (const l of lilies) {
        if (l !== held?.lily) {
          l.x = clamp(l.x + l.vx * dt, -half.x + 0.4, half.x - 0.4);
          l.y = clamp(l.y + l.vy * dt, -half.y + 0.9, half.y - 0.4);
          l.vx = near(l.vx, 0, dt, 0.5);
          l.vy = near(l.vy, 0, dt, 0.5);
          l.spin = near(l.spin, 0, dt, 0.6);
        }
        l.turn += l.spin * dt;
        l.sprite.set(l.x, l.y, seen(l.size) * (l === held?.lily ? 1.03 : 1), l.turn + 0.03 * Math.sin(time * 0.5 + l.order), shown, 0.04 * Math.sin(time * 0.7 + l.order), 0.04 * Math.cos(time * 0.6 + l.order));
      }

      if (state === "asleep") {
        koi.ride(bed, 0.05, 0.1, dt);
        if (clock > 0.5 && body().every((p) => !lilies.some((l) => over(p, l, TOUCHES)))) {
          if (!once) hint("");
          once = true;
          wake();
        }
      } else if (state === "waking") {
        koi.ride(bed, 0.1, 0.1 + 0.7 * ease(clock / 1.1), dt);
        if (clock > 0.4 && clock - dt <= 0.4) stage.ring(bed.x, bed.y, 0.6);
        if (clock > 1.2) stage.still ? (state = "swimming") : swimOff();
        if (state === "swimming") clock = 0;
      } else if (state === "swimming") {
        if (stage.still) koi.dive = clamp(clock / 1.5, 0, 1);
        else koi.update(dt, { koi: [koi], visitor: null });
        if (stage.still ? clock > 1.8 : koi.arrived || clock > 14 || Math.abs(koi.x) > half.x + 1.8) {
          state = "gone";
          clock = 0;
          offer("another tangle", () => {
            tangle();
            hint("slide the lilies apart");
          });
        }
      }
      koi.shown = state === "gone" ? 0 : shown;
      if (state === "gone") view.hide();
      else view.sync();
    },
    dispose() {
      lilies.forEach((l) => l.sprite.dispose());
      view.shade.removeFromParent();
      view.body.removeFromParent();
      view.dispose();
    },
  };
}

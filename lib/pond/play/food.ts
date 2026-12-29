import { BORDER } from "../floating";
import { clamp } from "../random";
import { PAPER, type Sprite } from "../sheet";
import { PIVOT, type Swimmer } from "../swim";
import { ahead, bezier, type Point } from "../way";
import { drawn, near, seen, sprite } from "./bits";
import { note } from "./sound";
import type { Play, Set } from "./stage";

type Pellet = Point & { sprite: Sprite; age: number; wait: number; gone: number; landed: boolean; kept: boolean; size: number; turn: number };
/** Greedy comes first and takes the most; shy waits until there is room; late arrives when it is nearly over. */
type Nature = "usual" | "greedy" | "shy" | "late";
type Eater = { koi: Swimmer; nature: Nature; slow: number; to: Pellet | null; planned: number; full: number; away: Point | null };
type Drop = Point & { sprite: Sprite; vx: number; vy: number; age: number };

const MOST = 26;
const SPEED: Record<Nature, number> = { usual: 2.2, greedy: 3.3, shy: 2.5, late: 1.7 };

/** Feed the koi. */
export async function open({ stage, sound, hint, say }: Set): Promise<Play> {
  await stage.load(["food-bowl"]);
  const { random, school, half } = stage;
  const crumb = drawn(64, (pen, s) => {
    const g = pen.createRadialGradient(s * 0.42, s * 0.38, s * 0.03, s / 2, s / 2, s * 0.42);
    g.addColorStop(0, "#c58f55");
    g.addColorStop(0.6, "#94602f");
    g.addColorStop(1, "#64401f");
    pen.fillStyle = g;
    pen.arc(s / 2, s / 2, s * 0.42, 0, 7);
    pen.fill();
  });
  const bead = drawn(32, (pen, s) => {
    const g = pen.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, "rgb(240 255 252 / 90%)");
    g.addColorStop(0.5, "rgb(214 245 242 / 60%)");
    g.addColorStop(1, "rgb(214 245 242 / 0%)");
    pen.fillStyle = g;
    pen.fillRect(0, 0, s, s);
  });
  const bowl = sprite(stage, "food-bowl", PAPER, 0.5, 6.9);
  const wide = half.x > half.y;
  const bowlAt = () => ({ x: half.x * (wide ? 0.4 : 0.45), y: -half.y * (wide ? 0.62 : 0.42) });
  let shown = 0;
  let tip = 0;
  let lean = 0;

  const pellets: Pellet[] = Array.from({ length: MOST }, () => ({ sprite: sprite(stage, crumb, PAPER, 0.05, 4.3), x: 0, y: 0, age: 0, wait: 0, gone: 1, landed: true, kept: false, size: 0.13, turn: 0 }));
  const drops: Drop[] = Array.from({ length: 22 }, () => ({ sprite: sprite(stage, bead, PAPER, 0.12, 6.5), x: 0, y: 0, vx: 0, vy: 0, age: 9 }));

  // Who is who is different each time.
  const natures = school.koi.map((_, i) => i).sort(() => random() - 0.5);
  const grown = natures.filter((i) => school.fish[i].length > 2);
  const [greedy, late, shy] = [...grown, ...natures];
  const eaters: Eater[] = school.koi.map((koi, i) => ({
    koi, slow: 0.4 + random() * 1.1, to: null, planned: 0, full: 0, away: null,
    nature: i === greedy ? "greedy" : i === late ? "late" : i === shy ? "shy" : "usual",
  }));

  let sinceDrop = 0;
  let calmFor = 0;
  let served = false;

  const here = () => pellets.filter((p) => p.gone === 0 && p.landed);
  const mouthOf = (k: Swimmer) => ahead(k, k.heading, PIVOT * k.length);

  const splash = (at: Point, much: number) => {
    let n = Math.round(2 + 3 * much);
    for (const d of drops) {
      if (d.age < 1 || n-- <= 0) continue;
      const way = random() * Math.PI * 2;
      const fast = (0.7 + random()) * (0.7 + 0.6 * much);
      Object.assign(d, { x: at.x, y: at.y, vx: Math.cos(way) * fast, vy: Math.sin(way) * fast + 0.5, age: 0 });
    }
  };

  const drop = (at: Point) => {
    if (!served) hint("");
    served = true;
    sinceDrop = 0;
    let n = 4 + Math.floor(random() * 2);
    const from = bowlAt();
    lean = Math.sign(at.x - from.x) || 1;
    tip = 1;
    const free = pellets.filter((p) => p.gone >= 1);
    // The furthest crumb of each handful is left for whoever comes late.
    let last: Pellet | null = null;
    for (const p of free) {
      if (n-- <= 0) break;
      const way = random() * Math.PI * 2;
      const far = 0.15 + 0.6 * Math.sqrt(random());
      Object.assign(p, { x: clamp(at.x + Math.cos(way) * far, -half.x + 0.4, half.x - 0.4), y: clamp(at.y + Math.sin(way) * far, -half.y + 0.4, half.y - 0.4), age: 0, wait: random() * 0.35, gone: 0, landed: false, kept: false, size: 0.11 + random() * 0.05, turn: random() * 6 });
      last = p;
    }
    if (last) last.kept = true;
    if (!free.length) return say("They still have plenty.");
    say("Some food falls. The koi are coming.");
  };

  /** A smooth way from where it is, facing where it faces, to have its mouth there. */
  const plan = (e: Eater, to: Point) => {
    const { koi } = e;
    const d = Math.hypot(to.x - koi.x, to.y - koi.y);
    const way = Math.atan2(to.y - koi.y, to.x - koi.x);
    const off = Math.cos(way - koi.heading);
    const path = bezier([koi, ahead(koi, koi.heading, Math.min(0.35 * d, 1.1)), ahead(to, way + Math.PI, 0.35 * d), ahead(to, way, 0.5)], 40);
    koi.follow({ path, speed: SPEED[e.nature] * (0.4 + 0.6 * clamp(0.4 + off, 0, 1)) * clamp(0.35 + d / 2.4, 0.4, 1), nimble: 2.3, effort: 0.8 });
  };

  const eat = (e: Eater, p: Pellet) => {
    p.gone = 0.001;
    e.to = null;
    e.planned = 0;
    e.koi.mouth = 1;
    const much = e.nature === "greedy" ? 1 : 0.5;
    stage.ring(p.x, p.y, 0.4 + 0.3 * much, true, 1.3);
    if (!stage.still) splash(p, much);
    sound.plop(0.25 + 0.2 * random(), 0.05);
    if (random() < 0.4) sound.tone(note(8 + Math.floor(random() * 6)), 0.02, 0.9);
    if (e.nature === "shy") {
      // Got one! And away again.
      e.full = 4;
      const way = Math.atan2(e.koi.y - p.y, e.koi.x - p.x);
      e.away = { x: clamp(p.x + Math.cos(way) * 4, -half.x * 0.8, half.x * 0.8), y: clamp(p.y + Math.sin(way) * 4, -half.y * 0.75, half.y * 0.75) };
    } else e.full = e.nature === "greedy" ? 0 : 0.5 + random() * 0.9;
  };

  /** With less movement, a koi is simply there, and the crumb is gone. */
  const quietly = (dt: number, food: Pellet[]) => {
    eaters.forEach((e, i) => {
      const { koi } = e;
      if (e.full > 0) {
        e.full -= dt;
        koi.dive = near(koi.dive, 0, dt, 0.5);
        return;
      }
      const p = sinceDrop > 0.6 + i * 0.9 ? food[0] : null;
      if (!p) return void (koi.dive = near(koi.dive, 0, dt, 0.5));
      koi.dive = Math.min(koi.dive + dt / 0.7, 1);
      if (koi.dive < 1) return;
      const heading = random() * Math.PI * 2;
      const at = ahead(p, heading + Math.PI, PIVOT * koi.length);
      koi.place(at.x, at.y, heading);
      p.gone = 0.001;
      e.full = 5;
    });
  };

  hint("tap to drop some food");
  return {
    down: drop,
    update(dt) {
      sinceDrop += dt;
      shown = near(shown, 1, dt, 0.5);
      tip = near(tip, 0, dt, 0.45);
      const b = bowlAt();
      bowl.set(b.x, b.y, 1.75 * BORDER, 0.1 + 0.05 * Math.sin(sinceDrop * 0.6) - 0.25 * tip * lean, shown, -0.35 * tip * lean, 0.2 * tip);

      for (const p of pellets) {
        if (p.gone >= 1) {
          p.sprite.set(0, 0, 1, 0, 0);
          continue;
        }
        p.age += dt;
        const t = p.age - p.wait;
        if (!p.landed && t > 0.32) {
          p.landed = true;
          stage.ring(p.x, p.y, 0.32, true, 1.4);
          sound.plop(0, 0.035);
        }
        if (p.gone > 0) p.gone = Math.min(p.gone + dt / 0.22, 1);
        const fall = clamp(1 - t / 0.32, 0, 1);
        p.x += 0.02 * Math.sin(p.age + p.turn) * dt;
        p.sprite.set(p.x, p.y + 0.5 * fall, seen(p.size) * (1 + 0.9 * fall) * (1 - 0.6 * p.gone), p.turn, t < 0 ? 0 : (1 - p.gone) * clamp(t / 0.08, 0, 1));
      }
      for (const d of drops) {
        d.age += dt;
        const t = d.age / 0.5;
        if (t >= 1) {
          d.sprite.set(0, 0, 1, 0, 0);
          continue;
        }
        d.vy -= 2.6 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.sprite.set(d.x, d.y, 0.17 * (1 - 0.4 * t), 0, 0.9 * (1 - t));
      }

      const food = here();
      if (stage.still) return quietly(dt, food);
      calmFor = food.length ? 0 : calmFor + dt;
      const heart = food.length ? { x: food.reduce((s, p) => s + p.x, 0) / food.length, y: food.reduce((s, p) => s + p.y, 0) / food.length } : null;
      for (const e of eaters) {
        const { koi, nature } = e;
        koi.mouth = near(koi.mouth, 0, dt, 0.22);
        e.full -= dt;
        e.planned -= dt;
        if (e.away) {
          if (e.planned <= 0) {
            plan(e, e.away);
            e.planned = 3;
          }
          if (Math.hypot(koi.x - e.away.x, koi.y - e.away.y) < 1.2 || e.full < 0) {
            e.away = null;
            e.planned = 0;
            koi.follow(null);
          }
          continue;
        }
        if (!heart) {
          e.to = null;
          if (calmFor > 1.2 && koi.guided) koi.follow(null);
          continue;
        }
        const waits = nature === "greedy" ? 0.15 : nature === "late" ? 4.2 : nature === "shy" ? 1.2 : e.slow;
        if (sinceDrop < waits && !koi.guided) continue;
        if (e.full > 0) continue;
        const m = mouthOf(koi);
        if (e.to && (e.to.gone > 0 || !e.to.landed)) e.to = null;
        const mine = food.filter((p) => (nature === "late" ? true : !p.kept || sinceDrop > 9));
        if (!e.to) {
          // Each looks for the nearest crumb that nobody closer is after; the greedy one does not look around.
          const cost = (p: Pellet) => Math.hypot(p.x - m.x, p.y - m.y) + (nature === "greedy" ? 0 : 1.1 * eaters.filter((o) => o !== e && o.to === p).length) - (nature === "late" && p.kept ? 3 : 0);
          e.to = mine.sort((a, b) => cost(a) - cost(b))[0] ?? null;
          e.planned = 0;
        }
        const crowd = e.to ? eaters.filter((o) => o !== e && Math.hypot(o.koi.x - e.to!.x, o.koi.y - e.to!.y) < 1.7).length : 0;
        if (!e.to || (nature === "shy" && crowd > 1)) {
          // It keeps a little way off, and watches.
          if (e.planned <= 0) {
            const way = Math.atan2(koi.y - heart.y, koi.x - heart.x) + 0.5;
            const at = ahead(heart, way, 2.9);
            plan(e, { x: clamp(at.x, -half.x * 0.85, half.x * 0.85), y: clamp(at.y, -half.y * 0.8, half.y * 0.8) });
            koi.follow({ path: bezier([koi, ahead(koi, koi.heading, 0.8), at, at], 40), speed: 0.8, nimble: 1.4 });
            e.planned = 1.6;
          }
          e.to = null;
          continue;
        }
        const far = Math.hypot(e.to.x - m.x, e.to.y - m.y);
        if (far < 0.75) koi.mouth = near(koi.mouth, 1, dt, 0.07);
        if (far < 0.2 + 0.05 * koi.length) eat(e, e.to);
        else if (e.planned <= 0) {
          plan(e, e.to);
          e.planned = far < 1.5 ? 0.22 : 0.5;
        }
      }
      // Two heads in the same place: a soft bump, and they part a little.
      for (let i = 0; i < eaters.length; i++)
        for (let j = 0; j < i; j++) {
          const [a, b] = [eaters[i].koi, eaters[j].koi];
          if (!a.guided && !b.guided) continue;
          const [p, q] = [mouthOf(a), mouthOf(b)];
          const d = Math.hypot(p.x - q.x, p.y - q.y);
          const room = 0.1 * (a.length + b.length) + 0.12;
          if (d > room) continue;
          const push = ((room - d) / room) * 1.5 * dt;
          const [x, y] = [(p.x - q.x) / (d || 1), (p.y - q.y) / (d || 1)];
          a.x += x * push;
          a.y += y * push;
          b.x -= x * push;
          b.y -= y * push;
        }
    },
    dispose() {
      for (const { koi } of eaters) {
        koi.mouth = 0;
        koi.follow(null);
        if (stage.still) koi.dive = 0;
      }
      [bowl, ...pellets.map((p) => p.sprite), ...drops.map((d) => d.sprite)].forEach((s) => s.dispose());
      crumb.dispose();
      bead.dispose();
    },
  };
}

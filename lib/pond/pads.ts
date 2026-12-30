import type { Floating } from "./floating";
import type { Clearing } from "./keep";
import { clamp } from "./random";
import type { School } from "./school";
import type { Swimmer } from "./swim";
import type { Point } from "./way";

/** Part of two pads may lie over each other before they push. */
const SOFT = 0.88;
/** Room between a pad and any words. */
const ROOM = 0.14;
/** How long it glides once it is let go, in seconds. */
const GLIDE = 0.5;
/** And never faster than this then, however it was thrown. */
const THROWN = 2.6;

type Held = { item: Floating; to: Point; grip: Point };

/** From a point to the nearest side of these words; 0 inside them. */
const toEdge = (c: Clearing, x: number, y: number) => Math.hypot(Math.max(Math.abs(x - c.x) - c.halfWidth, 0), Math.max(Math.abs(y - c.y) - c.halfHeight, 0));

/**
 * The lily pads and lotuses as things that can be moved: they follow a finger with a little weight,
 * glide on, push others softly, and stay where they are left. Words come first: whatever would lie
 * over them drifts aside.
 */
export class Pads {
  private held: Held | null = null;
  private half: Point = { x: 1, y: 1 };
  /** Pads that lie on each other already, as they were placed. They only push once they have been apart. */
  private together = new Set<string>();
  private told = new Set<Swimmer>();
  private look = 0;
  /** Links at the lower bank, over everything else. The plants there go up together until these are free. */
  foot: Clearing[] = [];
  private wake = 0;
  private goals = new Map<Floating, Point>();
  private items: Floating[];

  constructor(floats: Floating[], private school: School, private ring: (x: number, y: number, power: number) => void) {
    this.items = floats.filter((f) => f.piece.kind !== "petal");
  }

  private get here() {
    return this.items.filter((f) => f.there);
  }

  resize(halfWidth: number, halfHeight: number) {
    this.release();
    this.half = { x: halfWidth, y: halfHeight };
    this.together.clear();
    const { here } = this;
    here.forEach((a, i) => here.slice(i + 1).forEach((b) => this.touching(a, b) > 0 && this.together.add(this.pair(a, b))));
    for (const f of here) f.on = f.piece.kind === "lotus" ? this.under(f) : null;
  }

  private pair(a: Floating, b: Floating) {
    return `${this.items.indexOf(a)}-${this.items.indexOf(b)}`;
  }

  /** How far two of the same kind lie over each other; flowers float above the leaves. */
  private touching(a: Floating, b: Floating) {
    if (a.piece.kind !== b.piece.kind) return 0;
    return Math.max((a.reach + b.reach) * SOFT - Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y), 0);
  }

  /** The topmost pad this flower rests on. */
  private under(flower: Floating) {
    const { x, y } = flower.at;
    const pads = this.here.filter((p) => p.piece.kind === "pad" && Math.hypot(p.at.x - x, p.at.y - y) < p.reach * 0.85);
    return pads.sort((a, b) => b.body.renderOrder - a.body.renderOrder)[0] ?? null;
  }

  /** The pads a koi can slip under, wherever they are now. */
  get spots() {
    return this.here
      .filter((f) => f.piece.kind === "pad")
      .map((f) => ({ ...f.at, size: f.piece.size }))
      .filter((p) => Math.abs(p.x) < this.half.x - 0.5 && Math.abs(p.y) < this.half.y - 0.4);
  }

  /** Every leaf and flower: where it is, and how far it reaches from its middle. */
  get plants() {
    return this.here.map((f) => ({ ...f.at, reach: f.reach + 0.12 }));
  }

  /** What a finger here would take hold of. */
  at({ x, y }: Point) {
    const hit = this.here.filter((f) => Math.hypot(f.at.x - x, f.at.y - y) < f.reach * (f.piece.kind === "lotus" ? 0.8 : 0.93));
    return hit.sort((a, b) => b.body.renderOrder - a.body.renderOrder)[0] ?? null;
  }

  get holding() {
    return this.held !== null;
  }

  grab(item: Floating, at: Point) {
    const { x, y } = item.at;
    // Where it is now is where it belongs, so it never jumps.
    item.homeX = x;
    item.homeY = y;
    item.asideX = item.asideY = 0;
    for (const flower of this.here) {
      if (flower.on !== item) continue;
      flower.homeY += flower.lifted;
      flower.lifted = 0;
    }
    item.lifted = 0;
    item.moved = true;
    item.on = null;
    this.held = { item, to: { x, y }, grip: { x: at.x - x, y: at.y - y } };
    this.told.clear();
    this.wake = 0;
    this.ring(x, y, 0.75);
    this.wakeKoi(item);
  }

  move(at: Point) {
    const { held, half } = this;
    if (held) held.to = { x: clamp(at.x - held.grip.x, -half.x, half.x), y: clamp(at.y - held.grip.y, -half.y, half.y) };
  }

  release() {
    const { held } = this;
    this.held = null;
    if (!held) return;
    const { item } = held;
    const much = Math.min(THROWN / (Math.hypot(item.velocityX, item.velocityY) || 1), 1);
    item.velocityX *= much;
    item.velocityY *= much;
    if (item.piece.kind === "lotus") item.on = this.under(item);
    this.look = 0;
  }

  /** Whoever rests under it swims out. */
  private wakeKoi(item: Floating) {
    const { x, y } = item.at;
    for (const k of this.school.koi) {
      if (this.told.has(k) || k.guided || k.ridden || k.sunk > 0.4) continue;
      const mid = { x: k.x - Math.cos(k.heading) * k.length * 0.15, y: k.y - Math.sin(k.heading) * k.length * 0.15 };
      if (Math.hypot(mid.x - x, mid.y - y) > item.reach + 0.25) continue;
      this.told.add(k);
      k.startle(x, y, 0.55);
    }
  }

  /** How far this one has to go to be clear of all of these, by the shortest way. */
  private wayClear(item: Floating, from: Point, texts: Clearing[]): Point {
    const need = item.reach * 0.94 + ROOM;
    const over = (x: number, y: number) => texts.reduce((sum, t) => sum + Math.max(need - toEdge(t, x, y), 0), 0);
    let least = over(from.x, from.y);
    if (least === 0) return { x: 0, y: 0 };
    let best = { x: 0, y: 0 };
    // It may lie partly beyond the edge, as the others do.
    const most = { x: this.half.x + item.reach * 0.2, y: this.half.y + item.reach * 0.2 };
    for (let far = 0.2; far < 2 * this.half.y + 2 && least > 0; far += 0.2) {
      let here = least;
      for (let n = 0; n < 32; n++) {
        const [dx, dy] = [Math.cos((n / 32) * Math.PI * 2) * far, Math.sin((n / 32) * Math.PI * 2) * far];
        if (Math.abs(from.x + dx) > most.x || Math.abs(from.y + dy) > most.y) continue;
        const now = over(from.x + dx, from.y + dy);
        if (now < here - 1e-6) [here, best] = [now, { x: dx, y: dy }];
      }
      least = here;
    }
    return best;
  }

  /** Moves the plants at the lower bank up from the links there, or back; at once without a time. */
  lift(dt = Infinity) {
    const { foot, half, here } = this;
    if (!foot.length && here.every((f) => !f.lifted)) return;
    const k = 1 - Math.exp(-dt / 0.45);
    for (const side of [-1, 1]) {
      // Each corner goes up as one, so every flower stays on its leaf.
      const group = here.filter((f) => (f.at.x < 0 ? -1 : 1) === side && f.at.y - f.lifted < -half.y * 0.4);
      const least = (f: Floating) => {
        const { x, y } = f.at;
        const need = f.reach + ROOM;
        return Math.max(0, ...foot.map((t) => {
          const across = Math.max(Math.abs(x - t.x) - t.halfWidth, 0);
          return across < need ? t.y + t.halfHeight + Math.sqrt(need ** 2 - across ** 2) - (y - f.lifted) : 0;
        }));
      };
      const up = Math.max(0, ...group.map(least));
      for (const f of group) {
        f.lifted += (up - f.lifted) * k;
        if (!up && f.lifted < 0.002) f.lifted = 0;
      }
    }
  }

  /** Every step. The texts are the page's words, and also is whatever other water is needed now. */
  update(dt: number, texts: Clearing[], also: Clearing | null) {
    const { held, half, here } = this;
    const before = here.map((f) => f.at);
    if (held) {
      const { item, to } = held;
      const heft = 0.45 + item.reach * 0.55;
      const pull = 30 / heft;
      const slow = 2 * Math.sqrt(pull);
      const [wasX, wasY] = [item.velocityX, item.velocityY];
      item.velocityX += ((to.x - item.homeX) * pull - item.velocityX * slow) * dt;
      item.velocityY += ((to.y - item.homeY) * pull - item.velocityY * slow) * dt;
      // Held by its rim, it swings round a little.
      const twist = (held.grip.x * (item.velocityY - wasY) - held.grip.y * (item.velocityX - wasX)) / (1.4 * item.reach ** 2 + 0.5);
      item.swing = clamp(item.swing + twist * 0.35, -0.9, 0.9);
    }
    for (const f of here) {
      const speed = Math.hypot(f.velocityX, f.velocityY);
      f.swing *= Math.exp(-dt / 0.7);
      if (speed < 0.004 && held?.item !== f) {
        f.velocityX = f.velocityY = 0;
        continue;
      }
      f.homeX += f.velocityX * dt;
      f.homeY += f.velocityY * dt;
      if (held?.item !== f) {
        const slow = Math.exp(-dt / GLIDE);
        f.velocityX *= slow;
        f.velocityY *= slow;
      }
      for (const [home, velocity, edge] of [["homeX", "velocityX", half.x], ["homeY", "velocityY", half.y]] as const) {
        if (Math.abs(f[home]) <= edge) continue;
        f[home] = clamp(f[home], -edge, edge);
        f[velocity] = 0;
      }
    }
    if (held || here.some((f) => f.velocityX || f.velocityY)) this.push(dt, here);

    // Words come first. Looked for now and then; the going aside is slow anyway.
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.15;
      const all = also ? [...texts, also] : texts;
      for (const f of here) {
        if (!f.moved || f.on || held?.item === f) this.goals.delete(f);
        else {
          const goal = this.wayClear(f, { x: f.homeX, y: f.homeY }, all);
          // Come to rest on a word, it belongs beside it from now on.
          if (this.fresh.has(f) && Math.hypot(f.velocityX, f.velocityY) < 0.3) {
            this.fresh.delete(f);
            f.homeX += goal.x;
            f.homeY += goal.y;
            f.asideX -= goal.x;
            f.asideY -= goal.y;
            this.goals.set(f, { x: 0, y: 0 });
          } else this.goals.set(f, goal);
        }
      }
    }
    if (held) this.fresh.add(held.item);
    for (const f of here) {
      const goal = this.goals.get(f) ?? { x: 0, y: 0 };
      if (held?.item === f || f.on || (!f.asideX && !f.asideY && !goal.x && !goal.y)) continue;
      const k = 1 - Math.exp(-dt / 0.9);
      f.asideX += (goal.x - f.asideX) * k;
      f.asideY += (goal.y - f.asideY) * k;
    }

    // Flowers go where their pads go.
    here.forEach((f, i) => {
      if (f.piece.kind !== "pad") return;
      const [x, y] = [f.at.x - before[i].x, f.at.y - before[i].y];
      if (!x && !y) return;
      for (const flower of here) {
        if (flower.on !== f) continue;
        flower.homeX += x;
        flower.homeY += y;
        flower.moved = true;
      }
    });

    this.lift(dt);

    // Ripples behind whatever is on its way.
    this.wake -= dt;
    const quick = here.filter((f) => Math.hypot(f.velocityX, f.velocityY) > 0.45);
    for (const f of quick) this.wakeKoi(f);
    if (this.wake > 0 || !quick.length) return;
    const f = held && quick.includes(held.item) ? held.item : quick[0];
    const speed = Math.hypot(f.velocityX, f.velocityY);
    this.wake = clamp(0.75 / speed, 0.24, 0.6);
    // At the side that parts the water.
    this.ring(f.at.x + (f.velocityX / speed) * f.reach * 0.55, f.at.y + (f.velocityY / speed) * f.reach * 0.55, clamp(speed * 0.28, 0.25, 0.8));
  }
  /** Just let go, and not yet come to rest. */
  private fresh = new Set<Floating>();

  /** Pads that meet push each other softly, the larger one less. */
  private push(dt: number, here: Floating[]) {
    for (let i = 0; i < here.length; i++)
      for (let n = i + 1; n < here.length; n++) {
        const [a, b] = [here[i], here[n]];
        const deep = this.touching(a, b);
        const name = this.pair(a, b);
        if (deep === 0) {
          this.together.delete(name);
          continue;
        }
        if (this.together.has(name)) continue;
        const [x, y] = [b.at.x - a.at.x, b.at.y - a.at.y];
        const d = Math.hypot(x, y) || 1;
        const [nx, ny] = [x / d, y / d];
        const closing = Math.max((a.velocityX - b.velocityX) * nx + (a.velocityY - b.velocityY) * ny, 0);
        const force = (deep * 26 + closing * 5) * dt;
        const [ma, mb] = [a.reach ** 2, b.reach ** 2];
        for (const [f, way, share] of [[a, -1, mb / (ma + mb)], [b, 1, ma / (ma + mb)]] as const) {
          // Whoever holds one is stronger than the water.
          const give = this.held?.item === f ? 0.35 : 1;
          f.velocityX += nx * way * force * share * 2 * give;
          f.velocityY += ny * way * force * share * 2 * give;
          f.on = f.piece.kind === "lotus" && f.on && Math.hypot(f.velocityX, f.velocityY) > 0.3 ? null : f.on;
          if (this.held?.item !== f) this.fresh.add(f);
          f.moved = true;
        }
        if (closing > 0.5 && deep < 0.12) this.ring(a.at.x + nx * a.reach, a.at.y + ny * a.reach, clamp(closing * 0.3, 0.2, 0.7));
      }
  }

  /** Without movement: be there at once, beside any words. */
  settle(texts: Clearing[], also: Clearing | null) {
    const { held, here } = this;
    if (held) {
      const [x, y] = [held.to.x - held.item.homeX, held.to.y - held.item.homeY];
      held.item.homeX = held.to.x;
      held.item.homeY = held.to.y;
      for (const flower of here) {
        if (flower.on !== held.item) continue;
        flower.homeX += x;
        flower.homeY += y;
        flower.moved = true;
      }
      return;
    }
    const all = also ? [...texts, also] : texts;
    for (const f of here) {
      if (!f.moved || f.on) continue;
      const goal = this.wayClear(f, { x: f.homeX, y: f.homeY }, all);
      for (const one of [f, ...here.filter((o) => o.on === f)]) {
        one.homeX += goal.x;
        one.homeY += goal.y;
      }
    }
  }
}

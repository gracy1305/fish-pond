import type { PlaneGeometry, Scene, Texture, IUniform } from "three";
import { cloudShape, drawn } from "./play/bits";
import { BORDER } from "./floating";
import type { Clearing } from "./keep";
import { FLOWER, PAPER, Sprite } from "./sheet";
import { THINGS, type Thing } from "./things";

/** Where the page puts the button of each thing that is out just now, as shares of the pond. */
export type Afloat = { id: Thing; x: number; y: number; wide: number }[];

/** How long the same few stay, in seconds. */
const STAY = 170;
/** Calm places, away from the middle, the banks and every line of words. */
const SPOTS = {
  wide: [[0.6, -0.04], [-0.52, -0.16], [0.24, 0.66]],
  tall: [[0.56, -0.36], [-0.5, 0.4]],
};
const SIZE: Record<Thing, number> = { boat: 1.35, food: 0.95, stone: 0.72, breathe: 1.25, rain: 2.6, lanterns: 0.95, lilies: 1.25 };

type One = { id: Thing; sprite: Sprite; x: number; y: number; shown: number; up: number; turn: number };

/** The little things to do, a few at a time, floating where nobody needs the water. */
export class AfloatThings {
  /** Nothing else is on the screen. */
  open = false;
  noticed: Thing | null = null;
  onMove: (afloat: Afloat) => void = () => {};
  private all = new Map<Thing, One>();
  private out: One[] = [];
  private half = { x: 1, y: 1 };
  private clock = 0;
  private time = 0;
  private turn: number;
  private made: Texture[] = [];

  constructor(scene: Scene, square: PlaneGeometry, art: (name: string) => Texture, shared: Record<string, IUniform>, start: number) {
    const cluster = drawn(256, (pen, s) => {
      const put = (name: string, x: number, y: number, size: number, turn: number) => {
        pen.save();
        pen.translate(x * s, y * s);
        pen.rotate(turn);
        const image = art(name).image as HTMLImageElement;
        pen.drawImage(image, (-size / 2) * s, (-size / 2) * s * (image.height / image.width), size * s, size * s * (image.height / image.width));
        pen.restore();
      };
      // Someone small is asleep under there.
      put("kohaku", 0.5, 0.62, 0.52, -1.2);
      put("lily-pad-young", 0.36, 0.38, 0.5, 0.4);
      put("lily-pad-small", 0.64, 0.42, 0.44, 2.2);
      put("lily-pad-young", 0.52, 0.62, 0.46, 4.1);
    });
    const cloud = drawn(256, cloudShape);
    this.made = [cluster, cloud];
    for (const { id, art: name } of THINGS) {
      const picture = id === "lilies" ? cluster : id === "rain" ? cloud : art(name);
      const sprite = new Sprite(scene, square, picture, shared, id === "breathe" ? FLOWER : id === "lilies" ? 0 : PAPER, id === "rain" ? 0 : 0.26);
      sprite.order = id === "rain" ? 4.4 : 5.9;
      this.all.set(id, { id, sprite, x: 0, y: 0, shown: 0, up: 0, turn: 0.4 * Math.sin(this.all.size * 2.7) });
    }
    this.turn = start % THINGS.length;
  }

  private get spots() {
    return this.half.x > this.half.y ? SPOTS.wide : SPOTS.tall;
  }

  resize(half: { x: number; y: number }) {
    this.half = half;
    this.choose();
  }

  /** The next few, in turn. */
  private choose() {
    const { spots } = this;
    this.out = spots.map((_, i) => this.all.get(THINGS[(this.turn + i * 2) % THINGS.length].id)!);
    this.out.forEach((one, i) => {
      one.x = spots[i][0] * this.half.x;
      one.y = spots[i][1] * this.half.y;
      one.shown = 0;
    });
    for (const one of this.all.values()) if (!this.out.includes(one)) one.sprite.set(0, 0, 1, 0, 0);
    this.clock = 0;
    this.tell();
  }

  private told = false;
  private tell() {
    const { x, y } = this.half;
    this.told = this.open;
    this.onMove(this.open ? this.out.map((o) => ({ id: o.id, x: (o.x / x + 1) / 2, y: (1 - o.y / y) / 2, wide: (SIZE[o.id] * (o.id === "rain" ? 0.6 : 1)) / (2 * x) })) : []);
  }

  /** The water they lie on. */
  get room(): Clearing[] {
    return this.open ? this.out.filter((o) => o.id !== "rain").map((o) => ({ x: o.x, y: o.y, halfWidth: SIZE[o.id] * 0.45, halfHeight: SIZE[o.id] * 0.4 })) : [];
  }

  /** Each waits until no koi is where it will be. */
  update(dt: number, koi: { x: number; y: number; length: number }[]) {
    this.time += dt;
    if (this.open !== this.told) this.tell();
    if (this.open) this.clock += dt;
    // They take turns, but never from under somebody's hand.
    const going = this.clock > STAY && !this.noticed;
    if (going && this.out.every((o) => o.shown < 0.01)) {
      this.turn = (this.turn + 3) % THINGS.length;
      this.choose();
    }
    this.out.forEach((o, i) => {
      const free = o.shown > 0.05 || !koi.some((k) => Math.hypot(k.x - o.x, k.y - o.y) < SIZE[o.id] * 0.4 + k.length * 0.5);
      const to = this.open && !going && free ? 1 : 0;
      o.shown += (to - o.shown) * (1 - Math.exp(-dt / (to ? 1.1 : 0.35)));
      o.up += ((this.noticed === o.id ? 1 : 0) - o.up) * (1 - Math.exp(-dt / 0.25));
      const t = this.time * 0.5 + i * 2.1;
      // The bud breathes, which is what it is for.
      const pulse = o.id === "breathe" ? 1 + 0.09 * Math.sin(this.time * 0.63) : 1;
      o.sprite.set(o.x + 0.05 * Math.sin(t * 0.7), o.y + 0.05 * Math.sin(t) + 0.04 * o.up, SIZE[o.id] * BORDER * pulse * (1 + 0.08 * o.up), o.turn + 0.04 * Math.sin(t * 0.6), o.shown * (o.id === "rain" ? 0.7 : 1), 0.05 * Math.sin(t * 1.3), 0.05 * Math.cos(t * 1.1) + 0.1 * o.up);
      if (o.id === "rain") o.sprite.body.visible = false;
    });
  }

  dispose() {
    this.all.forEach((o) => o.sprite.dispose());
    this.made.forEach((t) => t.dispose());
  }
}

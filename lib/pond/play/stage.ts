import type { BufferGeometry, IUniform, PlaneGeometry, Scene, Texture } from "three";
import type { Clearing } from "../keep";
import type { Random } from "../random";
import type { School } from "../school";
import type { Point } from "../way";
import type { Sound } from "./sound";

/** What the pond lends to a little thing while it is open. */
export type Stage = {
  scene: Scene;
  square: PlaneGeometry;
  strip: BufferGeometry;
  shared: Record<string, IUniform>;
  /** Half the pond's width and height. */
  half: Point;
  school: School;
  random: Random;
  /** Someone prefers less movement: things appear and fade instead of travelling. */
  still: boolean;
  /** Fetch pictures that are not here yet: plain names, or a koi's "-shadow". */
  load(names: string[]): Promise<void>;
  picture(name: string): Texture;
  /** A ring on the water. Power 1 is an ordinary tap. */
  ring(x: number, y: number, power?: number, drop?: boolean, pace?: number): void;
  /** Called every step while something is open. */
  onTick: ((dt: number) => void) | null;
  /** Take the water, with an open space that koi leave free; and give it back. */
  begin(clear: Clearing | null): void;
  clear(clear: Clearing | null): void;
  end(): void;
  /** Evening falls while this is true. */
  dusk: boolean;
  /** 1 as usual; less, and koi, light and ripples all slow down. */
  slow: number;
};

/** What each little thing gets: the pond, its own corner of the page, and quiet sounds. */
export type Set = {
  stage: Stage;
  /** Its own words and fields go in here. */
  page: HTMLElement;
  sound: Sound;
  /** The one line of help; empty once it is not needed. */
  hint(text: string): void;
  /** Said to screen readers only. */
  say(text: string): void;
  /** Where a point in the pond is on the page, in pixels. */
  onPage(at: Point): Point;
  /** A quiet button beside "back to the pond", or none. */
  offer(name: string | null, then?: () => void): void;
  keys: boolean;
};

export type Touch = Point & { id: number };

/** One little thing to do. Pointer, finger and keyboard all arrive as the same three calls. */
export type Play = {
  update(dt: number): void;
  down?(at: Touch): void;
  move?(at: Touch): void;
  up?(at: Touch): void;
  resize?(): void;
  dispose(): void;
};

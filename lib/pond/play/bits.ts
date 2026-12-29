import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from "three";
import { BORDER } from "../floating";
import { Sprite } from "../sheet";
import type { Stage } from "./stage";

/** A small picture drawn here, ready for the pond. */
export function drawn(size: number, draw: (pen: CanvasRenderingContext2D, size: number) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  draw(canvas.getContext("2d") as CanvasRenderingContext2D, size);
  const picture = new CanvasTexture(canvas);
  picture.colorSpace = NoColorSpace;
  picture.premultiplyAlpha = true;
  picture.minFilter = LinearMipmapLinearFilter;
  picture.magFilter = LinearFilter;
  return picture;
}

/** A sprite whose size means what can be seen of it. */
export const sprite = (stage: Stage, art: ReturnType<typeof drawn> | string, tone: number, lift: number, order: number) => {
  const s = new Sprite(stage.scene, stage.square, typeof art === "string" ? stage.picture(art) : art, stage.shared, tone, lift);
  s.order = order;
  return s;
};
export const seen = (size: number) => size * BORDER;

export const near = (a: number, b: number, dt: number, seconds: number) => a + (b - a) * (1 - Math.exp(-dt / seconds));
/** 0 to 1 and gently at both ends. */
export const ease = (t: number) => {
  const c = Math.min(Math.max(t, 0), 1);
  return c * c * (3 - 2 * c);
};

/** The soft shape of a cloud, for its shadow. */
export const cloudShape = (pen: CanvasRenderingContext2D, s: number) => {
  for (const [x, y, r] of [[0.34, 0.52, 0.2], [0.5, 0.42, 0.25], [0.66, 0.5, 0.21], [0.48, 0.6, 0.22], [0.26, 0.58, 0.12], [0.76, 0.58, 0.12]]) {
    const g = pen.createRadialGradient(x * s, y * s, 0, x * s, y * s, r * s);
    g.addColorStop(0, "rgb(0 0 0 / 60%)");
    g.addColorStop(1, "rgb(0 0 0 / 0%)");
    pen.fillStyle = g;
    pen.fillRect(0, 0, s, s);
  }
};

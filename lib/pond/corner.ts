import type { PlaneGeometry, Scene, Texture, IUniform } from "three";
import { sizeIn } from "./floating";
import { PAPER, Sprite } from "./sheet";

/** Where the page puts its button, as shares of the pond, and how wide. */
export type Place = { x: number; y: number; wide: number };

/** The small folded paper, half under the young pad at the open corner. It lifts a little when noticed. */
export class Corner {
  private sprite: Sprite;
  private x = 0;
  private y = 0;
  private size = 1;
  private up = 0;
  private time = 0;
  noticed = false;
  /** It is unfolded in the middle just now. */
  away = false;
  private here = 1;

  constructor(scene: Scene, square: PlaneGeometry, art: Texture, shared: Record<string, IUniform>) {
    this.sprite = new Sprite(scene, square, art, shared, PAPER, 0.3);
    // Below every pad, above the water.
    this.sprite.order = 4.9;
  }

  resize(halfWidth: number, halfHeight: number): Place {
    const scale = sizeIn(halfWidth, halfHeight);
    this.size = 1.3 * scale;
    this.x = -halfWidth + 1.02 * scale;
    this.y = halfHeight - 2.88 * scale;
    this.sprite.set(this.x, this.y, this.size, -0.34, this.here);
    return { x: (this.x / halfWidth + 1) / 2, y: (1 - this.y / halfHeight) / 2, wide: (this.size * 0.85) / (2 * halfWidth) };
  }

  update(dt: number) {
    this.time += dt;
    this.up += ((this.noticed ? 1 : 0) - this.up) * (1 - Math.exp(-dt / 0.28));
    this.here += ((this.away ? 0.25 : 1) - this.here) * (1 - Math.exp(-dt / 0.5));
    const sway = Math.sin(this.time * 0.42);
    this.sprite.set(this.x + 0.1 * this.up, this.y + 0.02 * sway + 0.05 * this.up, this.size * (1 + 0.07 * this.up), -0.34 + 0.02 * sway - 0.07 * this.up, this.here, 0.05 * sway, 0.12 * this.up);
  }

  dispose() {
    this.sprite.dispose();
  }
}

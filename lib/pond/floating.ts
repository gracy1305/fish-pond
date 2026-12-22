import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector4, type IUniform, type Texture } from "three";
import { overlay } from "./koi";
import { clamp, drift, type Random } from "./random";
import { waterChunk } from "./water";

type Kind = "pad" | "lotus" | "petal";

type Piece = {
  art: string;
  kind: Kind;
  size: number;
  turn: number;
  /** Corner pieces are measured inward from their corner; petals sit at a share of the pond. */
  corner?: [-1 | 1, -1 | 1];
  at: [number, number];
  phone?: false;
};

const BOTTOM_LEFT: [-1, -1] = [-1, -1];
const TOP_RIGHT: [1, 1] = [1, 1];

/** Two groups in opposite corners, and nothing near the middle. */
export const PIECES: Piece[] = [
  { art: "lily-pad-large", kind: "pad", size: 3.35, turn: 0.55, corner: BOTTOM_LEFT, at: [1.2, 1.3] },
  { art: "lily-pad-medium", kind: "pad", size: 2.2, turn: -1.1, corner: BOTTOM_LEFT, at: [3.55, 0.75] },
  { art: "lily-pad-small", kind: "pad", size: 1.5, turn: 1.9, corner: BOTTOM_LEFT, at: [1.55, 3.55] },
  { art: "lily-pad-large", kind: "pad", size: 2.75, turn: 3.6, corner: TOP_RIGHT, at: [0.95, 0.95] },
  { art: "lily-pad-medium", kind: "pad", size: 1.85, turn: 2.6, corner: TOP_RIGHT, at: [3.05, 0.6] },
  { art: "lily-pad-small", kind: "pad", size: 1.3, turn: 0.1, corner: TOP_RIGHT, at: [0.8, 2.95] },
  { art: "lotus-open", kind: "lotus", size: 1.85, turn: 0.2, corner: BOTTOM_LEFT, at: [2.5, 2.1] },
  { art: "lotus-half-open", kind: "lotus", size: 1.2, turn: 0.7, corner: TOP_RIGHT, at: [2.05, 1.8] },
  { art: "petal-1", kind: "petal", size: 0.44, turn: 1.2, at: [-0.62, 0.45] },
  { art: "petal-2", kind: "petal", size: 0.41, turn: -0.7, at: [0.68, -0.3] },
  { art: "petal-3", kind: "petal", size: 0.38, turn: 2.6, at: [0.3, -0.8] },
  { art: "petal-4", kind: "petal", size: 0.42, turn: 0.4, at: [-0.16, 0.8], phone: false },
];

/** The picture's clear border, so a size means the visible piece. */
const BORDER = 1 / 0.84;

export type Ring = { x: number; y: number; age: number };

/** A pad, lotus or petal that floats, turns very slowly and rocks when a ripple passes. */
export class Floating {
  readonly shade: Mesh;
  readonly body: Mesh;
  private homeX = 0;
  private homeY = 0;
  private x = 0;
  private y = 0;
  private scale = 1;
  private angle: number;
  private spin: number;
  private tiltX = 0;
  private tiltY = 0;
  private rockX = 0;
  private rockY = 0;
  private wanderX: (t: number) => number;
  private wanderY: (t: number) => number;
  private wanderTurn: (t: number) => number;
  private own: Record<string, IUniform>;

  constructor(
    readonly piece: Piece,
    square: PlaneGeometry,
    art: Texture,
    shared: Record<string, IUniform>,
    order: number,
    random: Random,
  ) {
    const petal = piece.kind === "petal";
    this.angle = piece.turn;
    this.spin = (random() < 0.5 ? -1 : 1) * (petal ? 0.03 : 0.009) * (0.7 + 0.6 * random());
    this.wanderX = drift(random, petal ? 60 : 38);
    this.wanderY = drift(random, petal ? 52 : 44);
    this.wanderTurn = drift(random, 34);
    this.own = {
      uArt: { value: art },
      uAt: { value: new Vector4() },
      uTilt: { value: new Vector2() },
      uTone: { value: { pad: 0, lotus: 1, petal: 2 }[piece.kind] },
      // Read the shadow from a copy about 40 pixels wide: soft at any screen size.
      uBlur: { value: Math.log2((art.image as HTMLImageElement).width / 40) },
      uLift: { value: petal ? 0.16 : piece.kind === "lotus" ? 0.42 : 0.6 },
    };
    const make = (vertexShader: string, fragmentShader: string) =>
      new ShaderMaterial({ ...overlay, uniforms: { ...shared, ...this.own }, vertexShader, fragmentShader });
    this.shade = new Mesh(square, make(floatingVertex(true), floatingShadow));
    this.body = new Mesh(square, make(floatingVertex(false), floatingFragment));
    // Pads all cast onto the water together; a lotus also shades the pad under it.
    this.shade.renderOrder = piece.kind === "pad" ? 5 : 6 + order * 0.01;
    this.body.renderOrder = piece.kind === "pad" ? 5.5 + order * 0.01 : 6.005 + order * 0.01;
    this.shade.frustumCulled = this.body.frustumCulled = false;
  }

  place(halfWidth: number, halfHeight: number, scale: number) {
    const { corner, at } = this.piece;
    this.scale = scale;
    this.homeX = corner ? corner[0] * (halfWidth - at[0] * scale) : at[0] * halfWidth;
    this.homeY = corner ? corner[1] * (halfHeight - at[1] * scale) : at[1] * halfHeight;
  }

  update(dt: number, t: number, rings: Ring[]) {
    const petal = this.piece.kind === "petal";
    this.angle += this.spin * dt;
    const roam = petal ? 0.55 : 0.09;
    this.x = this.homeX + this.wanderX(t) * roam * this.scale;
    this.y = this.homeY + this.wanderY(t) * roam * this.scale;

    // A damped rocking, pushed by whatever ripple is passing underneath.
    let pushX = 0;
    let pushY = 0;
    for (const ring of rings) {
      const awayX = this.x - ring.x;
      const awayY = this.y - ring.y;
      const d = Math.hypot(awayX, awayY) || 1;
      const s = d - (0.15 + 2.1 * ring.age - 0.12 * ring.age * ring.age);
      const wide = 0.5 + this.piece.size * 0.35;
      const force = (Math.sin((s / wide) * 2.4) * Math.exp(-(s * s) / (wide * wide)) * Math.max(1 - ring.age / 4.2, 0)) / (1 + 0.12 * d);
      pushX += (awayX / d) * force;
      pushY += (awayY / d) * force;
    }
    const heft = petal ? 16 : 9;
    this.rockX += (pushX * heft - this.tiltX * 11 - this.rockX * 1.9) * dt;
    this.rockY += (pushY * heft - this.tiltY * 11 - this.rockY * 1.9) * dt;
    this.tiltX = clamp(this.tiltX + this.rockX * dt, -1, 1);
    this.tiltY = clamp(this.tiltY + this.rockY * dt, -1, 1);

    const breathe = 0.05;
    (this.own.uTilt.value as Vector2).set(
      this.tiltX + breathe * this.wanderY(t * 6),
      this.tiltY + breathe * this.wanderX(t * 6),
    );
    (this.own.uAt.value as Vector4).set(
      this.x + this.tiltX * 0.12,
      this.y + this.tiltY * 0.12,
      this.piece.size * BORDER * this.scale,
      this.angle + 0.1 * this.wanderTurn(t),
    );
  }

  dispose() {
    (this.shade.material as ShaderMaterial).dispose();
    (this.body.material as ShaderMaterial).dispose();
  }
}

const floatingVertex = (shadow: boolean) => /* glsl */ `
  varying vec2 vUv;
  varying float vLean;
  uniform vec4 uAt; // x, y, size, turn
  uniform vec2 uTilt;
  uniform float uLift;
  ${waterChunk}
  void main() {
    vUv = uv;
    float c = cos(uAt.w), s = sin(uAt.w);
    vec2 p = mat2(c, s, -s, c) * position.xy * uAt.z;
    // Leaning away makes it look a little shorter in that direction.
    vLean = dot(p / uAt.z, uTilt);
    p -= uTilt * dot(p, uTilt) * 0.45 + p * vLean * 0.10;
    p += uAt.xy;
    ${shadow ? "p += vec2(0.34, -0.60) * uLift * mix(0.75, 1.0, uDay) + uTilt * 0.06;" : ""}
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;

const floatingFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying float vLean;
  uniform sampler2D uArt;
  uniform float uTone, uDay;
  void main() {
    vec4 art = texture2D(uArt, vUv); // premultiplied
    if (art.a < 0.004) discard;
    vec3 pad = mix(vec3(0.50, 0.62, 0.60), vec3(0.97, 1.0, 0.97), uDay);
    vec3 bloom = mix(vec3(0.66, 0.68, 0.72), vec3(0.87, 0.86, 0.86), uDay);
    vec3 tone = uTone < 0.5 ? pad : bloom;
    gl_FragColor = vec4(min(art.rgb * tone * (1.0 + 0.55 * vLean), vec3(art.a)), art.a);
  }
`;

const floatingShadow = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uArt;
  uniform float uDay, uBlur;
  void main() {
    // Smaller copies of the picture are already soft, which is all a shadow needs.
    float a = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
      a += textureLod(uArt, vUv + vec2(x, y) * 0.022, uBlur).a;
    vec2 rim = min(vUv, 1.0 - vUv);
    a *= mix(0.46, 0.30, uDay) / 9.0 * smoothstep(0.0, 0.05, min(rim.x, rim.y));
    gl_FragColor = vec4(mix(vec3(0.006, 0.045, 0.055), vec3(0.090, 0.225, 0.195), uDay) * a, a);
  }
`;

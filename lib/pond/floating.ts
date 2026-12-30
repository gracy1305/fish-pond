import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector4, type IUniform, type Texture } from "three";
import { overlay, shading } from "./koi";
import { clamp, drift, type Random } from "./random";
import { inside, Shy, wider, type Clearing, type Keep } from "./keep";
import { TAP_LIFE, tapReach, waterChunk } from "./water";

type Kind = "pad" | "lotus" | "petal";

type Piece = {
  art: string;
  kind: Kind;
  size: number;
  turn: number;
  /** Pads in a higher layer lie on the ones below, and shade them. */
  layer?: 0 | 1 | 2;
  /** Corner pieces are measured inward from their corner; petals sit at a share of the pond. */
  corner?: [-1 | 1, -1 | 1];
  at: [number, number];
  /** Some pieces only fit wide or tall screens. */
  only?: "wide" | "tall";
};

type Corner = [-1 | 1, -1 | 1];
const group = (corner: Corner, pieces: Omit<Piece, "corner">[]): Piece[] => pieces.map((p) => ({ ...p, corner }));

/** Full groups around the edges, some of them running off screen, and nothing near the middle. */
export const PIECES: Piece[] = [
  ...group([-1, -1], [
    { art: "lily-pad-large", kind: "pad", size: 3.5, turn: 0.55, at: [0.6, 0.7] },
    { art: "lily-pad-fresh", kind: "pad", size: 2.5, turn: 2.2, at: [3.5, 0.35] },
    { art: "lily-pad-broad", kind: "pad", size: 2.7, turn: 0.9, layer: 1, at: [0.75, 2.75] },
    { art: "lily-pad-trio", kind: "pad", size: 2.0, turn: 2.9, at: [5.55, 0.25], only: "wide" },
    { art: "lily-pad-curled", kind: "pad", size: 2.2, turn: 3.7, layer: 2, at: [2.35, 1.2] },
    { art: "lily-pad-small", kind: "pad", size: 1.25, turn: 1.9, at: [0.75, 4.5] },
    { art: "lotus-golden", kind: "lotus", size: 2.05, turn: 0.2, at: [1.45, 2.0] },
    { art: "lotus-bud", kind: "lotus", size: 1.25, turn: -0.9, at: [3.85, 1.0] },
  ]),
  ...group([1, 1], [
    { art: "lily-pad-curled", kind: "pad", size: 3.1, turn: 0.7, at: [0.7, 0.55] },
    { art: "lily-pad-medium", kind: "pad", size: 2.1, turn: 2.6, at: [3.1, 0.3] },
    { art: "lily-pad-fresh", kind: "pad", size: 2.3, turn: -1.2, layer: 1, at: [0.45, 2.7] },
    { art: "lily-pad-young", kind: "pad", size: 1.45, turn: 0.5, layer: 2, at: [2.15, 1.55] },
    { art: "lily-pad-trio", kind: "pad", size: 1.7, turn: 0.4, at: [4.85, 0.2], only: "wide" },
    { art: "lotus-open", kind: "lotus", size: 1.85, turn: 0.7, at: [1.15, 1.6] },
    { art: "lotus-half-open", kind: "lotus", size: 1.05, turn: 0.3, at: [2.85, 0.75] },
  ]),
  ...group([1, -1], [
    { art: "lily-pad-broad", kind: "pad", size: 2.5, turn: 3.9, at: [0.25, 0.35] },
    { art: "lily-pad-young", kind: "pad", size: 1.35, turn: 2.4, layer: 1, at: [1.55, 0.95] },
    { art: "lily-pad-small", kind: "pad", size: 1.15, turn: 5.1, at: [0.45, 2.1] },
    { art: "lotus-golden", kind: "lotus", size: 1.35, turn: 2.3, at: [0.7, 1.15] },
  ]),
  // The sun comes in here, so this corner stays the most open.
  ...group([-1, 1], [
    { art: "lily-pad-young", kind: "pad", size: 1.5, turn: 5.6, at: [0.15, 2.5] },
    { art: "lily-pad-trio", kind: "pad", size: 1.75, turn: 1.6, at: [0.35, 0.9], only: "tall" },
  ]),
  { art: "petal-1", kind: "petal", size: 0.44, turn: 1.2, at: [-0.62, 0.45] },
  { art: "petal-2", kind: "petal", size: 0.41, turn: -0.7, at: [0.62, -0.42] },
];

/** Where a corner piece rests, and how large everything is, in a pond of this shape. */
export const sizeIn = (halfWidth: number, halfHeight: number) => clamp(Math.min(halfWidth, halfHeight * 1.2) / 5.6, 0.74, 1);
const isIn = ({ only }: Piece, halfWidth: number, halfHeight: number) => !only || only === (halfWidth > halfHeight ? "wide" : "tall");
const restingAt = ({ corner, at }: Piece, halfWidth: number, halfHeight: number, scale: number) => ({
  x: corner ? corner[0] * (halfWidth - at[0] * scale) : at[0] * halfWidth,
  y: corner ? corner[1] * (halfHeight - at[1] * scale) : at[1] * halfHeight,
});

/** The lily pads a koi can slip under, before anyone has moved one. */
export const padsIn = (halfWidth: number, halfHeight: number) =>
  PIECES.filter((p) => p.kind === "pad" && isIn(p, halfWidth, halfHeight))
    .map((p) => ({ ...restingAt(p, halfWidth, halfHeight, sizeIn(halfWidth, halfHeight)), size: p.size }))
    .filter((p) => Math.abs(p.x) < halfWidth - 0.5 && Math.abs(p.y) < halfHeight - 0.4);

/** The picture's clear border, so a size means the visible piece. */
export const BORDER = 1 / 0.84;

export type Ring = {
  x: number;
  y: number;
  age: number;
  /** Runs faster than an ordinary ripple; 1 if left out. */
  pace?: number;
  /** A single drop: smaller and slower than a tap. */
  drop?: boolean;
  /** How strong, compared to an ordinary one. */
  power?: number;
  /** Without movement it only fades in and out where it is: how old it is then. */
  fades?: number;
};

/** How long an ordinary ripple takes to reach something. */
export const reaches = (distance: number) => (2.1 - Math.sqrt(Math.max(4.41 - 0.32 * Math.max(distance - 0.15, 0), 0))) / 0.16;

/** A pad, lotus or petal that floats, turns very slowly and rocks when a ripple passes. */
export class Floating {
  readonly shade: Mesh;
  readonly body: Mesh;
  /** Where it belongs: its first place, or wherever someone has left it. */
  homeX = 0;
  homeY = 0;
  /** How fast it is being moved, and how fast it turns with that. */
  velocityX = 0;
  velocityY = 0;
  swing = 0;
  /** Out of the way of words for now, from where it belongs. */
  asideX = 0;
  asideY = 0;
  /** Moved up from the lower bank for now, with everything around it. */
  lifted = 0;
  /** Someone has moved it, so it keeps off the words from now on. */
  moved = false;
  /** A flower rests on this pad, and goes where it goes. */
  on: Floating | null = null;
  /** 0 not there yet, 1 as usual. */
  veil = 1;
  private x = 0;
  private y = 0;
  private half = { x: 0, y: 0 };
  /** Drifting in from beyond the edge: from how far, when, and for how long. */
  private coming = { x: 0, y: 0, turn: 0, wait: 0, takes: 0, age: Infinity };
  scale = 1;
  private angle: number;
  private spin: number;
  private tiltX = 0;
  private tiltY = 0;
  private rockX = 0;
  private rockY = 0;
  private wanderX: (t: number) => number;
  private wanderY: (t: number) => number;
  private wanderTurn: (t: number) => number;
  private shy = new Shy();
  private shown = 1;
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
      uShown: { value: 1 },
      uTone: { value: { pad: 0, lotus: 1, petal: 2 }[piece.kind] },
      // Read the shadow from a copy about 40 pixels wide: soft at any screen size.
      uBlur: { value: Math.log2((art.image as HTMLImageElement).width / 40) },
      uLift: { value: petal ? 0.16 : piece.kind === "lotus" ? 0.40 : [0.75, 0.42, 0.36][piece.layer ?? 0] },
    };
    const make = (blend: typeof overlay | typeof shading, vertexShader: string, fragmentShader: string) =>
      new ShaderMaterial({ ...blend, uniforms: { ...shared, ...this.own }, vertexShader, fragmentShader });
    this.shade = new Mesh(square, make(shading, floatingVertex(true), floatingShadow));
    this.body = new Mesh(square, make(overlay, floatingVertex(false), floatingFragment));
    // Each layer of pads shades whatever lies below it; a lotus shades the pad it rests on.
    const layer = piece.layer ?? 0;
    this.shade.renderOrder = piece.kind === "pad" ? 5 + layer * 0.2 : 6 + order * 0.01;
    this.body.renderOrder = piece.kind === "pad" ? 5.1 + layer * 0.2 + order * 0.002 : 6.005 + order * 0.01;
    this.shade.frustumCulled = this.body.frustumCulled = false;
  }

  place(halfWidth: number, halfHeight: number) {
    this.shade.visible = this.body.visible = isIn(this.piece, halfWidth, halfHeight);
    this.scale = sizeIn(halfWidth, halfHeight);
    if (this.moved && this.half.x) {
      // It stays where it was left, however the page is turned.
      this.homeX *= halfWidth / this.half.x;
      this.homeY *= halfHeight / this.half.y;
    } else ({ x: this.homeX, y: this.homeY } = restingAt(this.piece, halfWidth, halfHeight, this.scale));
    this.half = { x: halfWidth, y: halfHeight };
  }

  /** On the water here, on a screen of this shape. */
  get there() {
    return this.body.visible;
  }

  /** From its middle to its rim. */
  get reach() {
    return (this.piece.size * this.scale) / 2;
  }

  /** Where it is, apart from its own small drifting. */
  get at() {
    return { x: this.homeX + this.asideX, y: this.homeY + this.asideY + this.lifted };
  }

  /** Come in from beyond the nearest edge, after this long. */
  come(wait: number, takes: number) {
    const { homeX: x, homeY: y, half } = this;
    const out = this.reach + 0.6;
    const [toX, toY] = [half.x - Math.abs(x) + out, half.y - Math.abs(y) + out];
    const [sideX, sideY] = [x < 0 ? -1 : 1, y < 0 ? -1 : 1];
    // Mostly from its own side, a little from along the bank.
    const across = toX < toY;
    this.coming = { x: sideX * (across ? toX : 0.35 * toY), y: sideY * (across ? 0.35 * toX : toY), turn: 0.5 * sideX * sideY, wait, takes, age: 0 };
  }

  /** What is still on its way arrives sooner. */
  hasten() {
    const { coming } = this;
    if (coming.age > coming.wait + coming.takes) return;
    const u = clamp((coming.age - coming.wait) / coming.takes, 0, 1);
    coming.takes = 1.3;
    coming.wait = 0;
    coming.age = u * 1.3;
  }

  /** Petals drift out of the way of words, and of water that is needed. */
  update(dt: number, t: number, rings: Ring[], keep?: Keep, also: Clearing | null = null) {
    const petal = this.piece.kind === "petal";
    this.angle += (this.spin + this.swing) * dt;
    const roam = petal ? 0.55 : 0.09;
    this.x = this.homeX + this.asideX + this.wanderX(t) * roam * this.scale;
    this.y = this.homeY + this.asideY + this.lifted + this.wanderY(t) * roam * this.scale;
    let turned = 0;
    const { coming } = this;
    if (coming.age < coming.wait + coming.takes) {
      coming.age += dt;
      // Carried in, and slower and slower as it comes to rest.
      const left = (1 - clamp((coming.age - coming.wait) / coming.takes, 0, 1)) ** 3;
      this.x += coming.x * left;
      this.y += coming.y * left;
      turned = coming.turn * left;
    }
    if (petal && keep) ({ x: this.x, y: this.y } = this.shy.from({ x: this.x, y: this.y }, this.piece.size * 0.6, keep, also, dt));
    if (this.piece.kind === "pad") this.own.uShown.value = this.veil;
    else if (petal) this.own.uShown.value = this.shy.shown * this.veil;
    else if (this.piece.kind === "lotus" && keep) {
      // A flower keeps its place, but not on top of a word.
      const size = this.piece.size * 0.32 * this.scale;
      const over = keep.texts.some((t) => inside(wider(t, size), this.x, this.y) > 0);
      this.shown = clamp(this.shown + (over ? -dt : dt) / 1.4, 0, 1);
      this.own.uShown.value = this.shown * this.veil;
    }

    // A damped rocking, pushed by whatever ripple is passing underneath.
    let pushX = 0;
    let pushY = 0;
    for (const ring of rings) {
      const awayX = this.x - ring.x;
      const awayY = this.y - ring.y;
      const d = Math.hypot(awayX, awayY) || 1;
      const s = d - (ring.drop ? 0.08 + 1.25 * ring.age - 0.09 * ring.age * ring.age : tapReach(ring.age));
      const wide = 0.5 + this.piece.size * 0.35;
      const force = ((ring.drop ? 0.45 : 1.5) * Math.sin((s / wide) * 2.4) * Math.exp(-(s * s) / (wide * wide)) * Math.max(1 - ring.age / TAP_LIFE, 0)) / (1 + 0.08 * d);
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
      this.angle + turned + 0.1 * this.wanderTurn(t),
    );
  }

  dispose() {
    (this.shade.material as ShaderMaterial).dispose();
    (this.body.material as ShaderMaterial).dispose();
  }
}

export const floatingVertex = (shadow: boolean) => /* glsl */ `
  varying vec2 vUv;
  varying vec2 vPond;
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
    vPond = p;
    ${shadow ? "p += vec2(0.34, -0.60) * uLift * mix(0.75, 1.0, uDay) + uTilt * 0.06;" : ""}
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;

export const floatingFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying vec2 vPond;
  varying float vLean;
  uniform sampler2D uArt;
  uniform float uTone, uShown;
  uniform vec4 uAt;
  ${waterChunk}
  void main() {
    // A ripple bends the pads and flowers it passes, too.
    float c = cos(uAt.w), s = sin(uAt.w);
    vec2 lean = bend(vPond) * mat2(c, s, -s, c) / uAt.z;
    vec4 art = texture2D(uArt, vUv - lean * (uTone < 0.5 ? 0.10 : 0.06)); // premultiplied
    if (art.a < 0.004) discard;
    float sun = lightAt(vPond).z;
    vec3 pad = mix(mix(vec3(0.22, 0.31, 0.29), vec3(0.40, 0.43, 0.32), sun), mix(vec3(0.58, 0.70, 0.62), vec3(1.0, 0.99, 0.88), sun), uDay);
    vec3 bloom = mix(mix(vec3(0.40, 0.38, 0.44), vec3(0.56, 0.50, 0.48), sun), mix(vec3(0.80, 0.80, 0.84), vec3(1.0, 0.97, 0.94), sun), uDay);
    vec3 tone = (uTone > 2.5 ? vec3(1.0) : moodLight(uTone < 0.5 ? pad : uTone > 2.1 ? min(bloom * 1.3, vec3(1.0)) : bloom)) * (1.0 + 0.55 * vLean + 0.16 * dot(ripples(vPond).xy, vec2(-0.6, 0.8)));
    gl_FragColor = vec4(min((uTone > 2.5 ? paperIn(art.rgb, sun) : art.rgb) * tone, vec3(art.a)), art.a) * uShown;
  }
`;

export const floatingShadow = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uArt;
  uniform float uBlur, uShown;
  void main() {
    // Smaller copies of the picture are already soft, which is all a shadow needs.
    float a = 0.0;
    for (int y = -1; y <= 1; y += 2) for (int x = -1; x <= 1; x += 2)
      a += textureLod(uArt, vUv + vec2(x, y) * 0.018, uBlur).a;
    vec2 rim = min(vUv, 1.0 - vUv);
    a *= uShown * 0.74 / 4.0 * smoothstep(0.0, 0.05, min(rim.x, rim.y));
    gl_FragColor = vec4(mix(vec3(1.0), vec3(0.05, 0.22, 0.25), a), 1.0);
  }
`;

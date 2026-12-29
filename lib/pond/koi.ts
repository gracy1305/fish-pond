import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  SrcColorFactor,
  Vector4,
  ZeroFactor,
  type IUniform,
  type Texture,
} from "three";
import { clamp } from "./random";
import { paintChunk, paintFor } from "./paint";
import type { Look } from "./school";
import { COLUMNS, columnPlace, type Swimmer } from "./swim";
import { waterChunk } from "./water";

/** The frame every koi picture shares, in source pixels. */
const FRAME = { height: 1120, body: 2213, spine: 568 };
const ROWS = 24;

/** Half the solid body's width along its length, so fins can be told apart from it. */
const HALF_WIDTH: [number, number][] = [
  [0, 0.012], [0.02, 0.036], [0.075, 0.066], [0.13, 0.08], [0.185, 0.09], [0.24, 0.0905],
  [0.29, 0.089], [0.345, 0.086], [0.4, 0.08], [0.455, 0.069], [0.51, 0.052], [0.563, 0.042],
  [0.617, 0.031], [0.67, 0.022], [0.73, 0.022], [1, 0.022],
];

function halfWidth(u: number) {
  for (let i = 1; i < HALF_WIDTH.length; i++) {
    const [u1, w1] = HALF_WIDTH[i];
    if (u <= u1) {
      const [u0, w0] = HALF_WIDTH[i - 1];
      return w0 + ((w1 - w0) * (Math.max(u, u0) - u0)) / (u1 - u0);
    }
  }
  return 0.022;
}

/** Shadows take light away, so they stay clean and green even over the brightest stones. */
export const shading = {
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: CustomBlending,
  blendSrc: ZeroFactor,
  blendDst: SrcColorFactor,
} as const;

export const overlay = {
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const;

/** One flexible strip shared by every koi; the bending happens on the graphics card. Small koi need fewer points. */
export function koiStrip(skip = 1, rows = ROWS) {
  const columns = COLUMNS / skip;
  const count = (columns + 1) * (rows + 1);
  const place = new Float32Array(count * 4);
  const uv = new Float32Array(count * 2);
  const index: number[] = [];
  for (let c = 0; c <= columns; c++) {
    const u = columnPlace(c * skip);
    for (let r = 0; r <= rows; r++) {
      const i = c * (rows + 1) + r;
      const v = ((0.5 - r / rows) * FRAME.height + FRAME.spine - FRAME.height / 2) / FRAME.body;
      place.set([c * skip, u, v, halfWidth(u)], i * 4);
      uv.set([1 - c / columns, 1 - r / rows], i * 2);
      if (c < columns && r < rows) {
        const n = i + rows + 1;
        index.push(i, n, i + 1, n, n + 1, i + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("aPlace", new BufferAttribute(place, 4));
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

export class KoiView {
  readonly shade: Mesh;
  readonly body: Mesh;
  private own: Record<string, IUniform>;

  constructor(
    readonly swimmer: Swimmer,
    strip: BufferGeometry,
    skin: Texture,
    shadow: Texture,
    shared: Record<string, IUniform>,
    options: Look & { order: number; tint?: Vector4 },
  ) {
    this.own = {
      uSpine: { value: swimmer.spine },
      uLength: { value: swimmer.length },
      uDepth: { value: swimmer.depth },
      uMirror: { value: options.mirror ? -1 : 1 },
      uBeat: { value: 0 },
      uFinBeat: { value: 0 },
      uStroke: { value: 1 },
      uPace: { value: 1 },
      uLean: { value: 0 },
      uSunk: { value: 0 },
      uShown: { value: 1 },
      uFlow: { value: options.tint ? 1 : 0 },
      uTint: { value: options.tint ?? new Vector4(1, 1, 1, 0) },
      uPaint: { value: new Vector4(0, 0, 0, 0) },
      uMarks: { value: 0 },
      uMouth: { value: 0 },
    };
    const make = (blend: typeof overlay | typeof shading, extra: Record<string, IUniform>, vertexShader: string, fragmentShader: string) =>
      new ShaderMaterial({
        ...blend,
        side: DoubleSide,
        uniforms: { ...shared, ...this.own, ...extra },
        vertexShader,
        fragmentShader,
      });
    this.shade = new Mesh(strip, make(shading, { uShadow: { value: shadow } }, shadowVertex, shadowFragment));
    this.body = new Mesh(strip, make(overlay, { uSkin: { value: skin } }, koiVertex, koiFragment));
    this.shade.renderOrder = 1;
    this.body.renderOrder = 2 + options.order * 0.01;
    this.shade.frustumCulled = this.body.frustumCulled = false;
  }

  /** Look like another koi. */
  wear(skin: Texture, shadow: Texture, mirror = false) {
    this.own.uMirror.value = mirror ? -1 : 1;
    (this.body.material as ShaderMaterial).uniforms.uSkin.value = skin;
    (this.shade.material as ShaderMaterial).uniforms.uShadow.value = shadow;
  }

  /** Put on a color, at once or over a moment. */
  dye(art: string, color: string, gently = false) {
    const { paint, marks } = paintFor(art, color);
    const now = this.own.uPaint.value as Vector4;
    this.goal.set(...paint);
    // From its own color only the amount grows, and going back only that shrinks.
    if (!paint[3]) this.goal.set(now.x, now.y, now.z, 0);
    else if (now.w < 0.01) now.set(paint[0], paint[1], paint[2], 0);
    if (marks) this.own.uMarks.value = marks;
    if (!gently) now.copy(this.goal);
  }
  private goal = new Vector4(0, 0, 0, 0);

  sync() {
    const s = this.swimmer;
    s.pose();
    (this.own.uPaint.value as Vector4).lerp(this.goal, 0.09);
    this.own.uMouth.value = s.mouth;
    this.own.uLength.value = s.length;
    this.own.uBeat.value = s.beat % (Math.PI * 2);
    this.own.uFinBeat.value = s.finBeat;
    this.own.uStroke.value = 0.2 + 0.8 * s.effort;
    this.own.uPace.value = clamp(s.speed / (1.05 * s.pace), 0, 1.5);
    const sunk = Math.max(s.sunk, s.dive);
    this.own.uSunk.value = sunk;
    this.own.uShown.value = s.shown;
    this.shade.visible = this.body.visible = sunk < 0.995 && s.shown > 0.005;
    this.own.uLean.value = clamp(s.turning * 1.6, -0.5, 0.5);
  }

  hide() {
    this.shade.visible = this.body.visible = false;
  }

  dispose() {
    (this.shade.material as ShaderMaterial).dispose();
    (this.body.material as ShaderMaterial).dispose();
  }
}

/** Sets each point of the strip on the spine, with loose fins and tail. */
const bendChunk = /* glsl */ `
  attribute vec4 aPlace; // column, place along the body, place across it, half the body's width
  uniform vec3 uSpine[${COLUMNS + 1}];
  uniform float uLength, uMirror, uBeat, uFinBeat, uStroke, uPace, uLean, uFlow;

  vec2 bent() {
    vec3 spine = uSpine[int(aPlace.x + 0.5)];
    float u = aPlace.y;
    float v = aPlace.z * uMirror; // + is the koi's left
    float side = v < 0.0 ? -1.0 : 1.0;
    float outward = abs(v);
    float wave = uBeat - 5.6549 * u;
    float tail = smoothstep(0.74, 1.0, u);

    // Fins: nothing where they join the body, most at their tips, and always a little late.
    float fin = smoothstep(aPlace.w, aPlace.w + 0.115, outward) * (1.0 - smoothstep(0.66, 0.76, u));
    float loose = fin * fin;
    float own = sin(uFinBeat - 1.9 * fin + (side > 0.0 ? 0.0 : 0.7) - u * 2.0);
    float late = cos(wave - 1.2 - 1.4 * fin);
    float back = loose * (0.012 + 0.030 * uPace + 0.021 * own + 0.012 * uStroke * late * side);
    float across = v - side * loose * (0.004 + 0.012 * uPace + 0.014 * own);
    across -= loose * 0.02 * uStroke * late;
    back += loose * side * uLean * 0.035;

    // Tail: the lobes trail the stalk, then open and close as slowly as breath.
    float lobe = tail * smoothstep(0.01, 0.13, outward);
    across *= 1.0 + tail * (0.05 * sin(uFinBeat * 0.8 + 1.0) - 0.09 * uPace);
    across += lobe * (0.011 * sin(uFinBeat * 1.3 - 2.2 * tail + side * 0.9) - 0.030 * uStroke * cos(wave - 0.8));
    back += lobe * 0.01 * sin(uFinBeat - 1.5 + side * 0.6);

    // Small ones have a slightly fuller tail that trails after the body in one soft curve.
    float trail = tail * tail;
    across *= 1.0 + uFlow * (0.34 * tail + 0.22 * fin);
    across -= uFlow * side * 0.055 * trail * trail * smoothstep(0.02, 0.14, outward);
    across += uFlow * trail * (0.075 * sin(wave + 0.9 - 1.5 * tail) + 0.03 * sin(uFinBeat * 0.7 - 1.8 * tail));
    back += uFlow * (0.05 * trail * (1.0 - 0.8 * smoothstep(0.03, 0.14, outward)) + 0.035 * loose);

    vec2 left = vec2(-sin(spine.z), cos(spine.z));
    vec2 behind = -vec2(cos(spine.z), sin(spine.z));
    return spine.xy + (left * across + behind * back) * uLength;
  }
`;

const koiVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vPond;
  ${waterChunk}
  ${bendChunk}
  void main() {
    vUv = uv;
    vPond = bent();
    vec2 p = vPond + bend(vPond) * 0.085;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;

const koiFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying vec2 vPond;
  uniform sampler2D uSkin;
  uniform float uDepth, uSunk, uShown;
  uniform vec4 uTint; // a colour of its own, and how much of it
  uniform float uMouth;
  ${waterChunk}
  ${paintChunk}
  void main() {
    vec4 skin = texture2D(uSkin, vUv); // premultiplied
    if (skin.a < 0.004) discard;
    skin.rgb = painted(skin.rgb / skin.a) * skin.a;
    if (uMouth > 0.0) {
      // Opening its mouth: a small dark round with a pale lip, at the very tip.
      vec2 m = (vUv - vec2(0.9475, 0.484)) * vec2(1.0, 0.459);
      float r = length(m) / 0.0125;
      skin.rgb = mix(skin.rgb, vec3(0.92, 0.80, 0.74) * skin.a, uMouth * (1.0 - smoothstep(1.0, 1.35, r)));
      skin.rgb = mix(skin.rgb, vec3(0.16, 0.07, 0.07) * skin.a, uMouth * (1.0 - smoothstep(0.55, 0.85, r)));
    }
    // The same sun and web of light that fall on the stones, a little higher in the water.
    vec4 light = lightAt(vPond + vec2(-0.16, 0.27));
    float sun = light.z;
    light *= 1.0 - 0.55 * uDepth;
    float line = 0.85 * light.x + 0.30 * light.y;
    vec3 day = mix(vec3(0.88, 0.94, 0.94), vec3(1.12, 1.10, 1.04), sun) + vec3(0.34, 0.31, 0.22) * line * (0.25 + 0.75 * sun);
    vec3 night = mix(vec3(0.66, 0.74, 0.76), vec3(0.86, 0.86, 0.82), sun) + vec3(0.24, 0.18, 0.08) * line * (0.25 + 0.75 * sun);
    // Clear water does not fog the deeper koi; it dims them and takes their warmth.
    vec3 deep = mix(vec3(1.0), vec3(0.56, 0.70, 0.70), uDepth);
    vec3 color = skin.rgb * mix(night, day, uDay) * deep;
    if (uTint.a > 0.0) {
      // Only the light and dark of the scales and fins, in another colour.
      float scale = smoothstep(0.22, 0.74, skin.g / skin.a);
      vec3 own = uTint.rgb * mix(0.50, 1.08, scale) * skin.a;
      color = mix(color, own * mix(vec3(1.0), mix(night, day, uDay), 0.4), uTint.a);
    }
    color = moodLight(color);
    // Diving, it takes on the colour of the water before it is gone.
    color = mix(color, mix(vec3(0.02, 0.13, 0.15), vec3(0.03, 0.27, 0.30), uDay) * skin.a, smoothstep(0.0, 0.8, uSunk));
    gl_FragColor = vec4(min(color, vec3(skin.a)), skin.a) * (1.0 - smoothstep(0.35, 1.0, uSunk)) * uShown;
  }
`;

const shadowVertex = /* glsl */ `
  varying vec2 vUv;
  uniform float uDepth;
  ${waterChunk}
  ${bendChunk}
  void main() {
    vUv = uv;
    // The deeper the koi, the closer its shadow.
    vec2 p = bent() + vec2(0.34, -0.58) * (1.0 - 0.55 * uDepth);
    p += refraction(p) * 1.5 + bend(p) * 0.12;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;

const shadowFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uShadow;
  uniform float uDay, uSunk, uShown, uFlow;
  void main() {
    float a = texture2D(uShadow, vUv).r * mix(0.72, 0.80, uDay) * (1.0 - uSunk) * uShown * (1.0 - 0.5 * uFlow);
    gl_FragColor = vec4(mix(vec3(1.0), vec3(0.04, 0.24, 0.28), a), 1.0);
  }
`;

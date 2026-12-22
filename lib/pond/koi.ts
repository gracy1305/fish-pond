import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  type IUniform,
  type Texture,
} from "three";
import { clamp } from "./random";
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

export const overlay = {
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const;

/** One flexible strip shared by every koi; the bending happens on the graphics card. */
export function koiStrip() {
  const count = (COLUMNS + 1) * (ROWS + 1);
  const place = new Float32Array(count * 4);
  const uv = new Float32Array(count * 2);
  const index: number[] = [];
  for (let c = 0; c <= COLUMNS; c++) {
    const u = columnPlace(c);
    for (let r = 0; r <= ROWS; r++) {
      const i = c * (ROWS + 1) + r;
      const v = ((0.5 - r / ROWS) * FRAME.height + FRAME.spine - FRAME.height / 2) / FRAME.body;
      place.set([c, u, v, halfWidth(u)], i * 4);
      uv.set([1 - c / COLUMNS, 1 - r / ROWS], i * 2);
      if (c < COLUMNS && r < ROWS) {
        const n = i + ROWS + 1;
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
    options: { mirror: boolean; order: number },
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
    };
    const make = (extra: Record<string, IUniform>, vertexShader: string, fragmentShader: string) =>
      new ShaderMaterial({
        ...overlay,
        side: DoubleSide,
        uniforms: { ...shared, ...this.own, ...extra },
        vertexShader,
        fragmentShader,
      });
    this.shade = new Mesh(strip, make({ uShadow: { value: shadow } }, shadowVertex, shadowFragment));
    this.body = new Mesh(strip, make({ uSkin: { value: skin } }, koiVertex, koiFragment));
    this.shade.renderOrder = 1;
    this.body.renderOrder = 2 + options.order * 0.01;
    this.shade.frustumCulled = this.body.frustumCulled = false;
  }

  sync() {
    const s = this.swimmer;
    s.pose();
    this.own.uLength.value = s.length;
    this.own.uBeat.value = s.beat % (Math.PI * 2);
    this.own.uFinBeat.value = s.finBeat;
    this.own.uStroke.value = 0.2 + 0.8 * s.effort;
    this.own.uPace.value = clamp(s.speed / (1.05 * s.pace), 0, 1.5);
    this.own.uLean.value = clamp(s.turning * 1.6, -0.5, 0.5);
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
  uniform float uLength, uMirror, uBeat, uFinBeat, uStroke, uPace, uLean;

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
    vec2 p = vPond + rings(vPond).xy * 0.07;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;

const koiFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying vec2 vPond;
  uniform sampler2D uSkin;
  uniform float uDepth;
  ${waterChunk}
  void main() {
    vec4 skin = texture2D(uSkin, vUv); // premultiplied
    if (skin.a < 0.004) discard;
    float edge = edgeDepth(vPond);
    vec3 tint = mix(vec3(0.92, 0.95, 0.96) * mix(1.0, 0.86, edge), vec3(1.0, 1.0, 0.985) * mix(1.0, 0.92, edge), uDay);
    vec2 light = causticLight(vPond);
    vec3 water = mix(vec3(0.036, 0.200, 0.218), vec3(0.545, 0.700, 0.620), uDay);
    vec3 color = skin.rgb * tint * (1.0 + light.y * mix(0.05, 0.07, uDay));
    // Deeper koi are dimmer, and the water between takes some of their colour.
    color *= 1.0 - uDepth * mix(0.30, 0.16, uDay);
    color = mix(color, water * skin.a, 0.035 + uDepth * mix(0.26, 0.34, uDay));
    gl_FragColor = vec4(min(color, vec3(skin.a)), skin.a);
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
    vec2 p = bent() + mix(vec2(0.20, -0.36), vec2(0.30, -0.52), uDay) * (1.0 - 0.55 * uDepth);
    p += refraction(p) * 1.5 + rings(p).xy * 0.12;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;

const shadowFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uShadow;
  uniform float uDay;
  void main() {
    float a = texture2D(uShadow, vUv).r * mix(0.55, 0.34, uDay);
    vec3 color = mix(vec3(0.008, 0.055, 0.066), vec3(0.110, 0.255, 0.225), uDay);
    gl_FragColor = vec4(color * a, a);
  }
`;

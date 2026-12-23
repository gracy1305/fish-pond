import { Mesh, ShaderMaterial, Vector4, type IUniform } from "three";
import { overlay } from "../koi";
import { waterChunk } from "../water";
import type { Stage } from "./stage";

const vertex = /* glsl */ `
  uniform vec4 uAt; // x, y, size, light
  varying vec2 vPond, vAway;
  void main() {
    vAway = position.xy * 2.0;
    vPond = uAt.xy + position.xy * uAt.z;
    gl_Position = projectionMatrix * viewMatrix * vec4(vPond, 0.0, 1.0);
  }
`;
/** Warm light lying on the water, broken up by its small waves. */
export const onWater = /* glsl */ `
  precision highp float;
  varying vec2 vPond, vAway;
  uniform vec4 uAt;
  ${waterChunk}
  void main() {
    vec2 p = vAway + bend(vPond) * 0.35;
    p.x += 0.10 * sin(p.y * 13.0 + uTime * 1.1 + uAt.x) + 0.05 * sin(p.y * 29.0 - uTime * 1.7);
    float d = length(p);
    float rest = 1.0 - smoothstep(0.55, 1.0, length(vAway));
    float pool = 0.20 * exp(-d * d * 5.0);
    float bars = 0.55 + 0.45 * sin(p.y * 24.0 + 2.6 * sin(p.x * 5.0 + uTime * 0.7) - uTime * 0.8);
    float mirror = 0.42 * bars * exp(-p.x * p.x * 30.0 - (p.y + 0.34) * (p.y + 0.34) * 9.0);
    gl_FragColor = vec4(vec3(1.0, 0.66, 0.31) * (pool + mirror) * rest * uAt.w, 0.0);
  }
`;
/** The candle seen through the paper. */
export const inside = /* glsl */ `
  precision highp float;
  varying vec2 vPond, vAway;
  uniform vec4 uAt;
  void main() {
    float d = length(vAway);
    float a = 0.34 * exp(-d * d * 8.0) + 0.05 * (1.0 - smoothstep(0.35, 0.62, d));
    gl_FragColor = vec4(vec3(1.0, 0.56, 0.20) * a * uAt.w * (1.0 - smoothstep(0.7, 1.0, d)), 0.0);
  }
`;

/** Warm light on the water, as far on every side, moving only as the water does. */
export const around = /* glsl */ `
  precision highp float;
  varying vec2 vPond, vAway;
  uniform vec4 uAt;
  ${waterChunk}
  void main() {
    float d = length(vAway + bend(vPond) * 0.25);
    d *= 1.0 + 0.035 * sin(vPond.x * 5.0 + uTime * 0.7) * sin(vPond.y * 4.3 - uTime * 0.6);
    float a = (0.30 * exp(-d * d * 9.0) + 0.17 * exp(-d * d * 2.8)) * (1.0 - smoothstep(0.6, 1.0, length(vAway)));
    gl_FragColor = vec4(vec3(1.0, 0.64, 0.29) * a * uAt.w, 0.0);
  }
`;
/** The lantern itself: only just lit, or its paper full of light. */
export const lit = /* glsl */ `
  precision highp float;
  varying vec2 vPond, vAway;
  uniform vec4 uAt;
  uniform sampler2D uArt;
  uniform float uSeen;
  void main() {
    vec4 art = texture2D(uArt, vAway * 0.5 + 0.5);
    float d = length(vAway);
    vec3 dim = art.rgb * vec3(0.40, 0.36, 0.37);
    vec3 bright = art.rgb * vec3(1.13, 0.99, 0.84) + vec3(0.20, 0.10, 0.05) * art.a * exp(-d * d * 3.2);
    gl_FragColor = vec4(min(mix(dim, bright, uAt.w), vec3(art.a)), art.a) * uSeen;
  }
`;

export const lightOn = (stage: Stage, fragmentShader: string, order: number, more: Record<string, IUniform> = {}) => {
  const own = { uAt: { value: new Vector4() } };
  const mesh = new Mesh(stage.square, new ShaderMaterial({ ...overlay, uniforms: { ...stage.shared, ...own, ...more }, vertexShader: vertex, fragmentShader }));
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  stage.scene.add(mesh);
  return { mesh, at: own.uAt.value };
};

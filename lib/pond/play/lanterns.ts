import { Mesh, ShaderMaterial, Vector4 } from "three";
import { BORDER } from "../floating";
import { overlay } from "../koi";
import { clamp } from "../random";
import { PAPER, type Sprite } from "../sheet";
import { waterChunk } from "../water";
import type { Point } from "../way";
import { ease, near, sprite } from "./bits";
import { note } from "./sound";
import type { Play, Set, Stage, Touch } from "./stage";

const MOST = 12;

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
const onWater = /* glsl */ `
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
const inside = /* glsl */ `
  precision highp float;
  varying vec2 vPond, vAway;
  uniform vec4 uAt;
  void main() {
    float d = length(vAway);
    float a = 0.34 * exp(-d * d * 8.0) + 0.05 * (1.0 - smoothstep(0.35, 0.62, d));
    gl_FragColor = vec4(vec3(1.0, 0.56, 0.20) * a * uAt.w * (1.0 - smoothstep(0.7, 1.0, d)), 0.0);
  }
`;

const lightOn = (stage: Stage, fragmentShader: string, order: number) => {
  const own = { uAt: { value: new Vector4() } };
  const mesh = new Mesh(stage.square, new ShaderMaterial({ ...overlay, uniforms: { ...stage.shared, ...own }, vertexShader: vertex, fragmentShader }));
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  stage.scene.add(mesh);
  return { mesh, at: own.uAt.value };
};

type Lantern = Point & { vx: number; vy: number; age: number; turn: number; beat: number; paper: Sprite; pool: ReturnType<typeof lightOn>; candle: ReturnType<typeof lightOn> };

/** Night lanterns: light up to twelve, and move them with a slow current. */
export async function open({ stage, sound, hint, say }: Set): Promise<Play> {
  await stage.load(["lantern"]);
  const { half, random } = stage;
  const lanterns: Lantern[] = [];
  const size = half.x > half.y ? 1.0 : 0.95;
  stage.dusk = true;
  let time = 0;
  let press: (Touch & { moved: number; t: number }) | null = null;
  let flow = { x: 0, y: 0, vx: 0, vy: 0 };
  let told = 0;

  const light = (p: Point) => {
    if (lanterns.length >= MOST) {
      hint("twelve lights. drag to move the water");
      told = 5;
      return say("All twelve lanterns are lit.");
    }
    const at = { x: clamp(p.x, -half.x + 0.7, half.x - 0.7), y: clamp(p.y, -half.y + 0.9, half.y - 0.7) };
    const n = lanterns.length;
    const lantern: Lantern = {
      ...at, vx: 0, vy: 0, age: 0, turn: random() * 0.8 - 0.4, beat: random() * 6,
      paper: sprite(stage, "lantern", PAPER, 0.3, 4.6 + n * 0.002), pool: lightOn(stage, onWater, 4.35), candle: lightOn(stage, inside, 4.7),
    };
    lanterns.push(lantern);
    stage.ring(at.x, at.y, 0.4, true, 0.8);
    sound.tone(note(5 + [0, 2, 4, 1, 3, 5, 2, 6, 4, 7, 3, 8][n]), 0.055, 3.4, 0.03);
    if (n === 0) {
      hint("drag to make a slow current");
      told = 6;
    }
    say(`${n + 1} ${n ? "lanterns" : "lantern"} lit.`);
  };

  hint("tap to light a lantern");
  return {
    down(p) {
      press = { ...p, moved: 0, t: time };
      flow = { x: p.x, y: p.y, vx: 0, vy: 0 };
    },
    move(p) {
      if (!press || p.id !== press.id) return;
      const [x, y] = [p.x - press.x, p.y - press.y];
      press.moved += Math.hypot(x, y);
      const s = Math.max(time - press.t, 1 / 120);
      flow = { x: p.x, y: p.y, vx: clamp(x / s, -5, 5), vy: clamp(y / s, -5, 5) };
      press = { ...p, moved: press.moved, t: time };
    },
    up(p) {
      if (!press || p.id !== press.id) return;
      if (press.moved < 0.3 || p.id < 0) light(p);
      press = null;
    },
    update(dt) {
      time += dt;
      if (told > 0 && (told -= dt) <= 0) hint("");
      const fade = Math.exp(-dt / 0.4);
      flow.vx *= fade;
      flow.vy *= fade;
      for (const l of lanterns) {
        l.age += dt;
        if (!stage.still) {
          // A slow turning drift that is always there, and whatever a hand has set moving.
          let ax = 0.05 * Math.sin(l.y * 0.5 + time * 0.07) + 0.03 * Math.sin(time * 0.11 + l.beat);
          let ay = 0.045 * Math.cos(l.x * 0.42 - time * 0.06) + 0.025 * Math.sin(time * 0.13 + 2 * l.beat);
          const d = Math.hypot(l.x - flow.x, l.y - flow.y);
          const pull = 0.75 * Math.exp(-(d * d) / 9);
          ax += flow.vx * pull;
          ay += flow.vy * pull;
          for (const o of lanterns) {
            const [x, y] = [l.x - o.x, l.y - o.y];
            const gap = Math.hypot(x, y);
            if (o === l || gap > size * 1.05) continue;
            const push = (1 - gap / (size * 1.05)) * 1.6;
            ax += (gap > 0.01 ? x / gap : Math.cos(l.beat)) * push;
            ay += (gap > 0.01 ? y / gap : Math.sin(l.beat)) * push;
          }
          const [bx, by] = [half.x - 0.65, half.y - 0.7];
          ax -= Math.max(l.x - bx, 0) * 2 + Math.min(l.x + bx, 0) * 2;
          ay -= Math.max(l.y - by, 0) * 2 + Math.min(l.y + by + (half.x > half.y ? -0.4 : -1.4), 0) * 2;
          l.vx = near(l.vx + ax * dt, 0, dt, 2.6);
          l.vy = near(l.vy + ay * dt, 0, dt, 2.6);
          l.x += l.vx * dt;
          l.y += l.vy * dt;
          l.turn += (0.02 * Math.sin(time * 0.3 + l.beat) + 0.12 * l.vx) * dt;
        }
        const here = ease(l.age / 0.8);
        // First the paper, then the light inside it.
        const lit = ease((l.age - 0.5) / 1.8) * (0.93 + 0.05 * Math.sin(time * 1.9 + l.beat) + 0.03 * Math.sin(time * 4.3 + 2 * l.beat));
        const bob = stage.still ? 0 : 0.015 * Math.sin(time * 0.9 + l.beat);
        l.paper.set(l.x, l.y + bob, size * BORDER * (0.92 + 0.08 * here), l.turn, here, 0.05 * Math.sin(time * 0.8 + l.beat), 0.04 * Math.cos(time * 0.7 + l.beat));
        l.pool.at.set(l.x, l.y - 0.1, 5.6, lit);
        l.candle.at.set(l.x, l.y + bob, size * 2.0, lit);
      }
    },
    dispose() {
      for (const l of lanterns) {
        l.paper.dispose();
        for (const { mesh } of [l.pool, l.candle]) {
          mesh.removeFromParent();
          mesh.material.dispose();
        }
      }
    },
  };
}

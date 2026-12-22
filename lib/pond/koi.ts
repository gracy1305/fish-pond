import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  Group,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  type IUniform,
  type Texture,
} from "three";
import { waterChunk } from "./water";

/** The frame every koi picture shares, in source pixels. */
const FRAME = { width: 2440, height: 1120, nose: 2326, body: 2213, spine: 568 };
const COLUMNS = 84;
const ROWS = 36;
/** The point on the body that follows the path, as a share of its length. */
const PIVOT = 0.28;
const HISTORY = 128;

/** Half the solid body's width along its length, so fins can be told apart from it. */
const HALF_WIDTH: [number, number][] = [
  [0, 0.012], [0.02, 0.036], [0.075, 0.066], [0.13, 0.08], [0.185, 0.09], [0.24, 0.0905],
  [0.29, 0.089], [0.345, 0.086], [0.4, 0.08], [0.455, 0.069], [0.51, 0.052], [0.563, 0.042],
  [0.617, 0.031], [0.67, 0.022], [0.73, 0.022], [1, 0.022],
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (v: number, lo: number, hi: number) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};
const turnBetween = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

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

/** Slow, smooth, never-repeating drift between about -1 and 1. */
function drift(random: () => number, slowest: number) {
  const parts = [1, 1.618, 2.414].map((k, i) => ({
    rate: ((Math.PI * 2) / slowest) * k * (0.9 + random() * 0.2),
    phase: random() * Math.PI * 2,
    size: [0.55, 0.3, 0.2][i],
  }));
  return (t: number) => parts.reduce((sum, p) => sum + p.size * Math.sin(p.rate * t + p.phase), 0);
}

type Mood = "swim" | "glide" | "rest";

const MOODS: Record<Mood, { speed: number; effort: number; min: number; max: number }> = {
  swim: { speed: 1.05, effort: 1, min: 3.5, max: 7 },
  glide: { speed: 0.5, effort: 0.3, min: 3, max: 5.5 },
  rest: { speed: 0.06, effort: 0.08, min: 5, max: 8 },
};

export class Koi {
  readonly group = new Group();
  readonly length: number;
  x = 0;
  y = 0;
  heading: number;
  speed = 0.7;

  private velocityX = 0;
  private velocityY = 0;
  private turning = 0;
  /** Which way it has mostly been turning lately, so it can go the other way next. */
  private habit = 0;
  /** How far round it has gone without turning back, in radians. */
  private wound = 0;
  private unwinding = false;
  private effort = 0.6;
  private beat: number;
  private finBeat: number;
  private time = 0;
  private mood: Mood = "swim";
  private moodEnds: number;
  private goalX = 0;
  private goalY = 0;
  private goalEnds = 0;
  private range = { x: 5, y: 3 };
  private bends = new Float32Array(HISTORY);
  private bendAt = 0;
  private bendClock = 0;
  private meander: (t: number) => number;
  private finDrift: (t: number) => number;

  private geometry = new BufferGeometry();
  private positions = new Float32Array((COLUMNS + 1) * (ROWS + 1) * 3);
  /** For each column: place along the body and the solid body's half width there. */
  private columns: { u: number; half: number }[] = [];
  private materials: ShaderMaterial[] = [];

  constructor(
    skin: Texture,
    shadow: Texture,
    shared: Record<string, IUniform>,
    options: { length: number; random: () => number },
  ) {
    const { random } = options;
    this.random = random;
    this.length = options.length;
    this.heading = random() * Math.PI * 2;
    this.beat = random() * 6;
    this.finBeat = random() * 6;
    this.meander = drift(random, 17);
    this.finDrift = drift(random, 9);
    this.moodEnds = 3 + random() * 3;
    this.buildGrid();

    const common = {
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    } as const;
    const shadowMaterial = new ShaderMaterial({
      ...common,
      uniforms: { ...shared, uShadow: { value: shadow } },
      vertexShader: shadowVertex,
      fragmentShader: shadowFragment,
    });
    const skinMaterial = new ShaderMaterial({
      ...common,
      uniforms: { ...shared, uSkin: { value: skin } },
      vertexShader: koiVertex,
      fragmentShader: koiFragment,
    });
    this.materials.push(shadowMaterial, skinMaterial);
    const shade = new Mesh(this.geometry, shadowMaterial);
    const body = new Mesh(this.geometry, skinMaterial);
    shade.renderOrder = 1;
    body.renderOrder = 2;
    shade.frustumCulled = body.frustumCulled = false;
    this.group.add(shade, body);
  }

  private random: () => number;

  /** How far from the middle the koi may roam, in pond units. */
  setRange(halfWidth: number, halfHeight: number) {
    this.range.x = Math.max(halfWidth - this.length * 0.42, 0.6);
    this.range.y = Math.max(halfHeight - this.length * 0.36, 0.6);
    this.x = clamp(this.x, -halfWidth, halfWidth);
    this.y = clamp(this.y, -halfHeight, halfHeight);
  }

  private pickMood() {
    const r = this.random();
    // Swimming always melts into gliding; only a glide can settle into a rest.
    if (this.mood === "swim") this.mood = "glide";
    else if (this.mood === "glide") this.mood = r < 0.55 ? "rest" : "swim";
    else this.mood = r < 0.85 ? "swim" : "glide";
    const { min, max } = MOODS[this.mood];
    this.moodEnds = this.time + min + this.random() * (max - min);
  }

  private pickGoal() {
    // Look for somewhere worth a long curve: not close, and rarely dead ahead.
    let best = -Infinity;
    for (let i = 0; i < 14; i++) {
      const a = this.random() * Math.PI * 2;
      const r = Math.sqrt(0.15 + 0.85 * this.random());
      const x = Math.cos(a) * r * this.range.x;
      const y = Math.sin(a) * r * this.range.y;
      const far = Math.hypot(x - this.x, y - this.y);
      const off = turnBetween(Math.atan2(y - this.y, x - this.x) - this.heading);
      const score =
        Math.min(far, 6) -
        Math.abs(Math.abs(off) - 0.9) * 1.4 -
        Math.sign(off) * this.habit * 9 -
        (Math.abs(this.wound) > 3.6 && Math.sign(off) === Math.sign(this.wound) ? 8 : 0) +
        this.random() * 1.5;
      if (score > best) {
        best = score;
        this.goalX = x;
        this.goalY = y;
      }
    }
    this.goalEnds = this.time + 5 + this.random() * 6;
  }

  /** Head for the far end of the pond, where there is room to turn either way. */
  private crossPond() {
    const wide = this.range.x > this.range.y;
    const sway = (this.random() - 0.5) * 0.8;
    this.goalX = wide ? -Math.sign(this.x || 1) * this.range.x * 0.85 : sway * this.range.x;
    this.goalY = wide ? sway * this.range.y : -Math.sign(this.y || 1) * this.range.y * 0.85;
    this.goalEnds = this.time + 12;
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    const ease = (seconds: number) => 1 - Math.exp(-dt / seconds);

    if (t > this.moodEnds) this.pickMood();
    const outside = Math.max(Math.abs(this.x) / this.range.x, Math.abs(this.y) / this.range.y) > 1.1;
    if (outside && this.mood === "rest") this.mood = "glide"; // never pause half out of view
    const near = Math.hypot(this.goalX - this.x, this.goalY - this.y) < 2;
    // Too long going the same way round would look like a loop, so choose somewhere else.
    const looping = Math.abs(this.wound) > 4.6 && this.goalEnds - t > 0 && !this.unwinding;
    if (near || looping || t > this.goalEnds) this.pickGoal();
    if (looping) {
      this.unwinding = true;
      this.crossPond();
    }

    const mood = MOODS[this.mood];
    this.effort += (mood.effort - this.effort) * ease(1.1);
    // Water carries a koi: it gathers speed gently and loses it more slowly still.
    this.speed += (mood.speed - this.speed) * ease(mood.speed > this.speed ? 1.9 : 2.1);

    // Turn toward the goal in wide arcs, with a wander that keeps any path from being straight.
    // Looking ahead lets it start its turn well before the bank instead of at it.
    const ahead = 2.4 + this.speed * 0.8;
    const aheadX = this.x + Math.cos(this.heading) * ahead;
    const aheadY = this.y + Math.sin(this.heading) * ahead;
    const reachX = Math.max(Math.abs(aheadX) - this.range.x, 0);
    const reachY = Math.max(Math.abs(aheadY) - this.range.y, 0);
    const bank = smooth(Math.hypot(reachX, reachY), 0, 1.9);
    const toGoalX = this.goalX - this.x;
    const toGoalY = this.goalY - this.y;
    const far = Math.hypot(toGoalX, toGoalY) || 1;
    const home = Math.hypot(this.x, this.y) || 1;
    const aim = Math.atan2(
      (toGoalY / far) * (1 - bank) - (this.y / home) * bank,
      (toGoalX / far) * (1 - bank) - (this.x / home) * bank,
    );
    const seek = turnBetween(aim + this.meander(t) * 0.8 * (1 - bank) - this.heading);
    // Once it is on its way across the pond, a koi that has circled curves the other way.
    const off = this.unwinding && bank < 0.5 && Math.abs(seek) < 0.9 ? -Math.sign(this.wound) * 0.95 : seek;
    // Once a big turn has begun, keep to that side rather than dither between the two.
    const side = Math.abs(off) > 2.2 && Math.abs(this.turning) > 0.04 ? Math.sign(this.turning) : Math.sign(off);
    const curve = (side * Math.min(Math.abs(off) * 0.75, 1)) / (2.7 - 1.25 * bank);
    const wanted = curve * Math.max(this.speed, 0.24);
    this.turning += (wanted - this.turning) * ease(0.85);
    this.turning = clamp(this.turning, -0.52, 0.52);
    if (Math.abs(this.turning) > 0.05 && this.turning * this.wound < 0) {
      this.wound = 0;
      this.unwinding = false;
    }
    this.wound += this.turning * dt;
    this.habit += (this.turning - this.habit) * ease(7);
    this.heading += this.turning * dt;

    // The body slides a little before it follows the head round.
    const slip = ease(0.7);
    this.velocityX += (Math.cos(this.heading) * this.speed - this.velocityX) * slip;
    this.velocityY += (Math.sin(this.heading) * this.speed - this.velocityY) * slip;
    this.x += this.velocityX * dt;
    this.y += this.velocityY * dt;

    this.beat += Math.PI * 2 * (0.2 + 0.36 * this.effort) * dt;
    this.finBeat += Math.PI * 2 * (0.2 + 0.05 * this.finDrift(t)) * dt;

    // Remember how the body bent, so a turn travels from the head to the tail.
    this.bendClock += dt;
    while (this.bendClock >= 1 / 60) {
      this.bendClock -= 1 / 60;
      this.bendAt = (this.bendAt + 1) % HISTORY;
      this.bends[this.bendAt] = clamp(this.turning / Math.max(this.speed, 0.5), -0.36, 0.36);
    }
  }

  private bendAgo(seconds: number) {
    const back = clamp(seconds * 60, 0, HISTORY - 2);
    const i = Math.floor(back);
    const f = back - i;
    const at = (n: number) => this.bends[(this.bendAt - n + HISTORY * 2) % HISTORY];
    return at(i) * (1 - f) + at(i + 1) * f;
  }

  private buildGrid() {
    const uv = new Float32Array((COLUMNS + 1) * (ROWS + 1) * 2);
    const index: number[] = [];
    for (let c = 0; c <= COLUMNS; c++) {
      const u = (FRAME.nose - FRAME.width * (1 - c / COLUMNS)) / FRAME.body;
      this.columns.push({ u, half: halfWidth(u) });
      for (let r = 0; r <= ROWS; r++) {
        const i = c * (ROWS + 1) + r;
        uv[i * 2] = 1 - c / COLUMNS;
        uv[i * 2 + 1] = 1 - r / ROWS;
        if (c < COLUMNS && r < ROWS) {
          const n = i + ROWS + 1;
          index.push(i, n, i + 1, n, n + 1, i + 1);
        }
      }
    }
    this.geometry.setAttribute("position", new BufferAttribute(this.positions, 3).setUsage(35048));
    this.geometry.setAttribute("uv", new BufferAttribute(uv, 2));
    this.geometry.setIndex(index);
  }

  /** Bend the picture along the spine for this moment. */
  pose() {
    const L = this.length;
    const stroke = 0.2 + 0.8 * this.effort;
    const pace = clamp(this.speed / 1.05, 0, 1);
    const waves = Math.PI * 2 * 0.9;
    // Side-to-side travel of the spine: almost nothing at the head, most at the tail.
    const reach = (u: number) => 0.0035 + 0.088 * Math.pow(clamp(u, 0, 1.05), 2.1);
    const sway = (u: number, lag: number) =>
      L * stroke * reach(u) * Math.sin(this.beat - waves * u - lag);

    // Walk back from the nose, letting past turns curl each part in its own time.
    let px = 0;
    let py = 0;
    let pivotX = 0;
    let pivotY = 0;
    let angle = 0;
    let before = this.columns[0].u;
    const spine = this.columns.map(({ u }) => {
      const step = (u - before) * L;
      const give = smooth(u, 0.12, 0.45);
      angle -= this.bendAgo(0.15 + Math.max(u, 0) * 1.3) * step * give;
      px -= Math.cos(angle) * step;
      py -= Math.sin(angle) * step;
      if (before < PIVOT) {
        pivotX = px;
        pivotY = py;
      }
      before = u;
      return { x: px, y: py, angle };
    });

    const cosH = Math.cos(this.heading);
    const sinH = Math.sin(this.heading);
    const across = FRAME.height / FRAME.body;
    const middle = (FRAME.spine - FRAME.height / 2) / FRAME.body;
    const lean = clamp(this.turning * 1.6, -0.5, 0.5);
    let k = 0;
    for (let c = 0; c <= COLUMNS; c++) {
      const { u, half } = this.columns[c];
      const point = spine[c];
      const nx = -Math.sin(point.angle);
      const ny = Math.cos(point.angle);
      const bx = -Math.cos(point.angle);
      const by = -Math.sin(point.angle);
      const tail = smooth(u, 0.74, 1);
      for (let r = 0; r <= ROWS; r++) {
        const v = (0.5 - r / ROWS) * across + middle; // + is the koi's left
        const side = v < 0 ? -1 : 1;
        const out = Math.abs(v);

        // Fins: nothing where they join the body, most at their tips, and always a little late.
        const fin = smooth(out, half, half + 0.115) * (1 - smooth(u, 0.66, 0.76));
        const loose = fin * fin;
        const own = Math.sin(this.finBeat - 1.9 * fin + (side > 0 ? 0 : 0.7) - u * 2);
        const late = Math.cos(this.beat - waves * u - 1.2 - 1.4 * fin);
        let back = loose * (0.012 + 0.03 * pace + 0.021 * own + 0.012 * stroke * late * side);
        let lateral = v - side * loose * (0.004 + 0.012 * pace + 0.014 * own);
        lateral -= loose * 0.02 * stroke * late;
        back += loose * side * lean * 0.035;

        // Tail: the lobes trail the stalk, then open and close as slowly as breath.
        const lobe = tail * smooth(out, 0.01, 0.13);
        lateral *= 1 + tail * (0.05 * Math.sin(this.finBeat * 0.8 + 1) - 0.09 * pace);
        lateral += lobe * 0.011 * Math.sin(this.finBeat * 1.3 - 2.2 * tail + side * 0.9);
        back += lobe * 0.01 * Math.sin(this.finBeat - 1.5 + side * 0.6);

        const side2 = lateral * L + sway(u, tail * 0.75 + lobe * 0.7);
        const x = point.x - pivotX + nx * side2 + bx * back * L;
        const y = point.y - pivotY + ny * side2 + by * back * L;
        this.positions[k++] = this.x + x * cosH - y * sinH;
        this.positions[k++] = this.y + x * sinH + y * cosH;
        this.positions[k++] = 0;
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.materials.forEach((m) => m.dispose());
  }
}

const koiVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vPond;
  void main() {
    vUv = uv;
    vPond = position.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;

const koiFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying vec2 vPond;
  uniform sampler2D uSkin;
  ${waterChunk}
  void main() {
    vec4 skin = texture2D(uSkin, vUv); // premultiplied
    if (skin.a < 0.004) discard;
    float edge = edgeDepth(vPond);
    vec3 tint = mix(vec3(0.90, 0.93, 0.94) * mix(1.0, 0.80, edge),
                    vec3(1.0, 1.0, 0.985) * mix(1.0, 0.86, edge), uDay);
    float light = causticLight(vPond) * mix(0.10 * lightPatch(vPond), 0.10, uDay);
    vec3 water = mix(vec3(0.036, 0.200, 0.218), vec3(0.595, 0.750, 0.665), uDay);
    vec3 color = skin.rgb * tint * (1.0 + light);
    color = mix(color, water * skin.a, 0.045);
    gl_FragColor = vec4(min(color, vec3(skin.a)), skin.a);
  }
`;

const shadowVertex = /* glsl */ `
  varying vec2 vUv;
  ${waterChunk}
  void main() {
    vUv = uv;
    vec2 p = position.xy + mix(vec2(0.20, -0.36), vec2(0.30, -0.52), uDay);
    p += refraction(p) * 1.5;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;

const shadowFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uShadow;
  uniform float uDay;
  void main() {
    float a = texture2D(uShadow, vUv).r * mix(0.58, 0.36, uDay);
    vec3 color = mix(vec3(0.008, 0.055, 0.066), vec3(0.110, 0.255, 0.225), uDay);
    gl_FragColor = vec4(color * a, a);
  }
`;

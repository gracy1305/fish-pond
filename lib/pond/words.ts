import {
  CanvasTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  type IUniform,
} from "three";
import { overlay, shading } from "./koi";
import { Shy, type Keep } from "./keep";
import { clamp } from "./random";
import { waterChunk } from "./water";

export type Line = "question" | "heavy" | "okay" | "good" | "again" | "hello" | "more";
export const LINES: Line[] = ["question", "heavy", "okay", "good", "again", "hello", "more"];
/** The welcome, the first time someone comes. */
export const HELLO = ["hello", "more"] as const;
export const CHOICES = ["heavy", "okay", "good"] as const;
export type Choice = (typeof CHOICES)[number];

/** How a letter is coloured. */
const IVORY = 0;
const WASHED = 1;
const PETAL = 2;

/** The colours of the Kohaku, left to right across "today?". */
const KOHAKU: [number, number[]][] = [
  [0, [255, 122, 61]],
  [0.34, [255, 154, 107]],
  [0.68, [255, 210, 184]],
  [1, [251, 241, 226]],
];
const PLAIN = [246, 238, 223];

export type Letter = {
  line: Line;
  kind: number;
  /** Middle of the letter, in pond units. */
  x: number;
  y: number;
  width: number;
  height: number;
  em: number;
  cell: [number, number, number, number];
  /** Where it comes up from, and where it goes down to, from its resting place. */
  fromX: number;
  fromY: number;
  up: number;
  down: number;
  /** Softens where it is instead of sinking, to become something else. */
  melts: boolean;
  /** Carried off by whoever swims past: how far, and which way. */
  trailX: number;
  trailY: number;
};

export type Box = { left: number; right: number; top: number; bottom: number };

const MOST = 96;
const RISE = 0.95;
const FALL = 1.5;
const MELT = 0.75;
/** A letter caught in a wake takes its time. */
const TRAIL = 1.15;
/** How long the petal stays on the water after the letters have gone. */
const DRIFT = 15;
/** Clear space around each letter in the picture, for blur, in font sizes. */
const PAD = 0.42;

const ease = (v: number) => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * The words as part of the water. The page holds the real text, for keyboards and screen readers;
 * this reads where each letter sits there, and draws it so the same ripples bend it.
 */
export class Words {
  private letters: Letter[] = [];
  private time = 0;
  private picture = document.createElement("canvas");
  private texture: CanvasTexture | null = null;
  private geometry = new InstancedBufferGeometry();
  private spot = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private cell = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private ink = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private state = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  /** The two ends of the coloured word on its line, and how far its colour has come. */
  private span = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private spans = new Map<Line, { left: number; right: number }>();
  private washed = 0;
  private meshes: Mesh[];
  private art: IUniform = { value: null };
  private away = { x: 0, y: 0, since: Infinity };
  private glow = new Map<Line, number>();
  private boxes = new Map<Line, Box>();
  /** Other words on the page, which the loose petal keeps clear of. */
  keep: Keep | null = null;
  private shy = new Shy();
  private step = 0;
  /** The word being looked at, if any. */
  over: Line | null = null;

  constructor(private root: HTMLElement, private canvas: HTMLCanvasElement, private petal: CanvasImageSource, scene: Scene, shared: Record<string, IUniform>) {
    // A small net per letter, so a ripple can bend it without any work per pixel.
    const square = new PlaneGeometry(1, 1, 5, 7);
    this.geometry.setAttribute("position", square.getAttribute("position"));
    this.geometry.setAttribute("uv", square.getAttribute("uv"));
    this.geometry.setIndex(square.getIndex());
    this.geometry.setAttribute("aSpot", this.spot);
    this.geometry.setAttribute("aCell", this.cell);
    this.geometry.setAttribute("aInk", this.ink);
    this.geometry.setAttribute("aState", this.state);
    this.geometry.setAttribute("aSpan", this.span);
    const uniforms = { ...shared, uWords: this.art };
    const make = (blend: typeof overlay | typeof shading, shadow: boolean) =>
      new Mesh(this.geometry, new ShaderMaterial({ ...blend, uniforms, vertexShader: vertex(shadow), fragmentShader: fragment(shadow) }));
    this.meshes = [make(shading, true), make(overlay, false)];
    // On the surface: above the koi and the ripples, and above the pads so nothing hides a letter.
    this.meshes.forEach((m, i) => {
      m.renderOrder = 6.7 + i * 0.05;
      m.frustumCulled = m.visible = false;
      scene.add(m);
    });
  }

  /** Read the page's text again, after a resize or once the font has arrived. */
  layout(halfWidth: number, halfHeight: number) {
    const before = this.letters;
    const page = this.canvas.getBoundingClientRect();
    const unit = (halfWidth * 2) / (page.width || 1);
    const sharp = Math.min(window.devicePixelRatio || 1, 2);
    const drawn: { text: string; font: string; em: number; rect: DOMRect; line: Line; kind: number }[] = [];
    this.boxes.clear();
    for (const line of LINES) {
      const place = this.root.querySelector(`[data-line="${line}"]`);
      if (!place) continue;
      const texts = document.createTreeWalker(place, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      const parent = text.parentElement as HTMLElement;
      const style = getComputedStyle(parent);
      const em = parseFloat(style.fontSize);
      const kind = line !== "question" && line !== "hello" ? IVORY : parent.matches(".petal") ? PETAL : parent.matches("em") ? WASHED : IVORY;
      const range = document.createRange();
      [...text.data].forEach((char, i) => {
        if (!char.trim()) return;
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const rect = range.getBoundingClientRect();
        drawn.push({ text: char, font: `${style.fontStyle} ${style.fontWeight} ${em * sharp}px ${style.fontFamily}`, em, rect, line, kind });
        const y = halfHeight - ((rect.top + rect.bottom) / 2 - page.top) * unit;
        const box = this.boxes.get(line) ?? { left: Infinity, right: -Infinity, top: y + em * unit * 0.45, bottom: y - em * unit * 0.45 };
        box.left = Math.min(box.left, (rect.left - page.left) * unit - halfWidth);
        box.right = Math.max(box.right, (rect.right - page.left) * unit - halfWidth);
        this.boxes.set(line, box);
      });
      }
    }

    // Lay the letters out in rows in one picture.
    const across = 2048;
    let x = 0;
    let y = 0;
    let row = 0;
    const cells = drawn.map(({ em, rect }) => {
      const w = Math.ceil((rect.width + em * PAD * 2) * sharp);
      const h = Math.ceil((rect.height + em * PAD * 2) * sharp);
      if (x + w > across) {
        x = 0;
        y += row;
        row = 0;
      }
      const cell = { x, y, w, h };
      x += w;
      row = Math.max(row, h);
      return cell;
    });
    const tall = Math.max(y + row, 1);
    this.picture.width = across;
    this.picture.height = tall;
    const pen = this.picture.getContext("2d") as CanvasRenderingContext2D;
    pen.fillStyle = "#fff";
    pen.textBaseline = "alphabetic";
    drawn.forEach(({ text, font, em, kind }, i) => {
      pen.font = font;
      const pad = em * PAD * sharp;
      if (kind === PETAL) {
        // Where the apostrophe would sit, leaning the same way.
        const size = em * 0.4 * sharp;
        pen.drawImage(this.petal, cells[i].x + (cells[i].w - size) / 2 + em * 0.045 * sharp, cells[i].y + pad + em * 0.275 * sharp, size, size);
        return;
      }
      pen.fillText(text, cells[i].x + pad, cells[i].y + pad + pen.measureText(text).fontBoundingBoxAscent);
    });
    this.texture?.dispose();
    this.texture = new CanvasTexture(this.picture);
    this.texture.colorSpace = NoColorSpace;
    this.texture.premultiplyAlpha = true;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.magFilter = LinearFilter;
    this.art.value = this.texture;

    this.letters = drawn.slice(0, MOST).map(({ em, rect, line, kind }, i) => ({
      line,
      kind,
      x: ((rect.left + rect.right) / 2 - page.left) * unit - halfWidth,
      y: halfHeight - ((rect.top + rect.bottom) / 2 - page.top) * unit,
      width: (cells[i].w / sharp) * unit,
      height: (cells[i].h / sharp) * unit,
      em: em * unit,
      cell: [cells[i].x / across, 1 - (cells[i].y + cells[i].h) / tall, cells[i].w / across, cells[i].h / tall],
      fromX: before[i]?.fromX ?? 0,
      fromY: before[i]?.fromY ?? 0,
      up: before[i]?.up ?? Infinity,
      down: before[i]?.down ?? Infinity,
      melts: before[i]?.melts ?? false,
      trailX: before[i]?.trailX ?? 0,
      trailY: before[i]?.trailY ?? 0,
    }));
    this.letters.forEach((l, i) => {
      this.spot.setXYZW(i, l.x, l.y, l.width, l.height);
      this.cell.setXYZW(i, ...l.cell);
    });
    const edge = (l: Letter, side: number) => l.x + side * (l.width / 2 - l.em * PAD);
    for (const line of LINES) {
      const colored = this.letters.filter((l) => l.kind === WASHED && l.line === line);
      if (colored.length) this.spans.set(line, { left: edge(colored[0], -1), right: edge(colored[colored.length - 1], 1) });
    }
    this.spot.needsUpdate = this.cell.needsUpdate = true;
    this.geometry.instanceCount = this.letters.length;
    this.write();
  }

  box(line: Line): Box {
    return this.boxes.get(line) ?? { left: 0, right: 0, top: 0, bottom: 0 };
  }

  of(line: Line) {
    return this.letters.filter((l) => l.line === line);
  }

  /** Bring one letter up after a wait, from a little way off. */
  raise(letter: Letter, wait = 0, fromX = 0, fromY = 0) {
    letter.up = this.time + wait;
    letter.down = Infinity;
    letter.fromX = fromX;
    letter.fromY = fromY;
    letter.melts = false;
    letter.trailX = letter.trailY = 0;
  }

  /** Somebody swims past just now: this letter softens and goes along for a little way. */
  trail(letter: Letter, x: number, y: number) {
    if (letter.down < Infinity) return;
    if (letter.up > this.time) letter.up = Infinity;
    letter.down = this.time;
    letter.melts = true;
    letter.trailX = x;
    letter.trailY = y;
  }

  /** Whatever has not started to come up yet does so sooner; 0 means now. */
  hurry(share: number) {
    for (const l of this.letters) {
      if (l.up < Infinity && l.up > this.time) l.up = this.time + (l.up - this.time) * share;
    }
  }

  /** 0 all ivory, 1 the Kohaku's colour all the way across "today?". */
  set wash(share: number) {
    this.washed = share;
  }

  get wash() {
    return this.washed;
  }

  /** The two ends of the coloured word. */
  get colored() {
    return this.spans.get("question") ?? { left: 0, right: 1 };
  }

  /** What a letter is made of once it is afloat, each part from 0 to 1. */
  colorOf(letter: Letter) {
    const { left, right } = this.colored;
    const at = clamp((letter.x - left) / (right - left), 0, 1);
    let color = PLAIN;
    if (letter.kind === WASHED) {
      const i = Math.max(KOHAKU.findIndex(([stop]) => stop >= at), 1);
      const [from, a] = KOHAKU[i - 1];
      const [to, b] = KOHAKU[i];
      color = a.map((v, n) => v + ((b[n] - v) * (at - from)) / (to - from));
    }
    return color.map((v) => v / 255) as [number, number, number];
  }

  /** Let the question go: each letter softens in place, and the petal floats off on its own. */
  melt(wait: (letter: Letter) => number, awayX: number, awayY: number) {
    for (const letter of this.of("question")) {
      if (letter.up > this.time) letter.up = Infinity;
      letter.down = this.time + wait(letter);
      letter.melts = true;
      if (letter.kind === PETAL) this.away = { x: awayX, y: awayY, since: letter.down };
    }
  }

  isPetal(letter: Letter) {
    return letter.kind === PETAL;
  }

  /** Let a line go down; each letter waits as long as the caller says. */
  sink(line: Line, wait: (letter: Letter) => number) {
    for (const letter of this.of(line)) {
      if (letter.up > this.time) letter.up = Infinity;
      letter.down = Math.min(letter.down, this.time + wait(letter));
    }
  }

  isUp(letter: Letter) {
    return letter.up < Infinity;
  }

  update(dt: number) {
    this.time += dt;
    this.step = dt;
    this.seen += ((this.hidden ? 0 : 1) - this.seen) * (1 - Math.exp(-dt / 0.3));
    for (const line of LINES) {
      const now = this.glow.get(line) ?? 0;
      this.glow.set(line, now + ((this.over === line ? 1 : 0) - now) * (1 - Math.exp(-dt / 0.35)));
    }
    this.write();
  }

  /** Out of sight while something else is in the middle. */
  hidden = false;
  private seen = 1;

  private write() {
    let any = false;
    this.letters.forEach((l, i) => {
      const up = ease((this.time - l.up) / RISE);
      const gone = this.time - l.down;
      const petal = l.kind === PETAL;
      const drifts = petal && l.melts;
      const caught = l.trailX !== 0 || l.trailY !== 0;
      const down = drifts ? ease((gone - DRIFT + 4) / 4) : ease(gone / (caught ? TRAIL : l.melts ? MELT : FALL));
      let level = up * (1 - down);
      any ||= level > 0;
      level *= this.seen;
      const below = 1 - up;
      // Set moving by the ripple, then carried more and more slowly.
      const t = drifts ? Math.max(gone, 0) : 0;
      const carried = 0.2 * t + 0.9 * (1 - Math.exp(-t / 1.6));
      // The petal comes to rest from above, turning a little; the letters come from below.
      const turn = petal ? 1.1 * below * (1 - ease((this.time - l.up) / RISE - 0.1)) - 0.16 * carried : 0;
      // Pulled along quickly at first, and less and less.
      const pulled = caught && gone > 0 ? 1 - Math.exp(-gone / 0.75) : 0;
      this.ink.setXYZW(i, l.kind, l.em, turn + 0.5 * l.trailY * pulled, 0);
      const span = this.spans.get(l.line);
      this.span.setXYZ(i, span?.left ?? 0, span?.right ?? 1, l.line === "question" ? this.washed : 1);
      let away = caught ? { x: l.trailX * pulled, y: l.trailY * pulled } : { x: this.away.x * carried, y: this.away.y * carried };
      if (drifts && t > 0 && down < 1 && this.keep) {
        const at = this.shy.from({ x: l.x + away.x, y: l.y + away.y }, l.em * 0.25, this.keep, null, this.step);
        away = { x: at.x - l.x, y: at.y - l.y };
        level *= this.shy.shown;
      }
      this.state.setXYZW(
        i,
        level,
        l.fromX * below + away.x,
        l.fromY * below + away.y + (petal ? l.em * 0.22 * below : -l.em * 0.2 * below) - (l.melts ? 0 : l.em * 0.34 * down),
        this.glow.get(l.line) ?? 0,
      );
    });
    this.state.needsUpdate = this.ink.needsUpdate = this.span.needsUpdate = true;
    for (const mesh of this.meshes) mesh.visible = any;
  }

  dispose() {
    this.texture?.dispose();
    this.geometry.dispose();
    this.meshes.forEach((m) => (m.material as ShaderMaterial).dispose());
  }
}

const rgb = (color: number[]) => `vec3(${color.map((v) => (v / 255).toFixed(4)).join(", ")})`;

const vertex = (shadow: boolean) => /* glsl */ `
  attribute vec4 aSpot;  // middle x, middle y, width, height
  attribute vec4 aCell;  // left, bottom, width, height in the picture
  attribute vec4 aInk;   // kind, font size, turn
  attribute vec4 aState; // 0 deep to 1 afloat, offset x, offset y, being looked at
  attribute vec3 aSpan;  // the coloured word from here, to here, and how far its colour has come
  varying vec2 vUv;
  varying vec4 vCell, vState;
  varying vec2 vSize, vInk; // kind, font size
  varying vec3 vRest;       // where it rests, and how far across the coloured word
  varying float vWash;
  ${waterChunk}
  void main() {
    if (aState.x < 0.002) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    // Room for the blur is only needed below; afloat, each letter covers little water.
    float em = aInk.y;
    vec2 trim = 1.0 - 2.0 * ${PAD - 0.17} * em * smoothstep(0.86, 0.97, aState.x) / aSpot.zw;
    vInk = aInk.xy;
    vec2 rest = aSpot.xy + position.xy * trim * aSpot.zw;
    vWash = aSpan.z;
    vRest = vec3(rest, (rest.x - aSpan.x) / (aSpan.y - aSpan.x));
    vUv = (uv - 0.5) * trim + 0.5;
    vCell = aCell;
    vState = aState;
    vSize = aSpot.zw;
    // One very slow swell passes along the line, so neighbours move almost together.
    vec2 sway = vec2(sin(uTime * 0.41 + aSpot.y) * 0.030,
                     sin(uTime * 0.55 - aSpot.x * 0.62) * 0.036 + sin(uTime * 0.33) * 0.020);
    float c = cos(aInk.z), s = sin(aInk.z);
    vec2 p = aSpot.xy + mat2(c, s, -s, c) * (position.xy * trim * aSpot.zw) + aState.yz + sway * aState.x;
    ${shadow ? "p += vec2(0.053, -0.090) * em * aState.x;" : ""}
    // The same ripples that bend the light bend the letters, a little and never past reading.
    vec2 lean = ripples(p).xy;
    p -= lean / (1.0 + length(lean)) * 0.060 + refraction(p) * 0.25 * (1.0 - aState.x);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;

const fragment = (shadow: boolean) => /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying vec4 vCell, vState;
  varying vec2 vSize, vInk; // kind, font size
  varying vec3 vRest;       // where it rests, and how far across the coloured word
  uniform sampler2D uWords;
  uniform float uDay;
  varying float vWash;
  vec4 ink(vec2 at) {
    vec2 rim = min(at, 1.0 - at);
    return texture2D(uWords, vCell.xy + clamp(at, 0.0, 1.0) * vCell.zw) * step(0.0, min(rim.x, rim.y));
  }
  // Soft copies, spread in a spiral: the look of something still under the surface.
  vec4 soft(vec2 at, float radius, int count) {
    vec2 wide = vec2(radius) / vSize;
    float level = log2(max(radius / vSize.y * vCell.w * float(textureSize(uWords, 0).y) * 0.8, 1.0));
    vec4 sum = vec4(0.0);
    for (int i = 0; i < count; i++) {
      float n = float(i) + 0.5;
      float a = n * 2.39996;
      vec2 to = clamp(at + vec2(cos(a), sin(a)) * sqrt(n / float(count)) * wide, 0.0, 1.0);
      sum += textureLod(uWords, vCell.xy + to * vCell.zw, level);
    }
    return sum / float(count);
  }
  vec3 kohaku(float x) {
    vec3 c = mix(${rgb(KOHAKU[0][1])}, ${rgb(KOHAKU[1][1])}, smoothstep(0.0, 0.34, x));
    c = mix(c, ${rgb(KOHAKU[2][1])}, smoothstep(0.34, 0.68, x));
    return mix(c, ${rgb(KOHAKU[3][1])}, smoothstep(0.68, 1.0, x));
  }
  void main() {
    float level = vState.x;
    if (level < ${shadow ? "0.36" : "0.002"}) discard;
    float under = 1.0 - level;
    float em = vInk.y;
    ${shadow
      ? `float a = soft(vUv, em * (0.10 + 0.22 * under), 4).a * smoothstep(0.35, 1.0, level);
    gl_FragColor = vec4(mix(vec3(1.0), vec3(0.08, 0.26, 0.30), a * 0.9), 1.0);`
      : `float blur = em * 0.34 * pow(under, 1.25);
    vec4 art = under < 0.01 ? ink(vUv) : mix(ink(vUv), soft(vUv, blur, 7), smoothstep(0.0, 0.12, under));
    vec3 color = mix(${rgb(PLAIN)}, vec3(1.0, 0.985, 0.94), vState.w);
    vec4 spill = vec4(0.0);
    if (vInk.x > 1.5) {
      // The petal keeps its own colours, a little dimmer at night.
      color = art.rgb / max(art.a, 0.001) * mix(0.90, 1.0, uDay);
    } else if (vInk.x > 0.5) {
      // Colour spreads through the word the way paint does in water: uneven, richest at its edge.
      vec2 q = vRest.xy / em;
      float uneven = sin(q.x * 5.1 + sin(q.y * 6.3) * 1.4) * sin(q.y * 7.7 - q.x * 2.9) + 0.5 * sin(q.x * 13.0 + q.y * 11.0);
      float m = smoothstep(0.0, 0.34, vWash * 1.66 - vRest.z - 0.12 - 0.09 * uneven);
      vec3 paint = ${rgb(KOHAKU[0][1])};
      color = mix(color, mix(paint, kohaku(vRest.z), smoothstep(0.35, 1.0, m)), m);
      float edge = 4.0 * m * (1.0 - m);
      if (edge > 0.01) spill = vec4(paint, 1.0) * soft(vUv, em * 0.15, 5).a * edge * 0.6;
    }
    float a = art.a * smoothstep(0.0, 0.62, level);
    // Deep letters take the colour of the water.
    vec3 deep = mix(vec3(0.30, 0.52, 0.52), vec3(0.45, 0.78, 0.78), uDay);
    gl_FragColor = vec4(mix(deep, color, smoothstep(0.15, 0.85, level)) * a, a) + spill * level * (1.0 - a);`}
  }
`;

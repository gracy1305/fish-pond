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
import { clamp } from "./random";
import { waterChunk } from "./water";

export type Line = "question" | "heavy" | "okay" | "good" | "again";
export const LINES: Line[] = ["question", "heavy", "okay", "good", "again"];
export const CHOICES = ["heavy", "okay", "good"] as const;
export type Choice = (typeof CHOICES)[number];

type Letter = {
  line: Line;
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
};

export type Box = { left: number; right: number; top: number; bottom: number };

const MOST = 48;
const RISE = 1.15;
const FALL = 1.5;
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
  private state = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private meshes: Mesh[];
  private art: IUniform = { value: null };
  private glow = new Map<Line, number>();
  private boxes = new Map<Line, Box>();
  /** The word being looked at, if any. */
  over: Line | null = null;

  constructor(private root: HTMLElement, private canvas: HTMLCanvasElement, scene: Scene, shared: Record<string, IUniform>) {
    // A small net per letter, so a ripple can bend it without any work per pixel.
    const square = new PlaneGeometry(1, 1, 5, 7);
    this.geometry.setAttribute("position", square.getAttribute("position"));
    this.geometry.setAttribute("uv", square.getAttribute("uv"));
    this.geometry.setIndex(square.getIndex());
    this.geometry.setAttribute("aSpot", this.spot);
    this.geometry.setAttribute("aCell", this.cell);
    this.geometry.setAttribute("aState", this.state);
    const uniforms = { ...shared, uWords: this.art };
    const make = (blend: typeof overlay | typeof shading, shadow: boolean) =>
      new Mesh(this.geometry, new ShaderMaterial({ ...blend, uniforms, vertexShader: vertex(shadow), fragmentShader: fragment(shadow) }));
    this.meshes = [make(shading, true), make(overlay, false)];
    // On the surface: above the koi and the ripples, and above the pads so nothing hides a letter.
    this.meshes.forEach((m, i) => {
      m.renderOrder = 8 + i * 0.1;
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
    const drawn: { text: string; font: string; em: number; rect: DOMRect; line: Line }[] = [];
    this.boxes.clear();
    for (const line of LINES) {
      const text = this.root.querySelector(`[data-line="${line}"]`)?.firstChild;
      if (!(text instanceof Text)) continue;
      const style = getComputedStyle(text.parentElement as HTMLElement);
      const em = parseFloat(style.fontSize);
      const range = document.createRange();
      [...text.data].forEach((char, i) => {
        if (!char.trim()) return;
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const rect = range.getBoundingClientRect();
        drawn.push({ text: char, font: `${style.fontWeight} ${em * sharp}px ${style.fontFamily}`, em, rect, line });
        const y = halfHeight - ((rect.top + rect.bottom) / 2 - page.top) * unit;
        const box = this.boxes.get(line) ?? { left: Infinity, right: -Infinity, top: y + em * unit * 0.45, bottom: y - em * unit * 0.45 };
        box.left = Math.min(box.left, (rect.left - page.left) * unit - halfWidth);
        box.right = Math.max(box.right, (rect.right - page.left) * unit - halfWidth);
        this.boxes.set(line, box);
      });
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
    drawn.forEach(({ text, font, em }, i) => {
      pen.font = font;
      const pad = em * PAD * sharp;
      pen.fillText(text, cells[i].x + pad, cells[i].y + pad + pen.measureText(text).fontBoundingBoxAscent);
    });
    this.texture?.dispose();
    this.texture = new CanvasTexture(this.picture);
    this.texture.colorSpace = NoColorSpace;
    this.texture.premultiplyAlpha = true;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.magFilter = LinearFilter;
    this.art.value = this.texture;

    this.letters = drawn.slice(0, MOST).map(({ em, rect, line }, i) => ({
      line,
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
    }));
    this.letters.forEach((l, i) => {
      this.spot.setXYZW(i, l.x, l.y, l.width, l.height);
      this.cell.setXYZW(i, ...l.cell);
    });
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
    for (const line of LINES) {
      const now = this.glow.get(line) ?? 0;
      this.glow.set(line, now + ((this.over === line ? 1 : 0) - now) * (1 - Math.exp(-dt / 0.35)));
    }
    this.write();
  }

  private write() {
    let any = false;
    this.letters.forEach((l, i) => {
      const up = ease((this.time - l.up) / RISE);
      const down = ease((this.time - l.down) / FALL);
      const level = up * (1 - down);
      any ||= level > 0;
      const below = 1 - up;
      this.state.setXYZW(
        i,
        level,
        l.fromX * below,
        l.fromY * below - l.em * (0.2 * below + 0.34 * down),
        this.glow.get(l.line) ?? 0,
      );
    });
    this.state.needsUpdate = true;
    for (const mesh of this.meshes) mesh.visible = any;
  }

  dispose() {
    this.texture?.dispose();
    this.geometry.dispose();
    this.meshes.forEach((m) => (m.material as ShaderMaterial).dispose());
  }
}

const vertex = (shadow: boolean) => /* glsl */ `
  attribute vec4 aSpot;  // middle x, middle y, width, height
  attribute vec4 aCell;  // left, bottom, width, height in the picture
  attribute vec4 aState; // 0 deep to 1 afloat, offset x, offset y, being looked at
  varying vec2 vUv;
  varying vec4 vCell, vState;
  varying vec2 vSize;
  ${waterChunk}
  void main() {
    if (aState.x < 0.002) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    // Room for the blur is only needed below; afloat, each letter covers little water.
    float em = aSpot.w * 0.48;
    vec2 trim = 1.0 - 2.0 * ${PAD - 0.17} * em * smoothstep(0.86, 0.97, aState.x) / aSpot.zw;
    vUv = (uv - 0.5) * trim + 0.5;
    vCell = aCell;
    vState = aState;
    vSize = aSpot.zw;
    // One very slow swell passes along the line, so neighbours move almost together.
    vec2 sway = vec2(sin(uTime * 0.41 + aSpot.y) * 0.030,
                     sin(uTime * 0.55 - aSpot.x * 0.62) * 0.036 + sin(uTime * 0.33) * 0.020);
    vec2 p = aSpot.xy + position.xy * trim * aSpot.zw + aState.yz + sway * aState.x;
    ${shadow ? "p += vec2(0.026, -0.044) * aSpot.w * aState.x;" : ""}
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
  varying vec2 vSize;
  uniform sampler2D uWords;
  uniform float uDay;
  float ink(vec2 at) {
    vec2 rim = min(at, 1.0 - at);
    return texture2D(uWords, vCell.xy + clamp(at, 0.0, 1.0) * vCell.zw).a * step(0.0, min(rim.x, rim.y));
  }
  // Soft copies, spread in a spiral: the look of something still under the surface.
  float soft(vec2 at, float radius, int count) {
    vec2 wide = vec2(radius) / vSize;
    float level = log2(max(radius / vSize.y * vCell.w * float(textureSize(uWords, 0).y) * 0.55, 1.0));
    float sum = 0.0;
    for (int i = 0; i < count; i++) {
      float n = float(i) + 0.5;
      float a = n * 2.39996;
      vec2 to = clamp(at + vec2(cos(a), sin(a)) * sqrt(n / float(count)) * wide, 0.0, 1.0);
      sum += textureLod(uWords, vCell.xy + to * vCell.zw, level).a;
    }
    return sum / float(count);
  }
  void main() {
    float level = vState.x;
    if (level < 0.002) discard;
    float under = 1.0 - level;
    float em = vSize.y * 0.40;
    ${shadow
      ? `float a = soft(vUv, em * (0.10 + 0.22 * under), under < 0.05 ? 5 : 14) * smoothstep(0.35, 1.0, level);
    gl_FragColor = vec4(mix(vec3(1.0), vec3(0.10, 0.30, 0.34), a * 0.85), 1.0);`
      : `float blur = em * 0.34 * pow(under, 1.25);
    float a = under < 0.01 ? ink(vUv) : mix(ink(vUv), soft(vUv, blur, 14), smoothstep(0.0, 0.12, under));
    a *= smoothstep(0.0, 0.62, level);
    // Deep letters take the colour of the water; afloat they are plain ivory.
    vec3 deep = mix(vec3(0.30, 0.52, 0.52), vec3(0.45, 0.78, 0.78), uDay);
    vec3 ivory = mix(vec3(0.957, 0.925, 0.847), vec3(1.0, 0.985, 0.94), vState.w);
    gl_FragColor = vec4(mix(deep, ivory, smoothstep(0.15, 0.85, level)) * a, a);`}
  }
`;

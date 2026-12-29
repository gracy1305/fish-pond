import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector2,
  type IUniform,
  type Scene,
} from "three";
import { overlay } from "./koi";
import { clamp } from "./random";
import { waterChunk } from "./water";

/** Most golden words there can ever be on the page. */
const MOST = 14;
/** Specks of dust that can be on the water at once. */
const SPECKS = 1400;
/** How far the dark hush round the letters reaches, in font sizes. */
const PAD = 0.5;
/** How long a word takes to become dust, in seconds. */
export const MELTS = 0.8;

type Word = {
  button: HTMLElement;
  /** It floats; the others stay where they are. */
  floats: boolean;
  /** Middle and size with its clear border, in pixels of the page. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where there is ink, from its middle, in pixels. */
  ink: [number, number][];
  cell: [number, number, number, number];
  /** What it was drawn with; the picture is only drawn anew when this changes. */
  as: string;
  seen: number;
  looked: number;
  melt: number;
  /** How much of its dust it leaves then, when others go with it. */
  much: number;
  over: boolean;
  dx: number;
  dy: number;
  tilt: number;
  /** Specks owed, and how willingly it sheds them just now. */
  owed: number;
  /** Its own rhythm. */
  own: number[];
};

/**
 * The golden words: everything that can be tapped. The page holds the real buttons, for fingers, keys and
 * screen readers; this draws them on the water in gold leaf, lets them float, and lets fine dust come off them.
 */
export class Gold {
  private words: Word[] = [];
  private unit = 1;
  private half = { x: 1, y: 1 };
  private drift = { x: 0, y: 0 };
  private time = 0;
  private next = 0;
  private picture = document.createElement("canvas");
  private texture: CanvasTexture | null = null;
  private letters = new InstancedBufferGeometry();
  private spot = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private cell = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private move = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private state = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private dust = new BufferGeometry();
  private from = new BufferAttribute(new Float32Array(SPECKS * 4), 4);
  private go = new BufferAttribute(new Float32Array(SPECKS * 4), 4);
  private hub = new BufferAttribute(new Float32Array(SPECKS * 4), 4);
  private look = new BufferAttribute(new Float32Array(SPECKS * 4), 4);
  private own = { uGold: { value: null } as IUniform, uNow: { value: 0 }, uUnit: { value: 1 }, uSharp: { value: 1 }, uRing: { value: new Vector2() }, uAge: { value: 9 } };
  private meshes: (Mesh | Points)[];
  /** On a phone all six are small and close together, so each sheds less. */
  private light = 1;
  /** Fewer specks, for devices that find it hard. */
  sparse = false;

  constructor(private root: HTMLElement, private canvas: HTMLCanvasElement, scene: Scene, shared: Record<string, IUniform>, private ripple: (x: number, y: number) => void) {
    // A small net, so a ripple can bend a word as it passes.
    const net = new PlaneGeometry(1, 1, 28, 4);
    this.letters.setAttribute("position", net.getAttribute("position"));
    this.letters.setAttribute("uv", net.getAttribute("uv"));
    this.letters.setIndex(net.getIndex());
    for (const [name, a] of Object.entries({ aSpot: this.spot, aCell: this.cell, aMove: this.move, aState: this.state })) this.letters.setAttribute(name, a);
    this.letters.instanceCount = 0;
    this.dust.setAttribute("position", new BufferAttribute(new Float32Array(SPECKS * 3), 3));
    for (const [name, a] of Object.entries({ aFrom: this.from, aGo: this.go, aHub: this.hub, aLook: this.look })) this.dust.setAttribute(name, a);
    for (let i = 0; i < SPECKS; i++) this.from.setW(i, -99);
    const make = (vertexShader: string, fragmentShader: string) => new ShaderMaterial({ ...overlay, uniforms: { ...shared, ...this.own }, vertexShader, fragmentShader });
    this.meshes = [new Mesh(new PlaneGeometry(1, 1), make(ringVertex, ringFragment)), new Mesh(this.letters, make(wordVertex, wordFragment)), new Points(this.dust, make(dustVertex, dustFragment))];
    this.meshes.forEach((m, i) => {
      m.renderOrder = 6.9 + i * 0.01;
      m.frustumCulled = m.visible = false;
      scene.add(m);
    });
  }

  /** These are the golden words from now on; the first of them float. */
  take(floating: HTMLElement[], still: HTMLElement[]) {
    this.words = [...floating, ...still].map((button, i) => ({
      button, floats: i < floating.length, x: 0, y: 0, w: 0, h: 0, ink: [], cell: [0, 0, 0, 0], as: "", seen: 0, looked: 0, melt: 0, much: 1, over: false, dx: 0, dy: 0, tilt: 0, owed: 0,
      own: Array.from({ length: 6 }, () => Math.random()),
    }));
    this.read();
  }

  layout(halfWidth: number, halfHeight: number) {
    this.half = { x: halfWidth, y: halfHeight };
    this.read();
  }

  /** Read from the page where each word is, and draw them all if they look different. */
  read() {
    const page = this.canvas.getBoundingClientRect();
    if (!this.words.length || !page.width) return;
    this.unit = (this.half.x * 2) / page.width;
    this.own.uUnit.value = this.unit;
    const style = getComputedStyle(this.words[0].button.parentElement as HTMLElement);
    this.drift = { x: parseFloat(style.getPropertyValue("--drift-x")) || 0, y: parseFloat(style.getPropertyValue("--drift-y")) || 0 };
    this.light = Math.min(page.width, page.height) < 600 ? 0.42 : 1;
    const sharp = Math.min(window.devicePixelRatio || 1, 2);
    const range = document.createRange();
    const fonts = this.words.map((w) => {
      const { button } = w;
      if (w.floats) button.style.transform = "translate(-50%, -50%)";
      range.selectNodeContents(button);
      const r = range.getBoundingClientRect();
      const s = getComputedStyle(button);
      const em = parseFloat(s.fontSize);
      w.x = (r.left + r.right) / 2 - page.left;
      w.y = (r.top + r.bottom) / 2 - page.top;
      w.w = r.width + 2 * PAD * em;
      w.h = em * (1.2 + 2 * PAD);
      return { em, font: `${s.fontStyle} ${s.fontWeight} ${em * sharp}px ${s.fontFamily}` };
    });
    const as = this.words.map((w, i) => `${w.button.textContent}|${fonts[i].font}|${Math.round(w.w)}`);
    if (as.some((a, i) => a !== this.words[i].as)) this.paint(fonts, sharp);
    this.words.forEach((w, i) => (w.as = as[i]));
    this.write();
  }

  private paint(fonts: { em: number; font: string }[], sharp: number) {
    const across = 2048;
    let [x, y, row] = [0, 0, 0];
    const cells = this.words.map(({ w, h }) => {
      const [cw, ch] = [Math.ceil(w * sharp), Math.ceil(h * sharp)];
      if (x + cw > across) [x, y, row] = [0, y + row, 0];
      const cell = { x, y, w: cw, h: ch };
      x += cw;
      row = Math.max(row, ch);
      return cell;
    });
    const tall = Math.max(y + row, 1);
    const { picture } = this;
    picture.width = across;
    picture.height = tall;
    const pen = picture.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, across, tall);
    pen.globalCompositeOperation = "lighter";
    pen.textAlign = "center";
    pen.textBaseline = "alphabetic";
    this.words.forEach((word, i) => {
      const c = cells[i];
      const { em, font } = fonts[i];
      const text = word.button.textContent ?? "";
      pen.save();
      pen.beginPath();
      pen.rect(c.x, c.y, c.w, c.h);
      pen.clip();
      pen.font = font;
      const m = pen.measureText(text);
      const base = c.y + c.h / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
      const mid = c.x + c.w / 2;
      // Green holds a soft dark hush round the letters, drawn as the shadow of a word far off the picture.
      pen.fillStyle = "#000";
      pen.shadowOffsetX = across * 2;
      for (const [blur, color] of [[0.09, "rgb(0 120 0)"], [0.26, "rgb(0 130 0)"], [0.5, "rgb(0 90 0)"]] as const) {
        pen.shadowColor = color;
        pen.shadowBlur = em * blur * sharp;
        for (let n = 0; n < 2; n++) pen.fillText(text, mid - across * 2, base);
      }
      pen.shadowColor = "transparent";
      pen.fillStyle = "#f00";
      pen.fillText(text, mid, base);
      pen.restore();
      word.cell = [c.x / across, 1 - (c.y + c.h) / tall, c.w / across, c.h / tall];
      // Dust comes off the letters themselves.
      word.ink = [];
      if (!word.w) return;
      const { data } = pen.getImageData(c.x, c.y, c.w, c.h);
      for (let tries = 0; tries < 9000 && word.ink.length < 420; tries++) {
        const [px, py] = [Math.floor(Math.random() * c.w), Math.floor(Math.random() * c.h)];
        if (data[(py * c.w + px) * 4] > 140) word.ink.push([px / sharp - c.w / sharp / 2, py / sharp - c.h / sharp / 2]);
      }
    });
    this.texture?.dispose();
    this.texture = new CanvasTexture(picture);
    this.texture.colorSpace = NoColorSpace;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.magFilter = LinearFilter;
    this.own.uGold.value = this.texture;
  }

  /** Which of them can be seen now. */
  show: (button: HTMLElement) => boolean = () => false;

  private of(button: HTMLElement) {
    return this.words.find((w) => w.button === button);
  }

  /** Someone is about to tap it: it brightens, dust gathers round it, and a ripple opens under it. */
  over(button: HTMLElement, on: boolean) {
    const word = this.of(button);
    if (!word || word.over === on) return;
    word.over = on;
    if (on && word.seen > 0.3) this.ripple(...this.at(word));
  }

  /** It was tapped, and comes apart. Says how long that takes, in seconds. */
  dissolve(button: HTMLElement, much = 1) {
    const word = this.of(button);
    if (!word || word.seen < 0.1) return 0;
    if (!word.melt) word.melt = 0.001;
    word.much = much;
    return MELTS;
  }

  /** A soft ring of gold spreads from it. */
  ring(button: HTMLElement) {
    const word = this.of(button);
    if (!word) return;
    const [x, y] = this.at(word);
    this.own.uRing.value.set(x, y);
    this.own.uAge.value = 0;
    this.ripple(x, y);
    this.gather(word, 26);
  }

  private at(w: Word): [number, number] {
    return [(w.x + w.dx) * this.unit - this.half.x, this.half.y - (w.y + w.dy) * this.unit];
  }

  /** One speck. Speeds in pixels a second, up the page. */
  private speck(x: number, y: number, vx: number, vy: number, tone: number, spin = 0, hub = [0, 0, 1], wait = 0) {
    const i = this.next;
    this.next = (i + 1) % SPECKS;
    // Mostly the finest dust, and now and then a flake.
    const size = 0.7 + 1.35 * Math.random() ** 3;
    this.from.setXYZW(i, x, y, 2 + Math.random(), this.time + wait);
    this.go.setXYZW(i, vx * this.unit, vy * this.unit, size, Math.random());
    this.hub.setXYZW(i, hub[0], hub[1], hub[2], spin);
    this.look.setXYZW(i, clamp(tone, 0, 1), 0.45 + 0.55 * Math.random(), 0, 0);
  }

  /** Off the letters, left behind by a word that floats on. */
  private shed(w: Word, vx: number, vy: number, near = -1) {
    if (!w.ink.length) return;
    let [px, py] = w.ink[Math.floor(Math.random() * w.ink.length)];
    // Uneven: a few often come from the same place.
    if (near >= 0) for (let n = 0; n < 6; n++) {
      const other = w.ink[Math.floor(Math.random() * w.ink.length)];
      if (Math.abs(other[0] - near) < Math.abs(px - near)) [px, py] = other;
    }
    const [x, y] = this.at(w);
    const wild = 5;
    this.speck(x + px * this.unit, y - py * this.unit, vx + (Math.random() - 0.5) * wild, vy + (Math.random() - 0.5) * wild - 2, px / w.w + 0.5);
  }

  /** Round the word, coming a little closer. */
  private gather(w: Word, count: number) {
    const [x, y] = this.at(w);
    const flat = (w.h * 0.5) / (w.w * 0.5);
    for (let n = 0; n < (this.sparse ? count / 3 : count); n++) {
      const a = Math.random() * Math.PI * 2;
      const r = (w.w / 2) * (0.98 + 0.3 * Math.random()) * this.unit;
      this.speck(x + Math.cos(a) * r, y + Math.sin(a) * r * flat * 1.15, 0, 0, Math.cos(a) / 2 + 0.5, 0.75 + 0.5 * Math.random(), [x, y, flat * 1.15]);
    }
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    this.own.uNow.value = t;
    this.own.uAge.value += dt;
    this.own.uSharp.value = this.canvas.width / (this.canvas.clientWidth || 1);
    let any = false;
    const before = this.next;
    for (const w of this.words) {
      const shown = this.show(w.button);
      if (w.melt > 0) {
        const last = w.melt;
        w.melt = Math.min(w.melt + dt / MELTS, 1);
        // The dust leaves each letter as it goes.
        const many = (this.sparse ? 130 : 420) * w.much * (w.melt - last);
        for (w.owed += many; w.owed >= 1; w.owed--) {
          const a = Math.random() * Math.PI * 2;
          const push = 4 + 26 * Math.random() ** 2;
          this.shed(w, Math.cos(a) * push + 5, Math.sin(a) * push * 0.7, (w.melt - 0.5) * w.w * 0.95);
        }
        // Whole again only once nobody can see it.
        if (w.melt === 1 && !shown) w.melt = w.seen = 0;
      } else {
        w.seen = clamp(w.seen + (shown ? dt / 1.1 : -dt / 0.45), 0, 1);
      }
      w.looked += ((w.over && shown ? 1 : 0) - w.looked) * (1 - Math.exp(-dt / 0.22));
      let [vx, vy] = [0, 0];
      if (w.floats) {
        // Three slow waves that never fall in step. It holds nearly still for whoever is about to tap it.
        const s = (i: number, period: number) => Math.sin((t / (period * (0.9 + 0.2 * w.own[i])) + w.own[i + 1]) * Math.PI * 2);
        const to = { x: this.drift.x * (0.72 * s(0, 21) + 0.28 * s(1, 9)), y: this.drift.y * (0.7 * s(2, 16) + 0.3 * s(3, 7.5)), tilt: 0.026 * s(4, 14) + 0.008 * s(2, 6) };
        const ease = 1 - Math.exp(-dt / 0.5);
        const calm = 1 - w.looked;
        const [x, y] = [w.dx, w.dy];
        w.dx += (to.x - w.dx) * ease * calm;
        w.dy += (to.y - w.dy) * ease * calm;
        w.tilt += (to.tilt - w.tilt) * ease * calm;
        [vx, vy] = [(w.dx - x) / Math.max(dt, 0.001), (w.dy - y) / Math.max(dt, 0.001)];
        if (w.seen > 0) w.button.style.transform = `translate(-50%, -50%) translate(${w.dx.toFixed(2)}px, ${w.dy.toFixed(2)}px) rotate(${(-w.tilt).toFixed(4)}rad)`;
      }
      if (w.seen > 0.5 && !w.melt) {
        any = true;
        // It comes in breaths, more and then hardly any.
        const breath = Math.max(0.12, 0.55 + 0.75 * Math.sin(t * 0.7 + w.own[0] * 9) + 0.5 * Math.sin(t * 1.9 + w.own[1] * 9));
        w.owed += dt * (w.floats ? 58 * this.light : 4) * breath * (this.sparse ? 0.3 : 1);
        const pace = Math.hypot(vx, vy) || 1;
        for (; w.owed >= 1; w.owed--) {
          const back = w.floats ? 6 + 15 * Math.random() : 0;
          this.shed(w, (-vx / pace) * back, (vy / pace) * back, Math.random() < 0.6 ? Math.sin(t * 0.31 + w.own[2] * 9) * w.w * 0.45 : -1);
        }
        if (w.looked > 0.2 && w.over && Math.random() < dt * 30) this.gather(w, 1);
      }
      any ||= w.seen > 0 || w.melt > 0;
    }
    if (this.next !== before) for (const a of [this.from, this.go, this.hub, this.look]) a.needsUpdate = true;
    this.busy = any ? 3.2 : this.busy - dt;
    const [ring, words, dust] = this.meshes;
    ring.visible = this.own.uAge.value < 2;
    words.visible = any;
    dust.visible = this.busy > 0;
    this.write();
  }
  /** Dust is still on the water for a while after its word has gone. */
  private busy = 0;

  private write() {
    this.words.forEach((w, i) => {
      const { unit } = this;
      this.spot.setXYZW(i, w.x * unit - this.half.x, this.half.y - w.y * unit, w.w * unit, w.h * unit);
      this.cell.setXYZW(i, ...w.cell);
      this.move.setXYZW(i, w.dx * unit, -w.dy * unit, w.tilt, w.floats ? 1 : 0);
      const seen = w.seen * w.seen * (3 - 2 * w.seen);
      this.state.setXYZW(i, seen, w.looked, w.melt, w.own[5]);
    });
    this.letters.instanceCount = this.words.length;
    for (const a of [this.spot, this.cell, this.move, this.state]) a.needsUpdate = true;
  }

  dispose() {
    this.texture?.dispose();
    this.meshes.forEach((m) => {
      m.geometry.dispose();
      (m.material as ShaderMaterial).dispose();
    });
  }
}

/** From warm gold, #F2B84B, to pale gold, #FFE9B0. */
const gold = /* glsl */ `
  vec3 goldAt(float x) { return mix(vec3(0.949, 0.722, 0.294), vec3(1.0, 0.914, 0.690), smoothstep(0.02, 0.98, x)); }
`;

const wordVertex = /* glsl */ `
  attribute vec4 aSpot;  // middle, width, height
  attribute vec4 aCell;  // its place in the picture
  attribute vec4 aMove;  // drift, tilt, whether it floats
  attribute vec4 aState; // seen, looked at, how far it has come apart, its own number
  varying vec2 vUv, vAt, vSize;
  varying vec4 vState;
  ${waterChunk}
  void main() {
    if (aState.x < 0.002) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    vUv = aCell.xy + uv * aCell.zw;
    vAt = uv;
    vSize = aSpot.zw;
    vState = aState;
    float c = cos(aMove.z), s = sin(aMove.z);
    vec2 p = aSpot.xy + aMove.xy + mat2(c, s, -s, c) * (position.xy * aSpot.zw);
    // The same ripples that bend the light bend the letters, gently.
    p -= bend(p) * mix(0.045, 0.105, aMove.w);
    p.y += aMove.w * 0.012 * sin(p.x * 2.3 + uTime * 0.8);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;
const wordFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv, vAt, vSize;
  varying vec4 vState;
  uniform sampler2D uGold;
  ${gold}
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 art = texture2D(uGold, vUv).rg;
    // Coming apart, it crumbles from one side to the other, grain by grain.
    float left = 1.0;
    if (vState.z > 0.0) {
      vec2 q = vAt * vSize;
      float grain = 0.6 * noise(q * 30.0 + vState.w * 40.0) + 0.4 * noise(q * 11.0);
      left = smoothstep(-0.10, 0.10, vAt.x * 0.62 + grain * 0.55 - vState.z * 1.4 + 0.10);
    }
    vec3 color = mix(goldAt(vAt.x), vec3(1.0, 0.965, 0.86), vState.y * 0.62);
    float ink = art.r * left;
    float hush = min(art.g * 1.25, 1.0) * 0.66 * left * (1.0 - ink);
    gl_FragColor = vec4(color * ink + vec3(0.008, 0.10, 0.125) * hush, ink + hush) * vState.x;
  }
`;

const dustVertex = /* glsl */ `
  attribute vec4 aFrom; // where it left, how long it lasts, when
  attribute vec4 aGo;   // speed, size in pixels, its own number
  attribute vec4 aHub;  // middle of its circle, how flat that is, how fast it goes round
  attribute vec4 aLook; // tone, strength
  uniform float uNow, uUnit, uSharp;
  varying vec4 vLook;
  varying vec2 vLean;
  ${waterChunk}
  void main() {
    float t = uNow - aFrom.w, share = t / aFrom.z;
    if (t < 0.0 || share >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      return;
    }
    vec2 p = aFrom.xy;
    if (aHub.w > 0.0) {
      vec2 r = (p - aHub.xy) / vec2(1.0, aHub.z);
      float a = aHub.w * t, c = cos(a), s = sin(a);
      p = aHub.xy + mat2(c, s, -s, c) * r * (1.0 - 0.16 * smoothstep(0.0, 1.0, share)) * vec2(1.0, aHub.z);
    }
    // Carried on more and more slowly, and then only by the water.
    p += aGo.xy * (1.0 - exp(-t * 0.8)) / 0.8;
    float n = aGo.w * 6.283;
    p += uUnit * t * (3.2 * vec2(sin(uTime * 0.6 + p.y * 1.7 + n), cos(uTime * 0.5 + p.x * 1.3 + n * 2.0)) - vec2(0.0, 1.4));
    p -= bend(p) * 0.12;
    float seen = smoothstep(0.0, 0.10, share) * (1.0 - smoothstep(0.35, 1.0, share));
    float size = aGo.z * uSharp;
    // Smaller than a pixel is drawn as a fainter pixel.
    float drawn = max(size, 1.3);
    vLook = vec4(aLook.x, aLook.y * seen * min(size / 1.3, 1.0), drawn, aGo.w);
    float turn = n + t * (aGo.w - 0.5) * 1.6;
    vLean = vec2(cos(turn), sin(turn));
    gl_PointSize = drawn * 1.5 + 1.0;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;
const dustFragment = /* glsl */ `
  precision highp float;
  varying vec4 vLook;
  varying vec2 vLean;
  ${gold}
  void main() {
    // A tiny uneven flake, not a round dot.
    vec2 q = (gl_PointCoord - 0.5) * (vLook.z * 1.5 + 1.0);
    q = vec2(dot(q, vLean), dot(q, vec2(-vLean.y, vLean.x)));
    q.y *= 1.25 + 0.9 * fract(vLook.w * 7.3);
    float a = (1.0 - smoothstep(vLook.z * 0.5 - 0.4, vLook.z * 0.5 + 0.5, length(q))) * vLook.y;
    gl_FragColor = vec4(goldAt(vLook.x) * a, a);
  }
`;

const ringVertex = /* glsl */ `
  uniform vec2 uRing;
  varying vec2 vAway;
  void main() {
    vAway = position.xy * 7.0;
    gl_Position = projectionMatrix * viewMatrix * vec4(uRing + vAway, 0.0, 1.0);
  }
`;
const ringFragment = /* glsl */ `
  precision highp float;
  uniform float uAge;
  varying vec2 vAway;
  void main() {
    float d = length(vAway);
    float r = 0.35 + 2.7 * (1.0 - exp(-uAge * 1.5));
    float wide = 0.07 + 0.13 * uAge;
    float line = exp(-pow((d - r) / wide, 2.0)) + 0.30 * exp(-pow((d - r * 0.72) / (wide * 1.6), 2.0));
    float a = 0.72 * line * smoothstep(0.0, 0.06, uAge) * pow(max(1.0 - uAge / 1.9, 0.0), 1.4);
    gl_FragColor = vec4(vec3(0.985, 0.80, 0.44) * a, a * 0.85);
  }
`;

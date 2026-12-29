import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector4,
  type IUniform,
  type Scene,
  type Texture,
} from "three";
import { floatingFragment, floatingShadow, floatingVertex } from "./floating";
import { overlay, shading } from "./koi";
import { waterChunk } from "./water";
import type { Box } from "./words";

const blurFor = (art: Texture) => Math.log2((art.image as HTMLImageElement).width / 40);

/** What a floating picture is made of, for the light on it. */
export const FLOWER = 2.2;
export const PAPER = 3;

/** One small floating thing that can be put anywhere: a flower, a petal, a folded letter. */
export class Sprite {
  readonly shade: Mesh;
  readonly body: Mesh;
  private own: Record<string, IUniform>;

  constructor(scene: Scene, shape: PlaneGeometry, art: Texture, shared: Record<string, IUniform>, tone: number, lift: number) {
    this.own = {
      uArt: { value: art },
      uAt: { value: new Vector4() },
      uTilt: { value: new Vector2() },
      uShown: { value: 0 },
      uTone: { value: tone },
      uBlur: { value: blurFor(art) },
      uLift: { value: lift },
    };
    const make = (blend: typeof overlay | typeof shading, vertexShader: string, fragmentShader: string) =>
      new Mesh(shape, new ShaderMaterial({ ...blend, uniforms: { ...shared, ...this.own }, vertexShader, fragmentShader }));
    this.shade = make(shading, floatingVertex(true), floatingShadow);
    this.body = make(overlay, floatingVertex(false), floatingFragment);
    this.shade.frustumCulled = this.body.frustumCulled = this.shade.visible = this.body.visible = false;
    this.order = 6.6;
    scene.add(this.shade, this.body);
  }

  set order(order: number) {
    this.shade.renderOrder = order;
    this.body.renderOrder = order + 0.01;
  }

  set(x: number, y: number, size: number, turn: number, shown: number, tiltX = 0, tiltY = 0) {
    (this.own.uAt.value as Vector4).set(x, y, size, turn);
    (this.own.uTilt.value as Vector2).set(tiltX, tiltY);
    this.own.uShown.value = shown;
    this.shade.visible = this.body.visible = shown > 0.004;
  }

  /** How high above the water it is, for its shadow. */
  set lift(lift: number) {
    this.own.uLift.value = lift;
  }

  dispose() {
    this.shade.removeFromParent();
    this.body.removeFromParent();
    (this.shade.material as ShaderMaterial).dispose();
    (this.body.material as ShaderMaterial).dispose();
  }
}

/** Squares of the sheet's net; divisible by three, so the folds fall between them. */
const NET = 24;

/** The open letter: paper that folds in thirds both ways, floats, and takes ink. */
export class Sheet {
  private meshes: Mesh[];
  private geometry: PlaneGeometry;
  private picture = document.createElement("canvas");
  private words: CanvasTexture | null = null;
  private own = {
    uPaper: { value: null as Texture | null },
    uWords: { value: null as Texture | null },
    uBlur: { value: 4 },
    uAt: { value: new Vector4() },
    uSize: { value: new Vector2(1, 1) },
    uOpen: { value: new Vector2(0, 0) },
    uInk: { value: 0 },
    uShown: { value: 0 },
  };
  /** Where the page has the sheet, in pond units. */
  box: Box = { left: -1, right: 1, top: 1, bottom: -1 };
  /** Its size as drawn, on the way to the size its new words need. */
  private drawn = new Vector2(1, 1);

  constructor(scene: Scene, private canvas: HTMLCanvasElement, private place: HTMLElement, private papers: { wide: Texture; tall: Texture }, shared: Record<string, IUniform>) {
    this.geometry = new PlaneGeometry(1, 1, NET, NET);
    // The middle is drawn first, then the sides that fold over it, then the top and bottom over those.
    const index = this.geometry.getIndex()!;
    const third = (i: number) => (i < NET / 3 || i >= (NET * 2) / 3 ? 1 : 0);
    const squares = Array.from({ length: NET * NET }, (_, i) => ({ at: i * 6, layer: third(i % NET) + 2 * third(Math.floor(i / NET)) }));
    squares.sort((a, b) => a.layer - b.layer || a.at - b.at);
    this.geometry.setIndex(squares.flatMap(({ at }) => [0, 1, 2, 3, 4, 5].map((n) => index.getX(at + n))));
    const uniforms = { ...shared, ...this.own };
    const make = (shadow: boolean) =>
      new Mesh(
        this.geometry,
        new ShaderMaterial({ ...(shadow ? shading : overlay), side: 2, uniforms, vertexShader: sheetVertex(shadow), fragmentShader: shadow ? sheetShadow : sheetFragment }),
      );
    this.meshes = [make(true), make(false)];
    this.meshes.forEach((m, i) => {
      m.renderOrder = 7 + i * 0.1;
      m.frustumCulled = m.visible = false;
      scene.add(m);
    });
  }

  get size() {
    return { x: this.box.right - this.box.left, y: this.box.top - this.box.bottom };
  }

  get middle() {
    return { x: (this.box.left + this.box.right) / 2, y: (this.box.top + this.box.bottom) / 2 };
  }

  /** Let the paper grow or shrink a little for other words. */
  ease(dt: number) {
    const k = 1 - Math.exp(-dt / 0.35);
    this.drawn.x += (this.size.x - this.drawn.x) * k;
    this.drawn.y += (this.size.y - this.drawn.y) * k;
    this.own.uSize.value.copy(this.drawn);
  }

  /** Read where the page has the sheet, and draw its text as ink. Gently: change size over a moment. */
  layout(halfWidth: number, halfHeight: number, gently = false) {
    const page = this.canvas.getBoundingClientRect();
    const rect = this.place.getBoundingClientRect();
    if (!rect.width) return;
    const unit = (halfWidth * 2) / (page.width || 1);
    this.box = {
      left: (rect.left - page.left) * unit - halfWidth,
      right: (rect.right - page.left) * unit - halfWidth,
      top: halfHeight - (rect.top - page.top) * unit,
      bottom: halfHeight - (rect.bottom - page.top) * unit,
    };
    const paper = rect.width > rect.height ? this.papers.wide : this.papers.tall;
    this.own.uPaper.value = paper;
    this.own.uBlur.value = blurFor(paper);
    // Turned from tall to wide there is nothing to grow into.
    const turned = this.drawn.x > this.drawn.y !== this.size.x > this.size.y;
    if (!gently || turned) this.drawn.set(this.size.x, this.size.y);
    this.own.uSize.value.copy(this.drawn);

    const sharp = Math.min(window.devicePixelRatio || 1, 2);
    this.picture.width = Math.round(rect.width * sharp);
    this.picture.height = Math.round(rect.height * sharp);
    const pen = this.picture.getContext("2d") as CanvasRenderingContext2D;
    pen.fillStyle = "#fff";
    pen.textBaseline = "alphabetic";
    const texts = document.createTreeWalker(this.place, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      if (text.parentElement?.closest("button, textarea, .report")) continue;
      const style = getComputedStyle(text.parentElement as HTMLElement);
      pen.font = `${style.fontStyle} ${style.fontWeight} ${parseFloat(style.fontSize) * sharp}px ${style.fontFamily}`;
      const rise = pen.measureText("H").fontBoundingBoxAscent;
      for (const word of text.data.matchAll(/\S+/g)) {
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        const lines = range.getClientRects();
        if (lines.length < 2 || lines[0].top === lines[lines.length - 1].top) {
          const at = range.getBoundingClientRect();
          pen.fillText(word[0], (at.left - rect.left) * sharp, (at.top - rect.top) * sharp + rise);
          continue;
        }
        // One long word over several lines.
        let on = word.index;
        for (const letter of word[0]) {
          range.setStart(text, on);
          range.setEnd(text, (on += letter.length));
          const at = range.getBoundingClientRect();
          pen.fillText(letter, (at.left - rect.left) * sharp, (at.top - rect.top) * sharp + rise);
        }
      }
    }
    if (/\p{Extended_Pictographic}/u.test(this.place.textContent ?? "")) this.inkOver(pen);
    this.words?.dispose();
    this.words = new CanvasTexture(this.picture);
    this.words.colorSpace = NoColorSpace;
    this.words.minFilter = LinearMipmapLinearFilter;
    this.words.magFilter = LinearFilter;
    this.own.uWords.value = this.words;
  }

  /** Emoji bring their own colors; on this paper they are drawn in ink like everything else, dark where they are dark. */
  private inkOver(pen: CanvasRenderingContext2D) {
    const all = pen.getImageData(0, 0, this.picture.width, this.picture.height);
    const d = all.data;
    for (let i = 0; i < d.length; i += 4) {
      const bright = (0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2]) / 255;
      const grey = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 12;
      if (!d[i + 3] || (grey && bright > 0.97)) continue;
      d[i + 3] *= 0.28 + 0.72 * (1 - bright);
      d[i] = d[i + 1] = d[i + 2] = 255;
    }
    pen.putImageData(all, 0, 0);
  }

  /** Open runs from 0 to 1 each way; ink from 0, none, to 1, dry. */
  set(x: number, y: number, scale: number, turn: number, openX: number, openY: number, ink: number, shown: number) {
    this.own.uAt.value.set(x, y, scale, turn);
    this.own.uOpen.value.set(openX, openY);
    this.own.uInk.value = ink;
    this.own.uShown.value = shown;
    this.meshes.forEach((m) => (m.visible = shown > 0.004));
  }

  dispose() {
    this.words?.dispose();
    this.geometry.dispose();
    this.meshes.forEach((m) => (m.material as ShaderMaterial).dispose());
  }
}

const sheetVertex = (shadow: boolean) => /* glsl */ `
  varying vec2 vUv, vPond;
  varying vec3 vFold; // light on this part, 1 where its back shows, how much shadow it may add
  uniform vec4 uAt;
  uniform vec2 uSize, uOpen;
  ${waterChunk}
  // Place along one side, height above the water, light, and 1 where the back shows.
  vec4 folded(float t, float open) {
    float side = t < 0.0 ? -1.0 : 1.0;
    float d = max(abs(t) - 1.0 / 6.0, 0.0);
    if (d <= 0.0001) return vec4(t, 0.0, 1.0, 0.0);
    float a = (1.0 - open) * 3.10;
    return vec4(side * (1.0 / 6.0 + d * cos(a)), d * sin(a), 1.0 - (side > 0.0 ? 0.26 : 0.15) * sin(a), step(cos(a), 0.0));
  }
  void main() {
    vUv = uv;
    vec4 x = folded(position.x, uOpen.x), y = folded(position.y, uOpen.y);
    vFold = vec3(x.z * y.z, abs(x.w - y.w), (abs(position.x) > 0.1667 ? smoothstep(0.35, 0.8, uOpen.x) : 1.0) * (abs(position.y) > 0.1667 ? smoothstep(0.35, 0.8, uOpen.y) : 1.0));
    vec2 p = vec2(x.x, y.x) * uSize * uAt.z * (1.0 + 0.22 * (x.y + y.y));
    float flat_ = uOpen.x * uOpen.y;
    // Paper on water gives a little, slowest at the middle.
    p *= 1.0 + 0.006 * flat_ * vec2(sin(uTime * 0.43 + position.y * 3.0), sin(uTime * 0.37 + position.x * 2.6));
    float c = cos(uAt.w), s = sin(uAt.w);
    p = mat2(c, s, -s, c) * p + uAt.xy;
    vPond = p;
    ${shadow ? "p += vec2(0.20, -0.34) * (1.0 + 1.6 * (x.y + y.y));" : ""}
    p -= bend(vPond) * 0.075;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;

const sheetFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv, vPond;
  varying vec3 vFold;
  uniform sampler2D uPaper, uWords;
  uniform vec2 uSize, uOpen;
  uniform float uInk, uShown;
  ${waterChunk}
  float soak(vec2 p) {
    return 0.5 + 0.25 * (sin(p.x * 3.1 + 1.7 * sin(p.y * 2.3)) + sin(p.y * 4.7 - p.x * 1.9));
  }
  void main() {
    vec4 paper = texture2D(uPaper, vUv); // premultiplied
    if (paper.a < 0.004) discard;
    float sun = lightAt(vPond).z;
    // The water lifts it here and there, and light slides over it.
    float swell = sin(vPond.x * 0.9 + uTime * 0.31) * sin(vPond.y * 1.1 - uTime * 0.27);
    float lit = vFold.x * mix(1.0, 0.93, vFold.y) * (1.0 + 0.018 * swell + 0.10 * dot(ripples(vPond).xy, vec2(-0.6, 0.8)));
    // Where it was folded, a line you can only just see.
    vec2 crease = abs(abs(vUv - 0.5) - 1.0 / 6.0) * uSize;
    lit *= 1.0 - 0.035 * (exp(-crease.x * crease.x * 900.0) + exp(-crease.y * crease.y * 900.0));
    vec3 color = paperIn(paper.rgb, sun) * lit;
    if (uInk > 0.0 && vFold.y < 0.5) {
      // Ink reaches each part of the page in reading order: first a damp mark, then sharp.
      float wet = clamp((uInk * 1.75 - (1.0 - vUv.y) * 0.62 - vUv.x * 0.18 - 0.14 * soak(vUv * uSize)) / 0.62, 0.0, 1.0);
      float mark = textureLod(uWords, vUv, 5.0 * (1.0 - smoothstep(0.0, 0.8, wet))).a;
      float line = mix(mark, texture2D(uWords, vUv, -0.6).a, smoothstep(0.55, 0.95, wet));
      float damp = textureLod(uWords, vUv, 4.0).a * 1.5 * wet * (1.0 - wet);
      vec3 ink = vec3(0.059, 0.204, 0.212) * mix(0.85, 1.0, uDay) * paper.a;
      color = mix(color, color * vec3(0.62, 0.78, 0.78), min(damp, 1.0));
      color = mix(color, ink, line * smoothstep(0.0, 0.7, wet) * smoothstep(0.12, 0.45, uOpen.x));
    }
    gl_FragColor = vec4(min(color, vec3(paper.a)), paper.a) * uShown;
  }
`;

const sheetShadow = /* glsl */ `
  precision highp float;
  varying vec2 vUv, vPond;
  varying vec3 vFold;
  uniform sampler2D uPaper;
  uniform float uBlur, uShown;
  void main() {
    vec2 rim = min(vUv, 1.0 - vUv);
    float a = textureLod(uPaper, vUv, uBlur).a * smoothstep(0.0, 0.035, min(rim.x, rim.y)) * 0.62 * uShown * vFold.z;
    gl_FragColor = vec4(mix(vec3(1.0), vec3(0.04, 0.20, 0.23), a), 1.0);
  }
`;

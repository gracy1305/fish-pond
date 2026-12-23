import {
  AdditiveBlending,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  WebGLRenderTarget,
  type Camera,
  type IUniform,
  type WebGLRenderer,
} from "three";
import type { Ring } from "./floating";
import { clamp, seeded } from "./random";
import type { Swimmer } from "./swim";
import { DROP, floorVertex, KOI, lightFragment, ringFragment, ringVertex, TAP, WAKE, WORD } from "./water";

const MOST_RINGS = 120;
const LIFE = { [KOI]: 3.4, [WAKE]: 2 };
/** Koi deeper than this do not disturb the surface. */
const WAKE_DEPTH = 0.62;

type Trace = { x: number; y: number; age: number; kind: typeof KOI | typeof WAKE; strength: number; way: number };

/** Draws the ripples and the web of light into two small pictures that everything else reads. */
export class Light {
  readonly ripples: WebGLRenderTarget;
  readonly web: WebGLRenderTarget;
  private rippleScene = new Scene();
  private webScene = new Scene();
  private geometry = new InstancedBufferGeometry();
  private rings = new InstancedBufferAttribute(new Float32Array(MOST_RINGS * 4), 4);
  private force = new InstancedBufferAttribute(new Float32Array(MOST_RINGS * 2), 2);
  private sheet = new PlaneGeometry(2, 2);
  private cover: Mesh;
  private materials: ShaderMaterial[];
  private traces: Trace[] = [];
  private due: number[];
  private beat: number[];
  /** 1 as usual, lower when the water should lie quieter. */
  calm = 1;
  /** Fewer small ripples, for phones that cannot keep up. */
  simple = false;
  // Its own chance, so the rings never change how the koi swim.
  private random = seeded(7);

  constructor(
    private renderer: WebGLRenderer,
    shared: Record<string, IUniform>,
    private koi: Swimmer[],
  ) {
    const gl = renderer.getContext();
    const fine = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    const options = { type: fine ? HalfFloatType : UnsignedByteType, depthBuffer: false } as const;
    this.ripples = new WebGLRenderTarget(4, 4, options);
    this.web = new WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.due = koi.map(() => this.random() * 1.5);
    this.beat = koi.map(() => this.random() * 0.4);

    const adding = { blending: AdditiveBlending, premultipliedAlpha: true, transparent: true, depthTest: false, depthWrite: false } as const;
    const ringMaterial = new ShaderMaterial({ ...adding, vertexShader: ringVertex, fragmentShader: ringFragment });
    const webMaterial = new ShaderMaterial({
      uniforms: { uWave: shared.uWave, uTime: shared.uTime, uHalf: shared.uHalf, uRipples: { value: this.ripples.texture } },
      vertexShader: floorVertex,
      fragmentShader: lightFragment,
      depthTest: false,
      depthWrite: false,
    });
    this.materials = [ringMaterial, webMaterial];

    const square = new PlaneGeometry(2, 2);
    this.geometry.setAttribute("position", square.getAttribute("position"));
    this.geometry.setIndex(square.getIndex());
    this.geometry.setAttribute("aRing", this.rings);
    this.geometry.setAttribute("aForce", this.force);
    this.geometry.instanceCount = 0;
    const rings = new Mesh(this.geometry, ringMaterial);
    this.cover = new Mesh(this.sheet, webMaterial);
    rings.frustumCulled = this.cover.frustumCulled = false;
    this.rippleScene.add(rings);
    this.webScene.add(this.cover);
  }

  /** Sharp enough for thin lines, and no more, whatever the screen. */
  resize(halfWidth: number, halfHeight: number, small: boolean) {
    const perUnit = small ? 36 : 48;
    this.web.setSize(Math.round(halfWidth * 2 * perUnit), Math.round(halfHeight * 2 * perUnit));
    this.cover.scale.set(halfWidth, halfHeight, 1);
    this.ripples.setSize(Math.round(halfWidth * 2 * 30), Math.round(halfHeight * 2 * 30));
  }

  update(dt: number) {
    for (const trace of this.traces) trace.age += dt;
    this.traces = this.traces.filter((t) => t.age < LIFE[t.kind]);
    this.koi.forEach((k, i) => {
      if (k.depth > WAKE_DEPTH || Math.max(k.sunk, k.dive) > 0.2) return;
      const near = 1 - k.depth;
      const size = clamp(k.length / 3.6, 0.55, 1.1);
      const pace = Math.min(k.speed / k.pace, 1.6);
      const bend = Math.min(Math.abs(k.turning) / 0.4, 1);
      // Clearest where a koi near the surface swims on or turns.
      this.due[i] ??= 1;
      this.beat[i] ??= 0.4;
      this.due[i] -= dt * (0.3 + 0.55 * pace + 0.6 * bend);
      if (this.due[i] <= 0) {
        this.due[i] = 1.0 + this.random() * 0.9;
        const ahead = k.length * 0.05;
        this.traces.push({ x: k.x + Math.cos(k.heading) * ahead, y: k.y + Math.sin(k.heading) * ahead, age: 0, kind: KOI, strength: (0.55 + 0.45 * bend) * near * size, way: 0 });
      }
      this.beat[i] -= dt * (0.4 + pace);
      if (this.beat[i] <= 0 && !this.simple) {
        this.beat[i] = 0.42;
        const { x, y } = k.tail;
        const strength = near * size * clamp(pace * 1.1 - 0.15, 0, 1);
        if (strength > 0.08) this.traces.push({ x, y, age: 0, kind: WAKE, strength, way: k.heading });
      }
    });
  }

  draw(camera: Camera, taps: Ring[], words: Ring[] = []) {
    let n = 0;
    const add = (x: number, y: number, age: number, kind: number, strength: number, way = 0) => {
      if (n === MOST_RINGS) return;
      this.rings.setXYZW(n, x, y, age, kind);
      this.force.setXY(n++, strength * this.calm, way);
    };
    for (const r of taps) {
      const power = (r.drop ? 0.8 : 1) * (r.power ?? 1);
      if (r.fades === undefined) add(r.x, r.y, r.age, r.drop ? DROP : TAP, power);
      else add(r.x, r.y, 0.9, DROP, 2.2 * power * Math.sin(Math.min(r.fades / 2.6, 1) * Math.PI));
    }
    for (const r of words) add(r.x, r.y, r.age, WORD, 1);
    for (const t of this.traces) add(t.x, t.y, t.age, t.kind, t.strength, t.way);
    this.rings.needsUpdate = this.force.needsUpdate = true;
    this.geometry.instanceCount = n;
    const { renderer } = this;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.ripples);
    renderer.render(this.rippleScene, camera);
    renderer.setRenderTarget(this.web);
    renderer.render(this.webScene, camera);
    renderer.setRenderTarget(null);
  }

  dispose() {
    [this.ripples, this.web, this.geometry, this.sheet, ...this.materials].forEach((x) => x.dispose());
  }
}

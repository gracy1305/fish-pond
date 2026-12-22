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
import { seeded } from "./random";
import type { Swimmer } from "./swim";
import { floorVertex, lightFragment, ringFragment, ringVertex } from "./water";

const MOST_RINGS = 40;
const WAKE_LIFE = 3.4;
/** Koi deeper than this do not disturb the surface. */
const WAKE_DEPTH = 0.62;

/** Draws the ripples and the web of light into two small pictures that everything else reads. */
export class Light {
  readonly ripples: WebGLRenderTarget;
  readonly web: WebGLRenderTarget;
  private rippleScene = new Scene();
  private webScene = new Scene();
  private geometry = new InstancedBufferGeometry();
  private rings = new InstancedBufferAttribute(new Float32Array(MOST_RINGS * 4), 4);
  private sheet = new PlaneGeometry(2, 2);
  private cover: Mesh;
  private materials: ShaderMaterial[];
  private wakes: (Ring & { strength: number })[] = [];
  private due: number[];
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
    for (const wake of this.wakes) wake.age += dt;
    while (this.wakes.length && this.wakes[0].age > WAKE_LIFE) this.wakes.shift();
    this.koi.forEach((k, i) => {
      this.due[i] -= dt * (0.35 + 0.65 * Math.min(k.speed / k.pace, 1.6));
      if (this.due[i] > 0 || k.depth > WAKE_DEPTH || k.sunk > 0.2) return;
      this.due[i] = 0.8 + this.random() * 0.9;
      const ahead = k.length * 0.05;
      this.wakes.push({
        x: k.x + Math.cos(k.heading) * ahead,
        y: k.y + Math.sin(k.heading) * ahead,
        age: 0,
        strength: -(0.75 - 0.75 * k.depth),
      });
    });
  }

  draw(camera: Camera, taps: Ring[], small: Ring[] = []) {
    const all = [...taps.map((r) => ({ ...r, strength: 1 })), ...small.map((r) => ({ ...r, strength: 2 })), ...this.wakes].slice(0, MOST_RINGS);
    all.forEach((r, i) => this.rings.setXYZW(i, r.x, r.y, r.age, r.strength));
    this.rings.needsUpdate = true;
    this.geometry.instanceCount = all.length;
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

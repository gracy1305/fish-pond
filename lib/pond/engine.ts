import {
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  MirroredRepeatWrapping,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  TextureLoader,
  Vector2,
  WebGLRenderer,
  type Texture,
} from "three";
import { Koi } from "./koi";
import { floorFragment, floorVertex } from "./water";

export type Mode = "night" | "day";

export type PondOptions = {
  mode?: Mode;
  /** One calm frame and no movement, for people who ask for less motion. */
  still?: boolean;
  /** Fixes every chance choice, so a recording can be repeated. */
  seed?: number;
  /** Where each picture lives; the preview page swaps in its own. */
  art?: (file: string) => string;
};

export type Pond = {
  setMode(mode: Mode, now?: boolean): void;
  start(): void;
  stop(): void;
  /** Move time on by hand, then draw. Used for recordings. */
  advance(seconds: number, draw?: boolean): void;
  dispose(): void;
};

/** The visible water always has this area, so a koi feels the same size on any screen. */
const POND_AREA = 160;
const KOI_LENGTH = 4.7;
const STEP = 1 / 60;

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function createPond(canvas: HTMLCanvasElement, options: PondOptions = {}): Promise<Pond> {
  const art = options.art ?? ((file: string) => `/pond/${file}`);
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "low-power" });
  // The pictures are already in screen colours, so nothing converts them.
  renderer.outputColorSpace = LinearSRGBColorSpace;

  const loader = new TextureLoader();
  const load = async (file: string, premultiply = false): Promise<Texture> => {
    const texture = await loader.loadAsync(art(file));
    texture.colorSpace = NoColorSpace;
    texture.premultiplyAlpha = premultiply;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return texture;
  };
  let textures: Texture[];
  try {
    textures = await Promise.all([
      load("floor.webp"),
      load("floor-soft.webp"),
      load("kohaku.webp", true),
      load("kohaku-shadow.webp"),
    ]);
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  const [floor, floorSoft, skin, shade] = textures;
  for (const t of [floor, floorSoft]) t.wrapS = t.wrapT = MirroredRepeatWrapping;

  const seed = options.seed ?? Math.floor(Math.random() * 2 ** 32);
  const random = seeded(seed);
  let day = options.mode === "day" ? 1 : 0;
  let dayGoal = day;

  const shared = {
    uTime: { value: random() * 200 },
    uDay: { value: day },
    uHalf: { value: new Vector2(1, 1) },
  };

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, -1, 1);
  const water = new ShaderMaterial({
    uniforms: {
      ...shared,
      uFloor: { value: floor },
      uFloorSoft: { value: floorSoft },
      uFloorSize: { value: new Vector2(1, 1) },
      uFloorTurn: { value: 0 },
    },
    vertexShader: floorVertex,
    fragmentShader: floorFragment,
    depthTest: false,
    depthWrite: false,
  });
  const plane = new Mesh(new PlaneGeometry(2, 2), water);
  scene.add(plane);

  const koi = new Koi(skin, shade, shared, { length: KOI_LENGTH, random });
  scene.add(koi.group);

  let frame = 0;
  let last = 0;
  let owed = 0;
  let running = false;

  function draw() {
    koi.pose();
    renderer.render(scene, camera);
  }

  function resize() {
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    const aspect = width / height;
    const halfW = Math.sqrt(POND_AREA * aspect) / 2;
    const halfH = halfW / aspect;
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.updateProjectionMatrix();
    plane.scale.set(halfW, halfH, 1);
    shared.uHalf.value.set(halfW, halfH);
    koi.setRange(halfW, halfH);
    // Cover the water with the stones; turn the picture on tall screens.
    const tall = aspect < 1;
    const long = tall ? halfH : halfW;
    const short = tall ? halfW : halfH;
    const { width: stoneW, height: stoneH } = floor.image as HTMLImageElement;
    const picture = stoneW / stoneH;
    const size = Math.max(long * 2, short * 2 * picture) * 1.03;
    water.uniforms.uFloorSize.value.set(size, size / picture);
    water.uniforms.uFloorTurn.value = tall ? 1 : 0;
    if (!running) draw();
  }

  function tick(dt: number) {
    shared.uTime.value += dt;
    day += (dayGoal - day) * (1 - Math.exp(-dt / 0.9));
    shared.uDay.value = day;
    koi.update(dt);
  }

  function loop(now: number) {
    frame = requestAnimationFrame(loop);
    // After a hidden tab or a stall, carry on from here rather than jump ahead.
    owed += Math.min((now - last) / 1000, 0.1);
    last = now;
    while (owed >= STEP) {
      tick(STEP);
      owed -= STEP;
    }
    draw();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  // Begin mid-swim, so nobody sees the fish wake up.
  for (let i = 0; i < 480; i++) tick(STEP);

  return {
    setMode(mode, now = false) {
      dayGoal = mode === "day" ? 1 : 0;
      if (now || options.still) {
        day = shared.uDay.value = dayGoal;
        if (!running) draw();
      }
    },
    start() {
      if (running) return;
      if (options.still) return draw();
      running = true;
      last = performance.now();
      frame = requestAnimationFrame(loop);
    },
    stop() {
      running = false;
      cancelAnimationFrame(frame);
    },
    advance(seconds, andDraw = true) {
      const steps = Math.round(seconds / STEP);
      for (let i = 0; i < steps; i++) tick(STEP);
      if (andDraw) draw();
    },
    dispose() {
      running = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      koi.dispose();
      plane.geometry.dispose();
      water.dispose();
      textures.forEach((t) => t.dispose());
      renderer.dispose();
    },
  };
}

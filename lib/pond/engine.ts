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
import { Floating, PIECES, type Ring } from "./floating";
import { KoiView, koiStrip, overlay } from "./koi";
import { clamp, seeded } from "./random";
import type { Mail } from "./mail";
import { lineUp, roomFor, School } from "./school";
import { Turns } from "./turns";
import { Light } from "./light";
import { Shoal, SMALL } from "./shoal";
import { Opening, type Phase } from "./opening";
import { Leave } from "./leave";
import type { Letters } from "./letters";
import { KINDS, NATURAL, type Koi } from "./kinds";
import { Gold } from "./gold";
import { Own, type Yours } from "./own";
import type { Stage } from "./play/stage";
import { inside, SHALLOW, wider } from "./keep";
import { Pads } from "./pads";
import { Post } from "./post";
import { Sheet } from "./sheet";
import { floorFragment, floorVertex, surfaceFragment, TAP_LIFE } from "./water";
import { Welcome } from "./welcome";
import { Words } from "./words";

export type Mode = "night" | "day";

export type PondOptions = {
  mode?: Mode;
  /** One calm frame and no movement, for people who ask for less motion. */
  still?: boolean;
  /** Fixes every chance choice, so a recording can be repeated. */
  seed?: number;
  /** Where each picture lives; the preview page swaps in its own. */
  art?: (file: string) => string;
  /** The page's real text, to be drawn as part of the water. */
  words?: {
    root: HTMLElement;
    brief: boolean;
    letters: Letters;
    mail: Mail;
    /** The letters of the page's own font are here, and so is whoever the shared pond could name in time. */
    fonts: Promise<unknown>;
    met: Promise<unknown>;
    /** There is water to see, and nothing else yet. */
    onWater: () => void;
    onPhase: (phase: Phase) => void;
    onYours: (yours: Yours) => void;
    onHas: () => void;
    onOwn: () => void;
    onCalm: (calm: boolean) => void;
  };
  /** Time only moves by hand, for recordings. */
  manual?: boolean;
};

export type Pond = {
  setMode(mode: Mode, now?: boolean): void;
  /** -1 dims the water, 1 warms it. Moving water does this by itself. */
  setMood(mood: number): void;
  start(): void;
  stop(): void;
  /** Touch the water. Both numbers run from 0 to 1, from the top left. */
  tap(x: number, y: number): void;
  /** Move time on by hand, then draw. Used for recordings. */
  advance(seconds: number, draw?: boolean): void;
  /** The question, when there is one. */
  opening: Opening | null;
  /** Leaving a koi for someone. */
  leave: Leave | null;
  /** Where the page has words, links and arrows, as shares of the pond from its top left. Koi and petals keep clear.
   * Without movement they are simply not there, nor is any other koi of the kind being chosen.
   * The foot is whatever only the plants at the lower bank make room for. */
  keepClear(texts: PageText[], choosing?: string | null, foot?: PageText[]): void;
  /** The visitor's own koi, when there is one. */
  own: Own | null;
  /** The golden words, where the water moves. */
  gold: Gold | null;
  /** The lined sheet lies over the pond, or not any more. */
  cover(on: boolean): void;
  /** What the little things to do may use, once words and letters are here. */
  stage: Stage | null;
  /** Where leaves and flowers are, as shares of the page: the middle of each, and how far it reaches. */
  plants(): { x: number; y: number; wide: number; tall: number }[];
  /** Half the pond's width and height, in its own units. */
  readonly half: { x: number; y: number };
  /** Without movement: this visitor's koi is simply there. */
  stay(koi: Koi): void;
  /** Without movement: the koi and the plants fade in on the empty water. */
  unveil(): void;
  dispose(): void;
};

export type PageText = { left: number; right: number; top: number; bottom: number; seen: boolean; alone?: boolean };

const STEP = 1 / 60;
/** 1 would just cover the water; larger makes the stones larger. */
const STONE_SCALE = 2.06;
/** Most tap ripples at once. */
const MAX_RINGS = 5;
/** And while a little thing is open, which may be rain. */
const PLAY_RINGS = 64;
/** And behind a lily pad that is being moved. */
const DRAG_RINGS = 14;
/** A finger that has gone this far, in pixels, is moving the pad and not tapping it. */
const DRAGS = 6;
/** How long a finger must stay before it counts as resting, in milliseconds. */
const HOLD = 320;

export async function createPond(canvas: HTMLCanvasElement, options: PondOptions = {}): Promise<Pond> {
  const art = options.art ?? ((file: string) => `/pond/${file}`);
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "low-power" });
  // The pictures are already in screen colours, so nothing converts them.
  renderer.outputColorSpace = LinearSRGBColorSpace;

  const shortSide = Math.min(canvas.clientWidth, canvas.clientHeight);
  const small = shortSide < 600;
  const mail = options.words?.mail;
  const pieces = PIECES;

  const loader = new TextureLoader();
  const textures = new Map<string, Texture>();
  const load = async (name: string, premultiply: boolean) => {
    const texture = await loader.loadAsync(art(`${name}.webp`));
    texture.colorSpace = NoColorSpace;
    texture.premultiplyAlpha = premultiply;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    textures.set(name, texture);
  };
  const all = (names: Iterable<string>, premultiply: boolean) => Promise.all([...new Set(names)].filter((n) => !textures.has(n)).map((n) => load(n, premultiply)));
  const failed = (error: unknown) => {
    textures.forEach((t) => t.dispose());
    renderer.dispose();
    return error;
  };
  // The water comes first, and everything else while it is already moving.
  const others = Promise.all([
    all([...pieces.map((p) => p.art), ...(options.words ? ["paper-wide", "paper-tall", "letter-folded", "petal-3", ...SMALL.map((s) => s.art)] : [])], true),
    all((options.words ? SMALL : []).map((s) => `${s.art}-shadow`), false),
  ]);
  others.catch(() => {});
  await Promise.all([load("floor", false), options.words && load("petal-4", true)]).catch((error) => {
    throw failed(error);
  });
  const picture = (name: string) => textures.get(name) as Texture;
  let disposed = false;
  /** The other koi someone may leave come later, so they never hold up the pond. */
  const wanted = KINDS.map((k) => k.art);
  const loadRest = async () => {
    while (wanted.length && !disposed) {
      const name = wanted.shift() as string;
      if (textures.has(name) && textures.has(`${name}-shadow`)) continue;
      const once = () => Promise.all([load(`${name}-shadow`, false), load(name, true)]);
      // A dropped connection gets a second and a third try.
      for (const pause of [0, 3, 12]) {
        await new Promise((next) => setTimeout(next, pause * 1000));
        if (disposed || (await once().then(() => true, () => false))) break;
      }
      for (const n of [`${name}-shadow`, name]) {
        const texture = textures.get(n);
        if (disposed) texture?.dispose();
        else if (texture) renderer.initTexture(texture);
      }
      news();
    }
  };
  let idle = true;
  const rest = async (): Promise<void> => {
    idle = false;
    // Two at a time.
    await Promise.all([loadRest(), loadRest()]);
    idle = true;
  };
  const floor = picture("floor");
  floor.wrapS = floor.wrapT = MirroredRepeatWrapping;

  const random = seeded(options.seed ?? Math.floor(Math.random() * 2 ** 32));
  let day = options.mode === "day" ? 1 : 0;
  let dayGoal = day;
  const half = new Vector2(1, 1);
  const shared = {
    uTime: { value: random() * 200 },
    uDay: { value: day },
    uMood: { value: 0 },
    uHalf: { value: half },
    uWave: { value: random() * 200 },
    uLight: { value: null as Texture | null },
    uRipples: { value: null as Texture | null },
  };

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, -1, 1);
  const water = new ShaderMaterial({
    uniforms: {
      ...shared,
      uFloor: { value: floor },
      uFloorSize: { value: new Vector2(1, 1) },
      uFloorTurn: { value: 0 },
    },
    vertexShader: floorVertex,
    fragmentShader: floorFragment,
    depthTest: false,
    depthWrite: false,
  });
  const surface = new ShaderMaterial({
    ...overlay,
    uniforms: shared,
    vertexShader: floorVertex,
    fragmentShader: surfaceFragment,
  });
  const sheet = new PlaneGeometry(2, 2);
  const bed = new Mesh(sheet, water);
  const top = new Mesh(sheet, surface);
  top.renderOrder = 4;
  scene.add(bed, top);

  const swimmers: School["koi"] = [];
  const light = new Light(renderer, shared, swimmers);
  shared.uLight.value = light.web.texture;
  shared.uRipples.value = light.ripples.texture;
  const words = options.words && new Words(options.words.root, canvas, picture("petal-4").image as HTMLImageElement, scene, shared);

  /** The size of the pond on this screen, and its water. */
  function frameWater() {
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;
    fitPixels();
    const aspect = width / height;
    const halfW = Math.sqrt(roomFor(width, height).area * aspect) / 2;
    const halfH = halfW / aspect;
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.updateProjectionMatrix();
    bed.scale.set(halfW, halfH, 1);
    top.scale.set(halfW, halfH, 1);
    half.set(halfW, halfH);
    light.resize(halfW, halfH, small);
    // Cover the water with the stones; turn the picture on tall screens.
    const tall = aspect < 1;
    const long = tall ? halfH : halfW;
    const short = tall ? halfW : halfH;
    const { width: stoneW, height: stoneH } = floor.image as HTMLImageElement;
    const shape = stoneW / stoneH;
    const size = Math.max(long * 2, short * 2 * shape) * STONE_SCALE;
    water.uniforms.uFloorSize.value.set(size, size / shape);
    water.uniforms.uFloorTurn.value = tall ? 1 : 0;
  }
  let sharpness = 1;
  function fitPixels() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * sharpness);
    renderer.setSize(canvas.clientWidth || 1, canvas.clientHeight || 1, false);
  }

  // Empty water, moving from the first moment, until everyone can come.
  let before = 0;
  let greetedAt = -1;
  let lastDrawn = performance.now();
  const alone = (now: number) => {
    const dt = clamp((now - lastDrawn) / 1000, 0, 0.1);
    lastDrawn = now;
    shared.uTime.value += dt;
    shared.uWave.value += dt * (0.55 + 0.45 * day);
    light.update(dt);
    if (greetedAt >= 0) {
      greetedAt += dt;
      words?.update(dt);
    }
    light.draw(camera, []);
    renderer.render(scene, camera);
    before = requestAnimationFrame(alone);
  };
  frameWater();
  light.draw(camera, []);
  renderer.render(scene, camera);
  if (!options.still && !options.manual) before = requestAnimationFrame(alone);
  options.words?.onWater();
  const greets = !!words && !options.words!.brief && !options.still;
  const fonts = options.words?.fonts.then(() => {
    words!.layout(half.x, half.y);
    if (!greets) return;
    Welcome.greet(words!);
    greetedAt = 0;
  });
  await Promise.resolve(options.words?.met).catch(() => {});
  const fish = lineUp(roomFor(canvas.clientWidth, canvas.clientHeight).count, mail?.swimmers ?? [], mail?.next(true)?.koi);
  await Promise.all([fonts, others.then(() => Promise.all([all(fish.map((f) => f.art), true), all(fish.map((f) => `${f.art}-shadow`), false)]))]).catch((error) => {
    cancelAnimationFrame(before);
    throw failed(error);
  });
  if (!options.manual && !options.still) {
    // One picture a frame, so the water never stops.
    for (const texture of textures.values()) {
      renderer.initTexture(texture);
      await new Promise((next) => setTimeout(next, 4));
    }
  }

  const school = new School(fish, random);
  swimmers.push(...school.koi);
  const strip = koiStrip();
  const views = school.koi.map((swimmer, i) => {
    const { art: name, depth } = fish[i];
    // Koi nearer the surface are drawn later, so they pass over the deeper ones.
    const view = new KoiView(swimmer, strip, picture(name), picture(`${name}-shadow`), shared, {
      ...fish[i],
      order: 1 - depth,
    });
    view.dye(name, fish[i].color ?? NATURAL);
    scene.add(view.shade, view.body);
    return view;
  });

  school.onChange = (i) => {
    const { art: name, mirror, color } = school.fish[i];
    views[i].wear(picture(name), picture(`${name}-shadow`), mirror);
    views[i].dye(name, color ?? NATURAL);
  };

  const square = new PlaneGeometry(1, 1);
  const floats = pieces.map((piece, i) => {
    const item = new Floating(piece, square, picture(piece.art), shared, i, random);
    scene.add(item.shade, item.body);
    return item;
  });

  const rings: Ring[] = [];
  const ripple = (x: number, y: number, pace = 1, drop = false) => {
    if (rings.length === MAX_RINGS) rings.shift();
    rings.push({ x, y, age: 0, pace, drop });
  };
  // Now and then a drop falls, never twice in the same place or after the same time.
  const chance = seeded((options.seed ?? Math.floor(random() * 1e9)) + 41);
  let nextDrop = 3 + chance() * 5;
  if (words) words.keep = school.keep;
  // The letters become these when someone answers.
  const shoal = words && new Shoal();
  const smallStrip = koiStrip(2, 14);
  const smallViews = (shoal?.koi ?? []).map((k, i) => {
    const view = new KoiView(k, smallStrip, picture(SMALL[i].art), picture(`${SMALL[i].art}-shadow`), shared, { ...SMALL[i], order: -10 + i * 0.1, tint: shoal!.tints[i] });
    scene.add(view.shade, view.body);
    return view;
  });
  /** The lily pads as things that can be moved. */
  const rafts = new Pads(floats, school, (x, y, power) => {
    if (options.still) return;
    if (rings.length >= DRAG_RINGS) rings.shift();
    rings.push({ x, y, age: 0, pace: 1, drop: true, power });
  });
  const pads = () => rafts.spots;
  const letters = options.words?.letters;
  const envelope = new PlaneGeometry(1, 0.777);
  const letterSheet = letters && new Sheet(scene, canvas, letters.sheet, { wide: picture("paper-wide"), tall: picture("paper-tall") }, shared);
  const turns = new Turns(school, pads, (name) => textures.has(name) && textures.has(`${name}-shadow`));
  /** Letters or koi have come from the shared pond, or another picture is ready. */
  let greeted = false;
  function news() {
    if (!mail) return;
    if (!greeted && mail.swimmers.length) {
      greeted = true;
      turns.welcome(mail.swimmers, false);
    }
    const gift = mail.next(true);
    if (gift) turns.call(gift.koi);
    greet();
  }
  const post =
    letters
      ? new Post(school, letterSheet!, letters, pads, mail ?? null, turns, scene, picture, shared, square, envelope)
      : null;
  const leave = post && new Leave(school, letterSheet!, letters!, post, turns, pads, (name) => textures.get(name), scene, strip, shared, square, envelope);
  const own = post && new Own(school, post, turns, () => rafts.plants);
  if (own) own.onHas = () => options.words!.onHas();
  const gold = words && !options.still ? new Gold(options.words!.root, canvas, scene, shared, (x, y) => ripple(x, y, 1, true)) : null;
  if (leave) leave.onSettled = (koi) => own!.has(koi);
  /** Someone who left a koi has come back: it swims out from under the pads to meet them. */
  let met = false;
  function greet() {
    const koi = mail?.own?.koi;
    if (met || !own || !koi || !textures.has(koi.art) || !textures.has(`${koi.art}-shadow`) || !warm || (welcome && !welcome.done)) return;
    met = true;
    own.has(turns.settle(koi, null, 0.8));
  }
  if (post && options.seed !== undefined) post.seed = leave!.seed = turns.seed = options.seed;
  turns.busy = () => post?.busy ?? [];
  greeted = !!mail?.swimmers.length;
  turns.welcome(mail?.swimmers ?? [], true);
  let texts: PageText[] = [];
  let foot: PageText[] = [];
  let kind: string | null = null;
  const asWater = ({ left, right, top, bottom, seen, alone }: PageText) => ({ x: (left + right - 1) * half.x, y: (1 - top - bottom) * half.y, halfWidth: (right - left) * half.x, halfHeight: (bottom - top) * half.y, seen, alone });
  const keepClear = () => {
    school.keep.set(texts.map(asWater), half);
    rafts.foot = foot.map(asWater);
    if (options.still) rafts.lift();
    if (!options.still) return;
    school.koi.forEach((k, i) => {
      const above = school.keep.texts.filter((t) => k.over(t, 0.05));
      k.dive = school.fish[i].art === kind || above.some((t) => !t.alone) ? 1 : above.length ? SHALLOW : 0;
    });
    // Long enough for the petals to have moved aside.
    for (let n = 0; n < 120; n++) floats.forEach((f) => f.update(1 / 30, shared.uTime.value, rings, school.keep));
  };
  const welcome = words && !options.still ? new Welcome(school, words, floats, options.words!.brief, seeded((options.seed ?? Math.floor(random() * 1e9)) + 77)) : null;
  const opening = words && shoal && post ? new Opening(school, words, shoal, post, pads, options.still ? () => {} : options.words!.onPhase, ripple) : null;
  let moodGoal = 0;
  let frame = 0;
  let last = 0;
  let owed = 0;
  let running = false;
  let warm = false;
  let playing = false;
  let slow = 1;
  let dusk = false;
  /** Nothing is being read, chosen or played, nor on its way. */
  let calm = false;
  let covered = false;

  // If frames keep arriving late, draw slightly less sharply rather than less smoothly.
  let typical = 1 / 60;
  let settled = 0;
  function keepPace(seconds: number) {
    if (seconds > 0.1) return;
    typical += (seconds - typical) * 0.03;
    settled++;
    if (settled < 90 || typical < 1 / 40) return;
    // The gold dust goes first.
    if (gold && !gold.sparse) {
      gold.sparse = true;
      settled = 0;
      typical = 1 / 60;
      return;
    }
    // Then fewer small ripples, then a softer picture. Never fewer koi.
    if (!light.simple) {
      light.simple = true;
      light.resize(half.x, half.y, true);
      settled = 0;
      typical = 1 / 60;
      return;
    }
    if (sharpness < 0.75) return;
    sharpness *= 0.85;
    settled = 0;
    typical = 1 / 60;
    fitPixels();
  }

  /** Everything has its place, so it may be seen. Until then there is only water. */
  let placed = false;
  function draw() {
    if (!placed) return;
    views.forEach((v) => v.sync());
    if (shoal) smallViews.forEach((v) => (shoal.out ? v.sync() : v.hide()));
    leave?.draw();
    light.draw(camera, rings, opening?.rings);
    renderer.render(scene, camera);
    if (own) options.words!.onYours(own.yours);
  }

  let size = "";
  function resize() {
    const now = `${canvas.clientWidth} ${canvas.clientHeight} ${window.devicePixelRatio}`;
    if (now === size) return;
    size = now;
    frameWater();
    const { x: halfW, y: halfH } = half;
    school.setBounds(halfW, halfH);
    if (shoal) shoal.scale = clamp(halfW / 5.3, 0.8, 1);
    post?.resize(halfW, halfH);
    leave?.resize(halfW, halfH);
    own?.resize();
    gold?.layout(halfW, halfH);
    turns.resize(halfW, halfH);
    keepClear();
    opening?.resize(halfW, halfH);
    floats.forEach((f) => {
      f.place(halfW, halfH);
      f.update(0, shared.uTime.value, rings);
    });
    rafts.resize(halfW, halfH);
    if (options.still) {
      rafts.lift();
      floats.forEach((f) => f.update(0, shared.uTime.value, rings));
    }
    if (!running) draw();
  }

  function tick(dt: number) {
    shared.uTime.value += dt;
    day += ((dusk ? 0 : dayGoal) - day) * (1 - Math.exp(-dt / (dusk ? 1.6 : 0.9)));
    shared.uDay.value = day;
    for (const ring of rings) ring.age += dt * (ring.pace ?? 1) * (0.5 + 0.5 * slow);
    while (rings.length && rings[0].age > TAP_LIFE) rings.shift();
    const mood = post?.mood ?? moodGoal;
    shared.uMood.value += (mood - shared.uMood.value) * (1 - Math.exp(-dt / 1.5));
    light.calm = (1 + 0.45 * Math.min(shared.uMood.value, 0)) * (0.55 + 0.45 * slow);
    if (!playing) nextDrop -= dt * light.calm;
    if (nextDrop <= 0) {
      nextDrop = 7 + chance() * 9;
      if (rings.length < MAX_RINGS - 1) ripple((chance() * 1.7 - 0.85) * half.x, (chance() * 1.7 - 0.85) * half.y, 1, true);
    }
    // Light moves more slowly at night.
    shared.uWave.value += dt * (0.55 + 0.45 * day) * slow;
    school.update(dt * slow);
    light.update(dt);
    words?.update(dt);
    if (warm) gold?.update(dt);
    if (warm && playing) stage?.onTick?.(dt);
    shoal?.update(dt);
    if (warm) {
      opening?.update(dt);
      post?.update(dt);
      leave?.update(dt);
      if (own) {
        own.free = !leave?.active && !playing && !covered;
        own.update(dt, half);
      }
      turns.update(dt, !leave?.active && !playing);
      // The first time, the question comes up on its own.
      const now = !playing && !leave?.active && !post?.active && !post?.folding && (calm || !opening?.arriving);
      if (now !== calm) options.words?.onCalm((calm = now));
    }
    if (warm) {
      // The water round the question is only for koi; a letter or a koi being chosen needs all of its own.
      rafts.update(dt, school.keep.texts, post?.active || leave?.active ? school.clearing : null);
      if (!met && welcome?.done) greet();
    }
    for (const item of floats) item.update(dt, shared.uTime.value, rings, school.keep, post?.hold);
  }

  function loop(now: number) {
    frame = requestAnimationFrame(loop);
    // After a hidden tab or a stall, carry on from here rather than jump ahead.
    owed += Math.min((now - last) / 1000, 0.1);
    keepPace((now - last) / 1000);
    last = now;
    while (owed >= STEP) {
      tick(STEP);
      owed -= STEP;
    }
    draw();
  }

  /** With less movement nothing runs by itself; a little thing brings its own quiet clock. */
  let quiet = 0;
  const sunk = new Set<(typeof school.koi)[number]>();
  const quietly = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    day += ((dusk ? 0 : dayGoal) - day) * (1 - Math.exp(-dt / 1.2));
    shared.uDay.value = day;
    for (const ring of rings) ring.fades = (ring.fades ?? 0) + dt;
    while (rings.length && (rings[0].fades ?? 0) > 2.6) rings.shift();
    // Koi do not swim out of the way here, so whoever lies in it goes under for a while.
    const kept = post?.hold;
    for (const k of school.koi) {
      const under = !!kept && inside(wider(kept, 0.4 * k.length), k.x, k.y) > 0;
      if (under) sunk.add(k);
      if (sunk.has(k)) k.dive = Math.min(Math.max(k.dive + (under ? dt : -dt) / 0.8, 0), 1);
      if (!under && k.dive === 0) sunk.delete(k);
    }
    stage?.onTick?.(dt);
    draw();
    quiet = requestAnimationFrame(quietly);
  };
  let tempo = 1;
  const stage: Stage | null =
    post && options.words
      ? {
          scene, square, strip, shared, half, school, random,
          still: options.still ?? false,
          async load(names) {
            await Promise.all(
              names.filter((n) => !textures.has(n)).map((n) =>
                load(n, !n.endsWith("-shadow")).then(() => {
                  if (disposed) textures.get(n)?.dispose();
                  else renderer.initTexture(picture(n));
                }),
              ),
            );
          },
          picture,
          ring(x, y, power = 1, drop = false, pace = 1) {
            if (rings.length >= PLAY_RINGS) rings.shift();
            rings.push({ x, y, age: 0, power, drop, pace });
          },
          onTick: null,
          begin(clear) {
            playing = true;
            tempo = school.tempo;
            school.tempo = 1;
            post.pause(true);
            post.hold = clear;
            if (!options.still) return;
            last = performance.now();
            quiet = requestAnimationFrame(quietly);
          },
          clear(clear) {
            post.hold = clear;
          },
          end() {
            stage!.onTick = null;
            playing = dusk = false;
            slow = 1;
            school.tempo = tempo;
            post.pause(false);
            if (!options.still) return;
            cancelAnimationFrame(quiet);
            rings.length = 0;
            sunk.forEach((k) => (k.dive = 0));
            sunk.clear();
            day = shared.uDay.value = dayGoal;
            draw();
          },
          get dusk() {
            return dusk;
          },
          set dusk(on) {
            dusk = on;
          },
          get slow() {
            return slow;
          },
          set slow(to) {
            slow = to;
          },
        }
      : null;
  const inPond = (x: number, y: number) => ({ x: (x * 2 - 1) * half.x, y: (1 - y * 2) * half.y });

  function tap(x: number, y: number) {
    if (options.still) return;
    const at = inPond(x, y);
    ripple(at.x, at.y);
    // While the question is on its way, a tap only hurries it.
    if (opening?.arriving) opening.skip();
    else if (leave?.active) return;
    else if (own?.found && own.swimmer?.over({ ...at, halfWidth: 0, halfHeight: 0 }, 0.2)) options.words!.onOwn();
    else if (post?.coming) post.hurry();
    else if (post?.readable) post.close();
    else school.startle(at.x, at.y);
  }

  // A mouse counts as a visitor while it is over the water; a finger only once it rests there.
  let press: { id: number; x: number; y: number; since: number; timer: number } | null = null;
  const share = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
  };
  const visit = (e: PointerEvent) => {
    const at = share(e);
    school.visitor = inPond(at.x, at.y);
  };
  const depart = () => {
    school.visitor = null;
  };
  /** What lies under the finger, before it is clear whether it will be moved. */
  let under: { item: Floating; at: { x: number; y: number } } | null = null;
  /** The pad has just been let go, so the click that follows is not a tap. */
  let dragged = false;
  const free = () => (!opening?.arriving || welcome?.done) && !leave?.active && !playing && !covered && veil === 1;
  const hold = (e: PointerEvent) => {
    const at = share(e);
    return inPond(at.x, at.y);
  };
  const letGo = () => {
    under = null;
    canvas.style.cursor = "";
    if (!rafts.holding) return false;
    rafts.release();
    dragged = true;
    window.setTimeout(() => (dragged = false), 60);
    settleStill();
    return true;
  };
  const settleStill = () => {
    if (!options.still) return;
    rafts.settle(school.keep.texts, null);
    floats.forEach((f) => f.update(0, shared.uTime.value, rings, school.keep));
    draw();
  };
  /** Says whether this movement belongs to a lily pad. */
  const drag = (e: PointerEvent) => {
    if (press?.id === e.pointerId && under && !rafts.holding && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAGS) {
      clearTimeout(press.timer);
      depart();
      rafts.grab(under.item, under.at);
      canvas.setPointerCapture?.(e.pointerId);
    }
    if (press?.id === e.pointerId && rafts.holding) {
      canvas.style.cursor = "grabbing";
      rafts.move(hold(e));
      settleStill();
      return true;
    }
    if (e.pointerType === "mouse" && !press) canvas.style.cursor = free() && rafts.at(hold(e)) ? "grab" : "";
    return false;
  };
  const onDown = (e: PointerEvent) => {
    if (!e.isPrimary || e.button !== 0) return;
    const at = hold(e);
    const item = free() ? rafts.at(at) : null;
    under = item && { item, at };
    if (press) clearTimeout(press.timer);
    const timer = e.pointerType === "mouse" ? 0 : window.setTimeout(() => visit(e), HOLD);
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, since: e.timeStamp, timer };
  };
  const onMove = (e: PointerEvent) => {
    if (drag(e) || options.still) return;
    if (e.pointerType === "mouse") return visit(e);
    if (press?.id === e.pointerId && e.timeStamp - press.since > HOLD) visit(e);
  };
  const onUp = (e: PointerEvent) => {
    if (press?.id !== e.pointerId) return;
    clearTimeout(press.timer);
    if (letGo()) {
      press = null;
      return depart();
    }
    const quick = e.pointerType === "mouse" || e.timeStamp - press.since < HOLD;
    if (quick && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 12) {
      const at = share(e);
      tap(at.x, at.y);
    }
    press = null;
    if (e.pointerType !== "mouse") depart();
  };
  const onCancel = (e: PointerEvent) => {
    // The mouse may run ahead of the pad it is moving, out over a word.
    if (e.type === "pointerleave" && rafts.holding) return;
    letGo();
    if (press) clearTimeout(press.timer);
    press = null;
    depart();
  };
  const listeners = new AbortController();
  const { signal } = listeners;
  canvas.addEventListener("click", (e) => dragged && e.stopPropagation(), { signal });
  {
    canvas.addEventListener("pointerdown", onDown, { signal });
    canvas.addEventListener("pointermove", onMove, { signal });
    canvas.addEventListener("pointerup", onUp, { signal });
    canvas.addEventListener("pointercancel", onCancel, { signal });
    canvas.addEventListener("pointerleave", onCancel, { signal });
    canvas.addEventListener("contextmenu", (e) => press && e.preventDefault(), { signal });
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  if (!welcome) {
    // Begin mid-swim, so nobody sees the koi wake up.
    opening?.prepare(options.words!.brief);
    // With words to come, they first settle around the empty middle.
    for (let i = 0; i < (opening ? 1500 : 480); i++) tick(STEP);
  }
  warm = true;
  // Ready before they are needed, so nothing stutters when someone answers.
  renderer.compile(scene, camera);
  if (mail) mail.onNews = news;
  greet();
  if (leave) {
    // Someone is waiting for this one, so it comes before the others.
    leave.onWant = (name) => {
      const at = wanted.indexOf(name);
      if (at > 0) wanted.unshift(...wanted.splice(at, 1));
      else if (at < 0 && !textures.has(name)) {
        wanted.push(name);
        if (idle) void rest();
      }
    };
    const mine = mail?.own?.koi.art;
    if (mine) leave.onWant(mine);
    void rest().catch(() => {});
  }
  if (opening && welcome) opening.welcomes(welcome, Math.max(greetedAt, 0));
  else opening?.begin();
  placed = true;
  cancelAnimationFrame(before);

  /** Without movement, how much there is to see of everything but the water. */
  let veil = 1;
  const show = (much: number) => {
    veil = much;
    school.koi.forEach((k) => (k.shown = much));
    floats.forEach((f) => {
      f.veil = much;
      f.update(0, shared.uTime.value, rings, school.keep);
    });
    draw();
  };
  if (options.still && opening) show(0);

  return {
    unveil() {
      if (veil === 1) return;
      const from = performance.now();
      const step = (now: number) => {
        if (disposed) return;
        const u = clamp((now - from) / 1300, 0, 1);
        show(u * u * (3 - 2 * u));
        if (u < 1) requestAnimationFrame(step);
      };
      step(from);
      requestAnimationFrame(step);
    },
    setMood(mood) {
      moodGoal = mood;
      if (!options.still) return;
      shared.uMood.value = mood;
      draw();
    },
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
    keepClear(next, choosing = null, under = []) {
      texts = next;
      foot = under;
      kind = choosing;
      keepClear();
      if (options.still) draw();
    },
    stay(koi) {
      if (!textures.has(koi.art)) return;
      turns.still(koi);
      draw();
    },
    tap,
    opening,
    leave,
    own,
    gold,
    half,
    stage,
    plants: () => rafts.plants.map(({ x, y, reach }) => ({ x: (x / half.x + 1) / 2, y: (1 - y / half.y) / 2, wide: reach / half.x / 2, tall: reach / half.y / 2 })),
    cover(on) {
      covered = on;
      if (words) words.hidden = on;
      if (options.still) draw();
    },
    advance(seconds, andDraw = true) {
      const steps = Math.round(seconds / STEP);
      for (let i = 0; i < steps; i++) tick(STEP);
      if (andDraw) draw();
    },
    dispose() {
      disposed = true;
      if (mail) mail.onNews = () => {};
      running = false;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(before);
      if (press) clearTimeout(press.timer);
      listeners.abort();
      observer.disconnect();
      [...views, ...smallViews].forEach((v) => v.dispose());
      light.dispose();
      words?.dispose();
      gold?.dispose();
      post?.dispose();
      leave?.dispose();
      cancelAnimationFrame(quiet);
      floats.forEach((f) => f.dispose());
      [strip, smallStrip, sheet, square, envelope, water, surface].forEach((x) => x.dispose());
      textures.forEach((t) => t.dispose());
      renderer.dispose();
    },
  };
}

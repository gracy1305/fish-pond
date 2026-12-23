import { make } from "../page-parts";
import { clamp } from "../random";
import { THINGS, type Thing } from "../things";
import { Sound } from "./sound";
import type { Play, Set, Stage, Touch } from "./stage";

/** Each one arrives only when somebody opens it. */
const LOAD: Record<Thing, () => Promise<{ open: (set: Set) => Promise<Play> }>> = {
  boat: () => import("./boat"),
  food: () => import("./food"),
  stone: () => import("./stone"),
  breathe: () => import("./breathe"),
  rain: () => import("./rain"),
  lanterns: () => import("./lanterns"),
  lilies: () => import("./lilies"),
};

/** What the keyboard does in each, for those who use it. */
const KEYS: Record<Thing, string> = {
  boat: "",
  food: "arrow keys choose a place, space drops some food",
  stone: "arrow keys choose where to, space throws",
  breathe: "",
  rain: "arrow keys move the cloud, hold space for rain",
  lanterns: "arrow keys choose a place, space lights a lantern",
  lilies: "arrow keys move, space takes hold of a lily and lets it go",
};

export type Playing = { end(): void; resize(): void; readonly sound: Sound };

/** Opens one little thing over the pond, with a way back always there. */
export async function playOn(root: HTMLElement, stage: Stage, thing: Thing, ear: AudioContext | null, byKeys: boolean, onEnd: () => void): Promise<Playing> {
  const [{ open }] = await Promise.all([LOAD[thing]()]);
  const name = THINGS.find((t) => t.id === thing)!.name;
  const sound = new Sound(ear);
  const stop = new AbortController();
  const { signal } = stop;

  const hintLine = make("p", "hint");
  const said = make("p", "said-only", { "aria-live": "polite" });
  const page = make("div", "own-page");
  const cursor = make("div", "cursor", { hidden: true });
  const pointed = KEYS[thing] !== "";
  const surface = make("div", "surface", pointed ? { tabindex: "0", role: "application", "aria-label": `${name}. ${KEYS[thing]}` } : {});
  const back = make("button", "back", { click: () => end() }, "back to the pond");
  const extra = make("button", "extra", { hidden: true });
  const mute = make("button", "mute", { click: () => hush(!sound.muted) });
  const box = make("div", "play", { role: "group", "aria-label": name }, surface, page, cursor, hintLine, said, make("div", "play-foot", {}, back, extra, mute));
  const hush = (muted: boolean) => {
    sound.mute(muted);
    mute.textContent = muted ? "turn sound on" : "mute";
    mute.setAttribute("aria-label", muted ? "Turn sound on" : "Mute the sound");
  };
  hush(sound.muted);
  root.append(box);

  const set: Set = {
    stage,
    page,
    sound,
    keys: byKeys,
    hint(text) {
      if (text) hintLine.textContent = text;
      hintLine.toggleAttribute("data-shown", !!text);
    },
    say: (text) => (said.textContent = text),
    onPage: ({ x, y }) => ({ x: ((x / stage.half.x + 1) / 2) * box.clientWidth, y: ((1 - y / stage.half.y) / 2) * box.clientHeight }),
    offer(label, then) {
      extra.hidden = !label;
      extra.textContent = label ?? "";
      extra.onclick = then ?? null;
    },
  };

  let play: Play | null = null;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    stop.abort();
    sound.end();
    play?.dispose();
    stage.end();
    box.remove();
    onEnd();
  };

  // Mouse and fingers.
  const at = (e: PointerEvent): Touch => {
    const r = box.getBoundingClientRect();
    return { id: e.pointerId, x: (((e.clientX - r.left) / r.width) * 2 - 1) * stage.half.x, y: (1 - ((e.clientY - r.top) / r.height) * 2) * stage.half.y };
  };
  const held = new globalThis.Set<number>();
  surface.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    sound.wake();
    cursor.hidden = true;
    held.add(e.pointerId);
    surface.setPointerCapture?.(e.pointerId);
    play?.down?.(at(e));
  }, { signal });
  surface.addEventListener("pointermove", (e) => play?.move?.(at(e)), { signal });
  for (const kind of ["pointerup", "pointercancel"] as const)
    surface.addEventListener(kind, (e) => {
      if (held.delete(e.pointerId)) play?.up?.(at(e));
    }, { signal });
  surface.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });

  // The same with a keyboard: a small ring that the arrow keys move.
  const KEY = -7;
  const spot = { x: 0, y: 0.1 * stage.half.y };
  let pressed = false;
  const going = new globalThis.Set<string>();
  const point = (): Touch => ({ id: KEY, ...spot });
  const showCursor = () => {
    const p = set.onPage(spot);
    cursor.hidden = false;
    cursor.toggleAttribute("data-held", pressed);
    cursor.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
  };
  const press = (on: boolean) => {
    if (on === pressed) return;
    pressed = on;
    showCursor();
    if (on) play?.down?.(point());
    else play?.up?.(point());
  };
  surface.addEventListener("keydown", (e) => {
    sound.wake();
    if (e.key.startsWith("Arrow")) {
      going.add(e.key);
      nudge(0.09);
    } else if (e.key === " " || e.key === "Enter") {
      // A lily is picked up with one press and put down with the next, so nothing has to be held.
      if (!e.repeat) press(thing === "lilies" ? !pressed : true);
    } else return;
    e.preventDefault();
  }, { signal });
  surface.addEventListener("keyup", (e) => {
    going.delete(e.key);
    if ((e.key === " " || e.key === "Enter") && thing !== "lilies") press(false);
  }, { signal });
  surface.addEventListener("blur", () => {
    going.clear();
    press(false);
    cursor.hidden = true;
  }, { signal });
  surface.addEventListener("focus", () => surface.matches(":focus-visible") && showCursor(), { signal });
  const nudge = (seconds: number) => {
    const by = 5.2 * seconds;
    const x = (going.has("ArrowRight") ? by : 0) - (going.has("ArrowLeft") ? by : 0);
    const y = (going.has("ArrowUp") ? by : 0) - (going.has("ArrowDown") ? by : 0);
    if (!x && !y) return;
    spot.x = clamp(spot.x + x, -stage.half.x * 0.94, stage.half.x * 0.94);
    spot.y = clamp(spot.y + y, -stage.half.y * 0.8, stage.half.y * 0.92);
    showCursor();
    play?.move?.(point());
  };
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopImmediatePropagation();
    end();
  }, { signal, capture: true });

  stage.begin(null);
  try {
    play = await open(set);
  } catch (error) {
    end();
    throw error;
  }
  if (ended) {
    play.dispose();
    return { end, resize() {}, sound };
  }
  if (byKeys && pointed) set.hint(KEYS[thing]);
  stage.onTick = (dt) => {
    if (going.size) nudge(dt);
    play?.update(dt);
  };
  sound.begin();
  box.dataset.ready = "";
  if (byKeys) (page.querySelector<HTMLElement>("textarea") ?? (pointed ? surface : back)).focus({ preventScroll: true });
  return { end, resize: () => play?.resize?.(), sound };
}

import { CanvasTexture, Mesh, NoColorSpace, ShaderMaterial, Vector4 } from "three";
import { hurting, plainText } from "../care";
import { BORDER } from "../floating";
import { overlay } from "../koi";
import { make } from "../page-parts";
import { clamp } from "../random";
import { PAPER } from "../sheet";
import { waterChunk } from "../water";
import type { Point } from "../way";
import { ease, near, sprite } from "./bits";
import { note } from "./sound";
import type { Play, Set } from "./stage";

/**
 * Let it go. What is written here stays in this file: it is never kept, never sent, and is wiped
 * as soon as its ink is in the water.
 */
export async function open({ stage, page, sound, hint, say, offer, onPage }: Set): Promise<Play> {
  await stage.load(["paper-boat"]);
  const { half, random } = stage;
  const wide = half.x > half.y;
  const boat = sprite(stage, "paper-boat", PAPER, 0.42, 6.95);
  const middle = { x: 0, y: 0.1 * half.y };
  let at: Point = { ...middle };
  let turn = 0.12;
  let shown = 0;
  let size = 1;
  let state: "arriving" | "writing" | "folding" | "floating" | "sinking" | "gone" = "arriving";
  let clock = 0;
  let time = 0;
  let way = { x: 1, y: 0.2 };

  const field = make("textarea", "worry", {
    "aria-label": "What is bothering you. No one will ever see this.", placeholder: "what’s bothering you?",
    maxlength: "600", rows: "1", autocomplete: "off", autocorrect: "off", autocapitalize: "off", spellcheck: "false", "data-1p-ignore": true, "data-lpignore": "true", "data-gramm": "false",
  });
  const sheet = make("div", "worry-sheet", { click: () => field.focus({ preventScroll: true }) }, field);
  sheet.style.setProperty("--worry", "var(--paper-wide)");
  const quiet = make("p", "no-one", {}, "no one will ever see this.");
  const care = make(
    "p", "worry-care", { hidden: true, role: "status" },
    "this sounds really heavy. someone kind is there to listen right now: ",
    make("a", "", { href: "https://findahelpline.com", target: "_blank", rel: "noopener noreferrer" }, "find someone to talk to"),
  );
  const go = make("button", "let-go", { click: () => fold() }, "let it go");
  page.append(sheet, quiet, care, go);

  // The ink, once it is in the water.
  const ink = document.createElement("canvas");
  ink.width = 1024;
  ink.height = 512;
  const inkArt = new CanvasTexture(ink);
  inkArt.colorSpace = NoColorSpace;
  const own = { uInk: { value: inkArt }, uAt: { value: new Vector4() }, uGone: { value: 0 }, uSeen: { value: 0 } };
  const cloud = new Mesh(
    stage.square,
    new ShaderMaterial({
      ...overlay,
      uniforms: { ...stage.shared, ...own },
      vertexShader: /* glsl */ `
        uniform vec4 uAt;
        varying vec2 vUv, vPond;
        void main() {
          vUv = uv;
          float c = cos(uAt.w), s = sin(uAt.w);
          vPond = uAt.xy + mat2(c, s, -s, c) * (position.xy * vec2(1.0, 0.5) * uAt.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(vPond, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv, vPond;
        uniform sampler2D uInk;
        uniform float uGone, uSeen;
        ${waterChunk}
        float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float soft(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(grain(i), grain(i + vec2(1, 0)), f.x), mix(grain(i + vec2(0, 1)), grain(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          // Words loosen into threads, the threads into a haze, the haze into the pond.
          float g = uGone;
          vec2 p = vUv * vec2(7.0, 3.5);
          vec2 curl = vec2(soft(p + uTime * 0.12) - 0.5, soft(p + 31.7 - uTime * 0.1) - 0.5) + 0.6 * vec2(soft(p * 2.3 + 9.0) - 0.5, soft(p * 2.3 + 55.0) - 0.5);
          vec2 q = vUv + curl * vec2(0.09, 0.18) * g * g * 1.6 + bend(vPond) * 0.03;
          float blur = 0.5 + 6.2 * g;
          float a = 0.0;
          for (int i = 0; i < 6; i++) {
            float t = float(i) * 1.047 + 0.4;
            a += textureLod(uInk, q + vec2(cos(t), 2.0 * sin(t)) * 0.016 * g, blur).a;
          }
          a = a / 6.0 * (1.0 + 2.6 * g);
          a *= mix(1.0, smoothstep(g - 0.35, g + 0.25, soft(p * 1.7 + 4.0) + 0.12), smoothstep(0.15, 0.6, g));
          vec2 rim = min(vUv, 1.0 - vUv);
          a *= smoothstep(0.0, 0.12, min(rim.x, rim.y)) * uSeen * (1.0 - smoothstep(0.72, 1.0, g));
          a = min(a, 0.9);
          // A little light around it, as where ink lies on sunlit water.
          float pale = 0.0;
          for (int i = 0; i < 6; i++) pale += textureLod(uInk, q + vec2(cos(float(i) * 1.047), 2.0 * sin(float(i) * 1.047)) * 0.02, 4.6).a;
          pale = min(pale / 6.0 * 1.5, 0.5) * uSeen * (1.0 - smoothstep(0.25, 0.85, g)) * smoothstep(0.0, 0.12, min(rim.x, rim.y)) * mix(0.55, 1.0, uDay);
          gl_FragColor = vec4(vec3(0.02, 0.10, 0.13) * a + vec3(0.42, 0.78, 0.77) * pale * (1.0 - a), a + pale * (1.0 - a));
        }
      `,
    }),
  );
  cloud.renderOrder = 4.45;
  cloud.frustumCulled = cloud.visible = false;
  stage.scene.add(cloud);

  /** The words, as ink. */
  const write = (text: string) => {
    const pen = ink.getContext("2d") as CanvasRenderingContext2D;
    pen.clearRect(0, 0, ink.width, ink.height);
    pen.fillStyle = "#fff";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    let lines: string[] = [];
    let em = 92;
    for (; em > 24; em -= 6) {
      pen.font = `italic ${em}px "Instrument Serif", Georgia, serif`;
      lines = [];
      for (const part of text.split("\n")) {
        let line = "";
        for (const word of part.split(" ")) {
          const next = line ? `${line} ${word}` : word;
          if (line && pen.measureText(next).width > ink.width * 0.78) {
            lines.push(line);
            line = word;
          } else line = next;
        }
        lines.push(line);
      }
      if (lines.length * em * 1.1 < ink.height * 0.72) break;
    }
    lines.forEach((line, i) => pen.fillText(line, ink.width / 2, ink.height / 2 + (i - (lines.length - 1) / 2) * em * 1.1, ink.width * 0.86));
    inkArt.needsUpdate = true;
  };
  const wipe = () => {
    ink.getContext("2d")?.clearRect(0, 0, ink.width, ink.height);
    inkArt.needsUpdate = true;
  };

  const grow = () => {
    const long = field.value.length;
    sheet.style.setProperty("--text", String(long < 60 ? 1 : long < 140 ? 0.82 : long < 260 ? 0.68 : long < 420 ? 0.56 : 0.48));
    field.style.height = "0";
    field.style.height = `${Math.min(field.scrollHeight, sheet.clientHeight * 0.76)}px`;
    go.setAttribute("aria-disabled", String(!field.value.trim()));
    // Looked at here, on this device, and nowhere else.
    care.hidden = !hurting(plainText(field.value));
    quiet.hidden = !care.hidden;
  };
  field.addEventListener("input", grow);

  const place = () => {
    const p = onPage(middle);
    sheet.style.left = `${p.x}px`;
    sheet.style.top = `${p.y}px`;
  };
  place();

  const begin = () => {
    state = "arriving";
    clock = 0;
    at = { ...middle };
    size = 1;
    turn = 0.12;
    shown = 0;
    field.value = "";
    grow();
    offer(null);
    stage.clear({ ...middle, halfWidth: Math.min(half.x - 0.4, 4.2), halfHeight: 2.6 });
  };
  const fold = () => {
    if (state !== "writing") return;
    const text = plainText(field.value);
    if (!text) return field.focus();
    write(text);
    field.value = "";
    field.blur();
    state = "folding";
    clock = 0;
    page.removeAttribute("data-open");
    page.dataset.folding = "";
    care.hidden = quiet.hidden = true;
    sound.rush(0.9, 2600, 0.018);
    say("It folds into a boat again, and floats out.");
    const side = random() < 0.5 ? 1 : -1;
    way = wide ? { x: side * 0.62, y: 0.16 } : { x: side * 0.16, y: 0.42 };
  };

  begin();
  return {
    resize: place,
    update(dt) {
      time += dt;
      clock += dt;
      const bob = stage.still ? 0 : 0.03 * Math.sin(time * 1.1);
      if (state === "arriving") {
        shown = near(shown, 1, dt, 0.4);
        if (clock > 1.5) {
          // It unfolds: the boat lies flat, and becomes the sheet it was made of.
          state = "writing";
          clock = 0;
          delete page.dataset.folding;
          page.dataset.open = "";
          sound.rush(0.8, 2400, 0.016);
          grow();
          if (matchMedia("(hover: hover)").matches) setTimeout(() => state === "writing" && document.activeElement === document.body && field.focus({ preventScroll: true }), 700);
        }
      } else if (state === "writing") {
        shown = near(shown, 0, dt, 0.16);
        size = near(size, 1.5, dt, 0.4);
      } else if (state === "folding") {
        size = near(size, 1, dt, 0.35);
        if (clock > 0.75) shown = near(shown, 1, dt, 0.22);
        if (clock > 1.9) {
          state = "floating";
          clock = 0;
          stage.ring(at.x, at.y, 0.5, false, 0.8);
          stage.clear(null);
        }
      } else if (state === "floating") {
        const speed = 0.62 * ease(clock / 2.5) * (1 - ease((clock - 8.5) / 2.5));
        if (!stage.still) {
          at = { x: at.x + way.x * speed * dt, y: at.y + way.y * speed * dt };
          turn += (0.05 * Math.sin(time * 0.5) + 0.02 * way.x) * dt;
        }
        // The ink comes out from under it.
        cloud.visible = true;
        const seep = clamp((clock - 1.6) / 1.8, 0, 1);
        const gone = clamp((clock - 3.6) / 7.2, 0, 1);
        own.uSeen.value = ease(seep);
        own.uGone.value = gone;
        own.uAt.value.set(at.x - way.x * 0.6 * Math.min(clock / 6, 1), at.y - 1.5, (wide ? 4.4 : 3.9) * (1 + 0.4 * ease(gone)), 0.05 * Math.sin(time * 0.2));
        if (clock > 3.6 && clock - dt <= 3.6) sound.tone(note(4), 0.045, 4, 0.8);
        if (clock > 6.4 && clock - dt <= 6.4) sound.tone(note(2), 0.045, 4, 0.8);
        if (clock > 11) {
          state = "sinking";
          clock = 0;
          cloud.visible = false;
          wipe();
          sound.tone(note(0), 0.05, 4.5, 0.8);
        }
      } else if (state === "sinking") {
        const t = ease(clock / 3.6);
        shown = 1 - t;
        size = 1 - 0.32 * t;
        turn += 0.12 * dt * (1 - t);
        if (clock > 0.5 && clock - dt <= 0.5) stage.ring(at.x, at.y, 0.7, false, 0.7);
        if (clock > 4) {
          state = "gone";
          hint("it’s gone.");
          say("It’s gone.");
          offer("something else", () => {
            hint("");
            begin();
          });
        }
      }
      const dim = state === "sinking" ? ease(clock / 3.6) : 0;
      boat.lift = 0.42 * (1 - dim);
      boat.set(at.x, at.y + bob, 2.5 * BORDER * size, turn + 0.03 * Math.sin(time * 0.8), shown, 0.06 * Math.sin(time * 0.9), 0.1 * Math.sin(time * 0.7) - 0.2 * dim);
    },
    dispose() {
      field.value = "";
      wipe();
      cloud.removeFromParent();
      cloud.material.dispose();
      inkArt.dispose();
      boat.dispose();
    },
  };
}

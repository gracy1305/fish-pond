import { COLORS, KINDS } from "./kinds";

/**
 * A chosen color, laid on a koi. Only the color of the markings changes: every scale, shade and edge
 * stays where the picture has it, because the new color is lit by the old one.
 */
export function paintFor(art: string, color: string): { paint: [number, number, number, number]; marks: number } {
  const kind = KINDS.find((k) => k.art === art);
  const rgb = COLORS.find((c) => c.id === color)?.rgb;
  if (!kind || !rgb) return { paint: [0, 0, 0, 0], marks: 0 };
  const [r, g, b] = color === "ink-black" && kind.black ? [0.3, 0.31, 0.34] : rgb;
  const plain = kind.marks === "plain";
  // The last number is how much of it there is, or for a plain koi also how bright it was.
  return { paint: [r, g, b, plain ? (art === "ogon" ? 0.9 : 0.66) : 1], marks: { warm: 1, dark: 2, plain: art === "ogon" ? 0.63 + 3 : 0.8 + 3 }[kind.marks] };
}

export const paintChunk = /* glsl */ `
  uniform vec4 uPaint; // the chosen color, and how much of it
  uniform float uMarks; // 1 warm markings, 2 dark ones, 3 and more a plain koi and how bright it is
  vec3 painted(vec3 c) {
    if (uPaint.a < 0.001) return c;
    float bright = dot(c, vec3(0.30, 0.55, 0.15));
    float marking;
    vec3 own;
    if (uMarks < 1.5) {
      marking = smoothstep(0.34, 0.62, (c.r - c.b) / max(c.r, 0.05)) * smoothstep(0.10, 0.26, c.r);
      own = uPaint.rgb * (0.12 + 0.88 * clamp(bright / 0.47, 0.15, 1.75));
    } else if (uMarks < 2.5) {
      marking = 1.0 - smoothstep(0.16, 0.40, bright);
      own = uPaint.rgb * (0.62 + 1.9 * bright);
    } else {
      marking = smoothstep(0.05, 0.25, bright);
      own = uPaint.rgb * (0.10 + 0.95 * bright / (uMarks - 3.0));
    }
    return mix(c, clamp(own, 0.0, 1.0), marking * uPaint.a);
  }
`;

const between = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** The same, for the still picture of a koi where nothing moves. */
export function paintPicture(picture: HTMLImageElement, art: string, color: string): string {
  const { paint, marks } = paintFor(art, color);
  const page = document.createElement("canvas");
  page.width = picture.naturalWidth;
  page.height = picture.naturalHeight;
  const pen = page.getContext("2d") as CanvasRenderingContext2D;
  pen.drawImage(picture, 0, 0);
  const all = pen.getImageData(0, 0, page.width, page.height);
  const d = all.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const [r, g, b] = [d[i] / 255, d[i + 1] / 255, d[i + 2] / 255];
    const bright = 0.3 * r + 0.55 * g + 0.15 * b;
    let [marking, lit] = [0, 0];
    if (marks < 1.5) {
      marking = between(0.34, 0.62, (r - b) / Math.max(r, 0.05)) * between(0.1, 0.26, r);
      lit = 0.12 + 0.88 * Math.min(Math.max(bright / 0.47, 0.15), 1.75);
    } else if (marks < 2.5) {
      marking = 1 - between(0.16, 0.4, bright);
      lit = 0.62 + 1.9 * bright;
    } else {
      marking = between(0.05, 0.25, bright);
      lit = 0.1 + (0.95 * bright) / (marks - 3);
    }
    marking *= paint[3];
    for (let n = 0; n < 3; n++) d[i + n] += (Math.min(paint[n] * lit, 1) * 255 - d[i + n]) * marking;
  }
  pen.putImageData(all, 0, 0);
  return page.toDataURL("image/webp", 0.9);
}

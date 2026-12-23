/** Shared by everything in the pond, so light, depth and ripples agree. */
export const waterChunk = /* glsl */ `
  uniform float uTime;
  uniform float uDay;
  uniform float uMood; // -1 a heavy day, 0 as usual, 1 a good one
  uniform vec2 uHalf;
  uniform sampler2D uLight;   // sunlight gathered by the surface, drawn fresh each frame
  uniform sampler2D uRipples; // xy: which way the surface leans, z: its height

  // How the moving surface bends what is under it.
  vec2 refraction(vec2 p) {
    float t = uTime;
    return 0.030 * vec2(
      sin(p.y * 1.10 + t * 0.42) + sin(p.x * 0.73 - p.y * 0.61 + t * 0.31),
      sin(p.x * 0.97 - t * 0.37) + sin(p.x * 0.55 + p.y * 0.82 + t * 0.27));
  }

  vec3 ripples(vec2 p) {
    return texture2D(uRipples, p / uHalf * 0.5 + 0.5).xyz;
  }

  // How far a ripple moves what is seen through it: clear, but never past recognising.
  vec2 bend(vec2 p) {
    vec2 lean = ripples(p).xy;
    return lean / (1.0 + length(lean));
  }

  // The whole pond a little dimmer, or a little warmer and brighter.
  vec3 moodLight(vec3 c) {
    float low = max(-uMood, 0.0), up = max(uMood, 0.0);
    c = mix(c, vec3(dot(c, vec3(0.3, 0.5, 0.2))), 0.14 * low) * (1.0 - mix(vec3(0.07, 0.05, 0.03), vec3(0.25, 0.21, 0.18), uDay) * low);
    return c * (1.0 + vec3(0.17, 0.10, 0.04) * up);
  }

  // Paper keeps its cream by day. By moonlight most of the brown goes out of it.
  vec3 paperIn(vec3 paper, float sun) {
    float low = max(-uMood, 0.0);
    vec3 moon = mix(paper, dot(paper, vec3(0.35, 0.5, 0.15)) * vec3(1.0, 0.985, 0.915), 0.7) * (vec3(0.93, 0.935, 0.925) + 0.04 * sun);
    return mix(moon, paper * (vec3(0.985, 0.98, 0.965) + 0.02 * sun), uDay) * (1.0 - 0.06 * low);
  }

  // Each from 0 to about 1. x: the thin lines of the web of light, y: the soft glow around
  // them, z: how much sun reaches this part of the pond, w: 0 in the calm middle, 1 near the banks.
  vec4 lightAt(vec2 p) {
    return texture2D(uLight, p / uHalf * 0.5 + 0.5);
  }
`;

export const floorVertex = /* glsl */ `
  varying vec2 vPond;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPond = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const floorFragment = /* glsl */ `
  precision highp float;
  varying vec2 vPond;
  uniform sampler2D uFloor;
  uniform vec2 uFloorSize;   // size of the stone picture, in pond units
  uniform float uFloorTurn;  // 1 when the picture is turned for tall screens
  ${waterChunk}

  float grain(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    vec2 p = vPond;
    vec3 ripple = ripples(p);
    vec2 q = p + refraction(p) + bend(p) * 0.42;
    if (uFloorTurn > 0.5) q = vec2(q.y, -q.x);
    vec4 light = lightAt(p);
    float sun = light.z;

    // The stones lie deep: soft, low in contrast, and gone where the light does not reach.
    // A fixed blur level, so sharp screens do not bring the edges back.
    vec3 stone = textureLod(uFloor, q / uFloorSize + 0.5, 2.7).rgb;
    float shape = (dot(stone, vec3(0.30, 0.45, 0.25)) - 0.34) * smoothstep(0.02, 0.75, sun);
    float seen = 1.0 + 0.80 * shape;

    // Day: clear turquoise, falling away to deep teal.
    vec3 day = mix(vec3(0.012, 0.190, 0.225), vec3(0.110, 0.510, 0.535), sun);
    day *= seen * (1.0 + 0.10 * light.y);
    day += vec3(0.80, 0.98, 0.93) * light.x * (0.08 + 0.52 * sun) * (0.35 + 0.65 * light.w);

    // Night: deep teal even at its darkest, with the web in soft gold laid over it, not mixed in.
    vec3 night = mix(vec3(0.018, 0.142, 0.166), vec3(0.030, 0.205, 0.225), sun);
    night *= 1.0 + 0.75 * shape;
    float gold = (1.0 + 0.55 * max(uMood, 0.0)) * (light.x * 0.40 + light.y * 0.045) * (0.10 + 0.90 * sun) * (0.35 + 0.65 * light.w);
    night = mix(night, vec3(0.93, 0.68, 0.34), gold);

    vec3 color = moodLight(mix(night, day, uDay));
    // Morning or lamplight, laid over the sunnier water on a good day.
    float glad = max(uMood, 0.0) * sun;
    color += glad * glad * mix(vec3(0.17, 0.088, 0.018), vec3(0.20, 0.095, 0.0), uDay);
    color += (grain(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** The surface itself, above the koi and below the pads: only its ripples show. */
export const surfaceFragment = /* glsl */ `
  precision highp float;
  varying vec2 vPond;
  ${waterChunk}
  void main() {
    vec2 p = vPond;
    vec3 ripple = ripples(p);
    float facing = dot(ripple.xy, vec2(-0.6, 0.8));
    float sun = lightAt(p).z;
    float bright = max(facing, 0.0) * mix(0.26, 0.42, uDay) * (0.55 + 0.65 * sun);
    float dark = max(-facing, 0.0) * 0.22;

    vec3 warm = mix(vec3(1.0, 0.82, 0.54), vec3(1.0, 0.97, 0.87), uDay);
    gl_FragColor = vec4(warm * min(bright, 0.55), min(dark, 0.3));
  }
`;

/**
 * The web of light: the bright seams between slowly shifting cells, bent by the ripples.
 * Drawn once per frame into a modest picture, then read by the stones and the koi.
 */
export const lightFragment = /* glsl */ `
  precision highp float;
  varying vec2 vPond;
  uniform float uWave;
  uniform float uTime;
  uniform vec2 uHalf;
  uniform sampler2D uRipples;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  // Wide, uneven variation with no visible shape.
  float broad(vec2 p) {
    return 0.6 * noise(p) + 0.4 * noise(mat2(0.8, 0.6, -0.6, 0.8) * p * 1.9 + 4.7);
  }

  // Wide patches, as if light came through trees.
  float patches(vec2 p) {
    return broad(p * 0.21 + vec2(3.0, 8.0) + uTime * 0.004) - 0.5;
  }

  // The middle is the calmest and darkest water, because the words go there. The patches
  // break up its outline, so it never reads as an oval.
  float bankward(vec2 p, float patchy) {
    vec2 n = abs(p / uHalf);
    return smoothstep(0.22, 1.02, length(n * vec2(0.92, 0.88)) + 0.55 * patchy);
  }

  // 1 where sun reaches the water, 0 in deep shade. It comes from the top left corner.
  float sunlight(vec2 p, float patchy, float bank) {
    float toward = dot(p / uHalf, vec2(-0.55, 0.62));
    return smoothstep(-0.85, 0.95, toward + 1.35 * patchy + 0.10) * mix(0.42, 1.0, bank);
  }

  vec2 hash2(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(vec2(p.x * p.y, (p.x + p.y) * p.x * 1.7));
  }
  // Distance to the nearest seam. Measured to the seam itself, so lines keep an even width.
  float seam(vec2 p, float pace) {
    vec2 cell = floor(p), f = fract(p), home = vec2(0.0);
    vec2 spots[9];
    float near = 8.0;
    for (int i = 0; i < 9; i++) {
      vec2 g = vec2(i % 3 - 1, i / 3 - 1);
      vec2 h = hash2(cell + g);
      vec2 r = g + 0.5 + 0.42 * sin(uWave * pace * (0.6 + 0.8 * h.yx) + 6.2831 * h) - f;
      spots[i] = r;
      float d = dot(r, r);
      if (d < near) { near = d; home = r; }
    }
    // Blending the closest seams rounds the corners where they meet.
    float sum = 0.0;
    for (int i = 0; i < 9; i++) {
      vec2 away = spots[i] - home;
      float l = dot(away, away);
      if (l > 1e-5) sum += exp(-22.0 * dot(0.5 * (home + spots[i]), away / sqrt(l)));
    }
    return max(-log(sum) / 22.0 + 0.02, 0.0);
  }
  float simpleSeam(vec2 p, float pace) {
    vec2 cell = floor(p), f = fract(p);
    float near = 8.0, next = 8.0;
    for (int i = 0; i < 9; i++) {
      vec2 g = vec2(i % 3 - 1, i / 3 - 1);
      vec2 h = hash2(cell + g + 5.0);
      vec2 r = g + 0.5 + 0.42 * sin(uWave * pace * (0.6 + 0.8 * h.yx) + 6.2831 * h) - f;
      float d = dot(r, r);
      if (d < near) { next = near; near = d; } else if (d < next) next = d;
    }
    return 0.5 * (sqrt(next) - sqrt(near));
  }
  void main() {
    vec2 p = vPond + texture2D(uRipples, vPond / uHalf * 0.5 + 0.5).xy * 0.17;
    float patchy = patches(vPond);
    float bank = bankward(vPond, patchy);
    float t = uWave;
    // Three loose bends turn straight seams into the curves water makes.
    p += 0.26 * vec2(sin(p.y * 1.13 + t * 0.23), sin(p.x * 0.97 - t * 0.19));
    p += 0.13 * vec2(sin(p.y * 2.71 - t * 0.31 + p.x), sin(p.x * 2.39 + t * 0.27 - p.y));
    p += 0.050 * vec2(sin(p.y * 6.1 + t * 0.47), sin(p.x * 5.3 - t * 0.41 + p.y * 2.0));
    float big = seam(mat2(0.82, 0.30, -0.36, 0.74) * p * 0.92, 0.30);
    float small = simpleSeam(mat2(0.60, -0.62, 0.70, 0.66) * p * 1.45 + 9.3, 0.36);
    // Some stretches gather more light than others.
    float gather = 0.62 + 0.38 * sin(p.x * 0.83 + t * 0.11 + 1.7 * sin(p.y * 0.71 - t * 0.09));
    // Thinner toward the calm middle.
    float core = 0.021 * (0.55 + 0.75 * gather) * mix(0.55, 1.0, bank);
    float fine = core * core / (core * core + big * big) * (0.45 + 0.75 * gather)
               + 0.30 * (1.0 - smoothstep(0.0, 0.050, small)) * (1.0 - 0.55 * gather) * bank;
    float glow = exp(-big * 9.0) * (0.35 + 0.65 * gather) + 0.22 * exp(-small * 9.0);
    gl_FragColor = vec4(fine, glow, sunlight(vPond, patchy, bank), bank);
  }
`;

/** What makes a ripple. */
export const TAP = 0;
export const DROP = 1;
export const KOI = 2;
export const WORD = 3;
export const WAKE = 4;

/** How far a tap's first ring has come, in pond units; the same sum as in the shader below. */
export const tapReach = (age: number) => 0.15 + 2.1 * age - 0.08 * age * age;
export const TAP_LIFE = 6.6;

/**
 * Rings on the surface: a tap's, a fallen drop's, the ones where a koi comes near the surface,
 * small ones under a word, and the soft wake behind a tail.
 */
export const ringVertex = /* glsl */ `
  attribute vec4 aRing;  // middle x, middle y, age in seconds, what made it
  attribute vec2 aForce; // how strong, and which way the koi was going
  varying vec2 vAway;
  varying float vAge;
  varying vec3 vKind; // what made it, how strong, which way
  void main() {
    vAge = aRing.z;
    vKind = vec3(aRing.w, aForce);
    float kind = aRing.w;
    float reach = kind < 0.5 ? 0.7 + 2.1 * vAge : kind < 1.5 ? 0.6 + 1.25 * vAge : kind < 2.5 ? 1.0 + 0.66 * vAge : kind < 3.5 ? 1.0 + vAge : 0.5 + 0.42 * vAge;
    vAway = position.xy * reach;
    gl_Position = projectionMatrix * viewMatrix * vec4(aRing.xy + vAway, 0.0, 1.0);
  }
`;

export const ringFragment = /* glsl */ `
  precision highp float;
  varying vec2 vAway;
  varying float vAge;
  varying vec3 vKind;
  float rest(float life) { return max(1.0 - vAge / life, 0.0); }
  void main() {
    float d = length(vAway);
    vec2 out_ = vAway / max(d, 0.05);
    float s, fine, wrap;
    if (vKind.x < 0.5) {
      // Four clear rings, one behind the other, that go a long way.
      s = d - (0.15 + 2.1 * vAge - 0.08 * vAge * vAge);
      fine = 6.8;
      wrap = 1.25 * smoothstep(0.34, -0.12, s) * smoothstep(-3.7, -1.6, s) * smoothstep(0.0, 0.12, vAge) * pow(rest(6.6), 1.15) / (1.0 + 0.05 * d);
    } else if (vKind.x < 1.5) {
      s = d - (0.08 + 1.25 * vAge - 0.09 * vAge * vAge);
      fine = 9.0;
      wrap = 0.85 * smoothstep(0.24, -0.08, s) * smoothstep(-2.1, -0.7, s) * smoothstep(0.0, 0.12, vAge) * pow(rest(4.6), 1.2);
    } else if (vKind.x < 2.5) {
      s = d - (0.10 + 0.66 * vAge);
      fine = 13.5;
      wrap = 1.9 * exp(-s * s * 7.0) * smoothstep(0.2, 1.1, vAge) * pow(rest(3.4), 1.1);
    } else if (vKind.x < 3.5) {
      s = d - (0.12 + 0.95 * vAge - 0.13 * vAge * vAge);
      fine = 13.0;
      wrap = 0.75 * exp(-s * s * 16.0) * smoothstep(0.0, 0.18, vAge) * pow(rest(2.4), 1.2);
    } else {
      // Each beat of the tail leaves a small curl to either side; together they open into a wake.
      s = d - (0.10 + 0.42 * vAge);
      fine = 12.0;
      vec2 back = -vec2(cos(vKind.z), sin(vKind.z));
      float side = smoothstep(0.15, 0.95, abs(out_.x * back.y - out_.y * back.x)) * smoothstep(-0.55, 0.45, dot(out_, back));
      wrap = 1.15 * side * exp(-s * s * 14.0) * smoothstep(0.0, 0.3, vAge) * pow(rest(2.0), 1.2);
    }
    wrap *= vKind.y;
    gl_FragColor = vec4(out_ * sin(s * fine) * wrap, cos(s * fine) * wrap, 0.0);
  }
`;

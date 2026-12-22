/** Shared by everything in the pond, so light, depth and ripples agree. */
export const waterChunk = /* glsl */ `
  uniform float uTime;
  uniform float uDay;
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

  // Each from 0 to about 1. x: the thin lines of the web of light, y: the soft glow around
  // them, z: how much sun reaches this part of the pond.
  vec3 lightAt(vec2 p) {
    return texture2D(uLight, p / uHalf * 0.5 + 0.5).rgb;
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
    vec2 q = p + refraction(p) + ripple.xy * 0.15;
    if (uFloorTurn > 0.5) q = vec2(q.y, -q.x);
    vec3 light = lightAt(p);
    float sun = light.z;

    // Crisp in the light; the deep parts lose a little detail.
    vec3 stone = texture2D(uFloor, q / uFloorSize + 0.5, 1.8 * (1.0 - smoothstep(0.0, 0.40, sun))).rgb;
    stone = mix(vec3(dot(stone, vec3(0.33))), stone, 1.45);
    stone = stone * (0.22 + 1.70 * stone);
    // Water takes the warm colours first, so shade falls away to dark teal green.
    vec3 through = mix(vec3(0.17, 0.58, 0.55), vec3(0.96, 1.00, 0.80), sun);

    vec3 dayLight = vec3(0.26, 0.36, 0.36) + sun * vec3(1.42, 1.22, 0.92) * (0.74 + 0.42 * light.y);
    vec3 day = stone * through * dayLight + mix(vec3(0.004, 0.056, 0.056), vec3(0.022, 0.120, 0.112), sun);
    day += (vec3(1.00, 0.92, 0.66) * light.x * 0.80 + vec3(0.74, 0.80, 0.54) * light.y * 0.13) * (0.13 + 0.87 * sun);

    vec3 nightLight = vec3(0.150, 0.205, 0.200) + sun * vec3(0.32, 0.34, 0.26) * (0.72 + 0.42 * light.y);
    vec3 night = stone * through * nightLight + mix(vec3(0.004, 0.036, 0.038), vec3(0.008, 0.068, 0.064), sun);
    night += (vec3(1.00, 0.72, 0.33) * light.x * 0.42 + vec3(0.80, 0.55, 0.22) * light.y * 0.075) * (0.17 + 0.83 * sun);

    vec3 color = mix(night, day, uDay);
    // Ease into the brightest light, so it stays warm instead of turning flat white.
    vec3 over = max(color - 0.74, 0.0);
    color = min(color, 0.74) + 0.26 * (1.0 - exp(-over / 0.26));
    color += (grain(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** The surface itself, above the koi and below the pads: ripples, and glints near the light. */
export const surfaceFragment = /* glsl */ `
  precision highp float;
  varying vec2 vPond;
  ${waterChunk}
  void main() {
    vec2 p = vPond;
    vec3 ripple = ripples(p);
    float facing = dot(ripple.xy, vec2(-0.6, 0.8));
    float sun = lightAt(p).z;
    float bright = max(facing, 0.0) * mix(0.20, 0.34, uDay) * (0.50 + 0.70 * sun);
    float dark = max(-facing, 0.0) * 0.18;

    // Sun on the water: short, thin glints that come and go, only close to the light.
    vec2 n = p / uHalf;
    float near = smoothstep(0.80, 0.05, length((n - vec2(-0.72, 1.05)) * vec2(0.80, 1.0)));
    float glint = 0.0;
    if (near > 0.0) {
      vec2 along = vec2(dot(p, vec2(0.93, 0.37)), dot(p, vec2(-0.37, 0.93)));
      vec2 loose = 0.35 * vec2(sin(p.y * 1.7 + uTime * 0.3), sin(p.x * 1.3 - uTime * 0.25)) + ripple.xy * 0.3;
      float thin = 0.5 + 0.5 * sin((along.y + loose.x) * 13.0 + 1.6 * sin(along.x * 1.9) - uTime * 0.7);
      float brief = (0.5 + 0.5 * sin((along.x + loose.y) * 4.3 + 2.4 * sin(along.y * 2.3 + uTime * 0.31) + uTime * 0.5))
                  * (0.5 + 0.5 * sin(along.x * 2.6 - along.y * 3.7 - uTime * 0.62));
      glint = pow(max(thin, 0.0), 7.0) * smoothstep(0.42, 0.95, brief) * near;
    }

    vec3 warm = mix(vec3(1.0, 0.82, 0.54), vec3(1.0, 0.97, 0.87), uDay);
    gl_FragColor = vec4(warm * (bright + glint * mix(0.24, 0.62, uDay)), dark);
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

  // 1 where sun reaches the water, 0 in deep shade. It comes from the top left corner and
  // is broken up by wide patches, as if through trees, so it never reads as a spotlight.
  float sunlight(vec2 p) {
    vec2 n = p / uHalf;
    vec2 q = min(abs(n), 1.0);
    float toward = dot(n, vec2(-0.55, 0.62));
    float patches = broad(p * 0.21 + vec2(3.0, 8.0) + uTime * 0.004) - 0.5;
    float bank = q.x * q.x * q.x * 0.22 + q.y * q.y * q.y * 0.18;
    return smoothstep(-0.78, 0.72, toward + 1.55 * patches - bank + 0.12);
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
    vec2 p = vPond + texture2D(uRipples, vPond / uHalf * 0.5 + 0.5).xy * 0.14;
    float t = uWave;
    // Three loose bends turn straight seams into the curves water makes.
    p += 0.26 * vec2(sin(p.y * 1.13 + t * 0.23), sin(p.x * 0.97 - t * 0.19));
    p += 0.13 * vec2(sin(p.y * 2.71 - t * 0.31 + p.x), sin(p.x * 2.39 + t * 0.27 - p.y));
    p += 0.050 * vec2(sin(p.y * 6.1 + t * 0.47), sin(p.x * 5.3 - t * 0.41 + p.y * 2.0));
    float big = seam(mat2(0.82, 0.30, -0.36, 0.74) * p * 0.92, 0.30);
    float small = simpleSeam(mat2(0.60, -0.62, 0.70, 0.66) * p * 1.45 + 9.3, 0.36);
    // Some stretches gather more light than others.
    float gather = 0.62 + 0.38 * sin(p.x * 0.83 + t * 0.11 + 1.7 * sin(p.y * 0.71 - t * 0.09));
    float core = 0.030 * (0.55 + 0.75 * gather);
    float fine = core * core / (core * core + big * big) * (0.45 + 0.75 * gather)
               + 0.30 * (1.0 - smoothstep(0.0, 0.050, small)) * (1.0 - 0.55 * gather);
    float glow = exp(-big * 9.0) * (0.35 + 0.65 * gather) + 0.22 * exp(-small * 9.0);
    gl_FragColor = vec4(fine, glow, sunlight(vPond), 1.0);
  }
`;

/** Rings on the surface: wide ones from a tap, fine ones that trail behind the koi. */
export const ringVertex = /* glsl */ `
  attribute vec4 aRing; // middle x, middle y, age in seconds, strength (negative for a koi's)
  varying vec2 vAway;
  varying float vAge, vStrength;
  void main() {
    vAge = aRing.z;
    vStrength = aRing.w;
    float reach = vStrength < 0.0 ? 1.0 + 0.62 * vAge : 2.0 + 2.1 * vAge;
    vAway = position.xy * reach;
    gl_Position = projectionMatrix * viewMatrix * vec4(aRing.xy + vAway, 0.0, 1.0);
  }
`;

export const ringFragment = /* glsl */ `
  precision highp float;
  varying vec2 vAway;
  varying float vAge, vStrength;
  void main() {
    float d = length(vAway);
    float s, fine, wrap;
    if (vStrength < 0.0) {
      s = d - (0.10 + 0.62 * vAge);
      fine = 17.0;
      wrap = 2.4 * exp(-s * s * 6.0) * smoothstep(0.35, 1.5, vAge) * pow(max(1.0 - vAge / 3.4, 0.0), 1.1);
    } else {
      s = d - (0.15 + 2.1 * vAge - 0.12 * vAge * vAge);
      fine = 6.0;
      wrap = exp(-s * s * 2.2) * smoothstep(0.0, 0.25, vAge) * pow(max(1.0 - vAge / 4.2, 0.0), 1.6) / (1.0 + 0.16 * d);
    }
    wrap *= abs(vStrength);
    gl_FragColor = vec4(vAway / max(d, 0.05) * sin(s * fine) * wrap, cos(s * fine) * wrap, 0.0);
  }
`;

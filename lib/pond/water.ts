export const MAX_RINGS = 4;

/** Shared by everything in the pond, so light, depth and ripples agree. */
export const waterChunk = /* glsl */ `
  uniform float uTime;
  uniform float uDay;
  uniform vec2 uHalf;
  uniform vec3 uRings[${MAX_RINGS}]; // middle x, middle y, age in seconds (negative when unused)

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  vec2 hash2(vec2 p) {
    float n = hash(p);
    return vec2(n, hash(p + n + 7.1));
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

  // 0 in open water, rising gradually toward the banks. It follows the banks, not a circle,
  // and wide patches of deeper and shallower water break up any outline.
  float edgeDepth(vec2 p) {
    vec2 q = min(abs(p) / uHalf, 1.0);
    vec2 bank = q * q * (0.55 + 0.45 * q);
    float d = 1.0 - (1.0 - 0.58 * bank.x) * (1.0 - 0.50 * bank.y);
    return clamp(d + 0.62 * (broad(p * 0.17 + vec2(3.0, 8.0) + uTime * 0.004) - 0.5), 0.0, 1.0);
  }

  // How the moving surface bends what is under it.
  vec2 refraction(vec2 p) {
    float t = uTime;
    return 0.030 * vec2(
      sin(p.y * 1.10 + t * 0.42) + sin(p.x * 0.73 - p.y * 0.61 + t * 0.31),
      sin(p.x * 0.97 - t * 0.37) + sin(p.x * 0.55 + p.y * 0.82 + t * 0.27));
  }

  // Rings from a tap. xy: which way the surface leans, z: its height.
  vec3 rings(vec2 p) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < ${MAX_RINGS}; i++) {
      float age = uRings[i].z;
      if (age < 0.0) continue;
      vec2 away = p - uRings[i].xy;
      float d = length(away);
      float s = d - (0.15 + 2.1 * age - 0.12 * age * age);
      float fade = smoothstep(0.0, 0.25, age) * pow(max(1.0 - age / 4.2, 0.0), 1.6) / (1.0 + 0.16 * d);
      float wrap = exp(-s * s * 2.2) * fade;
      sum += vec3(away / max(d, 0.05) * sin(s * 6.0) * wrap, cos(s * 6.0) * wrap);
    }
    return sum;
  }

  // Distance to the nearest line of a slowly shifting net of joined curves.
  float net(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    float near = 8.0, next = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y);
      vec2 h = hash2(cell + g);
      vec2 r = g + 0.5 + 0.40 * sin(uTime * (0.10 + 0.08 * h.yx) + 6.2831 * h) - f;
      float d = dot(r, r);
      if (d < near) { next = near; near = d; } else if (d < next) next = d;
    }
    return sqrt(next) - sqrt(near);
  }

  // Thin, joined ripples of light. x: fine line, y: the soft glow around it.
  vec2 causticLight(vec2 p) {
    vec2 bend = vec2(noise(p * 0.75 + uTime * 0.045), noise(p * 0.75 + 31.0 - uTime * 0.040)) - 0.5;
    vec2 curl = vec2(noise(p * 1.9 + 5.0 - uTime * 0.06), noise(p * 1.9 + 17.0 + uTime * 0.055)) - 0.5;
    float d = net(p * vec2(0.50, 0.60) + bend * 0.85 + curl * 0.22);
    float strength = 0.35 + 0.65 * smoothstep(0.30, 0.70, broad(p * 0.26 + uTime * 0.015));
    return vec2(1.0 - smoothstep(0.0, 0.085, d), exp(-d * 7.0)) * strength;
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
  uniform sampler2D uFloorSoft;
  uniform vec2 uFloorSize;   // size of the stone picture, in pond units
  uniform float uFloorTurn;  // 1 when the picture is turned for tall screens
  ${waterChunk}

  void main() {
    vec2 p = vPond;
    vec3 ring = rings(p);
    vec2 q = p + refraction(p) + ring.xy * 0.17;
    vec2 at = q;
    if (uFloorTurn > 0.5) q = vec2(q.y, -q.x);
    vec2 uv = q / uFloorSize + 0.5;

    vec3 stone = texture2D(uFloor, uv).rgb;
    vec3 soft = texture2D(uFloorSoft, uv).rgb;
    vec3 mean = vec3(0.366, 0.367, 0.318);
    float edge = edgeDepth(p);
    vec2 light = causticLight(at + refraction(p) * 1.5);

    // Night: deep teal, quiet stones, ripples of light that are barely there.
    vec3 nightStone = mix(stone, soft, 0.45 + 0.35 * edge) - mean;
    vec3 night = mix(vec3(0.043, 0.232, 0.246), vec3(0.018, 0.112, 0.128), edge);
    night += nightStone * vec3(0.13, 0.19, 0.19) * (1.0 - 0.45 * edge);
    night += (light.x * 0.55 + light.y * 0.45) * vec3(0.012, 0.040, 0.040) * (1.0 - 0.45 * edge);

    // Day: milky jade. Stones sit under a haze that thickens with depth.
    vec3 dayStone = mix(soft, stone, 0.30 * (1.0 - edge)) - mean;
    vec3 day = mix(vec3(0.600, 0.745, 0.660), vec3(0.340, 0.555, 0.485), edge);
    day += dayStone * vec3(0.52, 0.48, 0.40) * (1.0 - 0.35 * edge);
    float milk = noise(p * 0.30 + vec2(-uTime * 0.018, uTime * 0.012));
    day = mix(day, vec3(0.670, 0.790, 0.705) * mix(1.0, 0.76, edge), 0.04 + 0.16 * milk);
    day *= 0.945;
    day += (light.x * 0.30 + light.y * 0.70) * vec3(0.074, 0.070, 0.056) * (1.0 - 0.40 * edge);

    vec3 color = mix(night, day, uDay);
    color += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** The surface itself, above the koi and below the pads: only seen while a tap ripples out. */
export const surfaceFragment = /* glsl */ `
  precision highp float;
  varying vec2 vPond;
  ${waterChunk}
  void main() {
    vec3 ring = rings(vPond);
    float lit = max(dot(ring.xy, normalize(vec2(-0.6, 0.8))), 0.0) + 0.35 * max(ring.z, 0.0);
    float a = lit * mix(0.34, 0.50, uDay);
    gl_FragColor = vec4(mix(vec3(0.62, 0.86, 0.84), vec3(1.0, 0.99, 0.94), uDay) * a, a);
  }
`;

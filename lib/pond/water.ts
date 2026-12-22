/** Shared by the floor and the fish, so light and depth agree on both. */
export const waterChunk = /* glsl */ `
  uniform float uTime;
  uniform float uDay;
  uniform vec2 uHalf;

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

  // 0 in the open middle, 1 at the far corners.
  float edgeDepth(vec2 p) {
    vec2 q = p / uHalf;
    q += 0.10 * vec2(noise(p * 0.22 + 3.0) - 0.5, noise(p * 0.22 + 9.0) - 0.5);
    return smoothstep(0.30, 1.50, length(q));
  }

  // How the moving surface bends what is under it.
  vec2 refraction(vec2 p) {
    float t = uTime;
    return 0.030 * vec2(
      sin(p.y * 1.10 + t * 0.42) + sin(p.x * 0.73 - p.y * 0.61 + t * 0.31),
      sin(p.x * 0.97 - t * 0.37) + sin(p.x * 0.55 + p.y * 0.82 + t * 0.27));
  }

  // Thin, joined lines of light, like sun through a moving surface.
  float web(vec2 p, float t) {
    const mat3 turn = mat3(-2.0, -1.0, 2.0, 3.0, -2.0, 1.0, 1.0, 2.0, 2.0);
    vec3 a = vec3(p, t) * turn;
    vec3 b = a * turn * 0.4;
    vec3 c = b * turn * 0.3;
    float d = min(min(length(0.5 - fract(a)), length(0.5 - fract(b))), length(0.5 - fract(c)));
    float w = pow(d, 7.0) * 42.0;
    return w / (1.0 + 0.9 * w); // bright spots stay soft
  }

  float causticLight(vec2 p) {
    // Slow warping hides any repeat and keeps the lines from looking drawn.
    vec2 warp = vec2(noise(p * 0.33 + uTime * 0.024), noise(p * 0.33 + 31.0 - uTime * 0.020));
    vec2 fine = vec2(noise(p * 1.1 + 5.0 + uTime * 0.05), noise(p * 1.1 + 17.0 - uTime * 0.045));
    return web(p * 0.135 + warp * 0.20 + fine * 0.034, uTime * 0.020);
  }

  // Where the light falls: it gathers in slow, drifting patches.
  float lightPatch(vec2 p) {
    return smoothstep(0.34, 0.78, noise(p * 0.23 + vec2(uTime * 0.021, -uTime * 0.016))
                                * 0.7 + 0.3 * noise(p * 0.51 - uTime * 0.013));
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
    vec2 q = p + refraction(p);
    if (uFloorTurn > 0.5) q = vec2(q.y, -q.x);
    vec2 uv = q / uFloorSize + 0.5;

    vec3 stone = texture2D(uFloor, uv).rgb;
    vec3 soft = texture2D(uFloorSoft, uv).rgb;
    vec3 mean = vec3(0.366, 0.367, 0.318);
    float edge = edgeDepth(p);
    float light = causticLight(p + refraction(p) * 2.0);
    float where = lightPatch(p);

    // Night: deep teal, quiet stones, a few faint lines of light.
    vec3 nightStone = mix(stone, soft, 0.30 + 0.5 * edge) - mean;
    vec3 night = vec3(0.036, 0.200, 0.218) * mix(1.20, 0.46, edge);
    night += nightStone * vec3(0.12, 0.18, 0.18) * (1.0 - 0.6 * edge);
    night += light * where * vec3(0.075, 0.200, 0.190) * (1.0 - 0.75 * edge);

    // Day: milky jade. Stones sit under a haze that thickens toward the edges.
    vec3 dayStone = mix(soft, stone, 0.22 * (1.0 - edge)) - mean;
    vec3 day = mix(vec3(0.595, 0.750, 0.665), vec3(0.285, 0.520, 0.455), edge);
    day += dayStone * vec3(0.40, 0.37, 0.31) * (1.0 - 0.55 * edge);
    float milk = noise(p * 0.30 + vec2(-uTime * 0.018, uTime * 0.012));
    day = mix(day, vec3(0.690, 0.810, 0.725) * mix(1.0, 0.66, edge), 0.10 + 0.22 * milk);
    day *= 0.955;
    day += light * (0.35 + 0.65 * where) * vec3(0.300, 0.275, 0.225) * (1.0 - 0.65 * edge);

    vec3 color = mix(night, day, uDay);
    color += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
    gl_FragColor = vec4(color, 1.0);
  }
`;

import { GLSL_NOISE_LIB } from './noise.glsl';

export const STARFIELD_VERTEX = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute vec3 aStarColor;
attribute float aLayer;

uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uCameraDelta;
uniform float uWarpFactor;

varying vec3 vColor;
varying float vTwinkle;
varying float vBright;

void main() {
  vColor = aStarColor;
  // Subtle scintillation modulated by star phase
  float twinkle = 0.78 + 0.22 * sin(uTime * (1.3 + aLayer * 1.9) + aPhase * 6.28318);
  vTwinkle = twinkle;
  vBright = smoothstep(2.1, 4.2, aSize);

  // Subtle multi-layer parallax & velocity response when slewing camera
  vec3 shiftedPos = position - uCameraDelta * (0.35 + aLayer * 1.15);
  vec4 mvPosition = modelViewMatrix * vec4(shiftedPos, 1.0);
  float dist = max(12.0, -mvPosition.z);

  float pointSize = aSize * uPixelRatio * (230.0 / dist) * (1.0 + uWarpFactor * 0.35);
  gl_PointSize = clamp(pointSize, 0.85, 16.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const STARFIELD_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vTwinkle;
varying float vBright;

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d = length(uv) * 2.0;
  if (d > 1.0) discard;

  // Airy disk core + soft exponential halo
  float core = exp(-d * d * 9.5);
  float halo = exp(-d * 3.4) * 0.45;

  // Subtle diffraction cross on bright catalog stars
  float crossSpike = (exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 5.0) +
                      exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 5.0)) * vBright * 0.42;

  float intensity = (core + halo + crossSpike) * vTwinkle;
  vec3 col = vColor * (1.0 + core * 0.85);
  gl_FragColor = vec4(col, clamp(intensity, 0.0, 1.0));
}
`;

/**
 * Full-Sphere Galactic Plane & Emission Nebula Sky Shader (Zero Purple — Deep Void, Ionized Teal & Dusty Ochre)
 */
export const NEBULA_SKY_VERTEX = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

export const NEBULA_SKY_FRAGMENT = /* glsl */ `
${GLSL_NOISE_LIB}

uniform float uTime;
uniform vec3 uSunDir;

varying vec3 vDir;

void main() {
  vec3 dir = normalize(vDir);

  // Tilted galactic band plane
  vec3 galacticNormal = normalize(vec3(0.28, 0.88, -0.38));
  float planeDist = abs(dot(dir, galacticNormal));
  float galacticBand = exp(-planeDist * 3.8);

  // Domain-warped volumetric-feel nebula filaments
  vec3 warp = vec3(
    fbm4(dir * 2.1 + vec3(1.2, -0.5, 0.8)),
    fbm4(dir * 2.1 + vec3(-3.4, 2.1, -1.3)),
    fbm4(dir * 2.1 + vec3(0.7, 4.3, 2.9))
  );

  float cloud1 = fbm5(dir * 2.8 + warp * 0.85 + vec3(uTime * 0.002));
  float cloud2 = ridgedMultifractal(dir * 4.1 - warp * 0.55);
  float darkDust = fbm4(dir * 5.2 + warp * 0.7);

  vec3 deepVoid = vec3(0.008, 0.014, 0.026);
  vec3 slateHorizon = vec3(0.015, 0.028, 0.048);

  // Astronomical Oxygen-III teal & ionized warm dust amber
  vec3 oxygenTeal = vec3(0.045, 0.145, 0.195);
  vec3 dustyAmber = vec3(0.185, 0.115, 0.062);
  vec3 warmCore = vec3(0.26, 0.18, 0.10);

  vec3 sky = mix(deepVoid, slateHorizon, galacticBand * 0.65);
  float emissionMask = smoothstep(-0.08, 0.56, cloud1) * (0.28 + 0.72 * galacticBand);
  float filamentMask = smoothstep(0.45, 0.92, cloud2) * galacticBand;

  sky += oxygenTeal * emissionMask * 0.62;
  sky += dustyAmber * filamentMask * 0.48;
  sky += warmCore * pow(galacticBand, 3.0) * smoothstep(0.1, 0.6, cloud1) * 0.28;

  // Dark molecular dust lane absorption
  float dustLane = smoothstep(0.06, 0.44, darkDust) * pow(galacticBand, 1.5);
  sky *= (1.0 - dustLane * 0.58);

  // Subtle distant zodiacal / solar scatter around host star direction
  float sunAlign = max(dot(dir, normalize(uSunDir)), 0.0);
  sky += vec3(0.42, 0.29, 0.16) * pow(sunAlign, 18.0) * 0.28;
  sky += vec3(0.95, 0.76, 0.48) * pow(sunAlign, 160.0) * 0.85;

  gl_FragColor = vec4(sky, 1.0);
}
`;

/**
 * Host Star Solaris K-IV Billboard Corona & Anamorphic Streak Shader
 */
export const SOLAR_CORONA_VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  // Camera-facing billboard anchored at model translation
  vec4 mvCenter = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mvCenter.xy += position.xy;
  gl_Position = projectionMatrix * mvCenter;
}
`;

export const SOLAR_CORONA_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  float angle = atan(p.y, p.x);
  float rays = 0.86 + 0.14 * sin(angle * 12.0 + uTime * 0.35) * cos(angle * 7.0 - uTime * 0.22);

  float core = exp(-r * r * 58.0) * 2.6;
  float innerCorona = exp(-r * 6.8) * rays * 1.15;
  float outerHalo = exp(-r * 3.1) * 0.42;

  // Subtle horizontal cinema anamorphic flare
  float anamorphic = exp(-abs(p.y) * 42.0) * exp(-abs(p.x) * 2.8) * 0.65;

  vec3 starWhite = vec3(1.8, 1.62, 1.35);
  vec3 coronaGold = vec3(1.15, 0.82, 0.46);
  vec3 outerCyan = vec3(0.42, 0.68, 0.84);

  vec3 col = starWhite * core + coronaGold * (innerCorona + anamorphic) + outerCyan * outerHalo * 0.35;
  float alpha = clamp(core + innerCorona + outerHalo + anamorphic, 0.0, 1.0) * smoothstep(1.0, 0.65, r);
  gl_FragColor = vec4(col, alpha);
}
`;

/**
 * Cryovolcanic Plume Particle Shader (Thalassa South-Polar Geysers)
 */
export const PLUME_VERTEX = /* glsl */ `
attribute float aSeed;
attribute float aLifeOffset;
attribute vec3 aSpread;

uniform float uTime;
uniform float uPixelRatio;

varying float vAlpha;

void main() {
  float cycle = fract(uTime * 0.28 + aLifeOffset);
  // Erupt downward along -Y south pole with graceful ballistic spread
  float dist = cycle * 1.65;
  vec3 localPos = position + vec3(0.0, -dist, 0.0) + aSpread * (cycle * cycle * 0.95);

  vAlpha = sin(cycle * 3.14159265) * (0.45 + 0.35 * aSeed);
  vec4 mvPosition = modelViewMatrix * vec4(localPos, 1.0);
  float camDist = max(2.5, -mvPosition.z);
  gl_PointSize = clamp((2.6 + cycle * 4.5) * uPixelRatio * (18.0 / camDist), 1.0, 14.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const PLUME_FRAGMENT = /* glsl */ `
varying float vAlpha;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv) * 2.0;
  if (d > 1.0) discard;
  float soft = exp(-d * d * 4.2);
  gl_FragColor = vec4(vec3(0.72, 0.93, 1.0), soft * vAlpha * 0.65);
}
`;

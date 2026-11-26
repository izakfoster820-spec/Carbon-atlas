import { GLSL_NOISE_LIB } from './noise.glsl';

export const PLANET_SURFACE_VERTEX = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalNormal;
varying vec3 vModelX;
varying vec3 vModelY;
varying vec3 vModelZ;

void main() {
  vLocalPos = position;
  vLocalNormal = normalize(normal);
  vModelX = normalize(modelMatrix[0].xyz);
  vModelY = normalize(modelMatrix[1].xyz);
  vModelZ = normalize(modelMatrix[2].xyz);
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

export const CRYSTALLINE_SURFACE_VERTEX = /* glsl */ `
${GLSL_NOISE_LIB}
uniform float uTime;
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalNormal;
varying float vDisplacement;

void main() {
  vec3 unitP = normalize(position);
  float ridge = ridgedMultifractal(unitP * 3.1 + vec3(1.2));
  float facet = floor(fbm4(unitP * 4.4) * 7.0) / 7.0;
  float disp = (ridge * 0.14 + facet * 0.06) - 0.05;
  vDisplacement = ridge;

  vec3 displaced = position + normal * disp;
  vLocalPos = displaced;
  vLocalNormal = normalize(normal);
  vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

/**
 * 1. Aurelia Prime — Super-Terrestrial Carbon-Silicate Ocean World
 * Includes:
 * - Multi-octave continental shelves, tectonic ridges, polar ice caps
 * - Specular deep pelagic oceans + coastal turquoise lagoons
 * - Subtle cloud shadow projection synced with upper cloud layer rotation
 * - Ring shadow bands cast across winter hemisphere
 * - Real-time moon transit eclipse shadows (umbral + penumbral)
 * - Night-side bioluminescent coastal shelves & golden geothermal carbon conduits
 */
export const TERRESTRIAL_FRAGMENT = /* glsl */ `
${GLSL_NOISE_LIB}

uniform float uTime;
uniform vec3 uSunDir;
uniform float uScanProgress;
uniform float uRingInner;
uniform float uRingOuter;
uniform vec3 uRingNormal;
uniform vec3 uMoonPositions[5];
uniform float uMoonRadii[5];

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalNormal;
varying vec3 vModelX;
varying vec3 vModelY;
varying vec3 vModelZ;

float continentHeight(vec3 p) {
  vec3 warp = vec3(
    fbm4(p * 1.9 + vec3(3.1, 0.4, -2.2)),
    fbm4(p * 1.9 + vec3(-4.2, 5.1, 1.7)),
    fbm4(p * 1.9 + vec3(1.5, -3.3, 6.4))
  );
  float base = fbm5(p * 2.15 + warp * 0.62);
  float mountain = ridgedMultifractal(p * 5.8 + warp * 0.9);
  return base + mountain * 0.34 * smoothstep(-0.04, 0.35, base);
}

float computeRingShadowOnPlanet(vec3 worldPos, vec3 sunDir, vec3 ringNormal) {
  float denom = dot(sunDir, ringNormal);
  if (abs(denom) < 0.001) return 1.0;
  float t = -dot(worldPos, ringNormal) / denom;
  if (t <= 0.0) return 1.0;
  vec3 hit = worldPos + sunDir * t;
  float r = length(hit);
  if (r < uRingInner || r > uRingOuter) return 1.0;

  float u = (r - uRingInner) / max(0.001, (uRingOuter - uRingInner));
  float bands = 0.5 + 0.5 * sin(u * 52.0 + sin(u * 15.0) * 2.2);
  float cassiniGap = smoothstep(0.018, 0.055, abs(u - 0.58));
  float edgeFade = smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.88, u);
  float density = bands * cassiniGap * edgeFade * 0.52;
  return 1.0 - density;
}

float computeMoonTransitShadow(vec3 worldPos, vec3 sunDir) {
  float shadow = 1.0;
  for (int i = 0; i < 5; i++) {
    float radius = uMoonRadii[i];
    if (radius > 0.01) {
      vec3 toMoon = uMoonPositions[i] - worldPos;
      float proj = dot(toMoon, sunDir);
      if (proj > 0.0) {
        vec3 closest = toMoon - sunDir * proj;
        float dist = length(closest);
        float penumbra = radius * 1.45;
        float umbra = radius * 0.55;
        float s = smoothstep(umbra, penumbra, dist);
        shadow = min(shadow, mix(0.12, 1.0, s));
      }
    }
  }
  return shadow;
}

void main() {
  vec3 unitP = normalize(vLocalPos);
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  float h = continentHeight(unitP);
  float seaLevel = 0.035;
  float isLand = smoothstep(seaLevel - 0.012, seaLevel + 0.018, h);

  // Analytical finite-difference terrain normal for land relief
  vec3 t1;
  vec3 t2;
  buildSphereBasis(unitP, t1, t2);
  float eps = 0.006;
  float hx = continentHeight(normalize(unitP + t1 * eps));
  float hy = continentHeight(normalize(unitP + t2 * eps));
  mat3 worldBasis = mat3(vModelX, vModelY, vModelZ);
  vec3 worldT1 = normalize(worldBasis * t1);
  vec3 worldT2 = normalize(worldBasis * t2);

  float bumpScale = mix(0.18, 2.6, isLand);
  vec3 bumpedN = normalize(N - (worldT1 * (hx - h) + worldT2 * (hy - h)) * (bumpScale / eps) * 0.055);

  // Ocean bathymetry palette
  float oceanDepth = clamp((seaLevel - h) * 3.4, 0.0, 1.0);
  vec3 abyssalOcean = vec3(0.016, 0.058, 0.115);
  vec3 midOcean = vec3(0.032, 0.145, 0.235);
  vec3 coastalLagoon = vec3(0.11, 0.39, 0.46);
  vec3 waterColor = mix(coastalLagoon, midOcean, smoothstep(0.0, 0.35, oceanDepth));
  waterColor = mix(waterColor, abyssalOcean, smoothstep(0.3, 0.9, oceanDepth));

  // Land biome palette (carbon-basalt lowlands, emerald-moss basins, ochre highlands, snow peaks)
  float elev = clamp((h - seaLevel) * 2.4, 0.0, 1.0);
  float lat = abs(unitP.y);
  float moisture = fbm4(unitP * 4.2 + vec3(9.2, -2.1, 4.4)) * 0.5 + 0.5;

  vec3 coastalSand = vec3(0.56, 0.49, 0.38);
  vec3 carbonBasalt = vec3(0.11, 0.13, 0.15);
  vec3 borealTeal = vec3(0.12, 0.24, 0.22);
  vec3 ochrePlateau = vec3(0.42, 0.31, 0.21);
  vec3 alpineSnow = vec3(0.86, 0.90, 0.93);

  vec3 landColor = mix(borealTeal, ochrePlateau, smoothstep(0.32, 0.72, 1.0 - moisture + lat * 0.25));
  landColor = mix(coastalSand, landColor, smoothstep(0.0, 0.08, elev));
  landColor = mix(landColor, carbonBasalt, smoothstep(0.28, 0.62, elev) * 0.65);
  landColor = mix(landColor, alpineSnow, smoothstep(0.64, 0.88, elev));

  // Polar ice caps
  float iceMask = smoothstep(0.74, 0.89, lat + fbm4(unitP * 6.0) * 0.11);
  vec3 albedo = mix(waterColor, landColor, isLand);
  albedo = mix(albedo, vec3(0.84, 0.90, 0.94), iceMask * 0.92);

  // Subtle projected cloud shadow
  float cloudAngle = uTime * 0.022;
  mat2 cRot = mat2(cos(cloudAngle), -sin(cloudAngle), sin(cloudAngle), cos(cloudAngle));
  vec3 cloudP = unitP;
  cloudP.xz = cRot * cloudP.xz;
  float cloudShadowNoise = fbm4(cloudP * 3.1 + vec3(0.0, uTime * 0.008, 0.0));
  float cloudShadow = 1.0 - smoothstep(0.08, 0.42, cloudShadowNoise) * 0.34;

  // Illumination + eclipse + ring shadows
  float ringShadow = computeRingShadowOnPlanet(vWorldPos, L, normalize(uRingNormal));
  float moonShadow = computeMoonTransitShadow(vWorldPos, L);
  float externalShadow = ringShadow * moonShadow;

  float NdotL = dot(bumpedN, L);
  float sphereNdotL = dot(N, L);
  float diffuse = smoothstep(-0.08, 0.85, NdotL) * max(0.0, NdotL * 0.85 + 0.15);

  // Warm sunset scatter along terminator
  float terminator = smoothstep(-0.18, 0.06, sphereNdotL) * smoothstep(0.32, 0.02, sphereNdotL);
  vec3 sunTint = mix(vec3(1.0, 0.96, 0.90), vec3(1.05, 0.62, 0.34), terminator * 0.75);

  // Ocean sun glint (Blinn-Phong + grazing Fresnel)
  vec3 H = normalize(L + V);
  float oceanMask = (1.0 - isLand) * (1.0 - iceMask);
  float spec = pow(max(dot(bumpedN, H), 0.0), 72.0) * oceanMask * 0.85;
  float broadGlint = pow(max(dot(N, H), 0.0), 14.0) * oceanMask * 0.18;

  vec3 litSurface = albedo * (diffuse * externalShadow * cloudShadow * 1.28) * sunTint;
  litSurface += vec3(1.0, 0.91, 0.76) * (spec + broadGlint) * externalShadow * smoothstep(-0.02, 0.2, sphereNdotL);

  // Ambient cosmic fill on dark side so silhouette has rich depth
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
  vec3 nightAmbient = albedo * vec3(0.035, 0.055, 0.088) + vec3(0.015, 0.035, 0.058) * fresnel;

  // Night-side geothermal filaments & coastal settlement clusters
  float nightMask = smoothstep(0.10, -0.22, sphereNdotL);
  float filamentNoise = ridgedMultifractal(unitP * 11.5 + vec3(2.4));
  float clusterNoise = fbm4(unitP * 18.0);
  float coastalBand = smoothstep(0.16, 0.0, abs(h - seaLevel - 0.03));
  float cityGlow = smoothstep(0.76, 0.95, filamentNoise) * smoothstep(0.02, 0.32, clusterNoise) * isLand * (1.0 - iceMask);
  float reefBiolum = smoothstep(0.66, 0.92, filamentNoise) * coastalBand * (1.0 - isLand) * (1.0 - iceMask);

  vec3 nightEmission = (
    vec3(1.35, 0.88, 0.42) * cityGlow * 0.95 +
    vec3(0.22, 0.85, 0.92) * reefBiolum * 0.55
  ) * nightMask;

  // Subtle rim scatter integrated on surface
  vec3 rimScatter = mix(vec3(0.26, 0.68, 0.84), vec3(0.92, 0.55, 0.28), terminator) * fresnel * smoothstep(-0.28, 0.55, sphereNdotL) * 0.42;

  // Cartographic scan overlay
  float scan = computeScanOverlay(unitP, uScanProgress);
  vec3 scanColor = vec3(0.55, 0.86, 0.95) * scan;

  vec3 finalColor = litSurface + nightAmbient + nightEmission + rimScatter + scanColor;
  gl_FragColor = vec4(finalColor, 1.0);
}
`;

/**
 * 2. Swirling Cloud Deck Shader (Aurelia Prime & Solstice Cirrus)
 */
export const CLOUD_LAYER_FRAGMENT = /* glsl */ `
${GLSL_NOISE_LIB}

uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uCloudTint;
uniform float uDensity;
uniform float uEclipseShadow;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vec3 unitP = normalize(vLocalPos);
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);

  // Domain-warped zonal trade-wind clouds
  vec3 q = vec3(
    fbm4(unitP * 2.8 + vec3(uTime * 0.015, 0.0, 0.0)),
    fbm4(unitP * 2.8 + vec3(4.1, -uTime * 0.01, 2.3)),
    fbm4(unitP * 2.8 + vec3(-1.7, 3.2, uTime * 0.012))
  );
  float n = fbm5(unitP * 3.4 + q * 0.85);
  float latBand = 1.0 - 0.22 * abs(sin(unitP.y * 5.0));
  float alpha = smoothstep(0.04, 0.52, n * latBand) * uDensity;
  if (alpha < 0.006) discard;

  float NdotL = dot(N, L);
  float dayTerm = smoothstep(-0.18, 0.55, NdotL);
  float sunset = smoothstep(-0.16, 0.04, NdotL) * smoothstep(0.28, 0.02, NdotL);

  vec3 dayCol = uCloudTint * (0.28 + 0.95 * dayTerm) * mix(1.0, 0.25, uEclipseShadow);
  vec3 duskCol = vec3(1.05, 0.56, 0.30) * sunset * 0.72;
  vec3 nightCol = vec3(0.025, 0.045, 0.075) * (1.0 - dayTerm);

  float viewFade = smoothstep(0.0, 0.22, abs(dot(N, V)));
  gl_FragColor = vec4(dayCol + duskCol + nightCol, alpha * (0.55 + 0.45 * viewFade));
}
`;

/**
 * 3. Physical Rayleigh / Mie Atmospheric Rim Shell (Rendered on BackSide or FrontSide outer sphere)
 */
export const ATMOSPHERE_VERTEX = /* glsl */ `
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

export const ATMOSPHERE_FRAGMENT = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uDayColor;
uniform vec3 uTwilightColor;
uniform float uIntensity;
uniform float uEclipseShadow;

varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  // BackSide outer shell: N points outward, V points toward camera
  float viewDot = dot(N, V);
  float rim = pow(clamp(1.0 + viewDot, 0.0, 1.0), 3.1);
  float outerSoft = smoothstep(0.0, 0.55, 1.0 + viewDot);

  float sunAngle = dot(N, L);
  float dayScatter = smoothstep(-0.32, 0.65, sunAngle);
  float twilightBand = smoothstep(-0.38, -0.02, sunAngle) * smoothstep(0.35, -0.02, sunAngle);

  // Forward Mie scattering halo when looking past planet limb toward the host star
  float forwardScatter = pow(max(dot(-V, L), 0.0), 6.0) * 0.45;

  vec3 scatterCol = mix(uDayColor * 0.14, uDayColor, dayScatter);
  scatterCol = mix(scatterCol, uTwilightColor * 1.25, twilightBand * 0.82);

  // During umbral eclipse, atmosphere glows deep copper-amber
  scatterCol = mix(scatterCol, vec3(0.86, 0.34, 0.16), uEclipseShadow * 0.72);

  float alpha = rim * outerSoft * uIntensity * (0.16 + 0.84 * dayScatter + forwardScatter);
  gl_FragColor = vec4(scatterCol * (1.0 + forwardScatter), clamp(alpha, 0.0, 0.92));
}
`;

/**
 * 4. Procedural Multi-Band Planetary Ring System with Analytical Planet Umbra/Penumbra Shadow
 */
export const RING_VERTEX = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vLocalPos = position;
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

export const RING_FRAGMENT = /* glsl */ `
${GLSL_NOISE_LIB}

uniform vec3 uSunDir;
uniform vec3 uPlanetCenter;
uniform float uPlanetRadius;
uniform float uInnerRadius;
uniform float uOuterRadius;
uniform vec3 uColorInner;
uniform vec3 uColorOuter;
uniform float uOpacity;
uniform float uTime;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  float r = length(vLocalPos.xy);
  float u = (r - uInnerRadius) / max(0.001, uOuterRadius - uInnerRadius);
  if (u < 0.0 || u > 1.0) discard;

  // Multi-scale orbital harmonic bands + resonance gaps (Cassini & Encke analogues)
  float fineWave = 0.5 + 0.5 * sin(u * 175.0 + sin(u * 39.0) * 1.8);
  float medWave = 0.5 + 0.5 * sin(u * 46.0 - 0.8);
  float broadEnvelope = smoothstep(0.0, 0.09, u) * smoothstep(1.0, 0.90, u);

  float cassiniGap = smoothstep(0.012, 0.036, abs(u - 0.58));
  float enckeGap = smoothstep(0.005, 0.015, abs(u - 0.83));
  float innerCrepe = mix(0.32, 1.0, smoothstep(0.10, 0.24, u));

  // Subtle azimuthal Keplerian clumping & ice crystal micro-sparkle
  float theta = atan(vLocalPos.y, vLocalPos.x);
  float keplerStreak = 0.90 + 0.10 * snoise(vec3(cos(theta) * 3.0, sin(theta) * 3.0, u * 22.0 - uTime * 0.05));

  float density = broadEnvelope * innerCrepe * cassiniGap * enckeGap * (0.36 + 0.42 * medWave + 0.28 * fineWave) * keplerStreak;
  float alpha = clamp(density * uOpacity, 0.0, 0.94);
  if (alpha < 0.01) discard;

  // Color gradient + fine compositional banding
  vec3 baseCol = mix(uColorInner, uColorOuter, smoothstep(0.08, 0.92, u + (medWave - 0.5) * 0.14));

  // Analytical cylindrical-conical shadow from host planet!
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 relPos = vWorldPos - uPlanetCenter;
  float projAlongSun = dot(relPos, L);
  float planetShadow = 1.0;
  vec3 refractGlow = vec3(0.0);

  if (projAlongSun < 0.0) {
    vec3 perp = relPos - L * projAlongSun;
    float distToAxis = length(perp);
    float penumbra = smoothstep(uPlanetRadius * 0.95, uPlanetRadius * 1.07, distToAxis);
    planetShadow = mix(0.05, 1.0, penumbra);
    // Subtle copper atmospheric refraction at the penumbral boundary
    float edgeBand = smoothstep(uPlanetRadius * 0.93, uPlanetRadius * 1.0, distToAxis) *
                     smoothstep(uPlanetRadius * 1.08, uPlanetRadius * 1.0, distToAxis);
    refractGlow = vec3(0.75, 0.36, 0.16) * edgeBand * 0.35;
  }

  // Forward & back-scattering phase function for ice grains
  float phase = 0.78 + 0.38 * pow(max(dot(-V, L), 0.0), 4.0) + 0.22 * pow(max(dot(V, L), 0.0), 3.0);
  float grainSparkle = pow(max(0.0, snoise(vWorldPos * 9.5 + V * 2.0)), 5.0) * 0.32 * planetShadow;

  vec3 finalCol = baseCol * phase * planetShadow + refractGlow + vec3(0.95, 0.92, 0.86) * grainSparkle;
  gl_FragColor = vec4(finalCol, alpha);
}
`;

/**
 * 5. Pyrrhus — Hyper-Volcanic Obsidian & Pulsing Magma Fissure World
 */
export const VOLCANIC_FRAGMENT = /* glsl */ `
${GLSL_NOISE_LIB}

uniform float uTime;
uniform vec3 uSunDir;
uniform float uScanProgress;
uniform float uEclipseShadow;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vModelX;
varying vec3 vModelY;
varying vec3 vModelZ;

float crustField(vec3 p) {
  float plates = ridgedMultifractal(p * 3.3 + vec3(uTime * 0.008, -uTime * 0.006, 1.4));
  float detail = fbm4(p * 8.5);
  return plates + detail * 0.18;
}

void main() {
  vec3 unitP = normalize(vLocalPos);
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  float c = crustField(unitP);
  vec3 t1;
  vec3 t2;
  buildSphereBasis(unitP, t1, t2);
  float eps = 0.008;
  float cx = crustField(normalize(unitP + t1 * eps));
  float cy = crustField(normalize(unitP + t2 * eps));
  mat3 worldBasis = mat3(vModelX, vModelY, vModelZ);
  vec3 worldT1 = normalize(worldBasis * t1);
  vec3 worldT2 = normalize(worldBasis * t2);
  vec3 bumpedN = normalize(N - (worldT1 * (cx - c) + worldT2 * (cy - c)) * 9.0);

  // Magma fissures erupt along the sharpest tectonic ridges
  float fissure = smoothstep(0.66, 0.94, c);
  float pulse = 0.82 + 0.18 * sin(uTime * 2.1 + fbm4(unitP * 6.0) * 8.0);
  float hotCore = smoothstep(0.82, 0.98, c);

  vec3 obsidian = vec3(0.065, 0.062, 0.068);
  vec3 sulfurAsh = vec3(0.24, 0.16, 0.11);
  vec3 crustAlbedo = mix(obsidian, sulfurAsh, smoothstep(0.25, 0.65, fbm4(unitP * 4.5) * 0.5 + 0.5));

  float NdotL = max(0.0, dot(bumpedN, L)) * (1.0 - uEclipseShadow * 0.88);
  vec3 H = normalize(L + V);
  // Glassy obsidian specular highlight on cooled crust
  float spec = pow(max(dot(bumpedN, H), 0.0), 42.0) * (1.0 - fissure) * 0.35 * (1.0 - uEclipseShadow);

  vec3 magmaDark = vec3(0.85, 0.16, 0.03);
  vec3 magmaMid = vec3(1.55, 0.52, 0.09);
  vec3 magmaWhiteHot = vec3(2.25, 1.48, 0.55);
  vec3 lavaEmission = mix(magmaDark, magmaMid, fissure) * fissure * pulse;
  lavaEmission = mix(lavaEmission, magmaWhiteHot, hotCore * 0.78);

  vec3 dayLight = crustAlbedo * (0.04 + NdotL * 1.25) + vec3(1.0, 0.78, 0.55) * spec;
  float scan = computeScanOverlay(unitP, uScanProgress);

  gl_FragColor = vec4(dayLight + lavaEmission + vec3(0.95, 0.62, 0.36) * scan, 1.0);
}
`;

/**
 * 6. Thalassa — Cryotectonic Sub-Glacial Ocean & Ridged Ice World
 */
export const CRYO_FRAGMENT = /* glsl */ `
${GLSL_NOISE_LIB}

uniform float uTime;
uniform vec3 uSunDir;
uniform float uScanProgress;
uniform float uEclipseShadow;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vModelX;
varying vec3 vModelY;
varying vec3 vModelZ;

float iceSurface(vec3 p) {
  float fractures = ridgedMultifractal(p * 4.2 + vec3(2.1, -1.4, 0.8));
  float crossLineae = 1.0 - abs(snoise(p * 9.2 + vec3(5.0)));
  return fractures * 0.75 + pow(crossLineae, 3.0) * 0.35;
}

void main() {
  vec3 unitP = normalize(vLocalPos);
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  float h = iceSurface(unitP);
  vec3 t1;
  vec3 t2;
  buildSphereBasis(unitP, t1, t2);
  float eps = 0.007;
  float hx = iceSurface(normalize(unitP + t1 * eps));
  float hy = iceSurface(normalize(unitP + t2 * eps));
  mat3 worldBasis = mat3(vModelX, vModelY, vModelZ);
  vec3 worldT1 = normalize(worldBasis * t1);
  vec3 worldT2 = normalize(worldBasis * t2);
  vec3 bumpedN = normalize(N - (worldT1 * (hx - h) + worldT2 * (hy - h)) * 7.5);

  float abyssTint = fbm4(unitP * 2.6) * 0.5 + 0.5;
  vec3 deepGlacial = vec3(0.16, 0.42, 0.54);
  vec3 frostPlate = vec3(0.76, 0.88, 0.93);
  vec3 mineralRidge = vec3(0.62, 0.48, 0.36); // Europa-like reddish-ochre salt brines along fractures

  vec3 albedo = mix(deepGlacial, frostPlate, smoothstep(0.22, 0.72, abyssTint));
  float ridgeLine = smoothstep(0.68, 0.93, h);
  albedo = mix(albedo, mineralRidge, ridgeLine * 0.58);

  float NdotL = dot(bumpedN, L);
  float wrapDiff = clamp((NdotL + 0.18) / 1.18, 0.0, 1.0) * (1.0 - uEclipseShadow * 0.85);
  // Sub-surface ice scatter near terminator
  float sss = smoothstep(-0.26, 0.18, dot(N, L)) * smoothstep(0.45, 0.0, dot(N, L));

  vec3 H = normalize(L + V);
  float spec = pow(max(dot(bumpedN, H), 0.0), 88.0) * 0.65 * (1.0 - uEclipseShadow);

  // Faint south-polar thermal brine glow around cryovolcanic vents
  float southPoleMask = smoothstep(-0.68, -0.94, unitP.y);
  float ventGlow = southPoleMask * ridgeLine * (0.55 + 0.45 * sin(uTime * 1.8));

  vec3 color = albedo * (0.045 + wrapDiff * 1.15)
             + vec3(0.18, 0.68, 0.84) * sss * 0.34
             + vec3(0.90, 0.97, 1.0) * spec
             + vec3(0.32, 0.88, 0.98) * ventGlow * 0.48;

  float scan = computeScanOverlay(unitP, uScanProgress);
  gl_FragColor = vec4(color + vec3(0.62, 0.90, 0.98) * scan, 1.0);
}
`;

/**
 * 7. Solstice — Arid Canyon, Stratified Iron-Oxide Mesa & Salt Pan World
 */
export const ARID_FRAGMENT = /* glsl */ `
${GLSL_NOISE_LIB}

uniform float uTime;
uniform vec3 uSunDir;
uniform float uScanProgress;
uniform float uEclipseShadow;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vModelX;
varying vec3 vModelY;
varying vec3 vModelZ;

float canyonHeight(vec3 p) {
  float continent = fbm5(p * 2.4 + vec3(4.2, -1.3, 2.7));
  float canyon = ridgedMultifractal(p * 5.2);
  // Terraced strata step effect
  float strata = continent + sin(continent * 26.0) * 0.025 - canyon * 0.22;
  return strata;
}

void main() {
  vec3 unitP = normalize(vLocalPos);
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  float h = canyonHeight(unitP);
  vec3 t1;
  vec3 t2;
  buildSphereBasis(unitP, t1, t2);
  float eps = 0.007;
  float hx = canyonHeight(normalize(unitP + t1 * eps));
  float hy = canyonHeight(normalize(unitP + t2 * eps));
  mat3 worldBasis = mat3(vModelX, vModelY, vModelZ);
  vec3 worldT1 = normalize(worldBasis * t1);
  vec3 worldT2 = normalize(worldBasis * t2);
  vec3 bumpedN = normalize(N - (worldT1 * (hx - h) + worldT2 * (hy - h)) * 10.5);

  float saltBasin = smoothstep(-0.16, -0.26, h);
  float strataBands = 0.5 + 0.5 * sin(h * 42.0 + fbm4(unitP * 8.0) * 2.5);

  vec3 rustSienna = vec3(0.58, 0.27, 0.16);
  vec3 ochreSand = vec3(0.79, 0.58, 0.36);
  vec3 darkBasalt = vec3(0.23, 0.16, 0.14);
  vec3 evaporiteSalt = vec3(0.86, 0.83, 0.77);

  vec3 rock = mix(rustSienna, ochreSand, strataBands);
  rock = mix(rock, darkBasalt, smoothstep(0.18, 0.42, h) * 0.55);
  vec3 albedo = mix(rock, evaporiteSalt, saltBasin);

  // Subtle CO2 polar frost
  float polarFrost = smoothstep(0.84, 0.95, abs(unitP.y) + fbm4(unitP * 7.0) * 0.06);
  albedo = mix(albedo, vec3(0.90, 0.88, 0.85), polarFrost * 0.85);

  float NdotL = max(0.0, dot(bumpedN, L)) * (1.0 - uEclipseShadow * 0.88);
  vec3 H = normalize(L + V);
  float saltGlint = pow(max(dot(bumpedN, H), 0.0), 48.0) * saltBasin * 0.45 * (1.0 - uEclipseShadow);

  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 dustHaze = vec3(0.86, 0.63, 0.39) * fresnel * smoothstep(-0.2, 0.6, dot(N, L)) * 0.34;

  float scan = computeScanOverlay(unitP, uScanProgress);
  vec3 color = albedo * (0.04 + NdotL * 1.24) + vec3(1.0, 0.93, 0.82) * saltGlint + dustHaze;
  gl_FragColor = vec4(color + vec3(0.92, 0.74, 0.48) * scan, 1.0);
}
`;

/**
 * 8. Vespera — Turbulent Zonal-Banded Gas Sub-Giant + Great Amber Vortex
 */
export const GAS_GIANT_FRAGMENT = /* glsl */ `
${GLSL_NOISE_LIB}

uniform float uTime;
uniform vec3 uSunDir;
uniform float uScanProgress;
uniform float uEclipseShadow;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vec3 unitP = normalize(vLocalPos);
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  // Differential zonal jet shear + fluid curl eddies
  float lat = unitP.y;
  float jetSpeed = sin(lat * 15.0) * 0.06;
  float angle = jetSpeed * uTime * 0.35;
  mat2 zRot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
  vec3 p = unitP;
  p.xz = zRot * p.xz;

  float eddy1 = fbm4(vec3(p.x * 3.2, p.y * 9.5, p.z * 3.2) + vec3(uTime * 0.02, 0.0, 0.0));
  float eddy2 = fbm5(vec3(p.x * 6.0, p.y * 16.0, p.z * 6.0) + eddy1 * 1.15);

  float warpedLat = lat + eddy1 * 0.095 + eddy2 * 0.045;
  float band1 = 0.5 + 0.5 * sin(warpedLat * 24.0);
  float band2 = 0.5 + 0.5 * cos(warpedLat * 11.0 + 1.1);

  vec3 ivoryDeck = vec3(0.87, 0.82, 0.72);
  vec3 warmAmber = vec3(0.76, 0.53, 0.33);
  vec3 slateTeal = vec3(0.19, 0.31, 0.39);
  vec3 deepNavy = vec3(0.10, 0.16, 0.23);

  vec3 cloudCol = mix(slateTeal, ivoryDeck, smoothstep(0.22, 0.78, band1));
  cloudCol = mix(cloudCol, warmAmber, smoothstep(0.45, 0.88, band2) * 0.65);
  cloudCol = mix(cloudCol, deepNavy, smoothstep(0.68, 0.96, abs(lat)));

  // Persistent Anticyclonic Great Amber Vortex in southern hemisphere
  vec3 stormCenter = normalize(vec3(0.78, -0.34, 0.52));
  vec3 relStorm = unitP - stormCenter;
  // Elliptical storm footprint
  float stormDist = length(vec3(relStorm.x * 1.1, relStorm.y * 2.3, relStorm.z * 1.1));
  float stormMask = smoothstep(0.34, 0.04, stormDist);
  float spiralSwirl = fbm4(unitP * 14.0 + vec3(sin(stormDist * 18.0 - uTime * 0.5) * 0.6));
  vec3 vortexCol = mix(vec3(0.84, 0.45, 0.24), vec3(0.96, 0.78, 0.52), spiralSwirl * 0.5 + 0.5);
  cloudCol = mix(cloudCol, vortexCol, stormMask * 0.88);

  float NdotL = dot(N, L);
  // Deep atmosphere soft terminator roll-off
  float limbDarkening = pow(max(dot(N, V), 0.0), 0.28);
  float diffuse = smoothstep(-0.22, 0.85, NdotL) * (1.0 - uEclipseShadow * 0.85);

  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
  vec3 haze = vec3(0.55, 0.76, 0.85) * fresnel * smoothstep(-0.25, 0.5, NdotL) * 0.36;

  float scan = computeScanOverlay(unitP, uScanProgress);
  vec3 finalCol = cloudCol * limbDarkening * (0.045 + diffuse * 1.18) + haze + vec3(0.90, 0.76, 0.54) * scan;
  gl_FragColor = vec4(finalCol, 1.0);
}
`;

/**
 * 9. Caelum-7 — Disrupted Crystalline Diamond-Carbon Core
 */
export const CRYSTALLINE_FRAGMENT = /* glsl */ `
${GLSL_NOISE_LIB}

uniform float uTime;
uniform vec3 uSunDir;
uniform float uScanProgress;
uniform float uEclipseShadow;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vDisplacement;

void main() {
  vec3 unitP = normalize(vLocalPos);
  // Compute flat/faceted geometric normal from derivatives for true crystal facets!
  vec3 flatNormal = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
  vec3 N = normalize(mix(normalize(vWorldNormal), flatNormal, 0.72));
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  float crystalNoise = ridgedMultifractal(unitP * 6.5);
  vec3 graphite = vec3(0.11, 0.13, 0.16);
  vec3 lonsdaleite = vec3(0.62, 0.79, 0.88);
  vec3 albedo = mix(graphite, lonsdaleite, smoothstep(0.35, 0.82, crystalNoise));

  float NdotL = max(0.0, dot(N, L)) * (1.0 - uEclipseShadow * 0.85);
  vec3 H = normalize(L + V);
  float diamondSpec = pow(max(dot(N, H), 0.0), 96.0) * 1.45 * (1.0 - uEclipseShadow);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);

  // Subtle amber-cyan internal piezo-luminescence in deep fracture seams
  float seam = smoothstep(0.24, 0.06, vDisplacement);
  vec3 internalGlow = mix(vec3(0.38, 0.78, 0.92), vec3(0.92, 0.72, 0.42), sin(uTime * 0.9 + unitP.x * 5.0) * 0.5 + 0.5) * seam * 0.28;

  float scan = computeScanOverlay(unitP, uScanProgress);
  vec3 color = albedo * (0.06 + NdotL * 1.15)
             + vec3(0.88, 0.96, 1.0) * diamondSpec
             + vec3(0.55, 0.80, 0.92) * fresnel * 0.26
             + internalGlow
             + vec3(0.75, 0.92, 0.98) * scan;

  gl_FragColor = vec4(color, 1.0);
}
`;

/**
 * 10. Relic Omega-9 Singularity Core Shader (Hidden Easter Egg)
 */
export const RELIC_CORE_FRAGMENT = /* glsl */ `
${GLSL_NOISE_LIB}

uniform float uTime;
uniform float uScanProgress;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vec3 unitP = normalize(vLocalPos);
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);

  float swirl = fbm5(unitP * 3.8 + vec3(uTime * 0.35, -uTime * 0.28, uTime * 0.18));
  float harmonicGrid = smoothstep(0.94, 0.995, abs(sin(unitP.y * 22.0 + uTime * 1.2))) +
                       smoothstep(0.95, 0.995, abs(sin(atan(unitP.z, unitP.x) * 12.0 - uTime * 0.8)));

  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.2);
  vec3 coreDark = vec3(0.03, 0.05, 0.09);
  vec3 plasmaGold = vec3(1.55, 1.18, 0.62);
  vec3 harmonicCyan = vec3(0.45, 1.12, 1.32);

  vec3 col = mix(coreDark, plasmaGold, fresnel * 0.85 + smoothstep(0.2, 0.75, swirl) * 0.45);
  col += harmonicCyan * clamp(harmonicGrid, 0.0, 1.0) * 0.55;

  float scan = computeScanOverlay(unitP, uScanProgress);
  gl_FragColor = vec4(col + vec3(1.2, 0.95, 0.55) * scan, 1.0);
}
`;

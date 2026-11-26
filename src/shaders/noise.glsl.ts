export const GLSL_NOISE_LIB = /* glsl */ `
vec4 permute(vec4 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}

vec4 taylorInvSqrt(vec4 r) {
  return 1.79284291400159 - 0.85373472095314 * r;
}

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));

  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

const mat3 OCTAVE_ROT = mat3(
   0.00,  0.80,  0.60,
  -0.80,  0.36, -0.48,
  -0.60, -0.48,  0.64
);

float fbm5(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += amp * snoise(p);
    p = OCTAVE_ROT * p * 2.03 + vec3(13.7, -7.3, 5.1);
    amp *= 0.5;
  }
  return sum;
}

float fbm4(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * snoise(p);
    p = OCTAVE_ROT * p * 2.05 + vec3(4.2, 9.1, -3.7);
    amp *= 0.5;
  }
  return sum;
}

float ridgedMultifractal(vec3 p) {
  float sum = 0.0;
  float amp = 0.55;
  float prev = 1.0;
  for (int i = 0; i < 5; i++) {
    float n = 1.0 - abs(snoise(p));
    n = n * n;
    sum += n * amp * prev;
    prev = clamp(n * 1.4, 0.2, 1.0);
    p = OCTAVE_ROT * p * 2.12 + vec3(-6.1, 11.4, 8.3);
    amp *= 0.5;
  }
  return sum;
}

void buildSphereBasis(vec3 n, out vec3 t1, out vec3 t2) {
  vec3 up = abs(n.y) < 0.94 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  t1 = normalize(cross(up, n));
  t2 = cross(n, t1);
}

float computeScanOverlay(vec3 unitPos, float scanProgress) {
  if (scanProgress <= 0.001 || scanProgress >= 0.999) return 0.0;
  float lat = unitPos.y * 0.5 + 0.5;
  float wavePos = 1.0 - scanProgress;
  float dist = abs(lat - wavePos);
  float band = smoothstep(0.11, 0.0, dist);
  float latGrid = smoothstep(0.94, 1.0, abs(sin(unitPos.y * 28.0)));
  float lonAngle = atan(unitPos.z, unitPos.x);
  float lonGrid = smoothstep(0.95, 1.0, abs(sin(lonAngle * 14.0)));
  float frontLine = smoothstep(0.014, 0.0, dist);
  float fade = sin(scanProgress * 3.14159265);
  return (frontLine * 0.95 + band * (latGrid + lonGrid) * 0.45) * fade;
}
`;

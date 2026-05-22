#include "./prng.glsl"

// Value noise — smooth interpolation between hashed cell corners.
float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i + vec2(0.0, 0.0));
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Gradient (Perlin-style) noise — smoother than value noise.
float gradNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 g00 = hash22(i + vec2(0.0, 0.0)) * 2.0 - 1.0;
  vec2 g10 = hash22(i + vec2(1.0, 0.0)) * 2.0 - 1.0;
  vec2 g01 = hash22(i + vec2(0.0, 1.0)) * 2.0 - 1.0;
  vec2 g11 = hash22(i + vec2(1.0, 1.0)) * 2.0 - 1.0;
  float n00 = dot(g00, f - vec2(0.0, 0.0));
  float n10 = dot(g10, f - vec2(1.0, 0.0));
  float n01 = dot(g01, f - vec2(0.0, 1.0));
  float n11 = dot(g11, f - vec2(1.0, 1.0));
  return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y) * 0.5 + 0.5;
}

// Fractional brownian motion: layered noise octaves.
float fbm(vec2 p, int octaves, float lac, float gain) {
  float a = 0.5;
  float sum = 0.0;
  float norm = 0.0;
  for (int i = 0; i < 16; i++) {
    if (i >= octaves) break;
    sum += a * gradNoise(p);
    norm += a;
    p *= lac;
    a *= gain;
  }
  return sum / max(norm, 1e-6);
}

float fbm4(vec2 p) {
  return fbm(p, 4, 2.0, 0.5);
}

float fbm6(vec2 p) {
  return fbm(p, 6, 2.0, 0.5);
}

// Worley (cellular) noise — distance to closest feature point.
// Returns (F1, F2) where F1 is closest distance, F2 second closest.
vec2 worley(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float f1 = 1.0;
  float f2 = 1.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 cell = vec2(float(x), float(y));
      vec2 jitter = hash22(i + cell);
      vec2 d = cell + jitter - f;
      float dist = dot(d, d);
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
      } else if (dist < f2) {
        f2 = dist;
      }
    }
  }
  return vec2(sqrt(f1), sqrt(f2));
}

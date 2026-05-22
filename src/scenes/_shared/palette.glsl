// Cosine-based color palettes by Inigo Quilez. Cheap and flexible.
// palette(t, a, b, c, d) returns vec3 color, t ∈ [0,1] typically.
vec3 palette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
  return a + b * cos(6.28318 * (c * t + d));
}

vec3 paletteWarm(float t) {
  return palette(t,
    vec3(0.5, 0.5, 0.5),
    vec3(0.5, 0.5, 0.5),
    vec3(1.0, 1.0, 1.0),
    vec3(0.00, 0.10, 0.20));
}

vec3 paletteCool(float t) {
  return palette(t,
    vec3(0.5, 0.5, 0.5),
    vec3(0.5, 0.5, 0.5),
    vec3(1.0, 1.0, 1.0),
    vec3(0.50, 0.20, 0.25));
}

vec3 paletteNebula(float t) {
  return palette(t,
    vec3(0.30, 0.20, 0.45),
    vec3(0.50, 0.40, 0.50),
    vec3(1.00, 1.00, 1.00),
    vec3(0.00, 0.20, 0.60));
}

vec3 paletteOrganic(float t) {
  return palette(t,
    vec3(0.50, 0.40, 0.30),
    vec3(0.40, 0.40, 0.30),
    vec3(1.00, 0.80, 0.50),
    vec3(0.20, 0.40, 0.10));
}

// HSV → RGB conversion.
vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0/3.0, 1.0/3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

// ACES tonemapping (filmic curve). Input/output linear RGB.
vec3 acesTonemap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

// linear → sRGB encode (gamma 2.2 approximation).
vec3 linearToSRGB(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
}

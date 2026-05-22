#include "../_shared/noise.glsl"
#include "../_shared/palette.glsl"
#include "../_shared/camera.glsl"

// Nebulous cosmos: layered fbm clouds, scatter of stars, a bright core.

vec3 stars(vec2 p, float density, vec2 seedJitter) {
  vec2 grid = floor(p * 60.0) + seedJitter;
  float h = hash21(grid);
  vec3 col = vec3(0.0);
  if (h < density) {
    vec2 cellOrigin = grid;
    vec2 starPos = hash22(cellOrigin) * 0.7 + 0.15;
    vec2 inCell = fract(p * 60.0);
    float d = length(inCell - starPos);
    float brightness = pow(max(0.0, 1.0 - d * 18.0), 4.0);
    // Twinkle: per-star color and pulse.
    vec3 sc = mix(vec3(1.0, 0.85, 0.7), vec3(0.7, 0.85, 1.0), hash21(grid + vec2(7.0)));
    float pulse = 0.85 + 0.15 * sin(uTime * 2.0 + hash21(grid) * 6.28);
    col += sc * brightness * pulse;
  }
  return col;
}

void main() {
  vec2 world = fragWorld(gl_FragCoord.xy);
  vec2 p = (world - 0.5) * 2.0; // center-based [-1,1]

  // Slow drift driven by seed for variety.
  float sDrift = u32ToFloat(hashCombine(uSeed.x, 7u));
  vec2 drift = vec2(cos(sDrift * 6.28), sin(sDrift * 6.28)) * 0.01 * uTime;

  // Deep nebula (low-frequency fbm).
  float n1 = fbm(p * 1.2 + drift * 0.3, 6, 2.0, 0.55);
  // Mid-frequency wisps.
  float n2 = fbm(p * 3.5 + drift, 5, 2.1, 0.5);
  // High-frequency filaments.
  float n3 = fbm(p * 11.0 - drift * 0.6, 4, 2.0, 0.5);

  float core = exp(-length(p) * 1.6);

  float density = pow(n1 * 0.6 + n2 * 0.3 + n3 * 0.1, 1.7) + core * 0.5;
  density = clamp(density, 0.0, 1.5);

  float hueBase = u32ToFloat(hashCombine(uSeed.y, 9u));
  float secondaryHue = hueBase + 0.4;
  vec3 nebulaA = paletteNebula(hueBase + n1 * 0.3);
  vec3 nebulaB = paletteNebula(secondaryHue + n2 * 0.5);
  vec3 nebula = mix(nebulaA, nebulaB, smoothstep(0.2, 0.7, n2));
  nebula *= density;

  // Bright supernova core, only when seed says so (~50%).
  float hasCore = step(0.5, u32ToFloat(hashCombine(uSeed.x, 11u)));
  vec3 coreGlow = vec3(0.0);
  if (hasCore > 0.5) {
    float cd = length(p);
    float halo = exp(-cd * 6.0) * 1.5;
    vec3 coreCol = mix(vec3(1.0, 0.95, 0.85), vec3(0.6, 0.8, 1.0), hueBase);
    coreGlow = coreCol * halo;
  }

  vec3 col = nebula + coreGlow;

  // Two layers of stars at different jitter offsets.
  vec3 starsCol = stars(world * 1.0 + drift * 0.1, 0.04, vec2(0.0));
  starsCol += stars(world * 1.6 + drift * 0.2, 0.03, vec2(13.0)) * 0.8;
  col += starsCol;

  // Subtle dust grain.
  float grain = (hashCoord(uSeed, world * 2048.0) - 0.5) * 0.04;
  col += grain;

  col = acesTonemap(col);
  col = linearToSRGB(col);
  fragColor = vec4(col, 1.0);
}

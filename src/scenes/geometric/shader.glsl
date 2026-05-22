#include "../_shared/noise.glsl"
#include "../_shared/sdf.glsl"
#include "../_shared/palette.glsl"
#include "../_shared/camera.glsl"

// Polar grid of concentric procedural rosettes. Different seeds produce
// different stroke densities, petal counts, color regimes, and rotations.

float ringStroke(vec2 p, float r, float w) {
  return abs(length(p) - r) - w;
}

float petals(vec2 p, int n, float r, float thin) {
  return sdStar(p, r, n, thin);
}

void main() {
  vec2 world = fragWorld(gl_FragCoord.xy);
  // Recenter to (-0.5, 0.5) coords for symmetric polar math.
  vec2 p = world - vec2(0.5);

  // Per-seed parameter selection.
  float r0 = u32ToFloat(hashCombine(uSeed.x, 1u));
  float r1 = u32ToFloat(hashCombine(uSeed.x, 2u));
  float r2 = u32ToFloat(hashCombine(uSeed.y, 3u));
  int petalCount = 3 + int(floor(r0 * 9.0));        // 3..11
  float thinness = mix(2.5, 6.0, r1);
  float baseHue = r2;

  // Layered geometric strokes — three rings + petal star + cell scaffold.
  float d = 1e9;
  for (int i = 1; i <= 4; i++) {
    float fi = float(i);
    float ringR = 0.04 * fi + 0.04;
    float ringW = mix(0.0015, 0.004, r0);
    d = min(d, abs(ringStroke(p, ringR, ringW)));
  }
  float starD = petals(p * 2.0, petalCount, 0.18, thinness);
  d = min(d, abs(starD) * 0.5);

  // Hex-style cell scaffold via worley noise (sparse).
  vec2 w = worley(world * 18.0);
  float cellEdge = (w.y - w.x) * 0.5;
  cellEdge = smoothstep(0.0, 0.02, cellEdge);

  // Color: cosine palette modulated by radial position and seed hue.
  float t = baseHue + length(p) * 1.5 + sin(uTime * 0.15) * 0.05;
  vec3 col = paletteCool(t);
  // Bright ring/star strokes.
  float stroke = smoothstep(0.005, 0.0, d);
  vec3 strokeCol = mix(col, vec3(0.95, 0.95, 1.0), 0.6);
  col = mix(col * 0.18, strokeCol, stroke);
  // Cell edges as subtle scaffolding.
  col = mix(col, col + vec3(0.10, 0.12, 0.15), 0.4 * (1.0 - cellEdge));

  // Vignette and slight noise grain.
  float vign = smoothstep(0.9, 0.2, length(p));
  col *= mix(0.4, 1.05, vign);
  float grain = (hashCoord(uSeed, world * 1024.0) - 0.5) * 0.04;
  col += grain;

  col = acesTonemap(col);
  col = linearToSRGB(col);
  fragColor = vec4(col, 1.0);
}

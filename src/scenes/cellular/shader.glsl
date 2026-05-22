#include "../_shared/noise.glsl"
#include "../_shared/palette.glsl"
#include "../_shared/camera.glsl"

// Microscope view: clustered cells with nuclei, organelles, and a glowing
// extracellular matrix.

void main() {
  vec2 world = fragWorld(gl_FragCoord.xy);
  vec2 p = world;

  // Cell density driven by worley noise at chosen frequency.
  float density = 12.0 + u32ToFloat(hashCombine(uSeed.x, 5u)) * 12.0;
  vec2 w = worley(p * density);
  float wCell = w.x;
  float wEdge = w.y - w.x;

  // Membrane shading: bright at center fading to edge.
  float bodyT = smoothstep(0.0, 0.55, 1.0 - wCell);
  // Sharp membrane on edge.
  float membrane = 1.0 - smoothstep(0.005, 0.05, wEdge);

  // Nucleus: small dark spot near each cell center, jittered.
  vec2 cellCenter = floor(p * density) + 0.5;
  vec2 jitter = hash22(cellCenter) - 0.5;
  vec2 cellRelative = fract(p * density) - 0.5 - jitter * 0.4;
  float nucleus = 1.0 - smoothstep(0.10, 0.18, length(cellRelative));

  // Organelles: small noise lumps inside the body.
  float organelles = fbm(p * density * 5.5, 4, 2.1, 0.55);
  organelles = smoothstep(0.55, 0.85, organelles) * bodyT;

  // Color: organic palette modulated by per-cell hash for tonal variety.
  float cellHue = hash21(cellCenter + 0.123);
  float baseHue = u32ToFloat(hashCombine(uSeed.y, 17u));
  vec3 bodyCol = paletteOrganic(baseHue + cellHue * 0.25);
  vec3 nucleusCol = bodyCol * 0.35 + vec3(0.05, 0.02, 0.06);
  vec3 membraneCol = mix(bodyCol, vec3(1.0, 0.95, 0.85), 0.65);
  vec3 organelleCol = bodyCol * 1.6 + vec3(0.05, 0.10, 0.08);

  // Extracellular matrix: low-amplitude fbm in the gap.
  float extra = fbm(p * 8.0, 4, 2.0, 0.5);
  vec3 matrixCol = vec3(0.06, 0.07, 0.08) + paletteOrganic(baseHue + 0.5) * 0.05 * extra;

  // Compose.
  vec3 col = matrixCol;
  col = mix(col, bodyCol * (0.3 + 0.7 * bodyT), bodyT);
  col = mix(col, organelleCol, organelles * 0.5);
  col = mix(col, nucleusCol, nucleus * 0.85 * bodyT);
  col = mix(col, membraneCol, membrane * 0.7);

  // Soft glow on cell centers.
  float glow = pow(bodyT, 6.0);
  col += bodyCol * glow * 0.25;

  // Subtle pulsing animation.
  col *= 0.92 + 0.08 * sin(uTime * 0.6 + hash21(cellCenter) * 6.28);

  // Vignette.
  float vign = smoothstep(1.2, 0.3, length(world - 0.5) * 2.0);
  col *= mix(0.4, 1.05, vign);

  col = acesTonemap(col);
  col = linearToSRGB(col);
  fragColor = vec4(col, 1.0);
}

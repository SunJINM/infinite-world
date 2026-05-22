import type { CompiledShader, GPUBackend } from './backend/gpu-backend';
import { wrapTransitionShader } from './shader-loader';

export type TransitionKind = 'dissolve' | 'vortex' | 'tear';

/**
 * Picks the transition shader to use between two scenes, given their declared
 * preferences. Intersection of `from.preferredTransitions` and
 * `to.preferredTransitions` taking the first; falls back to dissolve.
 */
export function pickTransitionKind(
  fromPrefs: ReadonlyArray<TransitionKind> | undefined,
  toPrefs: ReadonlyArray<TransitionKind> | undefined,
): TransitionKind {
  if (!fromPrefs || !toPrefs) return 'dissolve';
  for (const k of fromPrefs) {
    if (toPrefs.includes(k)) return k;
  }
  return 'dissolve';
}

const DISSOLVE_SRC = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 uv = vUV;
  vec3 a = texture(uFromTex, uv).rgb;
  vec3 b = texture(uToTex, uv).rgb;
  // Radial dissolve mask focused on uFocus.
  float r = length(uv - uFocus);
  float n = hash(floor(uv * 600.0) / 600.0);
  float mask = smoothstep(uProgress - 0.15, uProgress + 0.15, r + (n - 0.5) * 0.15);
  // Direction in: at progress=0 we see all-from, at 1 all-to.
  vec3 col = uDirection > 0.5 ? mix(b, a, mask) : mix(a, b, mask);
  fragColor = vec4(col, 1.0);
}
`;

const VORTEX_SRC = `
void main() {
  vec2 uv = vUV - uFocus;
  float ang = atan(uv.y, uv.x);
  float r = length(uv);
  float twist = uProgress * 3.14159 * 1.5;
  // Sample the outgoing layer with progressive zoom-in + twist.
  float zoomA = 1.0 + uProgress * 6.0;
  vec2 uvA = uFocus + vec2(cos(ang + twist), sin(ang + twist)) * r / zoomA;
  // Sample the incoming layer with reverse zoom-in.
  float zoomB = mix(0.2, 1.0, uProgress);
  vec2 uvB = uFocus + (vUV - uFocus) / zoomB;
  vec3 a = texture(uFromTex, clamp(uvA, 0.0, 1.0)).rgb;
  vec3 b = texture(uToTex, clamp(uvB, 0.0, 1.0)).rgb;
  float t = smoothstep(0.35, 0.85, uProgress);
  vec3 col = uDirection > 0.5 ? mix(b, a, t) : mix(a, b, t);
  fragColor = vec4(col, 1.0);
}
`;

const TEAR_SRC = `
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
  float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
  float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
void main() {
  vec2 uv = vUV;
  float n = noise(uv * 12.0);
  float crack = abs(uv.y - 0.5 + (n - 0.5) * 0.4);
  float open = uProgress;
  float mask = smoothstep(open * 0.5, open * 0.5 + 0.05, crack);
  vec3 a = texture(uFromTex, uv).rgb;
  vec3 b = texture(uToTex, uv).rgb;
  vec3 col = uDirection > 0.5 ? mix(b, a, mask) : mix(a, b, mask);
  // Dark seam at the tear edge for drama.
  float seam = 1.0 - smoothstep(0.0, 0.02, abs(crack - open * 0.5));
  col *= 1.0 - 0.6 * seam;
  fragColor = vec4(col, 1.0);
}
`;

export type TransitionShaders = Record<TransitionKind, CompiledShader>;

export function compileTransitionShaders(backend: GPUBackend): TransitionShaders {
  return {
    dissolve: backend.compile('transition:dissolve', wrapTransitionShader(DISSOLVE_SRC)),
    vortex: backend.compile('transition:vortex', wrapTransitionShader(VORTEX_SRC)),
    tear: backend.compile('transition:tear', wrapTransitionShader(TEAR_SRC)),
  };
}

/**
 * Smoothstep-eased progress for a transition. Total duration is in seconds.
 * Returns 1.0 once finished; caller is responsible for finalizing the layer
 * stack push/pop after that.
 */
export function transitionProgress(elapsedMs: number, durationMs: number): number {
  const t = Math.min(1, Math.max(0, elapsedMs / durationMs));
  return t * t * (3 - 2 * t);
}

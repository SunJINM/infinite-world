/**
 * Wraps a scene's `shader.glsl` body with the standard engine preamble:
 *   - in / out declarations
 *   - injected uniforms (camera, viewport, time, seed, transition progress)
 *
 * The vite-plugin-glsl resolves `#include` directives at build time, so the
 * shader source passed in here is already a single string with chunks inlined.
 */

const STANDARD_PREAMBLE = `
in vec2 vUV;
out vec4 fragColor;

uniform vec3 uCamera;
uniform vec2 uViewport;
uniform vec2 uMouse;
uniform float uTime;
uniform uvec2 uSeed;
uniform float uTransition;
`;

export function wrapSceneShader(source: string): string {
  // If the shader explicitly declares its own #version, respect it; we still
  // inject the preamble after the directive.
  const lines = source.split('\n');
  let versionLine: string | null = null;
  if (lines.length > 0 && lines[0]!.trimStart().startsWith('#version')) {
    versionLine = lines.shift()!;
  }
  const body = lines.join('\n');
  const header =
    (versionLine ?? '#version 300 es') +
    '\nprecision highp float;\nprecision highp int;\n' +
    STANDARD_PREAMBLE;
  return header + body;
}

const TRANSITION_PREAMBLE = `
in vec2 vUV;
out vec4 fragColor;

uniform sampler2D uFromTex;
uniform sampler2D uToTex;
uniform float uProgress;
uniform vec2 uViewport;
uniform vec2 uFocus;
uniform float uDirection;
`;

export function wrapTransitionShader(source: string): string {
  return (
    '#version 300 es\n' +
    'precision highp float;\nprecision highp int;\n' +
    TRANSITION_PREAMBLE +
    source
  );
}

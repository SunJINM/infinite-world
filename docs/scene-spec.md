# Scene Author Guide

A scene is a deterministic procedural world rendered by a single fragment
shader. The engine handles the camera, transitions, and lifecycle. You handle
the visuals.

## Anatomy of a scene

```
src/scenes/<scene-id>/
├── meta.ts        # SceneModule export
├── shader.glsl    # Fragment shader
└── README.md      # Visual intent + per-seed parameters
```

## The `SceneModule` contract

```ts
import { defineScene } from '../types';
import shaderSource from './shader.glsl';

export default defineScene({
  id: 'my-scene',                       // unique, lowercase, kebab-case
  name: 'My Scene',                     // human-readable label
  complexityClass: 'light' | 'medium' | 'heavy',
  preferredTransitions: ['dissolve', 'vortex'],  // optional
  shaderSource,
});
```

Then append it to `SCENE_TABLE` in `src/scenes/index.ts`.

## Injected uniforms (do not redeclare)

```glsl
uniform vec3 uCamera;      // (worldX, worldY, zoom)
uniform vec2 uViewport;    // pixel width, height
uniform vec2 uMouse;       // reserved
uniform float uTime;       // seconds since start
uniform uvec2 uSeed;       // 64-bit seed for this layer
uniform float uTransition; // 0..1; usually 1 in steady state

in vec2 vUV;
out vec4 fragColor;
```

## Helpers via `#include`

```glsl
#include "../_shared/prng.glsl"     // hashCombine, hashIVec2, hashCoord, u32ToFloat
#include "../_shared/noise.glsl"    // valueNoise, gradNoise, fbm, worley
#include "../_shared/sdf.glsl"      // sdCircle, sdBox, sdSegment, sdStar, opUnion ...
#include "../_shared/palette.glsl"  // palette, paletteNebula, paletteOrganic, acesTonemap ...
#include "../_shared/camera.glsl"   // fragWorld, fragViewUV, aspect
```

## Determinism

A scene **must** produce identical pixels for the same `(uSeed, uCamera)` —
URL sharing depends on this. Avoid `Math.random` analogues (Perlin noise from
literal seed offsets is fine because it depends only on position).

If your scene has time-varying motion (most do), make sure `uTime == 0`
produces a static snapshot, since visual regression tests sample at fixed
times.

## Per-seed variation

Use `hashCombine(uSeed.x, <const>)` and `u32ToFloat(...)` to derive per-seed
parameters. Document each derived parameter in your scene's README.

```glsl
float petalCount = floor(u32ToFloat(hashCombine(uSeed.x, 1u)) * 10.0) + 3.0;
```

## Color pipeline

The engine renders to an sRGB framebuffer but does not gamma-correct for you.
End your shader with:

```glsl
col = acesTonemap(col);
col = linearToSRGB(col);
fragColor = vec4(col, 1.0);
```

This keeps tonal range consistent across scenes and prevents blown-out
highlights.

## Complexity class

| Class | Budget per frame | Typical content |
|---|---|---|
| light | < 4 ms GPU | Simple SDF compositions, basic palettes |
| medium | < 8 ms GPU | Multi-octave fbm, worley, animated patterns |
| heavy | < 14 ms GPU | Raymarching, multiple fbm passes, complex post-fx |

The engine's adaptive resolution will degrade pixel scale if you exceed your
budget — but try not to rely on it.

## Transitions

Declare your preferred `preferredTransitions` for inbound/outbound layer
changes. The engine intersects the from-scene's prefs with the to-scene's
prefs and picks the first match, defaulting to `dissolve`.

Available: `dissolve`, `vortex`, `tear`.

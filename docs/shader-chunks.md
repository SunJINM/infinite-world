# Shared GLSL Chunks

All chunks live in `src/scenes/_shared/`. Include them in your scene shader
with relative paths.

## `prng.glsl`

Deterministic hashing primitives. Output is identical across browsers and
machines because we restrict ourselves to integer mul, xor, and shift on
unsigned ints.

```glsl
uint pcgHash(uint x);
uint hashCombine(uint a, uint b);
float u32ToFloat(uint x);                 // map to [0, 1)
float hashIVec2(uvec2 seed, ivec2 cell);  // seed-aware grid hash
float hashCoord(uvec2 seed, vec2 p);      // seed-aware continuous hash

vec2 hash22(vec2 p);                       // stateless 2D->2D
float hash21(vec2 p);                      // stateless 2D->1D
```

Use the seed-aware variants when you want different seeds to produce
different results. The stateless variants are fine for visual noise that
should look the same regardless of seed.

## `noise.glsl`

Includes `prng.glsl`.

```glsl
float valueNoise(vec2 p);
float gradNoise(vec2 p);            // Perlin-style; output in [0, 1]
float fbm(vec2 p, int octaves, float lac, float gain);
float fbm4(vec2 p);                 // shortcut: 4 octaves, std settings
float fbm6(vec2 p);                 // shortcut: 6 octaves
vec2 worley(vec2 p);                // .x = nearest, .y = second-nearest
```

## `sdf.glsl`

Signed distance fields, all returning negative inside / positive outside.

```glsl
float sdCircle(vec2 p, float r);
float sdBox(vec2 p, vec2 b);
float sdSegment(vec2 p, vec2 a, vec2 b);
float sdStar(vec2 p, float r, int n, float m);

float opUnion(float a, float b);
float opSubtract(float a, float b);
float opIntersect(float a, float b);
float opSmoothUnion(float a, float b, float k);
```

## `palette.glsl`

```glsl
vec3 palette(float t, vec3 a, vec3 b, vec3 c, vec3 d);  // generic cosine palette
vec3 paletteWarm(float t);
vec3 paletteCool(float t);
vec3 paletteNebula(float t);
vec3 paletteOrganic(float t);
vec3 hsv2rgb(vec3 c);

vec3 acesTonemap(vec3 x);     // filmic tonemap
vec3 linearToSRGB(vec3 c);    // gamma 2.2 encode
```

## `camera.glsl`

```glsl
vec2 fragWorld(vec2 fragCoord);   // pixel -> world space [0,1]^2
vec2 fragViewUV(vec2 fragCoord);  // pixel -> normalized viewport UV
float aspect();
```

## `raymarch.glsl`

Reserved for scenes that want 2D raymarching. Most scenes won't need this.
Define `SCENE_SDF(p)` as a macro before including, then call `rayMarch2D`.

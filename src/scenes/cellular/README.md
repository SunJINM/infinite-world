# Scene: Cellular

A view through a microscope — clustered cells with nuclei, organelles, and
an extracellular matrix.

## Visual Intent

Organic, slightly pulsing, biological. The cells should feel alive but
not active. Per-cell color jitter creates a tissue-like texture rather than
uniform monotony.

## Per-seed parameters

| Param | Derivation | Effect |
|---|---|---|
| `density` | `hash(uSeed.x, 5)` | Cell count (12 .. 24 per unit world) |
| `baseHue` | `hash(uSeed.y, 17)` | Tissue palette (warm/cool/jaundiced) |

Per-cell hue is derived locally per cell-center hash for variety within a
single seed.

## Complexity

`medium`. Worley + 2 fbm passes + per-pixel cell math. ~1080p@60fps on iGPU.

## Transitions

Prefers `dissolve` (clean cell-to-cell handoff) or `vortex` for dramatic
entry into another world.

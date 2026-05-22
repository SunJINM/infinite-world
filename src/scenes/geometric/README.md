# Scene: Geometric

Abstract concentric rosettes — rings, petals, and a hex-style cellular scaffold.

## Visual Intent

The "anchor" scene of the project: clean, calm, geometric. Used as a sanity
baseline for the engine — if this scene doesn't render correctly, nothing
will. Its visual cadence per-seed comes from petal count (3–11), stroke
weight, and palette phase.

## Per-seed parameters

| Param | Derivation | Range |
|---|---|---|
| `petalCount` | `hash(uSeed.x, 1)` | 3 .. 11 |
| `thinness` | `hash(uSeed.x, 2)` | 2.5 .. 6.0 |
| `baseHue` | `hash(uSeed.y, 3)` | 0 .. 1 (palette phase) |

## Complexity

`light`. Single fullscreen pass, ~50 ALU ops + worley + 4 ring tests. Should
run at 4K@60fps on integrated GPUs.

## Transitions

Prefers `dissolve` (clean, calm) or `tear`. Avoids `vortex` (too dramatic for
this scene's restraint).

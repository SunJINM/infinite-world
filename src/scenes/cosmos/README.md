# Scene: Cosmos

Deep-space nebula with a procedural supernova core and layered star fields.

## Visual Intent

The "wow moment" benchmark scene. Should feel vast, slow, and luminous — not
cluttered. Three layers of fbm provide depth (deep nebula → wisps → filaments),
a star field adds scale, and a procedural supernova core (present ~50% of
seeds) gives each instance an anchor.

## Per-seed parameters

| Param | Derivation | Effect |
|---|---|---|
| `sDrift` | `hash(uSeed.x, 7)` | Direction of slow temporal drift |
| `hueBase` | `hash(uSeed.y, 9)` | Primary palette phase |
| `hasCore` | `hash(uSeed.x, 11) > 0.5` | Whether a bright core is present |

## Complexity

`medium`. 3 fbm passes + 2 star-grid passes. ~1080p@60fps on iGPU.

## Transitions

Prefers `vortex` (cosmic spiral) or `dissolve`. The vortex feels like falling
into a star.

# Architecture (short version)

For the full design rationale and history, see
[`superpowers/specs/2026-05-22-infinite-world-design.md`](superpowers/specs/2026-05-22-infinite-world-design.md).

## Module layers

```
┌────────────────────────────┐
│  UI (Preact, HUD root)     │
└────────────┬───────────────┘
             │ subscribe
┌────────────▼───────────────┐
│  Application Core          │
│  ├ Input                   │
│  ├ ViewStateStore          │
│  └ URL Codec               │
└────────────┬───────────────┘
             │ commands
┌────────────▼───────────────┐
│  Renderer                  │
│  ├ Engine (main loop)      │
│  ├ Transition manager      │
│  └ GPU backend (WebGL2)    │
└────────────┬───────────────┘
             │
        ┌────▼─────┐
        │ <canvas> │
        └──────────┘
```

The HUD's Preact reconciler never enters the 60fps path — it only renders on
user-visible state changes (scene id, zoom, depth), driven by the store's
subscription.

## Data flow per frame

1. `requestAnimationFrame` → `Engine.frame`
2. `InputController.flush()` returns accumulated deltas
3. ViewState is updated (pan / zoom / threshold detection)
4. URL is updated (throttled to ~4 Hz)
5. Renderer compiles the scene's shader on first use, caches it
6. Engine binds the shader, sets uniforms, draws a fullscreen triangle
7. During transitions the engine renders both scenes into FBOs and composes
   them with a transition shader

## View state model

```ts
type ViewState = {
  path: PathFrame[];     // ancestor layers, each with a zoomOutUV
  current: CurrentFrame; // top of stack
  transform: { x, y, zoom };
  transition: TransitionState | null;
};
```

Each `PathFrame` records `zoomOutUV` — the UV point in *that* layer where
the user zoomed deeper. On pop, we restore to that point.

Child seed derivation:

```
childSeed = hash(parentSeed, quantize(zoomOutUV))
sceneId   = SCENE_TABLE[hash(childSeed) % length]  (default resolver)
```

## URL encoding

A compact binary format: `v1.<base64url>`, where the bytes are
`[version, pathLen, ...PathFrame[13B each], currentScene(1B), currentSeed(8B),
transformX(4B), transformY(4B), transformZoom(4B)]`. Depth is capped at 32.

## Adding a new scene

See [scene-spec.md](scene-spec.md).

# Infinite World

An infinitely zoomable procedurally-generated universe browser. Drag to pan,
scroll to zoom. When you zoom in far enough, you punch through into a brand
new world — a star field, cells under a microscope, a geometric rosette, and
more. Zoom back out to return. Every coordinate is deterministic and the
view URL is fully shareable.

## Quick start

```bash
npm install
npm run dev
```

Open <http://localhost:5173> and start exploring. Pass `?perf` in the URL to
toggle the perf overlay in production.

## Controls

| Action | Input |
|---|---|
| Pan | Drag with the left mouse button |
| Zoom | Scroll wheel (or `+` / `-`) |
| Pan via keyboard | Arrow keys |
| Exit current layer | `Esc` (or the "Exit layer" HUD button) |
| Share current view | "Share" HUD button |

## How it works

Each layer is a deterministic procedural world rendered by a single fragment
shader. The "infinite zoom" is a stacked model: when you zoom past a
threshold, the current layer is pushed onto a stack and a new deeper layer is
generated, whose seed is derived from the precise UV point you zoomed into.
Zoom back out below the lower threshold and the stack pops, restoring the
parent layer exactly where you left it.

The full design is in
[`docs/superpowers/specs/2026-05-22-infinite-world-design.md`](docs/superpowers/specs/2026-05-22-infinite-world-design.md).

## Project structure

```
src/
├── core/           # PRNG, hash, view-state, URL codec, input
├── renderer/       # WebGL2 backend, main loop, transitions
├── scenes/         # Per-scene shader modules + shared GLSL chunks
│   ├── _shared/    # noise / sdf / palette / camera / prng / raymarch
│   ├── geometric/  # one scene per directory
│   ├── cosmos/
│   └── cellular/
└── ui/             # Preact HUD, share dialog, perf panel
```

## Contributing a scene

Adding a new scene takes three files in a new directory under `src/scenes/`:

1. `shader.glsl` — the fragment shader (entry point: `void main()`, output:
   `fragColor`). Common helpers are available via
   `#include "../_shared/<chunk>.glsl"`.
2. `meta.ts` — exports a `SceneModule` via `defineScene({...})`.
3. `README.md` — visual intent, per-seed parameters, complexity class.

Then register the scene in [`src/scenes/index.ts`](src/scenes/index.ts) by
appending it to `SCENE_TABLE`. **Append only** — reordering or removing a
scene would invalidate previously-shared URLs.

See [`docs/scene-spec.md`](docs/scene-spec.md) for the full author guide and
[`docs/shader-chunks.md`](docs/shader-chunks.md) for the shared chunk API.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | Type check + production build |
| `npm run preview` | Serve the production build locally |
| `npm run test` | Run unit tests once |
| `npm run test:watch` | Watch-mode unit tests |
| `npm run typecheck` | Type check without emit |
| `npm run lint` | ESLint over TS/TSX |
| `npm run format` | Prettier across the source tree |

## Browser support

WebGL2 is required. The project targets the most recent two versions of
Chrome, Edge, Firefox, and Safari on desktop. Mobile is not a goal for v1.

## License

[MIT](LICENSE).

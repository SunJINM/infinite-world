# Contributing

Thanks for your interest in Infinite World. Contributions of new scenes,
engine improvements, and documentation are all welcome.

## Development setup

Prerequisites: Node 20+.

```bash
git clone https://github.com/SunJINM/infinite-world.git
cd infinite-world
npm install
npm run dev
```

## Adding a scene

The most welcome contribution. See [scene-spec.md](scene-spec.md) for the
full author guide. Short version:

1. Create `src/scenes/<your-id>/` with `meta.ts`, `shader.glsl`, `README.md`.
2. Use `defineScene({...})` in `meta.ts`. Set a sensible `complexityClass`.
3. Register in `src/scenes/index.ts` by **appending** to `SCENE_TABLE` (do
   not reorder — that breaks previously-shared URLs).
4. Add a screenshot or short clip to your README if possible.
5. Run `npm run typecheck` and `npm run test` before opening the PR.

## Engine changes

Engine PRs should include:

- A short description of the problem and the chosen solution.
- Unit tests for new deterministic logic (PRNG, hash, codec, view-state).
- Bench numbers if the change touches the render path.

## Code style

- TypeScript strict mode. No `any` without an `eslint-disable` line + reason.
- Prettier + ESLint config is enforced. `npm run format` before pushing.
- Comments explain *why*, not *what*. Don't restate what the code does.

## Commit & PR conventions

- Short imperative subject lines (≤72 chars).
- Reference issues with `#NN` where relevant.
- One logical change per PR. Multi-scene additions are fine if they share
  a common theme or shader chunk.

## Reporting bugs

Open a GitHub issue with:

- The URL hash of the view where the bug occurred (so we can reproduce).
- Browser + version + GPU (about://gpu in Chrome, similar elsewhere).
- A screenshot or video if visual.

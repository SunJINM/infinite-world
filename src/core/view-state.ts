import type { SeedPair } from './seed';
import { hashSeedUV } from './hash';

export type SceneId = string;

export type PathFrame = {
  readonly sceneId: SceneId;
  readonly seed: SeedPair;
  /** UV in [0,1] within this layer where the user zoomed deeper. */
  readonly zoomOutUV: readonly [number, number];
};

export type CurrentFrame = {
  readonly sceneId: SceneId;
  readonly seed: SeedPair;
};

export type Transform = {
  /** View center in current-layer world coordinates, conceptually in [0, 1]. */
  x: number;
  y: number;
  /** 1.0 = whole layer fills viewport. > 1 zoomed in, < 1 zoomed out. */
  zoom: number;
};

export type TransitionState = {
  direction: 'in' | 'out';
  /** 0..1, normalized progress through the transition. */
  progress: number;
  fromSceneId: SceneId;
  fromSeed: SeedPair;
  toSceneId: SceneId;
  toSeed: SeedPair;
  /** performance.now() at start. */
  startedAt: number;
};

export type ViewState = {
  path: ReadonlyArray<PathFrame>;
  current: CurrentFrame;
  transform: Transform;
  transition: TransitionState | null;
};

export const ZOOM_MIN = 0.0625;
export const ZOOM_MAX = 64;
export const ZOOM_PUSH = 48; // threshold to trigger push
export const ZOOM_POP = 0.083; // threshold to trigger pop (when path non-empty)

/**
 * Choose the scene for the next deeper layer given the parent's seed and
 * UV entry point. Default: hash modulo scene table; scenes may override via
 * their meta. Caller passes the resolver.
 */
export type ChildSceneResolver = (parentSeed: SeedPair, childSeed: SeedPair) => SceneId;

export function makeInitialView(rootSeed: SeedPair, rootSceneId: SceneId): ViewState {
  return {
    path: [],
    current: { sceneId: rootSceneId, seed: rootSeed },
    transform: { x: 0.5, y: 0.5, zoom: 1.0 },
    transition: null,
  };
}

export function pushLayer(
  view: ViewState,
  entryUV: readonly [number, number],
  resolveChild: ChildSceneResolver,
): ViewState {
  const childSeed = hashSeedUV(view.current.seed, entryUV);
  const childSceneId = resolveChild(view.current.seed, childSeed);
  const newPathFrame: PathFrame = {
    sceneId: view.current.sceneId,
    seed: view.current.seed,
    zoomOutUV: [entryUV[0], entryUV[1]],
  };
  return {
    path: [...view.path, newPathFrame],
    current: { sceneId: childSceneId, seed: childSeed },
    transform: { x: 0.5, y: 0.5, zoom: 1.0 },
    transition: null,
  };
}

export function popLayer(view: ViewState): ViewState {
  if (view.path.length === 0) return view;
  const lastIndex = view.path.length - 1;
  const popped = view.path[lastIndex]!;
  return {
    path: view.path.slice(0, lastIndex),
    current: { sceneId: popped.sceneId, seed: popped.seed },
    // Restore: land at the zoomOutUV, slightly below the push threshold so the
    // user feels like they exited at the same place they entered.
    transform: {
      x: popped.zoomOutUV[0],
      y: popped.zoomOutUV[1],
      zoom: ZOOM_PUSH * 0.85,
    },
    transition: null,
  };
}

/** Apply a delta pan in screen-pixel-equivalent UV space, clamped to layer bounds. */
export function applyPan(
  view: ViewState,
  dx: number,
  dy: number,
  aspect: number,
): Transform {
  const z = view.transform.zoom;
  // Visible width in world units; height adjusted by aspect (width/height).
  const visW = 1 / z;
  const visH = visW / aspect;
  const halfW = visW / 2;
  const halfH = visH / 2;
  let nx = view.transform.x + dx;
  let ny = view.transform.y + dy;
  if (z < 1) {
    nx = 0.5;
    ny = 0.5;
  } else {
    nx = Math.min(Math.max(nx, halfW), 1 - halfW);
    ny = Math.min(Math.max(ny, halfH), 1 - halfH);
  }
  return { x: nx, y: ny, zoom: z };
}

/**
 * Apply a zoom factor around a focus point given in viewport-normalized
 * coordinates (0..1, with origin top-left). Returns the new transform.
 */
export function applyZoom(
  view: ViewState,
  factor: number,
  focusViewport: readonly [number, number],
  aspect: number,
): Transform {
  const oldZoom = view.transform.zoom;
  const newZoomRaw = oldZoom * factor;
  const newZoom = Math.min(ZOOM_MAX * 1.05, Math.max(ZOOM_MIN * 0.95, newZoomRaw));
  // World coordinates of the focus point, before and after zoom.
  const visWOld = 1 / oldZoom;
  const visHOld = visWOld / aspect;
  const focusWorldX = view.transform.x + (focusViewport[0] - 0.5) * visWOld;
  const focusWorldY = view.transform.y + (focusViewport[1] - 0.5) * visHOld;
  const visWNew = 1 / newZoom;
  const visHNew = visWNew / aspect;
  let nx = focusWorldX - (focusViewport[0] - 0.5) * visWNew;
  let ny = focusWorldY - (focusViewport[1] - 0.5) * visHNew;
  if (newZoom < 1) {
    nx = 0.5;
    ny = 0.5;
  } else {
    nx = Math.min(Math.max(nx, visWNew / 2), 1 - visWNew / 2);
    ny = Math.min(Math.max(ny, visHNew / 2), 1 - visHNew / 2);
  }
  return { x: nx, y: ny, zoom: newZoom };
}

export function shouldPush(view: ViewState): boolean {
  return view.transition === null && view.transform.zoom >= ZOOM_PUSH;
}

export function shouldPop(view: ViewState): boolean {
  return (
    view.transition === null && view.path.length > 0 && view.transform.zoom <= ZOOM_POP
  );
}

// Minimal observable store. We use this in the renderer/HUD without bringing
// in any reactive framework. Listeners are invoked synchronously when state
// changes; they should be cheap.
export class ViewStateStore {
  private state: ViewState;
  private listeners = new Set<(s: ViewState) => void>();

  constructor(initial: ViewState) {
    this.state = initial;
  }

  get(): ViewState {
    return this.state;
  }

  set(next: ViewState): void {
    if (next === this.state) return;
    this.state = next;
    for (const fn of this.listeners) fn(this.state);
  }

  update(mutator: (s: ViewState) => ViewState): void {
    this.set(mutator(this.state));
  }

  /** Mutate the transform in-place when high-frequency updates would otherwise
   * allocate a new ViewState every frame. The store still notifies listeners. */
  setTransform(t: Transform): void {
    if (
      this.state.transform.x === t.x &&
      this.state.transform.y === t.y &&
      this.state.transform.zoom === t.zoom
    ) {
      return;
    }
    this.state = { ...this.state, transform: { ...t } };
    for (const fn of this.listeners) fn(this.state);
  }

  subscribe(fn: (s: ViewState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

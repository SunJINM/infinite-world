import type { CompiledShader, FBO, GPUBackend, Uniforms } from './backend/gpu-backend';
import { wrapSceneShader } from './shader-loader';
import {
  compileTransitionShaders,
  pickTransitionKind,
  type TransitionShaders,
  transitionProgress,
} from './transition';
import type { SceneModule } from '../scenes/types';
import type { ViewStateStore } from '../core/view-state';
import type { SeedPair } from '../core/seed';
import {
  ZOOM_PUSH,
  applyPan,
  applyZoom,
  pushLayer,
  popLayer,
  shouldPush,
  shouldPop,
  type ChildSceneResolver,
  type SceneId,
} from '../core/view-state';
import type { InputController } from '../core/input';

export type EngineOptions = {
  canvas: HTMLCanvasElement;
  backend: GPUBackend;
  store: ViewStateStore;
  input: InputController;
  sceneRegistry: ReadonlyMap<SceneId, SceneModule>;
  resolveChild: ChildSceneResolver;
  onFrame?: (info: FrameInfo) => void;
};

export type FrameInfo = {
  fps: number;
  frameMs: number;
  sceneId: SceneId;
  zoom: number;
};

const TRANSITION_MS = 600;

export class Engine {
  private backend: GPUBackend;
  private canvas: HTMLCanvasElement;
  private store: ViewStateStore;
  private input: InputController;
  private registry: ReadonlyMap<SceneId, SceneModule>;
  private resolveChild: ChildSceneResolver;
  private onFrame?: (info: FrameInfo) => void;

  private sceneShaders = new Map<SceneId, CompiledShader>();
  private transitionShaders!: TransitionShaders;
  private fboA!: FBO;
  private fboB!: FBO;
  private rafHandle = 0;
  private running = false;
  private lastFrameTs = 0;
  private fpsAccum = 0;
  private fpsSamples = 0;
  private renderScale = 1.0;
  private slowFrameStreak = 0;
  private startTs = performance.now();

  constructor(opts: EngineOptions) {
    this.backend = opts.backend;
    this.canvas = opts.canvas;
    this.store = opts.store;
    this.input = opts.input;
    this.registry = opts.sceneRegistry;
    this.resolveChild = opts.resolveChild;
    this.onFrame = opts.onFrame;
  }

  async start(): Promise<void> {
    await this.backend.init(this.canvas);
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    this.transitionShaders = compileTransitionShaders(this.backend);
    // Pre-compile the initial scene; lazy-compile others on first use.
    this.getOrCompileScene(this.store.get().current.sceneId);
    this.fboA = this.backend.createFBO('fboA', this.canvas.width, this.canvas.height);
    this.fboB = this.backend.createFBO('fboB', this.canvas.width, this.canvas.height);
    this.running = true;
    this.lastFrameTs = performance.now();
    this.startTs = this.lastFrameTs;
    this.rafHandle = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafHandle);
    window.removeEventListener('resize', this.handleResize);
  }

  /** Pause the rAF loop without tearing down GPU resources. */
  pause(): void {
    if (!this.running) return;
    this.running = false;
    cancelAnimationFrame(this.rafHandle);
  }

  /** Resume a previously-paused engine. No-op if already running. */
  resume(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrameTs = performance.now();
    this.rafHandle = requestAnimationFrame(this.frame);
  }

  private handleResize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(this.canvas.clientWidth * dpr * this.renderScale);
    const targetH = Math.floor(this.canvas.clientHeight * dpr * this.renderScale);
    if (targetW <= 0 || targetH <= 0) return;
    this.backend.resize(targetW, targetH);
    if (this.fboA) this.backend.resizeFBO(this.fboA, targetW, targetH);
    if (this.fboB) this.backend.resizeFBO(this.fboB, targetW, targetH);
  };

  private getOrCompileScene(id: SceneId): CompiledShader {
    let s = this.sceneShaders.get(id);
    if (s) return s;
    const mod = this.registry.get(id);
    if (!mod) throw new Error(`Unknown sceneId: ${id}`);
    const wrapped = wrapSceneShader(mod.shaderSource);
    s = this.backend.compile(`scene:${id}`, wrapped);
    this.sceneShaders.set(id, s);
    return s;
  }

  private frame = (now: number): void => {
    if (!this.running) return;
    const frameMs = now - this.lastFrameTs;
    this.lastFrameTs = now;

    // FPS rolling average.
    this.fpsAccum += frameMs;
    this.fpsSamples += 1;
    let fps = 0;
    if (this.fpsAccum > 500) {
      fps = (1000 * this.fpsSamples) / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsSamples = 0;
    }

    // Adaptive resolution: if 5 consecutive frames are slow, degrade.
    if (frameMs > 18 && this.renderScale > 0.66) {
      this.slowFrameStreak++;
      if (this.slowFrameStreak >= 5) {
        this.renderScale = Math.max(0.66, this.renderScale - 0.1);
        this.handleResize();
        this.slowFrameStreak = 0;
      }
    } else if (frameMs < 14) {
      this.slowFrameStreak = 0;
      if (this.renderScale < 1.0) {
        this.renderScale = Math.min(1.0, this.renderScale + 0.02);
        this.handleResize();
      }
    }

    this.tick(now);
    this.render(now);

    this.onFrame?.({
      fps,
      frameMs,
      sceneId: this.store.get().current.sceneId,
      zoom: this.store.get().transform.zoom,
    });

    this.rafHandle = requestAnimationFrame(this.frame);
  };

  private tick(now: number): void {
    const delta = this.input.flush();
    const view = this.store.get();

    if (view.transition) {
      // Advance progress; finalize when complete.
      const elapsed = now - view.transition.startedAt;
      const progress = transitionProgress(elapsed, TRANSITION_MS);
      if (progress >= 1) {
        const finalView =
          view.transition.direction === 'in'
            ? this.finalizePush(view.transition.toSceneId, view.transition.toSeed)
            : this.finalizePop();
        this.store.set(finalView);
      } else {
        this.store.set({ ...view, transition: { ...view.transition, progress } });
      }
      return;
    }

    // Esc → request pop.
    if (delta.popRequested && view.path.length > 0) {
      this.startPopTransition();
      return;
    }

    // Pan + zoom (skip when no input).
    if (delta.panDxView !== 0 || delta.panDyView !== 0 || delta.zoomFactor !== 1) {
      const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
      let t = view.transform;
      if (delta.panDxView !== 0 || delta.panDyView !== 0) {
        const z = t.zoom;
        const visW = 1 / z;
        t = applyPan(view, delta.panDxView * visW, delta.panDyView * visW, aspect);
      }
      if (delta.zoomFactor !== 1) {
        t = applyZoom({ ...view, transform: t }, delta.zoomFactor, delta.zoomFocus, aspect);
      }
      this.store.setTransform(t);
    }

    const after = this.store.get();
    if (shouldPush(after)) {
      this.startPushTransition();
    } else if (shouldPop(after)) {
      this.startPopTransition();
    }
  }

  private startPushTransition(): void {
    const view = this.store.get();
    const entryUV: [number, number] = [view.transform.x, view.transform.y];
    // Compute the child scene preview by simulating the push without commit.
    const provisional = pushLayer(view, entryUV, this.resolveChild);
    const toScene = provisional.current.sceneId;
    const toSeed = provisional.current.seed;
    this.getOrCompileScene(toScene);
    this.store.set({
      ...view,
      transition: {
        direction: 'in',
        progress: 0,
        fromSceneId: view.current.sceneId,
        fromSeed: view.current.seed,
        toSceneId: toScene,
        toSeed,
        startedAt: performance.now(),
      },
    });
  }

  private startPopTransition(): void {
    const view = this.store.get();
    if (view.path.length === 0) return;
    const provisional = popLayer(view);
    this.store.set({
      ...view,
      transition: {
        direction: 'out',
        progress: 0,
        fromSceneId: view.current.sceneId,
        fromSeed: view.current.seed,
        toSceneId: provisional.current.sceneId,
        toSeed: provisional.current.seed,
        startedAt: performance.now(),
      },
    });
  }

  private finalizePush(toSceneId: SceneId, _toSeed: SeedPair): import('../core/view-state').ViewState {
    const view = this.store.get();
    // We pushed using the user's pre-transition view, which contains entryUV.
    // Reuse the original deterministic push so seeds match transition target.
    const next = pushLayer(view, [view.transform.x, view.transform.y], this.resolveChild);
    // Sanity assert: scene must match transition target. If not, log and continue.
    if (next.current.sceneId !== toSceneId) {
      console.warn('finalizePush: scene mismatch (transition vs commit)');
    }
    return next;
  }

  private finalizePop(): import('../core/view-state').ViewState {
    const view = this.store.get();
    return popLayer(view);
  }

  private render(now: number): void {
    const view = this.store.get();
    const baseUniforms = (sceneId: SceneId, seed: SeedPair, t: typeof view.transform): Uniforms => ({
      uCamera: [t.x, t.y, t.zoom],
      uViewport: [this.canvas.width, this.canvas.height],
      uMouse: [0, 0],
      uTime: (now - this.startTs) / 1000,
      uSeed: [seed[0], seed[1]],
      uTransition: 1,
    });

    if (view.transition) {
      const fromShader = this.getOrCompileScene(view.transition.fromSceneId);
      const toShader = this.getOrCompileScene(view.transition.toSceneId);
      this.backend.drawFullscreen(
        fromShader,
        baseUniforms(view.transition.fromSceneId, view.transition.fromSeed, view.transform),
        this.fboA,
      );
      // For the "to" layer we render with a fresh viewpoint (centered, zoom=1)
      // so the transition reveals the deeper layer in a clean state.
      const toTransform = { x: 0.5, y: 0.5, zoom: 1.0 };
      this.backend.drawFullscreen(
        toShader,
        baseUniforms(view.transition.toSceneId, view.transition.toSeed, toTransform),
        this.fboB,
      );
      const fromPrefs = this.registry.get(view.transition.fromSceneId)?.preferredTransitions;
      const toPrefs = this.registry.get(view.transition.toSceneId)?.preferredTransitions;
      const kind = pickTransitionKind(fromPrefs, toPrefs);
      const shader = this.transitionShaders[kind];
      this.backend.drawTransition(
        shader,
        this.fboA,
        this.fboB,
        {
          uProgress: view.transition.progress,
          uViewport: [this.canvas.width, this.canvas.height],
          uFocus: [view.transform.x, view.transform.y],
          uDirection: view.transition.direction === 'in' ? 1 : 0,
        },
        null,
      );
      return;
    }

    const shader = this.getOrCompileScene(view.current.sceneId);
    this.backend.drawFullscreen(
      shader,
      baseUniforms(view.current.sceneId, view.current.seed, view.transform),
      null,
    );
  }
}

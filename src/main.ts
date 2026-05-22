import { render, h } from 'preact';
import { Hud } from './ui/hud';
import './ui/styles.css';

import { ViewStateStore, makeInitialView } from './core/view-state';
import { InputController } from './core/input';
import { randomSeed } from './core/seed';
import { WebGL2Backend } from './renderer/backend/webgl2';
import { Engine, type FrameInfo } from './renderer/engine';
import { SCENE_INDEX, SCENE_IDS, SCENE_TABLE, defaultResolveChild } from './scenes';
import {
  decodeViewState,
  encodeViewState,
  makeSceneIndex,
  UrlCodecError,
} from './core/url-codec';

const sceneIndex = makeSceneIndex(SCENE_IDS);
const sceneNames = new Map(SCENE_TABLE.map((s) => [s.id, s.name]));

function initialView(): ReturnType<typeof makeInitialView> {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash) {
    try {
      const decoded = decodeViewState(hash, sceneIndex);
      return {
        path: decoded.path,
        current: decoded.current,
        transform: decoded.transform,
        transition: null,
      };
    } catch (err) {
      if (err instanceof UrlCodecError) {
        console.warn('Falling back to random seed: URL decode failed:', err.code);
      } else {
        console.warn('Falling back to random seed: URL decode failed:', err);
      }
    }
  }
  const root = randomSeed();
  // Pick a random initial scene as well (deterministic from the root seed).
  const idx = ((root[0] ^ root[1]) >>> 0) % SCENE_TABLE.length;
  const initialScene = SCENE_TABLE[idx]!;
  return makeInitialView(root, initialScene.id);
}

async function bootstrap(): Promise<void> {
  const app = document.getElementById('app');
  if (!app) throw new Error('#app element missing');

  const canvas = document.createElement('canvas');
  canvas.style.position = 'absolute';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.background = '#000';
  app.appendChild(canvas);

  const hudRoot = document.createElement('div');
  hudRoot.style.position = 'absolute';
  hudRoot.style.inset = '0';
  hudRoot.style.pointerEvents = 'none';
  app.appendChild(hudRoot);

  const store = new ViewStateStore(initialView());
  const input = new InputController(canvas);
  const backend = new WebGL2Backend();

  // URL writeback (throttled).
  let urlWriteTimer = 0;
  store.subscribe((state) => {
    window.clearTimeout(urlWriteTimer);
    urlWriteTimer = window.setTimeout(() => {
      try {
        const encoded = encodeViewState(state, sceneIndex);
        window.history.replaceState(null, '', `#${encoded}`);
      } catch (err) {
        console.warn('URL encode skipped:', err);
      }
    }, 250) as unknown as number;
  });

  let latestPerf: FrameInfo | null = null;
  let renderPerf = false;
  if (import.meta.env.DEV || new URLSearchParams(window.location.search).has('perf')) {
    renderPerf = true;
  }

  const engine = new Engine({
    canvas,
    backend,
    store,
    input,
    sceneRegistry: SCENE_INDEX,
    resolveChild: defaultResolveChild,
    onFrame: (info) => {
      latestPerf = info;
      if (renderPerf) scheduleHudRender();
    },
  });

  const onPopRequested = (): void => {
    input.requestPop();
  };

  let hudRenderQueued = false;
  function scheduleHudRender(): void {
    if (hudRenderQueued) return;
    hudRenderQueued = true;
    queueMicrotask(() => {
      hudRenderQueued = false;
      render(
        h(Hud, {
          store,
          getShareUrl: () => {
            const enc = encodeViewState(store.get(), sceneIndex);
            return `${window.location.origin}${window.location.pathname}#${enc}`;
          },
          onPopRequested,
          sceneNames,
          perf: latestPerf
            ? {
                fps: latestPerf.fps,
                frameMs: latestPerf.frameMs,
                sceneId: latestPerf.sceneId,
                zoom: latestPerf.zoom,
              }
            : undefined,
          showPerf: renderPerf,
        }),
        hudRoot,
      );
    });
  }
  store.subscribe(scheduleHudRender);
  scheduleHudRender();

  await engine.start();

  // Pause when tab hidden, resume on visible.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      engine.pause();
    } else {
      engine.resume();
    }
  });
}

bootstrap().catch((err) => {
  console.error('Bootstrap failed:', err);
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = `<div style="padding:24px;color:#fff;font-family:sans-serif">
      <h2>Failed to start Infinite World</h2>
      <pre style="white-space:pre-wrap">${(err as Error).message}</pre>
      <p>This app requires a WebGL2-capable browser.</p>
    </div>`;
  }
});

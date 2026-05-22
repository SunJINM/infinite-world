import { useEffect, useState } from 'preact/hooks';
import type { ViewState } from '../core/view-state';
import type { ViewStateStore } from '../core/view-state';
import { ShareDialog } from './share-dialog';
import { PerfPanel, type PerfData } from './perf-panel';
import { seedToHex } from '../core/seed';
import type { SceneId } from '../core/view-state';

export type HudProps = {
  store: ViewStateStore;
  getShareUrl: () => string;
  onPopRequested: () => void;
  sceneNames: ReadonlyMap<SceneId, string>;
  perf?: PerfData;
  showPerf: boolean;
};

export function Hud(props: HudProps): preact.JSX.Element {
  const [view, setView] = useState<ViewState>(props.store.get());
  const [shareOpen, setShareOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const off = props.store.subscribe((s) => setView(s));
    return off;
  }, [props.store]);

  // Auto-hide HUD when mouse is idle for > 3s, reveal on movement.
  useEffect(() => {
    let timer: number | null = null;
    const reset = (): void => {
      setHidden(false);
      if (timer != null) window.clearTimeout(timer);
      timer = window.setTimeout(() => setHidden(true), 3000);
    };
    reset();
    window.addEventListener('mousemove', reset);
    window.addEventListener('keydown', reset);
    return () => {
      window.removeEventListener('mousemove', reset);
      window.removeEventListener('keydown', reset);
      if (timer != null) window.clearTimeout(timer);
    };
  }, []);

  const openShare = (): void => {
    setShareUrl(props.getShareUrl());
    setShareOpen(true);
  };

  const sceneName = props.sceneNames.get(view.current.sceneId) ?? view.current.sceneId;
  const depth = view.path.length;
  const seedShort = seedToHex(view.current.seed).slice(0, 8);

  return (
    <div class="iw-hud" data-hidden={hidden && !shareOpen}>
      <div class="iw-hud__top">
        <div>
          <span class="iw-hud__scene">{sceneName}</span>
          <span class="iw-hud__depth">· Depth {depth}</span>
        </div>
        <div class="iw-hud__seed">seed: {seedShort}…</div>
      </div>
      {props.showPerf && props.perf && <PerfPanel data={props.perf} />}
      <div class="iw-hud__bottom">
        <div>
          {depth > 0 && (
            <button class="iw-btn" onClick={props.onPopRequested}>
              ← Exit layer
            </button>
          )}
        </div>
        <div class="iw-hud__metric">
          zoom {view.transform.zoom.toFixed(2)}x · pos ({view.transform.x.toFixed(3)},{' '}
          {view.transform.y.toFixed(3)})
        </div>
        <div>
          <button class="iw-btn" onClick={openShare}>
            Share
          </button>
        </div>
      </div>
      <ShareDialog
        open={shareOpen}
        url={shareUrl}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}

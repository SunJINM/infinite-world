export type PerfData = {
  fps: number;
  frameMs: number;
  sceneId: string;
  zoom: number;
};

export function PerfPanel({ data }: { data: PerfData }): preact.JSX.Element {
  return (
    <div class="iw-perf">
      <div class="iw-perf__row">
        <span>fps</span>
        <b>{data.fps > 0 ? data.fps.toFixed(0) : '—'}</b>
      </div>
      <div class="iw-perf__row">
        <span>frame</span>
        <b>{data.frameMs.toFixed(1)}ms</b>
      </div>
      <div class="iw-perf__row">
        <span>scene</span>
        <b>{data.sceneId}</b>
      </div>
      <div class="iw-perf__row">
        <span>zoom</span>
        <b>{data.zoom.toFixed(2)}x</b>
      </div>
    </div>
  );
}

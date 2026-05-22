/**
 * Mouse + wheel + keyboard input collector. Accumulates deltas between calls to
 * `flush()` so the main loop can consume them once per frame.
 */
export type InputDelta = {
  /** Pan delta in viewport-normalized units (1.0 = canvas width). */
  panDxView: number;
  panDyView: number;
  /** Multiplicative zoom factor accumulated this frame. 1.0 = no change. */
  zoomFactor: number;
  /** Focus point for zoom in viewport-normalized coords (0..1, 0,0 = top-left). */
  zoomFocus: [number, number];
  /** Whether the user pressed Esc this frame (request to pop layer). */
  popRequested: boolean;
};

const EMPTY_DELTA: InputDelta = {
  panDxView: 0,
  panDyView: 0,
  zoomFactor: 1,
  zoomFocus: [0.5, 0.5],
  popRequested: false,
};

export class InputController {
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private accPanX = 0;
  private accPanY = 0;
  private accZoom = 1;
  private zoomFocus: [number, number] = [0.5, 0.5];
  private popPending = false;
  private listeners: Array<() => void> = [];

  constructor(private readonly element: HTMLElement) {
    this.bind();
  }

  private bind(): void {
    const el = this.element;
    const onDown = (e: PointerEvent): void => {
      if (e.button !== 0) return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      el.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    const onMove = (e: PointerEvent): void => {
      if (!this.dragging) return;
      const rect = el.getBoundingClientRect();
      const dx = (e.clientX - this.lastX) / rect.width;
      const dy = (e.clientY - this.lastY) / rect.height;
      // Pan moves the world opposite to mouse motion.
      this.accPanX -= dx;
      this.accPanY -= dy;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    const onUp = (e: PointerEvent): void => {
      if (!this.dragging) return;
      this.dragging = false;
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      this.zoomFocus = [
        Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
        Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
      ];
      // 1 pixel of wheel ≈ small zoom step. Negative deltaY = zoom in.
      const step = Math.exp(-e.deltaY * 0.0015);
      this.accZoom *= step;
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        this.popPending = true;
      } else if (e.key === '+' || e.key === '=') {
        this.accZoom *= 1.1;
      } else if (e.key === '-' || e.key === '_') {
        this.accZoom *= 1 / 1.1;
      } else if (e.key === 'ArrowLeft') {
        this.accPanX -= 0.05;
      } else if (e.key === 'ArrowRight') {
        this.accPanX += 0.05;
      } else if (e.key === 'ArrowUp') {
        this.accPanY -= 0.05;
      } else if (e.key === 'ArrowDown') {
        this.accPanY += 0.05;
      }
    };
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    this.listeners.push(() => {
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
    });
  }

  /** Consume accumulated input since the last call. */
  flush(): InputDelta {
    if (
      this.accPanX === 0 &&
      this.accPanY === 0 &&
      this.accZoom === 1 &&
      !this.popPending
    ) {
      return EMPTY_DELTA;
    }
    const delta: InputDelta = {
      panDxView: this.accPanX,
      panDyView: this.accPanY,
      zoomFactor: this.accZoom,
      zoomFocus: [this.zoomFocus[0], this.zoomFocus[1]],
      popRequested: this.popPending,
    };
    this.accPanX = 0;
    this.accPanY = 0;
    this.accZoom = 1;
    this.popPending = false;
    return delta;
  }

  /** Programmatically request a layer pop (mirrors pressing Esc). */
  requestPop(): void {
    this.popPending = true;
  }

  dispose(): void {
    for (const off of this.listeners) off();
    this.listeners = [];
  }
}

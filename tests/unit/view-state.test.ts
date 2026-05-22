import { describe, it, expect } from 'vitest';
import {
  makeInitialView,
  pushLayer,
  popLayer,
  shouldPush,
  shouldPop,
  applyPan,
  applyZoom,
  ZOOM_PUSH,
  ZOOM_POP,
} from '../../src/core/view-state';
import { makeSeed } from '../../src/core/seed';

const resolveChild = (_p: readonly [number, number], child: readonly [number, number]): string =>
  `child:${child[0]}_${child[1]}`;

describe('makeInitialView', () => {
  it('starts with empty path and centered transform', () => {
    const v = makeInitialView(makeSeed(1, 2), 'geometric');
    expect(v.path).toHaveLength(0);
    expect(v.transform).toEqual({ x: 0.5, y: 0.5, zoom: 1.0 });
    expect(v.transition).toBeNull();
  });
});

describe('pushLayer / popLayer', () => {
  it('push appends the parent frame and creates a fresh child', () => {
    const v0 = makeInitialView(makeSeed(0x10, 0x20), 'geometric');
    const v1 = pushLayer(v0, [0.3, 0.7], resolveChild);
    expect(v1.path).toHaveLength(1);
    expect(v1.path[0]!.sceneId).toBe('geometric');
    expect(v1.path[0]!.zoomOutUV).toEqual([0.3, 0.7]);
    expect(v1.transform).toEqual({ x: 0.5, y: 0.5, zoom: 1.0 });
    expect(v1.current.sceneId).toContain('child:');
  });

  it('pop is the inverse of push (modulo scene id resolution)', () => {
    const v0 = makeInitialView(makeSeed(0x10, 0x20), 'geometric');
    const v1 = pushLayer(v0, [0.3, 0.7], resolveChild);
    const v2 = popLayer(v1);
    expect(v2.path).toHaveLength(0);
    expect(v2.current.sceneId).toBe('geometric');
    expect(v2.current.seed).toEqual(v0.current.seed);
    expect(v2.transform.x).toBeCloseTo(0.3, 4);
    expect(v2.transform.y).toBeCloseTo(0.7, 4);
    expect(v2.transform.zoom).toBeGreaterThan(1); // restored near push threshold
  });

  it('pop on root view is a no-op', () => {
    const v0 = makeInitialView(makeSeed(0x10, 0x20), 'geometric');
    const v1 = popLayer(v0);
    expect(v1).toBe(v0);
  });
});

describe('threshold detection', () => {
  it('shouldPush when zoom exceeds threshold and no transition', () => {
    const v = {
      path: [],
      current: { sceneId: 'a', seed: makeSeed(0, 0) },
      transform: { x: 0.5, y: 0.5, zoom: ZOOM_PUSH + 1 },
      transition: null,
    };
    expect(shouldPush(v)).toBe(true);
  });

  it('shouldPop only when zoom below threshold and path non-empty', () => {
    const root = {
      path: [],
      current: { sceneId: 'a', seed: makeSeed(0, 0) },
      transform: { x: 0.5, y: 0.5, zoom: ZOOM_POP * 0.5 },
      transition: null,
    };
    expect(shouldPop(root)).toBe(false);
    const deep = {
      ...root,
      path: [{ sceneId: 'a', seed: makeSeed(0, 0), zoomOutUV: [0.5, 0.5] as [number, number] }],
    };
    expect(shouldPop(deep)).toBe(true);
  });
});

describe('applyPan', () => {
  it('clamps view to layer bounds at zoom > 1', () => {
    const v = {
      path: [],
      current: { sceneId: 'a', seed: makeSeed(0, 0) },
      transform: { x: 0.5, y: 0.5, zoom: 2 },
      transition: null,
    };
    // visible width = 0.5; half = 0.25; so x is clamped to [0.25, 0.75].
    const t = applyPan(v, 10, 0, 1.0);
    expect(t.x).toBeCloseTo(0.75, 6);
    const t2 = applyPan(v, -10, 0, 1.0);
    expect(t2.x).toBeCloseTo(0.25, 6);
  });

  it('locks pan when zoom < 1', () => {
    const v = {
      path: [],
      current: { sceneId: 'a', seed: makeSeed(0, 0) },
      transform: { x: 0.5, y: 0.5, zoom: 0.5 },
      transition: null,
    };
    const t = applyPan(v, 0.3, 0.3, 1.0);
    expect(t.x).toBe(0.5);
    expect(t.y).toBe(0.5);
  });
});

describe('applyZoom', () => {
  it('zoom centered on viewport center keeps view center stable', () => {
    const v = {
      path: [],
      current: { sceneId: 'a', seed: makeSeed(0, 0) },
      transform: { x: 0.5, y: 0.5, zoom: 1.0 },
      transition: null,
    };
    const t = applyZoom(v, 2.0, [0.5, 0.5], 1.0);
    expect(t.zoom).toBeCloseTo(2.0, 6);
    expect(t.x).toBeCloseTo(0.5, 6);
    expect(t.y).toBeCloseTo(0.5, 6);
  });

  it('zoom off-center shifts the view toward the focus point', () => {
    const v = {
      path: [],
      current: { sceneId: 'a', seed: makeSeed(0, 0) },
      transform: { x: 0.5, y: 0.5, zoom: 2.0 },
      transition: null,
    };
    // Focus on top-right: view should shift toward there.
    const t = applyZoom(v, 1.5, [0.9, 0.1], 1.0);
    expect(t.zoom).toBeCloseTo(3.0, 6);
    expect(t.x).toBeGreaterThan(0.5);
    expect(t.y).toBeLessThan(0.5);
  });
});

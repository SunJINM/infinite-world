import { describe, it, expect } from 'vitest';
import {
  encodeViewState,
  decodeViewState,
  makeSceneIndex,
  UrlCodecError,
} from '../../src/core/url-codec';
import { makeSeed } from '../../src/core/seed';
import type { ViewState } from '../../src/core/view-state';

const sceneIndex = makeSceneIndex(['geometric', 'cosmos', 'cellular']);

function fixtureView(): ViewState {
  return {
    path: [
      { sceneId: 'geometric', seed: makeSeed(0x11111111, 0x22222222), zoomOutUV: [0.25, 0.75] },
      { sceneId: 'cosmos', seed: makeSeed(0xaabbccdd, 0xeeff0011), zoomOutUV: [0.5, 0.5] },
    ],
    current: { sceneId: 'cellular', seed: makeSeed(0xdeadbeef, 0xcafebabe) },
    transform: { x: 0.43, y: 0.61, zoom: 4.25 },
    transition: null,
  };
}

describe('encode / decode', () => {
  it('round-trips a non-trivial view state', () => {
    const v = fixtureView();
    const enc = encodeViewState(v, sceneIndex);
    const dec = decodeViewState(enc, sceneIndex);
    expect(dec.current.sceneId).toBe('cellular');
    expect(dec.current.seed).toEqual(v.current.seed);
    expect(dec.path.length).toBe(2);
    expect(dec.path[0]!.sceneId).toBe('geometric');
    expect(dec.path[1]!.sceneId).toBe('cosmos');
    expect(dec.transform.x).toBeCloseTo(0.43, 4);
    expect(dec.transform.y).toBeCloseTo(0.61, 4);
    expect(dec.transform.zoom).toBeCloseTo(4.25, 4);
    expect(dec.path[0]!.zoomOutUV[0]).toBeCloseTo(0.25, 4);
    expect(dec.path[0]!.zoomOutUV[1]).toBeCloseTo(0.75, 4);
  });

  it('round-trips an empty-path (root) view', () => {
    const v: ViewState = {
      path: [],
      current: { sceneId: 'geometric', seed: makeSeed(1, 2) },
      transform: { x: 0.5, y: 0.5, zoom: 1.0 },
      transition: null,
    };
    const enc = encodeViewState(v, sceneIndex);
    const dec = decodeViewState(enc, sceneIndex);
    expect(dec.path).toHaveLength(0);
    expect(dec.current.sceneId).toBe('geometric');
  });

  it('rejects an unknown version', () => {
    expect(() => decodeViewState('v9.AAAA', sceneIndex)).toThrow(UrlCodecError);
  });

  it('rejects corrupt input', () => {
    expect(() => decodeViewState('not a valid url', sceneIndex)).toThrow(UrlCodecError);
  });

  it('rejects depth above 32', () => {
    const v = fixtureView();
    const deepPath = Array.from({ length: 33 }, (_, i) => ({
      sceneId: 'geometric',
      seed: makeSeed(i, i + 1),
      zoomOutUV: [0.5, 0.5] as [number, number],
    }));
    expect(() =>
      encodeViewState({ ...v, path: deepPath }, sceneIndex),
    ).toThrow(UrlCodecError);
  });

  it('produces URL-safe output (no padding, no special chars)', () => {
    const v = fixtureView();
    const enc = encodeViewState(v, sceneIndex);
    expect(enc).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
  });

  it('decodes whether or not a leading # is present', () => {
    const v = fixtureView();
    const enc = encodeViewState(v, sceneIndex);
    const dec1 = decodeViewState(enc, sceneIndex);
    const dec2 = decodeViewState(`#${enc}`, sceneIndex);
    expect(dec1.current.seed).toEqual(dec2.current.seed);
  });
});

import type { SeedPair } from './seed';
import { makeSeed } from './seed';
import type { ViewState, PathFrame, CurrentFrame, Transform, SceneId } from './view-state';

const VERSION = 0x01;
const MAX_PATH_DEPTH = 32;

export type SceneIndex = {
  /** Ordered list — index is the on-wire id. */
  list: ReadonlyArray<SceneId>;
  /** Reverse lookup. */
  idToIndex: ReadonlyMap<SceneId, number>;
};

export function makeSceneIndex(ids: ReadonlyArray<SceneId>): SceneIndex {
  const idToIndex = new Map<SceneId, number>();
  ids.forEach((id, i) => idToIndex.set(id, i));
  return { list: ids, idToIndex };
}

// ---------- base64url ----------

const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const a = bytes[i]!, b = bytes[i + 1]!, c = bytes[i + 2]!;
    out += BASE64URL_ALPHABET[a >> 2];
    out += BASE64URL_ALPHABET[((a & 0x03) << 4) | (b >> 4)];
    out += BASE64URL_ALPHABET[((b & 0x0f) << 2) | (c >> 6)];
    out += BASE64URL_ALPHABET[c & 0x3f];
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const a = bytes[i]!;
    out += BASE64URL_ALPHABET[a >> 2];
    out += BASE64URL_ALPHABET[(a & 0x03) << 4];
  } else if (rem === 2) {
    const a = bytes[i]!, b = bytes[i + 1]!;
    out += BASE64URL_ALPHABET[a >> 2];
    out += BASE64URL_ALPHABET[((a & 0x03) << 4) | (b >> 4)];
    out += BASE64URL_ALPHABET[(b & 0x0f) << 2];
  }
  return out;
}

function base64UrlToBytes(s: string): Uint8Array {
  const lookup = new Uint8Array(128);
  for (let i = 0; i < BASE64URL_ALPHABET.length; i++) {
    lookup[BASE64URL_ALPHABET.charCodeAt(i)] = i;
  }
  const len = s.length;
  const outLen = Math.floor((len * 3) / 4);
  const out = new Uint8Array(outLen);
  let oi = 0;
  for (let i = 0; i < len; i += 4) {
    const c0 = lookup[s.charCodeAt(i)] ?? 0;
    const c1 = i + 1 < len ? lookup[s.charCodeAt(i + 1)] ?? 0 : 0;
    const c2 = i + 2 < len ? lookup[s.charCodeAt(i + 2)] ?? 0 : 0;
    const c3 = i + 3 < len ? lookup[s.charCodeAt(i + 3)] ?? 0 : 0;
    out[oi++] = (c0 << 2) | (c1 >> 4);
    if (oi < outLen) out[oi++] = ((c1 & 0x0f) << 4) | (c2 >> 2);
    if (oi < outLen) out[oi++] = ((c2 & 0x03) << 6) | c3;
  }
  return out;
}

// ---------- Encode / Decode ----------

export class UrlCodecError extends Error {
  constructor(public readonly code: 'version' | 'corrupt' | 'depth' | 'scene') {
    super(`UrlCodecError: ${code}`);
  }
}

export function encodeViewState(view: ViewState, sceneIndex: SceneIndex): string {
  if (view.path.length > MAX_PATH_DEPTH) {
    throw new UrlCodecError('depth');
  }
  const n = view.path.length;
  const size = 2 + n * 13 + 9 + 12;
  const buf = new ArrayBuffer(size);
  const dv = new DataView(buf);
  let p = 0;
  dv.setUint8(p, VERSION);
  p += 1;
  dv.setUint8(p, n);
  p += 1;
  for (let i = 0; i < n; i++) {
    const f: PathFrame = view.path[i]!;
    const idx = sceneIndex.idToIndex.get(f.sceneId);
    if (idx === undefined) throw new UrlCodecError('scene');
    dv.setUint8(p, idx);
    p += 1;
    dv.setUint32(p, f.seed[0], true);
    p += 4;
    dv.setUint32(p, f.seed[1], true);
    p += 4;
    const u = Math.max(0, Math.min(65535, Math.round(f.zoomOutUV[0] * 65535)));
    const v = Math.max(0, Math.min(65535, Math.round(f.zoomOutUV[1] * 65535)));
    dv.setUint16(p, u, true);
    p += 2;
    dv.setUint16(p, v, true);
    p += 2;
  }
  const curIdx = sceneIndex.idToIndex.get(view.current.sceneId);
  if (curIdx === undefined) throw new UrlCodecError('scene');
  dv.setUint8(p, curIdx);
  p += 1;
  dv.setUint32(p, view.current.seed[0], true);
  p += 4;
  dv.setUint32(p, view.current.seed[1], true);
  p += 4;
  dv.setFloat32(p, view.transform.x, true);
  p += 4;
  dv.setFloat32(p, view.transform.y, true);
  p += 4;
  dv.setFloat32(p, view.transform.zoom, true);
  p += 4;
  return `v1.${bytesToBase64Url(new Uint8Array(buf))}`;
}

export type DecodeResult = {
  path: PathFrame[];
  current: CurrentFrame;
  transform: Transform;
};

export function decodeViewState(input: string, sceneIndex: SceneIndex): DecodeResult {
  let str = input;
  if (str.startsWith('#')) str = str.slice(1);
  const dot = str.indexOf('.');
  if (dot < 0) throw new UrlCodecError('corrupt');
  const version = str.slice(0, dot);
  if (version !== 'v1') throw new UrlCodecError('version');
  const payload = str.slice(dot + 1);
  let bytes: Uint8Array;
  try {
    bytes = base64UrlToBytes(payload);
  } catch {
    throw new UrlCodecError('corrupt');
  }
  if (bytes.length < 2 + 9 + 12) throw new UrlCodecError('corrupt');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0;
  if (dv.getUint8(p) !== VERSION) throw new UrlCodecError('version');
  p += 1;
  const n = dv.getUint8(p);
  p += 1;
  if (n > MAX_PATH_DEPTH) throw new UrlCodecError('depth');
  const expected = 2 + n * 13 + 9 + 12;
  if (bytes.length < expected) throw new UrlCodecError('corrupt');
  const path: PathFrame[] = [];
  for (let i = 0; i < n; i++) {
    const idx = dv.getUint8(p);
    p += 1;
    if (idx >= sceneIndex.list.length) throw new UrlCodecError('scene');
    const lo = dv.getUint32(p, true);
    p += 4;
    const hi = dv.getUint32(p, true);
    p += 4;
    const u = dv.getUint16(p, true);
    p += 2;
    const v = dv.getUint16(p, true);
    p += 2;
    path.push({
      sceneId: sceneIndex.list[idx]!,
      seed: makeSeed(lo, hi),
      zoomOutUV: [u / 65535, v / 65535],
    });
  }
  const curIdx = dv.getUint8(p);
  p += 1;
  if (curIdx >= sceneIndex.list.length) throw new UrlCodecError('scene');
  const curLo = dv.getUint32(p, true);
  p += 4;
  const curHi = dv.getUint32(p, true);
  p += 4;
  const tx = dv.getFloat32(p, true);
  p += 4;
  const ty = dv.getFloat32(p, true);
  p += 4;
  const tz = dv.getFloat32(p, true);
  return {
    path,
    current: { sceneId: sceneIndex.list[curIdx]!, seed: makeSeed(curLo, curHi) },
    transform: { x: tx, y: ty, zoom: tz },
  };
}

import type { SeedPair } from './seed';
import { asU32, makeSeed } from './seed';

/**
 * Deterministic 64-bit hash, JS-only, no wasm. Mixes inputs through a
 * splitmix64-style finalizer composed of two u32 chunks. Output is identical
 * across browsers and Node since we operate purely on `Math.imul` + bit ops.
 */
function mix32(x: number): number {
  x = asU32(x);
  x = asU32(x ^ (x >>> 16));
  x = asU32(Math.imul(x, 0x7feb352d));
  x = asU32(x ^ (x >>> 15));
  x = asU32(Math.imul(x, 0x846ca68b));
  x = asU32(x ^ (x >>> 16));
  return x;
}

function combine(lo: number, hi: number, x: number): readonly [number, number] {
  // Mix x into both halves with different constants to avoid correlation.
  const nlo = mix32(asU32(lo ^ Math.imul(x, 0x9e3779b1)));
  const nhi = mix32(asU32(hi ^ Math.imul(x, 0x85ebca77)));
  // Cross-feed lo into hi and vice versa for full 64-bit avalanche.
  return [asU32(nlo ^ Math.imul(nhi, 0xc2b2ae3d)), asU32(nhi ^ Math.imul(nlo, 0x27d4eb2f))];
}

/** Hash a sequence of u32 values into a 64-bit SeedPair. */
export function hashU32s(inputs: ReadonlyArray<number>): SeedPair {
  let lo = 0xdeadbeef;
  let hi = 0x9e3779b9;
  for (const v of inputs) {
    [lo, hi] = combine(lo, hi, asU32(v));
  }
  return makeSeed(lo, hi);
}

/** Hash a SeedPair together with extra u32 inputs to derive a new SeedPair. */
export function hashSeed(parent: SeedPair, ...extras: number[]): SeedPair {
  return hashU32s([parent[0], parent[1], ...extras.map(asU32)]);
}

/** Hash a parent seed with a (u, v) point in [0,1]^2 quantized to u16 grid. */
export function hashSeedUV(parent: SeedPair, uv: readonly [number, number]): SeedPair {
  const u = Math.max(0, Math.min(65535, Math.round(uv[0] * 65535)));
  const v = Math.max(0, Math.min(65535, Math.round(uv[1] * 65535)));
  const packed = ((u & 0xffff) << 16) | (v & 0xffff);
  return hashSeed(parent, packed);
}

/** Reduce a SeedPair to a small integer index in [0, modulus). */
export function seedToIndex(seed: SeedPair, modulus: number): number {
  if (modulus <= 0) throw new Error('seedToIndex: modulus must be positive');
  // Mix both halves to avoid bias toward low bits of either chunk alone.
  const m = mix32(asU32(seed[0] ^ Math.imul(seed[1], 0x85ebca6b)));
  return m % modulus;
}

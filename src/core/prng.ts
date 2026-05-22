import type { SeedPair } from './seed';

/**
 * mulberry32 PRNG. Public domain. Deterministic and fast.
 * Returns a function that, when called, yields a uniform float in [0, 1).
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function rand(): number {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Create a PRNG from a 64-bit SeedPair by XOR-folding into a 32-bit seed. */
export function prngFromSeed(seed: SeedPair): () => number {
  return mulberry32((seed[0] ^ seed[1]) >>> 0);
}

/** Uniform float in [min, max). */
export function rangeFloat(rand: () => number, min: number, max: number): number {
  return min + rand() * (max - min);
}

/** Uniform integer in [min, max]. */
export function rangeInt(rand: () => number, min: number, max: number): number {
  return Math.floor(min + rand() * (max - min + 1));
}

/** Pick a uniformly-random element from a non-empty array. */
export function pick<T>(rand: () => number, arr: ReadonlyArray<T>): T {
  if (arr.length === 0) throw new Error('pick: empty array');
  return arr[Math.floor(rand() * arr.length)]!;
}

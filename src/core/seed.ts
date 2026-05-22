/**
 * 64-bit deterministic seed represented as a pair of u32 (lo, hi).
 *
 * GLSL ES 3.00 does not have native 64-bit integers, so we keep seeds as a
 * pair of u32 values that can be uploaded as a `uvec2` uniform without any
 * lossy conversion.
 */
export type SeedPair = readonly [number, number];

const U32_MASK = 0xffffffff;

export function asU32(n: number): number {
  return n >>> 0;
}

export function makeSeed(lo: number, hi: number): SeedPair {
  return [asU32(lo), asU32(hi)] as const;
}

/** Returns a pseudo-random SeedPair from `Math.random` (non-deterministic). */
export function randomSeed(): SeedPair {
  const lo = Math.floor(Math.random() * (U32_MASK + 1));
  const hi = Math.floor(Math.random() * (U32_MASK + 1));
  return makeSeed(lo, hi);
}

export function seedToHex(seed: SeedPair): string {
  const hi = seed[1].toString(16).padStart(8, '0');
  const lo = seed[0].toString(16).padStart(8, '0');
  return hi + lo;
}

export function seedFromHex(hex: string): SeedPair {
  const clean = hex.replace(/^0x/i, '').padStart(16, '0').slice(-16);
  const hi = parseInt(clean.slice(0, 8), 16);
  const lo = parseInt(clean.slice(8, 16), 16);
  return makeSeed(lo, hi);
}

export function seedEquals(a: SeedPair, b: SeedPair): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

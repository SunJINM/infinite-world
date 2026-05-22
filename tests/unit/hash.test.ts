import { describe, it, expect } from 'vitest';
import { hashU32s, hashSeed, hashSeedUV, seedToIndex } from '../../src/core/hash';
import { makeSeed, seedEquals } from '../../src/core/seed';

describe('hashU32s', () => {
  it('is deterministic', () => {
    const a = hashU32s([1, 2, 3]);
    const b = hashU32s([1, 2, 3]);
    expect(a).toEqual(b);
  });

  it('differs for different inputs', () => {
    const a = hashU32s([1, 2, 3]);
    const b = hashU32s([1, 2, 4]);
    expect(seedEquals(a, b)).toBe(false);
  });

  it('returns valid u32 pair', () => {
    const s = hashU32s([42, 0xffffffff, 0x80000000]);
    expect(s[0]).toBe(s[0] >>> 0);
    expect(s[1]).toBe(s[1] >>> 0);
  });
});

describe('hashSeed', () => {
  it('chains seeds deterministically', () => {
    const root = makeSeed(0xdeadbeef, 0xcafebabe);
    const a = hashSeed(root, 1);
    const b = hashSeed(root, 1);
    expect(a).toEqual(b);
    const c = hashSeed(root, 2);
    expect(seedEquals(a, c)).toBe(false);
  });
});

describe('hashSeedUV', () => {
  it('quantizes UV to 16-bit grid', () => {
    const root = makeSeed(123, 456);
    // Two UVs that round to the same 16-bit cell should hash identically.
    const a = hashSeedUV(root, [0.3, 0.7]);
    const b = hashSeedUV(root, [0.3 + 1e-7, 0.7 + 1e-7]);
    expect(a).toEqual(b);
    // A UV that rounds differently produces a different seed.
    const c = hashSeedUV(root, [0.30002, 0.7]);
    expect(seedEquals(a, c)).toBe(false);
  });

  it('clamps out-of-range UVs', () => {
    const root = makeSeed(0, 0);
    // Should not throw, should produce a valid result.
    const s = hashSeedUV(root, [-0.5, 1.5]);
    expect(s[0]).toBe(s[0] >>> 0);
    expect(s[1]).toBe(s[1] >>> 0);
  });
});

describe('seedToIndex', () => {
  it('returns a value in [0, modulus)', () => {
    const root = makeSeed(0xaaaaaaaa, 0x55555555);
    for (let m = 1; m < 20; m++) {
      const idx = seedToIndex(root, m);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(m);
    }
  });

  it('distributes roughly uniformly', () => {
    const modulus = 10;
    const counts = new Array<number>(modulus).fill(0);
    for (let i = 0; i < 10000; i++) {
      const seed = hashU32s([i, i * 7, i * 13]);
      counts[seedToIndex(seed, modulus)]!++;
    }
    // Each bucket should hold roughly 1000; allow 25% deviation.
    for (const c of counts) {
      expect(c).toBeGreaterThan(700);
      expect(c).toBeLessThan(1300);
    }
  });
});

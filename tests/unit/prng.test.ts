import { describe, it, expect } from 'vitest';
import { mulberry32, prngFromSeed, rangeFloat, rangeInt, pick } from '../../src/core/prng';
import { makeSeed } from '../../src/core/seed';

describe('mulberry32', () => {
  it('is deterministic for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 20; i++) {
      expect(a()).toBe(b());
    }
  });

  it('produces different output for different seeds', () => {
    const a = mulberry32(42);
    const b = mulberry32(43);
    const aOut = Array.from({ length: 10 }, () => a());
    const bOut = Array.from({ length: 10 }, () => b());
    expect(aOut).not.toEqual(bOut);
  });

  it('returns values in [0, 1)', () => {
    const r = mulberry32(123);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('prngFromSeed', () => {
  it('derives a deterministic stream from a SeedPair', () => {
    const a = prngFromSeed(makeSeed(0x12345678, 0x9abcdef0));
    const b = prngFromSeed(makeSeed(0x12345678, 0x9abcdef0));
    expect(a()).toBe(b());
    expect(a()).toBe(b());
  });
});

describe('range helpers', () => {
  it('rangeFloat bounds', () => {
    const r = mulberry32(1);
    for (let i = 0; i < 100; i++) {
      const v = rangeFloat(r, 10, 20);
      expect(v).toBeGreaterThanOrEqual(10);
      expect(v).toBeLessThan(20);
    }
  });

  it('rangeInt is inclusive on both ends', () => {
    const r = mulberry32(2);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const v = rangeInt(r, 0, 5);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(5);
      seen.add(v);
    }
    expect(seen.size).toBe(6);
  });

  it('pick returns an element of the input', () => {
    const r = mulberry32(3);
    const arr = ['a', 'b', 'c', 'd'];
    for (let i = 0; i < 50; i++) {
      const v = pick(r, arr);
      expect(arr).toContain(v);
    }
  });
});

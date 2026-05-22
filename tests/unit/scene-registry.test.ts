import { describe, it, expect } from 'vitest';
import { SCENE_TABLE, SCENE_INDEX, SCENE_IDS, defaultResolveChild } from '../../src/scenes';
import { hashU32s } from '../../src/core/hash';

describe('scene registry', () => {
  it('has unique scene ids', () => {
    const ids = SCENE_TABLE.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('SCENE_INDEX agrees with SCENE_TABLE', () => {
    for (const s of SCENE_TABLE) {
      expect(SCENE_INDEX.get(s.id)).toBe(s);
    }
    expect(SCENE_INDEX.size).toBe(SCENE_TABLE.length);
  });

  it('SCENE_IDS list matches table order', () => {
    SCENE_IDS.forEach((id, i) => {
      expect(SCENE_TABLE[i]!.id).toBe(id);
    });
  });

  it('every scene declares a non-empty shader source', () => {
    for (const s of SCENE_TABLE) {
      expect(typeof s.shaderSource).toBe('string');
      expect(s.shaderSource.length).toBeGreaterThan(100);
    }
  });

  it('defaultResolveChild distributes across all scenes for random seeds', () => {
    const counts = new Map<string, number>();
    for (const id of SCENE_IDS) counts.set(id, 0);
    for (let i = 0; i < 5000; i++) {
      const childSeed = hashU32s([i, i * 31, i * 1009]);
      const id = defaultResolveChild(childSeed, childSeed);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    for (const c of counts.values()) {
      expect(c).toBeGreaterThan(100);
    }
  });
});

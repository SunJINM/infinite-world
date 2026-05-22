import geometric from './geometric/meta';
import cosmos from './cosmos/meta';
import cellular from './cellular/meta';
import type { SceneModule } from './types';
import type { SceneId } from '../core/view-state';
import type { SeedPair } from '../core/seed';
import { seedToIndex } from '../core/hash';

/**
 * Ordered list of scenes. The position is used by the URL codec to identify
 * scenes on the wire — appending is safe, reordering or removing is a
 * breaking change for previously-shared URLs.
 */
export const SCENE_TABLE: ReadonlyArray<SceneModule> = [geometric, cosmos, cellular];

export const SCENE_INDEX: ReadonlyMap<SceneId, SceneModule> = new Map(
  SCENE_TABLE.map((s) => [s.id, s] as const),
);

export const SCENE_IDS: ReadonlyArray<SceneId> = SCENE_TABLE.map((s) => s.id);

/** Default child-scene resolver: pick by hash of child seed modulo table size. */
export function defaultResolveChild(_parentSeed: SeedPair, childSeed: SeedPair): SceneId {
  const idx = seedToIndex(childSeed, SCENE_TABLE.length);
  return SCENE_TABLE[idx]!.id;
}

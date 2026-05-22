import type { SceneId } from '../core/view-state';
import type { TransitionKind } from '../renderer/transition';

export type SceneComplexity = 'light' | 'medium' | 'heavy';

export type SceneModule = {
  id: SceneId;
  name: string;
  complexityClass: SceneComplexity;
  preferredTransitions?: ReadonlyArray<TransitionKind>;
  /** Final fragment shader source (after vite-plugin-glsl resolves #includes). */
  shaderSource: string;
};

export function defineScene(mod: SceneModule): SceneModule {
  return mod;
}

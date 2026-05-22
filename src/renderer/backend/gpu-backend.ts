/**
 * GPU backend abstraction. Renderer code targets this interface only.
 * v1 ships a WebGL2 implementation; a WebGPU implementation can land later
 * without touching upper layers.
 */

export type UniformValue =
  | number
  | readonly [number, number]
  | readonly [number, number, number]
  | readonly [number, number, number, number]
  | Float32Array;

export type Uniforms = Record<string, UniformValue>;

export interface CompiledShader {
  readonly id: string;
}

export interface FBO {
  readonly id: string;
  width: number;
  height: number;
}

export interface GPUBackend {
  init(canvas: HTMLCanvasElement): Promise<void>;
  resize(width: number, height: number): void;
  compile(id: string, fragmentSource: string): CompiledShader;
  createFBO(id: string, width: number, height: number): FBO;
  resizeFBO(fbo: FBO, width: number, height: number): void;
  /** Render a fullscreen pass with the given shader. target=null means default framebuffer. */
  drawFullscreen(shader: CompiledShader, uniforms: Uniforms, target?: FBO | null): void;
  /** Render a fullscreen transition pass with two FBO textures bound. */
  drawTransition(
    shader: CompiledShader,
    fromFBO: FBO,
    toFBO: FBO,
    uniforms: Uniforms,
    target?: FBO | null,
  ): void;
  destroy(): void;
}

import type {
  CompiledShader,
  FBO,
  GPUBackend,
  Uniforms,
  UniformValue,
} from './gpu-backend';

/**
 * Vertex shader is shared across all fragment shaders: a fullscreen triangle
 * trick — three vertices large enough to cover the whole viewport with one
 * draw call and no degenerate UVs at the screen edges.
 */
const VERTEX_SRC = `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  // Fullscreen triangle.
  vec2 pos = vec2(
    float((gl_VertexID & 1) * 4) - 1.0,
    float((gl_VertexID & 2) * 2) - 1.0
  );
  vUV = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}`;

type ShaderRecord = {
  program: WebGLProgram;
  uniformLocs: Map<string, WebGLUniformLocation | null>;
};

type FBORecord = FBO & {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
};

export class WebGL2Backend implements GPUBackend {
  private gl!: WebGL2RenderingContext;
  private vao!: WebGLVertexArrayObject;
  private vertShader!: WebGLShader;
  private shaders = new Map<string, ShaderRecord>();
  private fbos = new Map<string, FBORecord>();
  private canvasWidth = 0;
  private canvasHeight = 0;

  async init(canvas: HTMLCanvasElement): Promise<void> {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 not supported in this browser.');
    }
    this.gl = gl;
    this.vao = gl.createVertexArray()!;
    this.vertShader = compileGLShader(gl, gl.VERTEX_SHADER, VERTEX_SRC);
  }

  resize(width: number, height: number): void {
    this.canvasWidth = width;
    this.canvasHeight = height;
    const c = this.gl.canvas as HTMLCanvasElement;
    c.width = width;
    c.height = height;
  }

  compile(id: string, fragmentSource: string): CompiledShader {
    const existing = this.shaders.get(id);
    if (existing) return { id };

    const gl = this.gl;
    const finalFrag = ensureVersionDirective(fragmentSource);
    const frag = compileGLShader(gl, gl.FRAGMENT_SHADER, finalFrag);
    const program = gl.createProgram()!;
    gl.attachShader(program, this.vertShader);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) ?? '(no log)';
      gl.deleteProgram(program);
      gl.deleteShader(frag);
      throw new ShaderCompileError(`Link failed for ${id}: ${log}`, finalFrag);
    }
    gl.deleteShader(frag);
    const uniformLocs = new Map<string, WebGLUniformLocation | null>();
    this.shaders.set(id, { program, uniformLocs });
    return { id };
  }

  createFBO(id: string, width: number, height: number): FBO {
    const existing = this.fbos.get(id);
    if (existing) {
      this.resizeFBO(existing, width, height);
      return existing;
    }
    const gl = this.gl;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture,
      0,
    );
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`FBO ${id} incomplete: status=${status}`);
    }
    const record: FBORecord = { id, width, height, framebuffer, texture };
    this.fbos.set(id, record);
    return record;
  }

  resizeFBO(fbo: FBO, width: number, height: number): void {
    const rec = this.fbos.get(fbo.id);
    if (!rec) return;
    if (rec.width === width && rec.height === height) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, rec.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    rec.width = width;
    rec.height = height;
    (fbo as FBORecord).width = width;
    (fbo as FBORecord).height = height;
  }

  drawFullscreen(shader: CompiledShader, uniforms: Uniforms, target: FBO | null = null): void {
    const gl = this.gl;
    const rec = this.shaders.get(shader.id);
    if (!rec) throw new Error(`Shader not compiled: ${shader.id}`);
    const tgt = target as FBORecord | null;
    if (tgt) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, tgt.framebuffer);
      gl.viewport(0, 0, tgt.width, tgt.height);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvasWidth, this.canvasHeight);
    }
    gl.useProgram(rec.program);
    this.applyUniforms(rec, uniforms);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  drawTransition(
    shader: CompiledShader,
    fromFBO: FBO,
    toFBO: FBO,
    uniforms: Uniforms,
    target: FBO | null = null,
  ): void {
    const gl = this.gl;
    const rec = this.shaders.get(shader.id);
    if (!rec) throw new Error(`Shader not compiled: ${shader.id}`);
    gl.useProgram(rec.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, (fromFBO as FBORecord).texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, (toFBO as FBORecord).texture);
    const augmented = { ...uniforms, uFromTex: 0, uToTex: 1 } as Uniforms;
    this.applyUniforms(rec, augmented);
    const tgt = target as FBORecord | null;
    if (tgt) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, tgt.framebuffer);
      gl.viewport(0, 0, tgt.width, tgt.height);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvasWidth, this.canvasHeight);
    }
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy(): void {
    const gl = this.gl;
    for (const rec of this.shaders.values()) {
      gl.deleteProgram(rec.program);
    }
    this.shaders.clear();
    for (const rec of this.fbos.values()) {
      gl.deleteFramebuffer(rec.framebuffer);
      gl.deleteTexture(rec.texture);
    }
    this.fbos.clear();
    gl.deleteShader(this.vertShader);
    gl.deleteVertexArray(this.vao);
  }

  private applyUniforms(rec: ShaderRecord, uniforms: Uniforms): void {
    const gl = this.gl;
    for (const name in uniforms) {
      let loc = rec.uniformLocs.get(name);
      if (loc === undefined) {
        loc = gl.getUniformLocation(rec.program, name);
        rec.uniformLocs.set(name, loc);
      }
      if (loc === null) continue;
      const value = uniforms[name] as UniformValue;
      setUniform(gl, loc, value, name);
    }
  }
}

function setUniform(
  gl: WebGL2RenderingContext,
  loc: WebGLUniformLocation,
  value: UniformValue,
  name: string,
): void {
  if (typeof value === 'number') {
    gl.uniform1f(loc, value);
    return;
  }
  if (value instanceof Float32Array) {
    if (value.length === 2) gl.uniform2fv(loc, value);
    else if (value.length === 3) gl.uniform3fv(loc, value);
    else if (value.length === 4) gl.uniform4fv(loc, value);
    else gl.uniform1fv(loc, value);
    return;
  }
  if (Array.isArray(value) || (value as ArrayLike<number>).length !== undefined) {
    const arr = value as ArrayLike<number>;
    // uvec2 uniforms (uSeed) are encoded as a length-2 tuple; we detect by
    // naming convention: uniforms starting with "uSeed" use uniform2ui.
    if (arr.length === 2) {
      if (name === 'uSeed' || name.endsWith('Seed')) {
        gl.uniform2ui(loc, arr[0]! >>> 0, arr[1]! >>> 0);
        return;
      }
      gl.uniform2f(loc, arr[0]!, arr[1]!);
      return;
    }
    if (arr.length === 3) {
      gl.uniform3f(loc, arr[0]!, arr[1]!, arr[2]!);
      return;
    }
    if (arr.length === 4) {
      gl.uniform4f(loc, arr[0]!, arr[1]!, arr[2]!, arr[3]!);
      return;
    }
  }
  // Integer scalars (e.g. sampler bindings) — encode as int when small whole.
  // We fall through here only if the uniform shape didn't match above.
  if (typeof value === 'number') {
    gl.uniform1i(loc, value);
  }
}

function compileGLShader(gl: WebGL2RenderingContext, type: GLenum, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? '(no log)';
    gl.deleteShader(shader);
    throw new ShaderCompileError(`Compile failed: ${log}`, source);
  }
  return shader;
}

function ensureVersionDirective(src: string): string {
  if (src.trimStart().startsWith('#version')) return src;
  return `#version 300 es\nprecision highp float;\nprecision highp int;\n${src}`;
}

export class ShaderCompileError extends Error {
  constructor(message: string, public readonly source: string) {
    super(message);
  }
}

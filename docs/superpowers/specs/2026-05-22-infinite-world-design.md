# Infinite World 设计文档

| 项 | 值 |
|---|---|
| 项目名 | infinite-world |
| 文档日期 | 2026-05-22 |
| 版本 | v1.0（设计阶段） |
| 远程仓库 | https://github.com/SunJINM/infinite-world.git |
| 文档作者 | 与 Claude（Sonnet/Opus 协作）共同设计 |
| 状态 | 设计阶段，待用户确认 |

---

## 0. 项目愿景

> **一个可无限深入的程序生成宇宙浏览器。**
> 用户用鼠标在画布上拖动平移、滚轮缩放，每当缩放达到阈值就"穿透"进入下一层世界。每一层都是风格迥异的程序生成场景——宇宙、细胞、城市、后室、机械、抽象、恐怖……同一坐标永远生成同一世界，可通过 URL 分享给他人。

**作品定位**：不是 demo，是认真做的视觉作品。视觉天花板与帧率流畅性是第一优先级。

---

## 1. 需求决策汇总（已锁定）

| 维度 | 决策 | 影响 |
|---|---|---|
| 用户模式 | 单人前端为主，后端扩展点预留 | 全静态部署；View State 旁挂 RemoteOverlay 适配后续接入 |
| 目标平台 | 仅桌面浏览器（最新 Chrome/Edge/Firefox/Safari） | 不做触屏适配；可放手用 WebGL2 高级特性 |
| 交互模型 | 纯观察（拖动+缩放） | 场景模块只负责渲染，不需事件分发系统 |
| 音频 | v1 静默 | 不引入音频子系统 |
| 规模与时间线 | 8-10 周，10 种场景 + 打磨 | M1-M4 分布详见 §9 |
| 许可 | 开源 MIT，GitHub 公开仓库 | 依赖全部使用 MIT 或类 MIT 许可；文档/贡献指南齐全 |
| 缩放语义 | 分层穿越，可双向（栈模型） | View State 是路径栈，不是单一坐标 |
| 状态分享 | URL 包含完整路径+视图 | 自定义紧凑编码 → base64url |
| 渲染技术 | regl + GLSL fragment shader 为一等公民 | 每个场景核心是一个 shader |
| WebGPU | 预留升级路径，不在 v1 实现 | 抽象 GPU 后端接口，WebGL2 是当前实现 |
| 纹理输入 | 允许 noise 预计算纹理作为 shader 输入 | 提供共享 noise 纹理生成器；严格确定性 |
| 性能 HUD | Dev 模式显示，生产模式隐藏 | 通过 build flag 控制 |

---

## 2. 系统架构

### 2.1 模块分层

```
┌──────────────────────────────────────────────────────────────┐
│  UI 层（独立 DOM 树，Preact）                                │
│  - HUD (坐标/深度/场景名)                                    │
│  - Share Dialog (复制 URL / 二维码 / 预览)                   │
│  - Perf Panel (dev only)                                     │
└────────────────────────┬─────────────────────────────────────┘
                         │ 订阅 ViewStateStore（只读）
┌────────────────────────┴─────────────────────────────────────┐
│  Application Core（无 UI 框架，命令式）                      │
│                                                               │
│  ┌──────────────┐   ┌──────────────┐   ┌────────────────┐   │
│  │  Input       │→  │  View State  │←→ │  URL Codec     │   │
│  │  Controller  │   │  Store       │   │                │   │
│  └──────────────┘   └──────┬───────┘   └────────────────┘   │
│                            │                                  │
│                            │ 通知刷新                         │
│                            ↓                                  │
│                     ┌──────────────┐                          │
│                     │  Renderer    │ ─→ Scene Registry        │
│                     │  Main Loop   │      ↓                   │
│                     └──────┬───────┘    Scene Modules         │
│                            │            { meta, shader }      │
│                            ↓                                  │
│                     ┌──────────────┐                          │
│                     │ regl + FBO + │ ←─ Shared GLSL Chunks    │
│                     │ Transition   │    (noise/sdf/palette)   │
│                     └──────┬───────┘                          │
└────────────────────────────┼─────────────────────────────────┘
                             ↓
                      ┌────────────┐
                      │  <canvas>  │  WebGL2
                      └────────────┘

┌──────────────────────────────────────────────────────────────┐
│  Cross-cutting：PRNG/Hash · Perf Monitor · Logger            │
└──────────────────────────────────────────────────────────────┘
```

### 2.2 一帧的生命周期

```
[1] requestAnimationFrame tick
[2] InputController 消化输入事件（鼠标 dx/dy → pan，wheel → zoom）
[3] 阈值判定（zoom 越界 → push/pop layer）
[4] 更新 ViewStateStore
[5] ViewStateStore 变更 → 节流写回 URL hash
[6] Renderer 读 ViewState，从 Registry 获取当前 scene shader
[7] regl 绑定 shader，传 uniforms（camera、time、seed、viewport）
[8] 全屏 pass 渲染到 canvas（穿越中：双 FBO + transition shader 合成）
[9] PerfMonitor 采样帧时间
[10] HUD 仅在 ViewState 真变化时重渲染（外部 store 订阅，绕过 reconciler）
```

### 2.3 关键架构原则

1. **主舞台与 UI 物理隔离**：canvas 由 Renderer 直接控制，HUD 是独立 DOM 根。UI 框架的 reconciler 永远不进入 60fps 路径。
2. **View State 是单一事实源**：所有模块（Renderer/URL/HUD/将来的后端）都从它读，互相不直连。便于将来加多人时只接 ViewState 一个口。
3. **场景是数据，不是代码分支**：Renderer 不知道有哪些场景，只问 Registry "当前 seed 路径下用哪个 shader"。新场景 = 加一个目录，零侵入。
4. **PRNG/Hash 是纯函数库**：任何模块都能调用，输入相同永远输出相同。URL 可分享的根基。
5. **后端预留口**：将来加多人/留言，只需要在 ViewState 旁边挂一个 `RemoteOverlay` 订阅当前路径，往 HUD 里塞数据。Core 不动。
6. **GPU 后端抽象**：渲染层与 WebGL2 解耦，提供 `GPUBackend` 接口，未来添加 `WebGPUBackend` 不需改 Renderer 上层。

---

## 3. 核心数据模型

### 3.1 View State

```typescript
// 已穿越完成的祖先层——保存"从哪个点穿入下一层"的信息
type PathFrame = {
  sceneId: SceneId;       // 场景类型 ID（如 'cosmos'）
  seed: SeedPair;         // 64 位种子，GLSL 中作为 uvec2 传入
  zoomOutUV: [number, number]; // [0,1]，在此层中"穿入下一层时所在的视图中心 UV"，
                                // 也是从下层退回时该回到的位置
};

// 当前层（top of stack）——尚未发生进一步穿越，不需要 zoomOutUV
type CurrentFrame = {
  sceneId: SceneId;
  seed: SeedPair;
};

type SeedPair = readonly [number, number]; // 两个 u32，组合表示 u64

type Transform = {
  x: number;     // 视图中心在当前层世界坐标系中的 x ∈ [0,1]
  y: number;     // 视图中心在当前层世界坐标系中的 y ∈ [0,1]
  zoom: number;  // 1.0 = 整层占满屏；> 1 放大，< 1 缩小
};

type ViewState = {
  path: ReadonlyArray<PathFrame>;   // 祖先链
  current: CurrentFrame;            // 当前层
  transform: Transform;
  transition: TransitionState | null; // 穿越动画中时非 null
};

type TransitionState = {
  direction: 'in' | 'out';
  progress: number;       // 0..1
  fromSceneId: SceneId;   // 转出的层的 scene
  fromSeed: SeedPair;
  toSceneId: SceneId;
  toSeed: SeedPair;
  startedAt: number;      // performance.now()
};
```

### 3.2 PRNG 链

种子链确保任何路径都可重现：

```
root_seed (来自 URL 起始种子或随机生成)
    │
    │ hash(root_seed, entry_uv_0_quantized) → 64-bit
    ↓
seed_0 → 场景类型选择: scene_id_0 = sceneTable[seed_0 mod sceneTable.length]
    │
    │ hash(seed_0, entry_uv_1_quantized) → 64-bit
    ↓
seed_1 → scene_id_1
    │
    ↓
...
```

**Hash 函数**：xxhash64（由 xxhash-wasm 提供，纯 MIT，性能极佳）
**PRNG（场景内部用）**：mulberry32（Public Domain，从 seed_n 派生）
**entry_uv 量化**：浮点不可靠地哈希，量化到 16-bit 网格（65536×65536 个可穿越点/层），保证 URL 编码与浏览器精度都稳定

### 3.3 GLSL 中的 Seed 传递

GLSL ES 3.0 不原生支持 64-bit 整数。约定：

```glsl
uniform uvec2 uSeed;     // 两个 u32 拼成的 64-bit 种子
uniform vec3 uCamera;    // (x, y, zoom)
uniform vec2 uViewport;  // 视口宽高（像素）
uniform float uTime;     // 启动后的秒数（用于动态场景）

// 共享的 hash 函数：(uvec2 seed, vec2 worldPos) → 0..1 float
float hashCoord(uvec2 seed, vec2 p) { /* PCG 风格 */ }
```

---

## 4. 渲染引擎

### 4.1 主循环

```typescript
function frame(now: number) {
  perf.beginFrame(now);

  input.flush(now);                    // 消化输入事件
  viewState.tick(input.delta);         // 更新 transform
  detectLayerTransition(viewState);    // 检查阈值 → push/pop

  if (viewState.transition) {
    renderTransition(viewState);       // 双 FBO 合成
  } else {
    renderSingle(viewState);           // 直接全屏 pass
  }

  perf.endFrame();
  requestAnimationFrame(frame);
}
```

### 4.2 渲染路径

**普通帧**（无过渡）：

```
全屏三角形 → 当前 scene 的 fragment shader → canvas
```

**过渡帧**（push 或 pop 进行中）：

```
              ┌─→ FBO_A: render fromFrame.scene
              │
渲染阶段 ─────┤
              │
              └─→ FBO_B: render toFrame.scene

合成阶段:     [FBO_A, FBO_B] → transition shader → canvas
              transition shader 内部用 progress 做溶解/缩放/扭曲
```

### 4.3 GPU 后端抽象

```typescript
interface GPUBackend {
  init(canvas: HTMLCanvasElement): Promise<void>;
  createFBO(width: number, height: number): FBO;
  compileShader(source: string, defines: Record<string, string>): Shader;
  drawFullscreen(shader: Shader, uniforms: Record<string, any>, target?: FBO): void;
  destroy(): void;
}

// v1 实现
class WebGL2Backend implements GPUBackend { /* regl-backed */ }

// v2 可选实现（不在 8-10 周内）
// class WebGPUBackend implements GPUBackend { ... }
```

Renderer 上层只依赖 `GPUBackend` 接口。

### 4.4 性能预算（每帧 16.67ms @ 60fps）

| 阶段 | 目标耗时 | 备注 |
|---|---|---|
| JS（input/state/codec） | < 2 ms | 节流策略：URL 写入降频到 4Hz |
| GPU（shader pass） | < 12 ms | 全屏单 pass；过渡帧 ×2 + 合成 |
| 浏览器开销 + 余量 | 2.67 ms | |

**目标硬件**：
- 基线：Intel UHD 620 集显，1920×1080，60fps
- 推荐：独显笔记本，2560×1440，60fps
- 拉伸：RTX/M2 系列，3840×2160，60fps

### 4.5 性能保护机制

- **自适应分辨率**：检测到连续 5 帧 > 18ms 时降低 internal render scale（0.85 / 0.75 / 0.66）
- **过渡帧降级**：过渡过程中如果掉帧严重，简化 transition shader 到纯 alpha 混合
- **shader 复杂度声明**：每个 scene 在 meta 中声明 `complexityClass: 'light' | 'medium' | 'heavy'`，Renderer 据此调度
- **可见性暂停**：`document.visibilityState === 'hidden'` 时停止 rAF

---

## 5. 场景模块协议

### 5.1 目录结构

```
src/scenes/cosmos/
├── meta.ts          # 场景元数据、参数、缩放热点逻辑
├── shader.glsl      # 主 fragment shader
└── README.md        # 场景说明、视觉参考、参数文档
```

### 5.2 SceneModule 接口

```typescript
type SceneId = string; // 如 'cosmos' | 'cellular' | 'backrooms' | ...

type SceneModule = {
  id: SceneId;
  name: string;       // 用户可见的展示名（"星海" / "细胞" / "后室"）

  complexityClass: 'light' | 'medium' | 'heavy';

  // 偏好的过渡 shader 集合，从前到后是偏好顺序
  // 与对端场景取交集决定最终使用；空集回退到 'dissolve'
  preferredTransitions?: ReadonlyArray<'dissolve' | 'vortex' | 'tear'>;

  // 主着色器源码（GLSL ES 3.0）
  shaderSource: string;

  // 额外 uniforms（基础 uniforms 由引擎注入，不必声明）
  extraUniforms?: Record<string, UniformSpec>;

  // 可选：预计算纹理依赖
  textures?: TextureDependency[];

  // 缩放热点逻辑：放大到 entryUV 这一点，下一层会是什么场景？
  // 默认实现：hash(seed, entryUV) % sceneTable.length
  // 但场景可以覆盖：比如 cosmos 强制 zoom in 后是 cellular
  pickChildScene?: (parentSeed: SeedPair, entryUV: [number, number]) => SceneId;

  // 可选：场景退出时清理（释放纹理等）
  dispose?: () => void;
};

type UniformSpec =
  | { kind: 'float'; default: number }
  | { kind: 'vec2'; default: [number, number] }
  | { kind: 'vec3'; default: [number, number, number] }
  | { kind: 'vec4'; default: [number, number, number, number] };

type TextureDependency = {
  name: string;
  generator: 'simplex2d' | 'worley3d' | 'blueNoise' | 'static';
  size: 256 | 512 | 1024;
  staticPath?: string; // 仅 generator === 'static' 时
};
```

### 5.3 注册机制

```typescript
// src/scenes/index.ts
import cosmos from './cosmos/meta';
import cellular from './cellular/meta';
// ... 其他场景

export const SCENE_TABLE: SceneModule[] = [
  cosmos, cellular, metropolis, backrooms, ocular,
  verdant, circuitry, abyssal, clockwork, geometric,
];

export const SCENE_INDEX = new Map(SCENE_TABLE.map(s => [s.id, s]));

export function pickSceneByHash(seed: SeedPair): SceneModule {
  return SCENE_TABLE[hashToIndex(seed, SCENE_TABLE.length)];
}
```

新增场景 = 加一个目录 + 在 `SCENE_TABLE` 加一行。**零侵入**。

### 5.4 引擎注入的基础 uniforms（场景 shader 中可直接使用）

```glsl
// 自动注入，无需场景声明
uniform vec3 uCamera;       // (worldX, worldY, zoom)
uniform vec2 uViewport;     // (pxWidth, pxHeight)
uniform vec2 uMouse;        // 像素坐标，未来交互预留
uniform float uTime;        // 秒
uniform uvec2 uSeed;        // 当前层的 64-bit 种子
uniform float uTransition;  // 过渡进度 0..1，普通帧恒为 1

#include "../_shared/noise.glsl"
#include "../_shared/sdf.glsl"
#include "../_shared/palette.glsl"
#include "../_shared/camera.glsl"
```

### 5.5 共享 GLSL Chunks 库

`src/scenes/_shared/`：

| 文件 | 内容 |
|---|---|
| `noise.glsl` | hash21, hash22, snoise2d/3d, fbm, curlNoise, worley |
| `sdf.glsl` | sdSphere, sdBox, sdTorus, opUnion/opSubtract/opSmoothMin |
| `palette.glsl` | cosinePalette (Iñigo Quilez 配方)、blackbody、HSV↔RGB |
| `camera.glsl` | worldToUV, uvToWorld, applyCameraTransform |
| `raymarch.glsl` | 通用 raymarching 模板（heavy 场景用） |
| `prng.glsl` | hashCoord, rand21, rand22（与 CPU 端 PRNG 算法对齐） |

构建时通过 Vite 插件做 `#include` 解析。

### 5.6 场景实现规约

- shader 入口固定为 `void main()`，输出 `vec4 fragColor`
- 顶点 shader 由引擎统一提供（全屏三角形）
- 禁止使用 dFdx/dFdy 在性能敏感分支
- heavy 场景应支持 internal render scale 降级
- 每个场景必须有 README.md，说明视觉意图、调试参数、性能特性

---

## 6. 缩放穿越机制

### 6.1 阈值与状态机

```
当前层世界尺寸：归一化为 1.0 × 1.0（每层独立坐标系）
zoom 取值范围：[ZOOM_MIN, ZOOM_MAX] = [0.0625, 64]
                       │              │
                       │              └─→ 越过则触发 push（穿入下一层）
                       └─→ 越过且 path 非空，则触发 pop（退回上一层）
```

**Pan 行为**：
- 视图中心 (x, y) 必须保持可见区域留在 [0,1]² 内：
  - 可见区域宽度 = 1 / zoom（按宽度算；y 方向考虑画布宽高比）
  - 软夹钳：`x ∈ [min(0.5, visibleW/2), max(0.5, 1 - visibleW/2)]`
  - 当 zoom < 1（缩到比整层还小），pan 锁定到中心 (0.5, 0.5)
- 越靠近边界，pan 阻力指数增加（给"快到边界了"的体感）
- 横向"无限感"来自层深度，不来自横向延展。单层 [0,1]² 在 zoom=10 时已能让用户探索数十秒

**Zoom 焦点**：滚轮缩放以鼠标位置为焦点，让用户能"放大某个具体点"而不是单纯中心放大。


状态机：

```
        ┌────────────┐  zoom > ZOOM_PUSH (e.g. 48)   ┌──────────────┐
        │ EXPLORING  │ ───────────────────────────→  │ ENTERING     │
        │            │                                │ (transition  │
        │ (普通帧)   │ ←─────────────────────────────│  in progress)│
        └────┬───────┘  transition complete           └──────────────┘
             │
             │ zoom < ZOOM_POP (e.g. 0.083) AND path.length > 0
             ↓
        ┌────────────┐
        │ EXITING    │  transition complete  → EXPLORING（上一层）
        └────────────┘
```

### 6.2 过渡机制详解

**Push（穿入）**：
1. 用户 zoom 达到 ZOOM_PUSH，记录穿入点 entryUV（视图中心在当前层的 UV）
2. 计算 child seed = hash(currentSeed, quantize(entryUV))
3. 计算 child sceneId = parentScene.pickChildScene?.(...) ?? pickSceneByHash(childSeed)
4. 进入 ENTERING 状态：双 FBO，过渡时长 600ms
5. fromFBO 渲染父层（zoom 持续上升、视图聚焦到 entryUV）
6. toFBO 渲染子层（从 zoom = 0.4 开始向 1.0 收敛）
7. transition shader 用 progress 做径向缩放 + 溶解
8. 过渡结束：path.push(fromFrame)，current = toFrame，transform reset 到 (0, 0, 1.0)

**Pop（退出）**：
对称：恢复父层 transform 到当时的 entryUV，zoom 从 ZOOM_PUSH 衰减回触发出口前的值。

### 6.3 过渡 Shader 类型（可演进）

v1 提供三种 transition shader，按 fromScene/toScene 组合选择：

| 名称 | 效果 | 适用 |
|---|---|---|
| `dissolve` | 径向溶解 + 噪声蒙版 | 默认 |
| `vortex` | 漩涡扭曲 + 缩放 | 宇宙↔细胞类 |
| `tear` | 撕裂裂缝感 | 后室↔抽象类 |

选择逻辑：`fromScene.transitionOut + toScene.transitionIn` 偏好匹配；默认 `dissolve`。

### 6.4 路径压栈语义示例

初始：`path = []`, `current = { sceneId: 'cosmos', seed: 0xABCD... }`，transform 居中（x=0.5, y=0.5, zoom=1）

用户聚焦到 (0.2, 0.7) 放大穿入 → child seed 计算 → push：
```
path = [{ cosmos, 0xABCD..., zoomOutUV: [0.2, 0.7] }]
current = { cellular, 0x1234... }
transform = { x: 0.5, y: 0.5, zoom: 1.0 }   // 子层归一化重置
```

再穿入 (0.55, 0.1)：
```
path = [
  { cosmos,   0xABCD..., zoomOutUV: [0.2, 0.7] },
  { cellular, 0x1234..., zoomOutUV: [0.55, 0.1] },
]
current = { metropolis, 0x9988... }
transform = { x: 0.5, y: 0.5, zoom: 1.0 }
```

退出（缩到 ZOOM_POP 以下）：
```
const popped = path[path.length - 1];        // 上一层 PathFrame
current = { sceneId: popped.sceneId, seed: popped.seed };
path = path.slice(0, -1);
// 还原 transform：让 popped.zoomOutUV 出现在视图中心，zoom 取 ZOOM_PUSH 略下
transform = { x: popped.zoomOutUV[0], y: popped.zoomOutUV[1], zoom: 40 };
```

---

## 7. URL 状态编码

### 7.1 编码格式（紧凑二进制 → base64url）

```
URL hash: #v1.<base64url payload>

Payload binary layout (little-endian)：

[ 1 byte ]  version = 0x01
[ 1 byte ]  path_length N  (0..32，超出深度限制截断并提示)
[ N times ] PathFrame:
              [ 1 byte ]  scene_id_index  (索引到 SCENE_TABLE)
              [ 8 bytes ] seed (uvec2 little-endian)
              [ 4 bytes ] zoom_out_uv_quantized (u16 x 2)
[ 1 byte ]  current.scene_id_index
[ 8 bytes ] current.seed
[ 4 bytes ] transform.x (float32)
[ 4 bytes ] transform.y (float32)
[ 4 bytes ] transform.zoom (float32)
```

**容量计算**：
- 单层 PathFrame：13 bytes
- current 段：9 bytes，transform 段：12 bytes
- 32 层路径：32×13 + 9 + 12 + 2 = 439 bytes → base64url ≈ 587 chars
- 完全在 URL 长度限制内（IE/Edge 老限制 2083，现代浏览器 64k+）

### 7.2 失败/降级

| 失败模式 | 处理 |
|---|---|
| URL 缺失或为空 | 生成随机 root seed，path = [] |
| 版本号未知 | 回退到随机 seed，console.warn |
| 解码失败 | 回退到随机 seed，UI 提示"URL 无效，已生成新世界" |
| scene_id_index 超出 SCENE_TABLE | 等价于"未知版本"，回退 |

### 7.3 写入策略

- 节流：用户操作后 250ms 静止才更新 URL
- 使用 `history.replaceState`，不污染浏览器历史
- 提供"分享"按钮，主动复制当前 URL（含 OG 预览图，见 §10）

---

## 8. HUD/UI 与可访问性

### 8.1 HUD 元素（屏幕坐标）

```
┌─────────────────────────────────────────────────┐
│  Cosmos · Depth 2/∞     [seed: a4f8...]   [ⓘ]  │← 顶部状态栏
│                                                  │
│                                                  │
│            主画布（canvas）                       │
│                                                  │
│                                                  │
│  [← 退出]  zoom: 12.3x  pos: (0.34, -0.21)  [⌕] │← 底部控制栏
└─────────────────────────────────────────────────┘
```

- 顶部：当前场景名、深度（path.length + 1）、缩短 seed、信息按钮
- 底部：退出按钮（仅在深度 > 0 显示）、当前缩放、位置、分享按钮
- 所有 HUD 元素淡入淡出（鼠标静止 3s 后隐藏，移动时显现）

### 8.2 Share Dialog

```
┌─────────────────────────────────────┐
│  Share this view                    │
│                                     │
│  [ https://... ]   [Copy]           │
│                                     │
│  ┌─────────────────────────────┐   │
│  │                             │   │
│  │   OG 预览图 (1200x630)      │   │
│  │   含场景名 + 路径深度       │   │
│  │                             │   │
│  └─────────────────────────────┘   │
│                                     │
│  [Download PNG]      [QR Code]      │
└─────────────────────────────────────┘
```

OG 预览图实现：用一个隐藏的 FBO 渲染当前帧到 1200×630，叠加文字水印，导出 PNG。可异步生成。

### 8.3 Dev Perf Panel

仅在 `import.meta.env.DEV` 或带 `?perf` 查询参数时显示。

显示：
- FPS（最近 60 帧平均/最低）
- 帧耗时分解（JS / GPU / 总）
- 当前 scene id 与 complexityClass
- 内部 render scale 当前值
- 已缓存 FBO 数量
- 内存：texture 总占用估算

### 8.4 可访问性

- 所有按钮可键盘聚焦
- 提供键盘控制：方向键平移、`+`/`-` 缩放、Esc 退出深层
- HUD 文字符合 WCAG AA 对比度
- `prefers-reduced-motion` 时：transition 时长缩短到 200ms，禁用 vortex/tear，仅 dissolve
- canvas 不可访问，但提供 `aria-label="Infinite World canvas. Use mouse to drag and scroll to zoom."`

### 8.5 i18n

v1 仅英文（产品文本极少）；预留 i18n 结构（`src/ui/i18n.ts`），用 record 而非硬编码字符串。

---

## 9. 项目结构、构建、测试、CI

### 9.1 目录结构

```
infinite-world/
├── src/
│   ├── core/
│   │   ├── app.ts                # 应用入口与生命周期
│   │   ├── input.ts              # 鼠标/键盘事件
│   │   ├── view-state.ts         # ViewStateStore（带订阅）
│   │   ├── url-codec.ts          # 编解码
│   │   ├── prng.ts               # mulberry32
│   │   ├── hash.ts               # xxhash 封装
│   │   └── seed.ts               # SeedPair 工具
│   ├── renderer/
│   │   ├── engine.ts             # 主循环 + Renderer
│   │   ├── backend/
│   │   │   ├── gpu-backend.ts    # 接口
│   │   │   └── webgl2.ts         # regl 实现
│   │   ├── transition.ts         # 过渡逻辑
│   │   ├── shader-loader.ts      # #include 解析、shader 编译
│   │   └── texture-gen.ts        # 预计算纹理（noise/blue noise）
│   ├── scenes/
│   │   ├── index.ts              # SCENE_TABLE
│   │   ├── _shared/              # GLSL chunks
│   │   │   ├── noise.glsl
│   │   │   ├── sdf.glsl
│   │   │   ├── palette.glsl
│   │   │   ├── camera.glsl
│   │   │   ├── raymarch.glsl
│   │   │   └── prng.glsl
│   │   ├── cosmos/
│   │   │   ├── meta.ts
│   │   │   ├── shader.glsl
│   │   │   └── README.md
│   │   ├── cellular/ ...
│   │   ├── metropolis/ ...
│   │   ├── backrooms/ ...
│   │   ├── ocular/ ...
│   │   ├── verdant/ ...
│   │   ├── circuitry/ ...
│   │   ├── abyssal/ ...
│   │   ├── clockwork/ ...
│   │   └── geometric/ ...
│   ├── ui/
│   │   ├── hud.tsx               # Preact
│   │   ├── share-dialog.tsx
│   │   ├── perf-panel.tsx
│   │   ├── i18n.ts
│   │   └── styles.css
│   ├── dev/
│   │   └── perf-monitor.ts
│   └── main.ts                   # 顶层入口
├── public/
│   ├── favicon.svg
│   └── textures/                 # 静态纹理（如果有）
├── tests/
│   ├── unit/
│   │   ├── prng.test.ts
│   │   ├── hash.test.ts
│   │   ├── url-codec.test.ts
│   │   ├── view-state.test.ts
│   │   └── scene-registry.test.ts
│   └── visual/
│       ├── playwright.config.ts
│       ├── fixtures/             # 固定 URL → 期望截图
│       └── scenes.spec.ts
├── docs/
│   ├── superpowers/
│   │   └── specs/
│   │       └── 2026-05-22-infinite-world-design.md  # 本文档
│   ├── architecture.md           # 给读者看的简版架构（链回本设计）
│   ├── scene-spec.md             # 场景作者指南
│   ├── shader-chunks.md          # GLSL chunks API 文档
│   └── contributing.md           # 贡献流程
├── scripts/
│   ├── new-scene.mjs             # 脚手架：创建新场景目录
│   └── shader-lint.mjs           # GLSL 语法检查
├── .github/
│   ├── workflows/
│   │   ├── ci.yml                # 构建 + 单测 + 视觉回归
│   │   └── deploy.yml            # 部署到 GitHub Pages
│   ├── ISSUE_TEMPLATE/
│   └── PULL_REQUEST_TEMPLATE.md
├── .gitignore
├── .eslintrc.cjs
├── .prettierrc
├── package.json
├── tsconfig.json
├── vite.config.ts
├── LICENSE                       # MIT
└── README.md
```

### 9.2 构建工具

| 工具 | 用途 | 许可 |
|---|---|---|
| Vite 5 | dev server / build | MIT |
| TypeScript 5 | 类型 | Apache-2.0 |
| regl | WebGL 封装 | MIT |
| preact | HUD UI | MIT |
| xxhash-wasm | 哈希 | ISC（MIT 兼容） |
| simplex-noise | CPU 噪声（预计算纹理用） | MIT |
| Vitest | 单测 | MIT |
| Playwright | 视觉回归 | Apache-2.0 |
| ESLint + Prettier | lint/format | MIT |

**自实现**（不引依赖）：mulberry32、shader #include 解析、URL codec。

### 9.3 构建配置要点

- Vite 自定义插件解析 `.glsl` 的 `#include`，把 chunks 内联进 shader 字符串
- 生产构建：
  - shader 字符串经 GLSL minifier
  - JS 由 Vite 默认 esbuild + rollup 处理
  - 目标包体：gzip 后 < 80KB（不含纹理）
- Source map：dev 开，prod 关
- `import.meta.env.DEV` 控制 dev 工具

### 9.4 测试策略

**单元测试（Vitest）**——必须严格的部分：
- `prng.test.ts`：mulberry32 确定性，对固定输入哈希输出固定
- `hash.test.ts`：xxhash 输出与参考实现一致
- `url-codec.test.ts`：编码-解码往返恒等；版本号/损坏数据降级
- `view-state.test.ts`：push/pop 路径正确，transform 重置正确
- `scene-registry.test.ts`：所有 scene_id 唯一、shader 编译通过（headless WebGL）

**视觉回归测试（Playwright）**：
- 固定 10 个种子 URL，启动应用、等待场景稳定、截图
- 与 `tests/visual/fixtures/<url>.png` 比对（差异容忍 0.1%）
- 每个场景至少 2 张：默认视图、放大视图
- CI 中跑

**手动测试**：
- 目标硬件上的帧率验证（开发者本地）
- 不同浏览器（Chrome/Firefox/Safari）烟测

### 9.5 CI（GitHub Actions）

```yaml
# .github/workflows/ci.yml
on: [push, pull_request]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - checkout
      - setup-node 20
      - npm ci
      - npm run typecheck
      - npm run lint
      - npm run test:unit
      - npm run build
  visual:
    runs-on: ubuntu-latest
    steps:
      - checkout
      - setup-node 20
      - npm ci
      - npx playwright install chromium
      - npm run test:visual
```

部署工作流（`deploy.yml`）：main 分支构建后推到 `gh-pages` 分支或直接用 GitHub Pages Action。

### 9.6 代码质量约束

- TS strict 模式
- 禁用 any（极少数 regl 边界处可豁免，需 eslint-disable 注释 + 说明）
- 提交前 husky + lint-staged 跑 prettier 与 eslint
- 每个 PR 必须通过 CI

---

## 10. 里程碑分解

### M1（第 1-2 周）：引擎骨架

**交付**：
- 项目脚手架（Vite + TS + 测试 + CI 走通）
- ViewStateStore、PRNG、Hash、URL Codec 全部实现 + 单测覆盖
- regl 后端 + 最简 Renderer 主循环
- 1 个示例场景（geometric，最简单的）跑通
- 鼠标拖动 + 滚轮缩放 + 单层穿越的基础流程

**完成判据**：
- 打开页面看到 geometric 场景
- 鼠标拖动平移、滚轮缩放都流畅
- zoom 越过阈值能 push 一层（同一场景重复也行）
- URL 跟随状态更新
- 复制 URL 到新窗口，看到同样的画面
- 单测全绿，CI 通过

### M2（第 3-5 周）：场景库 v1 + 过渡

**交付**：
- 5 个场景：cosmos、cellular、metropolis、backrooms、geometric
- 三种 transition shader（dissolve / vortex / tear）
- 共享 GLSL chunks 库完整
- 场景脚手架脚本（`scripts/new-scene.mjs`）
- HUD 基础版（场景名、深度、缩放显示）
- Share Dialog（URL + Copy + 简单 OG 预览）

**完成判据**：
- 5 个场景视觉质量达到"看一眼能记住"
- push/pop 过渡平滑无瑕疵
- 视觉回归测试覆盖每个场景

### M3（第 6-8 周）：场景库齐全 + 性能打磨

**交付**：
- 剩余 5 个场景：ocular、verdant、circuitry、abyssal、clockwork
- 性能保护机制（自适应分辨率、过渡降级）
- 性能 HUD（dev 模式）
- 可访问性完整（键盘、prefers-reduced-motion）
- 所有场景的 README.md 完成

**完成判据**：
- 10 个场景视觉质量统一
- 目标硬件（集显笔记本）@1080p 60fps 稳定
- 可访问性测试通过

### M4（第 9-10 周）：发布准备

**交付**：
- README 完成（含 GIF/视频）
- CONTRIBUTING.md 完成
- 场景作者指南、shader chunks API 文档
- GitHub Pages 部署 + 自定义域名（如果有）
- Open Graph / Twitter Card 元数据
- 社交分享卡片（OG 预览图渲染管线）
- 一轮性能跨硬件验证
- 公开发布

**完成判据**：
- 项目可由陌生贡献者基于 README 在本地跑起来
- 至少一个新场景可在 1 天内由熟悉 GLSL 的人贡献完成

---

## 11. 未来扩展点（仅留口，不实现）

| 方向 | 预留口 | 不在 v1 范围 |
|---|---|---|
| 后端：多人/留言/书签 | `RemoteOverlay` 接口订阅 ViewStateStore | 后端服务、数据库、API |
| 音频：程序生成音景 | `AudioBackend` 接口、scene meta 中预留 `audioProfile` 字段 | Tone.js 集成、音景设计 |
| 移动端 | InputController 抽象层留触屏适配口 | 触屏事件、响应式 HUD |
| WebGPU 升级 | `GPUBackend` 接口 | WebGPUBackend 实现 |
| 社区场景 | 场景目录 + meta 协议公开 + new-scene 脚手架 | 投稿审核流程、场景市场 |
| 场景内交互 | scene meta 中预留 `interactive: false` 字段 | 命中测试、事件分发 |
| 主题包/视觉模式 | URL 中预留 1 字节 flag | 暗黑模式以外的主题 |
| AI 生成场景 | 与"用户提供 prompt 生成 shader"是一个研究方向 | 接 LLM、shader 安全沙箱 |

---

## 12. 风险与对策

| 风险 | 等级 | 对策 |
|---|---|---|
| 10 个 shader 视觉质量不齐 | 高 | 每个场景配 README 写明视觉目标，定期跨场景 review；必要时砍到 8 个但质量保证 |
| 集显笔记本性能不达标 | 中 | M2 末做一次性能 baseline；超预算就启用 internal render scale |
| WebGL2 浏览器兼容（Safari） | 低 | 测试矩阵覆盖最新 Safari；不支持时显示 fallback 提示 |
| URL 编码长度爆炸 | 低 | 路径深度上限 32，超过则给出"路径过深无法分享"提示 |
| GLSL 调试痛苦 | 中 | dev 模式做 hot-reload；提供 shader 错误的友好提示 UI |
| 开源贡献者门槛 | 中 | 文档完整、提供脚手架脚本、明确"贡献场景需要 GLSL 经验" |
| 浏览器实现差异（WebGL precision） | 中 | 关键 hash 函数在 shader 中用 highp + uint，并有 CPU 单测验证一致性 |

---

## 13. 已收口的衍生决策

以下事项在文档其他章节已有零散提及，此处集中明确：

| 项 | 决策 |
|---|---|
| OG 预览图渲染 | 纯客户端：用户点 Share → 隐藏 FBO 渲染 1200×630 → toBlob → 文字水印叠加 → Copy/Download。不引入服务端。 |
| 短链服务 | **不做**。URL 长度（~600 字符）在所有现代浏览器与社交平台都安全。 |
| 颜色管线 | shader 内部用 linear RGB 计算；输出阶段做 ACES tonemapping → 写入 sRGB framebuffer。所有场景遵循此约定。 |
| Dev 调参面板 | 使用 [lil-gui](https://lil-gui.georgealways.com/)（ISC 许可），仅 dev 模式挂载，可暴露每个 scene 的可调 uniform。 |
| Transition 选择规则 | 每个 SceneModule.meta 可声明 `preferredTransitions: ['vortex', 'dissolve']`。匹配规则：`fromScene.preferredTransitions ∩ toScene.preferredTransitions` 取首项；空集则默认 `dissolve`。 |

## 13b. 真正待定（M2 启动前决策，不阻塞 M1）

| 编号 | 事项 | 决策时点 |
|---|---|---|
| OPEN-1 | 10 个场景各自的"灵魂参考图"与具体视觉调性 | M2 启动前每个场景 30 分钟需求会 |
| OPEN-2 | 是否引入 hot reload shader 的开发体验工具链（推荐做） | M1 末 |

---

## 14. 决策记录（Decision Log）

| 日期 | 决策 | 拒绝的替代 | 理由 |
|---|---|---|---|
| 2026-05-22 | 单人前端为主，预留后端口 | 直接做多人 | 复杂度可控，先打磨核心体验 |
| 2026-05-22 | 仅桌面 | 同时适配移动端 | 控制范围；移动端的视觉/性能折衷会拉低质量上限 |
| 2026-05-22 | 纯观察，无交互 | 点击/彩蛋机制 | 聚焦"发现与探索"叙事 |
| 2026-05-22 | v1 静默 | 程序生成音景 | 不是不要，是 v1 不做；M4 之后增量 |
| 2026-05-22 | regl + GLSL-first | PixiJS / Three.js | 视觉天花板与帧率流畅性优先 |
| 2026-05-22 | 分层穿越 + 可逆栈 | 连续无缝缩放 / 单向穿越 | 浮点精度问题彻底解决；体验对称 |
| 2026-05-22 | 允许预计算 noise 纹理 | 纯运行时 shader 噪声 | 性能可控；可保持严格确定性 |
| 2026-05-22 | Preact 做 HUD | React / Vanilla DOM | 体积小、组件化能力够用、与 canvas 解耦 |

---

## 附录 A：缩写与术语

- **PRNG**：伪随机数生成器
- **SDF**：Signed Distance Field，有符号距离场
- **FBO**：Framebuffer Object
- **fbm**：fractal Brownian motion，分形布朗运动（噪声叠加方法）
- **OG**：Open Graph，社交平台预览协议
- **rAF**：requestAnimationFrame

## 附录 B：参考资源

- [Inigo Quilez 的 SDF 与噪声文章](https://iquilezles.org/articles/)
- [ShaderToy](https://www.shadertoy.com/) — 视觉灵感与技巧
- [The Book of Shaders](https://thebookofshaders.com/) — GLSL 入门
- [regl 文档](http://regl.party/)
- [WebGL2 Fundamentals](https://webgl2fundamentals.org/)

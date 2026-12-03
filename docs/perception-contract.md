# 感知契约 v0.1 · 视觉段（frame / predict）

> 状态：草稿，待集成确认。字段一旦冻结，改名必须先改本文档，再改代码。
> 对接人：集成（frame 字段、状态映射）、场景与验证（标签定义、阈值）。

## 1. frame 对象（predict 的入参）

| 字段 | 类型 | 必填 | 说明 | 使用者 |
|---|---|---|---|---|
| t_ms | number | 是 | 时间戳（毫秒），与场景表 t_ms 对齐 | 日志 |
| sensors.smoke | number | 是 | 烟雾传感器读数，无量纲 | 规则 |
| sensors.temp | number | 是 | 温度，单位 °C | 规则 |
| sensors.co | number | 否 | CO 浓度，无量纲 | 规则 |
| sensors.flame_height_cm | number | 是 | 模拟火焰高度，0 表示无火 | 规则 |
| image | HTMLVideoElement / HTMLImageElement / ImageData | 否 | 摄像头或视频帧；规则模式可忽略 | 模型 |

> `flame_height_cm` 是场景脚本给的模拟传感器值，**视觉不估算物理厘米**，见第 6 节。

## 2. PerceptionResult（predict 的返回）

`predict()` **永远不抛异常、永远不返回 undefined**，最差也返回 `label: "uncertain"`。

| 字段 | 类型 | 取值 / 说明 |
|---|---|---|
| label | string | 见第 3 节，共 9 个值 |
| confidence | number | 0–1 |
| source | string | `model` / `rule` / `fallback` |
| reason | string | 人可读，直接进日志 |
| latencyMs | number | 本次推理耗时（毫秒） |

## 3. label 取值表

| label | 产出层 | 触发条件（规则模式） | 目标状态 |
|---|---|---|---|
| none | 规则 | 无火、烟低于阈值 | NORMAL |
| smoke_thin | 规则 | 3.0 ≤ smoke < 5.0 | WARNING |
| smoke_dense | 规则 | smoke ≥ 5.0 | WARNING |
| steam | 模型 | 白色蒸汽、无橙黄核心 | 不升级；触发误报修正 |
| flame_small | 规则 | 0 < flame_height_cm < 10 | CONFIRM |
| flame_medium | 规则 | 10 ≤ flame_height_cm < 20 | CONFIRM |
| flame_spreading | 规则 | 20 ≤ flame_height_cm < 30 | 不撤离 |
| flame_large | 规则 | flame_height_cm ≥ 30 | EVAC |
| uncertain | 规则 | 传感器缺失 / 摄像头遮挡 / 置信度 < 0.50 | **状态不变** |

阈值全部可通过 `init(opts)` 覆盖，不写死在代码里。

## 4. 模式与降级

| 模式 | 行为 |
|---|---|
| `rule` | 只用 `sensors`，不依赖模型和网络。P0 演示默认走这个 |
| `model` | 需要 `image` 且模型已加载；任一不满足 → 自动退回规则，`source` 标 `fallback` |
| 模型加载失败 | `loadModel()` 的 Promise reject，`source` 变 `fallback`，**不得静默**，须 emit `perception:degraded` |

切换：`setMode("model" | "rule")`，UI 据此显示 MODEL / RULE 徽标。

## 5. 状态映射（草稿，待集成确认）

| label | state |
|---|---|
| none | NORMAL |
| steam | 保持当前状态 |
| smoke_thin / smoke_dense | WARNING |
| flame_small / flame_medium | CONFIRM |
| flame_spreading | CONFIRM（不升级） |
| flame_large | EVAC |
| uncertain | 保持当前状态 |

> 状态机只认 `label` + `confidence`；**防抖（连续 N 次采样命中）由 state.js 负责**，感知模块不做时间窗口，避免两边各算一遍。

## 6. 已知限制（答辩要主动讲）

1. **规则版分不出蒸汽**。蒸汽和爆炒油烟在 `smoke`/`temp` 上几乎一样，规则模式只能报 `smoke_thin`。所以场景 `S1-P0-OIL-901`（误报分支）**必须靠模型**，规则模式下这条分支跑不出“误报”结论。
2. **火焰高度来自传感器，不是视觉测量**。无标定摄像头换算厘米是伪精度。
3. 4 级火焰在模型模式下暂未实现面积合成，先按置信度分档（阶段 3 补）。

## 7. 未决项（等回复后更新）

- [ ] 集成：`frame.image` 字段名与类型定稿，并补 `vision.source` / `vision.latencyMs`
- [ ] 集成：防抖参数放 state.js，取值回填本文档
- [ ] 验证：9 个 label 与 0.70 / 0.50 双阈值确认（12/1）
- [ ] 验证：`steam` 与 `smoke_thin` 的仲裁规则

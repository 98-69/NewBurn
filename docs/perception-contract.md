# 感知契约 v0.2 · 视觉段（frame / predict）

> 状态：v0.2，2026-12-05。标签集已收敛为 5 个（原 9 个的方案作废）。
> 对接人：集成（frame 字段、状态映射）、场景与验证（标签定义、阈值）。

## 1. frame 对象（predict 的入参）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| t_ms | number | 是 | 时间戳（毫秒），与场景表 t_ms 对齐 |
| sensors.smoke | number | 是 | 烟雾传感器读数，无量纲 |
| sensors.temp | number | 是 | 温度，单位 °C |
| sensors.co | number | 否 | CO 浓度 |
| sensors.flame_height_cm | number | 是 | 模拟火焰高度，0 表示无火 |
| image | HTMLVideoElement / HTMLImageElement / Canvas | 否 | 摄像头或视频帧；规则模式可忽略 |

> `flame_height_cm` 是场景脚本给的**模拟传感器值**，视觉不估算物理厘米。

## 2. PerceptionResult（predict 的返回）

`predict()` 永远不抛异常、永远不返回 undefined，最差返回 `label: "uncertain"`。

| 字段 | 类型 | 说明 |
|---|---|---|
| label | string | 见第 3 节，共 5 个值 |
| confidence | number | 0–1 |
| source | string | `model` / `rule` / `fallback` |
| reason | string | 人可读，进日志 |
| latencyMs | number | 本次推理耗时 |

## 3. label 取值表（5 个）

| label | 产出层 | 判定 | 目标状态 |
|---|---|---|---|
| none | 模型 / 规则 | 无火、无烟、无蒸汽 | NORMAL |
| smoke | 模型 / 规则 | 烟或油烟，无明火 | WARNING |
| steam | 仅模型 | 水蒸气 | 保持当前状态；触发误报修正 |
| flame | 模型 / 规则 | 可见明火 | CONFIRM |
| uncertain | 规则 | 遮挡 / 无画面 / 置信度 < 0.50 / 模型未加载 | **状态不变** |

**与场景表的对应**：`scenarios-v0.1.json` 现有取值 `none / smoke / flame` 不变，只需新增 `steam`（用于 901 误报分支）。

## 4. 模式与降级

| 模式 | 行为 |
|---|---|
| `rule` | 只用 sensors，不依赖模型和网络。P0 默认 |
| `model` | 需要 image 且模型已加载；任一不满足自动退回规则，`source = fallback` |
| 加载失败 | `loadModel()` reject，emit `perception:degraded`，**不得静默** |

切换：`setMode("model" | "rule")`，UI 据此显示 MODEL / RULE 徽标。

## 5. 状态映射（草稿，待集成确认）

| label | state |
|---|---|
| none | NORMAL |
| steam | 保持当前状态 |
| smoke | WARNING |
| flame | CONFIRM（是否 EVAC 由 `flame_height_cm` 传感器决定） |
| uncertain | 保持当前状态 |

> 状态机只认 label + confidence；**防抖（连续 N 次采样命中）由 state.js 负责**。

## 6. 已知限制

1. **火焰不分级**。模型只判断“是不是火”，不做 small/medium/spreading/large。002 的撤离判据请用 `flame_height_cm` 传感器，不要等视觉分级。
2. **烟雾不分浓淡**。统一输出 `smoke`。
3. **规则版分不出蒸汽**。蒸汽和油烟在传感器上几乎一样，901 分支必须靠模型。
4. **火焰高度来自传感器，不是视觉测量**。无标定摄像头换算厘米是伪精度。

## 7. 未决项

- [ ] 集成：`frame.image` 字段名与类型定稿
- [ ] 集成：`vision` 补 `source` / `latencyMs`
- [ ] 集成：防抖参数放 state.js，取值回填本文档
- [ ] 验证：5 个 label 与 0.50 / 0.70 双阈值确认

# scenarios/ — 场景库（角色：场景与验证）

本目录是 S1 阶段的交付物：**把一次厨房油锅火写成逐帧剧本，并给每帧写好标准答案**。

## 唯一真相

`scenario_matrix.xlsx` 是唯一真相。**改数据只改这张表**，然后重新生成：

```bash
python scenarios/build_scenarios.py          # 生成 scenarios.json
python scenarios/build_scenarios.py --check  # 只校验，不写文件
```

看到「错误 0 项」才算完成。**禁止手改 `scenarios.json`**——它是生成产物，手改会在下次生成时被覆盖。

> 运行依赖 `openpyxl`。若系统 python 报 `No module named 'openpyxl'`，请用装好依赖的解释器执行。

## 三个场景

| 场景 ID | 分支 | 帧数 | 时长 | 覆盖的链路 |
| --- | --- | --- | --- | --- |
| `S1-P0-OIL-001` | 主链 | 7 | 110 s | 升温 → WARNING → CONFIRM → 扑救成功 → 降级 → 防复燃回 NORMAL |
| `S1-P0-OIL-002` | 撤离 | 7 | 100 s | 火势蔓延至油烟机 → EVAC |
| `S1-P0-OIL-901` | 误报 | 4 | 50 s | 爆炒蒸汽触发告警但不升级，回 NORMAL |

共 3 场景 / 18 帧。

## 数值可信度

**18 帧中有 14 帧的传感器数值是「示意-待核」，没有 SRC 出处。**
它们只用于设计推演和回放联调，**不得写进报告、结论或答辩材料**。
逐项依据见 `docs/role-scenarios/source_notes.md`。

## 回放核对表

`tests/replay_log_20261128.md` 是给集成的逐帧核对表，由 `tests/gen_replay_log.py` 从 `scenarios.json` 生成，可复现。

## 待确认（不要静默改掉）

以下四项在拿到答复前保持现状，改动需标注「待确认」：

1. CONFIRM 语义 =「已确认火情进入初期处置」还是「等用户确认是否有火」（集成）
2. 状态机只发 promptId 还是发文案字符串、frame 字段名是否要映射表（集成）
3. 8 个视觉标签名是否与模型输出一致、置信度 0.70 能否稳定达到、能否输出火焰高度 cm（感知）
4. 「马上离开，关门」含两个动作拆不拆、「先关火」要不要补「别泼水」（交互）

详见 `docs/role-scenarios/03_当前进度与缺口.md` 第 3 节。

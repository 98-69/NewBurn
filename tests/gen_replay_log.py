# -*- coding: utf-8 -*-
"""从 scenarios.json 生成逐帧回放核对表（每改一次矩阵就重跑一次，别手写）。"""
import json
from pathlib import Path

BASE = Path(__file__).resolve().parent
SCN = BASE.parent / "scenarios" / "scenarios.json"
OUT = BASE / "replay_log_20261128.md"

doc = json.loads(SCN.read_text(encoding="utf-8"))

lines = [
    "# 场景回放记录 replay_log_20261128",
    "",
    "> S1 环节交付物 4/4 · 对照 `scenarios.json` 逐帧核对",
    "> 过门条件：**每个时间点的实际状态必须等于预期状态**。不一致时改场景或改状态表，不能\"先这样\"。",
    "",
    "## 一、基本信息",
    "",
    "| 项目 | 填写 |",
    "|---|---|",
    "| 回放日期 | 2026-11-__ |",
    "| 参与人 | 场景与验证（__）、集成与节奏（__） |",
    "| build / commit |  |",
    "| 播放器版本 |  |",
    "| 感知模型版本 |  |",
    "| scenarios.json 版本 | v1（frozen=false） |",
    "",
    "## 二、逐帧核对",
    "",
]

for s in doc["scenarios"]:
    lines += [
        f"### {s['scenario_id']}　{s['name']}　（{s['branch']}，{s['frame_count']} 帧，{s['duration_ms']} ms）",
        "",
        "| 帧 | t_ms | 预期状态 | 预期指令ID | 实际状态 | 实际指令ID | 判定 | 偏差原因 | 处理 |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for f in s["frames"]:
        lines.append(
            f"| {f['seq']} | {f['t_ms']} | {f['expected_state']} | {f['expected_prompt_id']} |  |  | ☐通过 ☐偏差 |  |  |"
        )
    lines.append("")

lines += [
    "## 三、结论",
    "",
    "- 通过帧数：__ / 18",
    "- 偏差集中在：（场景 / 哪几帧 / 哪一类原因）",
    "- 处理决定：☐ 改场景数值　☐ 改状态表转换条件　☐ 改感知阈值　☐ 记 issue 待定",
    "- 是否可进入 S2（指令库）：☐ 可以　☐ 不可以，阻塞项：",
    "",
    "## 四、发现的问题（转 issue）",
    "",
    "| # | 现象 | 严重程度 | owner | 状态 |",
    "|---|---|---|---|---|",
    "| 1 |  |  |  |  |",
    "",
]

OUT.write_text("\n".join(lines), encoding="utf-8")
print("written:", OUT.name, "frames:", sum(len(s["frames"]) for s in doc["scenarios"]))

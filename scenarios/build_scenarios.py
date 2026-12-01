# -*- coding: utf-8 -*-
"""场景矩阵 xlsx -> scenarios.json，并做字段/类型/单调性校验。

用法：
    python build_scenarios.py            # 转换 + 校验
    python build_scenarios.py --check     # 只校验现有 scenarios.json

设计原则：矩阵是唯一真相。任何数值改动都先改 xlsx，再重跑本脚本，不要手改 json。
"""

import json
import re
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

import openpyxl

BASE = Path(__file__).resolve().parent
XLSX = BASE / "scenario_matrix.xlsx"
JSON_OUT = BASE / "scenarios.json"

STATES = ["NORMAL", "WARNING", "CONFIRM", "EVAC"]
PROMPT_PRIORITY = ["EVAC", "CONFIRM", "WARNING"]
VISION_LABELS = {
    "none", "smoke_thin", "smoke_dense", "steam",
    "flame_small", "flame_medium", "flame_spreading", "flame_large",
}
METRIC_DEFINITIONS = [
    {"id": "M_T_FIRST", "name": "首次动作时间", "unit": "s",
     "operational_definition": "从报警声（蜂鸣或语音首个音节）响起，到受试者做出第一个有效动作的秒数", "range": ">=0"},
    {"id": "M_ACC", "name": "动作正确率", "unit": "0/1",
     "operational_definition": "按评分规则判定，正确=1，错误或未动=0", "range": "0 或 1"},
    {"id": "M_DOOR", "name": "试门", "unit": "0/1",
     "operational_definition": "撤离前是否先用手背试门温；未试门即开门记 0", "range": "0 或 1"},
    {"id": "M_LIFT", "name": "乘电梯", "unit": "0/1",
     "operational_definition": "撤离时是否使用电梯；使用记 1（负向指标）", "range": "0 或 1"},
    {"id": "M_REPEAT", "name": "指令复述", "unit": "分",
     "operational_definition": "受试者能否复述刚听到的指令，0=完全不能，3=完整准确", "range": "0–3"},
    {"id": "M_CLARITY", "name": "清晰度", "unit": "分",
     "operational_definition": "问卷主观评分：3 米外能否听清，1=完全听不清，5=非常清楚", "range": "1–5"},
    {"id": "M_TRUST", "name": "可信度", "unit": "分",
     "operational_definition": "问卷主观评分：是否相信这条提示，1=完全不信，5=完全相信", "range": "1–5"},
]


def read_matrix():
    wb = openpyxl.load_workbook(XLSX, data_only=True)
    ws = wb["场景矩阵"]
    header = [c.value for c in ws[1]]
    rows = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        if not r[0]:
            continue
        rows.append(dict(zip(header, r)))
    src_ws = wb["依据台账"]
    src_ids = {src_ws.cell(row=i, column=1).value for i in range(3, src_ws.max_row + 1)}
    return rows, {s for s in src_ids if s}


def build(rows, src_ids):
    grouped = {}
    for r in rows:
        grouped.setdefault(r["场景ID"], []).append(r)

    scenarios = []
    for sid, fr in grouped.items():
        fr.sort(key=lambda x: x["t_ms"])
        m = re.match(r"S1-(P\d)-([A-Z]+)-(\d+)", sid)
        priority = m.group(1) if m else "P1"
        scenarios.append({
            "scenario_id": sid,
            "name": fr[0]["场景名称"],
            "branch": fr[0]["分支类型"],
            "priority": priority,
            "duration_ms": int(fr[-1]["t_ms"]),
            "frame_count": len(fr),
            "evidence_refs": sorted({x["依据编号"] for x in fr if x["依据编号"]}),
            "frames": [
                {
                    "seq": int(x["帧序"]),
                    "t_ms": int(x["t_ms"]),
                    "sensors": {
                        "smoke_obscuration_pct_per_m": float(x["烟雾(%/m)"]),
                        "temp_c": int(x["温度(℃)"]),
                        "co_ppm": int(x["CO(ppm)"]),
                        "flame_height_cm": int(x["火焰高度(cm)"]),
                    },
                    "vision": {
                        "label": x["视觉标签"],
                        "confidence": round(float(x["视觉置信度"]), 2),
                    },
                    "expected_state": x["预期状态"],
                    "expected_prompt_id": x["预期指令ID"],
                    "prompt_text_ref": x["预期指令文案"],
                    "transition_condition": x["转换条件"],
                    "evidence_ref": x["依据编号"],
                    "metrics": x["对应指标"],
                    "value_status": x["数值状态"],
                }
                for x in fr
            ],
        })

    doc = {
        "schema_version": "1.0",
        "generated_at": datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
        "frozen": False,
        "generated_by": "build_scenarios.py（源：scenario_matrix.xlsx，勿手改本文件）",
        "states": STATES,
        "prompt_priority": PROMPT_PRIORITY,
        "vision_labels": sorted(VISION_LABELS),
        "metric_definitions": METRIC_DEFINITIONS,
        "prompts_referenced": sorted({f["expected_prompt_id"] for s in scenarios for f in s["frames"]}),
        "scenarios": scenarios,
    }
    return doc, src_ids


def validate(doc, src_ids):
    errs, warns = [], []
    ids = set()
    for s in doc.get("scenarios", []):
        sid = s.get("scenario_id")
        if sid in ids:
            errs.append(f"{sid}: scenario_id 重复")
        ids.add(sid)
        if s.get("branch") not in {"主链", "撤离分支", "误报分支"}:
            errs.append(f"{sid}: branch 非法 {s.get('branch')}")
        frames = s.get("frames", [])
        if not frames:
            errs.append(f"{sid}: frames 为空")
            continue
        if frames[0]["t_ms"] != 0:
            errs.append(f"{sid}: 首帧 t_ms 必须为 0")
        prev = -1
        for f in frames:
            tag = f"{sid}#{f.get('seq')}"
            if not isinstance(f.get("t_ms"), int) or f["t_ms"] <= prev:
                errs.append(f"{tag}: t_ms 非严格递增（{f.get('t_ms')}）")
            prev = f["t_ms"]
            if f.get("expected_state") not in STATES:
                errs.append(f"{tag}: expected_state 非法 {f.get('expected_state')}")
            if not str(f.get("expected_prompt_id", "")).startswith("P_"):
                errs.append(f"{tag}: prompt_id 缺 P_ 前缀")
            v = f.get("vision", {})
            if v.get("label") not in VISION_LABELS:
                errs.append(f"{tag}: vision.label 非法 {v.get('label')}")
            if not (0 <= v.get("confidence", -1) <= 1):
                errs.append(f"{tag}: confidence 越界")
            sn = f.get("sensors", {})
            for k in ("smoke_obscuration_pct_per_m", "temp_c", "co_ppm", "flame_height_cm"):
                if k not in sn:
                    errs.append(f"{tag}: sensors 缺 {k}")
            if f.get("evidence_ref") and f["evidence_ref"] not in src_ids:
                errs.append(f"{tag}: 依据 {f['evidence_ref']} 不在依据台账")
            txt = str(f.get("prompt_text_ref", ""))
            if txt and not txt.startswith("（") and len(txt) > 12:
                errs.append(f"{tag}: 指令文案超 12 字（{len(txt)}）")
            if f.get("value_status") == "示意-待核":
                warns.append(f"{tag}: 数值待核")
    # 提示词覆盖
    have = {f["expected_state"] for s in doc["scenarios"] for f in s["frames"]}
    for st in STATES:
        if st not in have:
            errs.append(f"状态 {st} 无任何场景覆盖")
    return errs, warns


def main():
    if "--check" in sys.argv:
        doc = json.loads(JSON_OUT.read_text(encoding="utf-8"))
        rows, src_ids = read_matrix()
    else:
        rows, src_ids = read_matrix()
        doc, src_ids = build(rows, src_ids)
        JSON_OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    errs, warns = validate(doc, src_ids)
    n_frames = sum(len(s["frames"]) for s in doc["scenarios"])
    print(f"场景 {len(doc['scenarios'])} 个 / 帧 {n_frames} 条 / 输出 {JSON_OUT.name}")
    print(f"错误 {len(errs)} 项，待核提示 {len(warns)} 条")
    for e in errs:
        print("  [ERR ]", e)
    if warns:
        print("  [WARN] 示意-待核帧：" + "、".join(w.split(':')[0] for w in warns))
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main())

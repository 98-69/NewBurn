# 初燃 · 家庭初期火灾 AI 辅助提示装置

原理验证机。不做灭火、不替代 119、不做云端。

本仓库当前为**软件段**：一个固定 1920×1080 的单页界面，按场景脚本播放状态机、
传感器、视觉判断、大字指令和事件日志，用于课堂演示与受试者测试。

---

## 怎么跑

**方式一（推荐）**：VS Code 打开本目录 → 右键 `index.html` → **Open with Live Server**

**方式二**：双击 `start.bat`（需要本机有 Python，会自动开服务器并打开浏览器）

⚠️ **不能直接双击 `index.html`**。页面要读 `data/*.json`，`file://` 协议下会被浏览器
以 CORS 拦截，会看到「需要用本地服务器打开」的提示页。这是预期行为。

## 目录

```
index.html                五区骨架
styles.css                全部样式，含状态配色
start.bat                 Windows 一键本地预览
src/voice.js              语音引擎（指令与语音）
src/app.js                界面主逻辑：唯一写 DOM 的 render(state)
data/prompts.json         指令清单（指令与语音）
data/scenarios-v0.1.json  演示场景时间轴（界面与可视化）
docs/contracts.md         接口契约 v0.1
docs/ui-contract.md       界面合同：state / frame / prompt / event 四个字段表
docs/demo-script.md       90 秒演示脚本 + 翻车预案 + 彩排清单
docs/handoff.md           交接包
assets/audio/             指令音频（WAV 母版 + MP3，待补）
```

## 快捷键

| 键 | 作用 |
|---|---|
| `空格` | 播放 / 暂停 |
| `R` | 重置 |
| `F` | 全屏 |

彩排时可以带参数直接跳到某一秒：`index.html?t=34000` → 第 34 秒（撤离段）。

## 当前状态

| 模块 | 状态 | 负责人 |
|---|---|---|
| 界面与可视化 | 五区 + 播放器 + 降级，可用 | — |
| 语音引擎 | 阶段 1 stub：优先级 / 重复 / 过期已实现，**真实播放待阶段 4** | — |
| 指令文案 | 四条已定；`confirm_oil` 改为立项说明原话，待安全确认 | — |
| 音频 | 未提交（`assets/audio/` 为空） | — |
| 状态机 state.js | 未提交，界面暂用 `data/scenarios-v0.1.json` 驱动 | — |
| 感知与模型 | 未提交，界面用模拟数据 | — |

> 表格里「负责人」一栏请各自补上。

## 已知限制

- **无音频时界面会显示「静音 · 待接入」**：这是 `src/voice.js` 尚未声明
  `capabilities.audio` 导致的。阶段 4 完成后在 voice.js 里加一句
  `VoicePrompt.capabilities = { audio: true };`，界面会自动切回正常播报状态，不用改 UI。
- 摄像头画面为占位块。放入实拍截图后，改 `styles.css` 中 `.camera` 的
  `background-image: url("assets/frame.jpg")` 即可。
- 场景时间轴目前只有一个「厨房油锅起火」，插播/回放/倍速不在本期范围。
- 红色只用于 `EVAC`；`CONFIRM` 用深橙，避免和撤离抢注意力。

## 演示

课堂展示的 90 秒脚本、三种翻车预案、上台前检查清单，都在 `docs/demo-script.md`。

**答辩前必须录一份 `backup-demo.mp4` 放桌面**——现场白屏、断网、投影不认，都靠它。
录一次十分钟，别拖到最后一天。

## 不做什么

不灭火、不自动喷放、不做全屋疏散导航、不做后端与独立 App。
装置不输出「可以待在原地」这类结论，只给明确的下一步动作。

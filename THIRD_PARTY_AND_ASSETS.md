# 第三方组件与素材说明

## 原创代码

星环引力暗夜黑金 3D 粒子星树、单张 3D 滑牌与金色星尘横扫着色器、棉纸烫金相纸排版、钢片琴实时合成、编辑器、AES-256-GCM 封装与后端代码按 [MIT 许可证](LICENSE) 分发。版权归 2026 Christmas Tree Gift Workshop Contributors 所有。

## Three.js

3D 场景渲染与后处理依赖 `three`（v0.187.0，含 `EffectComposer`、`RenderPass`、`UnrealBloomPass`、`OutputPass`、`RoundedBoxGeometry`），由 `scripts/engine-web.mjs` 本地打包为 `assets/obsidian-engine.js`，无任何外部 CDN 请求。

Three.js 采用 MIT License（Copyright © 2010-2026 three.js authors）。再分发时请保留此许可声明。

## Google MediaPipe

隔空手势识别使用 Google MediaPipe Tasks Vision（`@mediapipe/tasks-vision` 0.10.21）与 Hand Landmarker（float16 v1），采用 Apache License 2.0，完整许可及附加版权声明见 [assets/mediapipe/LICENSE](assets/mediapipe/LICENSE)。仅在用户主动点击「开启手势」或导出完整离线手势版时按需读取，绝不在首屏加载。

| 文件 | 用途 |
| --- | --- |
| `assets/mediapipe/vision_bundle.mjs` | 视觉任务 JavaScript 模块 |
| `assets/mediapipe/vision_wasm_internal.js` | WebAssembly 加载程序 |
| `assets/mediapipe/vision_wasm_internal.wasm` | 本机推理运行时 |
| `assets/mediapipe/hand_landmarker.task` | 手部关键点模型 |

## 示例图片

以下三张 1248×832 电影级摄影风格示例图片仅在用户点击「填入示例图体验」时加载，均为 AI 生成素材，不适用原创代码的 MIT 许可：

| 文件 | 内容 |
| --- | --- |
| `assets/demo/demo-1.jpg` | 初雪窗边暖灯下的橘猫 |
| `assets/demo/demo-2.jpg` | 海边金色日落与帆船 |
| `assets/demo/demo-3.jpg` | 夜空绽放烟花下的并肩背影 |

用户自行添加的照片和文字由提供者自行管理。

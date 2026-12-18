# 第三方组件与素材说明

## 原创代码

星环引力的星树动画、相纸排版、钟琴合成、编辑器、加密封装和后端代码按 [MIT 许可证](LICENSE) 分发。版权归 2026 Christmas Tree Gift Workshop Contributors 所有。再分发时请保留版权和许可声明。钟琴由浏览器实时合成，无外部音频文件或字体依赖。

## Google MediaPipe

手势识别使用 Google MediaPipe Tasks Vision（`@mediapipe/tasks-vision` 0.10.21）与 Hand Landmarker（float16 v1）。以下文件随项目本地提供，采用 Apache License 2.0，完整许可及附加版权声明见 [assets/mediapipe/LICENSE](assets/mediapipe/LICENSE)。

| 文件 | 用途 |
| --- | --- |
| `vision_bundle.mjs` | 视觉任务 JavaScript 模块 |
| `vision_wasm_internal.js` | WebAssembly 加载程序 |
| `vision_wasm_internal.wasm` | 本机推理运行时 |
| `hand_landmarker.task` | 手部关键点模型 |

以上文件位于 `assets/mediapipe/`。完整手势离线礼物内嵌这些资源并保留许可说明，轻量离线礼物不含模型。再分发手势组件时请保留相应许可、版权及附加声明。

## 图片

本项目提供的以下图片均为 AI 生成素材，用于工坊预览、礼物展示及导出作品，不适用原创代码的 MIT 许可。

| 文件 | 内容 |
| --- | --- |
| `assets/sky.jpg` | 星云与行星地平线，兼作离线模板背景 |
| `assets/demo/demo-1.jpg` | 窗边看雪的猫 |
| `assets/demo/demo-2.jpg` | 海边日落与帆船 |
| `assets/demo/demo-3.jpg` | 夜空里的烟花 |

自行添加的图片和文字由提供者管理。分享前请确认拥有相应使用和转发权限。

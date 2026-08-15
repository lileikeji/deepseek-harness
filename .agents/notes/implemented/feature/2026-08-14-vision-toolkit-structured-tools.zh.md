# Agent Note: 面向纯文本 agent 的原生结构化视觉工具

Status: implemented

[English](2026-08-14-vision-toolkit-structured-tools.md) | 中文

## 问题

vision-assist 把上传图像转为共享文本上下文，但它是被动的：纯文本 agent 无法在某一轮中主动查看、定位、裁剪、差异对比或提取主色。上游 agent-vision-toolkit 方法（及其 DSH 原生 bundle）证明了价值——意图感知图像问答、原图像素定位、截图差异对比与 UI 还原——但它作为第三方 Profile Bundle 发布，在本仓库的工具 schema DSL、不变式伴生、快照与 hygiene 门禁之外。

## 决定

新的函数插件 @deepseek-ai/dsh-vision-toolkit（packages/context/vision-toolkit）提供十个面向模型的工具与一个服务。基于 sharp 的工具（vision_crop、vision_pixel_diff、vision_dominant_colors）在既有附件存储之上本地运行；基于 LLM 的工具（vision_glance、vision_ground、vision_detect、vision_long_screenshot_ocr）把图像连同 agent 的任务聚焦提示路由到辅助视觉路由的 failover 链——先显式设置路由，再是从实时模型注册表自动发现的多模态模型——复用与 vision-assist 相同的 provider/model/凭据管线。vision_glance 与 vision_detect 还接受 ensemble 标志，在所有路由上并发运行。

工具结果对主模型为纯文本，因为 DeepSeek 适配器在文本路由上拒绝图像内容。产出的图像（裁剪或差异热力图）持久化为持久附件并按 id 引用，从而可链接、可预览，且永不进入主请求。

插件注册一个内置的 vision-tools 技能，暴露 ctx.visionToolkit（route + analyze）供其他插件使用，并挂载在 base bundle 中，像 vision-assist 一样默认关闭。

## 备选方案

- 安装第三方 dsh-vision-toolkit bundle：拒绝，因为它在本仓库的 schema DSL、不变式、快照与 hygiene 门禁之外，其十工具表面（trace/extract/html-shot）携带本仓库尚不拥有的运行时依赖。
- 扩展 DeepSeek 适配器以接受图像块：拒绝，因为文本路由上的图像内容是 provider 不支持，而非 harness 缺口。
- 把工具并入 vision-assist：拒绝，因为被动 pre-step 路径与主动工具路径有不同的生命周期与消费者。

## 后果

纯文本 agent 获得主动视觉能力，而主模型不必变为多模态。failover 运行消耗每个失败路由一次请求加获胜者；ensemble 运行每个路由各一次。基于 sharp 的工具零消耗，vision_html_shot 通过无头 Chromium 系浏览器渲染。

## 验证

聚焦测试覆盖路由门禁、意图感知的 analyze 调用、边界框解析与裁剪、基于真实附件存储的 sharp 裁剪/差异/主色路径，以及各拒绝分支（未配置路由、无效区域、阈值越界）。

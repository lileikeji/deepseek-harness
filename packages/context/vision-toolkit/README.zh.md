# @deepseek-ai/dsh-vision-toolkit

[English](README.md) | 中文

面向 *纯文本* DeepSeek Harness agent 的结构化视觉工具与服务，让主模型不必是多模态，也能查看、定位、裁剪、差异对比与提取主色。它是 agent-vision-toolkit 方法的原生 DeepSeek Harness 实现：视觉能力生长在 harness 上，agent 在每次调用中携带自己查看图像的理由。

## 工具

| 工具 | 后端 | 返回内容 |
|---|---|---|
| vision_glance | 视觉模型 | 针对一张图的聚焦文本回答或 OCR。 |
| vision_ground | 视觉模型 | 某个目标在原图像素坐标下的闭边界框。 |
| vision_detect | 视觉模型 | 带逐字文本与框的元素编号清单。 |
| vision_crop | sharp（本地） | 裁剪区域，作为一个新的持久图像附件。 |
| vision_pixel_diff | sharp（本地） | 变化像素统计加一张热力图附件。 |
| vision_dominant_colors | sharp（本地） | 图像主色调（hex、RGB、覆盖率）。 |
| vision_long_screenshot_ocr | sharp + 视觉模型 | 长截图的逐片 OCR。 |
| vision_trace | sharp（本地） | 从深色形状描摹出的可编辑 SVG path。 |
| vision_extract_fg | sharp（本地） | 去背景后的前景，作为透明 PNG。 |
| vision_html_shot | 无头浏览器 | HTML 文档的 PNG 截图。 |

基于 LLM 的工具需要配置视觉路由；基于 sharp 的工具与 vision_html_shot 无需配置即可工作（后者需要无头 Chromium 系浏览器）。内置的 vision-tools 技能告诉 agent 何时用哪个。

## 设置

```yaml
vision-toolkit:
  enabled: true
  routes:
    - provider: <vision-provider-a>
      model: <vision-model-a>
    - provider: <vision-provider-b>
      model: <vision-model-b>
  maxTokens: 1200
  autoDiscover: true
```

provider 与凭据在 Models 设置页管理。基于 LLM 的工具按首个成功 failover 运行，或通过 `vision_glance` 与 `vision_detect` 的 `ensemble` 参数在所有路由上并发运行。`autoDiscover` 开启（默认）时，未配置显式路由会自动拾取模型列表中已有的多模态模型。`visionProviders` 信任整个 provider 路由：列入名单的 provider 其全部模型都算视觉候选，即使目录未声明图像模态（例如 opencode-go 这类提供视觉模型但不带模态元数据的网关或 CLI）。默认 enabled: false 时基于 sharp 的工具仍可用，而基于 LLM 的工具会以可操作的配置错误失败。

## 模型体验

### 工具 schema

#### 模型看到的内容

十个工具 schema——`vision_glance`、`vision_ground`、`vision_detect`、`vision_crop`、`vision_pixel_diff`、`vision_dominant_colors`、`vision_long_screenshot_ocr`、`vision_trace`、`vision_extract_fg` 与 `vision_html_shot`——各自链接到[工具目录](../../../docs/tool-catalog.md#deepseek-aidsh-vision-toolkit)。

#### Token 影响

每个 schema 将其名称、描述与参数 JSON Schema 贡献给提示词的工具目录；每次调用在结果中追加一个文本块。

#### KV Cache 影响

仅追加；每个工具结果跟随可复用的请求前缀，不会使已有 KV 缓存条目失效。

### 辅助视觉调用

#### 模型看到的内容

配置的辅助视觉模型收到固定系统提示词、一张图与 agent 的任务聚焦提示；主模型既看不到图像也看不到辅助转录。

#### Token 影响

每次基于 LLM 的调用（vision_glance、vision_ground、vision_detect，或 vision_long_screenshot_ocr 的一个切片）产生一次独立辅助请求；failover 时每个失败路由多一次请求，ensemble 时每个路由各一次。基于 sharp 的工具不产生模型请求。

#### KV Cache 影响

辅助路由上的独立请求；它不共享主请求前缀。

## 已知限制与后续工作

- **截图需要浏览器** — vision_html_shot 通过无头 Chromium 系浏览器渲染；自动探测会尝试常见可执行文件，browserPath 设置可覆盖。
- **仅简单背景** — vision_extract_fg 通过边缘洪泛填充去除纯色或平滑背景；它不是分割模型。
- **纯文本工具结果** — 产出的图像（裁剪、差异热力图或截图）以附件 id 引用，而非为主模型内联渲染。
- **固定切片边界** — vision_long_screenshot_ocr 按固定带宽加重叠切片，尚不定位安全的文字边界。
- **拉伸后比较** — vision_pixel_diff 用 fit: fill 把两图归一化到共同最大尺寸，因此宽高比不同时会在比较前拉伸。

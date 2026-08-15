# @deepseek-ai/dsh-vision-toolkit

English | [中文](README.zh.md)

Structured vision tools and a service so *text-only* DeepSeek Harness agents can look at, locate, crop, diff, and palette-extract images without the primary model being multimodal. It is the native DeepSeek Harness realization of the agent-vision-toolkit method: vision lives in the harness, and the agent carries the reason it is looking into each call.

## Tools

| Tool | Backend | What it returns |
|---|---|---|
| vision_glance | vision model | A focused text answer or OCR of one image. |
| vision_ground | vision model | An inclusive pixel bounding box for one target. |
| vision_detect | vision model | A numbered list of elements with verbatim text and boxes. |
| vision_crop | sharp (local) | A cropped region as a new durable image attachment. |
| vision_pixel_diff | sharp (local) | Changed-pixel stats plus a heatmap attachment. |
| vision_dominant_colors | sharp (local) | The image's dominant palette (hex, RGB, coverage). |
| vision_long_screenshot_ocr | sharp + vision model | Slice-by-slice OCR of a tall screenshot. |
| vision_trace | sharp (local) | An editable SVG path traced from the dark shapes. |
| vision_extract_fg | sharp (local) | The foreground as a transparent PNG. |
| vision_html_shot | headless browser | A PNG screenshot of an HTML document. |

The LLM-backed tools need a configured vision route; the sharp-backed tools and vision_html_shot work without one (the latter needs a headless Chromium-family browser). A bundled vision-tools skill tells the agent when to use which.

## Settings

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

Providers and credentials are managed in the Models settings page. The LLM-backed tools run the routes with first-success failover, or across every route in ensemble mode through the `ensemble` parameter on `vision_glance` and `vision_detect`. With `autoDiscover` on (the default), an image-capable model already in the model list is picked up automatically when no explicit route is configured. `visionProviders` trusts entire provider routes: every model of a listed provider counts as a vision candidate even when the catalog declares no image modality (a gateway or CLI that serves vision models without modality metadata, such as opencode-go). With enabled: false (the default) the sharp tools still work, while the LLM-backed tools fail with an actionable configuration error.

## Model Experience

### Tool schemas

#### What the model sees

Ten tool schemas — `vision_glance`, `vision_ground`, `vision_detect`, `vision_crop`, `vision_pixel_diff`, `vision_dominant_colors`, `vision_long_screenshot_ocr`, `vision_trace`, `vision_extract_fg`, and `vision_html_shot` — each linked from the [tool catalog](../../../docs/tool-catalog.md#deepseek-aidsh-vision-toolkit).

#### Token effect

Each schema contributes its name, description, and parameter JSON Schema to the prompt's tool catalog; each result appends one text block per call.

#### KV Cache effect

Append-only; each tool result follows the reusable request prefix and does not invalidate existing KV-cache entries.

### Auxiliary vision call

#### What the model sees

The configured auxiliary vision model receives a fixed system prompt plus one image and the agent's task-focused prompt; the primary model never receives the image or the auxiliary transcript.

#### Token effect

One independent auxiliary request per LLM-backed call (vision_glance, vision_ground, vision_detect, or one vision_long_screenshot_ocr slice); a failover run adds one request per failed route, and an ensemble run adds one per route. The sharp-backed tools add no model requests.

#### KV Cache effect

Independent request on the auxiliary route; it does not share the primary request prefix.

## Known Limitations and Deferred Work

- **Browser needed for screenshots** — vision_html_shot renders through a headless Chromium-family browser; auto-detection tries common executables and the browserPath setting overrides it.
- **Simple backgrounds only** — vision_extract_fg removes solid or smooth backgrounds by edge flood fill; it is not a segmentation model.
- **Text-only tool results** — a produced image (a crop, diff heatmap, or screenshot) is referenced by attachment id rather than rendered inline for the primary model.
- **Fixed slice boundaries** — vision_long_screenshot_ocr slices at a fixed band height with overlap and does not locate safe text boundaries.
- **Stretched diffing** — vision_pixel_diff normalizes both images to their common maximum size with fit: fill, so differing aspect ratios stretch before comparison.

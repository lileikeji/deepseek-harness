# Agent Note: Native structured vision tools for text-only agents

Status: implemented

English | [中文](2026-08-14-vision-toolkit-structured-tools.zh.md)

## Problem

vision-assist turns an uploaded image into shared text context, but it is passive: a text-only agent cannot actively look at, locate, crop, diff, or palette-extract an image during a turn. The upstream agent-vision-toolkit method (and its DSH-native bundle) proves the value — intent-aware image Q&A, original-pixel grounding, screenshot diffing, and UI restoration — but it ships as a third-party Profile Bundle outside this repository's tool schema DSL, invariant companion, snapshot, and hygiene gates.

## Decision

A new function plugin @deepseek-ai/dsh-vision-toolkit (packages/context/vision-toolkit) provides ten model-facing tools and a service. The sharp-backed tools (vision_crop, vision_pixel_diff, vision_dominant_colors) run locally over the existing attachment store; the LLM-backed tools (vision_glance, vision_ground, vision_detect, vision_long_screenshot_ocr) route an image plus the agent's task-focused prompt through a failover chain of auxiliary vision routes — explicit settings routes first, then image-capable models auto-discovered from the live model registry — reusing the same provider/model/credential plumbing as vision-assist. vision_glance and vision_detect also accept an ensemble flag that runs every route concurrently.

Tool results are text-only for the primary model, because the DeepSeek adapter rejects image content on text routes. A produced image (a crop or a diff heatmap) is persisted as a durable attachment and referenced by id, so it stays chainable and previewable without ever entering the primary request.

The plugin registers a bundled vision-tools skill, exposes ctx.visionToolkit (route + analyze) for other plugins, and is mounted in the base bundle, disabled by default like vision-assist.

## Alternatives considered

- Install the third-party dsh-vision-toolkit bundle: rejected because it lives outside this repository's schema DSL, invariant, snapshot, and hygiene gates, and its ten-tool surface (trace/extract/html-shot) carries runtime dependencies this repository does not yet own.
- Extend the DeepSeek adapter to accept image blocks: rejected because image content on a text-only route is unsupported at the provider, not a harness gap.
- Fold the tools into vision-assist: rejected because the passive pre-step path and the active tool path have different lifetimes and consumers.

## Consequences

Text-only agents gain active vision without the primary model becoming multimodal. A failover run costs one auxiliary request per failed route plus the winner; an ensemble run costs one per route. The sharp-backed tools cost none, and vision_html_shot renders through a headless Chromium-family browser.

## Verification

Focused tests cover the route gate, the intent-aware analyze call, bounding-box parsing and clamping, the sharp-backed crop/diff/palette paths over a real attachment store, and the refusal arms (unconfigured route, invalid regions, threshold bounds).

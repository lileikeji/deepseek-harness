# Agent Note: Visual assistance with shared session context

Status: implemented

English | [中文](2026-08-14-vision-assist-shared-session-context.zh.md)

## Problem

A primary text model cannot consume an uploaded image, while a separately configured vision route can. Replacing the primary route loses the text model's existing tools and behavior. Sending an image only to an auxiliary route is also insufficient unless its result persists in the same conversation for later turns.

## Decision

`@deepseek-ai/dsh-vision-assist` detects image-bearing entered user messages. When enabled, it sends the current image and accompanying text to its configured provider/model, then appends the returned plain-text analysis as a plugin-attributed `user/message` in the same session. The original image stays in the durable session surface and remains available to the UI and session history.

AgentLoop now exposes `agent/request-messages`, a scoped waterfall that receives the derived durable history immediately before a primary request is built. The vision plugin removes image blocks only from that outgoing primary request. The primary text model therefore receives the original text and durable visual analysis, including on later turns, without receiving an unsupported image block. The persisted surface is never rewritten, preserving replay and reconstruction of what was stored in the session.

The auxiliary call is intent-aware: the user's accompanying text is lifted into a USER INTENT focus hint that the vision model answers against, so a turn asking for a specific error reports that error instead of a generic scene description. The auxiliary route is a failover chain: explicit settings routes run first, then auto-discovered image-capable models from the live model registry, and the first success wins. The settings namespace is `vision-assist`. It is mounted in the base bundle but disabled by default; a user enables it and selects routes or a provider/model in their settings. The visual provider uses the normal model and credential plumbing, so no API key enters the plugin configuration or session log.

## Failure behavior

If visual analysis fails, the plugin records a durable unavailable notice and still sends text-only history to the primary model. A missing enabled route also records an explicit unconfigured notice. Cancellation remains cancellation and does not append a fallback result.

## Alternatives considered

- **Forward the image to both models:** rejected because text-only primary adapters reject image blocks.
- **Use an `llm/stream` interceptor:** rejected because it cannot replace the frozen loop request with a durable-aware transcript transform.
- **Store auxiliary output only in process memory:** rejected because resumed sessions and later turns would lose the visual evidence.
- **Switch the primary route to the vision model:** rejected because the user asked for visual assistance, not a replacement of the selected text model.

## Consequences

Text-only models gain durable image context without becoming multimodal. The trade-off is one auxiliary request per image-bearing turn and a passive whole-image transcription rather than active, region-level vision.

## Verification

Focused tests cover transformed request history, image-free primary requests, durable visual analysis, the disabled path, multi-route failover, and visual-route failure fallback.

# @deepseek-ai/dsh-vision-assist

English | [中文](README.zh.md)

Optional visual analysis for sessions whose primary model accepts text only.

When an entered user message contains an image, the plugin sends that message to the configured visual model. Its text result is stored as a plugin-attributed message in the same session, then image blocks are removed only from the primary model request. The durable transcript still contains the original image and the visual result, so later turns can use the same context.

The auxiliary call is intent-aware: the user's text is lifted into a `USER INTENT` focus hint the visual model answers against, so a turn asking "what error is shown?" reports the error instead of a generic scene description.

## Settings

```yaml
vision-assist:
  enabled: true
  routes:
    - provider: <vision-provider-a>
      model: <vision-model-a>
    - provider: <vision-provider-b>
      model: <vision-model-b>
  maxTokens: 1200
  autoDiscover: true
```

Providers and credentials are managed in the Models settings page. The visual model must accept image input. The routes run with first-success failover: the first route that answers wins, so a dead model is skipped without error. With autoDiscover on (the default), image-capable models from the model list are appended after the explicit routes. `visionProviders` trusts entire provider routes: every model of a listed provider counts as a vision candidate even when the catalog declares no image modality (a gateway or CLI that serves vision models without modality metadata, such as opencode-go). A failed visual request is recorded as an unavailable analysis notice; the primary request still receives text-only history.

## Model Experience

### Image analysis result

#### What the model sees

A plugin-attributed user message prefixed with the auxiliary provider and model and carrying the visual model's plain-text analysis, appended to the shared session context.

#### Token effect

One text message per image-bearing user turn, retained for later turns until compaction.

#### KV Cache effect

Append-only; the analysis follows the reusable request prefix and does not invalidate existing KV-cache entries.

### Auxiliary vision call

#### What the model sees

The configured auxiliary vision model receives the intent-aware system prompt (with the `USER INTENT` focus hint) plus the user's text and image; the primary model never receives the image.

#### Token effect

One independent auxiliary request per image-bearing user turn, capped by maxTokens.

#### KV Cache effect

Independent request on the auxiliary route; it does not share the primary request prefix.

## Known Limitations and Deferred Work

- **Passive only** — vision-assist converts uploaded images to shared text context but offers no active tools for locating, cropping, or diffing; the sibling vision-toolkit package owns those.
- **Text-only primary output** — the primary model receives the analysis text, never the image itself.

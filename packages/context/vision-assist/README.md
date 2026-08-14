# @deepseek-ai/dsh-vision-assist

Optional visual analysis for sessions whose primary model accepts text only.

When an entered user message contains an image, the plugin sends that message to
the configured visual model. Its text result is stored as a plugin-attributed
message in the same session, then image blocks are removed only from the primary
model request. The durable transcript still contains the original image and the
visual result, so later turns can use the same context.

## Settings

```yaml
vision-assist:
  enabled: true
  provider: siliconflow-mimo-vision
  model: moonshotai/Kimi-K2.7-Code
  maxTokens: 1200
```

The provider and credential are managed in the Models settings page. The visual
model must accept image input. A failed visual request is recorded as an
unavailable analysis notice; the primary request still receives text-only
history.

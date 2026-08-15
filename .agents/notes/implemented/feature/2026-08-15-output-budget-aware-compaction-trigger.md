# Agent Note: Output-budget-aware compaction trigger

Status: implemented

English | [中文](2026-08-15-output-budget-aware-compaction-trigger.zh.md)

## Problem

The automatic pressure trigger in `@deepseek-ai/dsh-compaction-basic` fired only when the measured message side reached a fraction of the model context window (`contextWindow × thresholdRatio`, default 0.8). A request whose completion budget is large can overflow the window even when the message side sits well below that ratio — the provider rejects the request with a context-length error instead of the loop compacting first. This surfaced as `This model's maximum context length is … tokens. However, you requested … tokens (… in the messages, … in the completion)` failures on long-running sessions with generous output budgets.

## Decision

The pressure check now reserves the routed request's output span when one is known. The effective threshold is:

```
effectiveThreshold = min(thresholdTokens, max(0, contextWindow − outputBudget))
```

where `outputBudget` is the request header's explicit `maxTokens`, falling back to the adapter's `defaultMaxTokens`. A request that would overflow the window with its output compacts before dispatch instead of failing. When no output budget is known the plain ratio threshold stands, so existing deployments are unaffected. The pure helper `resolveOutputAwareThreshold` (in `config.ts`) keeps the arithmetic testable without a runtime.

## Alternatives considered

### Scale the ratio threshold by the completion fraction

Using the completion budget as a fraction of the window and adding it to the message side changes the meaning of `thresholdRatio` for every deployment and couples policy to per-request variation. The chosen form keeps the ratio as the ceiling and only ever lowers the threshold in the presence of a known output span.

### Always reserve a fixed buffer

opencode reserves a fixed 20k-token buffer. A fixed buffer is a blunt instrument across models with very different windows (a 20k buffer is 2% of a 1M window but 20% of a 100k one) and would alter behavior for deployments that currently work; reserving only the actual known output budget is targeted.

## Consequences

Requests with large completion budgets compact before dispatch instead of failing, eliminating a class of `maximum context length` provider errors. Existing sessions without a known output budget keep today's exact trigger behavior (all 197 compaction tests green, including the pre-existing threshold suite). The header's `maxTokens` wins over the adapter default because an explicit per-request cap is the more precise intent.

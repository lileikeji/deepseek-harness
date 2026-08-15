# Agent Note: 输出预算感知的压缩触发

Status: implemented

[English](2026-08-15-output-budget-aware-compaction-trigger.md) | 中文

## Problem

`@deepseek-ai/dsh-compaction-basic` 的自动压力触发只在消息侧达到模型上下文窗口的某个比例（`contextWindow × thresholdRatio`，默认 0.8）时才压缩。当一次请求的 completion 预算很大时，即使消息侧远低于该比例也可能让窗口溢出——提供方会以上下文超长错误拒绝请求，而不是先由循环压缩。这在长会话配合宽松输出预算时表现为 `This model's maximum context length is … tokens. However, you requested … tokens (… in the messages, … in the completion)` 失败。

## Decision

压力检查现在会在已知时预留被路由请求的输出区间。有效阈值为：

```
effectiveThreshold = min(thresholdTokens, max(0, contextWindow − outputBudget))
```

其中 `outputBudget` 取请求头显式 `maxTokens`，回退到适配器的 `defaultMaxTokens`。会在派发前溢出窗口的请求改为先压缩，而不是失败。没有已知输出预算时维持纯比例阈值，因此现有部署不受影响。纯函数 `resolveOutputAwareThreshold`（在 `config.ts`）让该算术无需运行时即可测试。

## Alternatives considered

### 按 completion 占比缩放比例阈值

把 completion 预算当作窗口比例加到消息侧，会改变每个部署的 `thresholdRatio` 含义，并把策略与逐请求变化耦合。所选形式把比例保持为上限，只在存在已知输出区间时降低阈值。

### 总是预留固定 buffer

opencode 预留固定 2 万 token buffer。固定 buffer 对窗口差异很大的模型是钝器（2 万 token 在 1M 窗口只占 2%，在 100k 窗口却占 20%），且会改变当前正常工作的部署行为；只预留实际已知输出预算更有针对性。

## Consequences

大 completion 预算的请求在派发前压缩而不是失败，消除了一类 `maximum context length` 提供方错误。没有已知输出预算的既有会话保持与今天完全相同的触发行为（197 个压缩测试全绿，含既有阈值套件）。请求头的 `maxTokens` 优先于适配器默认值，因为显式的逐请求上限意图更精确。

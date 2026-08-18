# Agent Note: Explicit prior-checkpoint merge rules in compaction summarization

Status: implemented

English | [中文](2026-08-15-explicit-prior-checkpoint-merge-rules.zh.md)

## Problem

A compacted session accumulates checkpoints: each automatic compaction replaces a head span with one summary, and the next cycle compacts that summary together with newer history. The summarization instruction previously carried a single generic rule — "preserve still-true facts, drop stale ones, and merge newer information" — leaving the model to infer how a prior checkpoint and newer conversation should combine. In practice this produced checkpoints that silently dropped still-live directives, kept finished work in "Active", or repeated stale claims where the conversation had already corrected them.

## Decision

The compaction instruction in `@deepseek-ai/dsh-compaction-basic` (`COMPACTION_INSTRUCTION`) now spells out the prior-checkpoint merge contract explicitly, modeled on the incremental-summary update rules of the open-source `sst/opencode` compaction agent:

1. A prior `<compacted-summary>` block is merged, never copied: exactly one consolidated summary is produced under the same structure.
2. Everything still needed carries forward — objectives, user directives and corrections, decisions and rationale, constraints, preferences, and parallel workstreams — even when the newer conversation does not restate it. Only finished, no-longer-needed facts drop.
3. The newer conversation is authoritative: where it conflicts with the prior checkpoint, the conversation wins, and the corrected fact replaces the stale claim.
4. Lifecycle state moves forward: completed work leaves "Current Work", "Pending Jobs" and "Next Step" reflect current state, and a resolved error or blocker is reported resolved while keeping any detail still needed.

The change is text-only: retention, head-anchoring, tool-pairing balance, the transaction, and the surface replacement are unchanged. Tests pin the surrounding behavior (194 compaction tests green); no test asserts the instruction verbatim, so the text is free to evolve within the merge contract.

## Alternatives considered

### Keep the single generic merge rule

The original rule is true but underspecified; it does not tell the model which facts to prefer on conflict, what to carry from a checkpoint the newer conversation no longer mentions, or how to move lifecycle state. Explicit rules measurably improve second-generation checkpoint fidelity for the same summarization cost.

### Rewrite the checkpoint preamble

The established-context preamble ("treat as background, build on it without restating") is deliberately separate from the merge contract and remains correct; folding the merge rules into it would blur the boundary between how the model treats an existing checkpoint and how it produces a new one.

## Consequences

Second and later automatic checkpoints are more faithful: live directives, decisions, and parallel workstreams survive compaction, stale claims lose to the newer conversation, and lifecycle sections track completion. The summarization prompt grows by three lines of rules; the cost is negligible against the replay it governs. The rules apply to any model that follows the instruction; a summarizer that ignores prompt detail degrades to the old behavior rather than failing.

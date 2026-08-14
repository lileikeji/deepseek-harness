/**
 * Durable visual assistance for image-bearing turns whose primary route is
 * text-only. The original image remains in session history while the primary
 * request receives a sourced textual analysis instead of image blocks.
 *
 * @module @deepseek-ai/dsh-vision-assist
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { PreStepDecision } from '@deepseek-ai/dsh-agent'
import { BlockAssembler, createUserMessage } from '@deepseek-ai/dsh-llm'
import type { ContentBlock, GenerateOptions, Message, UserMessage } from '@deepseek-ai/dsh-llm'
import { installSettingsSection, settingsNamespace } from '@deepseek-ai/dsh-settings'

/** Cordis plugin name used in transcript provenance. */
export const name = 'vision-assist'
/** The LLM runtime serves both the primary and configured visual routes. */
export const inject = ['llm']

/** User-settings namespace for the auxiliary visual route. */
export const VISION_ASSIST_SETTINGS_NAMESPACE = settingsNamespace('vision-assist')

/** Settings read before each eligible turn, allowing live updates. */
export interface VisionAssistSettings {
  enabled?: boolean
  provider?: string
  model?: string
  maxTokens?: number
}

/** Runtime capability consumed by the prompt admission boundary. */
export interface VisionAssistService {
  /** True when image turns can be converted into shared text context. */
  canAnalyzeImages(): boolean
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    visionAssist: VisionAssistService
  }
}

/** Schema for {@link VisionAssistSettings}. */
export const VisionAssistSettings: z<VisionAssistSettings> = z.object({
  enabled: z.boolean().default(false),
  provider: z.string(),
  model: z.string(),
  maxTokens: z.number().default(1200),
})

/** Composition defaults. Settings can replace these values without restart. */
export interface Config extends VisionAssistSettings {}

/** Prompt used only for the configured auxiliary model. */
const VISION_SYSTEM_PROMPT = [
  'Analyze the attached image to help another text-only agent answer the user.',
  'Describe visible facts, text, layout, errors, and details relevant to the user message.',
  'Do not invent unreadable details. Return concise plain text and do not call tools.',
].join(' ')

/** Whether a message carries at least one durable image reference. */
function containsImage(message: Message): boolean {
  return message.content.some(block => block.type === 'image')
}

/** Preserve only content which the vision adapter can meaningfully receive from user input. */
function visionInput(messages: readonly UserMessage[]): Message[] {
  return messages
    .filter(message => message.source.kind === 'user')
    .filter(containsImage)
    .map(message => createUserMessage({
      content: message.content.filter((block): block is Extract<ContentBlock, { type: 'text' | 'image' }> =>
        block.type === 'text' || block.type === 'image'),
      source: { kind: 'plugin', plugin: name, form: 'notice', summary: 'Image submitted for visual analysis' },
    }))
}

/** Assemble usable plain text from one auxiliary model stream. */
async function analyze(ctx: Context, config: Required<Pick<VisionAssistSettings, 'provider' | 'model' | 'maxTokens'>>, messages: Message[], signal: AbortSignal): Promise<string> {
  const request: GenerateOptions = {
    provider: config.provider,
    model: config.model,
    messages,
    system: VISION_SYSTEM_PROMPT,
    maxTokens: config.maxTokens,
    signal,
  }
  const assembler = new BlockAssembler()
  for await (const chunk of ctx.llm.stream(request)) {
    signal.throwIfAborted()
    assembler.push(chunk)
  }
  const finish = assembler.finish
  if (finish.kind === 'error' || finish.kind === 'aborted') {
    throw new Error(finish.failure.message)
  }
  const text = assembler.blocks()
    .filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
    .map(block => block.text)
    .join('\n')
    .trim()
  return text || 'The visual model returned no textual analysis.'
}

/** Create the durable companion message that becomes shared session memory. */
function analysisMessage(provider: string, model: string, text: string): UserMessage {
  const rendered = `Visual analysis from ${provider}/${model}:\n${text}`
  return createUserMessage({
    content: [{ type: 'text', text: rendered }],
    source: { kind: 'plugin', plugin: name, form: 'notice', summary: `Visual analysis: ${provider}/${model}` },
  })
}

/** Remove image blocks only from the primary request, retaining durable history untouched. */
function withoutImages(messages: Message[]): Message[] {
  return messages
    .map(message => ({ ...message, content: message.content.filter(block => block.type !== 'image') }))
    .filter(message => message.content.length > 0)
}

/** Install visual analysis and text-route request filtering. */
export function apply(ctx: Context, config: Config): void {
  let source = (): VisionAssistSettings => config
  installSettingsSection(ctx, VISION_ASSIST_SETTINGS_NAMESPACE, VisionAssistSettings, config, {
    setSource: (current) => { source = current },
    onChange: () => {},
  })
  ctx.provide('visionAssist', {
    canAnalyzeImages: () => {
      const settings = source()
      return settings.enabled === true
        && typeof settings.provider === 'string' && settings.provider.length > 0
        && typeof settings.model === 'string' && settings.model.length > 0
    },
  })

  ctx.on('agent/pre-step', async ({ signal }, next): Promise<PreStepDecision> => {
    const decision = await next()
    if (decision.kind === 'reject' || signal.aborted) return decision
    const settings = source()
    const input = settings.enabled === true ? visionInput(decision.messages) : []
    if (input.length === 0) return decision
    if (!settings.provider || !settings.model) {
      return {
        kind: 'enter',
        messages: [...decision.messages, analysisMessage('unconfigured', 'unconfigured', 'Visual assistance is enabled but no provider/model is configured.')],
      }
    }
    const maxTokens = settings.maxTokens ?? 1200
    if (!Number.isSafeInteger(maxTokens) || maxTokens < 1) {
      throw new Error('vision-assist: maxTokens must be a positive safe integer')
    }
    try {
      const text = await analyze(ctx, { provider: settings.provider, model: settings.model, maxTokens }, input, signal)
      signal.throwIfAborted()
      return { kind: 'enter', messages: [...decision.messages, analysisMessage(settings.provider, settings.model, text)] }
    } catch (error: unknown) {
      signal.throwIfAborted()
      ctx.logger.warn(`vision-assist: visual analysis failed: ${String(error)}`)
      return {
        kind: 'enter',
        messages: [...decision.messages, analysisMessage(settings.provider, settings.model, 'Visual analysis was unavailable for this image.')],
      }
    }
  })

  ctx.on('agent/request-messages', (_payload, next): Promise<Message[]> =>
    next().then(withoutImages))
}

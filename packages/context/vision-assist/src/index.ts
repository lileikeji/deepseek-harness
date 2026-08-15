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

/** One explicit vision route a user names in settings. */
export interface VisionRouteConfig {
  /** Provider route key that owns the model. */
  provider: string
  /** Model id to call. */
  model: string
}

/** Settings read before each eligible turn, allowing live updates. */
export interface VisionAssistSettings {
  /** Whether visual assistance runs on image-bearing turns. */
  enabled?: boolean
  /** Explicit vision routes in failover order. */
  routes?: VisionRouteConfig[]
  /** Provider route key for the auxiliary vision model (single-route form). */
  provider?: string
  /** Model id for the auxiliary vision model (single-route form). */
  model?: string
  /** Maximum output tokens per auxiliary vision call. */
  maxTokens?: number
  /** When true, discover image-capable models from the model list when none is configured. */
  autoDiscover?: boolean
  /** Provider routes whose models are ALL treated as vision candidates, even without an image-modality declaration. */
  visionProviders?: string[]
}

/** Runtime capability consumed by the prompt admission boundary. */
export interface VisionAssistService {
  /**
   * True when image turns can be converted into shared text context.
   * @returns whether an explicit vision route is configured and enabled.
   */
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
  routes: z.array(z.object({
    provider: z.string(),
    model: z.string(),
  })).default([]),
  provider: z.string(),
  model: z.string(),
  maxTokens: z.number().default(1200),
  autoDiscover: z.boolean().default(true),
  visionProviders: z.array(z.string()).default([]),
})

/** Composition defaults. Settings can replace these values without restart. */
export interface Config extends VisionAssistSettings {}

/** Prompt used only for the configured auxiliary model. */
const VISION_SYSTEM_PROMPT = [
  'You analyze an image for a text-only agent that cannot see it.',
  'Answer the request in the USER INTENT section; report only the facts, text, layout, errors, and coordinates that request implies.',
  'Do not invent unreadable details. Return concise plain text and do not call tools.',
].join(' ')

/** Whether a message carries at least one durable image reference. */
function containsImage(message: Message): boolean {
  return message.content.some(block => block.type === 'image')
}

/**
 * Extract the user's textual intent from image-bearing messages. The intent is
 * the focus hint the visual model answers against, so a turn asking "what error
 * is shown?" reports the error text instead of a generic scene description.
 */
function userIntent(messages: readonly Message[]): string {
  return messages
    .map(message => message.content
      .filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
      .map(block => block.text)
      .join('\n'))
    .filter(text => text.trim().length > 0)
    .join('\n')
    .trim()
}

/**
 * Discover the image-capable models the live model registry advertises.
 * @param ctx - the plugin context providing the LLM registry.
 * @param signal - caller cancellation.
 * @param trustProviders - provider routes whose ENTIRE model catalog is treated
 *   as vision-capable, even without an image-modality declaration.
 * @returns every provider/model pair the caller can route a vision request through.
 */
async function discoverVisionRoutes(
  ctx: Context,
  signal: AbortSignal,
  trustProviders: readonly string[] = [],
): Promise<{ provider: string; model: string }[]> {
  const trusted = new Set(trustProviders)
  const found: { provider: string; model: string }[] = []
  for (const provider of ctx.llm.listProviders()) {
    if (signal.aborted) break
    let models
    try {
      models = await ctx.llm.listModels(provider.id)
    } catch {
      continue
    }
    for (const model of models) {
      if (trusted.has(provider.id) || model.inputModalities?.includes('image')) found.push({ provider: provider.id, model: model.id })
    }
  }
  return found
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
  const intent = userIntent(messages)
  const system = intent.length > 0
    ? `${VISION_SYSTEM_PROMPT}\n\nUSER INTENT:\n${intent}`
    : VISION_SYSTEM_PROMPT
  const request: GenerateOptions = {
    provider: config.provider,
    model: config.model,
    messages,
    system,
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

/** True when the settings name at least one explicit vision route. */
function hasExplicitRoute(settings: VisionAssistSettings): boolean {
  if (settings.routes !== undefined && settings.routes.length > 0) return true
  return typeof settings.provider === 'string' && settings.provider.length > 0
    && typeof settings.model === 'string' && settings.model.length > 0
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
      return settings.enabled === true && hasExplicitRoute(settings)
    },
  })

  ctx.on('agent/pre-step', async ({ signal }, next): Promise<PreStepDecision> => {
    const decision = await next()
    if (decision.kind === 'reject' || signal.aborted) return decision
    const settings = source()
    const input = settings.enabled === true ? visionInput(decision.messages) : []
    if (input.length === 0) return decision
    const maxTokens = settings.maxTokens ?? 1200
    if (!Number.isSafeInteger(maxTokens) || maxTokens < 1) {
      throw new Error('vision-assist: maxTokens must be a positive safe integer')
    }
    const candidates: { provider: string; model: string }[] = []
    const seen = new Set<string>()
    const push = (provider: string | undefined, model: string | undefined): void => {
      if (typeof provider !== 'string' || provider.length === 0) return
      if (typeof model !== 'string' || model.length === 0) return
      const key = `${provider}/${model}`
      if (seen.has(key)) return
      seen.add(key)
      candidates.push({ provider, model })
    }
    for (const route of settings.routes ?? []) push(route.provider, route.model)
    push(settings.provider, settings.model)
    if (settings.autoDiscover !== false) {
      const discovered = await discoverVisionRoutes(ctx, signal, settings.visionProviders ?? [])
      for (const entry of discovered) push(entry.provider, entry.model)
    }
    if (candidates.length === 0) {
      return {
        kind: 'enter',
        messages: [...decision.messages, analysisMessage('unconfigured', 'unconfigured', 'Visual assistance is enabled but no provider/model is configured and no image-capable model was found.')],
      }
    }
    let lastRoute: { provider: string; model: string } | undefined
    for (const candidate of candidates) {
      lastRoute = candidate
      try {
        const text = await analyze(ctx, { provider: candidate.provider, model: candidate.model, maxTokens }, input, signal)
        signal.throwIfAborted()
        return { kind: 'enter', messages: [...decision.messages, analysisMessage(candidate.provider, candidate.model, text)] }
      } catch (error: unknown) {
        signal.throwIfAborted()
        ctx.logger.warn(`vision-assist: visual analysis via ${candidate.provider}/${candidate.model} failed: ${String(error)}`)
      }
    }
    signal.throwIfAborted()
    if (lastRoute === undefined) {
      return {
        kind: 'enter',
        messages: [...decision.messages, analysisMessage('unavailable', 'unavailable', 'Visual analysis was unavailable for this image.')],
      }
    }
    return {
      kind: 'enter',
      messages: [...decision.messages, analysisMessage(lastRoute.provider, lastRoute.model, 'Visual analysis was unavailable for this image.')],
    }
  })

  ctx.on('agent/request-messages', (_payload, next): Promise<Message[]> =>
    next().then(withoutImages))
}

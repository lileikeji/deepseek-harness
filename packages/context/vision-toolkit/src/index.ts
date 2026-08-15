/**
 * Structured vision tools and service so text-only DeepSeek Harness agents can
 * look at, locate, crop, diff, and palette-extract images. The sharp-backed
 * tools run locally; the glance/ground/detect/OCR tools route images through a
 * failover chain of auxiliary vision routes (explicit settings routes plus
 * auto-discovered image-capable models), or across every route in ensemble mode.
 *
 * @module @deepseek-ai/dsh-vision-toolkit
 */

import type { Context } from '@deepseek-ai/cordis'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { installSettingsSection } from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/dsh-skill'
import { VISION_TOOLKIT_SETTINGS_NAMESPACE, VisionToolkitSettings } from './config.ts'
import type { Config } from './config.ts'
import { discoverMultimodalRoutes } from './discovery.ts'
import { analyzeAll, analyzeWithFailover } from './vision.ts'
import { registerTools } from './tools.ts'
import { VISION_TOOLS_SKILL, VISION_TOOLS_SKILL_NAME } from './skill.ts'
import type { VisionRoute } from './types.ts'

export { name, VISION_TOOLKIT_SETTINGS_NAMESPACE, VisionToolkitSettings, Config } from './config.ts'

/** Services required at load time: the tool registry and the LLM runtime. */
export const inject = ['tools', 'llm']

/** Runtime capability the vision tools and other plugins can consume. */
export interface VisionToolkitService {
  /**
   * Resolve the ordered candidate vision routes (explicit, then discovered).
   * @param signal - caller cancellation.
   * @returns the ordered routes, or an empty list when disabled and none discovered.
   */
  routes(signal: AbortSignal): Promise<VisionRoute[]>
  /**
   * Analyze one image across the route chain with first-success failover.
   * @param ref - the durable image to analyze.
   * @param prompt - the task-focused request.
   * @param signal - caller cancellation.
   * @returns the first route's plain-text answer.
   */
  analyze(ref: ImageAttachmentRef, prompt: string, signal: AbortSignal): Promise<string>
  /**
   * Analyze one image across every route concurrently and return each answer.
   * @param ref - the durable image to analyze.
   * @param prompt - the task-focused request.
   * @param signal - caller cancellation.
   * @returns one result per successful route.
   */
  analyzeAll(ref: ImageAttachmentRef, prompt: string, signal: AbortSignal): Promise<{ text: string; route: VisionRoute }[]>
  /**
   * The configured headless-browser executable, when one is set.
   * @returns the configured browser path, or undefined.
   */
  browserPath(): string | undefined
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    visionToolkit: VisionToolkitService
  }
}

/** Install the vision service, the ten vision_* tools, and the vision-tools skill. */
export function apply(ctx: Context, config: Config): void {
  let source = (): VisionToolkitSettings => config
  installSettingsSection(ctx, VISION_TOOLKIT_SETTINGS_NAMESPACE, VisionToolkitSettings, config, {
    setSource: (current) => { source = current },
    onChange: () => {},
  })

  const resolveRoutes = async (signal: AbortSignal): Promise<VisionRoute[]> => {
    const settings = source()
    if (settings.enabled !== true) return []
    const maxTokens = settings.maxTokens ?? 1200
    if (!Number.isSafeInteger(maxTokens) || maxTokens < 1) {
      throw new Error('vision-toolkit: maxTokens must be a positive safe integer')
    }
    const routes: VisionRoute[] = []
    const seen = new Set<string>()
    for (const entry of settings.routes ?? []) {
      if (typeof entry.provider !== 'string' || entry.provider.length === 0) continue
      if (typeof entry.model !== 'string' || entry.model.length === 0) continue
      const key = `${entry.provider}/${entry.model}`
      if (seen.has(key)) continue
      seen.add(key)
      routes.push({ provider: entry.provider, model: entry.model, maxTokens })
    }
    if (settings.autoDiscover !== false) {
      for (const discovered of await discoverMultimodalRoutes(ctx, signal, settings.visionProviders ?? [])) {
        const key = `${discovered.provider}/${discovered.model}`
        if (seen.has(key)) continue
        seen.add(key)
        routes.push({ provider: discovered.provider, model: discovered.model, maxTokens })
      }
    }
    return routes
  }

  const noRouteError = () =>
    new Error('vision-toolkit: no vision route is available; enable it and add routes or keep autoDiscover on in Settings')

  const service: VisionToolkitService = {
    routes: resolveRoutes,
    analyze: async (ref, prompt, signal) => {
      const routes = await resolveRoutes(signal)
      if (routes.length === 0) throw noRouteError()
      return (await analyzeWithFailover(ctx, routes, ref, prompt, signal)).text
    },
    analyzeAll: async (ref, prompt, signal) => {
      const routes = await resolveRoutes(signal)
      if (routes.length === 0) throw noRouteError()
      return analyzeAll(ctx, routes, ref, prompt, signal)
    },
    browserPath: () => source().browserPath,
  }

  ctx.provide('visionToolkit', service)
  registerTools(ctx, service)

  ctx.inject(['skills'], (sctx) => {
    sctx.effect(() => sctx.skills.register({
      name: VISION_TOOLS_SKILL_NAME,
      description: 'Do visual tasks with the vision_* tools (image Q&A, grounding, crop, diff, palette, long-screenshot OCR) when the primary model is text-only.',
      source: 'bundled',
      content: VISION_TOOLS_SKILL,
    }))
  })
}

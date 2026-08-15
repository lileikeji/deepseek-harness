/** Discover image-capable models from the live model registry. */

import type { Context } from '@deepseek-ai/cordis'
import type { VisionRouteConfig } from './types.ts'

/**
 * Discover configured multimodal models from the live model registry, for use
 * as automatic vision routes when a text-only primary model has an image to
 * analyze. A provider whose catalog cannot be read contributes nothing.
 * @param ctx - the plugin context providing the LLM registry.
 * @param signal - caller cancellation; discovery stops on abort.
 * @param trustProviders - provider routes whose ENTIRE model catalog is treated
 *   as vision-capable, even when a model does not declare the image modality
 *   (a gateway or CLI that serves vision models without modality metadata).
 * @returns provider/model pairs the caller can route a vision request through.
 */
export async function discoverMultimodalRoutes(
  ctx: Context,
  signal: AbortSignal,
  trustProviders: readonly string[] = [],
): Promise<VisionRouteConfig[]> {
  const trusted = new Set(trustProviders)
  const found: VisionRouteConfig[] = []
  for (const provider of ctx.llm.listProviders()) {
    if (signal.aborted) break
    let models
    try {
      models = await ctx.llm.listModels(provider.id)
    } catch {
      continue
    }
    for (const model of models) {
      if (trusted.has(provider.id) || model.inputModalities?.includes('image')) {
        found.push({ provider: provider.id, model: model.id })
      }
    }
  }
  return found
}

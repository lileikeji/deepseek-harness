/** Settings schema, namespace, and plugin name for the vision-toolkit route. */

import z from '@deepseek-ai/schemastery'
import { settingsNamespace } from '@deepseek-ai/dsh-settings'
import type { VisionRouteConfig } from './types.ts'

/** Cordis plugin name used in transcript provenance. */
export const name = 'vision-toolkit'

/** User-settings namespace for the auxiliary vision route. */
export const VISION_TOOLKIT_SETTINGS_NAMESPACE = settingsNamespace('vision-toolkit')

/** Settings read before each eligible call, allowing live updates. */
export interface VisionToolkitSettings {
  /** Whether the vision route chain is enabled. */
  enabled?: boolean
  /** Explicit vision routes in failover order. */
  routes?: VisionRouteConfig[]
  /** Maximum output tokens per auxiliary vision call. */
  maxTokens?: number
  /** When true, also discover image-capable models from the model list. */
  autoDiscover?: boolean
  /** Provider routes whose models are ALL treated as vision candidates, even without an image-modality declaration. */
  visionProviders?: string[]
  /** Explicit Chromium-family executable for vision_html_shot, when auto-detection fails. */
  browserPath?: string
}

/** Schema for {@link VisionToolkitSettings}. */
export const VisionToolkitSettings: z<VisionToolkitSettings> = z.object({
  enabled: z.boolean().default(false),
  routes: z.array(z.object({
    provider: z.string(),
    model: z.string(),
  })).default([]),
  maxTokens: z.number().default(1200),
  autoDiscover: z.boolean().default(true),
  visionProviders: z.array(z.string()).default([]),
  browserPath: z.string(),
})

/** Composition defaults. Settings can replace these values without restart. */
export interface Config extends VisionToolkitSettings {}

/** Loader-validated schema for {@link Config}. */
export const Config: z<Config> = VisionToolkitSettings

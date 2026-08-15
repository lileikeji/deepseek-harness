/** Structured vision-toolkit vocabulary. @module @deepseek-ai/dsh-vision-toolkit/types */

import type { ImageMediaType } from '@deepseek-ai/dsh-attachment'

/** A bounding box in original-image pixel coordinates (inclusive). */
export interface BoundingBox {
  x1: number
  y1: number
  x2: number
  y2: number
}

/** A durable image reference exactly as a tool receives it (attachmentId is a plain string). */
export interface ImageAttachmentInput {
  attachmentId: string
  mediaType: ImageMediaType
  bytes: number
  width: number
  height: number
  name?: string
}

/** How a tool names the image to process: a file path or a durable attachment. */
export interface ImageSource {
  path?: string
  attachment?: ImageAttachmentInput
}

/** One explicit vision route a user names in settings (provider/model, no token cap). */
export interface VisionRouteConfig {
  /** Provider route key that owns the model. */
  provider: string
  /** Model id to call. */
  model: string
}

/** The configured auxiliary vision route. */
export interface VisionRoute {
  provider: string
  model: string
  maxTokens: number
}

/** A bounding box the model returned, matched against the original image. */
export interface LocatedBox extends BoundingBox {
  /** The visual model's raw answer, preserved for verification. */
  raw: string
}

/** One palette entry produced by vision_dominant_colors. */
export interface DominantColor {
  hex: string
  rgb: [number, number, number]
  coverage: number
}

/** The numeric summary of one vision_pixel_diff. */
export interface PixelDiffSummary {
  width: number
  height: number
  changedPixels: number
  totalPixels: number
  changedRatio: number
  maxDelta: number
  meanDelta: number
}

/** Pixel-level comparison and changed-pixel heatmap rendering. */

import sharp from 'sharp'
import type { PixelDiffSummary } from './types.ts'

/** Maximum-delta threshold above which one pixel counts as changed. */
const DEFAULT_THRESHOLD = 16

/**
 * Compare two encoded images, both normalized to their common maximum size,
 * and render a heatmap in which changed pixels are red over a grayscale base.
 * @param a - first encoded image.
 * @param b - second encoded image.
 * @param threshold - per-channel max-delta threshold (default 16).
 * @returns the numeric summary and the PNG heatmap bytes.
 */
export async function computePixelDiff(
  a: Uint8Array,
  b: Uint8Array,
  threshold: number = DEFAULT_THRESHOLD,
): Promise<{ summary: PixelDiffSummary; heatmap: Buffer }> {
  const am = await sharp(a).metadata()
  const bm = await sharp(b).metadata()
  const width = Math.max(am.width, bm.width)
  const height = Math.max(am.height, bm.height)
  if (width === 0 || height === 0) throw new Error('pixel diff requires two decodable images')
  const A = await sharp(a).ensureAlpha().resize(width, height, { fit: 'fill' }).raw().toBuffer()
  const B = await sharp(b).ensureAlpha().resize(width, height, { fit: 'fill' }).raw().toBuffer()
  const total = width * height
  const heat = Buffer.alloc(total * 4)
  let changedPixels = 0
  let maxDelta = 0
  let sumDelta = 0
  for (let i = 0; i < total; i++) {
    const o = i * 4
    const dr = Math.abs((A[o] as number) - (B[o] as number))
    const dg = Math.abs((A[o + 1] as number) - (B[o + 1] as number))
    const db = Math.abs((A[o + 2] as number) - (B[o + 2] as number))
    const delta = Math.max(dr, dg, db)
    if (delta > maxDelta) maxDelta = delta
    sumDelta += delta
    const changed = delta > threshold
    if (changed) {
      changedPixels += 1
      heat[o] = 255
      heat[o + 1] = 0
      heat[o + 2] = 0
      heat[o + 3] = 255
    } else {
      const lum = Math.round(0.299 * (A[o] as number) + 0.587 * (A[o + 1] as number) + 0.114 * (A[o + 2] as number))
      heat[o] = lum
      heat[o + 1] = lum
      heat[o + 2] = lum
      heat[o + 3] = 128
    }
  }
  const heatmap = await sharp(heat, { raw: { width, height, channels: 4 } }).png().toBuffer()
  const summary: PixelDiffSummary = {
    width,
    height,
    changedPixels,
    totalPixels: total,
    changedRatio: Number((changedPixels / total).toFixed(4)),
    maxDelta,
    meanDelta: Number((sumDelta / total).toFixed(2)),
  }
  return { summary, heatmap }
}

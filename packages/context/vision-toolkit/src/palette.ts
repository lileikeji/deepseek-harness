/** Dominant-color extraction over a downscaled raster. */

import sharp from 'sharp'
import type { DominantColor } from './types.ts'

/** Downscale target: the longest side is capped at this many pixels before quantization. */
const SAMPLE_SIZE = 64

/**
 * Extract the most frequent colors of an encoded image. Pixels are bucketed by
 * their top 4 bits per channel and the most frequent buckets report their
 * average RGB, hex form, and coverage fraction.
 * @param data - encoded image bytes.
 * @param count - number of palette entries to return.
 * @returns up to `count` colors, most frequent first.
 */
export async function dominantColors(data: Uint8Array, count: number): Promise<DominantColor[]> {
  const { data: raw, info } = await sharp(data)
    .ensureAlpha()
    .resize(SAMPLE_SIZE, SAMPLE_SIZE, { fit: 'inside' })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const width = info.width
  const height = info.height
  const total = width * height
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>()
  for (let i = 0; i < total; i++) {
    const o = i * 4
    const r = raw[o] as number
    const g = raw[o + 1] as number
    const b = raw[o + 2] as number
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const bucket = buckets.get(key)
    if (bucket === undefined) buckets.set(key, { r, g, b, n: 1 })
    else {
      bucket.r += r
      bucket.g += g
      bucket.b += b
      bucket.n += 1
    }
  }
  return [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, count)
    .map(({ r, g, b, n }) => {
      const red = Math.round(r / n)
      const green = Math.round(g / n)
      const blue = Math.round(b / n)
      return {
        hex: '#' + [red, green, blue].map(v => v.toString(16).padStart(2, '0')).join(''),
        rgb: [red, green, blue] as [number, number, number],
        coverage: Number((n / total).toFixed(4)),
      }
    })
}

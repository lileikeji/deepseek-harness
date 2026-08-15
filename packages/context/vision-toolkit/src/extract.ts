/** Foreground extraction by edge-connected background-color removal. */

import sharp from 'sharp'

const TOLERANCE = 40

/** RGB distance to the estimated background color. */
function distance(r: number, g: number, b: number, bg: { r: number; g: number; b: number }): number {
  return Math.hypot(r - bg.r, g - bg.g, b - bg.b)
}

/**
 * Remove the background of an image by flood-filling from the border over
 * pixels close to the corner-estimated background color, leaving the rest
 * opaque. Works on solid or smooth backgrounds; it is not a segmentation model.
 * @param data - encoded image bytes.
 * @param tolerance - RGB distance below which a pixel is treated as background.
 * @returns a PNG buffer with transparency where the background was removed.
 */
export async function extractForeground(data: Uint8Array, tolerance: number = TOLERANCE): Promise<Buffer> {
  const { data: raw, info } = await sharp(data).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const w = info.width
  const h = info.height
  // Estimate the background from the four corners.
  const corners: [number, number][] = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]
  let br = 0, bg = 0, bb = 0
  for (const [x, y] of corners) {
    const o = (y * w + x) * 4
    br += raw[o] as number; bg += raw[o + 1] as number; bb += raw[o + 2] as number
  }
  const background = { r: br / 4, g: bg / 4, b: bb / 4 }

  const backgroundMask = new Uint8Array(w * h)
  const queue: number[] = []
  const enqueue = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const idx = y * w + x
    if (backgroundMask[idx] === 1) return
    const o = idx * 4
    if (distance(raw[o] as number, raw[o + 1] as number, raw[o + 2] as number, background) <= tolerance) {
      backgroundMask[idx] = 1
      queue.push(idx)
    }
  }
  for (let x = 0; x < w; x++) { enqueue(x, 0); enqueue(x, h - 1) }
  for (let y = 0; y < h; y++) { enqueue(0, y); enqueue(w - 1, y) }
  while (queue.length > 0) {
    const idx = queue.pop() as number
    const x = idx % w
    const y = (idx - x) / w
    enqueue(x + 1, y); enqueue(x - 1, y); enqueue(x, y + 1); enqueue(x, y - 1)
  }

  const out = Buffer.alloc(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    const o = i * 4
    out[o] = raw[o] as number
    out[o + 1] = raw[o + 1] as number
    out[o + 2] = raw[o + 2] as number
    out[o + 3] = backgroundMask[i] === 1 ? 0 : (raw[o + 3] as number)
  }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
}

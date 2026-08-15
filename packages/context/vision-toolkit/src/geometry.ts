/** Bounding-box parsing and clamping for grounded vision output. */

import type { BoundingBox } from './types.ts'

const NUMBER_PATTERN = /-?\d+/g

/** Labeled-form extractors; each label carries a digit, so a bare number scan would misread them. */
const LABELED_PATTERNS = {
  x1: /x1\s*[:=]\s*(-?\d+)/i,
  y1: /y1\s*[:=]\s*(-?\d+)/i,
  x2: /x2\s*[:=]\s*(-?\d+)/i,
  y2: /y2\s*[:=]\s*(-?\d+)/i,
} as const

/** Round four raw coordinates into one box. */
function roundBox(x1: number, y1: number, x2: number, y2: number): BoundingBox {
  return { x1: Math.round(x1), y1: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2) }
}

/**
 * Parse the visual model's bounding-box answer ("x1: 1, y1: 2, x2: 3, y2: 4",
 * or a JSON `[x1,y1,x2,y2]`) into a box, or null when no four numbers appear.
 * @param text - raw model output.
 * @returns the parsed box, or null.
 */
export function parseBoundingBox(text: string): BoundingBox | null {
  const labeled = {
    x1: LABELED_PATTERNS.x1.exec(text),
    y1: LABELED_PATTERNS.y1.exec(text),
    x2: LABELED_PATTERNS.x2.exec(text),
    y2: LABELED_PATTERNS.y2.exec(text),
  }
  if (labeled.x1 !== null && labeled.y1 !== null && labeled.x2 !== null && labeled.y2 !== null) {
    return roundBox(Number(labeled.x1[1]), Number(labeled.y1[1]), Number(labeled.x2[1]), Number(labeled.y2[1]))
  }
  const values = text.match(NUMBER_PATTERN)?.map(Number)
  if (values === undefined || values.length < 4) return null
  const [x1, y1, x2, y2] = values as [number, number, number, number]
  if (![x1, y1, x2, y2].every(Number.isFinite)) return null
  return roundBox(x1, y1, x2, y2)
}

/**
 * Clamp one box into the image's pixel bounds.
 * @param box - the box to clamp.
 * @param width - the image width in pixels.
 * @param height - the image height in pixels.
 * @returns the box with every edge within the image bounds.
 */
export function clampBox(box: BoundingBox, width: number, height: number): BoundingBox {
  return {
    x1: Math.max(0, Math.min(box.x1, width)),
    y1: Math.max(0, Math.min(box.y1, height)),
    x2: Math.max(0, Math.min(box.x2, width)),
    y2: Math.max(0, Math.min(box.y2, height)),
  }
}

/**
 * Clamp one box to image bounds and project it to sharp's extract rectangle.
 * @param box - the inclusive box to clamp.
 * @param width - the image width in pixels.
 * @param height - the image height in pixels.
 * @returns the sharp extract rectangle (left/top/width/height).
 */
export function clampRegion(
  box: BoundingBox,
  width: number,
  height: number,
): { left: number; top: number; width: number; height: number } {
  const c = clampBox(box, width, height)
  return { left: c.x1, top: c.y1, width: Math.max(0, c.x2 - c.x1), height: Math.max(0, c.y2 - c.y1) }
}

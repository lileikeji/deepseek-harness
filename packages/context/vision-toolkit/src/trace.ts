/** Deterministic SVG tracing of flat high-contrast graphics. */

import sharp from 'sharp'

/** The SVG output and the contour/point counts of one trace. */
export interface TraceResult {
  svg: string
  contours: number
  points: number
}

const MAX_DIMENSION = 512
const THRESHOLD = 128

/** Clockwise 8-neighbor deltas. */
const NEIGHBORS = [
  [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1],
] as const

/** Trace every foreground contour with Moore-neighbor boundary tracing. */
function traceContours(binary: Uint8Array, w: number, h: number): number[][][] {
  const visited = new Uint8Array(w * h)
  const contours: number[][][] = []
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : binary[y * w + x] as number)
  const isBoundary = (x: number, y: number): boolean =>
    at(x, y) === 1 && (at(x, y - 1) === 0 || at(x + 1, y) === 0 || at(x, y + 1) === 0 || at(x - 1, y) === 0)

  for (let startY = 0; startY < h; startY++) {
    for (let startX = 0; startX < w; startX++) {
      if (!isBoundary(startX, startY)) continue
      const key = startY * w + startX
      if (visited[key] === 1) continue
      const contour: number[][] = []
      let cx = startX
      let cy = startY
      let backX = startX
      let backY = startY - 1
      for (const [dx, dy] of NEIGHBORS) {
        if (at(startX + dx, startY + dy) === 0) { backX = startX + dx; backY = startY + dy; break }
      }
      for (let guard = 0; guard < w * h * 2; guard++) {
        contour.push([cx, cy])
        visited[cy * w + cx] = 1
        const backIndex = NEIGHBORS.findIndex(([dx, dy]) => cx + dx === backX && cy + dy === backY)
        const from = backIndex === -1 ? 0 : backIndex
        let nextX = -1
        let nextY = -1
        for (let step = 1; step <= 8; step++) {
          const [dx, dy] = NEIGHBORS[(from + step) % 8] as readonly [number, number]
          const nx = cx + dx
          const ny = cy + dy
          if (at(nx, ny) === 1) { nextX = nx; nextY = ny; break }
        }
        if (nextX === -1) break
        const nextIndex = NEIGHBORS.findIndex(([dx, dy]) => cx + dx === nextX && cy + dy === nextY)
        const backIdx = nextIndex === -1 ? 0 : (nextIndex + 7) % 8
        const back = NEIGHBORS[backIdx] ?? NEIGHBORS[0]
        backX = cx + back[0]
        backY = cy + back[1]
        cx = nextX
        cy = nextY
        if (cx === startX && cy === startY) break
      }
      if (contour.length >= 3) contours.push(contour)
    }
  }
  return contours
}

/** Simplify one closed contour with the Douglas-Peucker algorithm. */
function simplify(pts: number[][], epsilon: number): number[][] {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = 1
  keep[pts.length - 1] = 1
  const stack: [number, number][] = [[0, pts.length - 1]]
  const dist = (a: number[], b: number[], p: number[]): number => {
    const dx = (b[0] as number) - (a[0] as number)
    const dy = (b[1] as number) - (a[1] as number)
    if (dx === 0 && dy === 0) return Math.hypot((p[0] as number) - (a[0] as number), (p[1] as number) - (a[1] as number))
    const cross = dy * (p[0] as number) - dx * (p[1] as number) + (b[0] as number) * (a[1] as number) - (b[1] as number) * (a[0] as number)
    return Math.abs(cross) / Math.hypot(dx, dy)
  }
  while (stack.length > 0) {
    const [start, end] = stack.pop() as [number, number]
    let maxDist = 0
    let index = -1
    for (let i = start + 1; i < end; i++) {
      const d = dist(pts[start] as number[], pts[end] as number[], pts[i] as number[])
      if (d > maxDist) { maxDist = d; index = i }
    }
    if (maxDist > epsilon && index !== -1) {
      keep[index] = 1
      stack.push([start, index], [index, end])
    }
  }
  return pts.filter((_, i) => keep[i] === 1)
}

/** Trace the closed contour of one boundary into an SVG path command. */
function pathCommand(pts: number[][]): string {
  const [sx, sy] = pts[0] as [number, number]
  const rest = pts.slice(1).map(([x, y]) => `L${x} ${y}`).join(' ')
  return `M${sx} ${sy}${rest}Z`
}

/**
 * Trace the dark shapes of a flat high-contrast image into an editable SVG
 * path. Downscales to at most 512px, thresholds at 50% luminance, traces every
 * contour, and simplifies with Douglas-Peucker (epsilon 1.5px). The LLM does
 * not participate in the geometric fit.
 * @param data - encoded image bytes.
 * @returns the SVG text plus contour and point counts.
 */
export async function traceImage(data: Uint8Array): Promise<TraceResult> {
  const { data: gray, info } = await sharp(data)
    .greyscale()
    .resize(MAX_DIMENSION, MAX_DIMENSION, { fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const w = info.width
  const h = info.height
  const binary = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) binary[i] = (gray[i] as number) < THRESHOLD ? 1 : 0
  const contours = traceContours(binary, w, h)
    .map(c => simplify(c, 1.5))
    .filter(c => c.length >= 3)
  const d = contours.map(pathCommand).join(' ')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="currentColor"><path d="${d}"/></svg>`
  return { svg, contours: contours.length, points: contours.reduce((n, c) => n + c.length, 0) }
}

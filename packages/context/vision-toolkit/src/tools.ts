/** The ten vision_* tool definitions. */

import sharp from 'sharp'
import type { Context } from '@deepseek-ai/cordis'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { FileLocation } from '@deepseek-ai/dsh-tools'
import { clampRegion, parseBoundingBox } from './geometry.ts'
import { refFromInput, renderImageRef, resolveImage, saveImageOutput } from './image-io.ts'
import { dominantColors } from './palette.ts'
import { computePixelDiff } from './diff.ts'
import { traceImage } from './trace.ts'
import { extractForeground } from './extract.ts'
import { renderHtmlShot } from './browser.ts'
import { ATTACHMENT_REF, IMAGE_SOURCE, REGION } from './schema.ts'
import type { EnsembleResult } from './vision.ts'

/** The capabilities the tools read from the owning plugin. */
export interface Toolkit {
  analyze(ref: ImageAttachmentRef, prompt: string, signal: AbortSignal): Promise<string>
  analyzeAll(ref: ImageAttachmentRef, prompt: string, signal: AbortSignal): Promise<EnsembleResult[]>
  browserPath(): string | undefined
}

/** Present follow-along file locations only for the paths that were actually supplied. */
function withLocations(...paths: (string | undefined)[]): { locations?: FileLocation[] } {
  const locations: FileLocation[] = paths
    .filter((p): p is string => typeof p === 'string' && p.length > 0)
    .map(path => ({ path }))
  return locations.length > 0 ? { locations } : {}
}

const GLANCE_DESC = 'Ask a focused question about an image (or OCR its text) and receive a text answer. Use this to look at an image when the primary model is text-only.'
const GROUND_DESC = 'Locate one object, label, or UI element in an image and return its inclusive pixel bounding box in original-image coordinates.'
const DETECT_DESC = 'Enumerate the visible elements in an image (or a region) in reading order, then list the named entities and the relations between them, with verbatim text and pixel boxes.'

/**
 * Register every vision_* tool on the plugin context.
 * @param ctx - the plugin context owning the tool registry.
 * @param toolkit - the vision route and analyze capability the tools read.
 */
export function registerTools(ctx: Context, toolkit: Toolkit): void {
  ctx.tools.register(defineTool({
    name: 'vision_glance',
    description: GLANCE_DESC,
    parameters: {
      image: { ...IMAGE_SOURCE, required: true, description: 'The image to inspect (a file path or a durable attachment).' },
      question: { type: 'string', required: true, description: 'What to report about the image, e.g. a question, or "OCR all visible text".' },
      ensemble: { type: 'boolean', description: 'When true, run every available vision route concurrently and return each answer (default false: first-success failover).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { text: { type: 'string', required: true } },
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    isConcurrencySafe: () => true,
    execute: async (args, exec) => {
      const { ref } = await resolveImage(ctx, exec, args.image)
      if (args.ensemble === true) {
        const results = await toolkit.analyzeAll(ref, args.question, exec.signal)
        return { text: results.map(r => `[${r.route.provider}/${r.route.model}]\n${r.text}`).join('\n\n') }
      }
      return { text: await toolkit.analyze(ref, args.question, exec.signal) }
    },
    presentCall: args => ({ card: 'generic', title: 'Inspect image', kind: 'read', ...withLocations(args.image.path) }),
  }))

  ctx.tools.register(defineTool({
    name: 'vision_ground',
    description: GROUND_DESC,
    parameters: {
      image: { ...IMAGE_SOURCE, required: true, description: 'The image to search (a file path or a durable attachment).' },
      target: { type: 'string', required: true, description: 'The object, label, or UI element to locate.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          x1: { type: 'integer', required: true },
          y1: { type: 'integer', required: true },
          x2: { type: 'integer', required: true },
          y2: { type: 'integer', required: true },
          raw: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `x1: ${value.x1}, y1: ${value.y1}, x2: ${value.x2}, y2: ${value.y2}` }],
    },
    isConcurrencySafe: () => true,
    execute: async (args, exec) => {
      const { ref } = await resolveImage(ctx, exec, args.image)
      const prompt = `Locate "${args.target}" in the image. Return ONE line only, as: x1: <int>, y1: <int>, x2: <int>, y2: <int> — the inclusive bounding box in original pixel coordinates. If the target is absent, return the single word: none`
      const raw = await toolkit.analyze(ref, prompt, exec.signal)
      const box = parseBoundingBox(raw)
      if (box === null) throw new Error(`vision_ground: the visual model did not return a bounding box for "${args.target}" (output: ${raw})`)
      const c = clampRegion(box, ref.width, ref.height)
      return { x1: c.left, y1: c.top, x2: c.left + c.width, y2: c.top + c.height, raw }
    },
    presentCall: args => ({ card: 'generic', title: `Locate ${args.target}`, kind: 'search', ...withLocations(args.image.path) }),
  }))

  ctx.tools.register(defineTool({
    name: 'vision_detect',
    description: DETECT_DESC,
    parameters: {
      image: { ...IMAGE_SOURCE, required: true, description: 'The image to enumerate (a file path or a durable attachment).' },
      region: { ...REGION, description: 'Optional pixel region to enumerate instead of the whole image.' },
      hint: { type: 'string', description: 'Optional element kind to focus on, e.g. "buttons".' },
      ensemble: { type: 'boolean', description: 'When true, run every available vision route concurrently and return each answer (default false: first-success failover).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { text: { type: 'string', required: true } },
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    isConcurrencySafe: () => true,
    execute: async (args, exec) => {
      const { ref } = await resolveImage(ctx, exec, args.image)
      const region = args.region === undefined
        ? ''
        : ` Restrict the enumeration to the pixel region x1=${args.region.x1}, y1=${args.region.y1}, x2=${args.region.x2}, y2=${args.region.y2}.`
      const hint = args.hint === undefined || args.hint.length === 0 ? '' : ` Focus on elements of kind "${args.hint}".`
      const prompt = `List every visible element in the image${hint}${region} as a numbered list in reading order. For each: "N. <label> x1: <int>, y1: <int>, x2: <int>, y2: <int>". Include verbatim visible text where present. Then append "Entities: <name> (<type>)" for every named thing, and "Relations: <subject> — <predicate> — <object>" for every visible relationship.`
      if (args.ensemble === true) {
        const results = await toolkit.analyzeAll(ref, prompt, exec.signal)
        return { text: results.map(r => `[${r.route.provider}/${r.route.model}]\n${r.text}`).join('\n\n') }
      }
      return { text: await toolkit.analyze(ref, prompt, exec.signal) }
    },
    presentCall: args => ({ card: 'generic', title: 'Enumerate image elements', kind: 'read', ...withLocations(args.image.path) }),
  }))

  ctx.tools.register(defineTool({
    name: 'vision_crop',
    description: 'Cut a pixel region out of an image and persist it as a new durable image attachment.',
    parameters: {
      image: { ...IMAGE_SOURCE, required: true, description: 'The image to crop (a file path or a durable attachment).' },
      region: { ...REGION, required: true, description: 'The inclusive pixel region to cut, in original-image coordinates.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          attachment: { ...ATTACHMENT_REF, required: true },
          width: { type: 'integer', required: true },
          height: { type: 'integer', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `Cropped ${value.width}x${value.height} px region. Reuse it as image.attachment with: ${renderImageRef(refFromInput(value.attachment), '')}`,
      }],
    },
    isConcurrencySafe: () => true,
    execute: async (args, exec) => {
      const { ref, data } = await resolveImage(ctx, exec, args.image)
      const region = clampRegion(args.region, ref.width, ref.height)
      if (region.width <= 0 || region.height <= 0) throw new Error('vision_crop: the region is empty after clamping to the image bounds')
      const out = await sharp(data)
        .extract({ left: region.left, top: region.top, width: region.width, height: region.height })
        .png()
        .toBuffer()
      const attachment = await saveImageOutput(ctx, out, 'image/png', 'crop.png')
      return { attachment: { ...attachment }, width: region.width, height: region.height }
    },
    presentCall: args => ({ card: 'generic', title: 'Crop image region', kind: 'edit', ...withLocations(args.image.path) }),
  }))

  ctx.tools.register(defineTool({
    name: 'vision_pixel_diff',
    description: 'Compare two screenshots pixel by pixel and return changed-pixel statistics plus a heatmap image attachment.',
    parameters: {
      before: { ...IMAGE_SOURCE, required: true, description: 'The before image (a file path or a durable attachment).' },
      after: { ...IMAGE_SOURCE, required: true, description: 'The after image (a file path or a durable attachment).' },
      threshold: { type: 'integer', description: 'Per-channel max-delta threshold above which a pixel counts as changed (default 16).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          summary: {
            type: 'object',
            additionalProperties: false,
            properties: {
              width: { type: 'integer', required: true },
              height: { type: 'integer', required: true },
              changedPixels: { type: 'integer', required: true },
              totalPixels: { type: 'integer', required: true },
              changedRatio: { type: 'number', required: true },
              maxDelta: { type: 'integer', required: true },
              meanDelta: { type: 'number', required: true },
            },
            required: true,
          },
          attachment: { ...ATTACHMENT_REF, required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `Pixel diff ${value.summary.width}x${value.summary.height}: ${value.summary.changedPixels}/${value.summary.totalPixels} pixels changed (${(value.summary.changedRatio * 100).toFixed(2)}%), maxDelta ${value.summary.maxDelta}, meanDelta ${value.summary.meanDelta}. Heatmap: ${renderImageRef(refFromInput(value.attachment), '')}`,
      }],
    },
    isConcurrencySafe: () => true,
    execute: async (args, exec) => {
      const a = await resolveImage(ctx, exec, args.before)
      const b = await resolveImage(ctx, exec, args.after)
      const threshold = args.threshold ?? 16
      if (!Number.isInteger(threshold) || threshold < 0 || threshold > 255) throw new Error('vision_pixel_diff: threshold must be an integer from 0 through 255')
      const { summary, heatmap } = await computePixelDiff(a.data, b.data, threshold)
      const attachment = await saveImageOutput(ctx, heatmap, 'image/png', 'diff-heatmap.png')
      return { summary, attachment: { ...attachment } }
    },
    presentCall: args => ({ card: 'generic', title: 'Diff two images', kind: 'execute', ...withLocations(args.before.path, args.after.path) }),
  }))

  ctx.tools.register(defineTool({
    name: 'vision_dominant_colors',
    description: 'Extract the most frequent colors of an image and return their hex, RGB, and coverage fraction.',
    parameters: {
      image: { ...IMAGE_SOURCE, required: true, description: 'The image to analyze (a file path or a durable attachment).' },
      count: { type: 'integer', description: 'Number of palette entries to return (default 5).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          colors: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                hex: { type: 'string', required: true },
                rgb: { type: 'array', items: { type: 'integer' }, required: true },
                coverage: { type: 'number', required: true },
              },
            },
            required: true,
          },
        },
      },
      render: (_args, value) => [{ type: 'text', text: value.colors.map(c => `${c.hex} rgb(${c.rgb.join(', ')}) ${(c.coverage * 100).toFixed(1)}%`).join('\n') }],
    },
    isConcurrencySafe: () => true,
    execute: async (args, exec) => {
      const count = args.count ?? 5
      if (!Number.isInteger(count) || count < 1 || count > 32) throw new Error('vision_dominant_colors: count must be an integer from 1 through 32')
      const { data } = await resolveImage(ctx, exec, args.image)
      return { colors: await dominantColors(data, count) }
    },
    presentCall: args => ({ card: 'generic', title: 'Extract dominant colors', kind: 'read', ...withLocations(args.image.path) }),
  }))

  ctx.tools.register(defineTool({
    name: 'vision_long_screenshot_ocr',
    description: 'OCR a tall or scrolling screenshot by slicing it into overlapping bands and OCRing each band, preserving reading order.',
    parameters: {
      image: { ...IMAGE_SOURCE, required: true, description: 'The tall image to OCR (a file path or a durable attachment).' },
      band_height: { type: 'integer', description: 'Slice height in pixels (default 1500).' },
      overlap: { type: 'integer', description: 'Overlap between consecutive slices in pixels (default 200).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          text: { type: 'string', required: true },
          slices: { type: 'integer', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    isConcurrencySafe: () => false,
    execute: async (args, exec) => {
      const bandHeight = args.band_height ?? 1500
      const overlap = args.overlap ?? 200
      if (!Number.isInteger(bandHeight) || bandHeight < 1) throw new Error('vision_long_screenshot_ocr: band_height must be a positive integer')
      if (!Number.isInteger(overlap) || overlap < 0 || overlap >= bandHeight) throw new Error('vision_long_screenshot_ocr: overlap must be a non-negative integer smaller than band_height')
      const { data } = await resolveImage(ctx, exec, args.image)
      const meta = await sharp(data).metadata()
      const width = meta.width
      const height = meta.height
      const step = bandHeight - overlap
      const parts: string[] = []
      for (let top = 0; top < height; top += step) {
        const sliceHeight = Math.min(bandHeight, height - top)
        const slice = await sharp(data).extract({ left: 0, top, width, height: sliceHeight }).png().toBuffer()
        const sliceRef = await saveImageOutput(ctx, slice, 'image/png', `slice-${top}.png`)
        const prompt = `OCR all visible text in this slice of a taller screenshot (slice starts at y=${top}). Preserve speaker names, timestamps, and reading order. Merge only genuinely repeated content across slices.`
        const text = await toolkit.analyze(sliceRef, prompt, exec.signal)
        parts.push(`[y=${top}..${top + sliceHeight}]\n${text}`)
        if (top + sliceHeight >= height) break
      }
      return { text: parts.join('\n\n'), slices: parts.length }
    },
    presentCall: args => ({ card: 'generic', title: 'OCR long screenshot', kind: 'read', ...withLocations(args.image.path) }),
  }))

  ctx.tools.register(defineTool({
    name: 'vision_trace',
    description: 'Trace the dark shapes of a flat high-contrast image (an icon, logo, or line art) into an editable SVG path. Local and deterministic; no model call.',
    parameters: {
      image: { ...IMAGE_SOURCE, required: true, description: 'The image to trace (a file path or a durable attachment).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          svg: { type: 'string', required: true },
          contours: { type: 'integer', required: true },
          points: { type: 'integer', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `Traced ${value.contours} contour(s), ${value.points} point(s):\n\n${value.svg}` }],
    },
    isConcurrencySafe: () => true,
    execute: async (args, exec) => {
      const { data } = await resolveImage(ctx, exec, args.image)
      return traceImage(data)
    },
    presentCall: args => ({ card: 'generic', title: 'Trace image to SVG', kind: 'read', ...withLocations(args.image.path) }),
  }))

  ctx.tools.register(defineTool({
    name: 'vision_extract_fg',
    description: 'Remove the background of an image (solid or smooth backgrounds) and return the foreground as a transparent PNG attachment. Local; no model call.',
    parameters: {
      image: { ...IMAGE_SOURCE, required: true, description: 'The image to extract the foreground from.' },
      tolerance: { type: 'integer', description: 'RGB distance below which a pixel counts as background (default 40).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          attachment: { ...ATTACHMENT_REF, required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `Foreground extracted. Reuse as image.attachment with: ${renderImageRef(refFromInput(value.attachment), '')}` }],
    },
    isConcurrencySafe: () => true,
    execute: async (args, exec) => {
      const tolerance = args.tolerance ?? 40
      if (!Number.isInteger(tolerance) || tolerance < 0 || tolerance > 255) throw new Error('vision_extract_fg: tolerance must be an integer from 0 through 255')
      const { data } = await resolveImage(ctx, exec, args.image)
      const png = await extractForeground(data, tolerance)
      const attachment = await saveImageOutput(ctx, png, 'image/png', 'foreground.png')
      return { attachment: { ...attachment } }
    },
    presentCall: args => ({ card: 'generic', title: 'Extract foreground', kind: 'edit', ...withLocations(args.image.path) }),
  }))

  ctx.tools.register(defineTool({
    name: 'vision_html_shot',
    description: 'Render an HTML document to a PNG screenshot through a headless Chromium-family browser. Needs a headless browser (set browserPath in Settings when auto-detection fails).',
    parameters: {
      html: { type: 'string', required: true, description: 'The complete HTML document to render.' },
      width: { type: 'integer', description: 'Viewport width in pixels (default 1280).' },
      height: { type: 'integer', description: 'Viewport height in pixels (default 800).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          attachment: { ...ATTACHMENT_REF, required: true },
          width: { type: 'integer', required: true },
          height: { type: 'integer', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `Rendered ${value.width}x${value.height} screenshot. Reuse as image.attachment with: ${renderImageRef(refFromInput(value.attachment), '')}` }],
    },
    isConcurrencySafe: () => false,
    execute: async (args, exec) => {
      const width = args.width ?? 1280
      const height = args.height ?? 800
      if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) throw new Error('vision_html_shot: width and height must be positive integers')
      const png = await renderHtmlShot(ctx, exec, args.html, width, height, toolkit.browserPath())
      const attachment = await saveImageOutput(ctx, png, 'image/png', 'screenshot.png')
      return { attachment: { ...attachment }, width, height }
    },
    presentCall: () => ({ card: 'generic', title: 'Render HTML screenshot', kind: 'execute' }),
  }))
}

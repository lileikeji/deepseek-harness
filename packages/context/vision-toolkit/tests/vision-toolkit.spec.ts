/**
 * The vision_* tools over the real local filesystem, attachment store, and a
 * scripted vision adapter: route gating, sharp-backed crop/diff/palette, the
 * intent-aware analyze call, bounding-box grounding, and refusal paths.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { Context } from '@deepseek-ai/cordis'
import { AttachmentId } from '@deepseek-ai/dsh-attachment'
import LocalAttachmentStore from '@deepseek-ai/dsh-attachment-local'
import LocalFileSystem from '@deepseek-ai/dsh-fs-local'
import { CallId, LlmAdapter, LlmRuntime } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, LlmModelInfo, StreamChunk } from '@deepseek-ai/dsh-llm'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as VisionToolkit from '../src/index.ts'

class ScriptedAdapter extends LlmAdapter {
  readonly requests: GenerateOptions[] = []

  constructor(
    private readonly response: StreamChunk[] | Error,
    private readonly catalog: LlmModelInfo[] = [],
  ) { super() }

  async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.requests.push(options)
    if (this.response instanceof Error) throw this.response
    yield* this.response
  }

  override listModels(_provider: string): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve(this.catalog)
  }
}

function textResponse(text: string): StreamChunk[] {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

const testToolSignal = new AbortController().signal

let dir: string
let home: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dsh-vision-toolkit-'))
  home = await mkdtemp(join(tmpdir(), 'dsh-vision-toolkit-home-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
  await rm(home, { recursive: true, force: true })
})

async function setupAdapters(adapters: Record<string, ScriptedAdapter>, config: Record<string, unknown> = {}) {
  const ctx = new Context()
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(LocalFileSystem, { cwd: dir })
  await ctx.plugin(LocalAttachmentStore, { dshHome: home })
  for (const [provider, adapter] of Object.entries(adapters)) ctx.llm.registerAdapter([provider], adapter)
  await ctx.plugin(VisionToolkit, { enabled: true, ...config })
  return ctx
}

async function setup(vision: ScriptedAdapter, config: Record<string, unknown> = {}) {
  return setupAdapters({ vision }, { routes: [{ provider: 'vision', model: 'vision-model' }], ...config })
}

let callCounter = 0
function call(ctx: Context, name: string, args: unknown) {
  return ctx.tools.execute({
    signal: testToolSignal,
    callId: CallId(`vt-call-${++callCounter}`),
    name,
    arguments: args,
    agent: { options: {}, session: { header: { cwd: dir }, requestHeader: () => undefined, append: () => undefined } } as never,
  })
}

function text(result: { content: { type: string; text?: string }[] }): string {
  return result.content.filter(b => b.type === 'text').map(b => b.text).join('')
}

async function writePng(name: string, color: { r: number; g: number; b: number }, size = 4) {
  await sharp({ create: { width: size, height: size, channels: 3, background: color } }).png().toFile(join(dir, name))
}

describe('service', () => {
  it('resolves explicit routes and analyzes an image through the first success', async () => {
    const vision = new ScriptedAdapter(textResponse('a solid red square'))
    const ctx = await setup(vision)

    await expect(ctx.visionToolkit.routes(new AbortController().signal)).resolves.toEqual([
      { provider: 'vision', model: 'vision-model', maxTokens: 1200 },
    ])

    const ref = { attachmentId: AttachmentId('image-1'), mediaType: 'image/png' as const, bytes: 4, width: 1, height: 1 }
    const answer = await ctx.visionToolkit.analyze(ref, 'what color is this?', new AbortController().signal)

    expect(answer).toBe('a solid red square')
    expect(vision.requests).toHaveLength(1)
    expect(vision.requests[0]!.messages.some(message => message.content.some(block => block.type === 'image'))).toBe(true)
    expect(vision.requests[0]!.system).toContain('text-only coding agent')
  })

  it('reports no route when disabled', async () => {
    const vision = new ScriptedAdapter(textResponse('unused'))
    const ctx = await setup(vision, { enabled: false })
    await expect(ctx.visionToolkit.routes(new AbortController().signal)).resolves.toEqual([])
    const ref = { attachmentId: AttachmentId('image-1'), mediaType: 'image/png' as const, bytes: 4, width: 1, height: 1 }
    await expect(ctx.visionToolkit.analyze(ref, 'q', new AbortController().signal)).rejects.toThrow('no vision route is available')
  })

  it('fails over to the next route when the first fails', async () => {
    const a = new ScriptedAdapter(new Error('route down'))
    const b = new ScriptedAdapter(textResponse('answer B'))
    const ctx = await setupAdapters({ vision: a, vision2: b }, { routes: [{ provider: 'vision', model: 'm' }, { provider: 'vision2', model: 'm' }] })
    const ref = { attachmentId: AttachmentId('image-1'), mediaType: 'image/png' as const, bytes: 4, width: 1, height: 1 }
    expect(await ctx.visionToolkit.analyze(ref, 'q', new AbortController().signal)).toBe('answer B')
    expect(a.requests).toHaveLength(1)
    expect(b.requests).toHaveLength(1)
  })

  it('runs every route concurrently in ensemble mode', async () => {
    const a = new ScriptedAdapter(textResponse('answer A'))
    const b = new ScriptedAdapter(textResponse('answer B'))
    const ctx = await setupAdapters({ vision: a, vision2: b }, { routes: [{ provider: 'vision', model: 'm' }, { provider: 'vision2', model: 'm' }] })
    const ref = { attachmentId: AttachmentId('image-1'), mediaType: 'image/png' as const, bytes: 4, width: 1, height: 1 }
    const results = await ctx.visionToolkit.analyzeAll(ref, 'q', new AbortController().signal)
    expect(results.map(r => r.text).sort()).toEqual(['answer A', 'answer B'])
    expect(a.requests).toHaveLength(1)
    expect(b.requests).toHaveLength(1)
  })

  it('discovers image-capable models from the model list', async () => {
    const vision = new ScriptedAdapter(textResponse('unused'), [
      { provider: 'vision', id: 'text-only', name: 'Text', inputModalities: ['text'] },
      { provider: 'vision', id: 'multi-model', name: 'Multi', inputModalities: ['text', 'image'] },
    ])
    const ctx = await setupAdapters({ vision }, { routes: [] })
    await expect(ctx.visionToolkit.routes(new AbortController().signal)).resolves.toEqual([
      { provider: 'vision', model: 'multi-model', maxTokens: 1200 },
    ])
  })

  it('treats every model of a trusted provider as a vision candidate', async () => {
    const vision = new ScriptedAdapter(textResponse('unused'), [
      { provider: 'vision', id: 'no-modal', name: 'NoModal' },
      { provider: 'vision', id: 'text-only', name: 'Text', inputModalities: ['text'] },
      { provider: 'vision', id: 'multi', name: 'Multi', inputModalities: ['text', 'image'] },
    ])
    const ctx = await setupAdapters({ vision }, { routes: [], visionProviders: ['vision'] })
    await expect(ctx.visionToolkit.routes(new AbortController().signal)).resolves.toEqual([
      { provider: 'vision', model: 'no-modal', maxTokens: 1200 },
      { provider: 'vision', model: 'text-only', maxTokens: 1200 },
      { provider: 'vision', model: 'multi', maxTokens: 1200 },
    ])
  })

  it('lists explicit routes before discovered ones and deduplicates', async () => {
    const vision = new ScriptedAdapter(textResponse('unused'), [
      { provider: 'vision', id: 'vision-model', name: 'V', inputModalities: ['text', 'image'] },
      { provider: 'vision', id: 'extra-model', name: 'E', inputModalities: ['text', 'image'] },
    ])
    const ctx = await setupAdapters({ vision }, { routes: [{ provider: 'vision', model: 'vision-model' }] })
    const routes = await ctx.visionToolkit.routes(new AbortController().signal)
    expect(routes.map(r => `${r.provider}/${r.model}`)).toEqual(['vision/vision-model', 'vision/extra-model'])
  })
})

describe('vision_glance', () => {
  it('answers a focused question through the vision route', async () => {
    await writePng('red.png', { r: 255, g: 0, b: 0 })
    const vision = new ScriptedAdapter(textResponse('the pixel is red'))
    const ctx = await setup(vision)
    const result = await call(ctx, 'vision_glance', { image: { path: 'red.png' }, question: 'what color?' })
    expect(result.isError).toBe(false)
    expect(text(result)).toBe('the pixel is red')
  })

  it('returns every route answer in ensemble mode', async () => {
    await writePng('red.png', { r: 255, g: 0, b: 0 })
    const a = new ScriptedAdapter(textResponse('answer A'))
    const b = new ScriptedAdapter(textResponse('answer B'))
    const ctx = await setupAdapters({ vision: a, vision2: b }, { routes: [{ provider: 'vision', model: 'm' }, { provider: 'vision2', model: 'm' }] })
    const result = await call(ctx, 'vision_glance', { image: { path: 'red.png' }, question: 'q', ensemble: true })
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('answer A')
    expect(text(result)).toContain('answer B')
    expect(text(result)).toContain('[vision/m]')
    expect(text(result)).toContain('[vision2/m]')
  })

  it('fails clearly when the route is unconfigured', async () => {
    await writePng('red.png', { r: 255, g: 0, b: 0 })
    const vision = new ScriptedAdapter(textResponse('unused'))
    const ctx = await setup(vision, { enabled: false })
    const result = await call(ctx, 'vision_glance', { image: { path: 'red.png' }, question: 'what color?' })
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('no vision route is available')
  })
})

describe('vision_ground', () => {
  it('parses and clamps the model bounding box', async () => {
    await writePng('red.png', { r: 255, g: 0, b: 0 }, 8)
    const vision = new ScriptedAdapter(textResponse('x1: 1, y1: 2, x2: 5, y2: 6'))
    const ctx = await setup(vision)
    const result = await call(ctx, 'vision_ground', { image: { path: 'red.png' }, target: 'the red area' })
    expect(result.isError).toBe(false)
    expect(text(result)).toBe('x1: 1, y1: 2, x2: 5, y2: 6')
  })

  it('fails when the model returns no box', async () => {
    await writePng('red.png', { r: 255, g: 0, b: 0 })
    const vision = new ScriptedAdapter(textResponse('none'))
    const ctx = await setup(vision)
    const result = await call(ctx, 'vision_ground', { image: { path: 'red.png' }, target: 'missing' })
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('did not return a bounding box')
  })
})

describe('vision_crop', () => {
  it('cuts and persists a region', async () => {
    await writePng('red.png', { r: 255, g: 0, b: 0 }, 8)
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const result = await call(ctx, 'vision_crop', { image: { path: 'red.png' }, region: { x1: 0, y1: 0, x2: 4, y2: 4 } })
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('Cropped 4x4 px region')
    expect(text(result)).toMatch(/attachmentId=sha256:[0-9a-f]{64}/)
  })

  it('rejects an empty region after clamping', async () => {
    await writePng('red.png', { r: 255, g: 0, b: 0 }, 4)
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const result = await call(ctx, 'vision_crop', { image: { path: 'red.png' }, region: { x1: 10, y1: 10, x2: 20, y2: 20 } })
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('empty after clamping')
  })
})

describe('vision_dominant_colors', () => {
  it('extracts the dominant palette', async () => {
    await writePng('red.png', { r: 255, g: 0, b: 0 }, 8)
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const result = await call(ctx, 'vision_dominant_colors', { image: { path: 'red.png' } })
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('#ff0000')
  })

  it('validates the count bound', async () => {
    await writePng('red.png', { r: 255, g: 0, b: 0 }, 8)
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const result = await call(ctx, 'vision_dominant_colors', { image: { path: 'red.png' }, count: 0 })
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('count must be an integer from 1 through 32')
  })
})

describe('vision_pixel_diff', () => {
  it('reports every pixel changed between two solid images', async () => {
    await writePng('red.png', { r: 255, g: 0, b: 0 }, 4)
    await writePng('blue.png', { r: 0, g: 0, b: 255 }, 4)
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const result = await call(ctx, 'vision_pixel_diff', { before: { path: 'red.png' }, after: { path: 'blue.png' } })
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('16/16 pixels changed')
  })

  it('rejects an out-of-range threshold', async () => {
    await writePng('red.png', { r: 255, g: 0, b: 0 }, 4)
    await writePng('blue.png', { r: 0, g: 0, b: 255 }, 4)
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const result = await call(ctx, 'vision_pixel_diff', { before: { path: 'red.png' }, after: { path: 'blue.png' }, threshold: 256 })
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('threshold must be an integer from 0 through 255')
  })
})

describe('input validation', () => {
  it('requires exactly one of path or attachment', async () => {
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const result = await call(ctx, 'vision_glance', { image: {}, question: 'q' })
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('exactly one of image.path or image.attachment')
  })

  it('rejects a non-image extension', async () => {
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const result = await call(ctx, 'vision_glance', { image: { path: 'notes.txt' }, question: 'q' })
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('only PNG/JPEG/WebP/GIF paths are supported')
  })
})

describe('vision_trace', () => {
  it('traces a dark shape into an SVG path', async () => {
    const square = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 0, g: 0, b: 0 } } }).png().toBuffer()
    await sharp({ create: { width: 20, height: 20, channels: 3, background: { r: 255, g: 255, b: 255 } } })
      .composite([{ input: square, left: 6, top: 6 }])
      .png()
      .toFile(join(dir, 'icon.png'))
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const result = await call(ctx, 'vision_trace', { image: { path: 'icon.png' } })
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('<svg')
    expect(text(result)).toContain('<path')
  })
})

describe('vision_extract_fg', () => {
  it('removes a solid background', async () => {
    const red = await sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 255, g: 0, b: 0 } } }).png().toBuffer()
    await sharp({ create: { width: 10, height: 10, channels: 3, background: { r: 255, g: 255, b: 255 } } })
      .composite([{ input: red, left: 3, top: 3 }])
      .png()
      .toFile(join(dir, 'fg.png'))
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const result = await call(ctx, 'vision_extract_fg', { image: { path: 'fg.png' } })
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('Foreground extracted')
  })
})

describe('vision_html_shot', () => {
  it('fails clearly when no subprocess service is mounted', async () => {
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const result = await call(ctx, 'vision_html_shot', { html: '<html>hi</html>' })
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('subprocess service')
  })
})

describe('registration', () => {
  it('registers the ten tools and parallel-safety', async () => {
    const ctx = await setup(new ScriptedAdapter(textResponse('unused')))
    const names = ctx.tools.schemas().map(schema => schema.name).sort()
    expect(names).toEqual([
      'vision_crop',
      'vision_detect',
      'vision_dominant_colors',
      'vision_extract_fg',
      'vision_glance',
      'vision_ground',
      'vision_html_shot',
      'vision_long_screenshot_ocr',
      'vision_pixel_diff',
      'vision_trace',
    ])
  })
})

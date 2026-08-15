/** Resolve image inputs to durable bytes and persist image outputs. */

import { basename, extname } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { AttachmentError, AttachmentId } from '@deepseek-ai/dsh-attachment'
import type { ImageAttachmentRef, ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { FsError } from '@deepseek-ai/dsh-fs'
import type { ToolExecution } from '@deepseek-ai/dsh-tools'
import type { ImageAttachmentInput, ImageSource } from './types.ts'

const IMAGE_EXTENSIONS: Readonly<Record<string, ImageMediaType>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

/** A resolved image: its durable reference plus the bytes already in hand. */
export interface ResolvedImage {
  ref: ImageAttachmentRef
  data: Uint8Array
}

/**
 * Resolve exactly one of `path` or `attachment` into durable bytes plus a reference.
 * @param ctx - the plugin context providing the filesystem and attachment services.
 * @param exec - the current tool execution (cancellation and session cwd).
 * @param source - the image source naming a file path or a durable attachment.
 * @returns the durable reference and the bytes already in hand.
 */
export async function resolveImage(ctx: Context, exec: ToolExecution, source: ImageSource): Promise<ResolvedImage> {
  const hasPath = typeof source.path === 'string' && source.path.trim().length > 0
  const hasAttachment = source.attachment !== undefined
  if (hasPath === hasAttachment) {
    throw new Error('provide exactly one of image.path or image.attachment')
  }
  if (hasPath) return resolveImagePath(ctx, exec, source.path as string)
  return resolveImageAttachment(ctx, exec, source.attachment as ImageAttachmentInput)
}

/**
 * Persist one image result and return its durable reference.
 * @param ctx - the plugin context providing the attachment service.
 * @param data - the encoded image bytes to persist.
 * @param mediaType - the verified image media type.
 * @param name - optional display name.
 * @returns the durable content-addressed reference.
 */
export async function saveImageOutput(
  ctx: Context,
  data: Uint8Array,
  mediaType: ImageMediaType,
  name?: string,
): Promise<ImageAttachmentRef> {
  const attachments = ctx.get('attachments')
  if (attachments === undefined) throw new Error('no attachment service is mounted; cannot persist an image result')
  return attachments.saveImage({ data, mediaType, ...(name === undefined ? {} : { name }) })
}

/**
 * Re-brand a plain reference received from a tool argument into a durable reference.
 * @param input - the reference exactly as a tool received it.
 * @returns the branded durable reference.
 */
export function refFromInput(input: ImageAttachmentInput): ImageAttachmentRef {
  return {
    attachmentId: AttachmentId(input.attachmentId),
    mediaType: input.mediaType,
    bytes: input.bytes,
    width: input.width,
    height: input.height,
    ...(input.name === undefined ? {} : { name: input.name }),
  }
}

/**
 * Render one durable reference as a compact line the model can copy back into a tool argument.
 * @param ref - the durable reference to render.
 * @param label - optional prefix label.
 * @returns a single-line description carrying every reference field.
 */
export function renderImageRef(ref: ImageAttachmentRef, label: string): string {
  return `${label}: ${ref.mediaType}, ${ref.width}x${ref.height} px, ${ref.bytes} bytes, attachmentId=${ref.attachmentId}`
}

async function resolveImagePath(ctx: Context, exec: ToolExecution, path: string): Promise<ResolvedImage> {
  const fs = ctx.get('fs')
  if (fs === undefined) throw new Error('no filesystem service is mounted; cannot read an image file')
  const attachments = ctx.get('attachments')
  if (attachments === undefined) throw new Error('no attachment service is mounted; cannot persist image bytes')
  const mediaType = IMAGE_EXTENSIONS[extname(path).toLowerCase()]
  if (mediaType === undefined) {
    throw new Error(`cannot read "${path}": only PNG/JPEG/WebP/GIF paths are supported`)
  }
  const cwd = exec.agent?.session.header.cwd
  const target = await fs.resolve(path, { ...(cwd === undefined ? {} : { cwd }), signal: exec.signal })
  const info = await fs.stat(target, exec.signal)
  if (info === undefined) {
    ctx.emit('fs/observed', target, { kind: 'absent' }, exec)
    throw new FsError(`cannot read "${target.displayPath}": not found`, 'FS_NOT_FOUND')
  }
  if (info.type !== 'file') {
    throw new FsError(`cannot read "${target.displayPath}": not a regular file`, 'FS_NOT_REGULAR_FILE')
  }
  const cap = Math.min(attachments.imageLimits.maxImageBytes, attachments.imageLimits.maxMessageImageBytes)
  const data = await fs.readBytes(target, exec.signal, cap)
  let ref: ImageAttachmentRef
  try {
    ref = await attachments.saveImage({ data, mediaType, name: basename(target.displayPath) })
  } catch (error: unknown) {
    if (!(error instanceof AttachmentError) || error.code !== 'IMAGE_TYPE_MISMATCH') throw error
    const extension = extname(target.displayPath).toLowerCase()
    throw new Error(
      `cannot read "${target.displayPath}": the ${extension} extension declares ${mediaType}, but the bytes use a different image format; rename or convert the file`,
      { cause: error },
    )
  }
  ctx.emit('fs/observed', target, { kind: 'present', version: info.version }, exec)
  return { ref, data }
}

async function resolveImageAttachment(ctx: Context, exec: ToolExecution, input: ImageAttachmentInput): Promise<ResolvedImage> {
  const attachments = ctx.get('attachments')
  if (attachments === undefined) throw new Error('no attachment service is mounted; cannot read an image attachment')
  const stored = await attachments.readImage(refFromInput(input), exec.signal)
  return { ref: stored.ref, data: stored.data }
}

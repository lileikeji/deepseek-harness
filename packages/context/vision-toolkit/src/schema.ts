/** Shared tool-schema fragments for the vision-toolkit tool family. */

import type { ValueSchemaSpec } from '@deepseek-ai/dsh-tools'

/** The durable image attachment reference, matching dsh-attachment's ImageAttachmentRef. */
export const ATTACHMENT_REF = {
  type: 'object',
  additionalProperties: false,
  properties: {
    attachmentId: { type: 'string', required: true, description: 'Content-addressed attachment id.' },
    mediaType: { type: 'string', enum: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], required: true },
    bytes: { type: 'integer', required: true },
    width: { type: 'integer', required: true },
    height: { type: 'integer', required: true },
    name: { type: 'string' },
  },
} as const satisfies ValueSchemaSpec

/** One image source: exactly one of `path` (a file) or `attachment` (a durable image). */
export const IMAGE_SOURCE = {
  type: 'object',
  additionalProperties: false,
  properties: {
    path: { type: 'string', description: 'Workspace-relative or absolute path to a PNG/JPEG/WebP/GIF image file.' },
    attachment: ATTACHMENT_REF,
  },
} as const satisfies ValueSchemaSpec

/** An inclusive pixel bounding box in original-image coordinates. */
export const REGION = {
  type: 'object',
  additionalProperties: false,
  properties: {
    x1: { type: 'integer', required: true },
    y1: { type: 'integer', required: true },
    x2: { type: 'integer', required: true },
    y2: { type: 'integer', required: true },
  },
} as const satisfies ValueSchemaSpec

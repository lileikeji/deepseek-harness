/**
 * Host half of the browser-only attachment presentation plugin. The root also
 * re-exports the pure React attachment atoms (composer rail, image gallery,
 * lightbox, drop overlay) for package consumers that render them directly; the
 * slot-registering client half lives at `./client`.
 * @module @deepseek-ai/dsh-client-ui-attachment
 */

/** No host-side behavior; the client half registers the React slot entries. */
export function apply(): void {}

export { AttachmentRail } from './AttachmentRail.tsx'
export type { AttachmentRailItem, AttachmentRailLabels } from './AttachmentRail.tsx'
export { DropOverlay } from './DropOverlay.tsx'
export type { DropOverlayLabels } from './DropOverlay.tsx'
export { ImageLightbox } from './ImageLightbox.tsx'
export type { ImageLightboxLabels } from './ImageLightbox.tsx'
export { ImageGallery, MessageImage } from './MessageImage.tsx'
export type { ImageLoader, MessageImageLabels } from './MessageImage.tsx'

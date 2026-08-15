# Vision

English | [中文](vision.zh.md)

The vision subsystem gives text-only models sight without making the primary model multimodal. Two cooperating plugins share the same model and credential plumbing. `@deepseek-ai/dsh-vision-assist` is the passive path: it converts an image-bearing user turn into shared text context, keeping the original image in the durable session while the primary request receives a sourced textual analysis. `@deepseek-ai/dsh-vision-toolkit` is the active path: it registers the `vision_*` tools (image Q&A, grounding, detection, crop, pixel diff, palette, long-screenshot OCR) and the `ctx.visionToolkit` route and analyze service. Both resolve auxiliary vision routes from explicit settings routes and auto-discovered image-capable models in the model registry, so one failing route fails over to the next.

Sources: [`packages/context/vision-assist/src/index.ts`](../../packages/context/vision-assist/src/index.ts), [`packages/context/vision-toolkit/src/index.ts`](../../packages/context/vision-toolkit/src/index.ts)

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — this section is byte-identical in both language sides of the page. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxvisionassist--visionassistservice"></a>

### `ctx.visionAssist` — `VisionAssistService`

Runtime capability consumed by the prompt admission boundary.

```ts cordis-catalog
/**
 * True when image turns can be converted into shared text context.
 * @returns whether an explicit vision route is configured and enabled.
 */
canAnalyzeImages(): boolean
```

Source: [`packages/context/vision-assist/src/index.ts:51`](../../packages/context/vision-assist/src/index.ts)

<a id="ctxvisiontoolkit--visiontoolkitservice"></a>

### `ctx.visionToolkit` — `VisionToolkitService`

Runtime capability the vision tools and other plugins can consume.

```ts cordis-catalog
/**
 * Resolve the ordered candidate vision routes (explicit, then discovered).
 * @param signal - caller cancellation.
 * @returns the ordered routes, or an empty list when disabled and none discovered.
 */
routes(signal: AbortSignal): Promise<VisionRoute[]>

/**
 * Analyze one image across the route chain with first-success failover.
 * @param ref - the durable image to analyze.
 * @param prompt - the task-focused request.
 * @param signal - caller cancellation.
 * @returns the first route's plain-text answer.
 */
analyze(ref: ImageAttachmentRef, prompt: string, signal: AbortSignal): Promise<string>

/**
 * Analyze one image across every route concurrently and return each answer.
 * @param ref - the durable image to analyze.
 * @param prompt - the task-focused request.
 * @param signal - caller cancellation.
 * @returns one result per successful route.
 */
analyzeAll(ref: ImageAttachmentRef, prompt: string, signal: AbortSignal): Promise<{ text: string; route: VisionRoute }[]>

/**
 * The configured headless-browser executable, when one is set.
 * @returns the configured browser path, or undefined.
 */
browserPath(): string | undefined
```

Types: [ImageAttachmentRef](attachment.md)

Source: [`packages/context/vision-toolkit/src/index.ts:29`](../../packages/context/vision-toolkit/src/index.ts)
<!-- END GENERATED cordis-surface -->

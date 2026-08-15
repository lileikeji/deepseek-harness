# 视觉

[English](vision.md) | 中文

视觉子系统在不使主模型变为多模态的前提下，让纯文本模型获得视觉能力。两个协同插件共享同一套模型与凭据管线。`@deepseek-ai/dsh-vision-assist` 是被动路径：把带图的用户轮次转为共享文本上下文，原图保留在持久会话中，主请求收到来源明确的文本分析。`@deepseek-ai/dsh-vision-toolkit` 是主动路径：注册 `vision_*` 工具（图像问答、定位、检测、裁剪、像素差异、主色、长截图 OCR）与 `ctx.visionToolkit` 的路由与分析服务。两者都从显式设置路由与模型注册表中自动发现的多模态模型解析辅助视觉路由，因此某个路由失效会无缝切换到下一个。

来源：[`packages/context/vision-assist/src/index.ts`](../../packages/context/vision-assist/src/index.ts)、[`packages/context/vision-toolkit/src/index.ts`](../../packages/context/vision-toolkit/src/index.ts)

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

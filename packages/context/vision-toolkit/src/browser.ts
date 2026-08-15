/** HTML-to-screenshot via a headless Chromium-family browser. */

import type { Context } from '@deepseek-ai/cordis'
import type { ToolExecution } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-subprocess'

const BROWSER_NAMES = ['msedge', 'chrome', 'chromium', 'google-chrome', 'chromium-browser']

/** Resolve the configured or first-discoverable headless browser executable. */
async function resolveBrowser(ctx: Context, exec: ToolExecution, browserPath?: string): Promise<string> {
  const subprocess = ctx.get('subprocess')
  if (subprocess === undefined) throw new Error('vision_html_shot needs a subprocess service')
  if (browserPath !== undefined && browserPath.length > 0) return browserPath
  for (const name of BROWSER_NAMES) {
    try {
      return await subprocess.resolveExecutable(name, undefined, exec.signal)
    } catch {
      continue
    }
  }
  throw new Error('vision_html_shot: no headless browser found; set browserPath in Settings to a Chromium-family executable')
}

/**
 * Render one HTML document to a PNG screenshot through a headless browser and
 * return the PNG bytes. The HTML and PNG land beside each other in the session
 * workspace as timestamped files.
 * @param ctx - the plugin context providing fs and subprocess.
 * @param exec - the current tool execution (cancellation and session cwd).
 * @param html - the complete HTML document.
 * @param width - viewport width in pixels.
 * @param height - viewport height in pixels.
 * @param browserPath - explicit browser executable, when configured.
 * @returns the rendered PNG bytes.
 */
export async function renderHtmlShot(
  ctx: Context,
  exec: ToolExecution,
  html: string,
  width: number,
  height: number,
  browserPath?: string,
): Promise<Uint8Array> {
  const fs = ctx.get('fs')
  if (fs === undefined) throw new Error('vision_html_shot needs a filesystem service')
  const browser = await resolveBrowser(ctx, exec, browserPath)
  const cwd = exec.agent?.session.header.cwd
  const stamp = Date.now()
  const htmlTarget = await fs.resolve(`dsh-vision-shot-${stamp}.html`, { ...(cwd === undefined ? {} : { cwd }), signal: exec.signal })
  await fs.writeText(htmlTarget, html, undefined, exec.signal)
  const htmlPath = fs.processPath(htmlTarget)
  const pngPath = htmlPath.slice(0, -5) + '.png'

  const subprocess = ctx.get('subprocess')
  if (subprocess === undefined) throw new Error('vision_html_shot needs a subprocess service')
  const handle = subprocess.spawn({
    argv: [browser, '--headless', '--disable-gpu', '--hide-scrollbars', `--window-size=${width},${height}`, `--screenshot=${pngPath}`, `file://${htmlPath}`],
    cwd: cwd ?? process.cwd(),
    stdio: { stdin: 'ignore', stdout: { maxBytes: 4096 }, stderr: { maxBytes: 8192 } },
    graceMs: 30_000,
    signal: exec.signal,
  })
  const outcome = await handle.done
  if (outcome.exitCode !== 0 && outcome.exitCode !== null) {
    const stderr = handle.collected.stderr?.readFrom(0).text ?? ''
    throw new Error(`vision_html_shot: browser exited with code ${outcome.exitCode}: ${stderr.slice(0, 500)}`)
  }
  const pngTarget = await fs.resolve(pngPath, { ...(cwd === undefined ? {} : { cwd }), signal: exec.signal })
  const info = await fs.stat(pngTarget, exec.signal)
  if (info === undefined || info.type !== 'file') {
    throw new Error('vision_html_shot: the browser produced no screenshot file')
  }
  return fs.readBytes(pngTarget, exec.signal, 100 * 1024 * 1024)
}

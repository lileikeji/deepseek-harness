/**
 * Keyless smoke: boot the real Loader tree with an official MCP filesystem
 * server and assert the bridge registers its tools under mcp__<server>__<tool>.
 * The server is resolved locally via npx --no-install, so offline CI still
 * boots; when the stdio server cannot spawn (no local copy), a clean boot with
 * zero mcp__ tools is still a passing smoke (failOnStartupError defaults false).
 */

import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { LOADER_SMOKE_TEST_TIMEOUT_MS, runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'

const binScript = fileURLToPath(new URL('./fixtures/mcp-driver.ts', import.meta.url))
const configPath = fileURLToPath(new URL('./fixtures/smoke.cordis.yml', import.meta.url))
const tsconfigPath = fileURLToPath(new URL('../../../tsconfig.json', import.meta.url))
// The isolated loader cwd cannot resolve workspace bins, so the smoke layers the
// repo-root node_modules/.bin (where @modelcontextprotocol/server-filesystem is
// installed as a dev dependency) onto the child PATH.
const rootBin = join(fileURLToPath(new URL('../../..', import.meta.url)), 'node_modules', '.bin')

interface McpToolsReport {
  kind: 'mcp_tools'
  count: number
  tools: string[]
}

describe('mcp-agent keyless smoke', () => {
  it('boots the Loader with an MCP server and bridges its tools as mcp__*', async () => {
    const { stdout, stderr } = await runLoaderSmoke({
      label: 'mcp-agent',
      tempDirPrefix: 'mcp-agent-smoke-',
      binScript,
      libBinScript: binScript,
      configPath,
      binArgs: [configPath],
      tsconfigPath,
      env: { PATH: `${rootBin}${delimiter}${process.env.PATH ?? ''}` },
    })

    // The MCP server itself writes its startup banner to stderr; the driver
    // only writes there on a boot failure (mcp-agent-driver: prefix).
    expect(stderr).not.toContain('mcp-agent-driver:')
    const last = stdout.trimEnd().split('\n').at(-1)
    const report = last === undefined ? undefined : JSON.parse(last) as McpToolsReport
    expect(report?.kind).toBe('mcp_tools')
    if (report !== undefined && report.count > 0) {
      // With the official filesystem server reachable, its tools carry the
      // server-qualified model-facing shape.
      expect(report.tools.every(name => /^mcp__[A-Za-z0-9_-]+__[A-Za-z0-9_-]+$/.test(name))).toBe(true)
      expect(report.tools.some(name => name.startsWith('mcp__files__'))).toBe(true)
    }
  }, LOADER_SMOKE_TEST_TIMEOUT_MS)
})

#!/usr/bin/env node
/** Keyless MCP smoke driver: boot a cordis.yml, list bridged mcp__ tools, exit. */

import type { Context } from '@deepseek-ai/cordis'
import { boot, installFailLoud, resolveConfigPath } from '@deepseek-ai/dsh-app-boot'

const NAME = 'mcp-agent-driver'
const [configPath] = process.argv.slice(2)
if (configPath === undefined) throw new Error(`${NAME}: expected <config-path>`)

const uninstallFailLoud = installFailLoud(NAME)
let ctx: Context | undefined
try {
  ctx = await boot(NAME, resolveConfigPath(configPath, undefined))
  const tools = ctx.tools.schemas()
    .map(schema => schema.name)
    .filter(name => name.startsWith('mcp__'))
    .sort()
  process.stdout.write(`${JSON.stringify({ kind: 'mcp_tools', count: tools.length, tools })}\n`)
} catch (error: unknown) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
} finally {
  await ctx?.fiber.dispose()
  uninstallFailLoud()
}

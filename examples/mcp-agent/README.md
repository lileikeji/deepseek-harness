# mcp-agent example

English | [中文](README.zh.md)

Bridges an official [Model Context Protocol](https://modelcontextprotocol.io/) server into the harness: the model sees the server's tools as native `mcp__<serverName>__<tool>` calls, with no per-server glue code.

## Run

```sh
pnpm dsh --profile examples/mcp-agent "list the files in this repo root"
```

The profile boots `cordis.yml`, which starts the official keyless filesystem server (`@modelcontextprotocol/server-filesystem` over stdio, rooted at `.`) and registers its tools as `mcp__files__read_file`, `mcp__files__search_files`, `mcp__files__directory_tree`, ….

## Add a server

One plugin instance per server, in any profile or bundle patch:

```yaml
- id: mcp-github
  name: '@deepseek-ai/dsh-mcp-client'
  config:
    serverName: github
    transport: stdio
    command: npx
    args: ['-y', '@modelcontextprotocol/server-github']
    env:
      GITHUB_TOKEN: !!js process.env.GITHUB_TOKEN
```

`serverName` namespaces the model-facing tool names (`mcp__github__create_issue`) and must be unique across live instances. HTTP servers use `transport: streamable-http` with `url` + optional `headers`. See [`@deepseek-ai/dsh-mcp-client`](../../packages/mcp/mcp-client/README.md) for the full config surface (reconnect, per-server timeouts, tool-list re-sync).

## Smoke test

`tests/keyless-smoke.e2e.ts` boots the real Loader tree from `tests/fixtures/smoke.cordis.yml` (tools + the official filesystem server resolved through the repo-root `node_modules/.bin`) and asserts the bridged `mcp__files__*` tools are registered:

```sh
pnpm run test:e2e -- examples/mcp-agent
```


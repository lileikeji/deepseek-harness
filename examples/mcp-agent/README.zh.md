# mcp-agent 示例

[English](README.md) | 中文

把官方 [Model Context Protocol](https://modelcontextprotocol.io/) 服务器桥接进 harness：模型把该服务器的工具当作原生 `mcp__<serverName>__<tool>` 调用，无需为每个服务器编写胶水代码。

## 运行

```sh
pnpm dsh --profile examples/mcp-agent "list the files in this repo root"
```

该 profile 启动 `cordis.yml`：拉起官方无需密钥的 filesystem 服务器（`@modelcontextprotocol/server-filesystem`，stdio，根目录为 `.`），并把其工具注册为 `mcp__files__read_file`、`mcp__files__search_files`、`mcp__files__directory_tree` 等。

## 添加服务器

每个服务器一个插件实例，写在任意 profile 或 bundle patch 中：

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

`serverName` 决定模型可见工具名的命名空间（`mcp__github__create_issue`），且在活跃实例间必须唯一。HTTP 服务器使用 `transport: streamable-http` 并配置 `url` 与可选 `headers`。完整配置面（重连、每服务器超时、工具列表再同步）见 [`@deepseek-ai/dsh-mcp-client`](../../packages/mcp/mcp-client/README.md)。

## 冒烟测试

`tests/keyless-smoke.e2e.ts` 从 `tests/fixtures/smoke.cordis.yml`（tools + 经仓库根 `node_modules/.bin` 解析的官方 filesystem 服务器）启动真实 Loader 树，并断言桥接的 `mcp__files__*` 工具已注册：

```sh
pnpm run test:e2e -- examples/mcp-agent
```


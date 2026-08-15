# @deepseek-ai/dsh-web-search-anysearch

[English](README.md) | 中文

一个由 [AnySearch](https://anysearch.com) 驱动的 WebSearchProvider，供 harness 的 [web 能力 seam](../web/README.md)（ctx.web）使用。它调用 AnySearch 专用的 REST 搜索端点（POST {baseURL}/search），并把 data.results[] 条目映射为 seam 归一化的 WebSearchResult。

这是一个实现包：它向 ctx.web 注册一个 provider，每次搜索通过可选的 ctx.credentials seam 解析其凭据，且不注册面向模型的工具。它是一个函数/命名空间插件（inject: ['web']），与 @deepseek-ai/dsh-web-search-exa 完全一致。

AnySearch 支持匿名访问（较低的速率限制）以及 as_sk_... API key，因此缺失凭据不会禁用该 provider——无 key 层级仍能返回结果。与 DeepSeek 驱动的 provider 不同，这里不涉及模型轮次：一次搜索就是一次 REST 检索调用。

## 配置

| 键 | 默认 | 含义 |
|---|---|---|
| apiKey | 省略 | 字面 AnySearch API key。优先用 apiKeyEnv，避免秘密进入配置；非空字面值优先。 |
| apiKeyEnv | ANYSEARCH_API_KEY | 每次搜索通过 ctx.credentials 解析的凭据引用，或在该 seam 缺失时从进程环境解析。 |
| baseURL | `https://api.anysearch.com/v1` | 端点基础路径；追加 /search。可从任一环境层回退到 `$ANYSEARCH_BASE_URL`。不可解析的值会使 provider 不可用。 |
| numResults | 10 | 请求未携带 maxResults 时的正整数默认结果数。 |

```yaml
- id: web-search-anysearch
  name: '@deepseek-ai/dsh-web-search-anysearch'
  config:
    apiKeyEnv: ANYSEARCH_API_KEY
```

provider 逐次调用投影其选项，因此已提交的配置变更无需重新注册即可到达下一次搜索。apiKey 带有 role('secret')，因此它永远不会出现在 describe() 响应中。

## 映射

AnySearch 不返回本 provider 信任为 content 的生成答案文本，因此 content 被省略。sources[] 来自 data.results[]：url ← url，title ← title，snippet ← snippet（回退到 content）。两者都没有的条目被丢弃。code !== 0 的封套是业务错误，以 WEB_PROVIDER_ERROR 呈现——AnySearch 把业务失败报告为 HTTP 200 加一个错误 code。

provider 不暴露能压过 seam 边界的条数旋钮；count 作为请求层优化发送，seam 仍会把 sources[] 截断到 maxResults。

provider 失败变为 WEB_PROVIDER_ERROR；调用方取消变为 WEB_ABORTED。HTTP 重定向在接触 Location 目标之前被拒绝，并以 WEB_PROVIDER_ERROR 呈现。

## 模型体验

### 直接 REST 搜索

#### 模型看到的内容

对话模型通过 web_search 工具发起搜索；本 provider 对 AnySearch 执行一次 REST POST /search。没有辅助模型收到任何提示。

#### Token 影响

provider 自身零模型 token；唯一成本是 AnySearch 请求。

#### KV Cache 影响

无——不存在辅助模型请求。

### 对话工具结果

#### 模型看到的内容

通过 [dsh-tool-web](../tool-web/README.md)，对话模型看到来自 AnySearch 结果的去重 URL、标题与摘要；provider 文本不被信任为答案。provider 失败以 WEB_PROVIDER_ERROR 加 provider 消息呈现。

#### Token 影响

结果 token 随返回的 sources 与 snippets 缩放，随后 seam 强制执行请求的 source 边界。

#### KV Cache 影响

仅追加；新可见内容跟随可复用的请求前缀，不会使已有 KV 缓存条目失效。

## 已知限制与后续工作

- **无摘要的条目被丢弃** — 只有当 AnySearch 为其返回 snippet 或 content 时，source 才会被发出。
- **匿名层级速率限制** — 没有 key 时，AnySearch 应用较低速率限制；provider 除呈现 API 自身错误消息外，没有 key 存在性诊断。
- **无生成答案内容** — provider 省略 content；需要摘要式答案的消费方必须自行从 sources[] 组合。

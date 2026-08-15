# @deepseek-ai/dsh-web-search-anysearch

English | [中文](README.zh.md)

An [AnySearch](https://anysearch.com)-backed `WebSearchProvider` for the harness [web capability seam](../web/README.md) (`ctx.web`). It calls AnySearch's dedicated REST search endpoint (`POST {baseURL}/search`) and maps the `data.results[]` entries into the seam's normalized `WebSearchResult`.

This is an **implementation** package: it registers a provider into `ctx.web`, resolves its credential for each search through the optional `ctx.credentials` seam, and does not register a model-facing tool. It is a function/namespace plugin (`inject: ['web']`), exactly like `@deepseek-ai/dsh-web-search-exa`.

AnySearch supports **anonymous access** (lower rate limits) as well as an `as_sk_...` API key, so an absent credential does not disable the provider — the keyless tier still serves results. Unlike the DeepSeek-backed provider, no model turn is involved: one search is a single REST retrieval call.

## Config

| Key | Default | Meaning |
|---|---|---|
| `apiKey` | omitted | Literal AnySearch API key. Prefer `apiKeyEnv` so no secret enters configuration; a non-empty literal wins. |
| `apiKeyEnv` | `ANYSEARCH_API_KEY` | Credential reference resolved for each search through `ctx.credentials`, or from the process environment when that seam is absent. |
| `baseURL` | `https://api.anysearch.com/v1` | Endpoint base; `/search` is appended. Falls back to `$ANYSEARCH_BASE_URL` from any environment layer. An unparseable value makes the provider unavailable. |
| `numResults` | `10` | Positive-integer default result count when a request carries no `maxResults`. |

```yaml
- id: web-search-anysearch
  name: '@deepseek-ai/dsh-web-search-anysearch'
  config:
    apiKeyEnv: ANYSEARCH_API_KEY
```

The provider projects its options per call, so a committed config change reaches the next search without re-registration. `apiKey` carries `role('secret')`, so it never rides a `describe()` response.

## Mapping

AnySearch returns no generated answer text this provider trusts as `content`, so `content` is omitted. `sources[]` comes from `data.results[]`: `url` ← `url`, `title` ← `title`, and `snippet` ← `snippet` (falling back to `content`). Entries with neither are dropped. A `code !== 0` envelope is a business error surfaced as `WEB_PROVIDER_ERROR` — AnySearch reports business failures as HTTP 200 with an error `code`.

The provider exposes no result-count knob that trumps the seam bound; `count` is sent as a request-layer optimization and the seam still truncates `sources[]` to `maxResults`.

Provider failures become `WEB_PROVIDER_ERROR`; caller cancellation becomes `WEB_ABORTED`. HTTP redirects are rejected before the `Location` target is contacted and surface as `WEB_PROVIDER_ERROR`.

## Model Experience

### Direct REST search

#### What the model sees

The conversation model issues a search through the `web_search` tool; this provider performs a REST `POST /search` against AnySearch. No auxiliary model receives any prompt.

#### Token effect

Zero model tokens for the provider itself; the only cost is the AnySearch request.

#### KV Cache effect

None — no auxiliary model request exists.

### Conversation tool result

#### What the model sees

Through [`dsh-tool-web`](../tool-web/README.md), the conversation model sees deduplicated URLs, titles, and snippets from AnySearch results; provider prose is not trusted as an answer. Provider failures surface as `WEB_PROVIDER_ERROR` with the provider message.

#### Token effect

Result tokens scale with returned sources and snippets, then the seam enforces the requested source bound.

#### KV Cache effect

Append-only; newly visible content follows the reusable request prefix and does not invalidate existing KV-cache entries.

## Known Limitations and Deferred Work

- **Snippet-less entries are dropped** — a source is emitted only when AnySearch returns a `snippet` or `content` for it.
- **Anonymous tier rate limits** — without a key, AnySearch applies lower rate limits; the provider has no key-presence diagnostic beyond surfacing the API's own error message.
- **No generated answer content** — the provider omits `content`; consumers that need a summarized answer must compose it from `sources[]` themselves.

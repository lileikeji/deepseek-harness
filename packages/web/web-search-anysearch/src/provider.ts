/**
 * `AnySearchSearchProvider`: a `WebSearchProvider` backed by the AnySearch API
 * (`POST /v1/search`). Maps `data.results[]` to citeable sources, deriving the
 * snippet from `snippet` (falling back to `content`), and omits generated
 * answer text because AnySearch returns none. Anonymous access works without
 * a key (lower rate limits), so an empty key does not disable the provider.
 *
 * @module @deepseek-ai/dsh-web-search-anysearch/provider
 */

import { WebError } from '@deepseek-ai/dsh-web'
import type {
  WebSearchProvider,
  WebSearchRequest,
  WebSearchResult,
  WebSearchSource,
} from '@deepseek-ai/dsh-web'
import type {
  AnySearchError,
  AnySearchResponse,
  AnySearchResult,
  AnySearchSuccess,
} from './types.ts'

/** Stable id this provider registers under. */
export const ANYSEARCH_PROVIDER_ID = 'anysearch'

/** Default AnySearch endpoint base; `/search` is the operation path. */
export const ANYSEARCH_DEFAULT_BASE_URL = 'https://api.anysearch.com/v1'

/** Default result count when a request carries no `maxResults`. */
export const ANYSEARCH_DEFAULT_NUM_RESULTS = 10

/** Attribution header sent on every request. Bump with the package version. */
const USER_AGENT = 'deepseek-harness/0.0.1'

/** Resolved provider options (the plugin's `apply` supplies env-var and constant defaults). */
export interface AnySearchSearchProviderOptions {
  /** Literal AnySearch API key; when present it wins over {@link resolveApiKey}. */
  apiKey?: string
  /** Resolve the current AnySearch API key for one search operation. */
  resolveApiKey?: () => Promise<string | undefined>
  /** Endpoint base; `/search` is appended. Defaults to the public API. */
  baseURL: string
  /** Default result count when a request carries no `maxResults`. */
  numResults?: number
}

/**
 * Map one AnySearch result to a normalized source, or `undefined` when it
 * carries neither a snippet nor content to derive one from.
 *
 * @param result - one entry of AnySearch's `data.results[]`.
 * @returns the normalized source, or `undefined` when there is no snippet material.
 */
export function mapAnySearchResult(result: AnySearchResult): WebSearchSource | undefined {
  const url = typeof result.url === 'string' ? result.url.trim() : ''
  if (url.length === 0) return undefined
  const title = typeof result.title === 'string' && result.title.trim().length > 0
    ? result.title.trim()
    : undefined
  const snippetRaw = typeof result.snippet === 'string' && result.snippet.trim().length > 0
    ? result.snippet
    : typeof result.content === 'string' && result.content.trim().length > 0
      ? result.content
      : ''
  const snippet = snippetRaw.trim().length > 0 ? snippetRaw.trim() : undefined
  if (snippet === undefined) return undefined
  return {
    url,
    ...title !== undefined ? { title } : {},
    snippet,
  }
}

/**
 * Map an AnySearch envelope to a normalized search result. A `code !== 0`
 * envelope is a business error, not an empty result — see {@link AnySearchError}.
 *
 * @param response - the parsed `POST /v1/search` response body.
 * @returns the normalized result; snippet-less entries are dropped.
 */
export function mapAnySearchResponse(response: AnySearchResponse): WebSearchResult {
  if (response.code !== 0) {
    const error = response as AnySearchError
    throw new WebError(
      error.message && error.message.length > 0
        ? `AnySearch API error: ${error.message}`
        : `AnySearch API error (code ${error.code})`,
      'WEB_PROVIDER_ERROR',
    )
  }
  const success = response as AnySearchSuccess
  const sources = (success.data?.results ?? [])
    .map(mapAnySearchResult)
    .filter((source): source is WebSearchSource => source !== undefined)
  return { sources, truncated: false }
}

/** The AnySearch-backed search provider; HTTP redirects fail as `WEB_PROVIDER_ERROR`. */
export class AnySearchSearchProvider implements WebSearchProvider {
  readonly id = ANYSEARCH_PROVIDER_ID

  constructor(private readonly resolveOptions: () => AnySearchSearchProviderOptions) {}

  available(): boolean {
    const options = this.resolveOptions()
    return isValidBaseUrl(options.baseURL)
      && (options.numResults === undefined || isPositiveInteger(options.numResults))
  }

  async search(request: WebSearchRequest, signal?: AbortSignal): Promise<WebSearchResult> {
    const options = this.resolveOptions()
    // A per-request bound wins over the configured default; either may be absent.
    const numResults = request.maxResults ?? options.numResults
    const apiKey = options.apiKey !== undefined && options.apiKey.length > 0
      ? options.apiKey
      : (await options.resolveApiKey?.()) ?? ''
    let response: Response
    try {
      response = await fetch(`${options.baseURL.replace(/\/+$/, '')}/search`, {
        method: 'POST',
        redirect: 'error',
        headers: {
          // The key is optional (anonymous tier). Omit the header entirely when absent.
          ...apiKey.length > 0 ? { authorization: `Bearer ${apiKey}` } : {},
          'content-type': 'application/json',
          'accept': 'application/json',
          'user-agent': USER_AGENT,
        },
        body: JSON.stringify({
          query: request.query,
          ...numResults !== undefined ? { count: numResults } : {},
        }),
        ...signal !== undefined ? { signal } : {},
      })
    } catch (error: unknown) {
      if (isAbortError(error)) throw new WebError('AnySearch search aborted', 'WEB_ABORTED', { cause: error })
      throw new WebError(`AnySearch search request failed: ${String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }

    if (!response.ok) {
      const status = response.status
      let message = `AnySearch API error (HTTP ${status})`
      try {
        const parsed = await response.json() as { message?: string }
        if (parsed.message !== undefined && parsed.message.length > 0) message = parsed.message
      } catch (error: unknown) {
        if (isAbortError(error)) throw new WebError('AnySearch search aborted', 'WEB_ABORTED', { cause: error })
      }
      throw new WebError(message, 'WEB_PROVIDER_ERROR')
    }

    try {
      const payload = await response.json() as AnySearchResponse
      return mapAnySearchResponse(payload)
    } catch (error: unknown) {
      if (isAbortError(error)) throw new WebError('AnySearch search aborted', 'WEB_ABORTED', { cause: error })
      if (error instanceof WebError) throw error
      throw new WebError(`AnySearch returned an unprocessable response body: ${String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }
  }
}

/** True when `baseURL` parses as an absolute URL (a cheap local config check). */
function isValidBaseUrl(baseURL: string): boolean {
  return URL.canParse(baseURL)
}

/** True for a request limit that can be sent to AnySearch (a positive whole number). */
function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0
}

/** True for a fetch/`AbortSignal` abort, surfaced as `WEB_ABORTED`. */
function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/**
 * Wire types for the AnySearch search API (`POST https://api.anysearch.com/v1/search`).
 * Types only — no runtime code. The response envelope wraps results under
 * `data.results[]`; each entry carries a URL, optional title, and a snippet.
 * Business failures arrive as HTTP 200 with `code: -1`, so callers must check
 * `code` before reading `data`.
 *
 * @module @deepseek-ai/dsh-web-search-anysearch/types
 */

/** Request body sent to AnySearch's search endpoint. */
export interface AnySearchRequest {
  query: string
}

/** One entry of AnySearch's `data.results[]`. */
export interface AnySearchResult {
  title?: string | null
  url: string
  snippet?: string | null
  content?: string | null
}

/** AnySearch's success envelope. */
export interface AnySearchSuccess {
  code: 0
  message: string
  request_id?: string
  data: {
    results?: AnySearchResult[]
    metadata?: {
      total_results?: number
      search_time_ms?: number
    }
  }
}

/** AnySearch's business-error envelope (HTTP 200, `code: -1`). */
export interface AnySearchError {
  code: number
  message: string
  request_id?: string
}

/** Union envelope: success when `code === 0`, business error otherwise. */
export type AnySearchResponse = AnySearchSuccess | AnySearchError

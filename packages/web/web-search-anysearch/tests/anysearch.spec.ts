import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import WebRuntime from '@deepseek-ai/dsh-web'
import { AnySearchSearchProvider, ANYSEARCH_PROVIDER_ID } from '@deepseek-ai/dsh-web-search-anysearch'
import * as anysearchPlugin from '@deepseek-ai/dsh-web-search-anysearch'
import { mapAnySearchResponse, mapAnySearchResult } from '../src/provider.ts'

const options = { apiKey: '', baseURL: 'https://api.anysearch.com/v1', numResults: 10 }

function provider(opts: { [K in keyof typeof options]?: (typeof options)[K] | undefined } = {}): AnySearchSearchProvider {
  const merged = Object.fromEntries(
    Object.entries({ ...options, ...opts }).filter(([, value]) => value !== undefined),
  ) as unknown as typeof options
  return new AnySearchSearchProvider(() => merged)
}

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AnySearch result mapping', () => {
  it('maps a full result entry with snippet', () => {
    expect(mapAnySearchResult({
      url: 'https://a.test',
      title: 'A',
      snippet: 'salient snippet',
    })).toEqual({ url: 'https://a.test', title: 'A', snippet: 'salient snippet' })
  })

  it('falls back to content when snippet is absent', () => {
    expect(mapAnySearchResult({ url: 'https://a.test', title: 'A', content: 'full content' }))
      .toEqual({ url: 'https://a.test', title: 'A', snippet: 'full content' })
  })

  it('drops a result with no snippet material', () => {
    expect(mapAnySearchResult({ url: 'https://a.test' })).toBeUndefined()
    expect(mapAnySearchResult({ url: 'https://a.test', snippet: null, content: null })).toBeUndefined()
    expect(mapAnySearchResult({ url: 'https://a.test', snippet: '  ' })).toBeUndefined()
    expect(mapAnySearchResult({ url: '' , snippet: 'x' })).toBeUndefined()
  })

  it('maps a success envelope to sources with no generated content', () => {
    const result = mapAnySearchResponse({
      code: 0,
      message: 'Success.',
      data: {
        results: [
          { url: 'https://a.test', title: 'A', snippet: 'one' },
          { url: 'https://b.test' },
          { url: 'https://c.test', title: 'C', content: 'three' },
        ],
      },
    })
    expect(result).toEqual({
      sources: [
        { url: 'https://a.test', title: 'A', snippet: 'one' },
        { url: 'https://c.test', title: 'C', snippet: 'three' },
      ],
      truncated: false,
    })
    expect(result.content).toBeUndefined()
  })

  it('tolerates a missing data/results array', () => {
    expect(mapAnySearchResponse({ code: 0, message: 'Success.' }).sources).toEqual([])
  })

  it('treats a business error envelope (code -1) as WEB_PROVIDER_ERROR', () => {
    expect(() => mapAnySearchResponse({ code: -1, message: 'Rate limited, retry after 300 seconds.' }))
      .toThrow(expect.objectContaining({ code: 'WEB_PROVIDER_ERROR' }))
  })
})

describe('AnySearchSearchProvider availability', () => {
  it('is available with an empty key (anonymous tier)', () => {
    expect(provider().available()).toBe(true)
  })

  it('is available with a key', () => {
    expect(provider({ apiKey: 'as_sk_test' }).available()).toBe(true)
  })

  it('is misconfigured when the base URL is unparseable', () => {
    expect(provider({ baseURL: 'not a url' }).available()).toBe(false)
  })

  it('is misconfigured when numResults is set but not a positive integer', () => {
    expect(provider({ numResults: -1 }).available()).toBe(false)
    expect(provider({ numResults: 1.5 }).available()).toBe(false)
  })
})

describe('AnySearchSearchProvider request mapping', () => {
  it('posts query with count and omits authorization when keyless', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ code: 0, message: 'ok', data: { results: [] } }))
    vi.stubGlobal('fetch', fetchMock)

    await provider().search({ query: 'hello', maxResults: 5 })

    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.anysearch.com/v1/search')
    expect(init).toMatchObject({ method: 'POST', redirect: 'error' })
    expect((init.headers as Record<string, string>)['authorization']).toBeUndefined()
    expect(JSON.parse(init.body as string)).toEqual({ query: 'hello', count: 5 })
  })

  it('sends bearer authorization when a key is configured', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ code: 0, message: 'ok', data: { results: [] } }))
    vi.stubGlobal('fetch', fetchMock)
    await provider({ apiKey: 'as_sk_123' }).search({ query: 'q' })
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>)['authorization']).toBe('Bearer as_sk_123')
  })

  it('omits count when neither maxResults nor a configured default is set', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ code: 0, message: 'ok', data: { results: [] } }))
    vi.stubGlobal('fetch', fetchMock)
    await provider({ numResults: undefined }).search({ query: 'q' })
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string)).not.toHaveProperty('count')
  })

  it('lets a request maxResults win over the configured numResults', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ code: 0, message: 'ok', data: { results: [] } }))
    vi.stubGlobal('fetch', fetchMock)
    await provider().search({ query: 'q', maxResults: 2 })
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toMatchObject({ count: 2 })
  })

  it('forwards the abort signal', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ code: 0, message: 'ok', data: { results: [] } }))
    vi.stubGlobal('fetch', fetchMock)
    const controller = new AbortController()
    await provider().search({ query: 'q' }, controller.signal)
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.signal).toBe(controller.signal)
  })
})

describe('AnySearchSearchProvider error handling', () => {
  it('maps an HTTP error to WEB_PROVIDER_ERROR with the provider message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ message: 'bad request' }, { status: 400 })))
    await expect(provider().search({ query: 'q' }))
      .rejects.toThrow(expect.objectContaining({ code: 'WEB_PROVIDER_ERROR', message: 'bad request' }))
  })

  it('keeps a status-line message when the error body is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('gateway down', { status: 502 })))
    await expect(provider().search({ query: 'q' }))
      .rejects.toThrow(expect.objectContaining({ code: 'WEB_PROVIDER_ERROR', message: 'AnySearch API error (HTTP 502)' }))
  })

  it('maps a network failure to WEB_PROVIDER_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('connection refused'))))
    await expect(provider().search({ query: 'q' }))
      .rejects.toThrow(expect.objectContaining({ code: 'WEB_PROVIDER_ERROR' }))
  })

  it('maps an abort to WEB_ABORTED', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new DOMException('aborted', 'AbortError'))))
    await expect(provider().search({ query: 'q' }))
      .rejects.toThrow(expect.objectContaining({ code: 'WEB_ABORTED' }))
  })

  it('maps an unparseable success body to WEB_PROVIDER_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json', { status: 200 })))
    await expect(provider().search({ query: 'q' }))
      .rejects.toThrow(expect.objectContaining({ code: 'WEB_PROVIDER_ERROR' }))
  })
})

describe('web-search-anysearch plugin registration', () => {
  it('registers the provider into ctx.web (HMR-safe)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ code: 0, message: 'ok', data: { results: [] } })))
    const ctx = new Context()
    await ctx.plugin(WebRuntime, { searchProvider: ANYSEARCH_PROVIDER_ID })
    const fiber = await ctx.plugin(anysearchPlugin, {})
    await expect(ctx.web.search({ query: 'q' })).resolves.toMatchObject({ sources: [], truncated: false })
    await fiber.dispose()
    await expect(ctx.web.search({ query: 'q' }))
      .rejects.toThrow(expect.objectContaining({ code: 'WEB_PROVIDER_CONFIGURED_MISSING' }))
  })

  it('has no default export (namespace plugin export shape)', () => {
    expect('default' in anysearchPlugin).toBe(false)
  })

  it('falls back to $ANYSEARCH_API_KEY and the default base URL when config omits them', async () => {
    const prev = process.env.ANYSEARCH_API_KEY
    process.env.ANYSEARCH_API_KEY = 'env-key'
    try {
      const fetchMock = vi.fn(async () => jsonResponse({ code: 0, message: 'ok', data: { results: [] } }))
      vi.stubGlobal('fetch', fetchMock)
      const ctx = new Context()
      await ctx.plugin(WebRuntime, { searchProvider: ANYSEARCH_PROVIDER_ID })
      const fiber = await ctx.plugin(anysearchPlugin, {})
      await ctx.web.search({ query: 'q' })
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toBe('https://api.anysearch.com/v1/search')
      expect((init.headers as Record<string, string>)['authorization']).toBe('Bearer env-key')
      await fiber.dispose()
    } finally {
      if (prev === undefined) delete process.env.ANYSEARCH_API_KEY
      else process.env.ANYSEARCH_API_KEY = prev
    }
  })
})

/** Host-compatible search error; the Host entry injects its actual WebError class. */
class ProviderError extends Error {
  constructor(message, code, options) {
    super(message, options)
    this.code = code
  }
}
let WebError = ProviderError

export function setWebErrorClass(ErrorClass) {
  WebError = ErrorClass
}

export const SOPHNET_PROVIDER_ID = 'sophnet'
export const DEFAULT_BASE_URL = 'https://www.sophnet.com'
export const SEARCH_PATH = '/api/open-apis/moltbot/search/web'
const USER_AGENT = 'dsh-web-search-sophnet/1.0.0'
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024
const MAX_ERROR_CHARS = 2000

function cleanSecret(value) {
  if (typeof value !== 'string') return undefined
  const secret = value.trim()
  return secret && secret !== '***' && secret !== 'REDACTED' ? secret : undefined
}

/** Keep the endpoint fixed to Sophnet's search route; only its origin is configurable. */
export function resolveEndpoint(baseURL = DEFAULT_BASE_URL) {
  let url
  try {
    url = new URL(baseURL)
  } catch {
    throw new WebError(`Sophnet search baseURL is not a valid URL: ${JSON.stringify(baseURL)}`, 'WEB_PROVIDER_ERROR')
  }
  const local = ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) || url.username || url.password) {
    throw new WebError('Sophnet search baseURL must use HTTPS without embedded credentials (HTTP is allowed only for localhost).', 'WEB_PROVIDER_ERROR')
  }
  url.pathname = SEARCH_PATH
  url.search = ''
  url.hash = ''
  return url.toString()
}

function missingCredential(options) {
  return new WebError(
    `Sophnet search has no API key. Store reference "${options.apiKeyEnv}" in the DSH credentials service, ` +
    'set SOPHNET_API_KEY or SOPH_API_KEY, or configure tools.web.search.sophnet.apiKey in openclaw.json.',
    'WEB_PROVIDER_CREDENTIAL_MISSING',
  )
}

function snippetOf(item) {
  if (typeof item.content === 'string' && item.content.trim()) return item.content.trim()
  if (Array.isArray(item.snippets)) {
    return item.snippets.filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()).join(' ')
  }
  return ''
}

function validHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return undefined
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : undefined
  } catch {
    return undefined
  }
}

/** Convert Sophnet's result[] into the Host's citation-ready sources. */
export function mapSophnetResponse(payload, maxResults) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new WebError('Sophnet search returned a non-object response.', 'WEB_PROVIDER_ERROR')
  }
  if (typeof payload.status === 'number' && payload.status !== 0) {
    throw new WebError(`Sophnet Search API error (status=${payload.status}): ${payload.message || 'unknown error'}`, 'WEB_PROVIDER_ERROR')
  }
  const items = Array.isArray(payload.result) ? payload.result : []
  const seen = new Set()
  const sources = []
  let skipped = false
  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    const url = validHttpUrl(item.url)
    if (!url || seen.has(url)) {
      skipped = skipped || Boolean(item.url)
      continue
    }
    seen.add(url)
    const snippet = snippetOf(item)
    sources.push({
      url,
      ...(typeof item.title === 'string' && item.title.trim() ? { title: item.title.trim() } : {}),
      ...(snippet ? { snippet } : {}),
      ...(typeof item.published === 'string' && item.published ? { publishedAt: item.published } : {}),
    })
  }
  const capped = Number.isInteger(maxResults) && maxResults > 0 ? sources.slice(0, maxResults) : sources
  return { sources: capped, truncated: skipped || capped.length < sources.length }
}

function redact(text, secret) {
  const safe = String(text).slice(0, MAX_ERROR_CHARS)
  return secret ? safe.replaceAll(secret, '[REDACTED]') : safe
}

function aborted(signal, cause) {
  return new WebError('Sophnet search aborted', 'WEB_ABORTED', { cause: signal?.reason ?? cause })
}

async function responseText(response, signal) {
  const reader = response.body?.getReader?.()
  if (!reader) return response.text()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel()
        throw new WebError(`Sophnet search response exceeded ${MAX_RESPONSE_BYTES} bytes.`, 'WEB_PROVIDER_ERROR')
      }
      chunks.push(value)
    }
  } catch (error) {
    if (signal?.aborted) throw aborted(signal, error)
    throw error
  }
  return new TextDecoder().decode(Buffer.concat(chunks.map(chunk => Buffer.from(chunk))))
}

/** The Host adapter supplies host-specific Config and credentials separately. */
export function createSophnetProvider({ resolveOptions, resolveCredential }) {
  async function resolveApiKey(options) {
    if (options.apiKey) return options.apiKey
    if (resolveCredential) {
      const references = [...new Set([options.apiKeyEnv, 'SOPHNET_API_KEY', 'SOPH_API_KEY'])]
      for (const reference of references) {
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(reference)) continue
        const stored = cleanSecret((await resolveCredential(reference))?.value)
        if (stored) return stored
      }
    }
    for (const value of await options.legacyKeys?.() ?? options.legacyKeys ?? []) {
      const secret = cleanSecret(value)
      if (secret) return secret
    }
    for (const env of ['SOPHNET_API_KEY', 'SOPH_API_KEY']) {
      const value = cleanSecret(process.env[env])
      if (value) return value
    }
    return undefined
  }

  return {
    id: SOPHNET_PROVIDER_ID,
    title: 'Sophnet Web Search',
    description: {
      en: 'Search through your exported Sophnet moltbot endpoint. Requires a Sophnet API key; no model tokens are spent on the search itself.',
      zh: '使用从 Sophnet 导出的 moltbot 搜索接口。需要 Sophnet API Key；搜索本身不消耗模型 Token。',
    },
    available() {
      try {
        const options = resolveOptions()
        if (options instanceof Promise) return false
        resolveEndpoint(options.baseURL)
        return options.defaultCount > 0 && options.maxCount > 0 && options.timeoutMs > 0
      } catch {
        return false
      }
    },
    async ready() {
      try {
        return Boolean(await resolveApiKey(await resolveOptions()))
      } catch {
        return false
      }
    },
    async search(request, signal) {
      const options = await resolveOptions()
      const query = typeof request.query === 'string' ? request.query.trim() : ''
      if (!query) throw new WebError('Sophnet search query must not be empty.', 'WEB_PROVIDER_ERROR')
      if (signal?.aborted) throw aborted(signal)
      const apiKey = await resolveApiKey(options)
      if (!apiKey) throw missingCredential(options)
      const endpoint = resolveEndpoint(options.baseURL)
      const maxResults = Math.max(1, Math.min(options.maxCount, request.maxResults ?? options.defaultCount))
      const timeout = AbortSignal.timeout(options.timeoutMs)
      const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
      let response
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          redirect: 'error',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'User-Agent': USER_AGENT,
          },
          // The exported provider applies count client-side; the API accepts query only.
          body: JSON.stringify({ query }),
          signal: combined,
        })
      } catch (error) {
        if (signal?.aborted) throw aborted(signal, error)
        if (timeout.aborted) throw new WebError(`Sophnet search timed out after ${options.timeoutMs} ms.`, 'WEB_PROVIDER_ERROR', { cause: error })
        throw new WebError(`Sophnet search request failed: ${redact(error, apiKey)}`, 'WEB_PROVIDER_ERROR', { cause: error })
      }
      let text
      try {
        text = await responseText(response, combined)
      } catch (error) {
        if (error instanceof WebError) throw error
        if (signal?.aborted) throw aborted(signal, error)
        if (timeout.aborted) throw new WebError(`Sophnet search timed out after ${options.timeoutMs} ms.`, 'WEB_PROVIDER_ERROR', { cause: error })
        throw new WebError(`Sophnet search response could not be read: ${redact(error, apiKey)}`, 'WEB_PROVIDER_ERROR', { cause: error })
      }
      if (!response.ok) {
        throw new WebError(`Sophnet Search API error (HTTP ${response.status}): ${redact(text, apiKey) || response.statusText}`, 'WEB_PROVIDER_ERROR')
      }
      let payload
      try {
        payload = JSON.parse(text)
      } catch (error) {
        throw new WebError(`Sophnet search returned invalid JSON: ${redact(text, apiKey)}`, 'WEB_PROVIDER_ERROR', { cause: error })
      }
      try {
        return mapSophnetResponse(payload, maxResults)
      } catch (error) {
        if (error instanceof WebError) throw new WebError(redact(error.message, apiKey), error.code, { cause: error })
        throw error
      }
    },
  }
}

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSophnetProvider, mapSophnetResponse, resolveEndpoint } from '../provider.js'

const options = {
  apiKey: 'test-secret',
  apiKeyEnv: 'SOPHNET_API_KEY',
  baseURL: 'https://www.sophnet.com',
  defaultCount: 5,
  maxCount: 10,
  timeoutMs: 1000,
}

test('endpoint preserves the Sophnet search path and rejects embedded credentials', () => {
  assert.equal(resolveEndpoint('https://www.sophnet.com/some/base?x=1'), 'https://www.sophnet.com/api/open-apis/moltbot/search/web')
  assert.throws(() => resolveEndpoint('http://example.com'), error => error.code === 'WEB_PROVIDER_ERROR')
  assert.throws(() => resolveEndpoint('https://key@example.com'), error => error.code === 'WEB_PROVIDER_ERROR')
  assert.equal(resolveEndpoint('http://localhost:1234'), 'http://localhost:1234/api/open-apis/moltbot/search/web')
})

test('response mapping supports content/snippets, dedupes and caps client-side', () => {
  const result = mapSophnetResponse({ status: 0, result: [
    { title: ' First ', content: ' Summary ', url: 'https://example.com', published: '2026-12-14' },
    { title: 'Duplicate', snippets: ['not used'], url: 'https://example.com' },
    { title: 'Second', snippets: [' one ', '', 'two'], url: 'https://example.org/page' },
    { title: 'Invalid', url: 'javascript:alert(1)' },
  ] }, 1)
  assert.deepEqual(result.sources, [{ title: 'First', snippet: 'Summary', publishedAt: '2026-12-14', url: 'https://example.com/' }])
  assert.equal(result.truncated, true)
  assert.equal(mapSophnetResponse({ result: [{ snippets: ['one', 'two'], url: 'https://example.org' }] }).sources[0].snippet, 'one two')
  assert.throws(() => mapSophnetResponse({ status: 1, message: 'denied' }), error => error.code === 'WEB_PROVIDER_ERROR' && /denied/.test(error.message))
})

test('search sends only query, a bearer credential, and maps results', async t => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  let captured
  globalThis.fetch = async (url, init) => {
    captured = { url, init }
    return new Response(JSON.stringify({ status: 0, result: [{ title: 'OK', content: 'Snippet', url: 'https://example.com' }] }), { status: 200 })
  }
  const provider = createSophnetProvider({ resolveOptions: () => options })
  const result = await provider.search({ query: ' DeepSeek Harness ', maxResults: 3 })
  assert.equal(captured.url, 'https://www.sophnet.com/api/open-apis/moltbot/search/web')
  assert.deepEqual(JSON.parse(captured.init.body), { query: 'DeepSeek Harness' })
  assert.equal(captured.init.headers.Authorization, 'Bearer test-secret')
  assert.equal(result.sources[0].title, 'OK')
  assert.equal(provider.available(), true)
  assert.equal(await provider.ready(), true)
})

test('credential source and cancellation follow the Host contract', async t => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  globalThis.fetch = async () => { throw new Error('network must not run') }
  const provider = createSophnetProvider({ resolveOptions: () => ({ ...options, apiKey: undefined }) })
  await assert.rejects(provider.search({ query: 'test' }), error => error.code === 'WEB_PROVIDER_CREDENTIAL_MISSING')
  const stored = createSophnetProvider({ resolveOptions: () => ({ ...options, apiKey: undefined }), resolveCredential: async () => ({ value: 'stored' }) })
  assert.equal(await stored.ready(), true)
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(provider.search({ query: 'test' }, controller.signal), error => error.code === 'WEB_ABORTED')
})

test('HTTP errors never expose the API key', async t => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  globalThis.fetch = async () => new Response('bad credential test-secret', { status: 401 })
  const provider = createSophnetProvider({ resolveOptions: () => options })
  await assert.rejects(provider.search({ query: 'test' }), error => error.code === 'WEB_PROVIDER_ERROR' && !error.message.includes('test-secret') && error.message.includes('[REDACTED]'))
})

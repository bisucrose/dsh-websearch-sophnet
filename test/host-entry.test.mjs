import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, Config, inject, name } from '../index.js'

function makeCtx(searchProvider) {
  const state = { registered: undefined, mutation: false }
  const ctx = {
    web: {
      config: { searchProvider: { get: () => searchProvider } },
      registerSearchProvider: provider => { state.registered = provider },
    },
    settings: { mutate: async () => { state.mutation = true } },
    get: key => ctx[key],
    logger: { info() {}, warn() {} },
  }
  return { ctx, state }
}

test('Config is a schemastery schema so the Settings page renders a form', () => {
  assert.equal(typeof Config?.toJSON, 'function', 'Config must expose toJSON() for dsh-settings')
  // schemastery serialises as { uid, refs: { id: node } }; the root object is
  // refs[uid] and its `dict` maps field names to node ids.
  const json = Config.toJSON()
  const root = json.refs[json.uid]
  const node = key => json.refs[root.dict[key]]
  for (const key of ['apiKey', 'apiKeyEnv', 'baseURL', 'defaultCount', 'maxCount', 'timeoutMs', 'autoSelect']) {
    assert.ok(root.dict[key] !== undefined, `Config is missing field ${key}`)
  }
  assert.equal(node('apiKey').meta.role, 'secret')
  assert.equal(node('apiKeyEnv').meta.role, 'credential-ref')
  assert.equal(node('apiKeyEnv').meta.default, 'SOPHNET_API_KEY')
  // Every field is volatile so edits apply live without remounting.
  for (const key of Object.keys(root.dict)) assert.equal(node(key).meta.volatile, true, `${key} must be volatile`)
})

test('Host entry exports a provider plugin and registers into ctx.web', async () => {
  assert.equal(name, 'web-search-sophnet')
  assert.deepEqual(inject, ['web'])
  const { ctx, state } = makeCtx(undefined)
  apply(ctx, Config({}))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(state.registered.id, 'sophnet')
  assert.equal(state.registered.available(), true)
  assert.equal(state.mutation, true)
  await assert.rejects(state.registered.search({ query: 'no credential should dispatch' }), error => error.code === 'WEB_PROVIDER_CREDENTIAL_MISSING')
})

test('an explicitly selected third-party provider is never replaced', async () => {
  const { ctx, state } = makeCtx('ddg')
  apply(ctx, Config({}))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(state.mutation, false)
})

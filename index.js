import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import z from '@deepseek-ai/schemastery'
import { createSophnetProvider, setWebErrorClass, DEFAULT_BASE_URL, SOPHNET_PROVIDER_ID } from './provider.js'

class WebError extends Error {
  constructor(message, code, options) {
    super(message, options)
    this.name = 'WebError'
    this.code = code
  }
}

setWebErrorClass(WebError)

export const name = 'web-search-sophnet'
export const inject = ['web']
const MAX_OPENCLAW_BYTES = 1024 * 1024

/**
 * Settings form schema. Every field is volatile so edits apply without
 * remounting the plugin. `apiKey` is stored as a secret and never echoed back;
 * `apiKeyEnv` is a credential reference resolved through the DSH credentials
 * service. Without this schema the Settings page has no form to render.
 */
export const Config = z.object({
  apiKey: z.string().role('secret').volatile(),
  apiKeyEnv: z.string().role('credential-ref').default('SOPHNET_API_KEY').volatile(),
  baseURL: z.string().default(DEFAULT_BASE_URL).volatile(),
  defaultCount: z.number().step(1).min(1).max(10).default(10).volatile(),
  maxCount: z.number().step(1).min(1).max(10).default(10).volatile(),
  timeoutMs: z.number().step(1).min(1000).max(120000).default(15000).volatile(),
  autoSelect: z.boolean().default(true).volatile(),
})

export { SOPHNET_PROVIDER_ID }


function cleanSecret(value) {
  if (typeof value !== 'string') return undefined
  const secret = value.trim()
  return secret && secret !== '***' && secret !== 'REDACTED' ? secret : undefined
}

function configValue(config, key) {
  const field = config[key]
  return typeof field?.get === 'function' ? field.get() : field
}

function optionsOf(ctx, config) {
  return {
    apiKey: cleanSecret(configValue(config, 'apiKey')),
    apiKeyEnv: configValue(config, 'apiKeyEnv') || 'SOPHNET_API_KEY',
    baseURL: configValue(config, 'baseURL') || DEFAULT_BASE_URL,
    defaultCount: configValue(config, 'defaultCount') || 10,
    maxCount: configValue(config, 'maxCount') || 10,
    timeoutMs: configValue(config, 'timeoutMs') || 15000,
    autoSelect: configValue(config, 'autoSelect') !== false,
    legacyKeys: () => readOpenclaw().then(legacy => [
      cleanSecret(legacy?.tools?.web?.search?.sophnet?.apiKey),
      cleanSecret(legacy?.models?.providers?.sophnet?.apiKey),
    ].filter(Boolean)),
  }
}

async function readOpenclaw() {
  const home = process.env.OPENCLAW_HOME || join(homedir(), '.openclaw')
  try {
    const text = await readFile(join(home, 'openclaw.json'), 'utf8')
    if (Buffer.byteLength(text, 'utf8') > MAX_OPENCLAW_BYTES) return {}
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    // Missing or malformed legacy configuration must not hide environment credentials.
    return {}
  }
}

function currentWebSearchProvider(ctx) {
  const field = ctx.web?.config?.searchProvider
  return typeof field?.get === 'function' ? field.get() : undefined
}

function selectSophnet(ctx, logger) {
  const previous = currentWebSearchProvider(ctx)
  if (previous === SOPHNET_PROVIDER_ID) return
  // Never override an explicit third-party selection. The known default and an
  // unset field are safe to replace, just like the shipped DeepSeek provider.
  if (previous && !['deepseek-official', 'deepseek-search-api'].includes(previous)) {
    logger.info(`sophnet: web.searchProvider remains "${previous}"; select "sophnet" explicitly to use this provider.`)
    return
  }
  const settings = ctx.get('settings')
  if (typeof settings?.mutate !== 'function') {
    logger.info('sophnet: settings service is unavailable; select web.searchProvider=sophnet in the profile configuration.')
    return
  }
  void settings.mutate('web', [{ op: 'set', path: ['searchProvider'], value: SOPHNET_PROVIDER_ID }])
    .then(() => logger.info(`sophnet: selected web.searchProvider=sophnet (previous: ${previous ?? 'unset'}).`))
    .catch(error => logger.warn(`sophnet: could not select provider: ${error instanceof Error ? error.message : String(error)}`))
}

export function apply(ctx, config) {
  const provider = createSophnetProvider({
    resolveOptions: () => optionsOf(ctx, config),
    resolveCredential: ref => ctx.get('credentials')?.resolve(ref),
  })
  ctx.web.registerSearchProvider(provider)
  const options = optionsOf(ctx, config)
  if (options.autoSelect) selectSophnet(ctx, ctx.logger)
}

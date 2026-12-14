// Test-only resolver: maps the optional peer dependency onto the DSH profile
// scope, which is where the Host's Loader resolves it at runtime. Not shipped.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const profile = process.env.DSH_PROFILE_DIR || join(process.env.USERPROFILE || '', '.dsh', 'profiles', 'desktop')
const candidates = {
  '@deepseek-ai/schemastery': join(profile, 'node_modules', '@deepseek-ai', 'schemastery', 'lib', 'index.mjs'),
}

export async function resolve(specifier, context, next) {
  const target = candidates[specifier]
  if (target && existsSync(target)) return { url: pathToFileURL(target).href, shortCircuit: true }
  return next(specifier, context)
}

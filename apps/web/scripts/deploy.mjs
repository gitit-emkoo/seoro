import { spawnSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const prodEnvPath = resolve(root, '.env.production')

/** Force .env.production into process.env so it beats .env.local during next build. */
function loadProductionEnv(path) {
  if (!existsSync(path)) return
  const text = readFileSync(path, 'utf8')
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    process.env[key] = value
  }
}

loadProductionEnv(prodEnvPath)

// Next production build requires NODE_ENV=production (shell may leak "development").
process.env.NODE_ENV = 'production'

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL
if (!apiBase) {
  console.error('Missing NEXT_PUBLIC_API_BASE_URL (set in .env.production)')
  process.exit(1)
}

if (/localhost|127\.0\.0\.1/i.test(apiBase)) {
  console.error(`Refusing deploy with local API URL: ${apiBase}`)
  process.exit(1)
}

console.log(`Deploy API base: ${apiBase}`)

function run(command) {
  const result = spawnSync(command, {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
    shell: true,
  })
  if ((result.status ?? 1) !== 0) process.exit(result.status ?? 1)
}

run('npx opennextjs-cloudflare build')
run('npx opennextjs-cloudflare deploy')

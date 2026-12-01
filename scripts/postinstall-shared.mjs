import { execSync } from 'node:child_process'

// Cloudflare Pages sets CF_PAGES=1. Landing-only deploys should not build shared.
if (process.env.CF_PAGES || process.env.SKIP_SHARED_BUILD === '1') {
  process.exit(0)
}

execSync('npm run build -w @seoro/shared', { stdio: 'inherit' })

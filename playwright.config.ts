import { defineConfig } from '@playwright/test'

// Only opt in to an existing, local Vite server for read-only layout checks.
// Interaction tests always start with a separate empty D1 and private R2.
const dev = process.env.TEST_VITE === '1'
const baseURL = dev ? 'http://127.0.0.1:5173' : 'http://127.0.0.1:8791'

function localWorker(port: number, opened = false) {
  const storage = `.wrangler/e2e/${Date.now()}-${port}`
  const seed = `wrangler d1 execute cchub-db --local --persist-to ${storage} --file e2e/`
  return {
    url: `http://127.0.0.1:${port}/api/auth/me`,
    timeout: 90_000,
    reuseExistingServer: false,
    command: [
      `wrangler d1 migrations apply cchub-db --local --persist-to ${storage}`,
      seed + 'samples.sql',
      ...(opened ? [seed + 'opened.sql'] : []),
      `wrangler dev --local --ip 127.0.0.1 --port ${port} --inspector-port ${port + 1000} --persist-to ${storage} --var DEV_MOCK_AUTH:true --var ADMIN_GITHUB_LOGINS:dev-admin`,
    ].join(' && '),
    env: {
      WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true',
      CLOUDFLARE_DEV_REGISTRY_PATH: `${storage}/registry`,
    },
  }
}

export default defineConfig({
  testDir: './e2e',
  testMatch: dev ? '**/layout.e2e.ts' : '**/*.e2e.ts',
  workers: 1,
  timeout: 45_000,
  use: { baseURL, channel: process.env.PLAYWRIGHT_CHANNEL, reducedMotion: 'reduce', locale: 'zh-CN' },
  webServer: dev ? undefined : [localWorker(8791), localWorker(8792, true)],
})

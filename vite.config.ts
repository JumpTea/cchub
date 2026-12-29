import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { notices, uiFont } from './scripts/client-assets.ts'

export default defineConfig(async ({ command, mode, isPreview }) => {
  // Vite and workerd share a local origin. Production uses the checked-in
  // Worker entry point directly so an ignored local config can supply the D1 ID.
  const devWorker = command === 'serve' && mode !== 'test' && !isPreview
    ? (await import('@cloudflare/vite-plugin')).cloudflare({ inspectorPort: false })
    : []
  return {
    plugins: [react(), tailwindcss(), devWorker, notices()],
    resolve: { alias: { 'cchub-ui.woff2': await uiFont(command === 'build') } },
    build: { outDir: 'dist/client' },
    server: {
      fs: {
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.dev.vars*', '**/.wrangler/**',
          '**/.npm-cache/**', '**/wrangler.local.jsonc', '**/*.local', '**/test-results/**'],
      },
      watch: { ignored: ['**/.wrangler/**', '**/.npm-cache/**', '**/test-results/**'] },
    },
  }
})

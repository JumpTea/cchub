import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const family = '@fontsource-variable/noto-sans-sc'
const source = `node_modules/${family}/files/noto-sans-sc-chinese-simplified-wght-normal.woff2`

export async function uiFont(build: boolean) {
  if (!build) return resolve(source)
  // Keep the variable weights, but load only the glyphs found in first-party
  // copy by default. User content can still use the unmodified full font.
  const { default: subset } = await import('subset-font')
  const text = ['index.html', ...globSync('src/**/*.{ts,tsx}')]
    .map(file => readFileSync(file, 'utf8')).join('')
  const glyphs = [...new Set(text.match(/[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/gu))].sort().join('')
  const output = 'node_modules/.cache/cchub'
  mkdirSync(output, { recursive: true })
  const font = await subset(readFileSync(source), glyphs, { targetFormat: 'woff2' })
  writeFileSync(`${output}/noto-sc-ui.woff2`, font)
  return resolve(output, 'noto-sc-ui.woff2')
}

export function notices(): Plugin {
  return {
    name: 'cchub-notices',
    apply: 'build',
    generateBundle() {
      const libraries = [
        'react', 'react-dom', 'scheduler', 'hono', 'lucide-react', 'tailwindcss', family,
        '@fontsource-variable/archivo', '@fontsource-variable/space-grotesk', '@fontsource-variable/jetbrains-mono',
      ]
      const text = libraries.map(name =>
        `${name}\n\n${readFileSync(`node_modules/${name}/LICENSE`, 'utf8').trim()}`).join('\n\n---\n\n')
      this.emitFile({ type: 'asset', fileName: 'third-party-notices.txt', source: text })
    },
  }
}

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('public distribution settings', () => {
  it('keeps just the five public values, a D1 placeholder and a private R2 binding', () => {
    const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
    expect(config.vars).toEqual({
      TARGET_REPO: 'ccch1mneyyy/dsh-Go',
      TARGET_USER: 'ccch1mneyyy',
      SIDE_REPO: 'ccch1mneyyy/dsh-TUI',
      UNLOCK_THRESHOLD: '100000',
      PROJECT_REPO: 'cchub-org/cchub',
    })
    expect(config).not.toHaveProperty('account_id')
    expect(config).not.toHaveProperty('env')
    expect(config.d1_databases).toEqual([{
      binding: 'DB', database_name: 'cchub-db', database_id: 'REPLACE_WITH_D1_DATABASE_ID', migrations_dir: 'migrations',
    }])
    expect(config.r2_buckets).toEqual([{ binding: 'VAULT', bucket_name: 'cchub-vault' }])
    expect(config.assets).toEqual({
      binding: 'ASSETS', directory: './dist/client', run_worker_first: ['/api/*'], not_found_handling: 'single-page-application',
    })
    expect(config.triggers.crons).toEqual(['*/5 * * * *'])
  })

  it('keeps local data ignored and secret values out of the public example', () => {
    const rules = readFileSync('.gitignore', 'utf8').split(/\r?\n/)
    for (const rule of ['.dev.vars', '.dev.vars.*', '!.dev.vars.example', 'wrangler.local.jsonc', '.wrangler/',
      'node_modules/', 'dist/', '*.local', 'Thumbs.db', '.DS_Store', 'test-results/']) {
      expect(rules).toContain(rule)
    }
    expect(rules.indexOf('!.dev.vars.example')).toBeGreaterThan(rules.indexOf('.dev.vars.*'))
    const settings = readFileSync('.dev.vars.example', 'utf8').split(/\r?\n/).filter(line => line && !line.startsWith('#'))
    const names = settings.map(line => line.split('=')[0])
    expect(names.sort()).toEqual([
      'ADMIN_GITHUB_LOGINS', 'DEV_MOCK_AUTH', 'GITHUB_API_TOKEN', 'GITHUB_OAUTH_CLIENT_ID', 'GITHUB_OAUTH_CLIENT_SECRET', 'SESSION_SECRET',
    ])
    for (const setting of settings) {
      // Never print unexpected values to test output.
      expect(setting === 'DEV_MOCK_AUTH=false' || /^[A-Z_]+=$/.test(setting)).toBe(true)
    }
  })
})

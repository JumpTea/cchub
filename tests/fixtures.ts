import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { KVNamespace, KVNamespacePutOptions } from '@cloudflare/workers-types'
import { app } from '../src/worker'
import type { Env } from '../src/worker/types'

export const schema = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8')
const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))

// Exercise SQLite itself, including constraint failures, RETURNING, ON CONFLICT
// and batch rollback. Mock only the D1 binding interface and object storage.
class Statement {
  constructor(readonly db: DatabaseSync, readonly sql: string, readonly params: SQLInputValue[] = []) {}
  bind(...params: SQLInputValue[]) { return new Statement(this.db, this.sql, params) }
  async first(key?: string) {
    const row = this.db.prepare(this.sql).get(...this.params)
    return key ? row?.[key] ?? null : row ?? null
  }
  execute() {
    const results = this.db.prepare(this.sql).all(...this.params)
    return { success: true, results, meta: {} }
  }
  async run() { return this.execute() }
  async all() { return this.execute() }
}

export function memoryKV() {
  const entries = new Map<string, { value: ArrayBuffer; metadata: unknown }>()
  const namespace = {
    async put(key: string, value: ArrayBuffer, options?: KVNamespacePutOptions) {
      entries.set(key, { value: value.slice(0), metadata: options?.metadata })
    },
    async get(key: string, type: string) {
      if (type !== 'arrayBuffer') throw new TypeError('Expected an arrayBuffer read')
      return entries.get(key)?.value.slice(0) ?? null
    },
    async delete(key: string) { entries.delete(key) },
  } as unknown as KVNamespace
  return { namespace, entries }
}

export function fixture() {
  const db = new DatabaseSync(':memory:')
  db.exec(schema)
  const objects = new Map<string, Uint8Array<ArrayBuffer>>()
  const env: Env = {
    ...config.vars,
    DEV_MOCK_AUTH: 'true',
    SESSION_SECRET: crypto.randomUUID(),
    ADMIN_GITHUB_LOGINS: ' , Dev-Admin , ',
    DB: {
      prepare(sql: string) { return new Statement(db, sql) },
      async batch(queries: Statement[]) {
        db.exec('BEGIN')
        try {
          const results = queries.map(statement => statement.execute())
          db.exec('COMMIT')
          return results
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      },
    } as unknown as Env['DB'],
    VAULT: {
      async put(key: string, bytes: Uint8Array) { objects.set(key, bytes.slice()) },
      async get(key: string) {
        const bytes = objects.get(key)
        return bytes ? { body: new Blob([bytes]).stream(), size: bytes.length } : null
      },
      async delete(key: string) { objects.delete(key) },
    } as unknown as Env['VAULT'],
    ASSETS: { fetch: async () => new Response('asset') },
  }
  async function api(path: string, cookie = '', method = 'GET', data?: unknown, extra?: HeadersInit) {
    const headers = new Headers(extra)
    if (cookie) headers.set('Cookie', cookie)
    const form = data instanceof FormData
    if (data !== undefined && !form) headers.set('Content-Type', 'application/json')
    return app.request(new URL(path, 'http://localhost').href, {
      method, headers, body: form ? data : JSON.stringify(data),
    }, env)
  }
  async function login(role: 'admin' | 'user') {
    const response = await api('/api/auth/dev-login', '', 'POST', { role })
    return response.headers.get('set-cookie')!.split(';')[0]!
  }
  async function submit(cookie: string, codename = '裙摆风暴') {
    const response = await api('/api/submissions', cookie, 'POST', upload(codename))
    return { status: response.status, ...await response.json() as { id: string } }
  }
  return { db, env, api, login, submit, objects }
}

export const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFSQAAAAASUVORK5CYII=', 'base64'))
export function upload(codename = '裙摆风暴') {
  const form = new FormData()
  form.set('image', new Blob([png], { type: 'image/png' }), 'never-expose-this.png')
  form.set('codename', codename)
  form.set('caption', '先赞为敬，截图为证')
  form.set('style_tag', '抽象整活')
  return form
}

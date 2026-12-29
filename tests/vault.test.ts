import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordStars, unlockedAt } from '../src/worker/github'
import { fixture, memoryKV, png, schema, upload } from './fixtures'

let f: ReturnType<typeof fixture>
let guest: string
let admin: string
beforeEach(async () => {
  f = fixture()
  guest = await f.login('user')
  admin = await f.login('admin')
})
afterEach(() => f.db.close())

async function expectPng(media: Response, cacheControl: string) {
  expect(media.status).toBe(200)
  expect(media.headers.get('Content-Type')).toBe('image/png')
  expect(media.headers.get('Content-Length')).toBe(String(png.byteLength))
  expect(media.headers.get('X-Content-Type-Options')).toBe('nosniff')
  expect(media.headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox")
  expect(media.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin')
  expect(media.headers.get('Cache-Control')).toBe(cacheControl)
  expect(new Uint8Array(await media.arrayBuffer())).toEqual(png)
}

describe('private storage bindings', () => {
  it('uploads, seals, previews and deletes private images in KV when R2 is absent', async () => {
    const { namespace, entries } = memoryKV()
    f.env.VAULT = undefined
    f.env.VAULT_KV = namespace
    const get = vi.spyOn(namespace, 'get')
    const { id, status } = await f.submit(guest)
    expect(status).toBe(201)
    expect(entries.size).toBe(1)
    const [key, entry] = entries.entries().next().value!
    expect(entry.value).toBeInstanceOf(ArrayBuffer)
    expect(entry.metadata).toEqual({ contentType: 'image/png', size: png.byteLength })

    const list = await f.api('/api/submissions?preview=1', guest)
    const body = await list.text()
    expect(body).not.toMatch(/r2_key|mime_type|size_bytes|metadata|contentType|vault\/|\/api\/media/)
    expect(JSON.parse(body).submissions).toMatchObject([{ id, locked: true, image_url: null }])
    const url = `/api/media/${id}`
    for (const [cookie, query] of [['', ''], [guest, '?preview=1'], [admin, '']] as const) {
      const sealed = await f.api(url + query, cookie)
      expect(sealed.status).toBe(403)
      expect(sealed.headers.get('Cache-Control')).toBe('no-store')
      expect(await sealed.json()).toMatchObject({ error: 'SEALED_UNTIL_100K' })
    }
    expect(get).not.toHaveBeenCalled()
    await expectPng(await f.api(url + '?preview=1', admin), 'no-store')
    expect(get).toHaveBeenCalledWith(key, 'arrayBuffer')
    await recordStars(f.env, f.env.TARGET_REPO, 100000)
    await expectPng(await f.api(url), 'private, max-age=300')
    expect((await f.api(`/api/submissions/${id}`, admin, 'DELETE')).status).toBe(200)
    expect(entries.size).toBe(0)
    expect((await f.api(url)).status).toBe(404)
  })

  it('prefers R2 when both bindings are present', async () => {
    const { namespace, entries } = memoryKV()
    f.env.VAULT_KV = namespace
    const { id } = await f.submit(guest)
    expect(f.objects.size).toBe(1)
    expect(entries.size).toBe(0)
    await expectPng(await f.api(`/api/media/${id}?preview=1`, admin), 'no-store')
    expect((await f.api(`/api/submissions/${id}`, guest, 'DELETE')).status).toBe(200)
    expect(f.objects.size).toBe(0)
  })

  it('keeps media sealed and reports missing storage only for authorized operations', async () => {
    const { id } = await f.submit(guest)
    const other = await f.submit(admin)
    f.env.VAULT = undefined
    expect((await f.api(`/api/media/${id}`)).status).toBe(403)
    expect((await f.api(`/api/submissions/${other.id}`, guest, 'DELETE')).status).toBe(403)
    for (const res of [
      await f.api('/api/submissions', guest, 'POST', upload()),
      await f.api(`/api/media/${id}?preview=1`, admin),
      await f.api(`/api/submissions/${id}`, guest, 'DELETE'),
    ]) {
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: 'HTTP_503', message: '私有存储未配置' })
    }
    expect((await f.api(`/api/media/${id}?preview=1`, admin)).status).toBe(404)
  })
})

describe('private vault policy', () => {
  let id: string
  beforeEach(async () => { id = (await f.submit(guest)).id })

  it('is idempotently seeded, with no accidental unlock or reset', async () => {
    f.db.exec(schema)
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM star_snapshots').get()?.n).toBe(2)
    expect(await unlockedAt(f.env)).toBeNull()
    await recordStars(f.env, f.env.SIDE_REPO, 150000)
    expect(await unlockedAt(f.env)).toBeNull()
    expect(f.objects.keys().next().value).toMatch(/^vault\/[\da-f-]+\.png$/)
  })

  it('projects only the blind-box fields and ignores all unauthorized preview hints', async () => {
    for (const [cookie, query, deletable] of [['', '', false], ['', '?preview=1', false], [guest, '?preview=1', true], [admin, '', true]] as const) {
      const res = await f.api('/api/submissions' + query, cookie)
      expect(res.status).toBe(200)
      expect(res.headers.get('cache-control')).toBe('no-store')
      const body = await res.text()
      expect(body).not.toMatch(/r2_key|mime_type|size_bytes|vault\/|\/api\/media|never-expose|\.png|github_id|hash/)
      expect(JSON.parse(body).submissions).toEqual([{
        id, codename: '裙摆风暴', caption: '先赞为敬，截图为证', style_tag: '抽象整活',
        user_login: 'dev-guest', user_avatar: expect.stringContaining('avatars.githubusercontent.com'),
        created_at: expect.any(String), can_delete: deletable, locked: true,
        image_url: null, liked_by_me: false, likes_count: 0,
      }])
    }
  })

  it('denies even unknown media IDs before accessing R2, including admin without opt-in', async () => {
    const get = vi.spyOn(f.env.VAULT!, 'get')
    for (const [cookie, query] of [['', ''], ['', '?preview=1'], [guest, ''], [guest, '?preview=1'], [admin, ''], [admin, '?preview=true']] as const) {
      const response = await f.api(`/api/media/${id}${query}`, cookie)
      expect(response.status).toBe(403)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(await response.json()).toEqual({
        error: 'SEALED_UNTIL_100K', message: '还没到 100K 就想偷看小c女装？先去给 dsh-Go 点 Star！',
      })
    }
    expect((await f.api('/api/media/missing')).status).toBe(403)
    expect(get).not.toHaveBeenCalled()
  })

  it('serves uncached preview bytes only to an authenticated admin, without granting likes', async () => {
    const url = `/api/media/${id}?preview=1`
    const list = await f.api('/api/submissions?preview=1', admin)
    expect(await list.json()).toMatchObject({ unlocked: false, preview: true, submissions: [{ image_url: url, locked: false }] })
    await expectPng(await f.api(url, admin), 'no-store')
    for (const cookie of [admin, guest]) {
      expect((await f.api(`/api/submissions/${id}/like?preview=1`, cookie, 'POST')).status).toBe(403)
    }
    expect(await unlockedAt(f.env)).toBeNull()
  })

  it('retains the first unlock through dips, reloads, new peaks and migrations', async () => {
    const at = new Date().toISOString()
    await recordStars(f.env, f.env.TARGET_REPO, 100000, at)
    expect(await unlockedAt(f.env)).toBe(at)
    await recordStars(f.env, f.env.TARGET_REPO, 100003)
    await recordStars(f.env, f.env.TARGET_REPO, 99999)
    f.db.exec(schema)
    expect(await unlockedAt(f.env)).toBe(at)
    await expectPng(await f.api(`/api/media/${id}`), 'private, max-age=300')
    expect(await (await f.api('/api/submissions', guest)).json()).toMatchObject({
      unlocked: true, submissions: [{ locked: false, image_url: `/api/media/${id}`, can_delete: false }],
    })
    expect((await f.api(`/api/submissions/${id}`, guest, 'DELETE')).status).toBe(403)
  })

  it('recovers the earliest crossing, even if imported readings are unordered and the first was higher', async () => {
    const earlier = new Date(Date.now() - 600_000).toISOString()
    const insert = f.db.prepare('INSERT INTO star_snapshots (repo, stars, recorded_at) VALUES (?,?,?)')
    insert.run(f.env.TARGET_REPO, 100000, new Date().toISOString())
    insert.run(f.env.TARGET_REPO, 100021, earlier)
    expect(await unlockedAt(f.env)).toBe(earlier)
    expect(f.db.prepare("SELECT value FROM app_state WHERE key='unlocked_at'").get()?.value).toBe(earlier)
  })

  it('accepts at most three active submissions even under contention and removes unused objects', async () => {
    const attempts = await Promise.all(Array.from({ length: 6 }, () => f.submit(guest)))
    expect(attempts.filter(row => row.status === 201)).toHaveLength(2)
    expect(attempts.filter(row => row.status === 409)).toHaveLength(4)
    expect((await f.submit(guest)).status).toBe(409)
    expect(f.objects.size).toBe(3)
    const path = `/api/submissions/${id}`
    expect((await f.api(path, guest, 'DELETE')).status).toBe(200)
    expect(f.objects.size).toBe(2)
    expect((await f.submit(guest)).status).toBe(201)
    expect((await f.submit(admin)).status).toBe(201)
  })

  it('keeps ownership and totals global across bounded pages without changing preview policy', async () => {
    await f.submit(guest)
    await f.submit(admin)
    const seen = new Set<string>()
    for (let offset = 0; offset < 3; offset++) {
      const response = await f.api(`/api/submissions?preview=1&limit=1&offset=${offset}`, guest)
      const body = await response.json() as { submissions: { id: string }[] }
      expect(body).toMatchObject({ total: 3, mine: 2, preview: false, submissions: [{ image_url: null, locked: true }] })
      seen.add(body.submissions[0]!.id)
    }
    expect(seen.size).toBe(3)
    expect((await f.api('/api/submissions?offset=-1')).status).toBe(400)
    expect((await f.api('/api/flags?limit=invalid')).status).toBe(400)
  })

  it('hides content across roles and keeps the row hidden if object removal fails', async () => {
    const fromAdmin = await f.submit(admin)
    expect((await f.api(`/api/submissions/${fromAdmin.id}`, guest, 'DELETE')).status).toBe(403)
    expect((await f.api('/api/admin/overview', guest)).status).toBe(403)
    expect((await f.api('/api/admin/overview')).status).toBe(403)
    await recordStars(f.env, f.env.TARGET_REPO, 120000)
    vi.spyOn(f.env.VAULT!, 'delete').mockRejectedValueOnce(new Error('unavailable'))
    expect((await f.api(`/api/submissions/${id}`, admin, 'DELETE')).status).toBe(200)
    expect((await f.api(`/api/media/${id}?preview=1`, admin)).status).toBe(404)
    expect((await f.api(`/api/submissions/${id}/like`, guest, 'POST')).status).toBe(404)
    const overview = await (await f.api('/api/admin/overview', admin)).json()
    expect(overview).toMatchObject({ stats: { hidden: 1, active: 1, users: 2, flags: 0 } })
    expect(JSON.stringify(overview)).not.toContain('vault/')
  })

  it('toggles unique votes atomically and orders by actual counts', async () => {
    const second = await f.submit(admin, '后来居上')
    await recordStars(f.env, f.env.TARGET_REPO, 100001)
    const path = `/api/submissions/${second.id}/like`
    expect((await f.api(path, '', 'POST')).status).toBe(401)
    const toggle = async (cookie: string) => (await f.api(path, cookie, 'POST')).json()
    expect(await toggle(guest)).toEqual({ likes_count: 1, liked_by_me: true })
    expect(await toggle(guest)).toEqual({ likes_count: 0, liked_by_me: false })
    await Promise.all([toggle(guest), toggle(admin)])
    await Promise.all(Array.from({ length: 6 }, () => toggle(guest)))
    const list = await (await f.api('/api/submissions', guest)).json()
    expect(list).toMatchObject({ submissions: [
      { id: second.id, likes_count: 2, liked_by_me: true }, { id, likes_count: 0, liked_by_me: false },
    ] })
    expect(f.db.prepare('SELECT COUNT(*) AS total FROM submission_likes').get()?.total).toBe(2)
  })

  it('rejects invalid uploads at the request boundary and cleans up on database failure', async () => {
    expect((await f.api('/api/submissions', '', 'POST', upload())).status).toBe(401)
    const form = upload()
    form.set('image', new Blob(['<svg />'], { type: 'image/png' }), 'fake.png')
    expect((await f.api('/api/submissions', guest, 'POST', form)).status).toBe(415)
    form.set('image', new Blob([new Uint8Array(8 * 1024 * 1024 + 1)], { type: 'image/gif' }))
    expect((await f.api('/api/submissions', guest, 'POST', form)).status).toBe(413)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    f.db.exec("CREATE TRIGGER refuse BEFORE INSERT ON submissions BEGIN SELECT RAISE(ABORT, 'failure'); END;")
    expect((await f.submit(guest)).status).toBe(500)
    log.mockRestore()
    expect(f.objects.size).toBe(1)
  })
})

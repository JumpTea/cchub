import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker from '../src/worker'
import { isAdmin } from '../src/worker/auth'
import { contributors, recordStars, starCount, unlockedAt } from '../src/worker/github'
import { fixture } from './fixtures'

let f: ReturnType<typeof fixture>
beforeEach(() => {
  f = fixture()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 429 })))
})
afterEach(() => {
  f.db.close()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('sessions and local-only development', () => {
  it('disables local roles on remote hosts and rejects reused local cookies', async () => {
    const cookie = await f.login('admin')
    for (const host of ['example.invalid', 'localhost.example.invalid', '128.0.0.1', '[::1]']) {
      const base = `https://${host}/api/auth`
      expect((await f.api(`${base}/dev-login`, '', 'POST', { role: 'admin' })).status).toBe(404)
      expect(await (await f.api(`${base}/me`, cookie)).json()).toEqual({ user: null, devMockEnabled: false })
    }
    expect((await f.api('http://127.0.0.1/api/auth/dev-login', '', 'POST', { role: 'user' })).status).toBe(200)
    f.env.DEV_MOCK_AUTH = 'false'
    expect((await f.api('/api/auth/dev-login', '', 'POST', { role: 'admin' })).status).toBe(404)
    expect(await (await f.api('/api/auth/me', cookie)).json()).toEqual({ user: null, devMockEnabled: false })
  })

  it('enforces expiry, signature, case-insensitive permissions and logout', async () => {
    vi.useFakeTimers()
    const cookie = await f.login('admin')
    const me = () => f.api('/api/auth/me', cookie).then(r => r.json())
    expect(await me()).toMatchObject({ user: { github_id: 'dev-admin-1', login: 'Dev-Admin', isAdmin: true } })
    expect(isAdmin({ login: 'dEv-AdMiN', github_id: '1', name: null, avatar_url: null }, f.env)).toBe(true)
    f.env.ADMIN_GITHUB_LOGINS = 'dev-other'
    expect(await me()).toMatchObject({ user: { isAdmin: false } })
    const forged = cookie.replace('dev-admin', 'other')
    expect(await (await f.api('/api/auth/me', forged)).json()).toMatchObject({ user: null })
    const logout = await f.api('/api/auth/logout', cookie, 'POST')
    expect(logout.headers.get('set-cookie')).toContain('cchub_session=; Max-Age=0')
    vi.setSystemTime(Date.now() + 8 * 86_400_000)
    expect(await me()).toMatchObject({ user: null })
  })

  it('rejects cross-site writes, invalid roles and missing OAuth config', async () => {
    const url = '/api/auth/dev-login'
    expect((await f.api(url, '', 'POST', { role: 'user' }, { Origin: 'https://example.invalid' })).status).toBe(403)
    expect((await f.api(url, '', 'POST', { role: 'other' })).status).toBe(400)
    expect((await f.api('/api/auth/github/login')).status).toBe(503)
    const notice = await f.api('/api/auth/github/login', '', 'GET', undefined, { Accept: 'text/html' })
    expect(notice.status).toBe(503)
    expect(notice.headers.get('Content-Type')).toContain('text/html')
    expect(await notice.text()).toContain('返回首页')
    f.env.ADMIN_GITHUB_LOGINS = undefined
    f.env.SESSION_SECRET = undefined
    const cookie = await f.login('admin')
    expect(await (await f.api('/api/auth/me', cookie)).json()).toMatchObject({ user: { login: 'dev-admin', isAdmin: true } })
  })

  it('checks signed OAuth state and PKCE before login, then only persists a public profile', async () => {
    f.env.GITHUB_OAUTH_CLIENT_ID = crypto.randomUUID()
    f.env.GITHUB_OAUTH_CLIENT_SECRET = crypto.randomUUID()
    const start = await f.api('https://localhost/api/auth/github/login')
    const url = new URL(start.headers.get('Location')!)
    const csrf = start.headers.get('set-cookie')!.split(';')[0]!
    expect(url.origin).toBe('https://github.com')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('code_challenge')).toHaveLength(43)
    const callback = `${url.searchParams.get('redirect_uri')}?code=${crypto.randomUUID()}&state=`
    expect((await f.api(callback + 'invalid', csrf)).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
    const token = crypto.randomUUID()
    vi.mocked(fetch).mockImplementationOnce(async (_, options) => {
      const verifier = (options?.body as URLSearchParams).get('code_verifier')!
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
      expect(Buffer.from(hash).toString('base64url')).toBe(url.searchParams.get('code_challenge'))
      return Response.json({ access_token: token })
    }).mockResolvedValueOnce(Response.json({ id: 123, login: 'dev-oauth', name: null }))
    const end = await f.api(callback + url.searchParams.get('state'), csrf)
    expect(end.status).toBe(302)
    expect(end.headers.get('location')).toBe('/')
    const session = end.headers.getSetCookie().find(s => s.startsWith('cchub_session='))!
    expect(session).toMatch(/HttpOnly; Secure; SameSite=Lax/)
    expect(session).not.toContain(token)
    expect(await (await f.api('/api/auth/me', session.split(';')[0])).json()).toMatchObject({ user: { login: 'dev-oauth' } })
    expect(JSON.stringify(f.db.prepare('SELECT * FROM users').all())).not.toContain(token)
  })
})

describe('public feeds and scheduled sampling', () => {
  it('survives outages without inserting fictitious snapshots or triggering a fallback unlock', async () => {
    f.env.UNLOCK_THRESHOLD = '80000'
    const first = await f.api('/api/status')
    expect(await first.json()).toMatchObject({
      stars: 84205, source: 'fallback', side: { stars: 9929 }, unlocked: false, unlocked_at: null, breachLevel: 'overdrive',
      counters: { avatar_pokes: 0, pressure_hits: 0 }, submissionCount: 0,
    })
    await f.api('/api/status')
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(f.db.prepare('SELECT COUNT(*) AS total FROM star_snapshots').get()?.total).toBe(2)
    expect(await (await f.api('/api/contributors')).json()).toMatchObject({ contributors: [], live: false })
    expect(await (await f.api('/api/activity')).json()).toMatchObject({ source: 'fallback', lastEventAt: null })
  })

  it('serves stale samples immediately, refreshes in the background, and retains the newest on failure', async () => {
    const { env } = f
    const old = new Date(Date.now() - 360_000).toISOString()
    await recordStars(env, env.TARGET_REPO, 97000, old)
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ stargazers_count: 100000 }))
    const jobs: Promise<unknown>[] = []
    const read = await starCount(env, env.TARGET_REPO, { defer: promise => jobs.push(promise) })
    expect(read).toEqual({ stars: 97000, updated_at: old, source: 'cache' })
    await Promise.all(jobs)
    expect(await unlockedAt(env)).not.toBeNull()
    expect(await starCount(env, env.TARGET_REPO)).toMatchObject({ stars: 100000, source: 'cache' })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(await starCount(env, env.TARGET_REPO, { force: true })).toMatchObject({ stars: 100000, source: 'cache' })
  })

  it('refreshes both repos and caches public activity and contributors on cron', async () => {
    const { env } = f
    let stars = 100000
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const path = String(input)
      expect(new Headers(init?.headers).get('User-Agent')).toBe('cchub-worker')
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      if (path.includes('/contributors')) return Response.json([{
        login: 'dev-admin', avatar_url: 'https://avatars.githubusercontent.com/u/9919?v=4', contributions: 22,
      }])
      if (path.includes('/events/public')) return Response.json([{
        type: 'PushEvent', created_at: new Date().toISOString(), repo: { name: env.TARGET_REPO },
      }])
      return Response.json({ stargazers_count: path.endsWith(env.TARGET_REPO) ? stars : 9998 })
    })
    await worker.scheduled({}, env)
    const at = await unlockedAt(env)
    expect(at).toBeTruthy()
    stars--
    await worker.scheduled({}, env)
    expect(await (await f.api('/api/status')).json()).toMatchObject({
      stars: 99999, unlocked: true, unlocked_at: at, breachLevel: 'unlocked', side: { stars: 9998 },
    })
    expect(await (await f.api('/api/activity')).json()).toMatchObject({ lastRepo: env.TARGET_REPO, lastAction: '推送了代码' })
    expect(await (await f.api('/api/contributors')).json()).toMatchObject({ live: true, contributors: [{ contributions: 22 }] })
    expect(fetch).toHaveBeenCalledTimes(8)
  })

  it('does not expose private contributor data even when a token can read the repo', async () => {
    f.env.GITHUB_API_TOKEN = crypto.randomUUID()
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ private: true }))
    expect(await contributors(f.env)).toMatchObject({ live: false, contributors: [] })
    expect(new Headers(vi.mocked(fetch).mock.calls[0]?.[1]?.headers).get('Authorization')).toBe(`Bearer ${f.env.GITHUB_API_TOKEN}`)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([204, 404, 410])('clears cached public profiles on a definitive %i, but tolerates rate limits', async status => {
    const person = { login: 'dev-guest', avatar_url: 'https://avatars.githubusercontent.com/u/9919?v=4', contributions: 7 }
    vi.mocked(fetch).mockResolvedValueOnce(Response.json([person]))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status }))
    const refresh = () => contributors(f.env, { force: true })
    expect(await refresh()).toMatchObject({ live: true, contributors: [person] })
    expect(await refresh()).toMatchObject({ live: true, contributors: [person] })
    expect(await refresh()).toMatchObject({ live: false, contributors: [] })
    expect(await (await f.api('/api/contributors')).json()).toMatchObject({ live: false, contributors: [] })
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('paginates named contributors with a shared timeout and keeps a complete cache during partial outages', async () => {
    const avatar_url = 'https://avatars.githubusercontent.com/u/9919?v=4'
    const first = { login: 'dev-guest', avatar_url, contributions: 5 }
    const second = { login: 'dev-admin', avatar_url, contributions: 1 }
    const next = `https://api.github.com/repos/${f.env.PROJECT_REPO}/contributors?per_page=100&page=2`
    const firstPage = () => Response.json([first], { headers: { Link: `<${next}>; rel="next"` } })
    vi.mocked(fetch).mockResolvedValueOnce(firstPage()).mockResolvedValueOnce(Response.json([
      first, second, { contributions: 3 }, { ...first, login: 'dev-other', avatar_url: 'data:,' },
    ])).mockResolvedValueOnce(firstPage()).mockRejectedValueOnce(new DOMException('Timeout', 'TimeoutError'))
    const full = await contributors(f.env)
    expect(full).toMatchObject({ live: true, contributors: [first, second] })
    expect(vi.mocked(fetch).mock.calls[1]?.[0]).toBe(next)
    expect(vi.mocked(fetch).mock.calls[0]?.[1]?.signal).toBe(vi.mocked(fetch).mock.calls[1]?.[1]?.signal)
    expect(await contributors(f.env, { force: true })).toEqual(full)
    expect(await contributors(f.env)).toEqual(full)
    expect(fetch).toHaveBeenCalledTimes(4)
  })
})

describe('community actions', () => {
  it('sanitizes flags and restricts removal to owners and moderators', async () => {
    const user = await f.login('user')
    const admin = await f.login('admin')
    const post = (cookie: string, content: string) => f.api('/api/flags', cookie, 'POST', { content })
    expect((await post('', '路过')).status).toBe(401)
    expect((await post(user, 'a')).status).toBe(400)
    const result = await post(admin, '<b>必穿</b>')
    const { id } = await result.json() as { id: string }
    expect(await (await f.api('/api/flags', user)).json()).toEqual({
      total: 1,
      flags: [expect.objectContaining({ id, content: '必穿', can_delete: false })],
    })
    expect((await f.api(`/api/flags/${id}`, user, 'DELETE')).status).toBe(403)
    expect((await f.api(`/api/flags/${id}`, admin, 'DELETE')).status).toBe(200)
    const other = await (await post(user, '我的承诺')).json() as { id: string }
    expect((await f.api(`/api/flags/${other.id}`, admin, 'DELETE')).status).toBe(200)
  })

  it('clamps anonymous interactions and increments counters atomically', async () => {
    const hit = (kind: string, delta: number) => f.api('/api/interact/' + kind, '', 'POST', { delta }).then(r => r.json())
    expect(await hit('poke', 200)).toEqual({ count: 25 })
    expect(await hit('pressure', 200)).toEqual({ count: 15 })
    await Promise.all(Array.from({ length: 10 }, () => hit('pressure', 1)))
    expect(await hit('pressure', -5)).toEqual({ count: 26 })
  })

  it('taunts inspectors and never returns SPA markup for unknown API routes', async () => {
    const response = await f.api('/api/v1/secret-dress-leak')
    expect(response.status).toBe(418)
    expect(await response.text()).toContain('ccch1mneyyy/dsh-Go')
    expect((await f.api('/api/missing')).status).toBe(404)
    expect(await (await f.api('/other')).text()).toBe('asset')
  })
})

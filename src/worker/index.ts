import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { MAX_IMAGE_BYTES, type Snapshot } from '../shared'
import { auth, devMockEnabled } from './auth'
import { community } from './community'
import { computeForecast } from './forecast'
import { activity, contributors, refreshAll, starCount, threshold, unlockedAt } from './github'
import type { ApiContext, ApiEnv, Defer, Env, HubStatus } from './types'
import { vault } from './vault'

export const app = new Hono<ApiEnv>()

function defer(c: ApiContext): Defer | undefined {
  try {
    const ctx = c.executionCtx
    return job => ctx.waitUntil(job)
  } catch {
    // app.request() can also run without a Worker execution context.
    return undefined
  }
}

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: `HTTP_${error.status}`, message: error.message }, error.status)
  }
  // Never send D1 queries, R2 keys, OAuth responses or traces back to a browser.
  console.error('cchub request failed', c.req.method, error.name)
  return c.json({ error: 'INTERNAL', message: '服务暂时开小差了，请稍后重试。' }, 500)
})
app.notFound(c => c.json({ error: 'NOT_FOUND', message: '这里什么都没有' }, 404))

const smallBody = bodyLimit({ maxSize: 16_384, onError: () => { throw new HTTPException(413, { message: '请求内容过长' }) } })
const uploadBody = bodyLimit({ maxSize: MAX_IMAGE_BYTES + 64 * 1024, onError: () => {
  throw new HTTPException(413, { message: '图片不能超过 8 MB' })
} })

app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'no-referrer')
  if (c.req.path === '/api/auth/dev-login' && !devMockEnabled(c.env, c.req.url)) return c.notFound()
  if (c.req.method === 'POST' || c.req.method === 'DELETE') {
    const origin = c.req.header('Origin')
    if ((origin && origin !== new URL(c.req.url).origin) || c.req.header('Sec-Fetch-Site') === 'cross-site') {
      throw new HTTPException(403, { message: '仅接受本站请求' })
    }
    return (c.req.path === '/api/submissions' ? uploadBody : smallBody)(c, next)
  }
  await next()
})

app.route('/api/auth', auth)
app.route('/api', vault)
app.route('/api', community)

app.get('/api/activity', async c => c.json(await activity(c.env, { defer: defer(c) })))
app.get('/api/contributors', async c => c.json(await contributors(c.env, { defer: defer(c) })))

app.get('/api/status', async c => {
  const env = c.env
  const options = { defer: defer(c) }
  const [target, side, counters, total] = await Promise.all([
    starCount(env, env.TARGET_REPO, options),
    starCount(env, env.SIDE_REPO, options),
    env.DB.prepare('SELECT name, count FROM counters').all<{ name: string; count: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE status='active'").first<number>('n'),
  ])
  const now = Date.now()
  const [opened, history] = await Promise.all([
    unlockedAt(env),
    env.DB.prepare(`SELECT stars,recorded_at FROM star_snapshots WHERE repo=? AND recorded_at>=?
      AND recorded_at<=? ORDER BY recorded_at ASC,id ASC`)
      .bind(env.TARGET_REPO, new Date(now - 86_400_000).toISOString(), target.updated_at).all<Snapshot>(),
  ])
  const forecast = computeForecast({
    now, stars: target.stars, threshold: threshold(env), unlocked: !!opened, snapshots: history.results,
    observedAt: target.updated_at, baselineOnly: target.source === 'fallback',
  })
  const counts = Object.fromEntries(counters.results.map(({ name, count }) => [name, count]))
  return c.json({
    ...target, threshold: threshold(env), unlocked: !!opened, unlocked_at: opened,
    breachLevel: forecast.breachLevel, forecast,
    side: { ...side, target: 10000, progressPct: side.stars / 100 },
    counters: { avatar_pokes: counts.avatar_pokes ?? 0, pressure_hits: counts.pressure_hits ?? 0 },
    submissionCount: total ?? 0, projectRepo: env.PROJECT_REPO, targetRepo: env.TARGET_REPO, sideRepo: env.SIDE_REPO,
  } satisfies HubStatus)
})

app.all('*', c => c.req.path === '/api' || c.req.path.startsWith('/api/') ? c.notFound() : c.env.ASSETS.fetch(c.req.raw))

export default {
  fetch: app.fetch,
  async scheduled(_controller: unknown, env: Env) {
    await refreshAll(env)
  },
}

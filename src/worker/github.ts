import {
  BASELINE_AT, BASELINE_STARS, CREATED_AT, TARGET_AVATAR,
  type Activity, type Contributor, type Contributors, type Snapshot, type Source, type StarReading,
} from '../shared'
import type { Defer, Env, StateRow } from './types'

export function threshold(env: Env) {
  const value = Number(env.UNLOCK_THRESHOLD)
  return Number.isSafeInteger(value) && value > 0 ? value : 100_000
}

const stamp = () => new Date().toISOString()

export function readState(env: Env, key: string) {
  return env.DB.prepare('SELECT value, updated_at FROM app_state WHERE key=?').bind(key).first<StateRow>()
}

function sealOpened(env: Env, at: string) {
  return env.DB.prepare("INSERT OR IGNORE INTO app_state(key, value, updated_at) VALUES ('unlocked_at', ?, ?)").bind(at, at)
}

// Only actual observations enter this path. Baseline estimates never become
// snapshots and never unlock the vault, even under a lower test threshold.
export async function recordStars(env: Env, repo: string, stars: number, recordedAt = stamp()) {
  if (!Number.isSafeInteger(stars) || stars < 0 || !Number.isFinite(Date.parse(recordedAt))) {
    throw new Error('Invalid observation')
  }
  const writes = [env.DB.prepare('INSERT INTO star_snapshots(repo, stars, recorded_at) VALUES (?,?,?)')
    .bind(repo, stars, recordedAt)]
  if (repo === env.TARGET_REPO && stars >= threshold(env)) writes.push(sealOpened(env, recordedAt))
  await env.DB.batch(writes)
}

export async function unlockedAt(env: Env): Promise<string | null> {
  // Recover a qualifying imported snapshot too. Both branches are indexed.
  const row = await env.DB.prepare(`SELECT value, 1 AS permanent FROM app_state WHERE key='unlocked_at'
    UNION ALL SELECT MIN(recorded_at) AS value, 0 AS permanent FROM star_snapshots
      WHERE repo=? AND stars>=? HAVING COUNT(*)>0 LIMIT 1`).bind(env.TARGET_REPO, threshold(env))
    .first<{ value: string; permanent: number }>()
  if (!row) return null
  if (row.permanent) return row.value
  await sealOpened(env, row.value).run()
  return (await readState(env, 'unlocked_at'))!.value
}

class GitHubStatusError extends Error {
  constructor(readonly status: number) { super('GitHub unavailable') }
}

async function githubResponse(env: Env, path: string, signal = AbortSignal.timeout(6000)) {
  const headers: Record<string, string> = { 'User-Agent': 'cchub-worker', Accept: 'application/vnd.github+json' }
  if (env.GITHUB_API_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_API_TOKEN}`
  const response = await fetch(`https://api.github.com/${path}`, {
    headers, redirect: 'error', signal,
  })
  if (!response.ok || response.status === 204) throw new GitHubStatusError(response.status)
  return response
}

async function github<T>(env: Env, path: string, signal?: AbortSignal): Promise<T> {
  return (await githubResponse(env, path, signal)).json() as Promise<T>
}

interface CacheOptions {
  defer?: Defer
  force?: boolean
}
type Reading<T> = { data: T; source: Source; updated_at: string }

// A D1 lease coalesces refresh attempts across isolates and throttles retries
// during outages. Cron bypasses the lease so its five-minute sample is recorded.
async function swr<T>(
  env: Env, key: string, ttl: number, previous: Reading<T> | null,
  refresh: () => Promise<Reading<T> | null>, options: CacheOptions,
) {
  if (options.force) return await refresh() ?? previous
  if (previous && Date.now() - Date.parse(previous.updated_at) < ttl) return previous
  const refreshOnce = async () => {
    const lease = await env.DB.prepare(`INSERT INTO app_state(key,value,updated_at) VALUES (?,'',?)
      ON CONFLICT(key) DO UPDATE SET updated_at=excluded.updated_at
      WHERE app_state.updated_at <= ? RETURNING key`)
      .bind(`lease:${key}`, stamp(), new Date(Date.now() - ttl).toISOString()).first()
    return lease ? await refresh() ?? previous : previous
  }
  if (previous && options.defer) {
    options.defer(refreshOnce())
    return previous
  }
  return refreshOnce()
}

export async function starCount(env: Env, repo: string, options: CacheOptions = {}): Promise<StarReading> {
  const target = repo === env.TARGET_REPO
  const last = await env.DB.prepare(`SELECT stars,recorded_at FROM star_snapshots WHERE repo=?
    AND NOT (stars=0 AND recorded_at=?) ORDER BY recorded_at DESC, id DESC LIMIT 1`)
    .bind(repo, target ? CREATED_AT : '2026-08-13T12:49:31Z').first<Snapshot>()
  const result = await swr<number>(env, `stars:${repo}`, 60_000,
    last ? { data: last.stars, updated_at: last.recorded_at, source: 'cache' } : null,
    async () => {
      const info = await github<{ stargazers_count: number; private?: boolean }>(env, `repos/${repo}`).catch(() => null)
      if (!info || info.private || !Number.isSafeInteger(info.stargazers_count) || info.stargazers_count < 0) return null
      const now = stamp()
      await recordStars(env, repo, info.stargazers_count, now)
      return { data: info.stargazers_count, updated_at: now, source: 'live' }
    }, options)
  if (result) return { stars: result.data, updated_at: result.updated_at, source: result.source }

  const seed = await readState(env, target ? 'dsh_go_fallback_stars' : 'dsh_tui_fallback_stars')
  return {
    stars: seed ? Number(seed.value) : target ? BASELINE_STARS.target : BASELINE_STARS.side,
    updated_at: seed?.updated_at ?? BASELINE_AT, source: 'fallback',
  }
}

async function cachedJSON<T>(env: Env, key: string, get: () => Promise<T>, options: CacheOptions) {
  const row = await readState(env, key)
  let previous: Reading<T> | null = null
  if (row) {
    try {
      previous = { data: JSON.parse(row.value) as T, updated_at: row.updated_at, source: 'cache' }
    } catch { /* Refill an invalidated cache entry on the next refresh. */ }
  }
  return swr<T>(env, key, 300_000, previous, async () => {
    const data = await get().catch(() => null)
    if (data === null) return null
    const now = stamp()
    await env.DB.prepare(`INSERT INTO app_state(key,value,updated_at) VALUES (?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`)
      .bind(key, JSON.stringify(data), now).run()
    return { data, updated_at: now, source: 'live' }
  }, options)
}

const actions: Record<string, string> = {
  PushEvent: '推送了代码', CreateEvent: '创建了分支或标签', PullRequestEvent: '更新了 PR',
  WatchEvent: '点了 Star', IssuesEvent: '更新了 Issue', IssueCommentEvent: '留下了评论',
  ForkEvent: 'Fork 了仓库', ReleaseEvent: '发布了新版本', PullRequestReviewEvent: '审查了代码',
}

export async function activity(env: Env, options: CacheOptions = {}): Promise<Activity> {
  const result = await cachedJSON(env, `events:${env.TARGET_USER}`, async () => {
    const events = await github<{ type: string; created_at: string; repo: { name: string } }[]>(
      env, `users/${env.TARGET_USER}/events/public?per_page=10`)
    const event = events.find(e => e.repo?.name && Number.isFinite(Date.parse(e.created_at)))
    return event ? { type: event.type, repo: event.repo.name, time: event.created_at } : {}
  }, options)
  const { time, type, repo } = result?.data ?? {}
  const minutes = time ? Math.max(0, Math.floor((Date.now() - Date.parse(time)) / 60_000)) : Infinity
  const hour = time ? (new Date(time).getUTCHours() + 8) % 24 : -1
  let status: Activity['status'] = '疑似摸鱼中'
  if (minutes < 120 && hour >= 0 && hour < 6) status = '深夜修仙'
  else if (minutes < 30 && type === 'PushEvent') status = '刚推完代码'
  else if (minutes < 120 && type && !['WatchEvent', 'ForkEvent'].includes(type)) status = '正在爆肝写代码'
  return {
    status, lastRepo: repo ?? null, lastAction: type ? (actions[type] ?? '有公开动态') : null,
    elapsedText: !time ? '暂无公开动态' : minutes === 0 ? '刚刚' : minutes < 60 ? `${minutes} 分钟前`
      : minutes < 1440 ? `${Math.floor(minutes / 60)} 小时前` : `${Math.floor(minutes / 1440)} 天前`,
    lastEventAt: time ?? null, profileUrl: `https://github.com/${env.TARGET_USER}`,
    avatarUrl: TARGET_AVATAR, source: result?.source ?? 'fallback',
  }
}

async function publicContributors(env: Env, repo: string) {
  try {
    const signal = AbortSignal.timeout(6000)
    // A token may see a pre-launch private project. Never expose its authors.
    if (env.GITHUB_API_TOKEN) {
      const info = await github<{ private: boolean }>(env, `repos/${repo}`, signal)
      if (info.private !== false) return []
    }
    // GitHub links at most 500 author addresses to profiles. Request only
    // non-anonymous contributors, sharing one timeout across all pages.
    const people = new Map<string, Contributor>()
    for (let page = 1; page <= 5; page++) {
      const path = `repos/${repo}/contributors?per_page=100${page === 1 ? '' : '&page=' + page}`
      const response = await githubResponse(env, path, signal)
      const list = await response.json() as Contributor[]
      if (!Array.isArray(list)) throw new Error('Invalid contributor list')
      for (const { login, avatar_url, contributions } of list) {
        if (typeof login !== 'string' || !login || !Number.isSafeInteger(contributions) ||
            !avatar_url?.startsWith('https://avatars.githubusercontent.com/')) continue
        people.set(login.toLowerCase(), {
          login, avatar_url, contributions, html_url: `https://github.com/${encodeURIComponent(login)}`,
        })
      }
      if (!response.headers.get('Link')?.includes('rel="next"')) break
    }
    return [...people.values()]
  } catch (error) {
    // Empty, missing and no-longer-public repositories invalidate old profiles.
    // A timeout or rate limit can still fall back to the last public reading.
    if (error instanceof GitHubStatusError && [204, 404, 410].includes(error.status)) return []
    throw error
  }
}

export async function contributors(env: Env, options: CacheOptions = {}): Promise<Contributors> {
  const repo = env.PROJECT_REPO
  const result = await cachedJSON(env, `contributors:${repo}`, () => publicContributors(env, repo), options)
  const list = result?.data ?? []
  return {
    repo, repoUrl: `https://github.com/${repo}`, live: list.length > 0, contributors: list,
    ...(!list.length && { message: '首个 PR 虚位以待。仓库公开并合入贡献后，贡献者会出现在这里。' }),
  }
}

export async function refreshAll(env: Env) {
  const options = { force: true }
  await Promise.all([
    starCount(env, env.TARGET_REPO, options), starCount(env, env.SIDE_REPO, options),
    activity(env, options), contributors(env, options),
  ])
}

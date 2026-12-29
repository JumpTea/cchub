import { Hono } from 'hono'
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { html } from 'hono/html'
import { TARGET_AVATAR, type User } from '../shared'
import type { ApiContext, ApiEnv, AuthInfo, Env, UserRow } from './types'
import { jsonBody } from './validation'

const SESSION = 'cchub_session'
const STATE = 'cchub_state'
const SESSION_SECONDS = 7 * 24 * 3600
const STATE_SECONDS = 600
const CALLBACK = '/api/auth/github/callback'

export function devMockEnabled(env: Env, url: string) {
  const { hostname } = new URL(url)
  return env.DEV_MOCK_AUTH === 'true' && (hostname === 'localhost' || hostname === '127.0.0.1')
}

function adminLogins(env: Env) {
  return (env.ADMIN_GITHUB_LOGINS ?? '').split(',').map(s => s.trim()).filter(Boolean)
}

export function isAdmin(user: UserRow | null, env: Env) {
  if (!user) return false
  const admins = adminLogins(env)
  // The fallback identity is only issued and accepted on the local mock path.
  if (!admins.length && env.DEV_MOCK_AUTH === 'true' && user.github_id === 'dev-admin-1') {
    return user.login === 'dev-admin'
  }
  return admins.some(login => login.toLowerCase() === user.login.toLowerCase())
}

let localSecret: string | undefined
function signingKey(c: ApiContext) {
  if (c.env.SESSION_SECRET) return c.env.SESSION_SECRET
  if (devMockEnabled(c.env, c.req.url)) return localSecret ??= crypto.randomUUID() + crypto.randomUUID()
  return null
}

function cookieOptions(c: ApiContext, maxAge: number) {
  return { httpOnly: true, sameSite: 'Lax' as const, secure: new URL(c.req.url).protocol === 'https:', path: '/', maxAge }
}

export async function currentUser(c: ApiContext): Promise<User | null> {
  if (!c.req.header('Cookie')) return null
  const key = signingKey(c)
  if (!key) return null
  const value = await getSignedCookie(c, key, SESSION)
  if (!value) return null
  const [id, expires] = value.split(':')
  if (!id || !(Number(expires) > Date.now())) return null
  if (id.startsWith('dev-') && !devMockEnabled(c.env, c.req.url)) return null
  const row = await c.env.DB.prepare('SELECT github_id, login, name, avatar_url FROM users WHERE github_id=?')
    .bind(id).first<UserRow>()
  return row ? { ...row, isAdmin: isAdmin(row, c.env) } : null
}

export async function requireUser(c: ApiContext) {
  const user = await currentUser(c)
  if (!user) throw new HTTPException(401, { message: '请先使用 GitHub 登录' })
  return user
}

async function signIn(c: ApiContext, user: UserRow) {
  const key = signingKey(c)
  if (!key) throw new HTTPException(503, { message: '暂时无法创建登录会话' })
  const now = new Date().toISOString()
  await c.env.DB.prepare(`INSERT INTO users (github_id, login, name, avatar_url, created_at, updated_at)
    VALUES (?,?,?,?,?,?) ON CONFLICT(github_id) DO UPDATE SET login=excluded.login,
    name=excluded.name, avatar_url=excluded.avatar_url, updated_at=excluded.updated_at`)
    .bind(user.github_id, user.login, user.name, user.avatar_url, now, now).run()
  // Hono signs the cookie name + value with HMAC-SHA256. Do not put the
  // provider token, permissions or profile data in a client-held session.
  await setSignedCookie(c, SESSION, `${user.github_id}:${Date.now() + SESSION_SECONDS * 1000}`,
    key, cookieOptions(c, SESSION_SECONDS))
  return { ...user, isAdmin: isAdmin(user, c.env) }
}

function credentials(c: ApiContext) {
  const { GITHUB_OAUTH_CLIENT_ID: client_id, GITHUB_OAUTH_CLIENT_SECRET: client_secret, SESSION_SECRET: key } = c.env
  if (!client_id || !client_secret || !key) return null
  return { client_id, client_secret, key, redirect_uri: new URL(CALLBACK, c.req.url).href }
}

const oauthErrors = {
  400: ['INVALID_STATE', '登录请求已失效或被取消，请回首页重试。'],
  502: ['OAUTH_FAILED', 'GitHub 没有完成授权，请回首页重新登录。'],
  503: ['OAUTH_UNAVAILABLE', 'GitHub 登录还没配置好。你可以先回首页围观，稍后再来投递。'],
} as const

function oauthNotice(c: ApiContext, status: keyof typeof oauthErrors) {
  const [error, message] = oauthErrors[status]
  if (!c.req.header('Accept')?.includes('text/html')) return c.json({ error, message }, status)
  c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
  return c.html(html`<!doctype html><html lang="zh-CN"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>cchub · GitHub 登录</title>
    <style>
      body{margin:0;display:grid;min-height:100dvh;place-items:center;background:#050507;color:#f5f5f7;font:16px/1.7 system-ui,sans-serif}
      main{max-width:24rem;margin:1rem;border:1px solid #ffffff20;border-radius:16px;background:#0d0d10;padding:2rem}
      b{font:900 32px Arial;letter-spacing:-2px}strong{background:#ff9900;border-radius:5px;padding:0 5px 2px 3px;color:black}
      a{color:#ffb830}p{margin:1.6rem 0}
    </style></head><body><main><b>cc<strong>hub</strong></b><p>${message}</p><a href="/">返回首页 →</a></main></body></html>`, status)
}

export const auth = new Hono<ApiEnv>()

auth.get('/me', async c => c.json({
  user: await currentUser(c), devMockEnabled: devMockEnabled(c.env, c.req.url),
} satisfies AuthInfo))

auth.post('/logout', c => {
  deleteCookie(c, SESSION, cookieOptions(c, 0))
  deleteCookie(c, STATE, cookieOptions(c, 0))
  return c.json({ user: null })
})

auth.post('/dev-login', async c => {
  if (!devMockEnabled(c.env, c.req.url)) return c.notFound()
  const { role } = await jsonBody(c.req.raw)
  if (role !== 'admin' && role !== 'user') throw new HTTPException(400, { message: '未知的本地角色' })
  const user = await signIn(c, role === 'admin' ? {
    github_id: 'dev-admin-1', login: adminLogins(c.env)[0] || 'dev-admin',
    name: 'Local Admin', avatar_url: TARGET_AVATAR,
  } : {
    github_id: 'dev-user-1', login: 'dev-guest',
    name: 'Local Contributor', avatar_url: 'https://avatars.githubusercontent.com/u/9919?v=4',
  })
  return c.json({ user, devMockEnabled: true } satisfies AuthInfo)
})

auth.get('/github/login', async c => {
  const config = credentials(c)
  if (!config) return oauthNotice(c, 503)
  const { client_id, redirect_uri, key } = config
  const state = crypto.randomUUID()
  const verifier = crypto.randomUUID() + crypto.randomUUID()
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const url = new URL('https://github.com/login/oauth/authorize')
  url.search = new URLSearchParams({
    client_id, state, redirect_uri, scope: '', code_challenge: challenge, code_challenge_method: 'S256',
  }).toString()
  await setSignedCookie(c, STATE, `${state}:${verifier}:${Date.now() + STATE_SECONDS * 1000}`,
    key, cookieOptions(c, STATE_SECONDS))
  return c.redirect(url.href)
})

auth.get('/github/callback', async c => {
  const config = credentials(c)
  if (!config) return oauthNotice(c, 503)
  const { client_id, client_secret, redirect_uri, key } = config
  const signed = await getSignedCookie(c, key, STATE)
  deleteCookie(c, STATE, cookieOptions(c, 0))
  const [state, verifier, expires] = signed ? signed.split(':') : []
  const code = c.req.query('code')
  if (!state || !verifier || !(Number(expires) > Date.now()) || state !== c.req.query('state') || !code) {
    return oauthNotice(c, 400)
  }
  let profile: UserRow
  try {
    const headers = { Accept: 'application/json', 'User-Agent': 'cchub-worker' }
    const exchange = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(6000),
      body: new URLSearchParams({ client_id, client_secret, redirect_uri, code, code_verifier: verifier }),
    })
    if (!exchange.ok) throw new Error()
    const { access_token } = await exchange.json() as { access_token?: string }
    if (!access_token) throw new Error()
    const response = await fetch('https://api.github.com/user', {
      headers: { ...headers, Authorization: `Bearer ${access_token}` },
      redirect: 'error', signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) throw new Error()
    const { id, login, name, avatar_url } = await response.json() as Record<string, unknown>
    if (!Number.isSafeInteger(id) || typeof login !== 'string' || !login) throw new Error()
    profile = {
      github_id: String(id), login, name: typeof name === 'string' ? name : null,
      avatar_url: typeof avatar_url === 'string' && avatar_url.startsWith('https://avatars.githubusercontent.com/') ? avatar_url : null,
    }
  } catch {
    return oauthNotice(c, 502)
  }
  await signIn(c, profile)
  return c.redirect('/')
})

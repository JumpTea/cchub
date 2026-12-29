import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_SUBMISSIONS, type ImageType, type LikeResult } from '../shared'
import { currentUser, requireUser } from './auth'
import { unlockedAt } from './github'
import type { AdminOverview, ApiEnv, Env, SubmissionList, SubmissionRow } from './types'
import { cleanText, EXTENSIONS, pageBounds, validateImage, validateStyleTag } from './validation'

export const vault = new Hono<ApiEnv>()
const SEALED = {
  error: 'SEALED_UNTIL_100K', message: '还没到 100K 就想偷看小c女装？先去给 dsh-Go 点 Star！',
}
const full = { error: 'LIMIT_REACHED', message: '每人最多保留 3 条有效投稿' }

function privateStorage({ VAULT: r2, VAULT_KV: kv }: Env) {
  if (r2) return {
    put: (key: string, bytes: Uint8Array<ArrayBuffer>, mime: ImageType) =>
      r2.put(key, bytes, { httpMetadata: { contentType: mime } }),
    get: (key: string) => r2.get(key),
    delete: (key: string) => r2.delete(key),
  }
  if (!kv) throw new HTTPException(503, { message: '私有存储未配置' })
  return {
    put(key: string, bytes: Uint8Array<ArrayBuffer>, mime: ImageType) {
      const value = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
      return kv.put(key, value, { metadata: { contentType: mime, size: bytes.byteLength } })
    },
    async get(key: string) {
      const buf = await kv.get(key, 'arrayBuffer')
      return buf === null ? null : { body: buf, size: buf.byteLength }
    },
    delete: (key: string) => kv.delete(key),
  }
}

function activeCount(env: Env, id: string) {
  return env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_github_id=? AND status='active'")
    .bind(id).first<number>('n')
}

vault.get('/submissions', async c => {
  const { limit, offset } = pageBounds(c.req.query('limit'), c.req.query('offset'))
  const [user, opened] = await Promise.all([currentUser(c), unlockedAt(c.env)])
  const preview = !opened && user?.isAdmin === true && c.req.query('preview') === '1'
  const locked = !(opened || preview)
  // Project public columns explicitly in SQL and again in the response. Do
  // not load object keys or file metadata even for the unlocked listing.
  const order = locked ? 's.created_at DESC' : 's.likes_count DESC, s.created_at ASC'
  const counts = locked ? '0 AS likes_count, 0 AS liked' : `s.likes_count, EXISTS(
    SELECT 1 FROM submission_likes l WHERE l.submission_id=s.id AND l.user_github_id=?
  ) AS liked`
  const viewer = user?.github_id ?? ''
  const [page, total, mine] = await Promise.all([
    c.env.DB.prepare(`SELECT s.id,s.codename,s.caption,s.style_tag,s.user_login,
    s.user_avatar,s.created_at,s.user_github_id=? AS mine, ${counts}
    FROM submissions s WHERE s.status='active' ORDER BY ${order}, s.id LIMIT ? OFFSET ?`)
    .bind(...(locked ? [viewer] : [viewer, viewer]), limit, offset)
    .all<Pick<SubmissionRow, 'id' | 'codename' | 'caption' | 'style_tag' | 'user_login' | 'user_avatar' |
      'created_at' | 'likes_count'> & { mine: number; liked: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE status='active'").first<number>('n'),
    user ? activeCount(c.env, viewer) : 0,
  ])
  return c.json({
    unlocked: !!opened, preview, mine: mine ?? 0, total: total ?? 0,
    submissions: page.results.map(row => ({
      id: row.id, codename: row.codename, caption: row.caption, style_tag: row.style_tag,
      user_login: row.user_login, user_avatar: row.user_avatar, created_at: row.created_at, locked,
      image_url: locked ? null : `/api/media/${row.id}${preview ? '?preview=1' : ''}`,
      likes_count: locked ? 0 : row.likes_count, liked_by_me: !locked && !!row.liked,
      can_delete: !!user && (user.isAdmin || (!!row.mine && !opened)),
    })),
  } satisfies SubmissionList)
})

vault.post('/submissions', async c => {
  const user = await requireUser(c)
  if ((await activeCount(c.env, user.github_id) ?? 0) >= MAX_SUBMISSIONS) return c.json(full, 409)
  if (!/^multipart\/form-data;/i.test(c.req.header('content-type') ?? '')) {
    throw new HTTPException(415, { message: '需要表单和图片文件' })
  }
  const form = await c.req.raw.formData().catch(() => null)
  const image = form?.get('image')
  if (!form || !image || typeof image === 'string' || form.getAll('image').length !== 1) {
    throw new HTTPException(400, { message: '请选择一张图片' })
  }
  if (image.size > MAX_IMAGE_BYTES) throw new HTTPException(413, { message: '图片不能超过 8 MB' })
  const codename = cleanText('codename', form.get('codename'))
  const caption = cleanText('caption', form.get('caption'))
  const tag = validateStyleTag(form.get('style_tag'))
  const bytes = new Uint8Array(await image.arrayBuffer())
  const mime = validateImage(bytes, image.type)
  const id = crypto.randomUUID()
  const key = `vault/${crypto.randomUUID()}.${EXTENSIONS[mime]}`
  const storage = privateStorage(c.env)
  await storage.put(key, bytes, mime)

  // The early count saves upload work. This conditional write, serialized by
  // SQLite, is the actual limit even when several requests race for slot 3.
  try {
    const inserted = await c.env.DB.prepare(`INSERT INTO submissions
      (id,user_github_id,user_login,user_avatar,codename,caption,style_tag,r2_key,mime_type,size_bytes,created_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE (
        SELECT COUNT(*) FROM submissions WHERE user_github_id=? AND status='active'
      ) < ? RETURNING id`)
      .bind(id, user.github_id, user.login, user.avatar_url, codename, caption, tag, key, mime,
        bytes.byteLength, new Date().toISOString(), user.github_id, MAX_SUBMISSIONS).first()
    if (inserted) return c.json({ id }, 201)
  } catch (error) {
    await storage.delete(key).catch(() => {})
    throw error
  }
  await storage.delete(key).catch(() => {})
  return c.json(full, 409)
})

vault.delete('/submissions/:id', async c => {
  const user = await requireUser(c)
  if (!user.isAdmin && await unlockedAt(c.env)) {
    throw new HTTPException(403, { message: '开奖后的投稿只能由管理员移除' })
  }
  // Hide first. Missing storage or failed cleanup must never make a moderated image readable.
  const row = await c.env.DB.prepare(`UPDATE submissions SET status='hidden'
    WHERE id=? AND status='active' AND (?=1 OR (user_github_id=? AND
      NOT EXISTS (SELECT 1 FROM app_state WHERE key='unlocked_at'))) RETURNING r2_key`)
    .bind(c.req.param('id'), Number(user.isAdmin), user.github_id).first<{ r2_key: string }>()
  if (!row) throw new HTTPException(403, { message: '无权移除这条投稿，或投稿已移除' })
  await privateStorage(c.env).delete(row.r2_key).catch(() => {})
  return c.json({ ok: true })
})

vault.get('/media/:id', async c => {
  const preview = c.req.query('preview') === '1'
  if (!(await unlockedAt(c.env)) && !(preview && (await currentUser(c))?.isAdmin)) {
    c.header('Cache-Control', 'no-store')
    return c.json(SEALED, 403)
  }
  const row = await c.env.DB.prepare("SELECT r2_key, mime_type FROM submissions WHERE id=? AND status='active'")
    .bind(c.req.param('id')).first<Pick<SubmissionRow, 'r2_key' | 'mime_type'>>()
  if (!row || !IMAGE_TYPES.includes(row.mime_type)) return c.notFound()
  const file = await privateStorage(c.env).get(row.r2_key)
  if (!file) return c.notFound()
  return new Response(file.body as BodyInit, {
    headers: {
      'Content-Type': row.mime_type,
      'Content-Length': String(file.size),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': preview ? 'no-store' : 'private, max-age=300',
    },
  })
})

vault.post('/submissions/:id/like', async c => {
  const user = await requireUser(c)
  if (!(await unlockedAt(c.env))) return c.json(SEALED, 403)
  const id = c.req.param('id')
  const actor = user.github_id
  const db = c.env.DB
  // D1 batch is one transaction. An existing vote is tombstoned and removed
  // inside that transaction. The primary key prevents duplicate votes.
  const [, , , read] = await db.batch<{ likes_count: number; liked: number }>([
    db.prepare(`INSERT INTO submission_likes(submission_id,user_github_id,created_at)
      SELECT id,?,? FROM submissions WHERE id=? AND status='active'
      ON CONFLICT(submission_id,user_github_id) DO UPDATE SET created_at=''`)
      .bind(actor, new Date().toISOString(), id),
    db.prepare("DELETE FROM submission_likes WHERE submission_id=? AND user_github_id=? AND created_at=''")
      .bind(id, actor),
    db.prepare(`UPDATE submissions SET likes_count=(SELECT COUNT(*) FROM submission_likes WHERE submission_id=?)
      WHERE id=? AND status='active'`).bind(id, id),
    db.prepare(`SELECT likes_count, EXISTS(SELECT 1 FROM submission_likes WHERE submission_id=? AND user_github_id=?)
      AS liked FROM submissions WHERE id=? AND status='active'`).bind(id, actor, id),
  ])
  const row = read?.results[0]
  if (!row) return c.notFound()
  return c.json({ likes_count: row.likes_count, liked_by_me: !!row.liked } satisfies LikeResult)
})

vault.get('/admin/overview', async c => {
  if (!(await currentUser(c))?.isAdmin) throw new HTTPException(403, { message: '管理员专属区域' })
  const [list, counts] = await Promise.all([
    c.env.DB.prepare(`SELECT id,codename,caption,style_tag,user_login,user_avatar,created_at,status,likes_count
      FROM submissions ORDER BY created_at DESC`).all<AdminOverview['submissions'][number]>(),
    c.env.DB.prepare(`SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM flags) AS flags`)
      .first<{ users: number; flags: number }>(),
  ])
  const active = list.results.filter(row => row.status === 'active').length
  return c.json({
    submissions: list.results,
    stats: { active, hidden: list.results.length - active, flags: counts?.flags ?? 0, users: counts?.users ?? 0 },
  } satisfies AdminOverview)
})

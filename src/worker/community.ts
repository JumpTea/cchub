import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { Flag, FlagList } from '../shared'
import { currentUser, requireUser } from './auth'
import type { ApiEnv } from './types'
import { clampDelta, cleanText, jsonBody, pageBounds } from './validation'

export const community = new Hono<ApiEnv>()

community.get('/flags', async c => {
  const user = await currentUser(c)
  const { limit, offset } = pageBounds(c.req.query('limit'), c.req.query('offset'))
  const [page, total] = await Promise.all([
    c.env.DB.prepare(`SELECT id,user_login,user_avatar,content,created_at,
      user_github_id=? AS mine FROM flags ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
      .bind(user?.github_id ?? '', limit, offset).all<Omit<Flag, 'can_delete'> & { mine: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM flags').first<number>('n'),
  ])
  return c.json({
    flags: page.results.map(({ mine, ...flag }) => ({ ...flag, can_delete: !!user?.isAdmin || !!mine })),
    total: total ?? 0,
  } satisfies FlagList)
})

community.post('/flags', async c => {
  const user = await requireUser(c)
  const content = cleanText('content', (await jsonBody(c.req.raw)).content)
  const id = crypto.randomUUID()
  await c.env.DB.prepare('INSERT INTO flags(id,user_github_id,user_login,user_avatar,content,created_at) VALUES (?,?,?,?,?,?)')
    .bind(id, user.github_id, user.login, user.avatar_url, content, new Date().toISOString()).run()
  return c.json({ id }, 201)
})

community.delete('/flags/:id', async c => {
  const user = await requireUser(c)
  const deleted = await c.env.DB.prepare('DELETE FROM flags WHERE id=? AND (user_github_id=? OR ?=1) RETURNING id')
    .bind(c.req.param('id'), user.github_id, Number(user.isAdmin)).first()
  if (!deleted) throw new HTTPException(403, { message: '无权拔掉这面 Flag，或它已经倒了' })
  return c.json({ ok: true })
})

for (const [path, name, max] of [['poke', 'avatar_pokes', 25], ['pressure', 'pressure_hits', 15]] as const) {
  community.post(`/interact/${path}`, async c => {
    const delta = clampDelta((await jsonBody(c.req.raw)).delta, max)
    const count = await c.env.DB.prepare('UPDATE counters SET count=count+?,updated_at=? WHERE name=? RETURNING count')
      .bind(delta, new Date().toISOString(), name).first<number>('count')
    if (count === null) throw new Error('Missing counter')
    return c.json({ count })
  })
}

community.get('/v1/secret-dress-leak', c => c.json({
  error: 'IM_A_TEAPOT',
  message: '恭喜破解！你成功解密了小c的……洗衣机使用说明。裙子还在保险柜里，先去给 ccch1mneyyy/dsh-Go 点 Star！',
  ascii: ['     /\\_/\\', '    ( o.o )   418', '     > ^ <   NO PEEK!', '   [ SEALED • 100K ]'].join('\n'),
  star: `https://github.com/${c.env.TARGET_REPO}`,
}, 418))

import { useState, type FormEvent } from 'react'
import { FlagTriangleRight, Send } from 'lucide-react'
import { errorText, post, time, usePage, type Notice } from '../lib'
import type { FlagList, User } from '../shared'
import { Avatar, Pages, Pending, SectionTitle } from './UI'
import { RemoveButton } from './RemoveButton'

export function FlagWall({ user, login, notify }: { user: User | null; login: () => void; notify: Notice }) {
  const [content, setContent] = useState('')
  const [busy, setBusy] = useState(false)
  const { data, failed, refresh, page, pages, setPage } = usePage<FlagList>('/flags', 6, `${user?.github_id}:${user?.isAdmin}`)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!user) return login()
    if (busy) return
    setBusy(true)
    try {
      await post('/flags', { content })
      setContent('')
      notify('白纸黑字，等你兑现！')
      if (page) setPage(0)
      else await refresh()
    } catch (err) { notify(errorText(err), true) } finally { setBusy(false) }
  }
  return <section className="block-section" id="flags">
    <SectionTitle title="立 Flag 签字墙" label="FLAG WALL">
      <span className="small-count mono">{data?.total ?? '—'} FLAGS</span>
    </SectionTitle>
    <div className="panel wall">
      <form className="flag-form" onSubmit={submit}>
        {user ? <Avatar size={38} src={user.avatar_url} name={user.login} /> : <FlagTriangleRight className="flag-icon" />}
        <input value={content} onChange={e => setContent(e.currentTarget.value)} maxLength={140} minLength={2} required={!!user}
          aria-label="我的 Flag" placeholder="如果小c真的穿了，我就…" />
        <span className="mono">{content.length}/140</span>
        <button className="primary" disabled={busy}><Send size={15}/>{busy ? '提交中' : user ? '立个 Flag' : '登录立 Flag'}</button>
      </form>
      {!data ? <Pending failed={failed} retry={refresh} /> : !data.flags.length ?
        <p className="empty-note">还没有人立 Flag，第一面旗子交给你了。</p> :
        <div className="flag-grid">{data.flags.map(flag => <article className="flag" key={flag.id}>
          <div className="post-meta">
            <Avatar size={29} src={flag.user_avatar} name={flag.user_login} />
            <b>{'@' + flag.user_login}</b>
            <time dateTime={flag.created_at}>{time(flag.created_at)}</time>
            {flag.can_delete && <RemoveButton label={flag.content} path={`/flags/${flag.id}`} done={refresh} notify={notify} />}
          </div>
          <p>{flag.content}</p>
        </article>)}</div>}
      <Pages page={page} pages={pages} label="签字墙分页" setPage={next => {
        setPage(next)
        document.getElementById('flags')?.scrollIntoView({ block: 'start' })
      }} />
    </div>
  </section>
}

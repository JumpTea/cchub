import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, CodeXml, LogOut, Orbit, PartyPopper, Shield, Spotlight, UsersRound, Waves } from 'lucide-react'
import { errorText, post, repoUrl, useFeed, type Notice } from '../lib'
import type { AdminOverview, AuthInfo, User } from '../shared'
import type { BackgroundMode } from './DynamicBackground'
import { Avatar, Brand, GitHub, Modal, Pending } from './UI'
import { RemoveButton } from './RemoveButton'

const modes = [
  { id: 'obsidian', label: '流体', name: 'OBSIDIAN FLOW', icon: Waves },
  { id: 'spotlight', label: '聚光', name: 'NOIR SPOTLIGHT', icon: Spotlight },
  { id: 'vortex', label: '漩涡', name: 'GRAVITY VORTEX', icon: Orbit },
] as const

export function Navigation({ mode, changeMode, project, user, login, logout, admin, offline }: {
  mode: BackgroundMode
  changeMode: (mode: BackgroundMode) => void
  project: string
  user: User | null
  login: () => void
  logout: () => void
  admin: () => void
  offline: boolean
}) {
  const [menu, setMenu] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const outside = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) setMenu(false)
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])
  return <header className="site-header" id="top">
    <nav className="wrap navigation" aria-label="主导航">
      <div className="identity">
        <a className="inline-flex" href="#top" aria-label="cchub 首页"><Brand /></a>
        <span className={`live-pill mono ${offline ? 'offline' : ''}`} title={offline ? '无法连接服务器' : '自动追踪已开启，数据来源见进度下方'}>
          <i className="dot" />{offline ? 'OFFLINE' : <>LIVE <span>· TRACKING</span></>}
        </span>
      </div>
      <div className="modes" role="group" aria-label="动态背景">
        {modes.map(({ id, icon: Icon, label, name }) => <button type="button" key={id} title={name} aria-label={label}
          aria-pressed={mode === id} onClick={() => changeMode(id)}>
          <Icon size={16} strokeWidth={1.9} /><span>{label}</span>
        </button>)}
      </div>
      <div className="nav-actions">
        <a className="contributors-link" href="#contributors"><UsersRound size={16} /> 贡献者墙</a>
        <a className="secondary repo-link" href={repoUrl(project)} aria-label="开源仓库" target="_blank" rel="noreferrer">
          <CodeXml size={18} /><span>开源仓库</span><ArrowUpRight size={14} />
        </a>
        {user?.isAdmin && <button className="admin-link mono" onClick={admin} aria-label="ADMIN"><Shield size={15} /><span>ADMIN</span></button>}
        {user ? <div ref={ref} className="relative">
          <button className="account" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label="用户菜单">
            <Avatar name={user.login} src={user.avatar_url} size={34} /><ChevronDown size={14} />
          </button>
          {menu && <div className="account-menu panel">
            <strong>{'@' + user.login}</strong>
            {user.name && <span>{user.name}</span>}
            <button onClick={() => { setMenu(false); logout() }}><LogOut size={15} />退出登录</button>
          </div>}
        </div> : <button className="primary login" onClick={login}><GitHub size={18} /><span>GitHub</span> 登录</button>}
      </div>
    </nav>
  </header>
}

export function AuthModal({ dev, onLogin, close }: { dev: boolean; onLogin: (me: AuthInfo) => void; close: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function local(role: 'admin' | 'user') {
    try {
      setBusy(true)
      onLogin(await post<AuthInfo>('/auth/dev-login', { role }))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return <Modal title="登录 cchub" label="IDENTITY CHECK" close={close} busy={busy} variant="auth-modal">
    <p className="note">用 GitHub 登录，给小c塞女装投稿、去留言墙整活，100K 开奖后还能点赞排榜。</p>
    <a className="primary w-full" href="/api/auth/github/login"><GitHub size={19} />使用 GitHub 登录 <ArrowUpRight size={16}/></a>
    {dev && <div className="dev-login">
      <button className="secondary" disabled={busy} onClick={() => local('user')}>本地测试 · 普通用户</button>
      <button className="secondary" disabled={busy} onClick={() => local('admin')}>本地测试 · 管理员</button>
    </div>}
    {error && <p role="alert" className="error">{error}</p>}
  </Modal>
}

export function AdminDrawer({ close, preview, toggle, onPreviewTuiCelebration, unlocked, changed, notify }: {
  close: () => void
  preview: boolean
  toggle: (value: boolean) => void
  onPreviewTuiCelebration: () => void
  unlocked: boolean
  changed: () => void
  notify: Notice
}) {
  const { data, failed, refresh } = useFeed<AdminOverview>('/admin/overview')
  return <Modal title="管理控制台" label="ADMIN / CCHUB" close={close} variant="drawer">
    <div className="preview-toggle">
      <div><strong>100K 解锁态预览模式</strong><p>{unlocked ? '小c 女装投稿已永久开奖' : '仅自己可见，不会提前开放点赞。'}</p></div>
      <button type="button" role="switch" aria-checked={preview} disabled={unlocked} aria-label="100K 解锁态预览模式"
        onClick={() => toggle(!preview)}><i /></button>
    </div>
    <button className="secondary w-full tui-preview" type="button" onClick={() => { close(); onPreviewTuiCelebration() }}>
      <PartyPopper size={16} />预览 dsh-TUI 破万庆祝
    </button>
    <a href="#vault" className="secondary w-full" onClick={close}>查看女装投稿 <ArrowUpRight size={16} /></a>
    {data ? <>
      <dl className="admin-stats">
        <div><dt>用户</dt><dd>{data.stats.users}</dd></div>
        <div><dt>有效投稿</dt><dd>{data.stats.active}</dd></div>
        <div><dt>已隐藏</dt><dd>{data.stats.hidden}</dd></div>
        <div><dt>留言</dt><dd>{data.stats.flags}</dd></div>
      </dl>
      <h3>投稿管理</h3>
      {data.submissions.map(item => <div key={item.id} className="moderation-item">
        <div>
          <b>{item.codename}</b>
          <p>{item.style_tag} · {'@' + item.user_login}</p>
          <p>{item.caption}</p>
        </div>
        {item.status === 'hidden' ? <span><Check size={13} /> 已隐藏</span> :
          <RemoveButton label={item.codename} path={`/submissions/${item.id}`} notify={notify}
            done={() => { changed(); void refresh() }} />}
      </div>)}
      {!data.submissions.length && <div className="empty-note">目前没有投稿</div>}
    </> : <Pending failed={failed} retry={refresh} />}
  </Modal>
}

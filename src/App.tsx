import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleAlert, Info, X } from 'lucide-react'
import type { AuthInfo, HubStatus } from './shared'
import { errorText, initialStatus, post, useCounter, useFeed } from './lib'
import { Navigation, AdminDrawer, AuthModal } from './components/Navigation'
import { DynamicBackground, type BackgroundMode } from './components/DynamicBackground'
import { EntryGateModal, useEntryGate } from './components/EntryGateModal'
import { Hero } from './components/Hero'
import { Playground } from './components/Playground'
import { BlindBoxVault } from './components/BlindBoxVault'
import { FlagWall } from './components/FlagWall'
import { ContributorsWall } from './components/ContributorsWall'
import { Footer } from './components/Footer'

function initialMode(): BackgroundMode {
  try {
    const saved = localStorage.getItem('cchub-background')
    if (saved === 'spotlight' || saved === 'vortex') return saved
  } catch { /* Storage is optional. */ }
  return 'obsidian'
}

export function App() {
  const gate = useEntryGate()
  const locked = gate.state !== 'passed'
  const [mode, setMode] = useState(initialMode)
  const [popup, setPopup] = useState<'auth' | 'admin' | null>(null)
  const [version, setVersion] = useState(0)
  const [previewAs, setPreviewAs] = useState('')
  const [toast, setToast] = useState<{ text: string; error: boolean }>()
  const timer = useRef<number | undefined>(undefined)
  const auth = useFeed<AuthInfo>('/auth/me', 90_000)
  const hub = useFeed<HubStatus>('/status', 60_000)
  const status = hub.data ?? initialStatus
  const user = auth.data?.user ?? null
  const preview = !!(user?.isAdmin && user.github_id === previewAs && !status.unlocked)

  const notify = useCallback((text: string, error = false) => {
    window.clearTimeout(timer.current)
    setToast({ text, error })
    timer.current = window.setTimeout(() => setToast(undefined), 3600)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const pressure = useCounter('pressure', status.counters.pressure_hits, notify)
  const poke = useCounter('poke', status.counters.avatar_pokes, notify)
  function changed() {
    setVersion(value => value + 1)
    void hub.refresh()
  }
  function login() { setPopup('auth') }
  async function logout() {
    try {
      await post('/auth/logout')
      setPreviewAs('')
      auth.replace({ user: null, devMockEnabled: !!auth.data?.devMockEnabled })
      notify('已退出登录')
    } catch (err) { notify(errorText(err), true) }
  }
  return <>
    <DynamicBackground mode={mode} />
    {locked && <EntryGateModal leaving={gate.state === 'leaving'} enter={gate.enter} />}
    <div aria-hidden={locked || undefined} inert={locked} data-misted={gate.state === 'locked' || undefined}
      className={`site-content transition-[filter,transform,opacity] duration-500 ease-out${locked ? ' pointer-events-none select-none' : ''}`}>
      <Navigation mode={mode} changeMode={value => {
        setMode(value)
        try { localStorage.setItem('cchub-background', value) } catch { /* Private browsing. */ }
      }} project={status.projectRepo} user={user} login={login} logout={logout}
        admin={() => setPopup('admin')} offline={hub.failed} />
      <main className="wrap">
        <Hero status={status} />
        <Playground status={status} poke={poke} pressure={pressure} refresh={hub.refresh} failed={hub.failed} />
        <BlindBoxVault key={user?.github_id ?? 'anonymous'} user={user} login={login} notify={notify} unlocked={status.unlocked}
          preview={preview} remaining={status.forecast.remaining} changed={changed} version={version} />
        <FlagWall user={user} login={login} notify={notify} />
        <ContributorsWall project={status.projectRepo} />
      </main>
      <Footer target={status.targetRepo} hit={pressure.hit} replayGate={gate.replay} />
      {popup === 'auth' && <AuthModal dev={!!auth.data?.devMockEnabled} close={() => setPopup(null)}
        onLogin={me => { auth.replace(me); setPopup(null); notify(`已登录 · ${me.user?.login}`) }} />}
      {popup === 'admin' && user?.isAdmin && <AdminDrawer close={() => setPopup(null)} preview={preview} notify={notify}
        unlocked={status.unlocked} toggle={val => setPreviewAs(val ? user.github_id : '')} changed={changed} />}
      <div aria-live="polite" className="toast-wrap">{toast && <div className={`toast panel ${toast.error ? 'error' : ''}`}>
        {toast.error ? <CircleAlert size={18} /> : <Info size={18} />} {toast.text}
        <button aria-label="关闭提示" className="icon-btn" onClick={() => setToast(undefined)}><X size={15} /></button>
      </div>}</div>
    </div>
  </>
}

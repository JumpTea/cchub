import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleAlert, Info, X } from 'lucide-react'
import type { AuthInfo, HubStatus } from './shared'
import { errorText, initialStatus, post, useCounter, useFeed } from './lib'
import { Navigation, AdminDrawer, AuthModal } from './components/Navigation'
import { DynamicBackground, type BackgroundMode } from './components/DynamicBackground'
import { EntryGateModal, useEntryGate } from './components/EntryGateModal'
import { Hero } from './components/Hero'
import { ScrollCue } from './components/ScrollCue'
import { Playground } from './components/Playground'
import { TuiCelebration } from './components/TuiCelebration'
import { BlindBoxVault } from './components/BlindBoxVault'
import { FlagWall } from './components/FlagWall'
import { ContributorsWall } from './components/ContributorsWall'
import { Footer } from './components/Footer'

const tuiMilestoneKey = 'cchub_tui_10k_celebrated'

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
  const [tui, setTui] = useState<{ preview: boolean; run: number }>()
  const celebrated = useRef(false)
  const [toast, setToast] = useState<{ text: string; error: boolean }>()
  const timer = useRef<number | undefined>(undefined)
  const auth = useFeed<AuthInfo>('/auth/me', 90_000)
  const hub = useFeed<HubStatus>('/status', 60_000)
  const status = hub.data ?? initialStatus
  const { side } = status
  const tuiReached = side.source !== 'fallback' && side.stars >= side.target
  const user = auth.data?.user ?? null
  const preview = !!(user?.isAdmin && user.github_id === previewAs && !status.unlocked)

  const celebrateTui = useCallback((preview: boolean) => {
    setTui(current => ({ preview, run: (current?.run ?? 0) + 1 }))
  }, [])
  const closeTui = useCallback(() => setTui(undefined), [])
  useEffect(() => {
    if (locked || !tuiReached || tui || celebrated.current) return
    celebrated.current = true
    try {
      if (localStorage.getItem(tuiMilestoneKey) === '1') return
      localStorage.setItem(tuiMilestoneKey, '1')
    } catch { /* Keep the once-per-visit guard when storage is unavailable. */ }
    celebrateTui(false)
  }, [locked, tuiReached, tui, celebrateTui])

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
        {!locked && !toast && <ScrollCue />}
        <Playground status={status} poke={poke} pressure={pressure} refresh={hub.refresh} failed={hub.failed}
          onCelebrateTui={() => celebrateTui(false)} />
        <BlindBoxVault key={user?.github_id ?? 'anonymous'} user={user} login={login} notify={notify} unlocked={status.unlocked}
          preview={preview} remaining={status.forecast.remaining} changed={changed} version={version} />
        <FlagWall user={user} login={login} notify={notify} />
        <ContributorsWall project={status.projectRepo} />
      </main>
      <Footer target={status.targetRepo} hit={pressure.hit} replayGate={button => { closeTui(); gate.replay(button) }} />
      {popup === 'auth' && <AuthModal dev={!!auth.data?.devMockEnabled} close={() => setPopup(null)}
        onLogin={me => { auth.replace(me); setPopup(null); notify(`已登录 · ${me.user?.login}`) }} />}
      {popup === 'admin' && user?.isAdmin && <AdminDrawer close={() => setPopup(null)} preview={preview} notify={notify}
        onPreviewTuiCelebration={() => celebrateTui(true)}
        unlocked={status.unlocked} toggle={val => setPreviewAs(val ? user.github_id : '')} changed={changed} />}
      <div aria-live="polite" className="toast-wrap">{toast && <div className={`toast panel ${toast.error ? 'error' : ''}`}>
        {toast.error ? <CircleAlert size={18} /> : <Info size={18} />} {toast.text}
        <button aria-label="关闭提示" className="icon-btn" onClick={() => setToast(undefined)}><X size={15} /></button>
      </div>}</div>
    </div>
    <TuiCelebration key={tui?.run} open={!!tui && !locked} preview={tui?.preview} onClose={closeTui}
      stars={side.stars} target={side.target} sideRepo={status.sideRepo} />
  </>
}

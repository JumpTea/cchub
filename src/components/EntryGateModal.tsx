import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Info, Star } from 'lucide-react'
import { reduced, shockwave } from '../lib'
import { Brand } from './UI'

const storageKey = 'cchub_age_gate_passed'
type GateState = 'locked' | 'leaving' | 'passed'

function initialGate(): GateState {
  try {
    return sessionStorage.getItem(storageKey) === '1' ? 'passed' : 'locked'
  } catch { return 'locked' }
}

export function useEntryGate() {
  const [state, setState] = useState(initialGate)
  const trigger = useRef<HTMLButtonElement | null>(null)

  useLayoutEffect(() => {
    // Keep the page inert for the fade even if CSS animations are disabled.
    if (state === 'leaving') {
      const timer = window.setTimeout(() => setState('passed'), 500)
      return () => window.clearTimeout(timer)
    }
    if (state !== 'passed') return
    trigger.current?.focus({ preventScroll: true })
    trigger.current = null
  }, [state])

  function replay(button: HTMLButtonElement) {
    trigger.current = button
    try { sessionStorage.removeItem(storageKey) } catch { /* Storage is optional. */ }
    setState('locked')
  }
  function enter() {
    try { sessionStorage.setItem(storageKey, '1') } catch { /* Continue for this visit. */ }
    setState(reduced() ? 'passed' : 'leaving')
  }
  return { state, replay, enter }
}

function handleGateKey(event: KeyboardEvent<HTMLDialogElement>) {
  // Repeated Escape requests can fire a non-cancelable native cancel event.
  if (event.key === 'Escape') {
    event.preventDefault()
    return
  }
  if (event.key !== 'Tab') return
  const actions = event.currentTarget.querySelectorAll<HTMLElement>('button, a[href]')
  const first = actions.item(0)
  const last = actions.item(actions.length - 1)
  if (event.target === event.currentTarget || event.target === (event.shiftKey ? first : last)) {
    event.preventDefault()
    const next = event.shiftKey ? last : first
    next.focus()
  }
}

export function EntryGateModal({ leaving, enter }: { leaving: boolean; enter: () => void }) {
  const [underage, setUnderage] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const star = useRef<HTMLAnchorElement>(null)
  const confirmed = useRef(false)
  const title = useId()
  const description = useId()

  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useLayoutEffect(() => { star.current?.focus({ preventScroll: true }) }, [underage])

  function confirm(event: MouseEvent<HTMLButtonElement>) {
    if (confirmed.current) return
    confirmed.current = true
    shockwave(event.currentTarget)
    enter()
  }

  return <dialog ref={dialog} closedby="none" className={`entry-gate${leaving ? ' is-leaving' : ''}`}
    aria-labelledby={title} aria-describedby={description} aria-modal="true"
    onCancel={event => event.preventDefault()} onKeyDown={handleGateKey}>
    <Brand />
    <div className="gate-badge mono" lang="en">
      <span>AGE &amp; MENTAL READINESS VERIFICATION <b>// 18+</b></span>
    </div>
    <div aria-live="polite" aria-atomic="true">
      <h2 id={title} className={underage ? undefined : 'gate-question'}>
        {underage ? <>好孩子！先去攒<em>功德</em></> : <>你满 <em>18</em> 岁了吗？</>}
      </h2>
      <p id={description} className="gate-copy">
        {underage ? <>
          好孩子！请先去给 <strong>ccch1mneyyy/dsh-Go</strong> <span>点个 Star 攒功德，</span>等满 18 岁（或破 100K）再来！
        </> : <>
          本站点包含高浓度开源整活、<strong>ccch1mneyyy/dsh-Go</strong> 100K <span>女装倒计时</span><span>与极客围观内容。</span>
          <span>继续进入即代表您</span><span>已年满 18 岁，</span><span>并自愿见证小c十万星历史性时刻。</span>
        </>}
      </p>
    </div>
    <div className={`gate-actions${underage ? ' gate-star' : ''}`} inert={leaving}>
      {underage ? <>
        <a ref={star} className="primary" href="https://github.com/ccch1mneyyy/dsh-Go" target="_blank" rel="noreferrer">
          <Star size={18} fill="currentColor" aria-hidden="true" />去给 dsh-Go 点个 Star ↗
        </a>
        <button type="button" className="gate-birthday" onClick={confirm}>
          其实我刚过完生日，满 18 了，放我进去
        </button>
      </> : <>
        <button type="button" className="primary" onClick={confirm}>我已满 18 岁 — 进入 cchub</button>
        <button type="button" className="secondary" onClick={() => setUnderage(true)}>我未满 18 岁 — 立刻离开</button>
      </>}
    </div>
    <p className="gate-note"><Info size={14} aria-hidden="true" />本页面为开源社区整活恶搞站点，与任何成人网站无关</p>
  </dialog>
}

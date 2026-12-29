import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, LoaderCircle, RefreshCw, X } from 'lucide-react'

export function Brand() {
  return <span className="brand" aria-label="cchub"><b>cc</b><b>hub</b></span>
}

export function GitHub({ size = 18 }: { size?: number }) {
  return <svg width={size} height={size} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 .3A12 12 0 0 0 8.2 23.7c.6.1.8-.26.8-.58v-2.24c-3.34.73-4.04-1.42-4.04-1.42-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.66-.3-5.46-1.33-5.46-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.25 2.88.12 3.18a4.62 4.62 0 0 1 1.24 3.22c0 4.61-2.81 5.62-5.48 5.92.43.37.82 1.1.82 2.22v3.31c0 .33.22.69.82.58A12 12 0 0 0 12 .3Z" />
  </svg>
}

export function Avatar({ src, name, size = 32, eager = false }: { src?: string | null; name: string; size?: number; eager?: boolean }) {
  const [failed, setFailed] = useState(false)
  return src && !failed ? <img className="avatar" src={src} alt={name} loading={eager ? 'eager' : 'lazy'}
    onError={() => setFailed(true)} width={size} height={size} referrerPolicy="no-referrer" /> :
    <svg role="img" aria-label={name} className="avatar" width={size} height={size} viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="50" fill="#ff9900"/>
      <path d="M17 65Q13 53 22 36L20 17Q32 18 43 28Q50 26 57 28Q70 18 80 17L78 36Q87 53 83 65Q76 85 50 85Q24 85 17 65" fill="#0d0d10"/>
      <path d="M28 48l14 5-14 6m44-11-14 5 14 6M41 66q4 6 9 0 5 6 9 0" fill="none" stroke="#ffb830" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
}

export function SectionTitle({ title, label, children }: { title: string; label: string; children?: ReactNode }) {
  return <div className="section-line">
    <h2><i className="slashes" aria-hidden="true" />{title}</h2>
    <span className="section-label mono">{label}</span>
    <div className="section-rule" />
    {children}
  </div>
}

interface ModalProps {
  title: string
  label?: string
  children: ReactNode
  close: () => void
  variant?: string
  busy?: boolean
}

export function Modal({ title, label, children, close, variant = '', busy }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    const dialog = ref.current!
    const trigger = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  return <dialog ref={ref} aria-labelledby={id} className={`modal ${variant}`}
    onCancel={e => { e.preventDefault(); if (!busy) close() }}
    onClick={e => { if (!busy && e.target === ref.current) close() }}>
    <div className="modal-inner">
      <div className="modal-top">
        <div>{label && <div className="kicker mono">{label}</div>}<h2 id={id}>{title}</h2></div>
        <button className="icon-btn" aria-label="关闭" disabled={busy} onClick={close}><X size={19} /></button>
      </div>
      {children}
    </div>
  </dialog>
}

export function Pending({ failed, retry }: { failed: boolean; retry: () => void }) {
  return <div className="empty-note" role="status">
    {failed ? <button className="secondary" onClick={retry}><RefreshCw size={15} /> 暂时无法读取，点击重试</button> :
      <><LoaderCircle size={18} className="animate-spin" /> 正在同步…</>}
  </div>
}

export function Pages({ page, pages, setPage, label }: {
  page: number; pages: number; setPage: (page: number) => void; label: string
}) {
  if (pages <= 1) return null
  return <nav className="pagination" aria-label={label}>
    <button className="secondary" disabled={!page} onClick={() => setPage(page - 1)}>
      <ChevronLeft size={15} />上一页
    </button>
    <span className="mono">{page + 1} / {pages}</span>
    <button className="secondary" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
      下一页<ChevronRight size={15} />
    </button>
  </nav>
}

import { useEffect, useRef, useState } from 'react'
import { reduced } from '../lib'

export function ScrollCue() {
  const cue = useRef<HTMLButtonElement>(null)
  const [hidden, setHidden] = useState(() => window.scrollY > 100)
  useEffect(() => {
    function update() {
      const pastTop = window.scrollY > 100
      if (pastTop && document.activeElement === cue.current) cue.current?.blur()
      setHidden(pastTop)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  return <button ref={cue} type="button" className={`scroll-cue${hidden ? ' is-hidden' : ''}`}
    aria-label="向下滚动查看更多内容" aria-hidden={hidden} tabIndex={hidden ? -1 : 0}
    onClick={() => document.getElementById('playground')?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' })}>
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 6 7 6 7-6M6 14l7 6 7-6" />
    </svg>
  </button>
}

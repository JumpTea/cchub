import { useEffect, useRef, useState } from 'react'
import { ArrowUp, ArrowUpRight, EyeOff, RotateCcw, Star } from 'lucide-react'
import { reduced, repoUrl } from '../lib'
import { Brand, Modal } from './UI'

let bannerPrinted = false
const lines = ['连接 100K 保密局…', '尝试用 CSS 挪开锁头…', '扫描秘密衣柜 /api/v1/secret-dress-leak', '解密成功，正在打开高清大图…']
type Taunt = { message: string; ascii: string }

function Terminal({ target, close, result }: { target: string; close: () => void; result: Promise<Taunt> }) {
  const [step, setStep] = useState(0)
  const [taunt, setTaunt] = useState<Taunt>()
  useEffect(() => {
    let active = true
    const timers = lines.map((_, i) => window.setTimeout(() => setStep(i + 1), reduced() ? 0 : 510 * i))
    timers.push(window.setTimeout(() => {
      void result.then(data => { if (active) setTaunt(data) })
    }, reduced() ? 0 : 2600))
    return () => {
      active = false
      timers.forEach(t => window.clearTimeout(t))
    }
  }, [result])
  return <Modal title="秘密解密终端" label="CCHUB / RESTRICTED" variant="terminal" close={close}>
    <div className="terminal-screen mono" role="log">
      {lines.slice(0, step).map(text => <div key={text}>&gt; {text}</div>)}
      {taunt ? <><pre>{taunt.ascii}</pre><p>{taunt.message}</p><b>偷看未遂 · 催更施压 +10</b></> : <i>▊</i>}
    </div>
    {taunt && <a className="primary w-full" href={repoUrl(target)} target="_blank" rel="noreferrer">
      <Star size={16} fill="currentColor" />老实去点 Star <ArrowUpRight size={16} />
    </a>}
  </Modal>
}

async function leak(): Promise<Taunt> {
  try {
    const response = await fetch('/api/v1/secret-dress-leak', { signal: AbortSignal.timeout(6000) })
    if (response.status === 418) return await response.json() as Taunt
  } catch { /* Offline even the decoy vault stays shut. */ }
  return { ascii: '( •̀ω•́ )✧', message: '秘密通道被小c焊死了，连网线也拔了。去 GitHub 点 Star 吧！' }
}

export function Footer({ target, hit, replayGate }: {
  target: string
  hit: (delta: number) => void
  replayGate: (button: HTMLButtonElement) => void
}) {
  const [result, setResult] = useState<Promise<Taunt>>()
  const dodged = useRef(false)
  useEffect(() => {
    if (bannerPrinted) return
    bannerPrinted = true
    const style = 'font:900 36px Arial; padding:2px 6px;'
    console.log('%ccc%chub%c  F12 也掀不开保险柜。\n试试 /api/v1/secret-dress-leak ？',
      style + 'color:white;background:black;', style + 'color:black;background:#ff9900;border-radius:5px',
      'color:#ff9900;font:600 13px monospace')
  }, [])
  return <footer className="footer wrap">
    <a href="#top" aria-label="cchub 首页"><Brand /></a>
    <button className="bypass" onPointerEnter={e => {
      if (dodged.current || reduced() || e.pointerType !== 'mouse') return
      dodged.current = true
      e.currentTarget.animate([{ transform: 'translateX(0)' }, { transform: 'translate(-66px,-18px) rotate(-4deg)' },
        { transform: 'translate(-66px,-18px) rotate(-4deg)' }, { transform: 'translateX(0)' }], { duration: 850, easing: 'ease-in-out' })
    }} onClick={() => { setResult(leak()); hit(10) }}>
      <EyeOff size={14} /> Bypass 100K 偷看通道
    </button>
    <button type="button" className="gate-replay" onClick={event => replayGate(event.currentTarget)}>
      <RotateCcw size={14} aria-hidden="true" />重看 18+ 门禁
    </button>
    <a className="up" href="#top">回到顶部 <ArrowUp size={15} /></a>
    {result && <Terminal target={target} result={result} close={() => setResult(undefined)} />}
  </footer>
}

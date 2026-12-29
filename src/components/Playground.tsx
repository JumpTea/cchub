import { useId, useRef, useState, type MouseEvent } from 'react'
import { ArrowUpRight, Flame, Gauge, Radio, RefreshCw, RotateCcw, Star, Zap } from 'lucide-react'
import { number, reduced, repoUrl, shockwave, time, useFeed } from '../lib'
import type { Activity, HubStatus } from '../shared'
import { AvatarArena } from './AvatarArena'
import { PixelWhale } from './PixelWhale'
import { GitHub, SectionTitle } from './UI'

function Radar({ target }: { target: string }) {
  const { data, failed } = useFeed<Activity>('/activity', 120_000)
  const offline = failed || data?.source === 'fallback'
  const owner = target.split('/')[0]
  return <article className="panel lab-card radar-card">
    <h3><Radio />小c 今天摸鱼了吗？</h3>
    <div className="radar-screen" aria-hidden="true">
      <div className="radar-lines" /><i className="sweep" />
      <i /><i /><i /><i />
    </div>
    <div className="radar-info">
      <strong><i className="dot" />{data?.status ?? (failed ? '雷达离线' : '侦测中…')}</strong>
      <div className="event">
        {data?.lastRepo ? <><span>{data.lastAction} · {data.elapsedText}</span>
          <a href={repoUrl(data.lastRepo)} target="_blank" rel="noreferrer">{data.lastRepo}<ArrowUpRight size={14} /></a></>
          : <span>{offline ? '暂时收不到 GitHub 信号' : data?.elapsedText ?? '正在读取公开动态'}</span>}
      </div>
    </div>
    <div className="card-foot">
      <a href={data?.profileUrl ?? `https://github.com/${owner}`} target="_blank" rel="noreferrer">
        <GitHub size={15} />{'@' + owner} <ArrowUpRight size={14} />
      </a>
    </div>
  </article>
}

function Pressure({ count, hit }: { count: number; hit: () => void }) {
  const [charge, setCharge] = useState(0)
  const recoil = useRef<Animation | null>(null)
  const meter = useRef<HTMLDivElement>(null)

  function press(event: MouseEvent<HTMLButtonElement>) {
    hit()
    shockwave(event.currentTarget)
    setCharge(val => Math.min(100, val + 18))
    if (reduced()) return
    recoil.current?.cancel()
    recoil.current = event.currentTarget.animate([
      { transform: 'translateY(4px) scale(.99)' }, { transform: 'translateY(-2px) scale(1.01)' },
      { transform: 'translateY(0)' },
    ], { duration: 250 })
    meter.current?.animate([{ filter: 'brightness(2.5)' }, { filter: 'brightness(1)' }], { duration: 420 })
  }
  return <article className="panel lab-card pressure-card">
    <h3><Gauge />全站催更施压</h3>
    <div className="pressure-display">
      <div><strong>{number(count)}</strong><span>次施压</span></div>
      <Flame size={23} aria-hidden="true" />
    </div>
    <div className="pressure-meter" ref={meter} title="本轮每次催更充能 18%，满格后冷却">
      <div key={charge + '-' + count} style={{ width: `${Math.max(2, charge)}%` }} onAnimationEnd={() => setCharge(0)} />
    </div>
    <button className="hydraulic" onClick={press}><i /><Zap fill="currentColor" size={21} />疯狂催更<i /></button>
  </article>
}

function SideTrack({ status, onCelebrateTui }: Pick<PlaygroundProps, 'status' | 'onCelebrateTui'>) {
  const { side, sideRepo } = status
  const repoId = useId()
  const reached = side.stars >= side.target
  return <article className="panel side-track">
    <div className="side-heading">
      <h3><Star />dsh-TUI 破万冲刺</h3>
      <div className="side-value">
        <div><strong>{number(side.stars)}</strong> / {number(side.target)}</div>
        {reached ? <span>已破万！</span> : <span className="mono">{side.progressPct.toFixed(2)}%</span>}
      </div>
      <div className="side-actions">
        {reached && <button type="button" className="tui-replay" onClick={onCelebrateTui}>
          <RotateCcw size={13} />重放庆祝
        </button>}
        <a id={repoId} href={repoUrl(sideRepo)} target="_blank" rel="noreferrer"
          aria-label={`打开 ${sideRepo} 仓库`} aria-labelledby={`${repoId}-label ${repoId}`}>
          <span id={`${repoId}-label`}>GitHub</span> <ArrowUpRight size={14} />
        </a>
      </div>
    </div>
    <div className="whale-sea" role="progressbar" aria-label={`${sideRepo} 进度`} title={`${sideRepo} · ${time(side.updated_at)}`}
      aria-valuenow={Math.min(side.stars, side.target)} aria-valuemax={side.target}
      aria-valuetext={`${number(side.stars)} / ${number(side.target)} Stars`}>
      <div style={{ width: `${Math.min(side.progressPct, 100)}%` }}><PixelWhale /></div>
    </div>
  </article>
}

interface PlaygroundProps {
  status: HubStatus
  pressure: { count: number; hit: () => void }
  poke: { count: number; hit: () => void }
  refresh: () => Promise<unknown>
  onCelebrateTui: () => void
  failed: boolean
}

export function Playground({ status, poke, pressure, refresh, onCelebrateTui, failed }: PlaygroundProps) {
  const [busy, setBusy] = useState(false)
  const label = failed ? '连接中断' : { fallback: '基准数据', cache: '缓存数据', live: '实时数据' }[status.source]
  return <section className="block-section playground" id="playground">
    <SectionTitle title="互动实验室" label="PLAYGROUND">
      <button className="update" title="刷新 GitHub 数据 · 北京时间" disabled={busy}
        onClick={async () => { setBusy(true); try { await refresh() } finally { setBusy(false) } }}>
        <RefreshCw className={busy ? 'animate-spin' : ''} size={13} />{label}
        <span className="mono">{time(status.updated_at)}</span>
      </button>
    </SectionTitle>
    <div className="lab-grid">
      <AvatarArena count={poke.count} poke={poke.hit} />
      <Radar target={status.targetRepo} />
      <Pressure count={pressure.count} hit={pressure.hit} />
    </div>
    <SideTrack status={status} onCelebrateTui={onCelebrateTui} />
  </section>
}

import { useRef, useState, type MouseEvent } from 'react'
import { ArrowUpRight, ChevronRight, CircleCheck, Flame, Gauge, LockKeyhole, Map, Radio, RefreshCw, Star, Zap } from 'lucide-react'
import { number, reduced, repoUrl, shockwave, time, useFeed } from '../lib'
import type { Activity, HubStatus } from '../shared'
import { AvatarArena } from './AvatarArena'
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

function PixelWhale() {
  return <svg className="whale" width="52" height="34" viewBox="0 0 26 17" shapeRendering="crispEdges" aria-label="像素鲸鱼" role="img">
    <g className="spout" fill="#ffb830">
      <path d="M13 1h2v1h1v1h-2V2h-1zm4 1h1V1h2v1h-1v1h-2zM16 3h1v2h-1z"/>
    </g>
    <g className="whale-tail" fill="#ff9900"><path d="M0 6h3v1h2V5h2v4H6v1H5v1H3V9H1V8H0z"/></g>
    <path fill="#ff9900" d="M4 10h5V8h2V7h2V6h7v1h2v1h1v1h1v5h-2v1h-3v1H9v-1H7v-1H5v-2H4z"/>
    <path fill="#ffe3aa" d="M9 13h4v1h7v-1h4v1h-2v1h-3v1H9v-1H7v-1H6v-1z"/>
    <path fill="#171007" d="M19 9h2v2h-2zM22 12h2v1h-2z" />
    <path fill="#ffd17b" d="M13 7h4v1h-4zM11 8h2v1h-2z" />
    <path fill="#de6800" d="M11 12h4v1h-1v1h-3z"/>
  </svg>
}

function Roadmap({ status }: { status: HubStatus }) {
  const { side, unlocked, sideRepo } = status
  const stages = [
    { title: '100K 女装协议', state: unlocked ? '已达成' : '进行中' },
    { title: '神秘企划', state: unlocked ? '待公布' : '待解锁' },
    { title: '终极协议', state: '机密' },
  ]
  return <div className="below-lab">
    <article className="panel roadmap">
      <h3><Map />整活路线图</h3>
      <ol>{stages.map((item, index) => <li key={item.title}>
        <div><span className="mono">ACT 0{index + 1}</span> <span className="stage-label">
          {index === 0 ? unlocked ? <CircleCheck size={12} /> : <i className="dot" /> : <LockKeyhole size={11} />}{item.state}</span></div>
        <b>{item.title}</b>
        {index !== 2 && <ChevronRight size={16} className="connector" />}
      </li>)}</ol>
    </article>
    <article className="panel side-track">
      <h3><Star />破万彩蛋
        <a href={repoUrl(sideRepo)} target="_blank" rel="noreferrer">{sideRepo.split('/')[1]} <ArrowUpRight size={14}/></a>
      </h3>
      <div className="side-value"><strong>{number(side.stars)}</strong> / {number(side.target)}
        <span>{side.stars >= side.target ? '彩蛋达成！' : `${side.progressPct.toFixed(2)}%`}</span>
      </div>
      <div className="whale-sea" aria-label={`${sideRepo} 进度`} title={`${sideRepo} · ${time(side.updated_at)}`}>
        <div style={{ width: `${Math.min(side.progressPct, 100)}%` }}><PixelWhale /></div>
      </div>
    </article>
  </div>
}

interface PlaygroundProps {
  status: HubStatus
  pressure: { count: number; hit: () => void }
  poke: { count: number; hit: () => void }
  refresh: () => Promise<unknown>
  failed: boolean
}

export function Playground({ status, poke, pressure, refresh, failed }: PlaygroundProps) {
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
    <Roadmap status={status} />
  </section>
}

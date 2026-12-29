import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Activity, ArrowUpRight, Check, Clock3, LockKeyhole, LockKeyholeOpen, Star, Zap } from 'lucide-react'
import type { Estimate, HubStatus, Snapshot } from '../shared'
import { day, number, reduced, repoUrl, time } from '../lib'
import { GitHub } from './UI'

const ticks = [0, 25, 50, 75, 90, 95, 99, 100]
const sparks = Array.from({ length: 38 }, (_, i) => {
  const angle = (i * 137.5 * Math.PI) / 180
  const r = 13 + (i * 97) % 61
  return {
    '--dx': `${Math.cos(angle) * r}px`, '--dy': `${Math.sin(angle) * r * .57}px`,
    '--spin': `${angle}rad`, '--delay': `-${(i * 29) % 83 / 100}s`,
    '--duration': `${.44 + (i * 3) % 40 / 100}s`,
  } as CSSProperties
})

function Odometer({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const previous = useRef<number | null>(null)
  useEffect(() => {
    const el = ref.current!
    const old = previous.current
    previous.current = value
    if (reduced() || old === value) { el.textContent = number(value); return }
    const from = old ?? Math.floor(value * .74)
    const start = performance.now()
    let frame = 0
    function tick(now: number) {
      const p = Math.min(1, (now - start) / 850)
      el.textContent = number(Math.round(from + (value - from) * (1 - (1 - p) ** 4)))
      if (p < 1) frame = requestAnimationFrame(tick)
    }
    tick(start)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <span ref={ref} className="star-count" aria-label={number(value)}>{number(value)}</span>
}

function Reactor({ status }: { status: HubStatus }) {
  const { forecast, threshold, unlocked, breachLevel } = status
  const progress = unlocked ? 100 : Math.min(100, Math.max(0, forecast.progressPct))
  return <div className="reactor" id="reactor" style={{ '--progress': `${progress}%` } as CSSProperties}>
    <div className="reactor-meta">
      {unlocked ? <span className="unlocked"><LockKeyholeOpen size={17} /> 100K 达成！小c 女装投稿已永久开奖</span>
        : <span><LockKeyhole size={16} strokeWidth={2.2} /> 距离解锁还差 <b>{number(forecast.remaining)}</b> 颗 Star</span>}
      <strong>{forecast.progressPct.toFixed(forecast.progressPct > 99.99 && forecast.progressPct < 100 ? 3 : 2)}<small>%</small></strong>
    </div>
    <div className="bar" role="progressbar" aria-label="解锁进度" aria-valuenow={progress} aria-valuemax={100}
      aria-valuetext={`${number(status.stars)} / ${number(threshold)} Stars`}>
      <div className="bar-track">
        <div className="bar-fill"><i /></div>
        {ticks.slice(1, -1).map(tick => <i className="notch" key={tick} style={{ left: tick + '%' }} />)}
        {breachLevel !== 'normal' && !unlocked && <svg viewBox="0 0 80 24" className="crack" fill="none" aria-hidden="true">
          <path stroke="#050507" strokeWidth="1.8" d="M19 0l7 7-5 2 16 7-3 8M25 9l13-2 4-7m-8 16 13-5 6 4 7-7M68 0l-6 2 3 6-8 5 13 11"/>
        </svg>}
      </div>
      <div className="leading-edge" aria-hidden="true">
        {sparks.map((style, i) => <i style={style} key={i} />)}
      </div>
    </div>
    <div className="ticks mono" aria-hidden="true">{ticks.map(tick =>
      <span className={`tick tick-${tick}${progress >= tick ? ' passed' : ''}`} style={{ left: tick + '%' }} key={tick}>
        {tick === 0 ? '0' : `${number(threshold * tick / 100000)}K`}
      </span>)}
    </div>
  </div>
}

function Trajectory({ points, recent }: { points: Snapshot[]; recent: boolean }) {
  const [hover, setHover] = useState<number | null>(null)
  const values = points.map(p => p.stars)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const times = points.map(p => Date.parse(p.recorded_at))
  const start = times[0]!
  const end = times.at(-1)!
  const data = points.map((p, i) => ({
    ...p, x: (times[i]! - start) / Math.max(1, end - start) * 300,
    y: max === min ? 37 : 65 - 56 * (p.stars - min) / (max - min),
  }))
  const line = data.map(p => `${p.x},${p.y}`).join(' ')
  const last = data.at(-1)!
  const active = hover === null ? null : data[hover]

  function inspect(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const x = 300 * (event.clientX - box.left) / box.width
    const nearest = data.reduce((best, item, i) => Math.abs(item.x - x) < Math.abs(data[best]!.x - x) ? i : best, 0)
    setHover(nearest)
  }
  function key(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key === 'Escape') { setHover(null); return }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = (hover ?? data.length - 1) + (event.key === 'ArrowRight' ? 1 : -1)
    setHover(event.key === 'Home' ? 0 : event.key === 'End' ? data.length - 1 : Math.max(0, Math.min(data.length - 1, next)))
  }
  return <div className="trend-plot">
    <h3><Activity size={17} /> Star 增长轨迹 <span className="plot-range mono">{recent ? '24H' : 'ALL'}</span></h3>
    <div className="plot-box">
      <svg viewBox="0 0 300 72" preserveAspectRatio="none" tabIndex={0} role="slider" aria-label="查看 Star 观测点"
        aria-valuemin={1} aria-valuemax={data.length} aria-valuenow={(active ? hover! : data.length - 1) + 1}
        aria-valuetext={`${time((active ?? last).recorded_at)} · ${number((active ?? last).stars)} Stars`}
        onPointerMove={inspect} onPointerDown={inspect} onPointerLeave={() => setHover(null)}
        onKeyDown={key} onFocus={() => setHover(data.length - 1)} onBlur={() => setHover(null)}>
        <defs><linearGradient id="chart-fill" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff9900" stopOpacity=".37" />
          <stop offset="100%" stopColor="#ff9900" stopOpacity="0" />
        </linearGradient></defs>
        <path d="M0 9H300 M0 37H300 M0 65H300" stroke="#ffffff20" strokeDasharray="3 5" />
        <polygon points={`0,72 ${line} 300,72`} fill="url(#chart-fill)" />
        <polyline points={line} fill="none" stroke="var(--orange)" strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {active && <path d={`M${active.x} 0V72`} stroke="var(--amber)" strokeDasharray="3 3" />}
        {data.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={active === p || p === last ? 3.6 : 2}
          fill={active === p ? '#fff' : 'var(--orange)'} />)}
      </svg>
      <i className="end-glow" style={{ top: `${last.y / 72 * 100}%` }} />
      {active && <span role="tooltip" className="plot-tip mono" style={{ left: `${Math.max(23, Math.min(77, active.x / 3))}%` }}>
        {time(active.recorded_at)} <b>★ {number(active.stars)}</b>
      </span>}
    </div>
    <div className="plot-dates mono"><span>{recent ? time(data[0]!.recorded_at).slice(-5) : day(data[0]!.recorded_at).slice(5)}</span>
      <span>{recent ? time(last.recorded_at).slice(-5) : day(last.recorded_at).slice(5)}</span></div>
  </div>
}

function Pace({ estimate, sprint = false }: { estimate: Estimate; sprint?: boolean }) {
  const { starsPerDay: rate, eta, status } = estimate
  const Icon = sprint ? Zap : Clock3
  return <div className={`pace ${sprint ? 'sprint' : 'steady'}`} title={estimate.message}>
    <h3><Icon size={17} />{sprint ? '24H 冲刺速度' : '全周期稳态速度'}</h3>
    {rate === null ? <p className="warming">{status === 'reached' ? '已达成' : '数据预热中'}{status !== 'reached' && <i><b/><b/><b/></i>}</p> :
      <p>{rate > 0 ? '+' : ''}{number(Math.round(rate))}<small> Star / 天</small></p>}
    <div className="pace-eta">{eta ? <>预计 <time dateTime={eta}>{day(eta)}</time> 解锁</>
      : status === 'warming_up' ? '至少需要 5 分钟有效采样' : estimate.message}</div>
  </div>
}

export function Hero({ status }: { status: HubStatus }) {
  const { forecast: f, targetRepo, unlocked, breachLevel } = status
  return <section className={`hero stage-${breachLevel}`} aria-labelledby="main-title">
    <div className="hero-art" aria-hidden="true" />
    <div className="relative">
      <div className="hero-intro">
        <div className="hero-index">
          <span className="act mono">ACT 01</span>
          <i />
          <a href={repoUrl(targetRepo)} target="_blank" rel="noreferrer">
            <GitHub size={16} />{targetRepo}<ArrowUpRight size={14} />
          </a>
        </div>
        <h1 id="main-title">小c 女装解锁协议</h1>
        <div className="total"><Odometer value={status.stars} />
          <span className="goal"><span>/</span> {number(status.threshold)} <small className="mono">STARS</small></span>
        </div>
      </div>
      <Reactor status={status} />
      {unlocked && <a href="#vault" className="celebration"><Check size={20} /> 100K 已破，冲去看小c女装排行榜 <ArrowUpRight size={18} />
        {sparks.map((style, i) => <i key={i} style={{ ...style, left: `${(i * 47) % 100}%` }} />)}
      </a>}
    </div>
    <div className="forecast panel">
      <h2 className="sr-only">Star 增长预测</h2>
      <Pace estimate={f.sprint} sprint />
      <Trajectory points={f.trajectory} recent={f.sprint.starsPerDay !== null} />
      <Pace estimate={f.steady} />
      <div className="forecast-action">
        <a className="primary star-cta" href={repoUrl(targetRepo)} target="_blank" rel="noreferrer">
          <Star size={18} fill="currentColor" /> 给 dsh-Go 点 Star <ArrowUpRight size={17} />
        </a>
        <p>{f.commentary}</p>
      </div>
    </div>
  </section>
}

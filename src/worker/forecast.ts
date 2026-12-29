import { CREATED_AT, type BreachLevel, type Estimate, type Forecast, type Snapshot } from '../shared'

const DAY = 86_400_000
const FIVE_MINUTES = 300_000

export function breachLevel(stars: number, unlocked = false, threshold = 100_000): BreachLevel {
  if (unlocked || stars >= threshold) return 'unlocked'
  const ratio = stars / threshold
  if (ratio >= .99) return 'overdrive'
  if (ratio >= .95) return 'critical'
  if (ratio >= .9) return 'cracking'
  return 'normal'
}

function estimate(perDay: number | null, remaining: number, now: number, hint: string): Estimate {
  const starsPerDay = perDay === null ? null : Math.round(perDay * 100) / 100
  if (!remaining) return { status: 'reached', starsPerDay, eta: null, message: '协议已达成' }
  if (perDay === null) return { status: 'warming_up', starsPerDay, eta: null, message: hint }
  const date = new Date(now + remaining / perDay * DAY)
  if (perDay <= 0 || !Number.isFinite(date.getTime())) {
    return { status: 'stalled', starsPerDay, eta: null, message: '暂未增长，等下一波 Star' }
  }
  return { status: 'tracking', starsPerDay, eta: date.toISOString(), message: '按当前速度估算' }
}

function quip(level: BreachLevel, velocity: number | null) {
  switch (level) {
    case 'unlocked': return '截图为证，星星掉回去也赖不掉了。'
    case 'overdrive': return '最后一公里，小c已经在找拉链了。'
    case 'critical': return '警报！衣柜已开启，退路已封死。'
    case 'cracking': return '封印开裂，裁缝已经在量尺寸了。'
    default:
      if (velocity !== null && velocity <= 0) return '小c松了口气，快去补一颗 Star。'
      if (velocity !== null && velocity >= 2000) return '涨这么快，快递怕是赶不上了。'
      return '每多一颗 Star，小c就离裙子近一步。'
  }
}

export interface ForecastInput {
  stars: number
  snapshots: Snapshot[]
  now: number
  threshold?: number
  unlocked?: boolean
  createdAt?: string
  // Cached readings must not fabricate a fresh observation on every poll.
  observedAt?: string
  baselineOnly?: boolean
}

export function computeForecast({
  stars, snapshots, now, threshold = 100_000, unlocked = false, createdAt = CREATED_AT,
  observedAt = new Date(now).toISOString(), baselineOnly = false,
}: ForecastInput): Forecast {
  const level = breachLevel(baselineOnly && !unlocked ? Math.min(stars, threshold - 1) : stars, unlocked, threshold)
  const remaining = level === 'unlocked' ? 0 : Math.max(0, threshold - stars)
  const created = Date.parse(createdAt)
  const steadyRate = now > created ? stars * DAY / (now - created) : null
  const steady = estimate(steadyRate, remaining, now, '等待仓库创建后的首个观测点')

  const observations = new Map<number, number>()
  for (const point of [...snapshots, { stars, recorded_at: observedAt }]) {
    const time = Date.parse(point.recorded_at)
    if (time > created && time <= now && point.stars >= 0 && Number.isFinite(point.stars)) {
      observations.set(time, point.stars)
    }
  }
  const ordered = [...observations].sort(([a], [b]) => a - b)
  const recent = baselineOnly ? [] : ordered.filter(([time]) => time >= now - DAY)
  const first = recent[0]
  const last = recent.at(-1)
  const sprintRate = first && last && last[0] - first[0] >= FIVE_MINUTES
    ? (last[1] - first[1]) * DAY / (last[0] - first[0]) : null
  const hint = steadyRate === null ? '等待至少 5 分钟的有效观测'
    : `样本预热中，稳态参考 ${Math.round(steadyRate).toLocaleString('en-US')} 星/天`
  const sprint = estimate(sprintRate, remaining, now, hint)

  // Give a new installation a true zero-to-current line. After warm-up,
  // focus the plot on the recent window instead of hiding it behind day zero.
  const chart = recent.length >= 2 && sprintRate !== null
    ? recent : [[created, 0] as const, ...ordered]
  const length = Math.min(chart.length, 24)
  const trajectory = Array.from({ length }, (_, index) => {
    const sample = chart[Math.round(index * (chart.length - 1) / Math.max(1, length - 1))]!
    return { recorded_at: new Date(sample[0]).toISOString(), stars: sample[1] }
  })
  const rounded = Math.round(stars * 10000 / threshold) / 100
  return {
    // Never display 100.00% while the last one to five Stars are still missing.
    progressPct: stars < threshold && rounded === 100 ? stars * 100 / threshold : rounded,
    remaining, breachLevel: level, sprint, steady, trajectory,
    commentary: quip(level, sprintRate ?? steadyRate),
  }
}

import { describe, expect, it } from 'vitest'
import { CREATED_AT } from '../src/shared'
import { breachLevel, computeForecast } from '../src/worker/forecast'

const day = 86_400_000
const now = Date.parse(CREATED_AT) + 80 * day
const point = (stars: number, minutesAgo: number) => ({
  stars, recorded_at: new Date(now - minutesAgo * 60_000).toISOString(),
})

describe('star forecasts', () => {
  it.each([
    [0, 'normal'], [89999, 'normal'], [90000, 'cracking'], [94999, 'cracking'],
    [95000, 'critical'], [98999, 'critical'], [99000, 'overdrive'], [99999, 'overdrive'],
    [100000, 'unlocked'], [108000, 'unlocked'],
  ] as const)('%i stars → %s', (stars, level) => expect(breachLevel(stars)).toBe(level))

  it('computes a steady rate from creation and an honest day-one chart', () => {
    const forecast = computeForecast({ stars: 80000, snapshots: [], now })
    expect(forecast.steady).toMatchObject({ status: 'tracking', starsPerDay: 1000, eta: new Date(now + 20 * day).toISOString() })
    expect(forecast.sprint.status).toBe('warming_up')
    expect(forecast.sprint.message).toContain('1,000')
    expect(forecast.trajectory.map(p => p.stars)).toEqual([0, 80000])
    expect(forecast.remaining).toBe(20000)
    expect(computeForecast({ stars: 84205, snapshots: [], now }).progressPct).toBe(84.21)
  })

  it('orders and deduplicates observations and clips the 24-hour window', () => {
    const forecast = computeForecast({ stars: 85000, now, snapshots: [
      point(84900, 10), point(1000, 1441), point(83900, 720), point(84000, 720), point(0, -1),
    ] })
    expect(forecast.sprint).toMatchObject({ status: 'tracking', starsPerDay: 2000, eta: new Date(now + 7.5 * day).toISOString() })
    expect(forecast.trajectory.map(p => p.stars)).toEqual([84000, 84900, 85000])
  })

  it('requires at least five minutes and never counts a cached poll as a new sample', () => {
    const snapshots = [point(80000, 5)]
    const args = { stars: 80010, now, snapshots }
    expect(computeForecast(args).sprint.starsPerDay).toBe(2880)
    expect(computeForecast({ ...args, observedAt: point(80010, 1).recorded_at }).sprint.status).toBe('warming_up')
    expect(computeForecast({ ...args, baselineOnly: true }).sprint.status).toBe('warming_up')
  })

  it('keeps stalled periods, drops and permanent unlocks meaningful', () => {
    const input = { stars: 99999, snapshots: [point(100000, 30)], now }
    expect(computeForecast(input).sprint).toMatchObject({ status: 'stalled', eta: null })
    expect(computeForecast(input).progressPct).toBe(99.999)
    expect(computeForecast({ ...input, unlocked: true })).toMatchObject({ breachLevel: 'unlocked', remaining: 0 })
    expect(computeForecast({ ...input, stars: 101000 })).toMatchObject({ progressPct: 101, steady: { status: 'reached' } })
    expect(computeForecast({ stars: 0, snapshots: [], now: Date.parse(CREATED_AT) }).steady.eta).toBeNull()
  })

  it('bounds the chart to 24 real readings with both endpoints intact', () => {
    const snapshots = Array.from({ length: 160 }, (_, i) => point(100 + i, 160 - i))
    const { trajectory } = computeForecast({ stars: 260, snapshots, now })
    expect(trajectory).toHaveLength(24)
    expect(trajectory[0]).toEqual(snapshots[0])
    expect(trajectory.at(-1)).toEqual(point(260, 0))
  })
})

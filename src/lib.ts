import { useCallback, useEffect, useRef, useState } from 'react'
import { BASELINE_AT, BASELINE_STARS, type HubStatus } from './shared'
import { computeForecast } from './worker/forecast'

export const repoUrl = (repo: string) => 'https://github.com/' + repo
const numeral = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
export const number = (value: number) => numeral.format(value)
const dateOptions = { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit' } as const
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { ...dateOptions, year: 'numeric' })
const timeFormatter = new Intl.DateTimeFormat('zh-CN', { ...dateOptions, hour: '2-digit', minute: '2-digit', hour12: false })
export const day = (value: string) => dateFormatter.format(new Date(value)).replaceAll('/', '.')
export const time = (value: string) => timeFormatter.format(new Date(value))
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export type Notice = (message: string, error?: boolean) => void

export const initialStatus: HubStatus = {
  stars: BASELINE_STARS.target, threshold: 100000, source: 'fallback', updated_at: BASELINE_AT,
  targetRepo: 'ccch1mneyyy/dsh-Go', sideRepo: 'ccch1mneyyy/dsh-TUI', projectRepo: 'cchub-org/cchub',
  unlocked: false, unlocked_at: null, breachLevel: 'normal',
  forecast: computeForecast({
    stars: BASELINE_STARS.target, snapshots: [], now: Date.now(), observedAt: BASELINE_AT, baselineOnly: true,
  }),
  side: { stars: BASELINE_STARS.side, updated_at: BASELINE_AT, source: 'fallback', progressPct: 99.29, target: 10000 },
  counters: { avatar_pokes: 0, pressure_hits: 0 }, submissionCount: 0,
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}
export const errorText = (error: unknown) => error instanceof ApiError ? error.message : '连接暂时中断，请重试。'

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch('/api' + path, {
    cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(15_000), ...init,
  })
  const data = await response.json() as T & { message?: string }
  if (!response.ok) throw new ApiError(data.message ?? '请求没有完成，请重试。', response.status)
  return data
}

export function post<T = { ok: boolean }>(path: string, data?: unknown) {
  return api<T>(path, {
    method: 'POST',
    ...(data instanceof FormData ? { body: data, signal: AbortSignal.timeout(90_000) } : data !== undefined
      ? { body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } } : {}),
  })
}

// Never render a previous viewer's result while a new identity or preview
// policy is loading. Background refreshes preserve the last good same-key data.
export function useFeed<T>(path: string, interval = 0, identity = '') {
  const key = path + '#' + identity
  const [state, setState] = useState<{ key: string; data?: T; failed?: boolean }>({ key })
  const request = useRef(0)
  const refresh = useCallback(async () => {
    const seq = ++request.current
    try {
      const data = await api<T>(path)
      if (seq === request.current) setState({ key, data })
      return data
    } catch {
      if (seq === request.current) setState(prev => ({ key, data: prev.key === key ? prev.data : undefined, failed: true }))
    }
  }, [path, key])
  const replace = useCallback((data: T) => {
    request.current++
    setState({ key, data })
  }, [key])
  useEffect(() => {
    void refresh()
    const update = () => { if (!document.hidden) void refresh() }
    const poll = interval ? window.setInterval(update, interval) : undefined
    window.addEventListener('online', update)
    if (interval) document.addEventListener('visibilitychange', update)
    return () => {
      request.current++
      window.clearInterval(poll)
      window.removeEventListener('online', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [refresh, interval])
  return { data: state.key === key ? state.data : undefined, failed: !!state.failed && state.key === key, refresh, replace }
}

export function usePage<T extends { total: number }>(path: string, size: number, identity: string) {
  const [page, setPage] = useState(0)
  const delimiter = path.includes('?') ? '&' : '?'
  const feed = useFeed<T>(`${path}${delimiter}limit=${size}&offset=${page * size}`, 60_000, identity)
  const pages = feed.data ? Math.max(1, Math.ceil(feed.data.total / size)) : undefined
  // A deletion or a moderator can remove the last item on the current page.
  useEffect(() => {
    if (pages && page >= pages) setPage(pages - 1)
  }, [pages, page])
  return { ...feed, page, pages: pages ?? 1, setPage }
}

export function useCounter(kind: 'poke' | 'pressure', server: number, notify: Notice) {
  const [count, setCount] = useState(server)
  const pending = useRef(0)
  const running = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const max = kind === 'poke' ? 25 : 15
  useEffect(() => { setCount(value => Math.max(server, value)) }, [server])
  const flush = useCallback(async () => {
    if (running.current) return
    running.current = true
    while (pending.current > 0) {
      const delta = Math.min(max, pending.current)
      pending.current -= delta
      try {
        const result = await api<{ count: number }>('/interact/' + kind, {
          method: 'POST', body: JSON.stringify({ delta }), keepalive: true, headers: { 'Content-Type': 'application/json' },
        })
        const total = result.count + pending.current
        setCount(value => Math.max(value, total))
      } catch {
        setCount(value => Math.max(0, value - delta))
        notify('这次互动没传到服务器，再试一次吧。', true)
      }
    }
    running.current = false
  }, [kind, max, notify])
  useEffect(() => {
    const drain = () => { if (document.hidden) void flush() }
    document.addEventListener('visibilitychange', drain)
    return () => {
      window.clearTimeout(timer.current)
      document.removeEventListener('visibilitychange', drain)
      void flush()
    }
  }, [flush])
  const hit = useCallback((delta = 1) => {
    pending.current += delta
    setCount(value => value + delta)
    window.clearTimeout(timer.current)
    if (pending.current >= max) void flush()
    else timer.current = window.setTimeout(flush, 270)
  }, [flush, max])
  return { count, hit }
}

export function shockwave(element: HTMLElement) {
  const box = element.getBoundingClientRect()
  window.dispatchEvent(new CustomEvent('cchub:wave', { detail: { x: box.left + box.width / 2, y: box.top + box.height / 2 } }))
}

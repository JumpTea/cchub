import { useEffect, useId, useRef, useSyncExternalStore } from 'react'
import { ArrowUpRight, X } from 'lucide-react'
import { number, reduced, repoUrl } from '../lib'
import { PixelWhale } from './PixelWhale'

const duration = 10
const palette = ['#FF9900', '#FFB830', '#FFF2CC', '#FFFFFF'] as const
const tau = 2 * Math.PI

function animate(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  let width = 0, height = 0, frame = 0
  const resize = () => {
    width = canvas.clientWidth
    height = canvas.clientHeight
    const scale = Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.lineCap = 'round'
  }
  resize()

  const bursts = Array.from({ length: 18 }, (_, i) => {
    const upper = i % 3 === 2
    const inset = .09 + Math.random() * .17
    const count = width < 600 ? 40 : 68
    return {
      start: i * .44,
      x: upper ? .3 + Math.random() * .4 : i % 2 ? 1 - inset : inset,
      y: upper ? .13 + Math.random() * .12 : .23 + Math.random() * .37,
      rays: Array.from({ length: count }, (_, j) => {
        const angle = (j + Math.random() * .55) * tau / count
        const speed = .35 + Math.random() * .75
        return {
          dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed,
          life: 1 + Math.random() * .9, size: .8 + Math.random() * 1.5,
          color: palette[j % palette.length]!,
        }
      }),
    }
  })
  const flakes = Array.from({ length: Math.min(140, Math.ceil(width / 12) + 24) }, () => ({
    x: Math.random(), y: Math.random(), phase: Math.random() * tau, speed: .12 + Math.random() * .16,
    size: 2 + Math.random() * 5, spin: 2 + Math.random() * 4,
  }))

  const start = performance.now()
  const draw = (now: number) => {
    const t = Math.max(0, now - start) / 1000
    ctx.clearRect(0, 0, width, height)
    if (t >= duration) return
    const fade = Math.min(1, (duration - t) / 2.5)
    const radius = Math.min(220, width * .26, height * .23)
    for (const burst of bursts) {
      const age = t - burst.start
      if (age < 0 || age > 1.9) continue
      const x = burst.x * width, y = burst.y * height
      if (age < .45) {
        const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * .45)
        glow.addColorStop(0, '#FFF2CC')
        glow.addColorStop(.23, '#FFB83066')
        glow.addColorStop(1, '#FF990000')
        ctx.globalAlpha = (.45 - age) * fade
        ctx.fillStyle = glow
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
      }
      // Sample the same drag and gravity curve twice for frame-rate independent trails.
      const tail = Math.max(0, age - .085)
      const headDistance = radius * (1 - Math.exp(-2.7 * age))
      const tailDistance = radius * (1 - Math.exp(-2.7 * tail))
      for (const ray of burst.rays) {
        if (age >= ray.life) continue
        ctx.globalAlpha = fade * (1 - (age / ray.life) ** 1.5)
        ctx.strokeStyle = ray.color
        ctx.lineWidth = ray.size
        ctx.beginPath()
        ctx.moveTo(x + ray.dx * tailDistance, y + ray.dy * tailDistance + radius * .23 * tail ** 2)
        ctx.lineTo(x + ray.dx * headDistance, y + ray.dy * headDistance + radius * .23 * age ** 2)
        ctx.stroke()
      }
    }
    for (const flake of flakes) {
      const angle = t * flake.spin + flake.phase
      const glint = Math.cos(angle)
      const x = width * flake.x + Math.sin(angle * .45) * 28
      const y = ((flake.y + t * flake.speed) % 1) * (height + 20) - 10
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angle * .6)
      ctx.globalAlpha = Math.min(1, t * 2) * fade * (.45 + .4 * Math.abs(glint))
      ctx.fillStyle = glint > .88 ? palette[2] : glint > 0 ? palette[1] : palette[0]
      ctx.fillRect(-flake.size / 2, -1, flake.size, 3 * glint)
      ctx.restore()
    }
    frame = requestAnimationFrame(draw)
  }
  frame = requestAnimationFrame(draw)
  window.addEventListener('resize', resize)
  return () => {
    cancelAnimationFrame(frame)
    window.removeEventListener('resize', resize)
  }
}

function watchMotion(update: () => void) {
  const query = matchMedia('(prefers-reduced-motion: reduce)')
  query.addEventListener('change', update)
  return () => query.removeEventListener('change', update)
}

function Fireworks() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const still = useSyncExternalStore(watchMotion, reduced)
  useEffect(() => {
    if (!still && canvas.current) return animate(canvas.current)
  }, [still])
  return still ? null : <canvas ref={canvas} aria-hidden="true" />
}

interface TuiCelebrationProps {
  open: boolean
  stars: number
  target: number
  sideRepo: string
  preview?: boolean
  onClose: () => void
}

export function TuiCelebration({ open, stars, target, sideRepo, preview, onClose }: TuiCelebrationProps) {
  const title = useId()
  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(onClose, duration * 1000)
    return () => window.clearTimeout(timer)
  }, [open, onClose])

  if (!open) return null
  return <div className="tui-celebration">
    <Fireworks />
    <section className="tui-banner" aria-labelledby={title}>
      <PixelWhale />
      <div className="tui-copy" role="status">
        <div className="kicker mono" lang="en">{preview ? 'ADMIN PREVIEW · 10,000 STARS' : 'MILESTONE · 10,000 STARS'}</div>
        <h2 id={title}>dsh-TUI 破万达成！</h2>
        <p>{preview && stars < target
          ? `预览效果 · 当前实测 ${number(stars)} / ${number(target)} Stars`
          : `${sideRepo} 已突破 ${number(target)} Stars（当前 ${number(stars)}）`}</p>
      </div>
      <a className="tui-repo" href={repoUrl(sideRepo)} target="_blank" rel="noreferrer">
        GitHub <ArrowUpRight size={14} />
      </a>
      <button type="button" className="icon-btn" aria-label="关闭破万庆祝" onClick={onClose}><X size={18} /></button>
    </section>
  </div>
}

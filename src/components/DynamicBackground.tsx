import { useEffect, useRef } from 'react'

export type BackgroundMode = 'obsidian' | 'spotlight' | 'vortex'
type Wave = { x: number; y: number; start: number }
const tau = Math.PI * 2

function makeDust(count: number) {
  return Array.from({ length: count }, () => ({
    x: Math.random(), y: Math.random(), size: Math.random() ** 3 * 1.6 + 0.35,
    speed: .3 + Math.random() * .7, phase: Math.random() * tau,
  }))
}

function filmGrain(ctx: CanvasRenderingContext2D) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 128
  const grain = tile.getContext('2d')!
  const pixels = grain.createImageData(128, 128)
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 240
    pixels.data[i + 3] = Math.random() * 7
  }
  grain.putImageData(pixels, 0, 0)
  return ctx.createPattern(tile, 'repeat')!
}

// Precompute the transverse falloff once, then sweep the beam in scene space.
function lightCone() {
  const plane = document.createElement('canvas')
  plane.width = 512
  plane.height = 768
  const g = plane.getContext('2d')!
  for (let row = 0; row < plane.height; row++) {
    const r = row / plane.height
    const w = 12 + 244 * r
    const falloff = g.createLinearGradient(256 - w, 0, 256 + w, 0)
    falloff.addColorStop(0, 'rgba(255,239,215,0)')
    falloff.addColorStop(.25, 'rgba(255,239,215,.37)')
    falloff.addColorStop(.48, 'rgba(255,246,230,.95)')
    falloff.addColorStop(.65, 'rgba(255,239,215,.62)')
    falloff.addColorStop(1, 'rgba(255,239,215,0)')
    g.globalAlpha = .27 * (1 - r) ** 2.1
    g.fillStyle = falloff
    g.fillRect(256 - w, row, w * 2, 1)
  }
  return plane
}

export function DynamicBackground({ mode }: { mode: BackgroundMode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')
    if (!ctx) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let width = 0, height = 0, frame = 0, last = -Infinity
    let pointerX = 0, pointerY = 0, x = 0, y = 0
    let waves: Wave[] = []
    const dust = makeDust(mode === 'vortex' ? 540 : mode === 'spotlight' ? 126 : 112)
    const grain = mode === 'spotlight' ? filmGrain(ctx) : null
    const cone = mode === 'spotlight' ? lightCone() : null
    const bar = document.getElementById('reactor')
    function ridges(g: CanvasRenderingContext2D, t: number) {
      // A bank of traveling harmonics forms the ridgelines. Different phase
      // speeds keep the crests from simply translating as one texture.
      for (let i = 0; i < 6; i++) {
        const offset = i / 5
        const phase = i * .41 + t * .16
        const amplitude = Math.min(width * .62, height)
        g.beginPath()
        for (let u = -24; u <= width + 24; u += 12) {
          const r = (u + x * 36) / width
          const crest = height * (.24 + offset * .61) + amplitude * (
            .13 * Math.sin(r * 4.9 + phase) + .06 * Math.sin(r * 7.3 - t * .13 + offset * 2.4))
          const edge = crest + 16 * Math.cos(phase * 2.4 + r * 9) + y * (i + 12)
          g.lineTo(u, edge)
        }
        const light = .5 + Math.sin(phase * 1.2 + x * .32) * .48
        const mat = g.createLinearGradient(0, 0, width, 0)
        mat.addColorStop(0, 'rgba(90,87,88,.18)')
        mat.addColorStop(.25, 'rgba(24,24,28,.03)')
        mat.addColorStop(.67, 'rgba(20,20,24,.1)')
        mat.addColorStop(1, 'rgba(84,81,82,.19)')
        g.strokeStyle = mat
        const thickness = 10 + 55 * offset
        // Taper each specular reflection across the crest, fading into a
        // broad near-black shoulder instead of a solid ribbon.
        for (let j = 1; j <= 7; j++) {
          g.globalAlpha = .055 + .02 * j
          g.lineWidth = thickness * (1 - j / 8) ** 2
          g.stroke()
        }
        g.globalAlpha = .68
        const shine = g.createLinearGradient(width * (light - .23), 0, width * (light + .23), 0)
        shine.addColorStop(0, 'rgba(0,0,0,0)')
        shine.addColorStop(.5, i % 3 === 0 ? 'rgba(255,147,32,.26)' : 'rgba(209,206,200,.11)')
        shine.addColorStop(1, 'rgba(0,0,0,0)')
        g.strokeStyle = shine
        g.lineWidth = .9
        g.stroke()
      }
      g.globalAlpha = 1
    }

    function spotlights(g: CanvasRenderingContext2D, t: number) {
      for (let i = 0; i < 2; i++) {
        g.save()
        g.translate(width * (i ? .89 : .12), -height * .29)
        g.rotate(Math.sin(t * .32 + i * 2) * .42 + x * .1 + (i ? .24 : -.24))
        g.drawImage(cone!, -height * .65, 0, height * 1.30, height * 1.67)
        g.rotate(.18 * Math.sin(t * .24 + i))
        g.globalAlpha = .46
        g.drawImage(cone!, -height * .25, 0, height * .5, height * 1.14)
        g.restore()
      }
      g.save()
      g.translate(-Math.floor(t * 77) % 128, -Math.floor(t * 43) % 128)
      g.fillStyle = grain!
      g.fillRect(0, 0, width + 128, height + 128)
      g.restore()
    }

    function particles(g: CanvasRenderingContext2D, t: number) {
      const vortex = mode === 'vortex'
      const bounds = vortex ? bar?.getBoundingClientRect() : null
      const center = Math.max(85, bounds?.top ?? height * .38)
      for (const p of dust) {
        let px: number, py: number
        if (vortex) {
          const radius = ((p.y - t * p.speed * .014) % 1 + 1) % 1
          const arm = Math.floor(p.phase / tau * 4) * Math.PI / 2
          const theta = arm + .88 * p.speed + .4 * p.x + t * .14 - 1.7 * Math.log(.09 + radius) + x * .28
          px = width * .61 + Math.cos(theta) * radius * width * .87 + 26 * x
          py = center + Math.sin(theta) * radius * height * .78 + 24 * y
          g.globalAlpha = Math.min(1, radius * 6) * (.16 + p.speed * .58)
          if (p.size > 1) {
            g.beginPath()
            g.moveTo(px, py)
            g.lineTo(px + Math.sin(theta) * p.size * 3, py - Math.cos(theta) * p.size * 2)
            g.strokeStyle = 'rgba(255,150,26,.41)'
            g.lineWidth = .85
            g.stroke()
          }
        } else {
          px = p.x * width + Math.sin(p.phase + t * .4) * 14 + x * 9
          py = ((height * p.y - t * 15 * p.speed) % height + height) % height
          g.globalAlpha = (.32 + Math.sin(p.phase + t * 1.5) * .23) * p.speed
        }
        g.fillStyle = p.x > .8 ? '#fff0d5' : '#ff9900'
        g.beginPath()
        g.arc(px, py, p.size, 0, tau)
        g.fill()
      }
      g.globalAlpha = 1
    }

    function render(now: number) {
      if (!motion.matches && !document.hidden) frame = requestAnimationFrame(render)
      if (!ctx || now - last < 1000 / (waves.length ? 55 : 30)) return
      last = now
      const t = motion.matches ? 0 : now / 1000
      x += (pointerX - x) * .075
      y += (pointerY - y) * .075
      ctx.clearRect(0, 0, width, height)
      if (mode === 'obsidian') ridges(ctx, t)
      if (mode === 'spotlight') spotlights(ctx, t)
      particles(ctx, t)
      waves = waves.filter(w => now - w.start < 1250)
      for (const wave of waves) {
        const life = Math.max(0, now - wave.start) / 1250
        const radius = 24 + (1 - (1 - life) ** 2) * Math.max(490, width * .52)
        const gradient = ctx.createRadialGradient(wave.x, wave.y, radius * .68, wave.x, wave.y, radius)
        gradient.addColorStop(0, 'rgba(255,123,0,0)')
        gradient.addColorStop(.91, `rgba(255,126,14,${.23 * (1 - life)})`)
        gradient.addColorStop(1, 'rgba(255,179,41,0)')
        ctx.fillStyle = gradient
        ctx.fillRect(wave.x - radius, wave.y - radius, radius * 2, radius * 2)
      }
    }
    function resize() {
      cancelAnimationFrame(frame)
      width = window.innerWidth
      height = window.innerHeight
      const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4_000_000 / (width * height)))
      el.width = Math.round(width * scale)
      el.height = Math.round(height * scale)
      ctx!.setTransform(scale, 0, 0, scale, 0, 0)
      last = -Infinity
      if (motion.matches) waves = []
      if (!document.hidden) render(performance.now())
    }
    function move(event: PointerEvent) {
      pointerX = event.clientX / width * 2 - 1
      pointerY = event.clientY / height * 2 - 1
    }
    function wave(event: Event) {
      if (motion.matches) return
      waves.push({ ...(event as CustomEvent).detail, start: performance.now() })
      if (waves.length > 5) waves.shift()
    }
    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('cchub:wave', wave)
    motion.addEventListener('change', resize)
    document.addEventListener('visibilitychange', resize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('cchub:wave', wave)
      motion.removeEventListener('change', resize)
      document.removeEventListener('visibilitychange', resize)
    }
  }, [mode])
  return <canvas ref={canvas} aria-hidden="true" className="backdrop-canvas fixed inset-0 pointer-events-none h-full w-full" />
}

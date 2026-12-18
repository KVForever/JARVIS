import { useEffect, useRef } from 'react'
import type { Settings } from '../settings'

// Project a rippled sphere of particles over a pair of travelling waves.
export function Core({ paused, settings }: { paused: boolean; settings: Settings }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { animate, theme, accent } = settings
  useEffect(() => {
    if (paused) return
    const surface = canvas.current!
    const ctx = surface.getContext('2d')!
    const palette = getComputedStyle(surface)
    const primary = palette.getPropertyValue('--accent').trim()
    const secondary = palette.getPropertyValue('--accent-end').trim()
    const light = theme === 'light'
    const classic = !light && accent === 'Cyan'
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const { sin, cos, PI } = Math
    let frame = 0
    let previous = -Infinity

    function paint(time: number) {
      const { clientWidth: width, clientHeight: height } = surface
      const ratio = Math.min(window.devicePixelRatio, 2)
      const scale = height / 300
      if (surface.width !== Math.round(width * ratio) || surface.height !== Math.round(height * ratio)) {
        surface.width = Math.round(width * ratio)
        surface.height = Math.round(height * ratio)
      }
      ctx.setTransform(scale * ratio, 0, 0, scale * ratio, width * ratio / 2, height * ratio / 2)
      const span = width / scale / 2
      ctx.clearRect(-span, -150, span * 2, 300)
      ctx.globalCompositeOperation = light ? 'source-over' : 'lighter'
      const t = animate && !reduced.matches ? time * 0.00032 : 0.5

      for (let i = -200; i <= 200; i++) {
        const u = i / 200
        const x = u * span
        const fade = (1 - Math.abs(u)) ** 1.8 * Math.min(1, Math.abs(x) / 170)
        ctx.fillStyle = classic ? '#2396ff' : secondary
        for (let j = 0; j < 35; j++) {
          const v = j / 34
          const y = (22 + 24 * v) * sin(x / 88 + v * 3 + t) + 16 * cos(x / 62 - v - t) + 28 * v - 10
          ctx.globalAlpha = fade * (0.2 + 0.6 * v)
          ctx.fillRect(x, y, 1.5, 1.4)
        }
      }

      const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 142)
      glow.addColorStop(0, classic ? '#002053' : secondary)
      glow.addColorStop(0.6, classic ? '#004397' : secondary)
      glow.addColorStop(0.73, classic ? '#006ba9' : primary)
      glow.addColorStop(1, '#00000000')
      ctx.globalAlpha = classic ? 0.42 : 0.16
      ctx.fillStyle = glow
      ctx.fillRect(-150, -150, 300, 300)
      for (let row = 0; row < 106; row++) {
        const lat = PI * ((row + 0.5) / 106 - 0.5)
        const count = Math.round(245 * cos(lat))
        const phase = 3 * lat + t
        ctx.fillStyle = classic
          ? (row < 45 ? '#44e8ff' : row < 72 ? '#20beff' : '#2676ff')
          : (row < 60 ? primary : secondary)
        for (let i = 0; i < count; i++) {
          const angle = 2 * PI * i / count + t * 0.65
          const ripple = sin(angle * 3 + phase) * cos(lat) + 0.4 * sin(5 * angle - phase)
          const a = lat + 0.21 * ripple * cos(lat)
          const r = 100 + 6 * ripple + 4 * sin(7 * lat - t + angle * 2)
          const x = r * cos(a) * sin(angle)
          const y = r * sin(a)
          const z = cos(a) * cos(angle)
          ctx.globalAlpha = z < 0 ? 0.15 : 0.44 + 0.48 * (1 - z)
          const size = z < 0 ? 1.15 : 1.7 + 0.4 * ripple
          ctx.fillRect(x * 0.93 + y * 0.36, y * 0.93 - x * 0.36, size, size)
        }
      }
    }

    function update(now: number) {
      if (now - previous >= 50) {
        paint(now)
        previous = now
      }
      if (animate && !reduced.matches) frame = requestAnimationFrame(update)
    }
    const reset = () => {
      cancelAnimationFrame(frame)
      previous = -Infinity
      update(performance.now())
    }
    const observer = new ResizeObserver(reset)
    observer.observe(surface)
    reduced.addEventListener('change', reset)
    return () => {
      observer.disconnect()
      reduced.removeEventListener('change', reset)
      cancelAnimationFrame(frame)
    }
  }, [paused, animate, theme, accent])
  return <canvas ref={canvas} className="core" aria-hidden="true" />
}

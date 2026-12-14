import { useEffect, useRef } from 'react'
import { cn } from '@/utils/cn'

/**
 * Fundo quadriculado (`bg-grid`) com pontos de luz que correm pelas linhas da grade, como dados passando.
 * Recebe as mesmas classes de máscara/opacidade que a grade usava, e aplica nas duas camadas, então as luzes
 * somem exatamente onde a grade some. Para desligar as luzes em um lugar específico, passe `pulses={false}`.
 *
 * - Respeita "reduzir movimento" do aparelho (mostra só a grade).
 * - Só anima enquanto o bloco está visível na tela.
 * - As cores vêm do tema (--color-brand-400 e --color-signal-300), então acompanham temas temporários.
 */
const GRID = 48 // mesmo tamanho de `background-size` do bg-grid (src/index.css)
const DENSITY = 12 / (1366 * 820) // ~12 luzes num topo de página de desktop

type Pulse = {
  x: number
  y: number
  dx: number
  dy: number
  v: number
  tail: number
  blue: boolean
  life: number
  max: number
  hist: [number, number][]
  toNext: number
}

type Props = { className?: string; pulses?: boolean }

export function GridBackground({ className, pulses = true }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const cv = canvasRef.current
    if (!pulses || !cv) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = cv.getContext('2d')
    if (!ctx) return

    const css = getComputedStyle(document.documentElement)
    const rgb = (name: string, fallback: string) => hexToRgb(css.getPropertyValue(name).trim()) ?? fallback
    const blue = rgb('--color-brand-400', '91,140,255')
    const light = rgb('--color-signal-300', '138,240,255')

    let W = 0
    let H = 0
    let DPR = 1
    let count = 0
    let list: Pulse[] = []
    let visible = false
    let raf = 0
    let last = performance.now()

    const spawn = (): Pulse => {
      const cols = Math.floor(W / GRID)
      const rows = Math.floor(H / GRID)
      const p: Pulse = {
        x: Math.floor(Math.random() * (cols + 1)) * GRID + 0.5,
        y: Math.floor(Math.random() * (rows + 1)) * GRID + 0.5,
        dx: 0,
        dy: 0,
        v: 70 + Math.random() * 90,
        tail: 60 + Math.random() * 90,
        blue: Math.random() < 0.55,
        life: 0,
        max: 3 + Math.random() * 4,
        hist: [],
        toNext: GRID,
      }
      const s = Math.random() < 0.5 ? 1 : -1
      if (Math.random() < 0.5) p.dx = s
      else p.dy = s
      p.hist.push([p.x, p.y])
      return p
    }

    const resize = () => {
      DPR = Math.min(window.devicePixelRatio || 1, 2)
      W = cv.clientWidth
      H = cv.clientHeight
      cv.width = Math.round(W * DPR)
      cv.height = Math.round(H * DPR)
      count = Math.max(2, Math.min(16, Math.round(W * H * DENSITY)))
      list = Array.from({ length: count }, () => {
        const p = spawn()
        p.life = Math.random() * p.max * 0.6 // não nascem todas juntas
        return p
      })
    }

    const step = (p: Pulse, dt: number) => {
      let move = p.v * dt
      while (move > 0) {
        const m = Math.min(move, p.toNext)
        p.x += p.dx * m
        p.y += p.dy * m
        p.toNext -= m
        move -= m
        if (p.toNext <= 0) {
          // chegou num cruzamento da grade: às vezes vira 90°
          p.hist.push([p.x, p.y])
          if (Math.random() < 0.3) {
            const s = Math.random() < 0.5 ? 1 : -1
            if (p.dx) {
              p.dx = 0
              p.dy = s
            } else {
              p.dy = 0
              p.dx = s
            }
          }
          p.toNext = GRID
        }
      }
      if (p.hist.length > 8) p.hist.shift()
    }

    const draw = (p: Pulse) => {
      const fade = Math.min(1, p.life / 0.5, (p.max - p.life) / 0.8)
      if (fade <= 0) return
      const col = p.blue ? blue : light
      const pts: [number, number][] = [[p.x, p.y], ...p.hist.slice().reverse()]
      let left = p.tail
      let a = 1
      for (let i = 0; i < pts.length - 1 && left > 0; i++) {
        const [x1, y1] = pts[i]
        const [x0, y0] = pts[i + 1]
        const len = Math.hypot(x1 - x0, y1 - y0)
        if (!len) continue
        const use = Math.min(len, left)
        const k = use / len
        const ex = x1 + (x0 - x1) * k
        const ey = y1 + (y0 - y1) * k
        const a2 = a * (1 - use / left)
        const g = ctx.createLinearGradient(x1, y1, ex, ey)
        g.addColorStop(0, `rgba(${col},${0.85 * a * fade})`)
        g.addColorStop(1, `rgba(${col},${0.85 * a2 * fade})`)
        ctx.strokeStyle = g
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(ex, ey)
        ctx.stroke()
        left -= use
        a = a2
      }
      const h = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 12)
      h.addColorStop(0, `rgba(255,255,255,${0.95 * fade})`)
      h.addColorStop(0.25, `rgba(${col},${0.7 * fade})`)
      h.addColorStop(1, `rgba(${col},0)`)
      ctx.fillStyle = h
      ctx.beginPath()
      ctx.arc(p.x, p.y, 12, 0, Math.PI * 2)
      ctx.fill()
    }

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0)
      ctx.clearRect(0, 0, W, H)
      ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'
      for (let i = 0; i < list.length; i++) {
        const p = list[i]
        p.life += dt
        step(p, dt)
        draw(p)
        if (p.life > p.max) list[i] = spawn()
      }
      ctx.globalCompositeOperation = 'source-over'
      raf = visible ? requestAnimationFrame(frame) : 0
    }

    const start = () => {
      if (raf) return
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }

    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(cv)
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) start()
    })
    io.observe(cv)

    return () => {
      ro.disconnect()
      io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [pulses])

  return (
    <>
      <div className={cn('bg-grid pointer-events-none absolute inset-0', className)} aria-hidden />
      {pulses && (
        <canvas
          ref={canvasRef}
          className={cn('pointer-events-none absolute inset-0 size-full', withoutOpacity(className))}
          aria-hidden
        />
      )}
    </>
  )
}

// As luzes ficam com a mesma máscara da grade, mas sem a opacidade dela, para não ficarem apagadas demais.
function withoutOpacity(className?: string) {
  return className?.replace(/(^|\s)opacity-\d+/g, ' ').trim()
}

function hexToRgb(hex: string): string | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return null
  const n = parseInt(m[1], 16)
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`
}

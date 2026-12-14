import { useEffect, useRef } from 'react'
import { cn } from '@/utils/cn'

/**
 * Mapa-múndi em relevo "esculpido" (montanhas com textura e sombras projetadas), atrás da faixa de destaques.
 * Desenhado em WebGL a partir de public/img/mapa-relevo.webp (vermelho = altura, verde = terra; versão "-p" menor
 * para telas estreitas). As cores formam um degradê de oeste para leste com a paleta do site (ciano → azul da marca →
 * azul profundo). A luz oscila devagar, fazendo as sombras andarem; pontos de "notícia" pulsam em algumas capitais;
 * o mapa fica inclinado em 3D e acompanha o mouse.
 *
 * - "Reduzir movimento": um quadro parado. Fora da tela: não anima. Sem WebGL: não aparece.
 * - Fontes: altitude NASA (domínio público, via three-globe/MIT); contornos Natural Earth (domínio público, via
 *   world-atlas).
 */
export const WORLD_RELIEF_ASPECT = 2048 / 808
const LAT_TOP = 84
const LAT_SPAN = 142

// [longitude, latitude, destaque]
const PLACES: [number, number, number][] = [
  [-47.9, -15.8, 1], // Brasília
  [-38.5, -3.7, 0.8], // Fortaleza
  [-46.6, -23.5, 0.8], // São Paulo
  [-77.0, 38.9, 0.6], // Washington
  [4.35, 50.85, 0.6], // Bruxelas
  [116.4, 39.9, 0.6], // Pequim
  [77.2, 28.6, 0.5], // Nova Délhi
  [36.8, -1.3, 0.5], // Nairóbi
  [139.7, 35.7, 0.5], // Tóquio
]

const VERT = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`

const FRAG = `
precision highp float;
uniform sampler2D uH;
uniform vec2 uRes, uTexel, uMouse;
uniform float uTime, uK;
uniform vec3 cA, cB, cC, cSignal;
uniform vec3 uPlaces[${PLACES.length}];

const float HPX0 = 46.0;     // altura máxima do relevo, em pixels da textura (tela grande)
const float SUN_ALT = 0.5;   // altura do sol (rad)

vec3 tex(vec2 uv){ return texture2D(uH, uv).rgb; }

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  uv.y = 1.0 - uv.y;
  float HPX = HPX0 * uK;      // em telas pequenas o relevo é suavizado para não virar ruído

  vec3 t = tex(uv);
  float h = t.r, land = smoothstep(0.15, 0.6, t.g);

  // normal (y da textura cresce para baixo)
  float hl = tex(uv - vec2(uTexel.x, 0.0)).r, hr = tex(uv + vec2(uTexel.x, 0.0)).r;
  float hu = tex(uv - vec2(0.0, uTexel.y)).r, hd = tex(uv + vec2(0.0, uTexel.y)).r;
  vec3 n = normalize(vec3((hl - hr) * HPX * 0.5, (hu - hd) * HPX * 0.5, 1.0));

  // luz vinda do alto à esquerda, oscilando devagar; o mouse empurra um pouco
  float az = 2.35 + sin(uTime * 0.12) * 0.6 + uMouse.x * 0.4;
  vec2 dir = vec2(cos(az), -sin(az));
  vec3 L = normalize(vec3(dir * cos(SUN_ALT), sin(SUN_ALT) + uMouse.y * 0.08));

  // sombra projetada
  float h0 = h * HPX;
  float tanA = tan(SUN_ALT);
  float occ = 0.0;
  for (int i = 1; i <= 24; i++) {
    float d = float(i) * 2.4;
    float hs = tex(uv + dir * uTexel * d).r * HPX;
    occ = max(occ, clamp((hs - (h0 + d * tanA)) / 3.0, 0.0, 1.0));
  }
  float lit = 1.0 - occ * 0.85;
  float diff = max(dot(n, L), 0.0);

  // degradê de oeste para leste com as cores do site
  float x = uv.x;
  vec3 grad = x < 0.47 ? mix(cA, cB, smoothstep(0.22, 0.47, x)) : mix(cB, cC, smoothstep(0.5, 0.85, x));
  // relevo: fundo das reentrâncias bem escuro, topos claros
  vec3 landCol = grad * (0.18 + 1.05 * diff * lit);
  landCol += vec3(1.0) * pow(diff, 6.0) * lit * 0.18;

  // sombra que o continente projeta no fundo
  float sh = (1.0 - lit) * (1.0 - land);

  vec3 col = landCol;
  float alpha = land;
  col *= land;
  alpha = max(alpha, sh * 0.6);

  // pontos de notícia pulsando
  for (int i = 0; i < ${PLACES.length}; i++) {
    vec3 pl = uPlaces[i];
    vec2 d = (uv - pl.xy) * vec2(uRes.x / uRes.y, 1.0);
    float r = length(d);
    float ph = fract(uTime * 0.45 + float(i) * 0.37);
    float ring = smoothstep(0.006, 0.0, abs(r - ph * 0.05)) * (1.0 - ph);
    float core = smoothstep(0.0055, 0.0015, r);
    float glow = exp(-r * 140.0) * 0.6;
    float k = pl.z;
    col += cSignal * (ring * 0.9 + glow) * k + vec3(1.0) * core * k;
    alpha = max(alpha, clamp((ring * 0.9 + glow + core) * k, 0.0, 1.0));
  }
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}`

type Props = { className?: string }

export function WorldRelief({ className }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const wrap = wrapRef.current
    const cv = canvasRef.current
    if (!wrap || !cv) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const gl = cv.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: false })
    if (!gl) {
      wrap.style.display = 'none'
      return
    }

    const css = getComputedStyle(document.documentElement)
    const rgb = (name: string, fb: [number, number, number]): [number, number, number] => {
      const m = /^#?([0-9a-f]{6})$/i.exec(css.getPropertyValue(name).trim())
      if (!m) return fb
      const n = parseInt(m[1], 16)
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
    }

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader')
      return s
    }
    let prog: WebGLProgram
    try {
      prog = gl.createProgram()!
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT))
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG))
      gl.linkProgram(prog)
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link')
    } catch {
      wrap.style.display = 'none'
      return
    }
    gl.useProgram(prog)

    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

    const U = (n: string) => gl.getUniformLocation(prog, n)
    const uRes = U('uRes')
    const uTime = U('uTime')
    const uMouse = U('uMouse')
    gl.uniform3fv(U('cA'), rgb('--color-signal-400', [0.22, 0.88, 1]))
    gl.uniform3fv(U('cB'), rgb('--color-brand-500', [0.2, 0.4, 1]))
    gl.uniform3fv(U('cC'), rgb('--color-brand-700', [0.11, 0.24, 0.72]))
    gl.uniform3fv(U('cSignal'), rgb('--color-signal-400', [0.22, 0.88, 1]))
    gl.uniform3fv(
      U('uPlaces'),
      new Float32Array(PLACES.flatMap(([lon, lat, k]) => [(lon + 180) / 360, (LAT_TOP - lat) / LAT_SPAN, k])),
    )
    gl.uniform1i(U('uH'), 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

    let raf = 0
    let texW = 2048
    let visible = false
    let ready = false
    let disposed = false
    const t0 = performance.now()
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 }

    const draw = (now: number) => {
      mouse.x += (mouse.tx - mouse.x) * 0.05
      mouse.y += (mouse.ty - mouse.y) * 0.05
      gl.uniform1f(uTime, reduce ? 0 : (now - t0) / 1000)
      gl.uniform2f(uMouse, mouse.x, mouse.y)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      if (!reduce)
        wrap.style.transform = `perspective(1400px) rotateX(${14 - mouse.y * 4}deg) rotateY(${mouse.x * 5}deg)`
    }
    const frame = (now: number) => {
      draw(now)
      raf = visible && !reduce ? requestAnimationFrame(frame) : 0
    }
    const play = () => {
      if (ready && visible && !reduce && !raf) raf = requestAnimationFrame(frame)
    }
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      cv.width = Math.max(1, Math.round(cv.clientWidth * dpr))
      cv.height = Math.max(1, Math.round(cv.clientHeight * dpr))
      gl.viewport(0, 0, cv.width, cv.height)
      gl.uniform2f(uRes, cv.width, cv.height)
      gl.uniform1f(U('uK'), Math.min(1, Math.max(0.3, (cv.width / texW) ** 1.2)))
      if (ready && !raf) draw(performance.now())
    }

    const loadTex = (unit: number, src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image()
        img.decoding = 'async'
        img.onload = () => {
          const tex = gl.createTexture()
          gl.activeTexture(gl.TEXTURE0 + unit)
          gl.bindTexture(gl.TEXTURE_2D, tex)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img)
          resolve(img)
        }
        img.onerror = reject
        img.src = src
      })

    const load = async () => {
      try {
        // telas estreitas recebem a versão menor (fica mais nítida e baixa menos)
        const sfx = cv.clientWidth * Math.min(window.devicePixelRatio || 1, 1.5) < 700 ? '-p' : ''
        const h = await loadTex(0, `/img/mapa-relevo${sfx}.webp`)
        if (disposed) return
        gl.uniform2f(U('uTexel'), 1 / h.width, 1 / h.height)
        texW = h.width
        ready = true
        resize()
        draw(performance.now())
        wrap.style.opacity = '1'
        play()
      } catch {
        wrap.style.display = 'none'
      }
    }

    let loaded = false
    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting
        if (visible && !loaded) {
          loaded = true
          void load()
        }
        play()
      },
      { rootMargin: '300px' },
    )
    io.observe(wrap)
    const ro = new ResizeObserver(resize)
    ro.observe(cv)
    const onMove = (e: PointerEvent) => {
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1
      mouse.ty = (e.clientY / window.innerHeight) * 2 - 1
    }
    if (!reduce) window.addEventListener('pointermove', onMove, { passive: true })

    return () => {
      disposed = true
      io.disconnect()
      ro.disconnect()
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
    }
  }, [])

  return (
    <div
      ref={wrapRef}
      aria-hidden
      className={cn('pointer-events-none opacity-0 transition-opacity duration-1000 will-change-transform', className)}
      style={{ transform: 'perspective(1400px) rotateX(14deg)' }}
    >
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  )
}

import { useEffect, useRef } from 'react'
import { cn } from '@/utils/cn'

/**
 * Mapa-múndi em relevo, no estilo dos mapas "esculpidos": cada país com a sua cor (tirada da bandeira), montanhas
 * com textura e sombras longas projetadas. Desenhado em WebGL a partir de duas imagens:
 *  - public/img/mapa-relevo.webp: vermelho = altura, verde = terra, azul = fronteiras;
 *  - public/img/mapa-paises.webp: a cor de cada país.
 *  (versões "-p" com metade do tamanho para telas estreitas)
 * A animação é o "sol" girando devagar, fazendo as sombras andarem pelo relevo; o mouse também empurra a luz.
 *
 * - O mapa ocupa exatamente o elemento (proporção 2,535 : 1, de 84°N a 58°S).
 * - "Reduzir movimento": um quadro parado. Fora da tela: não anima. Sem WebGL: não aparece.
 *
 * Fontes: altitude NASA (domínio público, via three-globe/MIT); países Natural Earth (domínio público, via
 * world-atlas); cores das bandeiras via country-flag-colors (ISC).
 */
export const WORLD_RELIEF_ASPECT = 2048 / 808

const VERT = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`

const FRAG = `
precision highp float;
uniform sampler2D uH, uC;
uniform vec2 uRes, uTexel, uMouse;
uniform float uTime, uK;
uniform vec3 cSea, cSeaDeep;

const float HPX0 = 48.0;     // altura máxima do relevo, em pixels da textura (tela grande)
const float SUN_ALT = 0.36;  // altura do sol (rad)

vec3 tex(vec2 uv){ return texture2D(uH, uv).rgb; }

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  uv.y = 1.0 - uv.y;

  float HPX = HPX0 * uK;      // em telas pequenas o relevo é suavizado para não virar ruído
  vec3 t = tex(uv);
  float h = t.r, land = t.g;

  // normal (y da textura cresce para baixo)
  float hl = tex(uv - vec2(uTexel.x, 0.0)).r, hr = tex(uv + vec2(uTexel.x, 0.0)).r;
  float hu = tex(uv - vec2(0.0, uTexel.y)).r, hd = tex(uv + vec2(0.0, uTexel.y)).r;
  vec3 n = normalize(vec3((hl - hr) * HPX * 0.5, (hu - hd) * HPX * 0.5, 1.0));

  // o sol gira devagar (de noroeste para sudoeste e volta); o mouse empurra um pouco
  float az = 2.55 + sin(uTime * 0.11) * 0.75 + uMouse.x * 0.45;
  vec2 dir = vec2(cos(az), -sin(az));                 // direção do sol no plano da imagem
  vec3 L = normalize(vec3(dir * cos(SUN_ALT), sin(SUN_ALT) + uMouse.y * 0.08));

  // sombra projetada: anda em direção ao sol procurando relevo mais alto que o raio
  float h0 = h * HPX;
  float tanA = tan(SUN_ALT);
  float occ = 0.0;
  for (int i = 1; i <= 26; i++) {
    float d = float(i) * 2.6;
    float hs = tex(uv + dir * uTexel * d).r * HPX;
    occ = max(occ, clamp((hs - (h0 + d * tanA)) / 3.0, 0.0, 1.0));
  }
  float lit = 1.0 - occ * 0.8;

  float diff = max(dot(n, L), 0.0);
  vec3 base = texture2D(uC, uv).rgb;
  base = mix(vec3(dot(base, vec3(0.3, 0.59, 0.11))), base, 0.85);      // um pouco menos saturado
  vec3 landCol = base * (0.28 + 0.95 * diff * lit);
  landCol = mix(landCol, vec3(1.0), smoothstep(0.45, 0.95, h) * 0.35 * diff); // picos mais claros
  landCol *= 1.0 - t.b * 0.35;                                                  // fronteiras

  // mar: superfície lisa, recebe a sombra dos continentes
  vec3 sea = mix(cSea, cSeaDeep, 1.0 - lit);
  vec3 col = mix(sea, landCol, smoothstep(0.15, 0.6, land));
  gl_FragColor = vec4(col, 1.0);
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
    const gl = cv.getContext('webgl', { antialias: false, alpha: false })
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
    gl.uniform3fv(U('cSea'), rgb('--color-navy-800', [0.07, 0.1, 0.26]))
    gl.uniform3fv(U('cSeaDeep'), rgb('--color-navy-950', [0.03, 0.04, 0.12]))
    gl.uniform1i(U('uH'), 0)
    gl.uniform1i(U('uC'), 1)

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
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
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
        const [h] = await Promise.all([
          loadTex(0, `/img/mapa-relevo${sfx}.webp`),
          loadTex(1, `/img/mapa-paises${sfx}.webp`),
        ])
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
      className={cn('pointer-events-none opacity-0 transition-opacity duration-700', className)}
    >
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  )
}

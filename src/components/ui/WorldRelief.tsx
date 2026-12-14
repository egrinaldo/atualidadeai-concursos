import { useEffect, useRef } from "react";
import { cn } from "@/utils/cn";

/**
 * Mapa-múndi em relevo 3D, desenhado em WebGL a partir de um mapa de altitude (public/img/mapa-relevo.webp:
 * canal vermelho = altura, canal verde = terra). A luz percorre o relevo devagar, pontos de "notícia" pulsam em
 * algumas capitais e o mapa inclina levemente seguindo o mouse.
 *
 * - Cores vindas do tema (--color-navy-*, --color-brand-*, --color-signal-*).
 * - "Reduzir movimento": desenha um quadro parado.
 * - Só carrega a imagem quando chega perto da tela e só anima enquanto está visível.
 * - Sem WebGL: não mostra nada (o resto da página continua igual).
 *
 * Origem do mapa de altitude: NASA (domínio público), via pacote three-globe (MIT). Recorte de 84°N a 58°S.
 */
const TEX_URL = "/img/mapa-relevo.webp";
const TEX_ASPECT = 2048 / 807;
const LAT_TOP = 84;
const LAT_SPAN = 142;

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
];

const VERT = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

const FRAG = `
precision mediump float;
uniform sampler2D uTex;
uniform vec2 uRes, uTexel, uMouse;
uniform float uTime, uAspect;
uniform vec3 cDeep, cLand, cLift, cBrand, cSignal;
uniform vec3 uPlaces[${PLACES.length}];

float H(vec2 uv){ return texture2D(uTex, uv).r; }
float M(vec2 uv){ return texture2D(uTex, uv).g; }

void main(){
  vec2 frag = gl_FragCoord.xy / uRes;
  frag.y = 1.0 - frag.y;
  // encaixa o mapa pela largura, centralizado na vertical
  float boxAspect = uRes.x / uRes.y;
  vec2 uv = vec2(frag.x, (frag.y - 0.5) * uAspect / boxAspect + 0.5);
  if (uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0); return; }

  float h = H(uv);
  float m = M(uv);

  // normal a partir das diferenças de altura
  float dx = H(uv + vec2(uTexel.x, 0.0)) - H(uv - vec2(uTexel.x, 0.0));
  float dy = H(uv + vec2(0.0, uTexel.y)) - H(uv - vec2(0.0, uTexel.y));
  vec3 n = normalize(vec3(-dx * 7.0, dy * 7.0, 1.0));

  // luz que oscila devagar + um pouco do mouse
  float a = 2.35 + sin(uTime * 0.18) * 0.55 + uMouse.x * 0.35;
  vec3 L = normalize(vec3(cos(a), sin(a) + uMouse.y * 0.3, 0.85));
  float diff = clamp(dot(n, L), 0.0, 1.0);
  float spec = pow(clamp(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 18.0);

  // faixa de luz atravessando o mapa
  float sweepX = fract(uTime * 0.035) * 1.6 - 0.3;
  float sweep = exp(-pow((uv.x - sweepX) * 9.0, 2.0));

  vec3 land = mix(cDeep, cLand, diff);
  land = mix(land, cLift, smoothstep(0.55, 0.95, diff) * 0.55);
  land += cBrand * spec * (0.25 + sweep * 0.9);
  land += cBrand * sweep * 0.10 * (0.4 + h);

  // sombra projetada no "mar", do lado oposto à luz
  float sh = M(uv - L.xy * uTexel * 5.0);
  float shadow = sh * (1.0 - m);

  vec3 col = land;
  float alpha = m;
  col = mix(vec3(0.0), col, m);
  alpha = max(alpha, shadow * 0.55);

  // pontos de notícia pulsando
  for (int i = 0; i < ${PLACES.length}; i++) {
    vec3 pl = uPlaces[i];
    vec2 d = (uv - pl.xy) * vec2(uAspect, 1.0);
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
}`;

type Props = { className?: string };

export function WorldRelief({ className }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const cv = canvasRef.current;
    if (!wrap || !cv) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const gl = cv.getContext("webgl", {
      premultipliedAlpha: false,
      alpha: true,
      antialias: false,
    });
    if (!gl) {
      wrap.style.display = "none";
      return;
    }

    let raf = 0;
    let visible = false;
    let ready = false;
    let disposed = false;
    const start = performance.now();
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };

    const css = getComputedStyle(document.documentElement);
    const rgb = (
      name: string,
      fb: [number, number, number],
    ): [number, number, number] => {
      const m = /^#?([0-9a-f]{6})$/i.exec(css.getPropertyValue(name).trim());
      if (!m) return fb;
      const n = parseInt(m[1], 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    };

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(s) || "shader");
      return s;
    };
    let prog: WebGLProgram;
    try {
      prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
        throw new Error("link");
    } catch {
      wrap.style.display = "none";
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const U = (n: string) => gl.getUniformLocation(prog, n);
    const uRes = U("uRes");
    const uTime = U("uTime");
    const uMouse = U("uMouse");
    gl.uniform1f(U("uAspect"), TEX_ASPECT);
    gl.uniform3fv(U("cDeep"), rgb("--color-navy-950", [0.03, 0.04, 0.12]));
    gl.uniform3fv(U("cLand"), rgb("--color-navy-600", [0.15, 0.2, 0.43]));
    gl.uniform3fv(U("cLift"), rgb("--color-brand-300", [0.56, 0.7, 1]));
    gl.uniform3fv(U("cBrand"), rgb("--color-brand-400", [0.36, 0.55, 1]));
    gl.uniform3fv(U("cSignal"), rgb("--color-signal-400", [0.22, 0.88, 1]));
    gl.uniform3fv(
      U("uPlaces"),
      new Float32Array(
        PLACES.flatMap(([lon, lat, k]) => [
          (lon + 180) / 360,
          (LAT_TOP - lat) / LAT_SPAN,
          k,
        ]),
      ),
    );

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      cv.width = Math.max(1, Math.round(cv.clientWidth * dpr));
      cv.height = Math.max(1, Math.round(cv.clientHeight * dpr));
      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform2f(uRes, cv.width, cv.height);
      if (ready && (reduce || !visible)) draw(performance.now());
    };

    const draw = (now: number) => {
      mouse.x += (mouse.tx - mouse.x) * 0.06;
      mouse.y += (mouse.ty - mouse.y) * 0.06;
      gl.uniform1f(uTime, reduce ? 4 : (now - start) / 1000);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!reduce)
        wrap.style.transform = `perspective(1400px) rotateX(${14 - mouse.y * 4}deg) rotateY(${mouse.x * 5}deg)`;
    };

    const frame = (now: number) => {
      draw(now);
      raf = visible && !reduce ? requestAnimationFrame(frame) : 0;
    };
    const play = () => {
      if (ready && visible && !reduce && !raf)
        raf = requestAnimationFrame(frame);
    };

    const load = () => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        if (disposed) return;
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        gl.uniform2f(U("uTexel"), 1 / img.width, 1 / img.height);
        ready = true;
        resize();
        draw(performance.now());
        wrap.style.opacity = "1";
        play();
      };
      img.src = TEX_URL;
    };

    let loaded = false;
    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
        if (visible && !loaded) {
          loaded = true;
          load();
        }
        play();
      },
      { rootMargin: "200px" },
    );
    io.observe(wrap);
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    const onMove = (e: PointerEvent) => {
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
    };
    if (!reduce)
      window.addEventListener("pointermove", onMove, { passive: true });

    return () => {
      disposed = true;
      io.disconnect();
      ro.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      aria-hidden
      className={cn(
        "pointer-events-none opacity-0 transition-opacity duration-1000 will-change-transform",
        className,
      )}
      style={{ transform: "perspective(1400px) rotateX(14deg)" }}
    >
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  );
}

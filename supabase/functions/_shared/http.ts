/** Utilitários HTTP das Edge Functions (CORS e respostas JSON). */

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' }

/** Endereços do site que podem chamar as funções pelo navegador. */
const SITE_ORIGINS = ['https://www.atualidadeaiconcursos.com.br', 'https://atualidadeaiconcursos.com.br']

function originOf(value: string | undefined): string | null {
  try {
    return value ? new URL(value.trim()).origin : null
  } catch {
    return null
  }
}

/**
 * Site oficial + SITE_URL + CORS_ORIGINS (segredo opcional, separado por vírgula, com endereços EXATOS:
 * ex.: http://localhost:5173 para desenvolver contra o projeto real). Sem curingas.
 */
export function allowedOrigins(env: { SITE_URL?: string; CORS_ORIGINS?: string }): Set<string> {
  const extra = [env.SITE_URL, ...(env.CORS_ORIGINS ?? '').split(',')].map(originOf).filter((o): o is string => Boolean(o) && o !== 'null')
  return new Set([...SITE_ORIGINS, ...extra])
}

/** Cabeçalhos de CORS: só devolve Access-Control-Allow-Origin quando a origem está na lista. */
export function corsFor(origin: string | null, allowed: Set<string>, extraHeaders: string[] = []): Record<string, string> {
  const headers: Record<string, string> = { Vary: 'Origin' }
  if (origin && allowed.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Headers'] = ['authorization', 'x-client-info', 'apikey', 'content-type', ...extraHeaders].join(', ')
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
  }
  return headers
}

/**
 * Para funções chamadas pelo navegador: responde ao preflight e aplica o CORS em TODAS as respostas.
 * Funções servidor-a-servidor (webhook, conciliação) usam Deno.serve direto e não recebem CORS.
 */
export function withCors(
  handler: (req: Request) => Response | Promise<Response>,
  extraHeaders: string[] = [],
  env = () => ({ SITE_URL: Deno.env.get('SITE_URL'), CORS_ORIGINS: Deno.env.get('CORS_ORIGINS') }),
) {
  return async (req: Request): Promise<Response> => {
    const cors = corsFor(req.headers.get('origin'), allowedOrigins(env()), extraHeaders)
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
    const res = await handler(req)
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v)
    return res
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS })
}

export function tooManyRequests(): Response {
  return new Response(JSON.stringify({ error: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.' }), {
    status: 429,
    headers: { ...JSON_HEADERS, 'Retry-After': '120' },
  })
}

export function requireEnv(name: string): string {
  const v = Deno.env.get(name)
  if (!v) throw new Error(`Variável de ambiente ausente: ${name}`)
  return v
}

/** Mensagem segura para logs (sem tokens). */
export function errorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  return m.replace(/(APP_USR|TEST)-[\w-]{10,}/g, '[token]').slice(0, 500)
}

/** Provedor (Mercado Pago) pediu para esperar (HTTP 429): responde 503 "tente em instantes" com Retry-After. */
export function providerBusy(retryAfterSeconds = 30): Response {
  return new Response(JSON.stringify({ error: 'O Mercado Pago está recebendo muitos pedidos agora. Tente novamente em alguns segundos.' }), {
    status: 503,
    headers: { ...JSON_HEADERS, 'Retry-After': String(retryAfterSeconds) },
  })
}

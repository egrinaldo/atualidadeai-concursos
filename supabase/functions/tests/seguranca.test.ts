/** CORS por lista de origens e confirmação recente de senha. */
import { recentPasswordLogin, sessionAal, sessionClaims } from '../_shared/db.ts'
import { allowedOrigins, corsFor, json, withCors } from '../_shared/http.ts'

function eq(a: unknown, b: unknown, msg = '') {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`)
}
const SITE = 'https://www.atualidadeaiconcursos.com.br'

Deno.test('CORS: só origens da lista exata', () => {
  const ok = allowedOrigins({ SITE_URL: SITE + '/', CORS_ORIGINS: 'http://localhost:5173, *, lixo' })
  eq(corsFor(SITE, ok)['Access-Control-Allow-Origin'], SITE)
  eq(corsFor('http://localhost:5173', ok)['Access-Control-Allow-Origin'], 'http://localhost:5173')
  for (const o of ['https://evil.example', SITE + '.evil.example', 'http://www.atualidadeaiconcursos.com.br', 'null', '*', null])
    eq(corsFor(o, ok)['Access-Control-Allow-Origin'], undefined, String(o))
  eq(corsFor('https://evil.example', ok).Vary, 'Origin')
})

Deno.test('CORS: withCors cobre preflight, sucesso e erro', async () => {
  const h = withCors(() => json({ error: 'x' }, 401), ['x-tiktok-action'], () => ({ SITE_URL: undefined, CORS_ORIGINS: undefined }))
  const req = (method: string, origin: string) => new Request('https://f.test', { method, headers: { origin } })
  const pre = await h(req('OPTIONS', SITE))
  eq(pre.headers.get('access-control-allow-origin'), SITE)
  eq(pre.headers.get('access-control-allow-headers')?.includes('x-tiktok-action'), true)
  const err = await h(req('POST', SITE))
  eq([err.status, err.headers.get('access-control-allow-origin')], [401, SITE])
  eq((await h(req('POST', 'https://evil.example'))).headers.get('access-control-allow-origin'), null)
  eq(json({}).headers.get('access-control-allow-origin'), null, 'webhook sem CORS')
})

Deno.test('exclusão de conta: exige senha recente', () => {
  const now = 1_800_000_000_000
  const s = now / 1000
  const amr = (method: string, timestamp: number) => ({ amr: [{ method, timestamp }] })
  eq(recentPasswordLogin(amr('password', s - 10), now), true)
  eq(recentPasswordLogin(amr('password', s - 301), now), false)
  eq(recentPasswordLogin(amr('password', s + 3600), now), false)
  eq(recentPasswordLogin(amr('otp', s), now), false)
  eq(recentPasswordLogin({}, now), false)
  eq(recentPasswordLogin(null, now), false)
})

Deno.test('claims da sessão', () => {
  const tok = (p: unknown) => new Request('https://f.test', { headers: { Authorization: `Bearer a.${btoa(JSON.stringify(p)).replace(/=+$/, '')}.c` } })
  eq(sessionAal(tok({ aal: 'aal2' })), 'aal2')
  eq(sessionAal(tok({ aal: 'x' })), null)
  eq(sessionClaims(new Request('https://f.test')), null)
})

/**
 * POST /functions/v1/tiktok   (requer administrador com MFA — aal2)
 *
 * Integração do painel com a conta oficial do TikTok. Não grava tokens no banco.
 *
 * Corpo JSON: { action, ... }
 *   status                         → { configured, redirect_uri, scopes }
 *   auth_url                       → { url } para o login com o TikTok (state assinado, 15 min)
 *   exchange  { code, state }      → { access_token, expires_in, open_id, scope }
 *   profile   { token }            → perfil e números públicos da conta conectada
 *   videos    { token, cursor? }   → vídeos públicos com visualizações e curtidas
 *   publish_status { token, publish_id } → situação do rascunho enviado
 * Envio de rascunho: corpo = o arquivo de vídeo, cabeçalhos
 *   x-tiktok-action: upload  e  x-tiktok-token: <token de acesso>
 *   → { publish_id }  (o vídeo vai para a caixa de entrada do app; publicação é manual)
 *
 * Segredos: TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET; opcional TIKTOK_REDIRECT_URI.
 */
import { adminClient, rateLimited, sessionAal, userFromRequest } from '../_shared/db.ts'
import {
  API,
  apiError,
  authorizeUrl,
  checkState,
  checkVideo,
  contentRange,
  isAccessToken,
  makeState,
  mapProfile,
  mapVideos,
  SCOPES,
  scrub,
  tokenRequestBody,
  uploadInitBody,
  USER_FIELDS,
  VIDEO_FIELDS,
} from './lib.ts'

const cors: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-tiktok-action, x-tiktok-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } })
}

const DEFAULT_REDIRECT = 'https://www.atualidadeaiconcursos.com.br/tiktok'

function config() {
  const key = Deno.env.get('TIKTOK_CLIENT_KEY') ?? ''
  const secret = Deno.env.get('TIKTOK_CLIENT_SECRET') ?? ''
  const redirect = Deno.env.get('TIKTOK_REDIRECT_URI') || DEFAULT_REDIRECT
  return { key, secret, redirect, ok: Boolean(key && secret) }
}

class TikTokError extends Error {}

async function tiktok(path: string, init: RequestInit & { token?: string } = {}): Promise<Record<string, unknown>> {
  const headers = new Headers(init.headers)
  if (init.token) headers.set('Authorization', `Bearer ${init.token}`)
  const res = await fetch(API + path, { ...init, headers, signal: AbortSignal.timeout(30_000) })
  const text = await res.text()
  let body: Record<string, unknown> = {}
  try {
    body = JSON.parse(text)
  } catch {
    throw new TikTokError(`resposta inesperada (${res.status})`)
  }
  const err = apiError(body) ?? (body.error && typeof body.error === 'string' ? `${body.error}: ${body.error_description ?? ''}` : null)
  if (!res.ok || err) {
    if (res.status === 401 || /access_token_invalid|token.*expired/i.test(err ?? '')) throw new TikTokError('reconnect')
    throw new TikTokError(err ?? `HTTP ${res.status}`)
  }
  return body
}

function failure(e: unknown, action: string): Response {
  const msg = scrub(e instanceof Error ? e.message : String(e))
  console.error('[tiktok]', action, msg)
  if (msg === 'reconnect') return json({ error: 'A conexão com o TikTok expirou. Clique em "Conectar TikTok" de novo.', code: 'reconnect' }, 401)
  if (e instanceof TikTokError) return json({ error: `O TikTok recusou o pedido (${msg}).` }, 502)
  return json({ error: 'Não foi possível falar com o TikTok agora. Tente novamente.' }, 502)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const db = adminClient()
  const user = await userFromRequest(req, db)
  if (!user) return json({ error: 'Faça login.' }, 401)
  const { data: isAdmin } = await db.from('admins').select('user_id').eq('user_id', user.id).maybeSingle()
  if (!isAdmin) return json({ error: 'Acesso restrito a administradores.' }, 403)
  if (sessionAal(req) !== 'aal2') return json({ error: 'Confirme o código de verificação (MFA) para acessar o painel.', code: 'mfa_required' }, 403)
  if (await rateLimited(db, `tiktok:${user.id}`, 60, 60)) return json({ error: 'Muitas tentativas. Aguarde um minuto.' }, 429)

  const cfg = config()

  // Envio de rascunho: corpo binário
  if (req.headers.get('x-tiktok-action') === 'upload') {
    if (!cfg.ok) return json({ error: 'Integração com o TikTok não configurada.' }, 503)
    const token = req.headers.get('x-tiktok-token')
    if (!isAccessToken(token)) return json({ error: 'Conecte o TikTok primeiro.', code: 'reconnect' }, 401)
    const video = new Uint8Array(await req.arrayBuffer())
    const invalid = checkVideo(video.byteLength, req.headers.get('content-type'))
    if (invalid) return json({ error: invalid }, 400)
    try {
      const init = await tiktok('post/publish/inbox/video/init/', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify(uploadInitBody(video.byteLength)),
      })
      const data = init.data as { publish_id?: string; upload_url?: string }
      if (!data?.publish_id || !data.upload_url) throw new TikTokError('o TikTok não devolveu o endereço de envio')
      const put = await fetch(data.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(video.byteLength), 'Content-Range': contentRange(video.byteLength) },
        body: video,
        signal: AbortSignal.timeout(120_000),
      })
      if (!put.ok) throw new TikTokError(`falha no envio do arquivo (HTTP ${put.status})`)
      return json({ publish_id: data.publish_id })
    } catch (e) {
      return failure(e, 'upload')
    }
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const action = String(body.action ?? '')

  if (action === 'status') return json({ configured: cfg.ok, redirect_uri: cfg.redirect, scopes: SCOPES })
  if (!cfg.ok) return json({ error: 'Integração com o TikTok não configurada (faltam os segredos do app).' }, 503)

  try {
    switch (action) {
      case 'auth_url': {
        const state = await makeState(cfg.secret, user.id)
        return json({ url: authorizeUrl(cfg.key, cfg.redirect, state), state })
      }
      case 'exchange': {
        const code = String(body.code ?? '')
        const state = String(body.state ?? '')
        if (!code || code.length > 1024) return json({ error: 'Código de autorização inválido.' }, 400)
        if (!(await checkState(cfg.secret, state, user.id))) return json({ error: 'O pedido de conexão expirou. Tente conectar de novo.' }, 400)
        const res = await fetch(API + 'oauth/token/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: tokenRequestBody(cfg.key, cfg.secret, code, cfg.redirect),
          signal: AbortSignal.timeout(30_000),
        })
        const t = (await res.json().catch(() => ({}))) as Record<string, unknown>
        if (!res.ok || !t.access_token) throw new TikTokError(String(t.error_description ?? t.error ?? `HTTP ${res.status}`))
        // O refresh_token não sai do servidor: a conexão do painel dura enquanto o token de acesso valer.
        return json({ access_token: t.access_token, expires_in: t.expires_in, open_id: t.open_id, scope: t.scope })
      }
      case 'profile': {
        if (!isAccessToken(body.token)) return json({ error: 'Conecte o TikTok primeiro.', code: 'reconnect' }, 401)
        const r = await tiktok(`user/info/?fields=${USER_FIELDS}`, { method: 'GET', token: body.token })
        return json(mapProfile(r))
      }
      case 'videos': {
        if (!isAccessToken(body.token)) return json({ error: 'Conecte o TikTok primeiro.', code: 'reconnect' }, 401)
        const cursor = typeof body.cursor === 'number' ? body.cursor : undefined
        const r = await tiktok(`video/list/?fields=${VIDEO_FIELDS}`, {
          method: 'POST',
          token: body.token,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cursor ? { max_count: 20, cursor } : { max_count: 20 }),
        })
        return json(mapVideos(r))
      }
      case 'publish_status': {
        if (!isAccessToken(body.token)) return json({ error: 'Conecte o TikTok primeiro.', code: 'reconnect' }, 401)
        const id = String(body.publish_id ?? '')
        if (!/^[\w.~-]{5,128}$/.test(id)) return json({ error: 'Envio inválido.' }, 400)
        const r = await tiktok('post/publish/status/fetch/', {
          method: 'POST',
          token: body.token,
          headers: { 'Content-Type': 'application/json; charset=UTF-8' },
          body: JSON.stringify({ publish_id: id }),
        })
        const d = (r.data ?? {}) as Record<string, unknown>
        return json({ status: d.status ?? null, fail_reason: d.fail_reason ?? null })
      }
      default:
        return json({ error: 'Ação desconhecida.' }, 400)
    }
  } catch (e) {
    return failure(e, action)
  }
})

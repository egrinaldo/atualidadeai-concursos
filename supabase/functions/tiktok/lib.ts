/**
 * Integração com o TikTok (painel administrativo) — partes puras, testáveis sem rede.
 *
 * Uso: só o administrador conecta a conta oficial (@atualidadeaiconcursos) para
 *   - enviar o vídeo do dia como RASCUNHO para a caixa de entrada do app (video.upload);
 *   - ver perfil e métricas públicas (user.info.basic, user.info.stats, video.list).
 * Nada é publicado automaticamente. Nenhum dado de outros usuários do TikTok é lido.
 * Os tokens não são gravados no banco: o token de acesso (validade de ~24 h) fica só
 * na sessão do navegador do administrador.
 */

export const AUTHORIZE_URL = 'https://www.tiktok.com/v2/auth/authorize/'
export const API = 'https://open.tiktokapis.com/v2/'
export const SCOPES = ['user.info.basic', 'user.info.stats', 'video.list', 'video.upload']
// Só campos de user.info.basic e user.info.stats ("username" exigiria o escopo user.info.profile).
export const USER_FIELDS = 'open_id,avatar_url,display_name,follower_count,following_count,likes_count,video_count'
export const VIDEO_FIELDS = 'id,title,create_time,cover_image_url,share_url,duration,view_count,like_count,comment_count,share_count'
export const STATE_TTL_MS = 15 * 60 * 1000
/** Limite do envio pelo painel (o TikTok aceita até 64 MB num único bloco). */
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024

const enc = new TextEncoder()

function b64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data))))
}

/** "state" do OAuth: amarra o retorno ao administrador que iniciou, com validade curta. */
export async function makeState(secret: string, userId: string, now = Date.now()): Promise<string> {
  const payload = `${userId}.${now}`
  return `${b64url(enc.encode(payload))}.${await hmac(secret, payload)}`
}

export async function checkState(secret: string, state: string, userId: string, now = Date.now()): Promise<boolean> {
  const [p, sig] = state.split('.')
  if (!p || !sig) return false
  let payload: string
  try {
    payload = atob(p.replace(/-/g, '+').replace(/_/g, '/'))
  } catch {
    return false
  }
  const [uid, ts] = payload.split('.')
  const t = Number(ts)
  if (uid !== userId || !Number.isFinite(t) || now - t > STATE_TTL_MS || t - now > 60_000) return false
  const expected = await hmac(secret, payload)
  if (expected.length !== sig.length) return false
  let diff = 0
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i)
  return diff === 0
}

export function authorizeUrl(clientKey: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({
    client_key: clientKey,
    scope: SCOPES.join(','),
    response_type: 'code',
    redirect_uri: redirectUri,
    state,
  })
  return `${AUTHORIZE_URL}?${q}`
}

export function tokenRequestBody(clientKey: string, clientSecret: string, code: string, redirectUri: string): URLSearchParams {
  return new URLSearchParams({
    client_key: clientKey,
    client_secret: clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  })
}

/** Bloco único de envio (vídeos até 64 MB podem ir num só bloco). */
export function uploadInitBody(size: number) {
  return { source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: size, total_chunk_count: 1 } }
}

export function contentRange(size: number): string {
  return `bytes 0-${size - 1}/${size}`
}

/** Valida o arquivo enviado pelo painel antes de falar com o TikTok. */
export function checkVideo(size: number, type: string | null): string | null {
  if (!size) return 'Arquivo vazio.'
  if (size > MAX_VIDEO_BYTES) return 'Vídeo maior que 50 MB.'
  const t = (type ?? '').toLowerCase()
  if (t && !['video/mp4', 'video/quicktime', 'video/webm', 'application/octet-stream'].includes(t)) return 'Formato não aceito (use MP4).'
  return null
}

/** Erro padronizado do TikTok: { error: { code, message } } — "ok" é sucesso. */
export function apiError(body: unknown): string | null {
  const e = (body as { error?: { code?: string; message?: string } })?.error
  if (!e || !e.code || e.code === 'ok') return null
  return `${e.code}${e.message ? `: ${e.message}` : ''}`
}

/** Mensagem segura para log/resposta: remove tokens e o segredo do app. */
export function scrub(text: string): string {
  return text
    .replace(/(act|rft|clt)\.[A-Za-z0-9!_\-.]{10,}/g, '[token]')
    .replace(/(access_token|refresh_token|client_secret|code)=[^&\s"]+/gi, '$1=[oculto]')
    .slice(0, 400)
}

export type Profile = {
  display_name: string
  username: string | null
  avatar_url: string | null
  follower_count: number | null
  following_count: number | null
  likes_count: number | null
  video_count: number | null
}

export function mapProfile(body: unknown): Profile {
  const u = (body as { data?: { user?: Record<string, unknown> } })?.data?.user ?? {}
  const num = (v: unknown) => (typeof v === 'number' ? v : null)
  return {
    display_name: String(u.display_name ?? ''),
    username: (u.username as string) ?? null,
    avatar_url: (u.avatar_url as string) ?? null,
    follower_count: num(u.follower_count),
    following_count: num(u.following_count),
    likes_count: num(u.likes_count),
    video_count: num(u.video_count),
  }
}

export type Video = {
  id: string
  title: string
  created_at: string | null
  cover_image_url: string | null
  share_url: string | null
  duration: number | null
  view_count: number | null
  like_count: number | null
  comment_count: number | null
  share_count: number | null
}

export function mapVideos(body: unknown): { videos: Video[]; cursor: number | null; has_more: boolean } {
  const d = (body as { data?: { videos?: Record<string, unknown>[]; cursor?: number; has_more?: boolean } })?.data ?? {}
  const num = (v: unknown) => (typeof v === 'number' ? v : null)
  return {
    videos: (d.videos ?? []).map((v) => ({
      id: String(v.id ?? ''),
      title: String(v.title ?? ''),
      created_at: typeof v.create_time === 'number' ? new Date(v.create_time * 1000).toISOString() : null,
      cover_image_url: (v.cover_image_url as string) ?? null,
      share_url: (v.share_url as string) ?? null,
      duration: num(v.duration),
      view_count: num(v.view_count),
      like_count: num(v.like_count),
      comment_count: num(v.comment_count),
      share_count: num(v.share_count),
    })),
    cursor: typeof d.cursor === 'number' ? d.cursor : null,
    has_more: Boolean(d.has_more),
  }
}

/** O token deixou de valer (expirou ou foi revogado)? Outros erros não derrubam a conexão. */
export function isTokenInvalid(err: string | null): boolean {
  return Boolean(err && /access_token_invalid|token_expired|invalid_token|access_token_expired/i.test(err))
}

/** Token de acesso do TikTok: formato esperado, sem espaços nem quebras. */
export function isAccessToken(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 20 && v.length <= 512 && /^[\x21-\x7e]+$/.test(v)
}

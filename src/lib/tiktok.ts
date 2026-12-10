import { FunctionsHttpError } from '@supabase/supabase-js'
import { call } from '@/lib/billing'
import { getSupabase } from '@/lib/supabase'

/**
 * Integração do painel com a conta oficial do TikTok (Edge Function "tiktok").
 * O token de acesso do TikTok fica só nesta aba do navegador (sessionStorage),
 * vale ~24 h e nunca é gravado no banco.
 */

export type TikTokProfile = {
  display_name: string
  username: string | null
  avatar_url: string | null
  follower_count: number | null
  following_count: number | null
  likes_count: number | null
  video_count: number | null
}

export type TikTokVideo = {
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

type Conn = { access_token: string; expires_at: number; open_id: string; scope: string }

const CONN_KEY = 'tiktok_conn'
const STATE_KEY = 'tiktok_state'

function storage(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

export function getConnection(): Conn | null {
  try {
    const raw = storage()?.getItem(CONN_KEY)
    if (!raw) return null
    const c = JSON.parse(raw) as Conn
    if (!c.access_token || Date.now() > c.expires_at - 60_000) {
      storage()?.removeItem(CONN_KEY)
      return null
    }
    return c
  } catch {
    return null
  }
}

export function disconnect() {
  try {
    storage()?.removeItem(CONN_KEY)
  } catch {
    /* sem armazenamento: nada a limpar */
  }
}

const tt = <T>(action: string, extra: Record<string, unknown> = {}) => call<T>('tiktok', { action, ...extra })

export const tiktokApi = {
  status: () => tt<{ configured: boolean; redirect_uri: string; scopes: string[] }>('status'),
  profile: (token: string) => tt<TikTokProfile>('profile', { token }),
  videos: (token: string) => tt<{ videos: TikTokVideo[]; cursor: number | null; has_more: boolean }>('videos', { token }),
  publishStatus: (token: string, publishId: string) => tt<{ status: string | null; fail_reason: string | null }>('publish_status', { token, publish_id: publishId }),
}

/** Abre o login do TikTok (o retorno chega em /tiktok). */
export async function startConnect(): Promise<string | null> {
  const r = await tt<{ url: string; state: string }>('auth_url')
  if (!r.ok) return r.message
  try {
    storage()?.setItem(STATE_KEY, r.data.state)
  } catch {
    return 'O navegador bloqueou o armazenamento temporário desta aba.'
  }
  window.location.assign(r.data.url)
  return null
}

/** O retorno em /tiktok é deste painel (e não do script local)? */
export function isOurState(state: string | null): boolean {
  try {
    return Boolean(state) && storage()?.getItem(STATE_KEY) === state
  } catch {
    return false
  }
}

export async function finishConnect(code: string, state: string): Promise<string | null> {
  const r = await tt<{ access_token: string; expires_in: number; open_id: string; scope: string }>('exchange', { code, state })
  try {
    storage()?.removeItem(STATE_KEY)
  } catch {
    /* ignora */
  }
  if (!r.ok) return r.message
  const conn: Conn = {
    access_token: r.data.access_token,
    expires_at: Date.now() + Number(r.data.expires_in || 3600) * 1000,
    open_id: r.data.open_id,
    scope: r.data.scope,
  }
  try {
    storage()?.setItem(CONN_KEY, JSON.stringify(conn))
  } catch {
    return 'O navegador bloqueou o armazenamento temporário desta aba.'
  }
  return null
}

/** Envia o vídeo como rascunho para a caixa de entrada do app do TikTok. */
export async function uploadDraft(token: string, file: File): Promise<{ ok: true; publishId: string } | { ok: false; message: string }> {
  try {
    const { data, error } = await getSupabase().functions.invoke<{ publish_id: string }>('tiktok', {
      body: file,
      headers: { 'x-tiktok-action': 'upload', 'x-tiktok-token': token, 'Content-Type': file.type || 'video/mp4' },
    })
    if (error) {
      let message = 'Não foi possível enviar o vídeo. Tente novamente.'
      if (error instanceof FunctionsHttpError) {
        const payload = await error.context.json().catch(() => null)
        if (payload?.error) message = payload.error
      }
      return { ok: false, message }
    }
    return { ok: true, publishId: data!.publish_id }
  } catch {
    return { ok: false, message: 'Sem conexão com o servidor. Verifique sua internet.' }
  }
}

export const MAX_VIDEO_MB = 50

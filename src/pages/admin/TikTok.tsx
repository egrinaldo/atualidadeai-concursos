import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert } from '@/components/forms/Alert'
import { Button, Icon } from '@/components/ui'
import { useSession } from '@/hooks/useSession'
import { shortDate } from '@/lib/admin'
import {
  disconnect,
  finishConnect,
  getConnection,
  isOurState,
  MAX_VIDEO_MB,
  startConnect,
  tiktokApi,
  uploadDraft,
  type TikTokProfile,
  type TikTokVideo,
} from '@/lib/tiktok'
import { Kpi, Panel, Table, td } from './parts'

const n = (v: number | null) => (v === null ? '—' : v.toLocaleString('pt-BR'))

/**
 * Aba "TikTok" do painel: conecta a conta oficial, envia o vídeo do dia como
 * RASCUNHO (a publicação é feita à mão no app) e mostra as métricas públicas.
 */
export function TikTokTab() {
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [conn, setConn] = useState(getConnection)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    tiktokApi.status().then((r) => setConfigured(r.ok ? r.data.configured : false))
  }, [])

  async function connect() {
    setBusy(true)
    setError(null)
    const msg = await startConnect()
    if (msg) {
      setError(msg)
      setBusy(false)
    }
  }

  function leave() {
    disconnect()
    setConn(null)
  }

  if (configured === null) return <p className="py-16 text-center text-sm text-slate-400">Carregando…</p>
  if (!configured)
    return <Alert tone="warning">A integração com o TikTok ainda não foi configurada no servidor (faltam as chaves do app).</Alert>

  if (!conn)
    return (
      <Panel title="TikTok">
        <div className="flex flex-col items-start gap-4">
          <p className="max-w-2xl text-sm text-slate-300">
            Conecte a conta oficial <strong>@atualidadeaiconcursos</strong> para enviar o vídeo do dia como rascunho para o app do TikTok e
            acompanhar seguidores e visualizações. Nada é publicado automaticamente: você revisa e publica no próprio app.
          </p>
          {error && <Alert tone="error">{error}</Alert>}
          <Button onClick={connect} disabled={busy}>
            {busy ? 'Abrindo o TikTok…' : 'Conectar TikTok'}
          </Button>
          <p className="text-xs text-slate-500">A conexão vale por esta aba do navegador (cerca de 24 horas) e não é gravada no servidor.</p>
        </div>
      </Panel>
    )

  return <Connected token={conn.access_token} onLeave={leave} />
}

function Connected({ token, onLeave }: { token: string; onLeave: () => void }) {
  const [profile, setProfile] = useState<TikTokProfile | null>(null)
  const [videos, setVideos] = useState<TikTokVideo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)

  const load = useCallback(() => {
    setBusy(true)
    Promise.all([tiktokApi.profile(token), tiktokApi.videos(token)]).then(([p, v]) => {
      if (p.ok) setProfile(p.data)
      if (v.ok) setVideos(v.data.videos)
      const err = !p.ok ? p.message : !v.ok ? v.message : null
      setError(err)
      setBusy(false)
    })
  }, [token])
  useEffect(load, [load])

  return (
    <div className="space-y-6">
      <Panel
        title="Conta conectada"
        action={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={load} disabled={busy}>
              {busy ? 'Atualizando…' : 'Atualizar'}
            </Button>
            <Button variant="ghost" size="sm" onClick={onLeave}>
              Desconectar
            </Button>
          </div>
        }
      >
        {error && (
          <div className="mb-4 space-y-3">
            <Alert tone="error">{error}</Alert>
            {/expirou/.test(error) && (
              <Button size="sm" onClick={onLeave}>
                Conectar de novo
              </Button>
            )}
          </div>
        )}
        {profile && (
          <div className="flex items-center gap-4">
            {profile.avatar_url ? (
              <img src={profile.avatar_url} alt="" className="size-14 rounded-full border border-white/10" referrerPolicy="no-referrer" />
            ) : (
              <span className="flex size-14 items-center justify-center rounded-full bg-white/5">
                <Icon name="globe" className="size-6 text-slate-400" />
              </span>
            )}
            <div>
              <p className="text-lg font-semibold text-white">{profile.display_name || 'Conta do TikTok'}</p>
              {profile.username && <p className="text-sm text-slate-400">@{profile.username}</p>}
            </div>
          </div>
        )}
      </Panel>

      {profile && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Kpi label="Seguidores" value={n(profile.follower_count)} />
          <Kpi label="Seguindo" value={n(profile.following_count)} />
          <Kpi label="Curtidas" value={n(profile.likes_count)} />
          <Kpi label="Vídeos" value={n(profile.video_count)} />
        </div>
      )}

      <DraftUpload token={token} />

      <Panel title={`Vídeos publicados${videos ? ` (${videos.length})` : ''}`}>
        {!videos ? (
          <p className="py-6 text-center text-sm text-slate-400">{busy ? 'Carregando…' : 'Sem dados.'}</p>
        ) : (
          <Table head={['Vídeo', 'Data', 'Visualizações', 'Curtidas', 'Comentários', 'Compart.']} empty={videos.length === 0}>
            {videos.map((v) => (
              <tr key={v.id}>
                <td className={td}>
                  <div className="flex items-center gap-3">
                    {v.cover_image_url && <img src={v.cover_image_url} alt="" className="h-12 w-9 rounded object-cover" referrerPolicy="no-referrer" />}
                    {v.share_url ? (
                      <a href={v.share_url} target="_blank" rel="noreferrer" className="line-clamp-2 max-w-xs text-brand-300 hover:text-white">
                        {v.title || 'Sem título'}
                      </a>
                    ) : (
                      <span className="line-clamp-2 max-w-xs">{v.title || 'Sem título'}</span>
                    )}
                  </div>
                </td>
                <td className={td}>{shortDate(v.created_at, true)}</td>
                <td className={td}>{n(v.view_count)}</td>
                <td className={td}>{n(v.like_count)}</td>
                <td className={td}>{n(v.comment_count)}</td>
                <td className={td}>{n(v.share_count)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  )
}

const statusText: Record<string, string> = {
  PROCESSING_UPLOAD: 'Processando o envio…',
  PROCESSING_DOWNLOAD: 'Processando…',
  SEND_TO_USER_INBOX: 'Rascunho entregue na caixa de entrada do app do TikTok. Abra o app para revisar e publicar.',
  PUBLISH_COMPLETE: 'Publicado.',
  FAILED: 'O TikTok recusou o vídeo.',
}

function DraftUpload({ token }: { token: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [msg, setMsg] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function send() {
    if (!file) return
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      setMsg({ tone: 'error', text: `O vídeo tem mais de ${MAX_VIDEO_MB} MB.` })
      return
    }
    setBusy(true)
    setMsg({ tone: 'info', text: 'Enviando para o TikTok…' })
    const r = await uploadDraft(token, file)
    if (!r.ok) {
      setMsg({ tone: 'error', text: r.message })
      setBusy(false)
      return
    }
    // Acompanha a situação por até ~1 minuto
    for (let i = 0; i < 12; i++) {
      await new Promise((res) => setTimeout(res, 5000))
      const s = await tiktokApi.publishStatus(token, r.publishId)
      if (!s.ok) break
      const st = s.data.status ?? ''
      if (st === 'FAILED') {
        setMsg({ tone: 'error', text: `${statusText.FAILED}${s.data.fail_reason ? ` (${s.data.fail_reason})` : ''}` })
        setBusy(false)
        return
      }
      setMsg({ tone: st === 'SEND_TO_USER_INBOX' ? 'success' : 'info', text: statusText[st] ?? `Situação: ${st}` })
      if (st === 'SEND_TO_USER_INBOX' || st === 'PUBLISH_COMPLETE') break
    }
    setBusy(false)
    setFile(null)
    if (input.current) input.current.value = ''
  }

  return (
    <Panel title="Enviar vídeo como rascunho">
      <p className="mb-4 max-w-2xl text-sm text-slate-300">
        Escolha o vídeo do dia (MP4, até {MAX_VIDEO_MB} MB). Ele vai para a caixa de entrada do app do TikTok como rascunho; você confere a
        legenda e publica pelo app.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          type="file"
          accept="video/mp4,video/quicktime"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-sm file:text-white"
          aria-label="Vídeo para enviar"
        />
        <Button onClick={send} disabled={!file || busy}>
          {busy ? 'Enviando…' : 'Enviar como rascunho'}
        </Button>
      </div>
      {msg && (
        <div className="mt-4">
          <Alert tone={msg.tone === 'info' ? 'info' : msg.tone}>{msg.text}</Alert>
        </div>
      )}
    </Panel>
  )
}

/**
 * /tiktok — retorno do login do TikTok.
 * Se o pedido saiu deste painel, conclui a conexão e volta para a aba TikTok.
 * Caso contrário (autorização feita pelo script local da rotina de vídeos),
 * só mostra o código para ser copiado, como antes.
 */
export function TikTokRetorno() {
  const { session, loading } = useSession()
  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  const state = params.get('state')
  const denied = params.get('error')
  const ours = isOurState(state)
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    document.title = 'TikTok · AtualidadeAI Concursos'
  }, [])

  useEffect(() => {
    if (!ours || !code || !state || loading || started.current) return
    if (!session) {
      setError('Faça login no painel e conecte o TikTok de novo.')
      return
    }
    started.current = true
    finishConnect(code, state).then((msg) => {
      if (msg) setError(msg)
      else window.location.replace('/admin?aba=tiktok')
    })
  }, [ours, code, state, session, loading])

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-navy-900/85 p-8 text-center">
        <h1 className="text-2xl font-bold">TikTok</h1>
        {denied ? (
          <p className="mt-3 text-sm text-slate-400">A autorização foi cancelada no TikTok.</p>
        ) : ours && !error ? (
          <p className="mt-3 text-sm text-slate-400" role="status">
            Concluindo a conexão…
          </p>
        ) : error ? (
          <div className="mt-4">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : code ? (
          <>
            <p className="mt-3 text-sm text-slate-400">Código de autorização recebido:</p>
            <code className="mt-3 block break-all rounded-xl bg-navy-950/70 p-3 text-xs text-slate-200">{code}</code>
          </>
        ) : (
          <p className="mt-3 text-sm text-slate-400">Nenhum código recebido.</p>
        )}
        <Button href="/admin?aba=tiktok" variant="secondary" className="mt-6">
          Voltar ao painel
        </Button>
      </div>
    </div>
  )
}

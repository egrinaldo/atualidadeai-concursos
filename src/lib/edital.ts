import { call } from '@/lib/billing'
import { buildStudyHtml, studyFileName } from '@/lib/editalFile'
import { getSupabase } from '@/lib/supabase'

/** Edital verticalizado: envio do PDF (Edge Function "edital") e geração do arquivo local de estudos. */

export type EditalQuota = { subscriber: boolean; used: number; limit: number | null; remaining: number | null; canCreate: boolean }
export type EditalPlan = {
  id: string
  status: 'uploading' | 'queued' | 'processing' | 'ready' | 'failed'
  cargo: string
  file_name: string | null
  error: string | null
  created_at: string
  updated_at: string
  summary: { concurso: string | null; banca: string | null; disciplinas: number; assuntos: number } | null
}
export type { EditalResult, StudyProfile } from '@/lib/editalFile'
import type { EditalResult, StudyProfile } from '@/lib/editalFile'

export const MAX_PDF_MB = 20

export const editalApi = {
  status: () => call<{ quota: EditalQuota; plans: EditalPlan[] }>('edital', { action: 'status' }),
  get: (id: string) => call<{ id: string; cargo: string; created_at: string; result: EditalResult }>('edital', { action: 'get', id }),
  remove: (id: string) => call<{ ok: true }>('edital', { action: 'delete', id }),
  submit: (id: string) => call<{ ok: true; status: string }>('edital', { action: 'submit', id }),
}

/** Reserva, envia o PDF direto para o armazenamento (URL assinada) e coloca na fila. */
export async function sendEdital(cargo: string, file: File): Promise<{ ok: true; id: string } | { ok: false; message: string; code?: string }> {
  const c = await call<{ id: string; path: string; token: string }>('edital', { action: 'create', cargo, file_name: file.name, file_size: file.size })
  if (!c.ok) return { ok: false, message: c.message }
  const { error } = await getSupabase().storage.from('editais').uploadToSignedUrl(c.data.path, c.data.token, file, { contentType: 'application/pdf' })
  if (error) return { ok: false, message: 'O envio do PDF falhou. Verifique sua internet e tente de novo.' }
  const s = await editalApi.submit(c.data.id)
  if (!s.ok) return { ok: false, message: s.message }
  return { ok: true, id: c.data.id }
}

/** Nome do cadastro (vem preenchido no questionário; o aluno pode trocar). */
export async function studentName(): Promise<string> {
  try {
    const db = getSupabase()
    const { data: u } = await db.auth.getUser()
    if (!u.user) return ''
    const { data } = await db.from('profiles').select('full_name').eq('id', u.user.id).maybeSingle()
    return (data?.full_name as string | undefined) ?? ''
  } catch {
    return ''
  }
}

/** Dados do edital pronto, para o questionário no site. */
export async function loadStudyData(id: string) {
  const [r, nome] = await Promise.all([editalApi.get(id), studentName()])
  if (!r.ok) return { ok: false as const, message: r.message }
  return { ok: true as const, plan: { id: r.data.id, created_at: r.data.created_at }, result: r.data.result, nome }
}

/** Gera o arquivo com as respostas do questionário (abre com o plano pronto) e baixa. */
export async function downloadStudyFile(plan: { id: string; created_at: string }, result: EditalResult, perfil: StudyProfile): Promise<string | null> {
  try {
    const { default: template } = await import('@/content/edital-template.html?raw')
    const html = buildStudyHtml(template, plan, result, perfil.nome, perfil)
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = studyFileName(result)
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    return null
  } catch {
    return 'Não foi possível gerar o arquivo. Atualize a página e tente de novo.'
  }
}

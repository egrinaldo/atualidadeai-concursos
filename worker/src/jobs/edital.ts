import { aiClient, dbUsageStore, type AIClient } from '../ai/client.ts'
import { emergencyLimit } from '../ai/budget.ts'
import { nvidiaProvider } from '../ai/nvidia.ts'
import { headerExcerpt, locateSyllabus } from '../edital/locate.ts'
import { mergeParsed, parseWithAI } from '../edital/parse.ts'
import { pdfText } from '../edital/pdf.ts'
import { loadSettings } from './compose.ts'
import type { JobContext } from './types.ts'

export const EDITAL_MODELS = ['nvidia/nemotron-3-ultra-550b-a55b', 'nvidia/nemotron-3.5-lightning-30b-a3b']
const BUCKET = 'editais'

/** Erro que não adianta repetir (PDF sem texto, cargo não encontrado): falha na hora, com mensagem para o aluno. */
export class UserFacingError extends Error {}

/** Apaga PDFs esquecidos (envio abandonado ou falha) há mais de 7 dias. */
async function purgeStale(ctx: JobContext) {
  const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString()
  const { data } = await ctx.db.from('study_plans').select('id, file_path').not('file_path', 'is', null).lt('updated_at', cutoff).limit(200)
  if (!data?.length) return 0
  await ctx.db.storage.from(BUCKET).remove(data.map((p) => p.file_path as string))
  await ctx.db.from('study_plans').update({ file_path: null }).in('id', data.map((p) => p.id))
  return data.length
}

/**
 * Edital verticalizado: PDF enviado pelo aluno → texto → trecho do conteúdo programático do cargo → IA → disciplinas
 * e assuntos validados contra o texto. O PDF é apagado assim que o resultado fica pronto.
 * Payload: { planId }.
 */
export async function editalJob(job: { id: string; payload: Record<string, unknown>; attempts: number; max_attempts: number }, ctx: JobContext, deps?: { ai?: AIClient; models?: string[] }) {
  const planId = String(job.payload.planId ?? '')
  if (!/^[0-9a-f-]{36}$/i.test(planId)) throw new Error(`planId inválido: ${planId}`)
  const purged = await purgeStale(ctx).catch(() => 0)
  const { data: plan, error } = await ctx.db.from('study_plans').select('id, user_id, status, cargo, file_path, deleted_at').eq('id', planId).maybeSingle()
  if (error) throw new Error(`plano: ${error.message}`)
  if (!plan || plan.deleted_at || !['queued', 'processing'].includes(plan.status)) return { planId, skipped: `situação ${plan?.status ?? 'inexistente'}`, purged }
  if (!plan.file_path) {
    await ctx.db.from('study_plans').update({ status: 'failed', error: 'O PDF não está mais disponível. Envie de novo.' }).eq('id', planId)
    return { planId, failed: 'sem arquivo' }
  }
  await ctx.db.from('study_plans').update({ status: 'processing' }).eq('id', planId)
  const last = job.attempts >= job.max_attempts
  try {
    const { data: blob, error: dErr } = await ctx.db.storage.from(BUCKET).download(plan.file_path)
    if (dErr || !blob) throw new Error(`download: ${dErr?.message}`)
    const { text, pages } = await pdfText(new Uint8Array(await blob.arrayBuffer()))
    if (text.replace(/\s/g, '').length < 800) throw new UserFacingError('Não foi possível ler o texto deste PDF (parece ser uma imagem digitalizada). Envie o PDF original do edital.')
    const loc = locateSyllabus(text, plan.cargo)
    if (!deps?.ai && !ctx.config.NVIDIA_API_KEY) throw new Error('NVIDIA_API_KEY ausente')
    const get = await loadSettings(ctx)
    const models = deps?.models ?? get<{ edital?: string[] }>('ai.models', {}).edital ?? EDITAL_MODELS
    const ai = deps?.ai ?? aiClient(nvidiaProvider({ apiKey: ctx.config.NVIDIA_API_KEY!, baseUrl: ctx.config.NVIDIA_BASE_URL }), dbUsageStore(ctx.db), { dailyBudget: emergencyLimit(get) })
    const { parts, calls } = await parseWithAI(ai, models, { cargo: plan.cargo, header: headerExcerpt(text), syllabus: loc.excerpt, jobId: job.id === 'direto' ? null : job.id })
    const result = mergeParsed(parts, loc.excerpt, plan.cargo)
    const assuntos = result.disciplinas.reduce((n, d) => n + d.grupos.reduce((m, g) => m + g.topicos.length, 0), 0)
    if (!assuntos) throw new UserFacingError(`Não encontramos o conteúdo programático do cargo "${plan.cargo}" neste PDF. Confira o nome do cargo como aparece no edital.`)
    const { error: uErr } = await ctx.db.from('study_plans').update({ status: 'ready', result, error: null, file_path: null }).eq('id', planId)
    if (uErr) throw new Error(`salvar: ${uErr.message}`)
    await ctx.db.storage.from(BUCKET).remove([plan.file_path])
    return { planId, pages, chars: text.length, method: loc.method, calls, disciplinas: result.disciplinas.length, assuntos, purged }
  } catch (e) {
    const userFacing = e instanceof UserFacingError
    if (userFacing || last) {
      const msg = userFacing ? e.message : 'Não conseguimos processar este edital agora. Tente enviar de novo mais tarde.'
      await ctx.db.from('study_plans').update({ status: 'failed', error: msg.slice(0, 500) }).eq('id', planId)
      return { planId, failed: (e as Error).message.slice(0, 300) }
    }
    await ctx.db.from('study_plans').update({ status: 'queued' }).eq('id', planId)
    throw e
  }
}

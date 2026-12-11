/** Edital verticalizado — regras puras (testáveis sem rede). */

export const MAX_PDF_BYTES = 20 * 1024 * 1024
/** Quem não é assinante pode gerar 1 edital (cadastro gratuito). */
export const FREE_LIMIT = 1

export type Quota = { subscriber: boolean; used: number; limit: number | null; remaining: number | null; canCreate: boolean }

export function quota(subscriber: boolean, used: number): Quota {
  if (subscriber) return { subscriber, used, limit: null, remaining: null, canCreate: true }
  const remaining = Math.max(0, FREE_LIMIT - used)
  return { subscriber, used, limit: FREE_LIMIT, remaining, canCreate: remaining > 0 }
}

/** Nome do cargo: obrigatório (um edital costuma ter vários cargos). */
export function cleanCargo(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return s.length >= 2 && s.length <= 200 ? s : null
}

export function cleanFileName(v: unknown): string {
  const s = typeof v === 'string' ? v : 'edital.pdf'
  const base = s.split(/[\\/]/).pop() ?? 'edital.pdf'
  return base.replace(/[^\w.\- ()ºªÀ-ÿ]/g, '_').slice(0, 120) || 'edital.pdf'
}

export function checkUpload(name: string, size: unknown): string | null {
  if (!/\.pdf$/i.test(name)) return 'Envie o edital em PDF.'
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) return 'Arquivo vazio.'
  if (size > MAX_PDF_BYTES) return 'O PDF passa de 20 MB. Envie só o edital (sem anexos de outros cargos), se possível.'
  return null
}

export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

export const storagePath = (userId: string, planId: string) => `${userId}/${planId}.pdf`

/** Resumo leve do resultado (para a lista; o conteúdo completo só vem no download). */
export function summarize(result: unknown): { concurso: string | null; banca: string | null; disciplinas: number; assuntos: number } | null {
  const r = result as { meta?: { concurso?: string; banca?: string }; disciplinas?: { grupos?: { topicos?: unknown[] }[] }[] } | null
  if (!r || !Array.isArray(r.disciplinas)) return null
  const assuntos = r.disciplinas.reduce((n, d) => n + (d.grupos ?? []).reduce((m, g) => m + (g.topicos?.length ?? 0), 0), 0)
  return { concurso: r.meta?.concurso ?? null, banca: r.meta?.banca ?? null, disciplinas: r.disciplinas.length, assuntos }
}

/** Pode reenviar para processamento? (falhou ou ficou parado no envio) */
export function canSubmit(status: string): boolean {
  return status === 'uploading' || status === 'failed'
}

import { RELEVANCE_RANK, type Relevance } from '../triage/classify.ts'

export type Block = 'estado' | 'nacional' | 'internacional'

export type Candidate = {
  id: string
  scope: 'estadual' | 'nacional' | 'internacional'
  state: string | null
  relevance: Relevance | null
  relevance_score: number | null
  verification_status: string | null
  needs_review: boolean
  best_reliability: number // maior confiabilidade entre as fontes do assunto
  exam_topic?: boolean // tema de prova (triage/rules.ts isExamTopic): pode ocupar a vaga reservada
}

export type SelectionPolicy = {
  pilotStates: string[]
  perBlock: Record<Block, number>
  minRelevance: Relevance
  editionStatuses: string[]
  singleSourceMinReliability: number
  examReserve?: Partial<Record<Block, number>> // vagas por bloco garantidas a temas de prova (dentro do limite, não a mais)
}

/** Uma vaga nacional e uma internacional por dia (decisão do responsável, 22/12/2026). Ajuste: app_settings 'edition.exam_reserve'. */
export const DEFAULT_EXAM_RESERVE: Record<Block, number> = { estado: 0, nacional: 1, internacional: 1 }

/**
 * Os `limit` primeiros da lista (já ordenada por nota). Se houver menos temas de prova que o reservado, os últimos
 * que não são tema de prova cedem a vaga aos melhores temas de prova que ficaram de fora. Sem candidato, nada muda.
 */
export function takeWithReserve<T extends { exam_topic?: boolean }>(sorted: T[], limit: number, reserve = 0): T[] {
  const top = sorted.slice(0, limit)
  const missing = Math.min(reserve, limit) - top.filter((c) => c.exam_topic).length
  if (missing <= 0) return top
  const extra = sorted.slice(limit).filter((c) => c.exam_topic).slice(0, missing)
  for (let i = top.length - 1, out = extra.length; i >= 0 && out > 0; i--)
    if (!top[i].exam_topic) {
      top.splice(i, 1)
      out--
    }
  return [...top, ...extra]
}

/** Pode entrar numa edição? (relevância mínima + política de verificação + sem revisão pendente) */
export function eligible(c: Candidate, p: SelectionPolicy): boolean {
  if (c.needs_review || !c.relevance || !c.verification_status) return false
  if (RELEVANCE_RANK[c.relevance] < RELEVANCE_RANK[p.minRelevance]) return false
  if (!p.editionStatuses.includes(c.verification_status)) return false
  if (c.verification_status === 'nao_confirmada' && c.best_reliability < p.singleSourceMinReliability) return false
  return true
}

/**
 * Escolhe os assuntos que merecem análise da IA: os mais relevantes de cada bloco
 * (estado de cada UF piloto, nacional, internacional), intercalados por bloco para que,
 * se a cota acabar, nenhum bloco fique sem conteúdo.
 */
export function selectForAnalysis(cands: Candidate[], p: SelectionPolicy): { id: string; block: Block; state: string | null }[] {
  const ok = cands.filter((c) => eligible(c, p)).sort((a, b) => (b.relevance_score ?? 0) - (a.relevance_score ?? 0))
  // Nacional e internacional primeiro em cada volta: servem a TODAS as UFs (com várias UFs, as filas estaduais
  // ocupavam as vagas da rodada e o internacional ficava sem análise — diárias de 09/11/2026 sem internacional)
  const queues: { block: Block; state: string | null; items: string[] }[] = [
    { block: 'nacional', state: null, items: takeWithReserve(ok.filter((c) => c.scope === 'nacional'), p.perBlock.nacional, p.examReserve?.nacional).map((c) => c.id) },
    { block: 'internacional', state: null, items: takeWithReserve(ok.filter((c) => c.scope === 'internacional'), p.perBlock.internacional, p.examReserve?.internacional).map((c) => c.id) },
    ...p.pilotStates.map((uf) => ({ block: 'estado' as const, state: uf, items: takeWithReserve(ok.filter((c) => c.scope === 'estadual' && c.state === uf), p.perBlock.estado, p.examReserve?.estado).map((c) => c.id) })),
  ]
  const out: { id: string; block: Block; state: string | null }[] = []
  const seen = new Set<string>()
  for (let i = 0; queues.some((q) => i < q.items.length); i++)
    for (const q of queues) {
      const id = q.items[i]
      if (id && !seen.has(id)) {
        seen.add(id)
        out.push({ id, block: q.block, state: q.state })
      }
    }
  return out
}

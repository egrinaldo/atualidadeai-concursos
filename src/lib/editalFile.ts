/** Montagem do arquivo de estudos (puro, sem dependências: testável fora do navegador). */

export type EditalResult = {
  meta: { concurso: string; cargo: string; banca: string | null; orgao: string | null; dataProva: string | null; situacao: 'aberto' | 'previsto'; versao: string }
  disciplinas: { id: string; nome: string; basica: boolean; grupos: { nome: string; topicos: string[] }[] }[]
  aviso: string | null
}

/** Respostas do questionário (mesmo formato do perfil dentro do arquivo de estudos). */
export type StudyProfile = {
  nome: string
  situacao: 'aberto' | 'previsto' | 'sem'
  dataProva: string
  dataAlvo: string
  inicio: string
  semanas: string
  horas: Record<number, number>
  rotinaMin: { rev: number; qrev: number; qdia: number }
  /** dentro: revisões e questões saem das horas informadas; extra: tempo a mais além delas */
  rotinaModo: 'dentro' | 'extra'
  experiencia: 'iniciante' | 'intermediario' | 'avancado'
  foco: 'teoria' | 'equilibrado' | 'questoes'
  ritmo: 'normal'
  ordem: 'auto' | 'manual'
  niveis: Record<string, number>
  pesos: Record<string, number>
  posicao: Record<string, 'inicio' | 'meio' | 'fim'>
}

const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'edital'

/** JSON seguro dentro de <script> (sem fechar a tag nem quebrar a linha). */
export const scriptJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

/** Monta o HTML do arquivo de estudos a partir do modelo aprovado e do resultado da extração. */
export function buildStudyHtml(template: string, plan: { id: string; created_at: string }, result: EditalResult, aluno = '', perfil: StudyProfile | null = null): string {
  const meta = {
    id: `aai-${plan.id}`,
    concurso: result.meta.concurso,
    cargo: result.meta.cargo,
    banca: result.meta.banca ?? '—',
    situacao: result.meta.situacao,
    dataProva: result.meta.dataProva ?? '',
    aluno: aluno.trim().replace(/\s+/g, ' ').slice(0, 60),
    perfil,
    // identifica este download: ao abrir, respostas novas substituem o plano salvo antes no navegador
    perfilId: perfil ? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` : null,
    geradoEm: plan.created_at.slice(0, 10),
    versao: 1,
  }
  const block = `/*EDITAL:INICIO*/\nconst EDITAL_META = ${scriptJson(meta)};\nconst EDITAL = ${scriptJson(result.disciplinas)};\n/*EDITAL:FIM*/`
  const a = template.indexOf('/*EDITAL:INICIO*/')
  const b = template.indexOf('/*EDITAL:FIM*/')
  if (a < 0 || b < a) throw new Error('modelo do arquivo sem marcadores')
  const title = `Edital Verticalizado · ${meta.concurso.replace(/[<>&]/g, '')}`
  return (template.slice(0, a) + block + template.slice(b + '/*EDITAL:FIM*/'.length)).replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
}

export function studyFileName(result: EditalResult) {
  return `edital-verticalizado-${slug(result.meta.concurso)}-${slug(result.meta.cargo)}.html`
}


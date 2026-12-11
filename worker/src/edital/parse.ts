/**
 * Extração do conteúdo programático com IA: o modelo devolve JSON com disciplinas, grupos e assuntos do cargo;
 * aqui se valida, normaliza e junta os pedaços (editais longos vão em partes).
 * A IA só organiza o que está no texto: o prompt proíbe inventar assuntos e o resultado é conferido contra o texto.
 */
import { z } from 'zod'
import type { AIClient } from '../ai/client.ts'
import { extractJson } from '../analysis/validate.ts'
import { fold } from './locate.ts'

export const EDITAL_PROMPT_VERSION = 'edital-v1'

const Disc = z.object({
  nome: z.string().min(2).max(120),
  basica: z.boolean().optional(),
  grupos: z.array(z.object({ nome: z.string().max(160).optional().default(''), topicos: z.array(z.string()).max(120) })).max(40),
})
export const ParsedSchema = z.object({
  concurso: z.string().max(200).nullable().optional(),
  orgao: z.string().max(200).nullable().optional(),
  cargo: z.string().max(200).nullable().optional(),
  banca: z.string().max(120).nullable().optional(),
  dataProva: z.string().nullable().optional(),
  cargoEncontrado: z.boolean().optional(),
  disciplinas: z.array(Disc).max(40),
})
export type Parsed = z.infer<typeof ParsedSchema>

export type EditalResult = {
  meta: { concurso: string; cargo: string; banca: string | null; orgao: string | null; dataProva: string | null; situacao: 'aberto' | 'previsto'; versao: string }
  disciplinas: { id: string; nome: string; basica: boolean; grupos: { nome: string; topicos: string[] }[] }[]
  aviso: string | null
}

export const SYSTEM = `Você organiza editais de concursos públicos brasileiros. Recebe um trecho do edital e o cargo desejado.
Devolva SOMENTE um objeto JSON, sem comentários, neste formato:
{"concurso":"nome curto do concurso (órgão + ano se houver)","orgao":"órgão","cargo":"cargo como está no edital","banca":"banca organizadora ou null","dataProva":"AAAA-MM-DD ou null","cargoEncontrado":true,
 "disciplinas":[{"nome":"Língua Portuguesa","basica":true,"grupos":[{"nome":"nome do subtítulo ou vazio","topicos":["assunto 1","assunto 2"]}]}]}
Regras:
- Use apenas o conteúdo programático do cargo informado (ou o conteúdo comum a todos os cargos). Ignore outros cargos.
- Copie os assuntos do edital com fidelidade. NÃO invente, não resuma demais, não acrescente assuntos.
- Separe listas longas em assuntos curtos (um por item numerado ou por ponto e vírgula), cada um com até 220 caracteres.
- Agrupe por subtítulo quando o edital tiver; sem subtítulo, use um único grupo com nome vazio.
- "basica": true para disciplinas de base (Língua Portuguesa, Matemática/Raciocínio Lógico, Informática, Direito Constitucional, Direito Administrativo, Atualidades); false para as demais.
- Se o trecho não tiver conteúdo programático do cargo, devolva "cargoEncontrado": false e "disciplinas": [].`

/** Divide o texto em partes de até `size` caracteres, cortando em quebra de linha. */
export function chunks(text: string, size = 24_000, maxParts = 3): string[] {
  const out: string[] = []
  let i = 0
  while (i < text.length && out.length < maxParts) {
    let end = Math.min(text.length, i + size)
    if (end < text.length) {
      const nl = text.lastIndexOf('\n', end)
      if (nl > i + size * 0.6) end = nl
    }
    out.push(text.slice(i, end))
    i = end
  }
  return out
}

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s\-–•·*\d.)]+(?=[A-Za-zÀ-ú])/, '').replace(/[;.,\s]+$/, '').trim()

/** Um assunto "existe" no texto se boa parte das suas palavras aparece no trecho (evita assuntos inventados). */
export function grounded(topic: string, source: string): boolean {
  const words = fold(topic).split(/[^a-z0-9]+/).filter((w) => w.length > 3)
  if (words.length === 0) return true
  const hits = words.filter((w) => source.includes(w)).length
  return hits / words.length >= 0.6
}

const slug = (s: string) => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'disc'

/** Junta as respostas das partes, valida contra o texto e monta o resultado final. */
export function mergeParsed(parts: Parsed[], sourceText: string, cargoPedido: string): EditalResult {
  const src = fold(sourceText)
  const byName = new Map<string, EditalResult['disciplinas'][number]>()
  let dropped = 0
  for (const p of parts)
    for (const d of p.disciplinas) {
      const nome = clean(d.nome).slice(0, 120)
      if (nome.length < 2) continue
      const key = fold(nome).replace(/[^a-z0-9]/g, '')
      const disc = byName.get(key) ?? { id: '', nome, basica: Boolean(d.basica), grupos: [] }
      for (const g of d.grupos) {
        const gname = clean(g.nome ?? '').slice(0, 160)
        let grupo = disc.grupos.find((x) => fold(x.nome) === fold(gname))
        if (!grupo) disc.grupos.push((grupo = { nome: gname, topicos: [] }))
        for (const t of g.topicos) {
          const tc = clean(t).slice(0, 300)
          if (tc.length < 3) continue
          if (!grounded(tc, src)) {
            dropped++
            continue
          }
          if (!grupo.topicos.some((x) => fold(x) === fold(tc))) grupo.topicos.push(tc)
        }
      }
      byName.set(key, disc)
    }
  const ids = new Set<string>()
  const disciplinas = [...byName.values()]
    .map((d) => ({ ...d, grupos: d.grupos.filter((g) => g.topicos.length).map((g) => ({ nome: g.nome || 'Conteúdo', topicos: g.topicos })) }))
    .filter((d) => d.grupos.length)
    .map((d) => {
      let id = slug(d.nome)
      for (let n = 2; ids.has(id); n++) id = `${slug(d.nome)}-${n}`
      ids.add(id)
      return { ...d, id }
    })
  const first = parts.find((p) => p.concurso || p.orgao) ?? parts[0]
  const date = parts.map((p) => p.dataProva).find((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) ?? null
  const total = disciplinas.reduce((n, d) => n + d.grupos.reduce((m, g) => m + g.topicos.length, 0), 0)
  const avisos: string[] = []
  if (dropped > 0) avisos.push(`${dropped} assunto(s) descartado(s) por não aparecerem no texto do edital.`)
  if (total > 0 && total < 8) avisos.push('Poucos assuntos encontrados: confira se o PDF tem o conteúdo programático completo.')
  return {
    meta: {
      concurso: (first?.concurso || first?.orgao || 'Concurso').slice(0, 200),
      cargo: (parts.find((p) => p.cargo)?.cargo || cargoPedido).slice(0, 200),
      banca: first?.banca ?? null,
      orgao: first?.orgao ?? null,
      dataProva: date,
      situacao: date ? 'aberto' : 'previsto',
      versao: EDITAL_PROMPT_VERSION,
    },
    disciplinas,
    aviso: avisos.join(' ') || null,
  }
}

export async function parseWithAI(ai: AIClient, models: string[], opts: { cargo: string; header: string; syllabus: string; jobId: string | null }): Promise<{ parts: Parsed[]; calls: number }> {
  const parts: Parsed[] = []
  let calls = 0
  const pieces = chunks(opts.syllabus)
  for (const [i, piece] of pieces.entries()) {
    const user = `Cargo desejado: ${opts.cargo}\n\n${i === 0 ? `INÍCIO DO EDITAL (para concurso, banca e data):\n${opts.header}\n\n` : ''}TRECHO DO CONTEÚDO PROGRAMÁTICO (parte ${i + 1} de ${pieces.length}; pode começar ou terminar no meio de uma disciplina):\n${piece}`
    let lastErr = ''
    for (let attempt = 1; attempt <= 2; attempt++) {
      const r = await ai.chat(models, { messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: attempt === 1 ? user : `${user}\n\nATENÇÃO: a resposta anterior não era um JSON válido (${lastErr}). Responda só com o JSON.` }], maxTokens: 12_000, temperature: 0.1, timeoutMs: 240_000 }, { task: 'edital', jobId: opts.jobId })
      calls++
      try {
        parts.push(ParsedSchema.parse(extractJson(r.text)))
        break
      } catch (e) {
        lastErr = String((e as Error).message).slice(0, 200)
        await ai.markInvalid(r, 'edital', opts.jobId, lastErr)
        if (attempt === 2) throw new Error(`a IA não devolveu um resultado válido: ${lastErr}`)
      }
    }
  }
  return { parts, calls }
}

/**
 * Localiza no texto do edital o trecho do conteúdo programático do cargo informado.
 * Editais citam "conteúdo programático" várias vezes no corpo ("conforme o Anexo II"), então a escolha é
 * por pontuação: o trecho que vem depois do título, com mais linhas de disciplina e itens numerados, ganha.
 */
const HEADINGS = /(conte[úu]dos?\s+program[áa]tic[oa]s?|objetos?\s+de\s+avalia[çc][ãa]o|conte[úu]do\s+das\s+provas|programas?\s+das\s+provas|conhecimentos\s+(?:b[áa]sicos|gerais|espec[íi]ficos))/gi
const DISC_HINT = /\b(L[ÍI]NGUA PORTUGUESA|PORTUGU[ÊE]S|MATEM[ÁA]TICA|RACIOC[ÍI]NIO|INFORM[ÁA]TICA|DIREITO|LEGISLA[ÇC][ÃA]O|CONHECIMENTOS|ATUALIDADES|HIST[ÓO]RIA|GEOGRAFIA|ADMINISTRA[ÇC][ÃA]O|CONTABILIDADE|ESTAT[ÍI]STICA|[ÉE]TICA)\b/g

export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function score(chunk: string): number {
  const disc = (chunk.match(DISC_HINT) ?? []).length
  const items = (chunk.match(/(^|\n)\s*(\d{1,2}(\.\d{1,2})*[.)-]|[a-z]\))\s/g) ?? []).length
  const semis = (chunk.match(/;/g) ?? []).length
  const legal = (chunk.match(/\b(candidat|inscri[çc]|recurso|isen[çc]|taxa|cronograma)/gi) ?? []).length
  return disc * 6 + items * 2 + semis - legal * 3
}

/** Recorta até `max` caracteres do conteúdo programático, priorizando o trecho do cargo. */
export function locateSyllabus(text: string, cargo: string, max = 60_000): { excerpt: string; start: number; method: string } {
  if (text.length <= max) return { excerpt: text, start: 0, method: 'texto inteiro' }
  const starts: number[] = []
  for (const m of text.matchAll(HEADINGS)) starts.push(m.index ?? 0)
  let best = -1
  let bestScore = -Infinity
  for (const s of starts) {
    const sc = score(text.slice(s, s + 8000))
    if (sc > bestScore) {
      bestScore = sc
      best = s
    }
  }
  let start = best >= 0 ? best : Math.max(0, text.length - max)
  let method = best >= 0 ? 'título do conteúdo programático' : 'final do edital'
  // Com vários cargos e seção maior que o limite: começa no bloco do cargo (linha curta com o nome dele)
  const words = fold(cargo).split(/\s+/).filter((w) => w.length > 3)
  if (words.length && text.length - start > max) {
    const ftext = fold(text)
    const key = words.slice(0, 3).join(' ')
    let pos = start
    while ((pos = ftext.indexOf(key, pos + 1)) >= 0 && pos - start < text.length) {
      const ls = ftext.lastIndexOf('\n', pos) + 1
      const le = ftext.indexOf('\n', pos)
      const line = ftext.slice(ls, le < 0 ? undefined : le)
      if (line.length <= 140) {
        start = Math.max(start, ls - 200)
        method += ' + bloco do cargo'
        break
      }
    }
  }
  return { excerpt: text.slice(start, start + max), start, method }
}

/** Metadados no início do edital (órgão, banca, data da prova) — a IA confirma. */
export function headerExcerpt(text: string, max = 6000): string {
  const head = text.slice(0, max)
  const pats = [
    /(data\s+(prov[áa]vel\s+)?d[ae]s?\s+(aplica[çc][ãa]o\s+d[ae]s?\s+)?provas?[^\n]{0,140})/gi,
    /(aplica[çc][ãa]o\s+d[ao]s?\s+provas?\s+objetivas?[^\n]{0,60})/gi,
    /(provas?\s+objetivas?[^\n]{0,120}\n?[^\n]{0,120}\bno\s+dia\s+\d{1,2}\s+de\s+[a-zç]+\s+de\s+\d{4})/gi,
  ]
  const hits = pats.flatMap((re) => [...text.matchAll(re)].slice(0, 2).map((m) => m[0].replace(/\s+/g, ' ')))
  return hits.length ? `${head}\n…\nDATAS ENCONTRADAS NO EDITAL:\n${[...new Set(hits)].join('\n')}` : head
}

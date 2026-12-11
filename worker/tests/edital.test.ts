import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { headerExcerpt, locateSyllabus } from '../src/edital/locate.ts'
import { chunks, grounded, mergeParsed, ParsedSchema, parseWithAI } from '../src/edital/parse.ts'
import { normalizeText, pdfText } from '../src/edital/pdf.ts'
import type { AIClient } from '../src/ai/client.ts'

const corpo = 'DAS INSCRIÇÕES\n4.1 O candidato deverá pagar a taxa de inscrição e acompanhar o cronograma. Conteúdo Programático constante do Anexo I.\n'.repeat(400)
const anexo = `ANEXO I – CONTEÚDO PROGRAMÁTICO
CONHECIMENTOS BÁSICOS
LÍNGUA PORTUGUESA: 1. Interpretação de textos; 2. Coesão e coerência; 3. Pontuação.
RACIOCÍNIO LÓGICO: 1. Proposições e conectivos; 2. Porcentagem; 3. Sequências.
DIREITO CONSTITUCIONAL: 1. Princípios fundamentais; 2. Direitos e garantias fundamentais.
`

test('localiza o anexo do conteúdo programático, não a menção no corpo', () => {
  const text = corpo + anexo + 'CRONOGRAMA\n'.repeat(10)
  const loc = locateSyllabus(text, 'Guarda Civil Municipal', 5000)
  const at = loc.excerpt.indexOf('ANEXO I – CONTEÚDO')
  assert.ok(at >= 0 && at < 200, loc.excerpt.slice(0, 120))
  assert.match(loc.method, /título/)
})

test('texto curto vai inteiro', () => {
  assert.equal(locateSyllabus(anexo, 'X').method, 'texto inteiro')
})

test('cabeçalho traz a data da prova encontrada no corpo', () => {
  const h = headerExcerpt('Edital nº 2\n'.repeat(5) + 'x'.repeat(9000) + '\n9.1 A Prova Objetiva para o cargo será realizada na cidade, no dia 17 de janeiro de 2027, das 8h.')
  assert.match(h, /17 de janeiro de 2027/)
})

test('partes cortam em quebra de linha e respeitam o máximo', () => {
  const t = Array.from({ length: 3000 }, (_, i) => `linha ${i}`).join('\n')
  const p = chunks(t, 5000, 3)
  assert.equal(p.length, 3)
  assert.ok(p.every((x) => x.length <= 5000))
  assert.ok(p[1].startsWith('\n') || /^linha/.test(p[1].trimStart()))
})

test('assunto inventado é descartado; repetidos se juntam', () => {
  const src = anexo
  assert.equal(grounded('Coesão e coerência', src.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()), true)
  const parts = [
    ParsedSchema.parse({ concurso: 'Prefeitura X', banca: 'FGV', dataProva: '2027-01-17', disciplinas: [{ nome: 'Língua Portuguesa', basica: true, grupos: [{ nome: '', topicos: ['1. Interpretação de textos;', 'Coesão e coerência', 'Física quântica avançada'] }] }] }),
    ParsedSchema.parse({ disciplinas: [{ nome: 'LÍNGUA PORTUGUESA', grupos: [{ nome: '', topicos: ['Pontuação', 'Coesão e coerência'] }] }, { nome: 'Direito Constitucional', grupos: [{ nome: 'Geral', topicos: ['Princípios fundamentais'] }] }] }),
  ]
  const r = mergeParsed(parts, src, 'Guarda')
  assert.equal(r.meta.dataProva, '2027-01-17')
  assert.equal(r.meta.situacao, 'aberto')
  assert.equal(r.disciplinas.length, 2)
  assert.deepEqual(r.disciplinas[0].grupos[0].topicos, ['Interpretação de textos', 'Coesão e coerência', 'Pontuação'])
  assert.equal(r.disciplinas[0].grupos[0].nome, 'Conteúdo')
  assert.match(r.aviso ?? '', /1 assunto\(s\) descartado/)
  assert.equal(r.disciplinas[0].id, 'lingua-portuguesa')
})

test('sem data a situação fica "previsto"', () => {
  const r = mergeParsed([ParsedSchema.parse({ disciplinas: [{ nome: 'Raciocínio Lógico', grupos: [{ topicos: ['Porcentagem'] }] }] })], anexo, 'Agente')
  assert.equal(r.meta.situacao, 'previsto')
  assert.equal(r.meta.cargo, 'Agente')
})

test('IA: resposta inválida é repetida uma vez; depois falha', async () => {
  let n = 0
  const marks: string[] = []
  const fake = (texts: string[]) => ({
    async chat() {
      return { text: texts[n++] ?? '', provider: 'fake', model: 'm', usage: { prompt: 1, completion: 1, total: 2 }, latencyMs: 1 }
    },
    async markInvalid(_r: unknown, _t: string, _j: string | null, reason: string) {
      marks.push(reason)
    },
  }) as unknown as AIClient
  const ok = await parseWithAI(fake(['não é json', '```json\n{"disciplinas":[]}\n```']), ['m'], { cargo: 'X', header: 'h', syllabus: 'abc', jobId: null })
  assert.equal(ok.calls, 2)
  assert.equal(marks.length, 1)
  n = 0
  await assert.rejects(parseWithAI(fake(['x', 'y']), ['m'], { cargo: 'X', header: 'h', syllabus: 'abc', jobId: null }), /não devolveu um resultado válido/)
})

test('lê texto de PDF gerado', async () => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage()
  page.drawText('CONTEUDO PROGRAMATICO', { x: 50, y: 700, size: 14, font })
  page.drawText('LINGUA PORTUGUESA: 1. Interpretacao de textos', { x: 50, y: 670, size: 11, font })
  const { text, pages } = await pdfText(await doc.save())
  assert.equal(pages, 1)
  assert.match(text, /CONTEUDO PROGRAMATICO\nLINGUA PORTUGUESA: 1\. Interpretacao de textos/)
  assert.equal(normalizeText('pala-\nvra   solta\n\n\n\nfim'), 'palavra solta\n\nfim')
})

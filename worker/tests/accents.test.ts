import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toItem, type SourceRow } from '../src/pdf/model.ts'
import { restoreAccents, restoreAccentsDeep } from '../src/analysis/accents.ts'

test('repõe acentos da edição de 16/12/2026', () => {
  assert.equal(
    restoreAccents('aumenta creditos tributarios para beneficiarios de residuos solidos; ampliando limite de deducao do Imposto de Renda'),
    'aumenta créditos tributários para beneficiários de resíduos sólidos; ampliando limite de dedução do Imposto de Renda',
  )
  assert.equal(restoreAccents('As mudancas tributarias reduzem custos economicos e a recuperacao de materiais.'), 'As mudanças tributárias reduzem custos econômicos e a recuperação de materiais.')
  assert.equal(restoreAccents('Nao ha informacoes. Decisao do Ministerio.'), 'Não ha informações. Decisão do Ministério.')
})

test('não mexe em palavra ambígua, sigla, endereço nem no que já tem acento', () => {
  for (const t of ['Esta análise critica a media dos pais.', 'A secretaria publica o edital.', 'CAO e NAO', 'veja www.republica.gov.br/politica e a@publico.com', 'A situação é política e econômica.', 'Macron visitou Brasília', 'O projeto prevê dedução; previsão de três anos']) assert.equal(restoreAccents(t), t)
})

test('aplica em campos aninhados e preserva referências', () => {
  const r = restoreAccentsDeep({ resumo: 'credito', memorizar: ['saude'], questoes: [{ alternativas: { A: 'Nao' } }], referencias: ['https://x.br/politica-nao'] })
  assert.deepEqual(r, { resumo: 'crédito', memorizar: ['saúde'], questoes: [{ alternativas: { A: 'Não' } }], referencias: ['https://x.br/politica-nao'] })
})

test('PDF: texto gravado sem acento sai corrigido; categoria, fonte e gabarito não mudam', () => {
  const row = {
    category: 'legislacao', verification_status: 'confirmada', source_count: 2, editorial_title: 'Reducao de creditos tributarios', summary: 'Deducao do imposto', what_happened: 'x', context: null,
    historical_background: null, political_analysis: null, economic_analysis: null, social_impact: null, why_it_matters: 'x', consequences: null, relevance_for_exams: 'x', possible_exam_topics: ['Legislacao'],
    memorize: ['residuos solidos'], exam_approaches: [], questions: [{ enunciado: 'Qual a decisao?', alternativas: { A: 'Nao houve' }, gabarito: 'A', comentario: 'x' }],
    refs: [{ url: 'https://x.br/a', source: 'Politica Hoje', title: 'Titulo da fonte', official: false }],
  } satisfies SourceRow
  const i = toItem(row, 1, 1)
  assert.equal(i.title, 'Redução de créditos tributários')
  assert.equal(i.category, 'Legislação')
  assert.deepEqual(i.memorize, ['resíduos sólidos'])
  assert.equal(i.questions[0].statement, 'Qual a decisão?')
  assert.equal(i.questions[0].alternatives[0].text, 'Não houve')
  assert.equal(i.references[0].title, 'Titulo da fonte')
})

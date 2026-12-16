import assert from 'node:assert/strict'
import { test } from 'node:test'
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

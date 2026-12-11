/** Testes das regras do edital verticalizado (sem rede). Executar: npm run test:functions */
import { canSubmit, checkUpload, cleanCargo, cleanFileName, FREE_LIMIT, isUuid, quota, storagePath, summarize } from '../edital/lib.ts'

function eq<T>(a: T, b: T, msg = '') {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} esperado ${JSON.stringify(b)}, obtido ${JSON.stringify(a)}`)
}

Deno.test('cota: assinante ilimitado, cadastro gratuito 1 edital', () => {
  eq(quota(true, 50).canCreate, true)
  eq(quota(true, 50).limit, null)
  eq(FREE_LIMIT, 1)
  eq(quota(false, 0), { subscriber: false, used: 0, limit: 1, remaining: 1, canCreate: true })
  eq(quota(false, 1).canCreate, false)
  eq(quota(false, 3).remaining, 0)
})

Deno.test('cargo obrigatório e limpo', () => {
  eq(cleanCargo('  Guarda   Civil\nMunicipal '), 'Guarda Civil Municipal')
  eq(cleanCargo('x'), null)
  eq(cleanCargo(42), null)
  eq(cleanCargo('a'.repeat(201)), null)
})

Deno.test('arquivo: só PDF até 20 MB, nome seguro', () => {
  eq(cleanFileName('C:\\fakepath\\Edital nº 1 <script>.pdf'), 'Edital nº 1 _script_.pdf')
  eq(checkUpload('edital.pdf', 1000), null)
  eq(checkUpload('edital.docx', 1000), 'Envie o edital em PDF.')
  eq(checkUpload('edital.pdf', 0), 'Arquivo vazio.')
  eq(checkUpload('edital.pdf', 21 * 1024 * 1024)?.startsWith('O PDF passa de 20 MB'), true)
})

Deno.test('ids, caminho e reenvio', () => {
  eq(isUuid('11111111-1111-1111-1111-111111111111'), true)
  eq(isUuid("1' or 1=1"), false)
  eq(storagePath('u', 'p'), 'u/p.pdf')
  eq(canSubmit('uploading'), true)
  eq(canSubmit('failed'), true)
  eq(canSubmit('ready'), false)
  eq(canSubmit('queued'), false)
})

Deno.test('resumo do resultado', () => {
  eq(summarize(null), null)
  eq(summarize({ meta: { concurso: 'GCM', banca: 'FGV' }, disciplinas: [{ grupos: [{ topicos: [1, 2] }, { topicos: [3] }] }, { grupos: [] }] }), { concurso: 'GCM', banca: 'FGV', disciplinas: 2, assuntos: 3 })
})

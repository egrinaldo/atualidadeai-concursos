import assert from 'node:assert/strict'
import { test } from 'node:test'
import { composeJob, pendingDaily, redoDate } from '../src/jobs/compose.ts'
import { justRedone } from '../src/jobs/render.ts'
import type { JobContext } from '../src/jobs/types.ts'

const TODAY = '2026-12-16'
type Row = Record<string, unknown>

/** Banco falso com as consultas da montagem; guarda tudo o que foi gravado. */
function fakeCtx(analysed: number, editions: Row[]) {
  const writes: { table: string; op: string; row?: unknown }[] = []
  const at = new Date().toISOString()
  const tables: Record<string, Row[]> = {
    app_settings: [{ key: 'pipeline.pilot_states', value: ['BA', 'CE', 'SE'] }],
    editions,
    news_clusters: Array.from({ length: analysed }, (_, i) => ({
      id: `c${i}`, title: `Assunto ${i}`, status: 'analyzed', scope: 'nacional', state: null, relevance: 'alta', relevance_score: 80, verification_status: 'corroborada', needs_review: false, source_count: 3,
      first_seen_at: at, last_seen_at: at, news: [{ news_sources: { reliability_level: 5 } }],
      news_analyses: [{ id: `a${i}`, status: 'valid', generated_at: at, editorial_title: ['Banco Central mantém juros', 'Senado aprova reforma', 'Vacina chega aos postos', 'Censo escolar divulgado'][i], summary: ['selic inflação copom', 'votação plenário tributária', 'saúde imunização campanha', 'matrículas educação inep'][i] }],
    })),
  }
  const from = (table: string) => {
    let out = tables[table] ?? []
    const one = () => Promise.resolve({ data: out[0] ?? null, error: null })
    const b: Record<string, unknown> = {
      eq: (k: string, v: unknown) => ((out = k.includes('.') ? out : out.filter((r) => r[k] === v)), b),
      in: (k: string, vs: unknown[]) => ((out = k.includes('.') ? out : out.filter((r) => vs.includes(r[k]))), b),
      maybeSingle: one, single: one,
      then: (res: (x: unknown) => unknown) => Promise.resolve({ data: out, error: null }).then(res),
    }
    for (const k of ['select', 'limit', 'order', 'range', 'gte', 'lt', 'lte', 'gt', 'neq', 'not']) b[k] = () => b
    for (const op of ['update', 'insert', 'delete']) b[op] = (row?: unknown) => (writes.push({ table, op, row }), b)
    return b
  }
  const log = { info() {}, warn() {}, error() {}, child: () => log }
  return { ctx: { db: { from }, log } as unknown as JobContext, writes }
}
const eds = () => [
  { id: 'ba', edition_type: 'diaria', reference_date: TODAY, state: 'BA', status: 'published' },
  { id: 'ce', edition_type: 'diaria', reference_date: TODAY, state: 'CE', status: 'in_review' },
  { id: 'se', edition_type: 'diaria', reference_date: TODAY, state: 'SE', status: 'failed' },
]
const job = { payload: { stage: 'refazer', referenceDate: TODAY } }

test('refazer só das 06h às 18h de Brasília, sempre a diária de hoje', () => {
  assert.equal(redoDate(new Date('2026-12-16T08:59:00Z')), null)
  assert.equal(redoDate(new Date('2026-12-16T09:00:00Z')), TODAY)
  assert.equal(redoDate(new Date('2026-12-16T18:30:00Z')), TODAY) // depois do meio-dia ainda é a de hoje
  assert.equal(redoDate(new Date('2026-12-16T21:00:00Z')), null)
  assert.equal(redoDate(new Date('2026-12-17T01:12:00Z')), null)
})

test('pendentes: só reprovada/vazia; publicada e em revisão pelo editor ficam de fora', async () => {
  assert.deepEqual(await pendingDaily(fakeCtx(0, eds()).ctx, TODAY), ['SE'])
})

test('refazer com menos de 3 assuntos não grava nada: a edição segue reprovada', async () => {
  const { ctx, writes } = fakeCtx(2, eds())
  const r = await composeJob(job, ctx)
  assert.match(String((r.editions as Row[])[0].skipped), /2 assunto/)
  assert.deepEqual(writes, [])
})

test('refazer com assuntos suficientes monta só o estado reprovado', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const { ctx, writes } = fakeCtx(4, eds())
  const r = await composeJob(job, ctx)
  assert.deepEqual((r.editions as Row[]).map((e) => e.state), ['SE'])
  const saved = writes.find((w) => w.table === 'editions')!.row as { status: string; summary: { refeita_em?: string } }
  assert.equal(saved.status, 'in_review')
  assert.ok(justRedone(saved.summary))
  const items = writes.find((w) => w.table === 'edition_items' && w.op === 'insert')!.row as Row[]
  assert.ok(items.length >= 3 && items.every((i) => i.edition_id === 'se'))
})

test('nada pendente: não faz nada', async () => {
  const { ctx, writes } = fakeCtx(4, eds().slice(0, 2))
  assert.equal((await composeJob(job, ctx)).noop, true)
  assert.deepEqual(writes, [])
})

test('geração da refeita não pega edição em ajuste pelo editor', () => {
  const now = Date.parse('2026-12-16T12:00:00Z')
  assert.equal(justRedone({}, now), false)
  assert.equal(justRedone(null, now), false)
  assert.equal(justRedone({ refeita_em: '2026-12-16T11:30:00Z' }, now), true)
  assert.equal(justRedone({ refeita_em: '2026-12-16T09:30:00Z' }, now), false)
})

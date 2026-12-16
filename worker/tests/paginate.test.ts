import assert from 'node:assert/strict'
import { test } from 'node:test'
import { selectByTime } from '../src/db/paginate.ts'

const NOW = Date.parse('2026-12-16T09:00:00Z')
const H = 3_600_000
type Row = { id: string; at: number }
// Linhas em ordem embaralhada de id, incluindo datas exatamente na fronteira das faixas
const rows: Row[] = Array.from({ length: 500 }, (_, i) => ({ id: String((i * 7919) % 500).padStart(4, '0'), at: NOW - i * H * 0.25 }))
const since = new Date(NOW - 100 * H).toISOString()
const expected = rows.filter((r) => r.at >= Date.parse(since)).map((r) => r.id).sort()

function source(fail?: (hours: number, call: number) => string | null) {
  let calls = 0
  return async ({ from, to }: { from: string; to: string | null }, first: number, last: number) => {
    const a = Date.parse(from)
    const b = to ? Date.parse(to) : Infinity
    const message = fail?.(((to ? b : NOW) - a) / H, ++calls)
    if (message) return { data: null, error: { message } }
    return { data: rows.filter((r) => r.at >= a && r.at < b).sort((x, y) => x.id.localeCompare(y.id)).slice(first, last + 1), error: null }
  }
}
const opts = { now: NOW, pageSize: 10, sleep: async () => {} }

test('faixas de tempo: mesmas linhas, sem perda nem repetição, ordenadas por id', async () => {
  assert.deepEqual((await selectByTime(source(), since, opts)).map((r) => r.id), expected)
})

test('tempo limite do banco: divide a faixa e ainda traz tudo', async () => {
  const q = source((hours) => (hours > 4 ? 'canceling statement due to statement timeout' : null))
  assert.deepEqual((await selectByTime(q, since, opts)).map((r) => r.id), expected)
})

test('queda passageira: tenta de novo', async () => {
  const q = source((_h, call) => (call === 2 ? 'TypeError: fetch failed' : null))
  assert.deepEqual((await selectByTime(q, since, opts)).map((r) => r.id), expected)
})

test('falha persistente ou erro de consulta: lança erro, nunca devolve parcial', async () => {
  await assert.rejects(selectByTime(source(() => 'canceling statement due to statement timeout'), since, opts), /statement timeout/)
  let n = 0
  await assert.rejects(selectByTime(source(() => (n++, 'column x does not exist')), since, opts), /does not exist/)
  assert.equal(n, 1)
})

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

/**
 * Busca todas as linhas em páginas (a API do Supabase devolve no máximo 1.000 por consulta e corta o resto
 * sem avisar). A consulta precisa ter ordenação estável (ex.: .order('id')).
 */
export async function selectAll<T>(page: (from: number, to: number) => Page<T>, opts: { pageSize?: number; max?: number } = {}): Promise<T[]> {
  const size = opts.pageSize ?? 1000
  const max = opts.max ?? 20_000
  const out: T[] = []
  for (let from = 0; from < max; from += size) {
    const { data, error } = await page(from, Math.min(from + size, max) - 1)
    if (error) throw new Error(error.message)
    out.push(...(data ?? []))
    if (!data || data.length < size) break
  }
  return out
}

type Keyed = { id: string }
type Slice<T> = (range: { from: string; to: string | null }, first: number, last: number) => Page<T>

/** Erro passageiro de leitura: tempo limite do banco ou queda de rede/gateway. */
export const isTransient = (message: string) => /statement timeout|fetch failed|timed? ?out|ECONNRESET|socket|50[234]|bad gateway|service unavailable/i.test(message)

/**
 * Lê tudo desde `since` em faixas de tempo curtas, em vez de paginar a tabela inteira: cada consulta usa o índice
 * da data e ordena poucas linhas (paginar fundo por id estourava o tempo limite do banco em 14–16/12/2026).
 * Faixa que ainda estoura o limite é dividida ao meio; na faixa mínima, espera e tenta de novo.
 * Devolve exatamente as mesmas linhas, ordenadas por id. Nunca devolve resultado parcial: se não der, lança erro.
 * A consulta deve filtrar `>= from`, `< to` (quando houver), e ordenar por id.
 */
export async function selectByTime<T extends Keyed>(
  query: Slice<T>,
  since: string,
  opts: { now?: number; sliceHours?: number; minSliceMinutes?: number; retries?: number; pageSize?: number; sleep?: (ms: number) => Promise<unknown> } = {},
): Promise<T[]> {
  const now = opts.now ?? Date.now()
  const slice = (opts.sliceHours ?? 12) * 3_600_000
  const min = (opts.minSliceMinutes ?? 45) * 60_000
  const retries = opts.retries ?? 3
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)))
  const iso = (ms: number) => new Date(ms).toISOString()
  const rows = new Map<string, T>()

  const read = async (a: number, b: number | null): Promise<void> => {
    for (let attempt = 1; ; attempt++) {
      try {
        const part = await selectAll<T>((f, l) => query({ from: iso(a), to: b === null ? null : iso(b) }, f, l), { pageSize: opts.pageSize, max: Infinity })
        for (const r of part) rows.set(r.id, r)
        return
      } catch (e) {
        const message = (e as Error).message
        if (!isTransient(message)) throw e
        const end = b ?? now
        if (/statement timeout/i.test(message) && end - a > min) {
          const mid = a + Math.floor((end - a) / 2)
          await read(a, mid)
          return read(mid, b)
        }
        if (attempt > retries) throw e
        await sleep(2_000 * 2 ** (attempt - 1))
      }
    }
  }

  let a = Date.parse(since)
  for (; a + slice < now; a += slice) await read(a, a + slice)
  await read(a, null) // última faixa sem fim: inclui o que chegou durante a leitura
  return [...rows.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}

/**
 * PLANO DE ASSINATURA
 * ---------------------------------------------------------------------
 * Oferta definida pelo responsável: plano único, mensal, R$ 29,90 (preço de produção desde 11/11/2026; antes, na fase
 * de testes, R$ 10,00 e R$ 9,99). Black Friday (até 29/11/2026): R$ 9,90/mês garantido. Desde 08/12/2026: preço
 * promocional de R$ 19,99/mês, garantido nas renovações, sem data de fim (ver `promo`).
 *
 * Na Subetapa 5 o plano passa a ser lido da tabela `plans` do Supabase
 * (preço configurável pelo banco) e este arquivo vira apenas o valor
 * padrão exibido caso o banco esteja indisponível.
 *
 * Valores em centavos para evitar erros de arredondamento.
 */
export type BillingPeriod = 'monthly'

export type Plan = {
  /** Igual a plans.code no banco (usado na URL de contratação). */
  code: string
  id: BillingPeriod
  name: string
  description: string
  priceCents: number
  months: number
  /** Sufixo curto exibido após o preço (ex.: "/mês"). */
  priceSuffix: string
}

/** Mude para `true` se voltar a exibir valores provisórios. */
export const PLAN_PRICES_ARE_EXAMPLES = false

export const plan: Plan = {
  code: 'mensal',
  id: 'monthly',
  name: 'Assinatura mensal',
  description: 'Acesso completo a todos os materiais, com renovação automática todo mês.',
  priceCents: 2990,
  months: 1,
  priceSuffix: '/mês',
}

/** Recursos incluídos na assinatura. */
export const planFeatures = [
  'PDF diário de atualidades',
  'Compilado semanal em PDF',
  'Compilado mensal em PDF',
  'Atualidades do seu estado',
  'Destaques nacionais e internacionais',
  'Conteúdo com foco em concursos públicos',
]

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Ex.: "R$ 29,90/mês" */
export function planPriceLabel(p: Plan = plan): string {
  return `${formatBRL(p.priceCents)}${p.priceSuffix}`
}

/**
 * PREÇO PROMOCIONAL (decisão do responsável, 08/12/2026)
 * Quem assinar paga R$ 19,99/mês em todas as renovações (preço garantido enquanto mantiver a assinatura), sem data de
 * fim. O preço normal do plano continua R$ 29,90 (`plan.priceCents`); se a promoção ganhar prazo, preencha `endsAt` e
 * os textos passam a mostrar a data e a desligar sozinhos.
 * Mesmo valor na tabela `plans` (intro_price / intro_label / intro_until), que é quem define o que o Mercado Pago cobra.
 * (Black Friday 2026: R$ 9,90 até 29/11; quem assinou nela mantém R$ 9,90.)
 */
export const promo: { label: string; introCents: number; endsAt: string | null; lastDayLabel: string | null } = {
  label: 'Preço promocional',
  introCents: 1999,
  /** Fim exclusivo (ISO), ou null para sem data de fim. */
  endsAt: null,
  /** Último dia, para os textos (quando houver prazo). */
  lastDayLabel: null,
}

export function promoActive(now: Date = new Date()): boolean {
  return promo.endsAt === null || now < new Date(promo.endsAt)
}

/** Ex.: "R$ 19,99/mês (preço garantido)" na promoção, senão "R$ 29,90/mês". */
export function offerLabel(now: Date = new Date()): string {
  return promoActive(now) ? `${formatBRL(promo.introCents)}${plan.priceSuffix} (preço garantido)` : planPriceLabel()
}

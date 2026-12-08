import { formatBRL, plan, promo, promoActive } from '@/content/plans'

/** Faixa da promoção no topo do site (some sozinha se a promoção tiver prazo e ele acabar). */
export function PromoBar() {
  if (!promoActive()) return null
  const dias = promo.endsAt ? Math.max(0, Math.ceil((new Date(promo.endsAt).getTime() - Date.now()) / 86_400_000)) : null
  const prazo = dias === null ? null : dias <= 1 ? 'termina hoje' : `termina em ${dias} dias`
  return (
    <a
      href="/#planos"
      className="block bg-signal-400 px-4 py-2 text-center text-xs font-bold text-navy-950 transition-colors hover:bg-signal-300 sm:text-sm"
    >
      <span className="tracking-[0.15em] uppercase">{promo.label}</span>
      <span className="mx-2" aria-hidden>
        ·
      </span>
      {formatBRL(promo.introCents)}/mês garantido nas renovações
      <span className="hidden sm:inline">
        {promo.lastDayLabel ? ` para quem assinar até ${promo.lastDayLabel} (depois, ${formatBRL(plan.priceCents)}/mês)` : ' para quem assinar agora'}
      </span>
      <span className="mx-2" aria-hidden>
        ·
      </span>
      {prazo && `${prazo} `}
      <span className="underline underline-offset-2">Garantir →</span>
    </a>
  )
}

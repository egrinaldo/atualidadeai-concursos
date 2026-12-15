/**
 * Tag do Google (Google Ads) e eventos de conversão.
 *
 * Carregado por código (não por <script> inline) porque a CSP do site não
 * permite scripts inline. Só roda em produção, no domínio oficial: em
 * preview/local nenhum dado vai para o Google e nenhuma conversão é contada.
 */

const TAG_ID = 'GTM-5BWPBW9R'
const ADS_ID = 'AW-18636703010'
const CONV_ASSINATURA = `${ADS_ID}/g6ZtCMDbks0dEKKK1rZF`
const CONV_CADASTRO = `${ADS_ID}/_4pXCMPbks0dEKKK1rZF`

type Gtag = (...args: unknown[]) => void
declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: Gtag
  }
}

function ativo(): boolean {
  if (typeof window === 'undefined') return false
  return /(^|\.)atualidadeaiconcursos\.com\.br$/.test(window.location.hostname)
}

let iniciado = false

export function initGoogleTag(): void {
  if (iniciado || !ativo()) return
  iniciado = true
  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments)
  }
  window.gtag('js', new Date())
  window.gtag('config', TAG_ID)
  window.gtag('config', ADS_ID)
  const s = document.createElement('script')
  s.async = true
  s.src = `https://www.googletagmanager.com/gtag/js?id=${TAG_ID}`
  document.head.appendChild(s)
}

function umaVez(chave: string): boolean {
  try {
    const k = `gads:${chave}`
    if (localStorage.getItem(k)) return false
    localStorage.setItem(k, '1')
  } catch {
    /* armazenamento indisponível: segue; o transaction_id evita duplicar no Google */
  }
  return true
}

/** Assinatura paga confirmada pelo Mercado Pago (status real do banco). */
export function trackAssinatura(transactionId: string, valor: number): void {
  if (!ativo() || !window.gtag || !umaVez(`assinatura:${transactionId}`)) return
  window.gtag('event', 'conversion', {
    send_to: CONV_ASSINATURA,
    value: valor,
    currency: 'BRL',
    transaction_id: transactionId,
  })
}

/** Conta gratuita criada (secundária: observação, não otimiza lances). */
export function trackCadastro(): void {
  if (!ativo() || !window.gtag) return
  window.gtag('event', 'conversion', { send_to: CONV_CADASTRO })
}

/**
 * Tag do Google (Google Ads) e eventos de conversão.
 *
 * Carregado por código (não por <script> inline) porque a CSP do site não
 * permite scripts inline. Só roda em produção, no domínio oficial: em
 * preview/local nenhum dado vai para o Google e nenhuma conversão é contada.
 *
 * LGPD: nada do Google é carregado antes de o visitante aceitar os cookies
 * de medição no aviso (CookieBanner). Recusar ou não responder = nada é enviado.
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

export type Consentimento = 'granted' | 'denied'
const CHAVE_CONSENTIMENTO = 'cookies-consentimento'
export const EVENTO_ABRIR_COOKIES = 'atualidadeai:abrir-cookies'
export const EVENTO_COOKIES_ESCOLHIDOS = 'atualidadeai:cookies-escolhidos'

export function getConsentimento(): Consentimento | null {
  try {
    const v = localStorage.getItem(CHAVE_CONSENTIMENTO)
    return v === 'granted' || v === 'denied' ? v : null
  } catch {
    return null
  }
}

export function setConsentimento(v: Consentimento): void {
  try {
    localStorage.setItem(CHAVE_CONSENTIMENTO, v)
  } catch {
    /* sem armazenamento: vale só para esta visita */
  }
  window.dispatchEvent(new Event(EVENTO_COOKIES_ESCOLHIDOS))
  if (v === 'granted') initGoogleTag()
  else if (window.gtag) {
    window.gtag('consent', 'update', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' })
  }
}

export function abrirPreferenciasDeCookies(): void {
  window.dispatchEvent(new Event(EVENTO_ABRIR_COOKIES))
}

let iniciado = false

/** Carrega a tag apenas se o visitante já aceitou os cookies de medição. */
export function initGoogleTag(): void {
  if (iniciado || !ativo() || getConsentimento() !== 'granted') return
  iniciado = true
  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments)
  }
  window.gtag('consent', 'default', {
    ad_storage: 'granted',
    ad_user_data: 'granted',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  })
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
  if (!ativo() || !window.gtag || getConsentimento() !== 'granted' || !umaVez(`assinatura:${transactionId}`)) return
  window.gtag('event', 'conversion', {
    send_to: CONV_ASSINATURA,
    value: valor,
    currency: 'BRL',
    transaction_id: transactionId,
  })
}

/** Conta gratuita criada (secundária: observação, não otimiza lances). */
export function trackCadastro(): void {
  if (!ativo() || !window.gtag || getConsentimento() !== 'granted') return
  window.gtag('event', 'conversion', { send_to: CONV_CADASTRO })
}

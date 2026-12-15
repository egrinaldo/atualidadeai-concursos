import { useEffect, useState } from 'react'
import { Button } from '@/components/ui'
import { EVENTO_ABRIR_COOKIES, getConsentimento, setConsentimento, type Consentimento } from '@/lib/googleAds'

/**
 * Aviso de cookies (LGPD). Aparece até o visitante escolher; a escolha fica
 * salva no navegador e pode ser revista pelo link "Cookies" do rodapé.
 * Só os cookies de medição de anúncios (Google Ads) dependem do aceite.
 */
export function CookieBanner() {
  const [aberto, setAberto] = useState(() => getConsentimento() === null)

  useEffect(() => {
    const abrir = () => setAberto(true)
    window.addEventListener(EVENTO_ABRIR_COOKIES, abrir)
    return () => window.removeEventListener(EVENTO_ABRIR_COOKIES, abrir)
  }, [])

  if (!aberto) return null

  const escolher = (v: Consentimento) => {
    setConsentimento(v)
    setAberto(false)
  }

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Aviso de cookies"
      className="fixed inset-x-3 bottom-3 z-[80] mx-auto max-w-3xl rounded-2xl border border-white/10 bg-navy-900/95 p-4 shadow-2xl backdrop-blur sm:inset-x-6 sm:bottom-6 sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <p className="text-sm leading-relaxed text-slate-300">
          Usamos cookies essenciais para o site funcionar e, se você permitir, cookies do Google Ads para medir se nossos
          anúncios funcionam. Não vendemos seus dados.{' '}
          <a href="/privacidade#dados" className="font-semibold text-brand-300 hover:text-white">
            Saiba mais
          </a>
        </p>
        <div className="flex shrink-0 gap-2">
          <Button variant="ghost" size="sm" onClick={() => escolher('denied')}>
            Só essenciais
          </Button>
          <Button size="sm" onClick={() => escolher('granted')}>
            Aceitar
          </Button>
        </div>
      </div>
    </div>
  )
}

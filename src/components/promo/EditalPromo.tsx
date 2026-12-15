import { useEffect, useRef, useState } from 'react'
import { EVENTO_COOKIES_ESCOLHIDOS, getConsentimento } from '@/lib/googleAds'
import { Button, Icon } from '@/components/ui'
import { getSession } from '@/lib/auth'

/** Pop-up de lançamento do edital verticalizado (aparece uma vez por navegador, na página inicial). */
const KEY = 'aai:promo-edital-v1'

function jaViu() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return true // sem armazenamento: não insistir a cada visita
  }
}
function marcar() {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    /* ignorar */
  }
}

export function EditalPromo() {
  const [open, setOpen] = useState(false)
  const [logado, setLogado] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    // Não atrapalha quem veio direto para contratar
    if (jaViu() || new URLSearchParams(window.location.search).has('plano')) return
    let vivo = true
    let t: ReturnType<typeof setTimeout> | undefined
    const agendar = (ms: number) => {
      t = setTimeout(async () => {
        const s = await getSession().catch(() => null)
        if (!vivo) return
        setLogado(!!s)
        setOpen(true)
      }, ms)
    }
    // Espera o visitante responder o aviso de cookies para não sobrepor os dois
    const aposCookies = () => agendar(600)
    if (getConsentimento() !== null) agendar(1200)
    else window.addEventListener(EVENTO_COOKIES_ESCOLHIDOS, aposCookies, { once: true })
    return () => {
      vivo = false
      if (t) clearTimeout(t)
      window.removeEventListener(EVENTO_COOKIES_ESCOLHIDOS, aposCookies)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])

  function fechar() {
    marcar()
    setOpen(false)
  }

  if (!open) return null

  const itens = [
    'Envie o PDF do edital e o cargo: a IA organiza todas as disciplinas e assuntos.',
    'Plano semanal até a prova, feito para as horas que você tem em cada dia.',
    'Revisões em 1, 7 e 30 dias, questões do dia e acompanhamento do seu progresso.',
    'Funciona no computador, no tablet e no celular.',
  ]

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-navy-950/80 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={fechar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="promo-edital-titulo"
        className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-brand-400/30 bg-navy-900 p-6 shadow-2xl sm:max-w-lg sm:rounded-3xl sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <button ref={closeRef} type="button" onClick={fechar} className="absolute top-3 right-3 rounded-lg p-2 text-slate-400 hover:text-white" aria-label="Fechar">
          <Icon name="close" className="size-5" />
        </button>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-signal-400/15 px-3 py-1 text-xs font-bold tracking-wide text-signal-300 uppercase">
          <Icon name="sparkles" className="size-3.5" /> Novidade
        </span>
        <h2 id="promo-edital-titulo" className="mt-3 font-display text-2xl leading-tight font-bold text-white sm:text-[1.65rem]">
          Edital verticalizado com IA: <span className="text-signal-300">o primeiro é grátis</span>
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">Transforme o edital do seu concurso em um plano de estudos personalizado para a sua rotina.</p>
        <ul className="mt-4 space-y-2.5">
          {itens.map((t) => (
            <li key={t} className="flex gap-2.5 text-sm text-slate-200">
              <Icon name="check" className="mt-0.5 size-4 shrink-0 text-success-400" />
              <span>{t}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs leading-relaxed text-slate-400">
          Com o cadastro gratuito você verticaliza <b className="text-slate-200">1 edital</b>. Assinando, tem editais ilimitados e acesso a todo o AtualidadeAI Concursos.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Button href={logado ? '/conta#edital' : '/cadastro?origem=edital'} className="w-full" onClick={marcar}>
            {logado ? 'Verticalizar meu edital' : 'Criar conta grátis e verticalizar'}
            <Icon name="arrowRight" className="size-4" />
          </Button>
          {!logado && (
            <Button href="/entrar?next=%2Fconta%23edital" variant="ghost" className="w-full" onClick={marcar}>
              Já tenho conta
            </Button>
          )}
          <button type="button" onClick={fechar} className="py-1 text-xs text-slate-500 hover:text-slate-300">
            Agora não
          </button>
        </div>
      </div>
    </div>
  )
}

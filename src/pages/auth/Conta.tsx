import { useEffect, useRef, useState } from 'react'
import { Alert } from '@/components/forms/Alert'
import { DocumentsPanel } from '@/components/account/DocumentsPanel'
import { EditalPanel } from '@/components/account/EditalPanel'
import { PrivacyPanel } from '@/components/account/PrivacyPanel'
import { SubscriptionPanel } from '@/components/billing/SubscriptionPanel'
import { Badge, Button, Container, Icon, Logo } from '@/components/ui'
import { cn } from '@/utils/cn'
import { ufName } from '@/data/ufs'
import { useSession } from '@/hooks/useSession'
import { isAdmin } from '@/lib/admin'
import { loadBilling } from '@/lib/billing'
import { signOut } from '@/lib/auth'
import { getSupabase } from '@/lib/supabase'
import type { Profile } from '@/types/database'

/**
 * Área do assinante: assinatura, informativos entregues (Subetapa 2.8) e dados da conta.
 */
const TAB_IDS = ['inicio', 'edital', 'assinatura', 'dados'] as const
type Tab = (typeof TAB_IDS)[number]

export function Conta() {
  const { session, loading } = useSession()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fetched, setFetched] = useState(false)
  // null = verificando; sem assinatura ativa a conta mostra só o edital verticalizado + a assinatura
  const [assinante, setAssinante] = useState<boolean | null>(null)
  // null = verificando; administradores são levados ao painel
  const [admin, setAdmin] = useState<boolean | null>(null)
  // Evita que o fim da sessão (logout) dispare o redirecionamento para o login
  const leaving = useRef(false)

  useEffect(() => {
    if (loading) return
    if (!session) {
      if (!leaving.current) window.location.replace('/entrar?next=/conta')
      return
    }
    // Administrador não é assinante: a área dele é o painel.
    isAdmin(session.user.id).then((yes) => {
      if (yes) window.location.replace('/admin')
      setAdmin(yes)
    })
    loadBilling()
      .then((b) => setAssinante(b.subscription?.status === 'active'))
      .catch(() => setAssinante(false))
    const supabase = getSupabase()
    supabase
      .from('profiles')
      .select('*')
      .eq('id', session.user.id)
      .maybeSingle()
      .then((p) => {
        if (p.error) setError('Não foi possível carregar seus dados. Atualize a página.')
        setProfile(p.data)
        setFetched(true)
      })
  }, [session, loading])

  async function logout() {
    leaving.current = true
    await signOut()
    window.location.assign('/')
  }

  useEffect(() => {
    document.title = 'Minha conta · AtualidadeAI Concursos'
  }, [])

  // Abas: ?aba=… ou âncoras antigas (#edital, #assinatura) vindas do pop-up e dos avisos
  const [tab, setTab] = useState<Tab>(() => {
    const q = new URLSearchParams(window.location.search).get('aba') || window.location.hash.slice(1)
    return (TAB_IDS as readonly string[]).includes(q) ? (q as Tab) : 'inicio'
  })
  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.slice(1)
      if ((TAB_IDS as readonly string[]).includes(h)) setTab(h as Tab)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  function selectTab(t: Tab) {
    setTab(t)
    const url = new URL(window.location.href)
    url.hash = ''
    url.searchParams.set('aba', t)
    window.history.replaceState(null, '', url)
    window.scrollTo({ top: 0 })
  }

  if (loading || !session || !fetched || admin !== false || assinante === null) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Carregando">
        <span className="size-8 animate-spin rounded-full border-2 border-brand-400/30 border-t-brand-400" />
      </div>
    )
  }

  const firstName = profile?.full_name.split(' ')[0] ?? ''
  // Conta gratuita: só o edital verticalizado (1 edital) e a contratação; assinante: tudo
  const tabs: { id: Tab; label: string }[] = assinante
    ? [
        { id: 'inicio', label: 'Informativos' },
        { id: 'edital', label: 'Edital verticalizado' },
        { id: 'assinatura', label: 'Assinatura' },
        { id: 'dados', label: 'Meus dados' },
      ]
    : [
        { id: 'inicio', label: 'Edital verticalizado' },
        { id: 'assinatura', label: 'Assinar' },
        { id: 'dados', label: 'Meus dados' },
      ]
  const atual: Tab = !assinante && tab === 'edital' ? 'inicio' : tabs.some((t) => t.id === tab) ? tab : 'inicio'
  const mostraEdital = (!assinante && atual === 'inicio') || (assinante && atual === 'edital')

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-navy-950/90 backdrop-blur">
        <Container className="flex h-16 items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <a href="/" aria-label="Ir para o site">
              <Logo />
            </a>
            <span className="hidden sm:block">
              <Badge tone={assinante ? 'signal' : 'brand'}>{assinante ? 'Assinante' : 'Conta gratuita'}</Badge>
            </span>
          </div>
          <div className="flex items-center gap-1">
            <span className="mr-2 hidden truncate text-sm text-slate-400 md:inline">{session.user.email}</span>
            <Button href="/" variant="ghost" size="sm">
              Ver site
            </Button>
            <Button variant="ghost" size="sm" onClick={logout}>
              Sair
            </Button>
          </div>
        </Container>
        <Container>
          <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Seções da conta">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTab(t.id)}
                aria-current={atual === t.id ? 'page' : undefined}
                className={cn(
                  'shrink-0 border-b-2 px-4 py-3 text-sm font-semibold transition-colors',
                  atual === t.id ? 'border-brand-400 text-white' : 'border-transparent text-slate-400 hover:text-white',
                )}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </Container>
      </header>

      <main className="py-8">
        <Container className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">{firstName ? `Olá, ${firstName}!` : 'Minha conta'}</h1>
            <p className="mt-1 text-sm text-slate-400">
              {assinante ? 'Área do assinante' : 'Sua conta gratuita: verticalize 1 edital sem pagar nada. Assine para liberar tudo.'}
            </p>
          </div>
          {error && <Alert tone="error">{error}</Alert>}

          {mostraEdital && (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
              <Painel>
                <EditalPanel />
              </Painel>
              {!assinante ? (
                <aside className="space-y-3 rounded-2xl border border-signal-400/25 bg-signal-400/[0.05] p-5">
                  <p className="text-xs font-bold tracking-wide text-signal-300 uppercase">Acesso completo</p>
                  <h2 className="font-display text-lg font-bold text-white">Libere todo o AtualidadeAI Concursos</h2>
                  <ul className="space-y-2 text-sm text-slate-300">
                    {['Informativo diário de atualidades do seu estado, do Brasil e do mundo', 'Questões comentadas e compilados semanais e mensais', 'Editais verticalizados ilimitados'].map((t) => (
                      <li key={t} className="flex gap-2">
                        <Icon name="check" className="mt-0.5 size-4 shrink-0 text-success-400" />
                        {t}
                      </li>
                    ))}
                  </ul>
                  <Button className="w-full" onClick={() => selectTab('assinatura')}>
                    Assinar agora
                  </Button>
                </aside>
              ) : (
                <aside className="rounded-2xl border border-white/10 bg-navy-900/70 p-5 text-sm text-slate-400">
                  <p className="font-semibold text-white">Como funciona</p>
                  <p className="mt-2">Envie o PDF e o cargo; quando o edital ficar pronto, responda o questionário e baixe o arquivo de estudos. Ele funciona sem internet, no computador e no celular.</p>
                </aside>
              )}
            </div>
          )}

          {assinante && atual === 'inicio' && (
            <Painel>
              <DocumentsPanel />
            </Painel>
          )}

          {atual === 'assinatura' && (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
              <Painel>
                <div className="space-y-4">
                  {!assinante && (
                    <div>
                      <h2 className="font-display text-lg font-bold text-white">Acesso completo ao AtualidadeAI Concursos</h2>
                      <p className="mt-1 text-sm text-slate-400">Assine para receber todos os dias o informativo com as atualidades do seu estado, do Brasil e do mundo, com questões comentadas, e gerar editais verticalizados ilimitados.</p>
                    </div>
                  )}
                  <SubscriptionPanel accountEmail={session.user.email ?? ''} />
                </div>
              </Painel>
              <aside className="rounded-2xl border border-white/10 bg-navy-900/70 p-5 text-sm text-slate-400">
                <p className="font-semibold text-white">Pagamento seguro</p>
                <p className="mt-2">O pagamento é feito no Mercado Pago. Você pode cancelar quando quiser, aqui mesmo nesta aba.</p>
              </aside>
            </div>
          )}

          {atual === 'dados' && (
            <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
              <Painel>
                <section aria-labelledby="dados-title">
                  <h2 id="dados-title" className="text-base font-semibold">
                    Seus dados
                  </h2>
                  <dl className="mt-3 divide-y divide-white/8 rounded-2xl border border-white/10 text-sm">
                    {[
                      ['Nome', profile?.full_name || '—'],
                      ['E-mail', session.user.email ?? '—'],
                      ['Estado', profile?.state ? ufName(profile.state) : '—'],
                    ].map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-4 px-4 py-3">
                        <dt className="text-slate-400">{k}</dt>
                        <dd className="text-right break-all text-slate-100">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              </Painel>
              <Painel>
                <PrivacyPanel
                  onLeaving={() => {
                    leaving.current = true
                  }}
                />
              </Painel>
            </div>
          )}
        </Container>
      </main>
    </div>
  )
}

function Painel({ children }: { children: React.ReactNode }) {
  return <section className="min-w-0 rounded-2xl border border-white/10 bg-navy-900/70 p-5 sm:p-6">{children}</section>
}

import { useEffect, useRef, useState } from 'react'
import { Alert } from '@/components/forms/Alert'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { DocumentsPanel } from '@/components/account/DocumentsPanel'
import { EditalPanel } from '@/components/account/EditalPanel'
import { PrivacyPanel } from '@/components/account/PrivacyPanel'
import { SubscriptionPanel } from '@/components/billing/SubscriptionPanel'
import { Button, Icon } from '@/components/ui'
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

  // Links do pop-up e do aviso de cota (#edital, #assinatura): rola até a seção depois de carregar
  useEffect(() => {
    if (assinante === null || !fetched) return
    const id = window.location.hash.slice(1)
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
  }, [assinante, fetched])

  if (loading || !session || !fetched || admin !== false || assinante === null) {
    return (
      <AuthLayout title="Minha conta">
        <p className="text-slate-400" role="status">
          Carregando…
        </p>
      </AuthLayout>
    )
  }

  const firstName = profile?.full_name.split(' ')[0] ?? ''

  return (
    <AuthLayout title={firstName ? `Olá, ${firstName}!` : 'Minha conta'} subtitle={assinante ? 'Área do assinante' : 'Sua conta gratuita'} wide={false}>
      <div className="space-y-6">
        {error && <Alert tone="error">{error}</Alert>}

        {assinante ? (
          <>
            <div id="assinatura" className="scroll-mt-24">
              <SubscriptionPanel accountEmail={session.user.email ?? ''} />
            </div>
            <DocumentsPanel />
            <div id="edital" className="scroll-mt-24">
              <EditalPanel />
            </div>
          </>
        ) : (
          <>
            {/* Cadastro gratuito: acesso só ao edital verticalizado (1 edital) e à contratação */}
            <div id="edital" className="scroll-mt-24">
              <EditalPanel />
            </div>
            <section id="assinatura" aria-labelledby="completo-title" className="scroll-mt-24 space-y-3 rounded-2xl border border-signal-400/25 bg-signal-400/[0.04] p-4">
              <div>
                <h2 id="completo-title" className="text-base font-semibold">
                  Acesso completo ao AtualidadeAI Concursos
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Assine para receber todos os dias o informativo de atualidades do seu estado, com questões comentadas, e gerar editais verticalizados ilimitados.
                </p>
              </div>
              <SubscriptionPanel accountEmail={session.user.email ?? ''} />
            </section>
          </>
        )}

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

        <PrivacyPanel
          onLeaving={() => {
            leaving.current = true
          }}
        />

        <Button variant="ghost" className="w-full" onClick={logout}>
          <Icon name="arrowRight" className="size-4 rotate-180" />
          Sair da conta
        </Button>
      </div>
    </AuthLayout>
  )
}

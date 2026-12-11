import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert } from '@/components/forms/Alert'
import { TextField } from '@/components/forms/Field'
import { Button } from '@/components/ui'
import { downloadStudyFile, editalApi, loadStudyData, MAX_PDF_MB, sendEdital, type EditalPlan, type EditalQuota, type EditalResult, type StudyProfile } from '@/lib/edital'
import { EditalQuestionario, perfilPadrao } from './EditalQuestionario'

const dateBR = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' })
const STATUS: Record<EditalPlan['status'], string> = {
  uploading: 'Envio não concluído',
  queued: 'Na fila…',
  processing: 'Lendo o edital…',
  ready: 'Pronto',
  failed: 'Não deu certo',
}

/**
 * Edital verticalizado: o aluno envia o PDF do edital e o cargo; a IA organiza disciplinas e assuntos
 * e o aluno baixa um arquivo de estudos com plano por semanas, que funciona no computador e no celular.
 * Assinante: ilimitado. Cadastro gratuito: 1 edital.
 */
export function EditalPanel() {
  const [quota, setQuota] = useState<EditalQuota | null>(null)
  const [plans, setPlans] = useState<EditalPlan[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cargo, setCargo] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [sending, setSending] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [quest, setQuest] = useState<{ plan: { id: string; created_at: string }; result: EditalResult; inicial: StudyProfile } | null>(null)
  const [gerando, setGerando] = useState(false)

  const load = useCallback(async () => {
    const r = await editalApi.status()
    if (!r.ok) return setError(r.message)
    setQuota(r.data.quota)
    setPlans(r.data.plans)
  }, [])
  useEffect(() => {
    load()
  }, [load])

  // Acompanha os editais em processamento (a leitura leva de 1 a 5 minutos)
  const pending = plans?.some((p) => p.status === 'queued' || p.status === 'processing')
  useEffect(() => {
    if (!pending) return
    const t = setInterval(load, 8000)
    return () => clearInterval(t)
  }, [pending, load])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (cargo.trim().length < 2) return setError('Informe o cargo, como aparece no edital.')
    if (!file) return setError('Escolha o PDF do edital.')
    if (!/\.pdf$/i.test(file.name)) return setError('O arquivo precisa ser PDF.')
    if (file.size > MAX_PDF_MB * 1024 * 1024) return setError(`O PDF passa de ${MAX_PDF_MB} MB.`)
    setSending(true)
    const r = await sendEdital(cargo.trim(), file)
    setSending(false)
    if (!r.ok) return setError(r.message)
    setCargo('')
    setFile(null)
    if (fileRef.current) fileRef.current.value = ''
    load()
  }

  // Antes de baixar, o aluno responde o questionário aqui; o arquivo já abre com o plano montado
  async function download(id: string) {
    setBusy(id)
    setError(null)
    const r = await loadStudyData(id)
    setBusy(null)
    if (!r.ok) return setError(r.message)
    setQuest({ plan: r.plan, result: r.result, inicial: perfilPadrao(r.result, r.nome) })
  }

  async function finishQuest(perfil: StudyProfile) {
    if (!quest) return
    setGerando(true)
    const msg = await downloadStudyFile(quest.plan, quest.result, perfil)
    setGerando(false)
    if (msg) return setError(msg)
    setQuest(null)
  }

  async function retry(id: string) {
    setBusy(id)
    const r = await editalApi.submit(id)
    setBusy(null)
    if (!r.ok) setError(r.message)
    load()
  }

  async function remove(id: string) {
    if (!window.confirm('Remover este edital da sua lista? O arquivo que você já baixou continua funcionando.')) return
    setBusy(id)
    const r = await editalApi.remove(id)
    setBusy(null)
    if (!r.ok) setError(r.message)
    load()
  }

  return (
    <section aria-labelledby="edital-title" className="space-y-3">
      {quest && <EditalQuestionario result={quest.result} inicial={quest.inicial} gerando={gerando} onCancel={() => setQuest(null)} onFinish={finishQuest} />}
      <div>
        <h2 id="edital-title" className="text-base font-semibold">
          Edital verticalizado
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          Envie o PDF do edital e o seu cargo. Nossa IA organiza todas as disciplinas e assuntos e você baixa um arquivo de estudos com plano por
          semanas, montado a partir de um questionário sobre a sua rotina, que você responde aqui antes de baixar. Funciona sem internet, no computador e no celular.
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <div>
      {quota && !quota.canCreate ? (
        <div className="rounded-2xl border border-brand-400/30 bg-brand-500/10 p-4 text-sm text-brand-200">
          Você já usou o seu edital gratuito. Com a assinatura, você gera editais verticalizados para quantos concursos quiser.{' '}
          <a href="#assinatura" className="font-semibold text-white underline">
            Assinar agora
          </a>
        </div>
      ) : (
        <form onSubmit={send} className="space-y-3 rounded-2xl border border-white/10 p-4">
          <TextField label="Cargo" placeholder="Ex.: Guarda Civil Municipal" value={cargo} onChange={(e) => setCargo(e.target.value)} maxLength={200} hint="Do jeito que aparece no edital — muitos editais têm vários cargos." />
          <div>
            <label htmlFor="edital-pdf" className="mb-1.5 block text-sm font-medium text-slate-200">
              PDF do edital
            </label>
            <input
              id="edital-pdf"
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-sm file:text-white"
            />
            <p className="mt-1.5 text-xs text-slate-500">Até {MAX_PDF_MB} MB. O PDF é apagado assim que a leitura termina.</p>
          </div>
          <Button type="submit" className="w-full" disabled={sending || !quota}>
            {sending ? 'Enviando…' : 'Gerar meu edital verticalizado'}
          </Button>
          {quota && !quota.subscriber && <p className="text-center text-xs text-slate-500">Sem assinatura: 1 edital gratuito. Assinantes geram quantos quiserem.</p>}
        </form>
      )}

      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Seus editais</p>
      {!plans && !error && (
        <p className="text-sm text-slate-400" role="status">
          Carregando…
        </p>
      )}
      {!!plans?.length && (
        <ul className="divide-y divide-white/8 rounded-2xl border border-white/10 text-sm">
          {plans.map((p) => (
            <li key={p.id} className="space-y-2 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-100">{p.summary?.concurso ?? p.cargo}</p>
                  <p className="text-xs text-slate-400">
                    {p.cargo} · enviado em {dateBR(p.created_at)}
                    {p.summary ? ` · ${p.summary.disciplinas} disciplinas, ${p.summary.assuntos} assuntos` : ''}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.status === 'ready' ? 'bg-success-400/15 text-success-400' : p.status === 'failed' ? 'bg-danger-400/15 text-danger-400' : 'bg-white/8 text-slate-300'}`}
                  role="status"
                >
                  {STATUS[p.status]}
                </span>
              </div>
              {p.status === 'failed' && p.error && <p className="text-xs text-danger-400">{p.error}</p>}
              {(p.status === 'queued' || p.status === 'processing') && <p className="text-xs text-slate-500">A leitura costuma levar de 1 a 5 minutos. Pode sair da página: o resultado fica salvo aqui.</p>}
              <div className="flex flex-wrap gap-2">
                {p.status === 'ready' && (
                  <Button size="sm" disabled={busy === p.id} onClick={() => download(p.id)}>
                    {busy === p.id ? 'Abrindo…' : 'Montar meu plano e baixar'}
                  </Button>
                )}
                {p.status === 'failed' && (
                  <Button size="sm" variant="secondary" disabled={busy === p.id} onClick={() => retry(p.id)}>
                    Tentar de novo
                  </Button>
                )}
                <Button size="sm" variant="ghost" disabled={busy === p.id} onClick={() => remove(p.id)}>
                  Remover
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
        {plans && !plans.length && <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-slate-500">Seus editais aparecem aqui depois do envio.</p>}
      </div>
      </div>
    </section>
  )
}

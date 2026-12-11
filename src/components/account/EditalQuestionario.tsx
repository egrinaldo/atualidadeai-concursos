import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui'
import type { EditalResult, StudyProfile } from '@/lib/editalFile'

/**
 * Questionário do edital verticalizado, respondido no site antes do download.
 * O arquivo de estudos abre com o plano já montado a partir destas respostas
 * (o aluno pode refazer o questionário dentro do arquivo, em "Meu perfil").
 */

const DIAS: { d: number; nome: string }[] = [
  { d: 1, nome: 'Seg' },
  { d: 2, nome: 'Ter' },
  { d: 3, nome: 'Qua' },
  { d: 4, nome: 'Qui' },
  { d: 5, nome: 'Sex' },
  { d: 6, nome: 'Sáb' },
  { d: 0, nome: 'Dom' },
]
const PASSOS = ['Edital', 'Rotina', 'Perfil', 'Disciplinas'] as const

const hoje = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 864e5)
const hLabel = (h: number) => {
  const t = Math.round(h * 60)
  return t < 60 ? `${t}min` : `${Math.floor(t / 60)}h${t % 60 ? String(t % 60).padStart(2, '0') : ''}`
}

/** Mesma divisão do arquivo: blocos do aluno; assuntos novos com pelo menos 30% do dia. */
function divideDia(horas: number, m: StudyProfile['rotinaMin'], modo: StudyProfile['rotinaModo']) {
  if (horas <= 0) return null
  let rev = m.rev / 60,
    qrev = m.qrev / 60,
    qdia = m.qdia / 60
  let blocos = rev + qrev + qdia
  if (modo === 'extra') return { novo: horas, rev, qrev, qdia, reduzido: false, total: horas + blocos }
  let reduzido = false
  if (horas - blocos < horas * 0.3) {
    const k = blocos > 0 ? (horas * 0.7) / blocos : 0
    rev *= k
    qrev *= k
    qdia *= k
    blocos = rev + qrev + qdia
    reduzido = true
  }
  return { novo: horas - blocos, rev, qrev, qdia, reduzido, total: horas }
}

export function perfilPadrao(result: EditalResult, nome: string): StudyProfile {
  const niveis: Record<string, number> = {}
  const pesos: Record<string, number> = {}
  const posicao: Record<string, 'inicio' | 'meio' | 'fim'> = {}
  result.disciplinas.forEach((d) => {
    niveis[d.id] = 1
    pesos[d.id] = 2
    posicao[d.id] = 'meio'
  })
  return {
    nome,
    situacao: result.meta.situacao === 'aberto' ? 'aberto' : 'previsto',
    dataProva: result.meta.dataProva ?? '',
    dataAlvo: '',
    inicio: hoje(),
    semanas: '',
    horas: { 0: 0, 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 3 },
    rotinaMin: { rev: 20, qrev: 15, qdia: 30 },
    rotinaModo: 'dentro',
    experiencia: 'iniciante',
    foco: 'equilibrado',
    ritmo: 'normal',
    ordem: 'auto',
    niveis,
    pesos,
    posicao,
  }
}

function validar(p: StudyProfile, passo: number): string | null {
  if (passo === 0) {
    if (!p.nome.trim()) return 'Informe seu nome.'
    if (!p.inicio || p.inicio < hoje()) return 'O início dos estudos não pode ser no passado.'
    if (p.situacao === 'aberto') {
      if (!p.dataProva) return 'Informe a data da prova.'
      if (dias(p.inicio, p.dataProva) < 7) return 'A prova precisa estar pelo menos 7 dias depois do início dos estudos.'
    }
    if (p.situacao === 'previsto' && p.dataAlvo && p.dataAlvo <= p.inicio) return 'A data estimada precisa ser no futuro.'
    const semData = p.situacao === 'sem' || (p.situacao === 'previsto' && !p.dataAlvo)
    if (semData && String(p.semanas).trim() !== '') {
      const n = Number(p.semanas)
      if (!Number.isInteger(n) || n < 2 || n > 104) return 'Informe um número inteiro de semanas entre 2 e 104, ou deixe em branco.'
    }
  }
  if (passo === 1) {
    const horas = Object.values(p.horas)
    if (!horas.some((h) => h > 0)) return 'Informe quantas horas você estuda em pelo menos um dia.'
    if (horas.some((h) => h < 0 || h > 16)) return 'As horas por dia vão de 0 a 16.'
    if (Object.values(p.rotinaMin).some((m) => !(m >= 0 && m <= 240))) return 'Os tempos de revisão e questões vão de 0 a 240 minutos.'
  }
  return null
}

function Opcao({ ativo, titulo, texto, onClick }: { ativo: boolean; titulo: string; texto: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={`w-full rounded-xl border px-3.5 py-3 text-left transition-colors ${ativo ? 'border-brand-400 bg-brand-500/15' : 'border-white/10 bg-white/[0.02] hover:border-white/25'}`}
    >
      <span className="block text-sm font-semibold text-white">{titulo}</span>
      <span className="mt-0.5 block text-xs leading-snug text-slate-400">{texto}</span>
    </button>
  )
}

const campo =
  'w-full rounded-xl border border-white/12 bg-navy-950/60 px-3 py-2.5 text-base text-white outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30 sm:text-sm'

function Rotulo({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
      {children}
    </label>
  )
}

export function EditalQuestionario({
  result,
  inicial,
  onCancel,
  onFinish,
  gerando,
}: {
  result: EditalResult
  inicial: StudyProfile
  onCancel: () => void
  onFinish: (p: StudyProfile) => void
  gerando: boolean
}) {
  const [p, setP] = useState<StudyProfile>(inicial)
  const [passo, setPasso] = useState(0)
  const [erro, setErro] = useState<string | null>(null)
  const set = (patch: Partial<StudyProfile>) => setP((o) => ({ ...o, ...patch }))

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', esc)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', esc)
    }
  }, [onCancel])

  const semData = p.situacao === 'sem' || (p.situacao === 'previsto' && !p.dataAlvo)
  const totalSemana = Object.values(p.horas).reduce((a, b) => a + (b || 0), 0)
  const exemplo = useMemo(() => {
    const d = DIAS.find((x) => p.horas[x.d] > 0)
    return d ? { nome: d.nome, horas: p.horas[d.d], sp: divideDia(p.horas[d.d], p.rotinaMin, p.rotinaModo)! } : null
  }, [p.horas, p.rotinaMin, p.rotinaModo])
  const curtos = DIAS.filter((x) => divideDia(p.horas[x.d], p.rotinaMin, p.rotinaModo)?.reduzido).map((x) => x.nome)

  function avancar() {
    const e = validar(p, passo)
    setErro(e)
    if (e) return
    if (passo < PASSOS.length - 1) setPasso(passo + 1)
    else onFinish({ ...p, nome: p.nome.trim(), semanas: semData ? String(p.semanas).trim() : '' })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-navy-950/85 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="eq-titulo">
      <div className="flex h-full w-full flex-col bg-navy-900 sm:h-auto sm:max-h-[92vh] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-white/10">
        <div className="border-b border-white/10 px-5 pt-4 pb-3">
          <div className="flex items-center justify-between gap-3">
            <p id="eq-titulo" className="text-base font-semibold text-white">
              Monte seu plano de estudos
            </p>
            <button type="button" onClick={onCancel} className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:text-white" aria-label="Fechar">
              ✕
            </button>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-400">
            {result.meta.concurso} · {result.meta.cargo}
          </p>
          <div className="mt-3 flex gap-1.5" aria-hidden="true">
            {PASSOS.map((n, i) => (
              <span key={n} className={`h-1 flex-1 rounded-full ${i <= passo ? 'bg-brand-400' : 'bg-white/10'}`} />
            ))}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Etapa {passo + 1} de {PASSOS.length}: {PASSOS[passo]}
          </p>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {passo === 0 && (
            <>
              <div>
                <Rotulo htmlFor="eq-nome">Seu nome</Rotulo>
                <input id="eq-nome" className={campo} value={p.nome} maxLength={60} onChange={(e) => set({ nome: e.target.value })} placeholder="Como quer ser chamado" />
              </div>
              <div className="space-y-2">
                <Rotulo>Situação do edital</Rotulo>
                <Opcao ativo={p.situacao === 'aberto'} titulo="📢 Edital aberto" texto="Já tem data de prova. O plano vai até a prova, com reta final de revisão e simulados." onClick={() => set({ situacao: 'aberto' })} />
                <Opcao ativo={p.situacao === 'previsto'} titulo="⏳ Edital previsto" texto="Ainda não saiu, mas há previsão. Começa pelas disciplinas de base." onClick={() => set({ situacao: 'previsto' })} />
                <Opcao ativo={p.situacao === 'sem'} titulo="🧭 Sem previsão" texto="Estudo de longo prazo, usando este edital como referência." onClick={() => set({ situacao: 'sem' })} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Rotulo htmlFor="eq-inicio">Começar em</Rotulo>
                  <input id="eq-inicio" type="date" className={campo} min={hoje()} value={p.inicio} onChange={(e) => set({ inicio: e.target.value })} />
                </div>
                {p.situacao === 'aberto' && (
                  <div>
                    <Rotulo htmlFor="eq-prova">Data da prova</Rotulo>
                    <input id="eq-prova" type="date" className={campo} value={p.dataProva} onChange={(e) => set({ dataProva: e.target.value })} />
                  </div>
                )}
                {p.situacao === 'previsto' && (
                  <div>
                    <Rotulo htmlFor="eq-alvo">Previsão da prova (se souber)</Rotulo>
                    <input id="eq-alvo" type="date" className={campo} value={p.dataAlvo} onChange={(e) => set({ dataAlvo: e.target.value })} />
                  </div>
                )}
              </div>
              {semData && (
                <div>
                  <Rotulo htmlFor="eq-semanas">Em quantas semanas quer concluir o conteúdo? (opcional)</Rotulo>
                  <input id="eq-semanas" type="number" inputMode="numeric" min={2} max={104} className={campo} value={p.semanas} onChange={(e) => set({ semanas: e.target.value })} placeholder="Em branco: calculamos pelas suas horas de estudo" />
                  <p className="mt-1 text-xs text-slate-500">Se deixar em branco, as semanas são calculadas pelas horas por dia que você informar na próxima etapa.</p>
                </div>
              )}
            </>
          )}

          {passo === 1 && (
            <>
              <div>
                <Rotulo>Horas de estudo por dia</Rotulo>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                  {DIAS.map(({ d, nome }) => (
                    <div key={d}>
                      <label htmlFor={`eq-h${d}`} className="mb-1 block text-center text-xs text-slate-400">
                        {nome}
                      </label>
                      <input id={`eq-h${d}`} type="number" inputMode="decimal" min={0} max={16} step={0.5} className={`${campo} text-center`} value={p.horas[d]} onChange={(e) => set({ horas: { ...p.horas, [d]: Math.max(0, Number(e.target.value) || 0) } })} />
                    </div>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  Total por semana: <b className="text-white">{hLabel(totalSemana)}</b>. Dia com 0 fica de folga; nos outros dias sempre haverá disciplina para estudar.
                </p>
              </div>
              <div className="space-y-2">
                <Rotulo>O tempo de revisão e questões é:</Rotulo>
                <Opcao ativo={p.rotinaModo === 'dentro'} titulo="⏱️ Dentro das horas de estudo acima" texto="Revisões e questões saem das horas que você informou para cada dia." onClick={() => set({ rotinaModo: 'dentro' })} />
                <Opcao ativo={p.rotinaModo === 'extra'} titulo="➕ Um tempo a mais" texto="Além das horas acima: um tempo só para revisão e questões (da revisão e das matérias do dia)." onClick={() => set({ rotinaModo: 'extra' })} />
              </div>
              <div>
                <Rotulo>{p.rotinaModo === 'extra' ? 'Tempo a mais por dia de estudo (minutos):' : 'Em cada dia de estudo, quantos minutos para:'}</Rotulo>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      ['rev', 'Revisões', 'Assuntos concluídos, revistos 1, 7 e 30 dias depois.'],
                      ['qrev', 'Questões de revisão', 'Questões de assuntos que você já estudou.'],
                      ['qdia', 'Questões do dia', 'Questões das disciplinas estudadas no dia.'],
                    ] as const
                  ).map(([k, rot, dica]) => (
                    <div key={k}>
                      <label htmlFor={`eq-${k}`} className="mb-1 block text-sm font-medium text-slate-200">
                        {rot}
                      </label>
                      <input id={`eq-${k}`} type="number" inputMode="numeric" min={0} max={240} step={5} className={campo} value={p.rotinaMin[k]} onChange={(e) => set({ rotinaMin: { ...p.rotinaMin, [k]: Math.max(0, Number(e.target.value) || 0) } })} />
                      <p className="mt-1 text-xs text-slate-500">{dica}</p>
                    </div>
                  ))}
                </div>
              </div>
              {exemplo && (
                <p className="rounded-xl border border-brand-400/25 bg-brand-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-brand-100">
                  {p.rotinaModo === 'extra' ? (
                    <>
                      Exemplo de {exemplo.nome}: <b>{hLabel(exemplo.sp.novo)} de assuntos novos</b> + {hLabel(exemplo.sp.total - exemplo.sp.novo)} a mais de revisões e questões ({hLabel(exemplo.sp.rev)} de revisões, {hLabel(exemplo.sp.qrev)} de questões de revisão e {hLabel(exemplo.sp.qdia)} de questões do dia) = <b>{hLabel(exemplo.sp.total)} no dia</b>.
                    </>
                  ) : (
                    <>
                      Exemplo de {exemplo.nome} ({hLabel(exemplo.horas)}): <b>{hLabel(exemplo.sp.novo)} de assuntos novos</b>, {hLabel(exemplo.sp.rev)} de revisões, {hLabel(exemplo.sp.qrev)} de questões de revisão e {hLabel(exemplo.sp.qdia)} de questões do dia.
                    </>
                  )}
                  {curtos.length > 0 && <> Nos dias curtos ({curtos.join(', ')}), revisões e questões diminuem juntas para sobrar pelo menos 30% do dia para assuntos novos.</>}
                </p>
              )}
            </>
          )}

          {passo === 2 && (
            <>
              <div className="space-y-2">
                <Rotulo>Experiência com concursos</Rotulo>
                <Opcao ativo={p.experiencia === 'iniciante'} titulo="Primeiro concurso" texto="Mais tempo de teoria em cada assunto." onClick={() => set({ experiencia: 'iniciante' })} />
                <Opcao ativo={p.experiencia === 'intermediario'} titulo="Já estudei antes" texto="Tempo padrão; foco em lacunas." onClick={() => set({ experiencia: 'intermediario' })} />
                <Opcao ativo={p.experiencia === 'avancado'} titulo="Já fui bem em provas" texto="Menos teoria, mais questões e revisão." onClick={() => set({ experiencia: 'avancado' })} />
              </div>
              <div className="space-y-2">
                <Rotulo>Como você aprende melhor</Rotulo>
                <Opcao ativo={p.foco === 'teoria'} titulo="📖 Teoria primeiro" texto="70% teoria · 30% questões em cada assunto." onClick={() => set({ foco: 'teoria' })} />
                <Opcao ativo={p.foco === 'equilibrado'} titulo="⚖️ Equilibrado" texto="50% teoria · 50% questões." onClick={() => set({ foco: 'equilibrado' })} />
                <Opcao ativo={p.foco === 'questoes'} titulo="📝 Muitas questões" texto="30% teoria · 70% questões." onClick={() => set({ foco: 'questoes' })} />
              </div>
            </>
          )}

          {passo === 3 && (
            <>
              <div className="space-y-2">
                <Rotulo>Ordem das disciplinas</Rotulo>
                <Opcao ativo={p.ordem === 'auto'} titulo="🤖 O AtualidadeAI monta a sequência" texto="Disciplinas de base primeiro (quando o edital não saiu) e todas avançando juntas." onClick={() => set({ ordem: 'auto' })} />
                <Opcao ativo={p.ordem === 'manual'} titulo="✋ Eu escolho o que vem primeiro" texto="Você diz quais disciplinas quer começar logo e quais deixar para o final." onClick={() => set({ ordem: 'manual' })} />
              </div>
              <ul className="space-y-3">
                {result.disciplinas.map((d) => (
                  <li key={d.id} className="rounded-xl border border-white/10 p-3">
                    <p className="text-sm font-semibold text-white">{d.nome}</p>
                    <div className={`mt-2 grid gap-2 ${p.ordem === 'manual' ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'}`}>
                      <label className="text-xs text-slate-400">
                        Seu nível
                        <select className={`${campo} mt-1`} value={p.niveis[d.id]} onChange={(e) => set({ niveis: { ...p.niveis, [d.id]: Number(e.target.value) } })}>
                          <option value={1}>Fraco / nunca vi</option>
                          <option value={2}>Médio</option>
                          <option value={3}>Forte</option>
                        </select>
                      </label>
                      <label className="text-xs text-slate-400">
                        Importância
                        <select className={`${campo} mt-1`} value={p.pesos[d.id]} onChange={(e) => set({ pesos: { ...p.pesos, [d.id]: Number(e.target.value) } })}>
                          <option value={1}>Baixa</option>
                          <option value={2}>Normal</option>
                          <option value={3}>Alta</option>
                        </select>
                      </label>
                      {p.ordem === 'manual' && (
                        <label className="col-span-2 text-xs text-slate-400 sm:col-span-1">
                          Quando estudar
                          <select className={`${campo} mt-1`} value={p.posicao[d.id]} onChange={(e) => set({ posicao: { ...p.posicao, [d.id]: e.target.value as 'inicio' | 'meio' | 'fim' } })}>
                            <option value="inicio">Começar primeiro</option>
                            <option value="meio">No meio</option>
                            <option value="fim">Deixar para o final</option>
                          </select>
                        </label>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div className="border-t border-white/10 px-5 py-3">
          {erro && (
            <p className="mb-2 text-sm text-danger-400" role="alert">
              {erro}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <Button variant="ghost" size="sm" onClick={() => (passo === 0 ? onCancel() : (setErro(null), setPasso(passo - 1)))}>
              {passo === 0 ? 'Cancelar' : '‹ Voltar'}
            </Button>
            <Button size="sm" onClick={avancar} disabled={gerando}>
              {passo < PASSOS.length - 1 ? 'Continuar ›' : gerando ? 'Gerando…' : '✨ Gerar e baixar meu plano'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

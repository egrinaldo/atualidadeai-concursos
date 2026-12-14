import { Button, Container, Icon, Reveal, type IconName } from '@/components/ui'

const passos: { icon: IconName; title: string; text: string }[] = [
  { icon: 'fileText', title: 'Envie o PDF do edital', text: 'Informe o cargo que você vai prestar. O PDF é apagado assim que a leitura termina.' },
  { icon: 'sparkles', title: 'A IA verticaliza o conteúdo', text: 'Todas as disciplinas e assuntos do seu cargo, organizados e conferidos com o texto do edital.' },
  { icon: 'calendar', title: 'Conte como é a sua rotina', text: 'Horas por dia, tempo para revisão e questões, seu nível e a ordem das disciplinas.' },
  { icon: 'check', title: 'Baixe seu plano de estudos', text: 'Plano semanal até a prova, com revisões em 1, 7 e 30 dias e acompanhamento do progresso.' },
]

/** Seção da página inicial: edital verticalizado (1º grátis com o cadastro). */
export function EditalSection() {
  return (
    <section id="edital-verticalizado" className="scroll-mt-20 py-20 sm:py-28" aria-labelledby="edital-section-title">
      <Container>
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-16">
          <div>
            <Reveal>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-signal-400/15 px-3 py-1 text-xs font-bold tracking-wide text-signal-300 uppercase">
                <Icon name="sparkles" className="size-3.5" /> Novidade · 1º grátis
              </span>
              <h2 id="edital-section-title" className="mt-4 text-3xl leading-tight font-bold sm:text-4xl lg:text-[2.75rem]">
                Envie seu edital em PDF. <span className="text-signal-400">Receba seu plano verticalizado por IA.</span>
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-400 sm:text-lg">
                Chega de montar planilha na mão: o AtualidadeAI transforma o edital do seu concurso em um plano de estudos semanal, feito para o tempo que você tem.
              </p>
            </Reveal>

            <ol className="mt-8 grid gap-4 sm:grid-cols-2">
              {passos.map((p, i) => (
                <Reveal as="li" key={p.title} delay={i * 90} className="flex gap-3 rounded-2xl border border-white/8 bg-navy-900/60 p-4">
                  <span className="relative flex size-10 shrink-0 items-center justify-center rounded-xl border border-brand-400/30 bg-navy-900 text-brand-300">
                    <Icon name={p.icon} className="size-5" />
                    <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-signal-400 font-display text-[11px] font-bold text-navy-950">
                      {i + 1}
                    </span>
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-white">{p.title}</span>
                    <span className="mt-1 block text-sm leading-snug text-slate-400">{p.text}</span>
                  </span>
                </Reveal>
              ))}
            </ol>

            <Reveal className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button href="/cadastro?origem=edital" size="lg">
                Gerar meu 1º edital grátis
                <Icon name="arrowRight" className="size-4.5" />
              </Button>
              <Button href="/entrar?next=%2Fconta%23edital" variant="ghost" size="lg">
                Já tenho conta
              </Button>
            </Reveal>
            <p className="mt-3 text-xs text-slate-500">
              Cadastro gratuito: 1 edital verticalizado. Assinantes geram quantos quiserem e recebem o informativo diário de atualidades.
            </p>
          </div>

          <Reveal delay={120} className="relative">
            <div className="pointer-events-none absolute -inset-6 rounded-[2rem] bg-brand-500/10 blur-3xl" aria-hidden />
            <img
              src="/img/edital-verticalizado-ia.webp"
              width={615}
              height={545}
              loading="lazy"
              decoding="async"
              alt="Ilustração: o PDF do edital passa pela IA e vira um edital verticalizado com plano de estudos, cronograma e questões."
              className="relative w-full rounded-3xl border border-white/10 shadow-2xl"
            />
          </Reveal>
        </div>
      </Container>
    </section>
  )
}

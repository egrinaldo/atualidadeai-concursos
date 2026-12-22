# Temas de prova na triagem (22/12/2026)

Ajuste das regras de `worker/src/triage/rules.ts` para os temas de atualidades que as bancas cobraram em 2026.

**Base:** análise de 380 questões de 2026 (de 3.684 no filtro usado). É parcial: rever quando a amostra crescer.

## O que pontua a mais
| Tema | Pontos | Só no título |
|---|---|---|
| Clima (El Niño, inundações, queimadas, ondas de calor), dentro da regra de meio ambiente | 10 | Não |
| Saúde (Anvisa aprova, sarampo, ebola), dentro da regra de saúde pública | 10 | Não |
| ECA Digital, big techs, data centers, desinformação, dentro da regra de tecnologia | 8 | Não |
| Estreito de Ormuz, bloqueio naval, programa nuclear, dentro da regra de conflitos | 10 | Não |
| Refugiados, quilombolas, feminicídios, situação de rua, dentro da regra de direitos | 8 | Não |
| Safra, exportações, ranking de economias, Desenrola, salário mínimo | 8 | Sim |
| Opep, Margem Equatorial, transição energética, usinas | 8 | Sim |
| Encontros entre líderes | 8 | Sim |
| Censo, IDH, desigualdade, envelhecimento | 10 | Sim |
| Ciência e espaço | 8 | Sim |
| Papa: eleição, viagens, encíclicas | 6 | Sim |
| Grande evento cultural (Oscar, Nobel, Cannes, Unesco, patrimônio) | 10 | Sim |
| Grande evento esportivo (Copa, Olimpíadas) com fato de prova: sede, final, campeão, medalhas | 10 | Sim |

## Decisões
- Esporte e cultura só nos grandes eventos (pedido do responsável). O resto continua com a punição anterior.
- A pontuação é moderada de propósito: leis, STF e indicadores econômicos continuam à frente.
- Hino, padroeira e emancipação de municípios ficam de fora: caem em prova, mas não são notícia.
- Não muda: fontes, total de vagas por edição, verificação, cota de IA.

## Desfazer
Reverter o commit desta mudança. Não há migração de banco.

## Medição com notícias reais (22/12/2026)
1.172 itens de 43 fontes nacionais, internacionais e do Ceará; 802 das últimas 36h, em 576 assuntos.

- Assuntos com nota para a edição: de 274 para 282. Nenhuma notícia perdeu a nota mínima.
- **As 6 vagas nacionais do dia não mudaram**; as 4 internacionais só trocaram de ordem. Projetos de lei e indicadores (60 a 73 pontos) seguem à frente.
- A pontuação sozinha não garante tema de prova na edição; por isso existe a vaga reservada (abaixo).
- A simulação não inclui a verificação de fatos nem a regra de repetição da rotina real.

## Vaga reservada (decisão do responsável, 22/12/2026: 1 nacional e 1 internacional)
- Vale na escolha para análise da IA (`analysis/select.ts`) e na diária (`pdf/edition.ts`). Semanal e mensal partem das diárias.
- Só age quando nenhum dos primeiros do bloco é tema de prova: a última notícia comum cede a vaga ao melhor tema. A edição não cresce.
- O tema precisa passar por tudo o que os outros passam (nota mínima, verificação, sem revisão pendente). Sem candidato no dia, nada muda.
- `isExamTopic` (`triage/rules.ts`) define o que conta. Fechamento de mercado, análise e opinião não contam.
- Ajuste sem publicar código: `app_settings`, chave `edition.exam_reserve`. Exemplo para desligar: `{"nacional": 0, "internacional": 0}`.
- Simulação de 22/12: entra o verão com El Niño e sai a destinação de emendas a fundos de assistência; no internacional nada muda.
- Rever depois de uma semana no ar.

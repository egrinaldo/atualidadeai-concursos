/**
 * Regras editoriais da triagem. Todas operam sobre texto "dobrado" (minúsculas, sem acentos — ver text.ts/fold).
 * Cada regra tem um rótulo legível, gravado em news.triage_reasons para auditoria e ajuste.
 */

export type Rule = { label: string; re: RegExp; points: number; except?: RegExp; titleOnly?: boolean } // except: o título que casar aqui não sofre a regra; titleOnly: citação só no resumo não pontua

/**
 * Temas de prova (22/12/2026): ajuste a partir de 380 questões de 2026 (docs/TEMAS_DE_PROVA.md).
 * Esporte e cultura só contam nos grandes eventos; a pauta comum continua perdendo pontos.
 */
export const BIG_CULTURE = /\b((ao|no|do|o|pelo) oscar\b|oscar 20\d\d|(premio )?nobel\b(?! da educacao)|palma de ouro|festival de (cannes|berlim|veneza)|premio camoes|academia brasileira de letras|unesco|iphan\b|patrimonio (cultural|imaterial|mundial|historico|da humanidade)|capital mundial do livro|plano nacional de cultura|lei rouanet)/
export const BIG_SPORT = /\b(copa do mundo|olimpiadas?|paralimpiadas?|jogos (olimpicos|paralimpicos|pan-americanos))\b(?!.*\b(clubes|sub-?\d+)\b)/
const SPORT_FACT = /\b(sedes?|sediar\w*|sediad\w*|sera realizad\w*|final (d[ao]|marcad[ao]|sera)|abertura|campea|campeao|bicampe\w*|tricampe\w*|tetracampe\w*|pentacampe\w*|hexacampe\w*|conquista\w*|titulo|medalhas?|quadro de medalhas|candidatura|recorde)\b/
/** Grande evento esportivo com fato de prova (sede, final, campeão, medalhas), não a cobertura do dia a dia. */
export const isBigSport = (t: string) => BIG_SPORT.test(t) && SPORT_FACT.test(t)
const LEADERS = '(trump|xi jinping|putin|zelensky|netanyahu|macron|maduro|milei|merz|starmer|modi|lula|papa|g7|g20|brics|mercosul)'
const DIPLOMACY = new RegExp(`\\b${LEADERS}\\b.*\\b(se reun\\w*|reuniao|encontro|encontra|visita (oficial|de estado|a)|telefonema)\\b|\\b(reuniao|encontro|visita (oficial|de estado)|telefonema)\\b.*\\b${LEADERS}\\b`)

/** Itens que não são notícia para o produto: descartados com o motivo registrado. */
export const NOISE: { label: string; re: RegExp }[] = [
  { label: 'conteúdo em áudio/vídeo (sem texto para análise)', re: /^(audio|video|podcast|live)\s*[:|–-]/ },
  { label: 'boletim/agenda diária', re: /^(daily press briefing|daily news\b|press briefing|agenda d[oa]|programacao d[oa])/ },
  { label: 'registro de sessão sem conteúdo', re: /^(secao das sessoes|\d+(st|nd|rd|th) meeting|security council, \d+)/ },
  { label: 'ata/registro de reunião', re: /\b\d{4,5}(st|nd|rd|th) meeting\b/ },
  { label: 'aviso de expediente', re: /\b(prazos processuais|recesso|expediente|ponto facultativo)\b.*\b(suspens|altera|ficam)/ },
]

/** Assuntos que costumam cair em provas de atualidades: somam pontos. O primeiro (lei aprovada) também fixa o alcance nacional. */
export const BOOST: Rule[] = [
  { label: 'lei/MP/PEC aprovada ou sancionada', re: /\b(sancion|promulg|(camara|senado|congresso|plenario|deputados|senadores) (aprova|conclui|rejeita|derruba))/, points: 22 },
  { label: 'medida provisória/decreto/regulamentação', re: /\b(medida provisoria|\bmp\b (define|cria|institui|regulament|amplia|altera)|decreto|regulament)/, points: 16 },
  { label: 'decisão do STF/tribunal superior', re: /\b(stf|supremo|stj|tse|tst)\b.*\b(decide|julga|forma maioria|declara|suspende|valida|derruba|mantem|marca|determina)/, points: 18 },
  { label: 'indicador econômico oficial', re: /\b(selic|copom|ipca|inflacao|pib|desocupacao|desemprego|producao industrial|industria (nacional )?recua|balanca comercial|cambio|dolar)\b/, points: 18 },
  { label: 'política fiscal/tributária', re: /\b(imposto|tribut|reforma tributaria|arcabouco|orcamento|fiscal|divida publica|carga tributaria)/, points: 12 },
  { label: 'eleições/mudança de governo', re: /\b(eleic\w*|eleit[oa]s?|renuncia\w*|posse|impeachment|elections?|elected|resigns?)\b/, points: 14 },
  { label: 'organismo/cúpula internacional', re: /\b(onu|nacoes unidas|united nations|security council|conselho de seguranca|general assembly|otan|nato|g20|g7|brics|mercosul|cupula|summit|cop ?\d{2}|oms|who\b|omc|wto)\b/, points: 12 },
  { label: 'acordo/tratado/sanção internacional', re: /\b(acordo|tratado|agreement|treaty|sancoes|sanctions|tarifa|tarifaco|tariffs?|safeguard)\b/, points: 10 },
  { label: 'conflito/crise internacional', re: /\b(guerra|war|conflito|conflict|cessar-fogo|ceasefire|crise|crisis|ataque|attack|estreito de (ormuz|hormuz)|strait of hormuz|bloqueio naval|programa nuclear|ajuda humanitaria)\b/, points: 10 },
  { label: 'política pública/programa nacional', re: /\b(programa nacional|politica nacional|plano nacional|governo (federal )?(anuncia|lanca|cria|define)|ministerio d[aoe]s? .+ (anuncia|lanca|vai))/, points: 10 },
  { label: 'comissão aprova projeto', re: /\bcomissao (mista )?(de [a-z ]+ )?aprova/, points: 8 },
  { label: 'saúde pública', re: /\b(sus\b|vacin|epidemi|pandemi|surto|mpox|dengue|sarampo|ebola|gripe aviaria|chikungunya|poliomielite|anvisa (aprova|autoriza|libera|registra)|outbreak|vaccine)/, points: 10 },
  { label: 'meio ambiente/clima', re: /\b(clima|climat\w*|desmatamento|amazonia|emissoes|aquecimento global|sea-level|temporais|enchentes?|seca|estiagem|inundac(ao|oes)|el nino|la nina|ondas? de calor|eventos? extremos?|queimadas|incendios florestais|biodiversidade|desenvolvimento sustentavel|descarboniz\w*|creditos? de carbono)\b/, points: 10 },
  { label: 'direitos e grupos vulneráveis', re: /\b(direitos humanos|human rights|violencia (domestica|contra a mulher)|criancas e adolescentes|pessoas com deficiencia|igualdade|racismo|indigenas|quilombolas?|refugiad[oa]s|feminicidios|trabalho escravo|situacao de rua)\b/, points: 8 },
  { label: 'tecnologia/IA/dados', re: /\b(inteligencia artificial|\bia\b|artificial intelligence|ciberseguranca|vazamento de dados|dados pessoais|lgpd|eca digital|big techs?|data ?centers?|desinformacao|fake news|deepfakes?|regula\w* (das|de) (redes|plataformas)|regras para (as )?(redes sociais|plataformas))\b/, points: 8 },
  { label: 'segurança pública/operação', re: /\b(operacao (policial|contra)|faccao|maioridade penal|prisoes|homicidio|fraudes?)\b/, points: 6 },
  { label: 'concursos/seleções públicas', re: /\b(concurso|edital|processo seletivo|selecao|recenseador|vagas)\b/, points: 8 },
  { label: 'tema de prova: produção e comércio exterior', re: /\b(safra|exportac(ao|oes)|agronegocio.*\b(recorde|pib|superavit)|maiores economias|(ranking|lista) d[aeo]s? .*economias?|desenrola|bolsa familia|salario minimo)\b/, points: 8, titleOnly: true },
  { label: 'tema de prova: energia e petróleo', re: /\b(opep|opec|margem equatorial|pre-sal|transicao energetica|matriz (energetica|eletrica)|energias? renovave(l|is)|angra 3|usinas? (nuclear|hidreletrica|solar|eolica)\w*|leilao de (energia|petroleo)|crise do petroleo|petroleo dispara)\b/, points: 8, titleOnly: true },
  { label: 'tema de prova: diplomacia entre líderes', re: DIPLOMACY, points: 8, titleOnly: true },
  { label: 'tema de prova: população e indicadores sociais', re: /\b(censo|idh\b|desenvolvimento humano|analfabetismo|expectativa de vida|taxa de (natalidade|fecundidade)|envelhecimento da populacao|populacao (brasileira|do brasil)|extrema pobreza|desigualdade (social|de renda)|mapa da fome|inseguranca alimentar|ideb\b|pisa 20\d\d)\b/, points: 10, titleOnly: true },
  { label: 'tema de prova: ciência e espaço', re: /\b(missao (espacial|artemis|lunar)|artemis|nasa|agencia espacial|foguete|satelite|base de alcantara|genoma|estudo clinico|fiocruz|instituto butantan|(cientistas|pesquisadores) (brasileiros )?(descobrem|criam|desenvolvem|identificam))\b/, points: 8, titleOnly: true },
  { label: 'tema de prova: grande evento cultural', re: BIG_CULTURE, points: 10, titleOnly: true },
  { label: 'tema de prova: Vaticano', re: /\b(conclave|novo papa|papa (leao( xiv)? )?(e eleito|canoniza|publica|viaja|visita|faz .*viagem)|enciclica)\b/, points: 6, titleOnly: true },
  { label: 'dado com número/percentual', re: /\d+(,\d+)?\s?%|r\$ ?\d/, points: 4 },
]

/**
 * Assunto que pode ocupar a vaga reservada da edição. Só os temas que perdem a disputa para leis, STF e indicadores:
 * o que já entra pela nota (reforma tributária, IA no Congresso) fica de fora para não consumir a reserva à toa.
 */
const EXAM_EXTRA = /\b(el nino|la nina|ondas? de calor|inundac(ao|oes)|queimadas|incendios florestais|eventos? extremos?|creditos? de carbono|cop ?\d{2}|sarampo|ebola|gripe aviaria|poliomielite|anvisa (aprova|autoriza|libera|registra)|eca digital|big techs?|data ?centers?|deepfakes?|estreito de (ormuz|hormuz)|strait of hormuz|bloqueio naval|programa nuclear|tarifaco|refugiad[oa]s|quilombolas?|feminicidios|situacao de rua|trabalho escravo)\b/
/** Fechamento diário de mercado e análise/opinião não ocupam a vaga, mesmo citando o tema. */
const NOT_EXAM = /^(dolar|ibovespa|bolsas?|mercados?|petroleo (sobe|cai|fecha)|analise|opiniao|artigo)\b/
export function isExamTopic(foldedTitle: string): boolean {
  if (NOT_EXAM.test(foldedTitle)) return false
  if (EXAM_EXTRA.test(foldedTitle) || isBigSport(foldedTitle)) return true
  return BOOST.some((r) => r.label.startsWith('tema de prova') && r.re.test(foldedTitle))
}

/** Pauta institucional, promocional ou de entretenimento: perde pontos. */
export const PENALTY: Rule[] = [
  { label: 'homenagem/premiação', re: /\b(homenage|premio|premiacao|medalha|condecor|vencedores)/, points: -24, except: BIG_CULTURE },
  { label: 'evento/curso/capacitação', re: /\b(seminario|congresso brasileiro|congresso d[eo] |xi+ congresso|curso|capacita\w*|palestras?|workshop|webinar|semana d[aeo]|encontro\b|feira|visita guiada|conferencia d[oa]|mostra)\b/, points: -18, except: DIPLOMACY },
  { label: 'divulgação institucional', re: /\b(inscricoes|prorrogad\w*|participe|confira|saiba como|novo site|portal .*(cara nova|novidades)|revista|livro|publicacao|cartilha|lanca (guia|livro|revista)|factsheet)\b/, points: -14 },
  { label: 'esporte/entretenimento', re: /\b(futebol|campeonato|copa d[oe]|jiu-jitsu|olimpiad\w*|atletas?|torneio|show|festival)\b/, points: -18, except: BIG_CULTURE },
  { label: 'discurso/pronunciamento sem fato novo', re: /^(remarks by|speech by|keynote|statement by|opening remarks)\b/, points: -12 },
]

/** Categorias (códigos de news_categories) por palavras-chave; maior soma vence. */
export const CATEGORY_RULES: { code: string; re: RegExp }[] = [
  { code: 'legislacao', re: /\b(projeto de lei|projeto|lei\b|leis\b|sancion|veto|medida provisoria|\bmp\b|pec\b|emenda constitucional|decreto|regulament|plenario|comissao|stf|supremo|tribunal|julgament|constituc|codigo)/g },
  { code: 'economia', re: /\b(economi|safra|agronegocio|desenrola|salario minimo|opep|juros?|selic|copom|inflac|ipca|pib\b|dolar|cambio|imposto|tribut|fiscal|orcament|divida|industri|desocupac|desemprego|emprego|credito|banco central|mercado|export|import|comercio|tarifa|trade|tariff|investiment|investor|financ|bancari|consumidor)/g },
  { code: 'educacao', re: /\b(educac|escola|ensino|enem|\bmec\b|universidad|professor|alunos?|estudantes?|creche|pos-graduacao|education|school)/g },
  { code: 'saude', re: /\b(saude|\bsus\b|vacin|hospital|doenc|epidem|pandem|medicament|mpox|dengue|sarampo|ebola|anvisa|insulina|health|disease|amamentac|posto de saude)/g },
  { code: 'seguranca_publica', re: /\b(seguranca publica|policia|crimes?\b|criminos|violencia|homicid|faccao|prisao|prisoes|presos?\b|trafico|fraude|operacao (policial|contra)|maioridade penal|guardas? municipa|golpe)/g },
  { code: 'meio_ambiente', re: /\b(ambient|clima|climat|desmatament|amazonia|cop ?\d{2}|emissoes|carbono|sustentab|enchente|inundac|el nino|la nina|onda de calor|queimadas|incendios florestais|temporais|seca\b|ocean|sea-level|biodivers|fishing|pesca|ribeirinho)/g },
  { code: 'tecnologia', re: /\b(tecnolog|inteligencia artificial|\bia\b|digital|internet|ciberseg|cyber|software|startup|inovac|innovation|dados|data ?center|eca digital|big techs?|deepfake)/g },
  { code: 'ciencia', re: /\b(cienc|pesquisa|cientist|espacial|nasa\b|artemis|foguete|genoma|research|science|scientist|descoberta)/g },
  { code: 'relacoes_internacionais', re: /\b(diplomac|embaixad|itamaraty|\bonu\b|nacoes unidas|united nations|security council|general assembly|otan|nato|brics|g20|mercosul|cupula|summit|acordo internacional|tratado|guerra|sanction|ukraine|ucrania|israel|gaza|ormuz|opep|vaticano|cooperacao internacional|relacoes exteriores|geopolitic)/g },
  { code: 'direitos_humanos', re: /\b(direitos humanos|human rights|discrimin|racism|igualdade|genero|mulheres|violencia domestica|criancas|adolescentes|idosos|deficiencia|indigen|quilombol|refugiad|migrant|lgbt|inclusao)/g },
  { code: 'administracao_publica', re: /\b(administracao publica|servidor(es)? (publicos?|municipais)|servidores|concurso|licitac|\btcu\b|tribunal de contas|controladoria|\bcgu\b|auditoria|gestao publica|orgaos? public|transparencia|fiscalizac|recenseador|edital|controle externo|censo\b|ibge)/g },
  { code: 'sociedade', re: /\b(social|populacao|familia|pobreza|bolsa familia|desigualdade|moradia|trabalhador|escala 6x1|ambulantes|consumidor)/g },
  { code: 'infraestrutura', re: /\b(infraestrutura|obras?\b|rodovi|ferrovi|porto\b|aeroport|saneament|energia|eletric|conta de luz|abastecimento de agua|cagece|minerais|petrol|transito|asfalt)/g },
  { code: 'cultura', re: /\b(cultur|artes?\b|artista|musica|cinema|cineasta|filmes?\b|oscar 20|(ao|no|do|pelo) oscar\b|escritor(a|es|as)?\b|patrimoni|artesanato|museu|unesco)/g },
  { code: 'politica_nacional', re: /\b(congresso|senado|camara dos deputados|deputad|senador|planalto|lula|presidente da republica|ministr[oa]|governo federal|partidos?\b|eleic)/g },
]

/** Estados brasileiros (texto dobrado → UF). Capitais ambíguas (Natal, Palmas, Vitória, Salvador) ficam de fora. */
export const STATES: { uf: string; re: RegExp }[] = [
  { uf: 'AC', re: /\b(acre|rio branco)\b/ },
  { uf: 'AL', re: /\b(alagoas|maceio)\b/ },
  { uf: 'AP', re: /\b(amapa|macapa)\b/ },
  { uf: 'AM', re: /\b(estado do amazonas|manaus)\b/ },
  { uf: 'BA', re: /\b(bahia)\b/ },
  { uf: 'CE', re: /\b(ceara|cearense|cearenses|fortaleza|cagece)\b/ },
  { uf: 'DF', re: /\b(distrito federal|brasilia)\b/ },
  { uf: 'ES', re: /\b(espirito santo)\b/ },
  { uf: 'GO', re: /\b(goias|goiania)\b/ },
  { uf: 'MA', re: /\b(maranhao|sao luis)\b/ },
  { uf: 'MS', re: /\b(mato grosso do sul|campo grande)\b/ },
  { uf: 'MT', re: /\b(mato grosso(?! do sul)|cuiaba)\b/ },
  { uf: 'MG', re: /\b(minas gerais|belo horizonte)\b/ },
  { uf: 'PB', re: /\b(paraiba|joao pessoa)\b/ },
  { uf: 'PR', re: /\b(parana|curitiba)\b/ },
  { uf: 'PE', re: /\b(pernambuco|recife)\b/ },
  { uf: 'PI', re: /\b(piaui|teresina)\b/ },
  { uf: 'RJ', re: /\b(rio de janeiro)\b/ },
  { uf: 'RN', re: /\b(rio grande do norte)\b/ },
  { uf: 'RS', re: /\b(rio grande do sul|porto alegre)\b/ },
  { uf: 'RO', re: /\b(rondonia|porto velho)\b/ },
  { uf: 'RR', re: /\b(roraima|boa vista)\b/ },
  { uf: 'SC', re: /\b(santa catarina|florianopolis)\b/ },
  { uf: 'SP', re: /\b(sao paulo)\b/ },
  { uf: 'SE', re: /\b(sergipe|aracaju)\b/ },
  { uf: 'TO', re: /\b(tocantins)\b/ },
]
/** "Pará" só com acento (no texto original), para não confundir com a preposição "para". */
export const PARA_STATE = /(?<!\p{L})(Pará|paraense|Belém)(?!\p{L})/u // \b do JS não reconhece letras acentuadas
/** Siglas entre parênteses: "Natal (RN)". */
export const UF_PAREN = /\((AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MS|MT|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\)/g

/** Países, blocos e líderes estrangeiros: indicam pauta internacional quando o Brasil não é citado. */
export const FOREIGN = /\b(estados unidos|eua|norte-americano|trump|china|chines|russia|putin|ucrania|zelensky|israel|gaza|palestin|ira\b|argentina|milei|paraguai|uruguai|chile|bolivia|peru\b|colombia|venezuela|mexico|canada|cuba|japao|india\b|coreia|alemanha|franca\b|reino unido|italia|espanha|portugal|uniao europeia|europa|oriente medio|africa|buenos aires|otan)\b/
export const BRAZIL = /\b(brasil|brasileir|nacional|federal|sus\b|lula|congresso|senado|camara|comissao|plenario|deputad|senador|ministr|governo|stf|tcu|ibge|banco central|exportador|agroexportador)/

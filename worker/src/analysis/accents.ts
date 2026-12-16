/**
 * Reposição de acentos. O modelo às vezes devolve trechos sem acentuação ("creditos tributarios") e a validação só
 * barrava textos com três ou mais palavras de uma lista curta. Aqui as palavras que NÃO têm forma válida sem acento
 * são corrigidas na hora, sem gastar outra chamada de IA. Palavras ambíguas (esta/está, pais/país, analise/análise,
 * critica/crítica, publica/pública, noticia/notícia) ficam como estão.
 */
const WORDS = `
não também até já só são três mês você vocês após além porém através será serão saúde número números único única únicos únicas último última últimos
últimas próximo próxima próximos próximas crédito créditos débito débitos título títulos benefício benefícios resíduo resíduos sólido sólida sólidos
sólidas líquido líquida líquidos líquidas público públicos públicas político política políticos políticas econômico econômica econômicos
econômicas histórico histórica históricos históricas jurídico jurídica jurídicos jurídicas físico física físicos físicas técnico técnica técnicos
técnicas básico básica básicos básicas climático climática climáticos climáticas democrático democrática estratégico estratégica estratégicos
estratégicas energético energética elétrico elétrica elétricos elétricas tecnológico tecnológica científico científica específico específica
específicos específicas pacífico pacífica olímpico olímpica atlântico ártico beneficiário beneficiária beneficiários beneficiárias tributário
tributária tributários tributárias monetário monetária monetários monetárias orçamentário orçamentária orçamentários orçamentárias diário diária
diários diárias necessário necessária necessários necessárias temporário temporária primário primária funcionário funcionários empresário empresários
usuário usuários salário salários judiciário plenário cenário cenários vários várias comentário comentários bancário bancária bancários bancárias
agrário agrária voluntário voluntária voluntários humanitário humanitária provisória provisórias provisório território territórios obrigatório
obrigatória obrigatórios obrigatórias relatório relatórios laboratório laboratórios transitório transitória regulatório regulatória ministério
ministérios município municípios princípio princípios domínio exercício exercícios comércio indústria indústrias agência agências presidência
previdência assistência violência segurança relevância importância emergência emergências ciência ciências experiência experiências 
consequência consequências concorrência transferência transferências permanência vigência mínimo mínima mínimos mínimas máximo máxima máximos máximas
órgão órgãos possível possíveis sustentável sustentáveis responsável responsáveis disponível disponíveis nível níveis imóvel imóveis combustível
combustíveis mudança mudanças aliança alianças liderança lideranças cobrança cobranças poupança governança dívida dívidas período períodos século
séculos polícia justiça área áreas página páginas fórum cúpula república repúblicas américa áfrica ásia rússia índia japão irã
brasília família famílias matéria matérias história histórias memória eleição código códigos crítico críticos análises índice índices início término
trânsito tráfico tráfego câmara câmaras convênio convênios salário-mínimo países estará
`
  .split(/\s+/)
  .filter(Boolean)

const strip = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const MAP = new Map(WORDS.map((w) => [strip(w), w]))

/** Terminações que, sem acento, não existem em português: -ção, -ções, -são, -sões. */
const ENDINGS: [RegExp, string][] = [
  [/^(\p{L}{2,})cao$/u, '$1ção'],
  [/^(\p{L}{2,})coes$/u, '$1ções'],
  [/^(\p{L}{2,})sao$/u, '$1são'],
  [/^(\p{L}{2,})soes$/u, '$1sões'],
]

function fix(word: string): string {
  if (strip(word) !== word) return word // já tem acento: não mexe
  const lower = word.toLowerCase()
  let out = MAP.get(lower)
  if (!out) for (const [re, to] of ENDINGS) if (re.test(lower)) out = lower.replace(re, to)
  if (!out) return word
  if (word.length > 1 && word === word.toUpperCase()) return word // sigla ou título em maiúsculas
  return word[0] === word[0].toUpperCase() ? out[0].toUpperCase() + out.slice(1) : out
}

export function restoreAccents(text: string): string {
  return text.replace(/(?<![\p{L}\p{N}@/._-])\p{L}+(?![\p{L}\p{N}@/_-]|\.\p{L})/gu, fix)
}

/** Aplica em todos os textos do objeto, menos nos campos indicados (endereços). */
export function restoreAccentsDeep<T>(value: T, skip: readonly string[] = ['referencias']): T {
  if (typeof value === 'string') return restoreAccents(value) as T
  if (Array.isArray(value)) return value.map((v) => restoreAccentsDeep(v, skip)) as T
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, skip.includes(k) ? v : restoreAccentsDeep(v, skip)])) as T
  return value
}

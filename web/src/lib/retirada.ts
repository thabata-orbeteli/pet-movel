/** Retirada do sócio e Capital Pet do mês (U27). */
export type RetiradaVan = { van_id: string; nome: string; ativa: boolean; resultado: number; retirada: number | null; sobra: number | null }
export type RetiradaConfirmada = {
  valor: number; pro_labore: number; distribuicao: number; sugerida: number | null; confirmado_em: string
}
/** Retirada de um sócio no mês (U33). */
export type RetiradaSocioMes = {
  socio_id: string; nome: string; cpf: string | null; ativo: boolean
  pro_labore_padrao: number | null; retirada_padrao: number | null; sugerida: number | null
  confirmada: RetiradaConfirmada | null
}
export type RetiradaResumo = {
  mes: string
  fechado: boolean
  retirada_padrao: number | null
  pro_labore_padrao: number | null
  resultado: number
  sugerida: number | null
  socios: RetiradaSocioMes[]
  socios_pendentes: number
  confirmada: RetiradaConfirmada | null
  /** dinheiro do mês: o que entrou e o que saiu, sem a retirada dos sócios (Tata 30/12) */
  entrou?: number
  saiu?: number
  /** entrou − saiu − o que foi dos sócios */
  capital_pet: number | null
  capital_acumulado: number | null
  meses_confirmados: number
  vans: RetiradaVan[]
}

/** Retiradas lançadas ao longo do mês e saldo de cada sócio (Tata 20/12). */
export type TipoRetirada = 'pro_labore' | 'distribuicao'
export type RetiradaLancamento = { id: string; data: string; tipo: TipoRetirada; valor: number; observacao: string | null; partes: ParteRetirada[]
  /** depositado pelo parceiro na conta pessoal do sócio: não saiu da conta da empresa */
  parceiro?: string | null
  /** veio sozinho do relatório do parceiro: acompanha o relatório e não se apaga à mão */
  automatico?: boolean
}
/** Pedaço de uma retirada que é da empresa: conta (ligada ou só descrita), reserva (prestadores sem NF) ou caixa (suprimento) (Tata 30/12). */
export type ParteRetirada = { tipo: 'conta' | 'reserva' | 'caixa'; descricao: string; valor: number | null; lancamento_id?: string | null; semana_id?: string | null }
/** Conta da empresa que o sócio paga na conta pessoal: falta pegar, já pegou, ou paga com a reserva. */
export type ContaEmpresa = {
  id: string; descricao: string; valor: number; vencimento: string; parcela: string | null
  /** mês em que a conta entra (AAAA-MM-01) */
  mes?: string
  situacao: 'falta' | 'pegou' | 'reserva'; pego_em: string | null
}
export type SemanaLivre = { id: string; nome: string; semana: string; livre: number }
export type SaldoSocio = {
  socio_id: string; nome: string; ativo: boolean
  retirada_padrao: number | null; sugerida: number | null
  /** o que passou (negativo) ou sobrou (positivo) dos meses anteriores */
  saldo_anterior: number
  /** padrão enquanto o mês corre; pelo resultado depois que o mês termina */
  direito: number | null
  retirado: number; pro_labore: number; distribuicao: number
  saldo_desde: string | null; saldo_inicial: number
  /** da retirada: contas da empresa e reserva; e o que ficou com o sócio */
  da_empresa: number; dele: number
  /** do retirado, o que veio direto de parceiro (Adriano) e não saiu da conta da empresa */
  de_parceiro: number
  /** contas do sócio que a empresa paga (convênio) */
  contas_dele: number
  contas_dele_lista: { id: string; descricao: string; valor: number }[]
  /** passou do direito e não desconta do mês seguinte */
  extra: number
  /** saldo anterior − o que ficou com ele no mês; negativo = adiantado */
  a_receber: number
  /** dinheiro da empresa que ainda está com o sócio */
  reserva: number
  reserva_usos: { id: string; data: string; descricao: string; valor: number }[]
  contas_empresa: ContaEmpresa[]
  /** saldo + direito + extra − contas dele − o que ficou com ele; negativo = passou (desconta do mês seguinte) */
  pode_retirar: number | null
  lancamentos: RetiradaLancamento[]
  /** saídas do extrato para o sócio ainda não lançadas (Tata 20/12) */
  no_extrato: LinhaExtratoRetirada[]
}
export type LinhaExtratoRetirada = { id: string; data: string; valor: number; nome: string | null; tipo: TipoRetirada }
export type RetiradaSaldo = { mes: string; mes_terminou: boolean; socios: SaldoSocio[]; semanas: SemanaLivre[] }

const centavos = (v: number) => Math.round(v * 100)
export const somarPartes = (partes: ParteRetirada[]) => partes.reduce((t, p) => t + centavos(p.valor || 0), 0) / 100

/** Um prestador no mês inteiro: as semanas pagas dele (a semana conta no mês do sábado). */
export type PrestadorMes = { chave: string; rotulo: string; semanas: SemanaLivre[]; livre: number }
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** Agrupa as semanas livres por prestador e mês. */
export function prestadoresDoMes(semanas: SemanaLivre[]): PrestadorMes[] {
  const grupos = new Map<string, PrestadorMes>()
  for (const w of [...semanas].sort((a, b) => a.semana.localeCompare(b.semana))) {
    const sabado = new Date(`${w.semana}T12:00:00Z`)
    sabado.setUTCDate(sabado.getUTCDate() + ((6 - sabado.getUTCDay() + 7) % 7))
    const mes = sabado.toISOString().slice(0, 7)
    const chave = `${mes}|${w.nome}`
    const g = grupos.get(chave) ?? { chave, rotulo: `${w.nome} · ${MESES[Number(mes.slice(5)) - 1]}`, semanas: [], livre: 0 }
    g.semanas.push(w)
    g.livre = (centavos(g.livre) + centavos(w.livre)) / 100
    grupos.set(chave, g)
  }
  return [...grupos.values()].sort((a, b) => b.chave.slice(0, 7).localeCompare(a.chave.slice(0, 7)) || a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
}

/** O valor pago a um prestador, dividido pelas semanas em ordem (cada uma até o que ela tem livre). */
export function dividirPelasSemanas(g: PrestadorMes, valor: number): { semana: string; valor: number }[] {
  let resto = centavos(valor)
  return g.semanas.flatMap((w) => {
    const v = Math.min(resto, centavos(w.livre))
    resto -= v
    return v > 0 ? [{ semana: w.id, valor: v / 100 }] : []
  })
}

/** Pagamentos juntos por pessoa: "Leonardo · 4 semanas". Conta que não é semana de prestador fica sozinha. */
export function pagamentosPorPessoa(pagamentos: DinheiroPrestadores['pagamentos']): { rotulo: string; valor: number; ids: string[] }[] {
  const grupos = new Map<string, { nome: string; valor: number; ids: string[]; semanas: Set<string> }>()
  for (const p of pagamentos) {
    const [, nome, semana] = /^(.*) · semana de (\d\d\/\d\d)$/.exec(p.descricao) ?? [null, null, null]
    const chave = nome ? `n:${nome}` : p.id
    const g = grupos.get(chave) ?? { nome: nome ?? p.descricao, valor: 0, ids: [], semanas: new Set<string>() }
    g.valor = (centavos(g.valor) + centavos(p.valor)) / 100
    g.ids.push(p.id)
    if (semana) g.semanas.add(semana)
    grupos.set(chave, g)
  }
  return [...grupos.values()].map((g) => ({
    rotulo: g.semanas.size === 0 ? g.nome : `${g.nome} · ${g.semanas.size === 1 ? `semana de ${[...g.semanas][0]}` : `${g.semanas.size} semanas`}`, valor: g.valor, ids: g.ids,
  }))
}

/** Dinheiro que o sócio retira para prestadores sem NF: paga eles e o suprimento das vans; a sobra passa de mês e entra no giro. */
export type DinheiroPrestadores = {
  mes: string; desde: string | null; socio_id: string | null
  /** retirado = para prestadores; retirado_caixa = para o caixa; sobra = o que tem em caixa no fim */
  saldo_anterior: number; retirado: number; retirado_caixa: number; sobra: number
  /** cada um com o seu saldo (Tata 30/12): o que sobra dos prestadores não vai para o caixa */
  anterior_prestadores: number; sobra_prestadores: number; anterior_caixa: number; sobra_caixa: number
  pagamentos: { id: string; data: string; descricao: string; valor: number }[]
  suprimentos: { id: string; data: string; van: string; valor: number }[]
  /** semanas pagas de quem não emite NF, ainda sem dizer que foi deste dinheiro */
  faltam: SemanaLivre[]
}

/** Quanto transferir agora: o que o sócio tem a receber de meses fechados e as contas da empresa que ele ainda não pegou. */
export function aTransferir(s: SaldoSocio): { dele: number; contas: number; total: number } {
  const dele = Math.max(centavos(s.a_receber), 0)
  const contas = s.contas_empresa.filter((c) => c.situacao === 'falta').reduce((t, c) => t + centavos(c.valor), 0)
  return { dele: dele / 100, contas: contas / 100, total: (dele + contas) / 100 }
}

/**
 * As duas escolhas do mês anterior (Tata 30/12): pegar a retirada padrão ou o resultado inteiro. `passa` = a parte dele do
 * resultado acima da retirada, que vira "retirada extra" do mês anterior quando ele escolhe o resultado todo (e aí o saldo
 * sobe e não desconta do mês seguinte). `padrao` e `total` = o que falta pegar em cada escolha, sem as contas da empresa.
 */
export function peloResultado(s: SaldoSocio, antes: RetiradaResumo, extraAntes: number): { passa: number; padrao: number; total: number } | null {
  const sugerida = antes.socios.find((x) => x.socio_id === s.socio_id)?.sugerida
  if (!sugerida || !antes.sugerida) return null
  const passa = Math.round(((centavos(antes.resultado) - centavos(antes.sugerida)) * sugerida) / antes.sugerida)
  const padrao = centavos(s.a_receber) - centavos(extraAntes)
  if (passa <= 0 || padrao + passa <= 0) return null
  return { passa: passa / 100, padrao: Math.max(padrao, 0) / 100, total: (padrao + passa) / 100 }
}

/** Texto da sugestão: por que o sistema sugere esse valor. */
export function motivoSugestao(r: RetiradaResumo): string {
  if (r.socios.length === 0) return 'Nenhum sócio cadastrado (Empresa › Sócios).'
  if (r.retirada_padrao == null) return 'Sem retirada padrão cadastrada (Empresa › Sócios): digite quanto cada um pegou.'
  if (r.resultado <= 0) return 'O resultado do mês ficou negativo ou zero: a sugestão é não retirar.'
  if (r.resultado < r.retirada_padrao)
    return 'O resultado do mês ficou abaixo da soma das retiradas padrão: a sugestão é o resultado, dividido pela retirada padrão de cada sócio.'
  return 'A sugestão é a retirada padrão de cada sócio.'
}

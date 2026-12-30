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
/** Pedaço de uma retirada que é da empresa: conta (ligada ou só descrita) ou reserva que fica com o sócio (Tata 30/12). */
export type ParteRetirada = { tipo: 'conta' | 'reserva'; descricao: string; valor: number | null; lancamento_id?: string | null; semana_id?: string | null }
/** Conta da empresa que o sócio paga na conta pessoal: falta pegar, já pegou, ou paga com a reserva. */
export type ContaEmpresa = {
  id: string; descricao: string; valor: number; vencimento: string; parcela: string | null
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

/** Quanto transferir agora: o que o sócio tem a receber de meses fechados e as contas da empresa que ele ainda não pegou. */
export function aTransferir(s: SaldoSocio): { dele: number; contas: number; total: number } {
  const dele = Math.max(centavos(s.a_receber), 0)
  const contas = s.contas_empresa.filter((c) => c.situacao === 'falta').reduce((t, c) => t + centavos(c.valor), 0)
  return { dele: dele / 100, contas: contas / 100, total: (dele + contas) / 100 }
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

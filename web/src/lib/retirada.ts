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
export type RetiradaLancamento = { id: string; data: string; tipo: TipoRetirada; valor: number; observacao: string | null }
export type SaldoSocio = {
  socio_id: string; nome: string; ativo: boolean
  retirada_padrao: number | null; sugerida: number | null
  /** o que passou (negativo) ou sobrou (positivo) dos meses anteriores */
  saldo_anterior: number
  /** padrão enquanto o mês corre; pelo resultado depois que o mês termina */
  direito: number | null
  retirado: number; pro_labore: number; distribuicao: number
  /** saldo + direito − retirado; negativo = passou (desconta do mês seguinte) */
  pode_retirar: number | null
  lancamentos: RetiradaLancamento[]
  /** saídas do extrato para o sócio ainda não lançadas (Tata 20/12) */
  no_extrato: LinhaExtratoRetirada[]
}
export type LinhaExtratoRetirada = { id: string; data: string; valor: number; nome: string | null; tipo: TipoRetirada }
export type RetiradaSaldo = { mes: string; mes_terminou: boolean; socios: SaldoSocio[] }

/** Texto da sugestão: por que o sistema sugere esse valor. */
export function motivoSugestao(r: RetiradaResumo): string {
  if (r.socios.length === 0) return 'Nenhum sócio cadastrado (Cadastros › Sócios).'
  if (r.retirada_padrao == null) return 'Sem retirada padrão cadastrada (Cadastros › Sócios): digite quanto cada um pegou.'
  if (r.resultado <= 0) return 'O resultado do mês ficou negativo ou zero: a sugestão é não retirar.'
  if (r.resultado < r.retirada_padrao)
    return 'O resultado do mês ficou abaixo da soma das retiradas padrão: a sugestão é o resultado, dividido pela retirada padrão de cada sócio.'
  return 'A sugestão é a retirada padrão de cada sócio.'
}

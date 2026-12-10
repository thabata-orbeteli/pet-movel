/** Retirada do sócio e Capital Pet do mês (U27). */
export type RetiradaVan = { van_id: string; nome: string; ativa: boolean; resultado: number; retirada: number | null; sobra: number | null }
export type RetiradaResumo = {
  mes: string
  fechado: boolean
  retirada_padrao: number | null
  pro_labore_padrao: number | null
  resultado: number
  sugerida: number | null
  confirmada: { valor: number; pro_labore: number; distribuicao: number; sugerida: number | null; confirmado_em: string } | null
  capital_pet: number | null
  capital_acumulado: number | null
  meses_confirmados: number
  vans: RetiradaVan[]
}

/** Texto da sugestão: por que o sistema sugere esse valor. */
export function motivoSugestao(r: RetiradaResumo): string {
  if (r.retirada_padrao == null) return 'Sem retirada padrão cadastrada (Cadastros › Retirada do sócio): digite quanto pegou.'
  if (r.resultado <= 0) return 'O resultado do mês ficou negativo ou zero: a sugestão é não retirar.'
  if (r.resultado < r.retirada_padrao) return 'O resultado do mês ficou abaixo da retirada padrão: a sugestão é o resultado.'
  return 'A sugestão é a retirada padrão.'
}

/** Viagem do cliente fixo (U62): sem atendimento da ida até a véspera da volta; no dia da volta já tem banho (D-192). */

export type Viagem = { id: string; ida: string; volta: string; observacao: string | null }

/** Erro do formulário, ou null. Datas em ISO (AAAA-MM-DD). */
export function validarViagem(ida: string, volta: string, hoje: string): string | null {
  if (!ida || !volta) return 'Informe a ida e a volta.'
  if (volta <= ida) return 'A volta tem que ser depois da ida.'
  if (volta <= hoje) return 'Essa viagem já terminou.'
  return null
}

/** Viagens que ainda não terminaram, da mais próxima para a mais distante. */
export function viagensAtuais(lista: Viagem[], hoje: string): Viagem[] {
  return lista.filter((v) => v.volta > hoje).sort((a, b) => a.ida.localeCompare(b.ida))
}

export function textoCancelados(n: number): string {
  if (n === 0) return 'Nenhum atendimento agendado no período.'
  return n === 1 ? '1 atendimento cancelado no período: a vaga ficou livre.' : `${n} atendimentos cancelados no período: as vagas ficaram livres.`
}

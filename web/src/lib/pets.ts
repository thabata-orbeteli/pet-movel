export type Porte = 'P' | 'M' | 'G'
export type Sexo = 'macho' | 'femea'

export const PORTES: Porte[] = ['P', 'M', 'G']

export type RacaOpcao = { id: string; especie_id: string; nome: string; porte_padrao: Porte | null }

/** Porte-padrão da raça, ou null quando a raça manda "definir no pet" (ou não há raça). */
export function porteSugerido(raca: Pick<RacaOpcao, 'porte_padrao'> | null | undefined): Porte | null {
  return raca?.porte_padrao ?? null
}

/**
 * Ao trocar a raça: sugere o porte-padrão da nova raça; sem porte-padrão (ou sem raça), mantém o atual.
 * `sugerido` diz se o porte veio da raça (para a tela avisar "sugerido pela raça").
 */
export function porteAoTrocarRaca(
  nova: Pick<RacaOpcao, 'porte_padrao'> | null | undefined,
  atual: Porte | null,
): { porte: Porte | null; sugerido: boolean } {
  const sugestao = porteSugerido(nova)
  return sugestao ? { porte: sugestao, sugerido: true } : { porte: atual, sugerido: false }
}

export function racasDaEspecie<T extends { especie_id: string }>(racas: T[], especieId: string | null): T[] {
  return especieId ? racas.filter((r) => r.especie_id === especieId) : []
}

/** Ao trocar a espécie, a raça só fica se for da nova espécie. */
export function racaAoTrocarEspecie(racas: Pick<RacaOpcao, 'id' | 'especie_id'>[], racaId: string | null, especieId: string | null): string | null {
  if (!racaId) return null
  const raca = racas.find((r) => r.id === racaId)
  return raca && raca.especie_id === especieId ? racaId : null
}

export type PetEntrada = { nome: string; especie_id: string | null; porte: Porte | null; nascimento: string | null }

/** Hoje no formato AAAA-MM-DD (data local). */
export function hojeISO(agora = new Date()): string {
  const m = String(agora.getMonth() + 1).padStart(2, '0')
  const d = String(agora.getDate()).padStart(2, '0')
  return `${agora.getFullYear()}-${m}-${d}`
}

/** Lista o que falta acertar no pet, em português. */
export function validarPet(p: PetEntrada, agora = new Date()): string[] {
  const erros: string[] = []
  if (!p.nome.trim()) erros.push('Informe o nome do pet.')
  if (!p.especie_id) erros.push('Escolha a espécie do pet.')
  if (!p.porte) erros.push('Escolha o porte do pet (P, M ou G).')
  if (p.nascimento && p.nascimento > hojeISO(agora)) erros.push('A data de nascimento não pode ser no futuro.')
  return erros
}

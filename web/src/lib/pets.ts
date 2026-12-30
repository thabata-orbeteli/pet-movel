export type Porte = 'P' | 'M' | 'G' | 'GG'
export type Sexo = 'macho' | 'femea'

export const PORTES: Porte[] = ['P', 'M', 'G', 'GG']

/** U91: opções de pelagem (gravadas como texto no pet; texto antigo que não casou com a lista continua valendo). */
export const PELAGENS = ['Curta', 'Longa', 'Dupla', 'Encaracolada', 'Dura', 'Sem pelo'] as const
const DETALHE_PELAGEM: Record<string, string> = { Dupla: 'com subpelo', Dura: 'leva trimming ou stripping' }

/** Lista de pelagem; o texto antigo do pet, se for outro, entra como opção para não sumir da tela. */
export function opcoesPelagem(atual?: string | null): { valor: string; rotulo: string; detalhe?: string }[] {
  const lista: string[] = [...PELAGENS]
  if (atual && !lista.includes(atual)) lista.push(atual)
  return lista.map((p) => ({ valor: p, rotulo: p, detalhe: DETALHE_PELAGEM[p] }))
}

export type RacaOpcao = { id: string; especie_id: string; nome: string; porte_padrao: Porte | null; pelagem_padrao: string | null }

/** Porte-padrão da raça, ou null quando a raça manda "definir no pet" (ou não há raça). */
export function porteSugerido(raca: Pick<RacaOpcao, 'porte_padrao'> | null | undefined): Porte | null {
  return raca?.porte_padrao ?? null
}

/**
 * A caixa "G" (cão muito grande, comissão) não aparece quando a raça é porte P (Tata 30/12). Sem raça, sem porte-padrão
 * ou em lista guardada antiga (sem o porte), aparece. Se o G já está marcado, continua visível para poder desmarcar.
 */
export function mostraG(raca: { porte_padrao?: Porte | null } | null | undefined, jaMarcado = false): boolean {
  return jaMarcado || raca?.porte_padrao !== 'P'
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

/** U66: idade a partir da qual o pet com data de nascimento aparece como idoso. */
export const IDADE_IDOSO = 8

/** Idade em anos completos na data de hoje; null sem nascimento. */
export function idadeEmAnos(nascimento: string | null | undefined, agora = new Date()): number | null {
  if (!nascimento) return null
  const [a, m, d] = nascimento.split('-').map(Number)
  const hoje = hojeISO(agora)
  const [ha, hm, hd] = hoje.split('-').map(Number)
  let anos = ha - a
  if (hm < m || (hm === m && hd < d)) anos -= 1
  return anos < 0 ? 0 : anos
}

/** Idoso: marcado à mão no cadastro ou, com nascimento, a partir de IDADE_IDOSO anos. */
export function ehIdoso(p: { idoso?: boolean | null; nascimento?: string | null }, agora = new Date()): boolean {
  if (p.idoso) return true
  const idade = idadeEmAnos(p.nascimento, agora)
  return idade !== null && idade >= IDADE_IDOSO
}

// ---------------------------------------------------------------- U94: nome do pet pela raça (Tata 22/12)

/** "Buldogue Francês (Bulldog Francês)" → "Buldogue Francês"; "Poodle Toy" fica igual. */
export function nomeCurtoRaca(nomeRaca: string): string {
  return nomeRaca.replace(/\s*\(.*\)\s*$/, '').trim()
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Nomes que não são nome de verdade (vieram do Pet Control ou da migração). Igual à lista do banco (priv.nome_pet_generico). */
export const NOMES_GENERICOS = [
  'srd', 'sem raca definida', 'cao', 'cachorro', 'gato',
  'spitz', 'spitz alemao', 'poodle', 'schnauzer', 'schinauzer', 'akita', 'ponsky', 'pomsky',
]

/** Nome vazio ou genérico ("Pet 2", "Srd", "Poodle", o nome de qualquer raça do app): pode virar o nome da raça. */
export function nomeGenerico(nome: string, racas: Pick<RacaOpcao, 'nome'>[]): boolean {
  const n = semAcento(nome)
  if (!n || /^pet\s*\d*$/.test(n) || NOMES_GENERICOS.includes(n)) return true
  return racas.some((r) => {
    const cheio = semAcento(r.nome)
    const dentro = /\((.*)\)/.exec(r.nome)?.[1].split(',').map(semAcento) ?? []
    return n === cheio || n === semAcento(nomeCurtoRaca(r.nome)) || dentro.includes(n)
  })
}

/** Ao escolher a raça: nome vazio ou genérico vira o nome curto da raça; nome de verdade nunca muda. */
export function nomeAoTrocarRaca(nomeAtual: string, raca: Pick<RacaOpcao, 'nome'> | null | undefined, racas: Pick<RacaOpcao, 'nome'>[]): string {
  if (!raca) return nomeAtual
  const curto = nomeCurtoRaca(raca.nome)
  if (!curto || semAcento(curto) === 'srd') return nomeAtual // SRD não vira nome
  return nomeGenerico(nomeAtual, racas) ? curto : nomeAtual
}

// ---------------------------------------------------------------- U98: motivo ao inativar (Tata 22/12)

export const MOTIVOS_INATIVO = ['Faleceu', 'Não atende mais', 'Outro'] as const
export type MotivoInativo = (typeof MOTIVOS_INATIVO)[number]

/** O que vai para o banco: "Outro" com o texto opcional vira "Outro: texto". */
export function motivoParaGravar(motivo: MotivoInativo, detalhe: string): string {
  const d = detalhe.trim().slice(0, 120)
  return motivo === 'Outro' && d ? `Outro: ${d}` : motivo
}

const dataBr = (iso: string) => iso.split('-').reverse().join('/')

/** Ficha do cliente: "Faleceu em 22/12/2026" ou "Inativo desde 22/12/2026" (sem data: "Inativo"). */
export function textoInativo(p: { ativo: boolean; inativo_motivo?: string | null; inativo_em?: string | null }): string | null {
  if (p.ativo) return null
  if (!p.inativo_em) return 'Inativo'
  return p.inativo_motivo === 'Faleceu' ? `Faleceu em ${dataBr(p.inativo_em)}` : `Inativo desde ${dataBr(p.inativo_em)}`
}

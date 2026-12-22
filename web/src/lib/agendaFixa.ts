import { DIAS_DA_SEMANA, type FrequenciaFixa, type Quinzena } from './encaixe'
import { nomeFrequencia, proximasDatas } from './frequencia'
import { formatarJanela, somarDias } from './planejamento'
import { formatarData } from './precos'

export type ItemPosicao = {
  pet_id: string
  servico_id: string
  pet: { nome: string } | null
  servico: { nome: string } | null
}

/** Posição-padrão (recorrência) como vem do banco. `vigencia_fim` é exclusiva. */
export type Posicao = {
  id: string
  frequencia: FrequenciaFixa
  quinzena: Quinzena | null
  semana_do_mes: number | null
  /** U102: de N em N semanas (null no mensal) e a segunda-feira de uma semana em que cai */
  intervalo_semanas?: number | null
  data_base?: string | null
  dia_semana: number
  van_id: string | null
  posicao: number
  janela_inicio: string | null
  janela_fim: string | null
  vigencia_inicio: string
  vigencia_fim: string | null
  /** Thábata 16/12: endereço da posição. Os dois nulos = o endereço do cadastro. */
  endereco_id: string | null
  endereco_avulso: string | null
  endereco: { nome: string } | null
  van: { nome: string } | null
  itens: ItemPosicao[]
}

/** Campos que o Carlos escolhe no formulário (criar ou mudar "para sempre"). */
export type CamposPosicao = {
  frequencia: FrequenciaFixa
  quinzena: Quinzena | null
  semana_do_mes: number | null
  intervalo_semanas?: number | null
  data_base?: string | null
  dia_semana: number
  van_id: string | null
  posicao: number
  janela_inicio: string | null
  janela_fim: string | null
  endereco_id: string | null
  endereco_avulso: string | null
}

export type Itens = { pet_id: string; servico_id: string }[]

export type SituacaoPosicao = 'vigente' | 'futura' | 'encerrada'

export function situacaoPosicao(p: Pick<Posicao, 'vigencia_inicio' | 'vigencia_fim'>, hoje: string): SituacaoPosicao {
  // fim <= início: "não chegou a valer" (mudada ou encerrada no próprio dia de início); não dá para mudar, vai para as encerradas
  if (p.vigencia_fim && (p.vigencia_fim <= hoje || p.vigencia_fim <= p.vigencia_inicio)) return 'encerrada'
  if (p.vigencia_inicio > hoje) return 'futura'
  return 'vigente'
}

/** "Semanal", "Quinzenal", "A cada 3 semanas", "Mensal · última semana do mês". U102: sem letras A/B/C/D. */
export function descreverFrequencia(p: Pick<Posicao, 'frequencia' | 'semana_do_mes' | 'intervalo_semanas'>): string {
  return nomeFrequencia(p)
}

/** U102: próximo banho pela regra, a partir de hoje (ou do início da posição), dentro da vigência; null se não há. */
export function proximoBanho(p: Posicao, hoje: string): string | null {
  const desde = p.vigencia_inicio > hoje ? p.vigencia_inicio : hoje
  const d = proximasDatas(p, desde, 1)[0] ?? null
  return d && (!p.vigencia_fim || d < p.vigencia_fim) ? d : null
}

/** Onde a posição é atendida, quando não é o endereço do cadastro ("em Escritório", "em Rua X, 10"); null = o de sempre. */
export function descreverEnderecoPosicao(p: Pick<Posicao, 'endereco_id' | 'endereco_avulso' | 'endereco'>): string | null {
  if (p.endereco_avulso?.trim()) return `em ${p.endereco_avulso.trim()}`
  if (p.endereco_id) return `em ${p.endereco?.nome ?? 'outro endereço'}`
  return null
}

/** "Quinzenal · semanas A e C · terça · 3º da lista · 9h–11h · em Escritório". */
export function descreverPosicao(p: Posicao): string {
  const dia = DIAS_DA_SEMANA.find((d) => d.valor === p.dia_semana)?.rotulo.toLowerCase()
  const ordem = p.posicao >= 99 ? 'no fim da lista' : `${p.posicao}º da lista`
  // U105 (Tata 22/12): sem van no cartão; o dia nasce na última van do cliente e o Carlos troca na Agenda
  return [descreverFrequencia(p), dia, ordem, formatarJanela(p.janela_inicio, p.janela_fim),
    descreverEnderecoPosicao(p)]
    .filter(Boolean)
    .join(' · ')
}

/** "desde 07/12/2026", "a partir de 14/12/2026", "de 07/12/2026 a 20/12/2026". */
export function descreverPeriodo(p: Pick<Posicao, 'vigencia_inicio' | 'vigencia_fim'>, hoje: string): string {
  if (p.vigencia_fim) {
    if (p.vigencia_fim <= p.vigencia_inicio) return `não chegou a valer (${formatarData(p.vigencia_inicio)})`
    return `de ${formatarData(p.vigencia_inicio)} a ${formatarData(somarDias(p.vigencia_fim, -1))}`
  }
  return p.vigencia_inicio > hoje ? `a partir de ${formatarData(p.vigencia_inicio)}` : `desde ${formatarData(p.vigencia_inicio)}`
}

/** "Thor: Banho; Mel: Banho e tosa". */
export function descreverItens(itens: ItemPosicao[]): string {
  const porPet = new Map<string, string[]>()
  for (const i of itens) {
    const pet = i.pet?.nome ?? 'Pet'
    porPet.set(pet, [...(porPet.get(pet) ?? []), i.servico?.nome ?? 'serviço'])
  }
  return [...porPet].map(([pet, s]) => `${pet}: ${s.join(', ')}`).join('; ')
}

/** Primeira data que dá para escolher em "a partir de" (hoje, ou o início da posição se ainda não começou). */
export function primeiraData(p: Pick<Posicao, 'vigencia_inicio'>, hoje: string): string {
  return p.vigencia_inicio > hoje ? p.vigencia_inicio : hoje
}

/** Data de "a partir de" para mudar, trocar quinzena ou encerrar. Devolve a mensagem, ou null. */
export function validarAPartir(data: string, hoje: string, p?: Pick<Posicao, 'vigencia_inicio' | 'vigencia_fim'>): string | null {
  if (!data) return 'Escolha a data.'
  if (data < hoje) return 'A data não pode ser no passado.'
  if (p && (data < p.vigencia_inicio || (p.vigencia_fim && data >= p.vigencia_fim))) {
    return 'A data precisa estar dentro do período desta posição.'
  }
  return null
}

const CAMPOS: (keyof CamposPosicao)[] = [
  'frequencia', 'semana_do_mes', 'intervalo_semanas', 'data_base', 'dia_semana', 'van_id', 'posicao', 'janela_inicio', 'janela_fim',
]

/** Hora do banco ("09:00:00") e do formulário ("09:00") comparadas iguais. */
const hhmm = (v: string | null) => (v ? v.slice(0, 5) : null)

/** Só os campos que mudaram, no formato de `alterar_recorrencia`. */
export function mudancas(velha: Posicao, nova: CamposPosicao): Partial<CamposPosicao> {
  const saida: Record<string, unknown> = {}
  for (const c of CAMPOS) {
    const antes = c.startsWith('janela') ? hhmm(velha[c] as string | null) : velha[c]
    const depois = c.startsWith('janela') ? hhmm(nova[c] as string | null) : nova[c]
    if (antes !== depois) saida[c] = depois
  }
  // endereço vai sempre em par (o banco troca os dois juntos)
  const avulso = (v: string | null | undefined) => v?.trim() || null
  if ((velha.endereco_id ?? null) !== (nova.endereco_id ?? null) || avulso(velha.endereco_avulso) !== avulso(nova.endereco_avulso)) {
    saida.endereco_id = nova.endereco_id ?? null
    saida.endereco_avulso = avulso(nova.endereco_avulso)
  }
  return saida as Partial<CamposPosicao>
}

/** Pets e serviços mudaram? (ordem não importa; repetidos contam uma vez) */
export function itensMudaram(velhos: Itens, novos: Itens): boolean {
  const chave = (l: Itens) => [...new Set(l.map((i) => `${i.pet_id}|${i.servico_id}`))].sort().join(',')
  return chave(velhos) !== chave(novos)
}

/** App da van: tipos da lista do dia e regras puras (paradas, endereço, mapa, ordem dos contatos). */

export type SituacaoAtendimento = 'agendado' | 'em_andamento' | 'finalizado' | 'cancelado'

export type CondominioVan = { id: string; nome: string; rua: string | null; numero: string | null; bairro: string | null; cidade: string | null }

export type ClienteVan = {
  id: string
  nome: string
  torre: string | null
  apto: string | null
  rua: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  restricao_horario: string | null
  recado_equipe: string | null
  condominio: CondominioVan | null
}

export type ItemVan = {
  id: string
  pet_id: string
  feito: boolean | null
  g: boolean
  origem: 'agendado' | 'a_mais'
  pet: { nome: string; observacoes: string | null; raca: { nome: string } | null }
  servico: { nome: string }
}

/** Contato de leva e busca como a equipe vê: sem telefone; identificado por cliente + nome. */
export type ContatoVan = { cliente_id: string; nome: string; quem_e: string | null; principal: boolean }

export type AtendimentoVan = {
  id: string
  ordem: number
  situacao: SituacaoAtendimento
  janela_inicio: string | null
  janela_fim: string | null
  hora_no_local: string | null
  hora_iniciado: string | null
  hora_finalizado: string | null
  hora_entregue: string | null
  cliente: ClienteVan
  itens: ItemVan[]
}

export type ListaDia = {
  data: string
  vanId: string
  atendimentos: AtendimentoVan[]
  contatos: ContatoVan[]
  /** hora em que a lista foi guardada no celular (ISO) */
  guardadaEm: string
  /** true = sem sinal, mostrando a lista guardada */
  semSinal: boolean
}

/**
 * Número da parada de cada atendimento (mesma regra do banco, priv.paradas): atendimentos seguidos,
 * não cancelados, no mesmo condomínio são uma parada; casa é sempre parada sozinha; cancelado não separa.
 */
export function paradas(lista: AtendimentoVan[]): Map<string, number> {
  const ordenada = [...lista].sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id))
  const r = new Map<string, number>()
  let n = 0
  let anterior: string | null | undefined
  for (const a of ordenada) {
    if (a.situacao === 'cancelado') continue
    const cond = a.cliente.condominio?.id ?? null
    if (cond === null || anterior === undefined || cond !== anterior) n++
    r.set(a.id, n)
    anterior = cond
  }
  return r
}

/** Endereço para a equipe: condomínio (rua e número dele) ou casa (rua e número do cliente). */
export function endereco(c: ClienteVan): string {
  const base = c.condominio ?? c
  const ruaNumero = [base.rua, base.numero].filter(Boolean).join(', ')
  return [ruaNumero, base.bairro, base.cidade].filter(Boolean).join(' · ')
}

/** Onde é dentro do condomínio (torre e apartamento). */
export function unidade(c: ClienteVan): string | null {
  if (!c.condominio) return null
  const partes = [c.torre && `Torre ${c.torre}`, c.apto && `Apto ${c.apto}`].filter(Boolean)
  return partes.length ? partes.join(' · ') : null
}

function consulta(c: ClienteVan): string {
  const base = c.condominio ?? c
  return [[base.rua, base.numero].filter(Boolean).join(', '), base.bairro, base.cidade].filter(Boolean).join(', ')
}

export function linkWaze(c: ClienteVan): string {
  return `https://waze.com/ul?q=${encodeURIComponent(consulta(c))}&navigate=yes`
}

export function linkMaps(c: ClienteVan): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(consulta(c))}`
}

/** "09:00 às 11:00" (sem segundos). */
export function janela(a: Pick<AtendimentoVan, 'janela_inicio' | 'janela_fim'>): string | null {
  if (!a.janela_inicio || !a.janela_fim) return null
  return `${a.janela_inicio.slice(0, 5)} às ${a.janela_fim.slice(0, 5)}`
}

/** Contatos de leva e busca do cliente, principal primeiro. */
export function contatosDoCliente(contatos: ContatoVan[], clienteId: string): ContatoVan[] {
  return contatos
    .filter((c) => c.cliente_id === clienteId)
    .sort((a, b) => Number(b.principal) - Number(a.principal) || a.nome.localeCompare(b.nome, 'pt-BR'))
}

const QUEM_E: Record<string, string> = {
  dono: 'dono(a)', familiar: 'familiar', funcionaria: 'funcionária', portaria: 'portaria', outro: '',
}
export function quemE(q: string | null): string {
  return q ? QUEM_E[q] ?? '' : ''
}

/** Pets do atendimento com os serviços de cada um (ordem do nome). */
export function petsDoAtendimento(a: AtendimentoVan): { petId: string; nome: string; raca: string | null; observacoes: string | null; servicos: string[] }[] {
  const m = new Map<string, { petId: string; nome: string; raca: string | null; observacoes: string | null; servicos: string[] }>()
  for (const i of a.itens) {
    const p = m.get(i.pet_id) ?? { petId: i.pet_id, nome: i.pet.nome, raca: i.pet.raca?.nome ?? null, observacoes: i.pet.observacoes, servicos: [] }
    p.servicos.push(i.servico.nome)
    m.set(i.pet_id, p)
  }
  return [...m.values()].sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'))
}

export function horaCurta(iso: string | null): string | null {
  if (!iso) return null
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
}

/** Andamento em palavras (para quem lê a lista). */
export function andamento(a: AtendimentoVan): string {
  if (a.situacao === 'cancelado') return 'Cancelado'
  if (a.hora_entregue) return `Entregue ${horaCurta(a.hora_entregue)}`
  if (a.hora_finalizado) return `Finalizado ${horaCurta(a.hora_finalizado)}`
  if (a.hora_iniciado) return `Iniciado ${horaCurta(a.hora_iniciado)}`
  if (a.hora_no_local) return `No local ${horaCurta(a.hora_no_local)}`
  return 'A fazer'
}

/** Data de hoje em Brasília (AAAA-MM-DD). */
export function hojeSP(agora = new Date()): string {
  return agora.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
}

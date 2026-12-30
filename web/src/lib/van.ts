/** App da van: tipos da lista do dia e regras puras (paradas, endereço, mapa, ordem dos contatos). */
import { chaveParada, rotulosUnidade, type TipoCondominio } from './condominio'
import { ehIdoso, type Porte } from './pets'

export type SituacaoAtendimento = 'agendado' | 'em_andamento' | 'finalizado' | 'cancelado'

export type CondominioVan = {
  id: string; nome: string; rua: string | null; numero: string | null; bairro: string | null; cidade: string | null
  /** U54: ausente em listas guardadas antes = prédios */
  tipo?: TipoCondominio
}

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
  /** U48: "Costuma demorar para descer" (ausente em dados guardados antes) */
  demora_descer?: boolean
  /** U20: endereço comercial (nome da empresa); ausente em dados guardados antes */
  empresa_nome?: string | null
  condominio: CondominioVan | null
}

export type ItemVan = {
  id: string
  pet_id: string
  feito: boolean | null
  g: boolean
  origem: 'agendado' | 'a_mais'
  pet: { nome: string; observacoes: string | null; nota_equipe?: string | null; idoso?: boolean | null; nascimento?: string | null; raca: { nome: string; porte_padrao?: Porte | null } | null }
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
  /** U48: último "Pode mandar descer" aceito pelo banco */
  mandar_descer_em?: string | null
  /** U119: último "Chamar o cliente" e quando o Carlos respondeu */
  alerta_motivo?: string | null
  alerta_em?: string | null
  alerta_respondido_em?: string | null
  /** resposta do Carlos ao "Ajuda" (a última) */
  /** observação do Carlos só deste dia; ausente em dados guardados antes */
  observacao_dia?: string | null
  resposta_suporte?: string | null
  resposta_suporte_em?: string | null
  /** U64: nome do lugar quando não é o endereço do cadastro ("Creche"); `cliente` já vem com o endereço do dia */
  local?: string | null
  cliente: ClienteVan
  itens: ItemVan[]
  /** 19/12: fotos do recado já gravadas no banco (ausente em listas guardadas antes) */
  fotos?: { id: string }[]
}

/** Fotos do recado da equipe por atendimento (Thábata 19/12; o banco também recusa a 4ª). */
export const MAX_FOTOS_RECADO = 3

/** Quantas fotos ainda cabem: as gravadas no banco e as que ainda estão na fila deste celular contam. */
export function fotosQueCabem(a: Pick<AtendimentoVan, 'id' | 'fotos'>, pendentes: { funcao: string; args: Record<string, unknown> }[]): number {
  const naFila = pendentes.filter((p) => p.funcao === 'anexar_foto_atendimento' && p.args.p_atendimento === a.id).length
  return Math.max(0, MAX_FOTOS_RECADO - (a.fotos?.length ?? 0) - naFila)
}

/** Para "+ Fiz outro serviço": pets ativos dos clientes da lista e serviços ativos (sem preço). */
export type PetVan = { id: string; nome: string; cliente_id: string; raca?: { porte_padrao: Porte | null } | null }
export type ServicoVan = { id: string; nome: string }

export type EscalaVan = { prestador_id: string; funcao: 'motorista' | 'banhista' | 'tosador'; confirmado_em: string | null }
export type PessoaEquipe = { id: string; nome: string; funcao?: 'banhista' | 'tosador' | 'motorista' }

export type ListaDia = {
  data: string
  vanId: string
  atendimentos: AtendimentoVan[]
  contatos: ContatoVan[]
  pets?: PetVan[]
  servicos?: ServicoVan[]
  escala?: EscalaVan[]
  equipe?: PessoaEquipe[]
  /** hora em que a lista foi guardada no celular (ISO) */
  guardadaEm: string
  /** true = sem sinal, mostrando a lista guardada */
  semSinal: boolean
}

/**
 * Número da parada de cada atendimento (mesma regra do banco, priv.paradas): atendimentos seguidos,
 * não cancelados, no mesmo condomínio de prédios são uma parada; casa e cliente de condomínio de casas são
 * sempre parada sozinha; cancelado não separa.
 */
export function paradas(lista: AtendimentoVan[]): Map<string, number> {
  const ordenada = [...lista].sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id))
  const r = new Map<string, number>()
  let n = 0
  let anterior: string | null | undefined
  for (const a of ordenada) {
    if (a.situacao === 'cancelado') continue
    const cond = chaveParada(a.cliente.condominio)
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

/** Onde é dentro do condomínio (torre e apto, ou quadra e casa), ou a empresa do endereço comercial. */
export function unidade(c: ClienteVan): string | null {
  if (!c.condominio) return c.empresa_nome ? `Empresa ${c.empresa_nome}` : c.apto ? `Apto ${c.apto}` : null
  const r = rotulosUnidade(c.condominio.tipo)
  const partes = [c.torre && `${r.torre} ${c.torre}`, c.apto && `${r.apto} ${c.apto}`].filter(Boolean)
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

/**
 * Um botão só de GPS (Thábata 16/12): no Android, `geo:` faz o celular perguntar qual app de mapa usar (Waze,
 * Google Maps...) e pode lembrar a escolha; no iPhone abre o Mapas da Apple; no computador, o Google Maps.
 */
export function linkGps(c: ClienteVan, agente: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): string {
  const q = encodeURIComponent(consulta(c))
  if (/android/i.test(agente)) return `geo:0,0?q=${q}`
  if (/iphone|ipad|ipod/i.test(agente)) return `https://maps.apple.com/?q=${q}`
  return linkMaps(c)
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

export type PetDoAtendimento = { petId: string; nome: string; raca: string | null; observacoes: string | null; notaEquipe: string | null; idoso: boolean; servicos: string[] }

/** Pets do atendimento com os serviços de cada um (ordem do nome). */
export function petsDoAtendimento(a: AtendimentoVan, agora = new Date()): PetDoAtendimento[] {
  const m = new Map<string, PetDoAtendimento>()
  for (const i of a.itens) {
    const p = m.get(i.pet_id) ?? { petId: i.pet_id, nome: i.pet.nome, raca: i.pet.raca?.nome ?? null, observacoes: i.pet.observacoes, notaEquipe: i.pet.nota_equipe ?? null, idoso: ehIdoso(i.pet, agora), servicos: [] }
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

// ---------------------------------------------------------------- toques (T29)

export type Toque = 'no_local' | 'iniciado' | 'finalizado' | 'entregue'

export const NOME_TOQUE: Record<Toque, string> = {
  no_local: 'No local', iniciado: 'Iniciado', finalizado: 'Finalizado', entregue: 'Entregue',
}

/** Texto do botão de cada toque na tela da van (Thábata 19/12: só "Iniciar" e "Finalizar"). */
export const BOTAO_TOQUE: Record<Toque, string> = {
  no_local: 'Cheguei', iniciado: 'Iniciar', finalizado: 'Finalizar', entregue: 'Entregue',
}

/**
 * Thábata 19/12: a equipe só toca "Iniciar" e "Finalizar" (muito botão). "No local" e "Entregue" ficam
 * escondidos, não apagados: banco, fila e relatórios continuam aceitando. Para voltar, `true` aqui.
 */
export const TOQUES_COMPLETOS = false

/** Próximo toque do botão único (nulo = acabou ou cancelado). */
export function proximoToque(a: AtendimentoVan): Toque | null {
  if (a.situacao === 'cancelado' || a.hora_entregue) return null
  if (a.hora_finalizado || a.situacao === 'finalizado') return TOQUES_COMPLETOS ? 'entregue' : null
  if (a.hora_iniciado) return 'finalizado'
  if (a.hora_no_local || !TOQUES_COMPLETOS) return 'iniciado'
  return 'no_local'
}

export function finalizou(a: AtendimentoVan): boolean {
  return a.situacao === 'finalizado' || !!a.hora_finalizado
}

/**
 * O "Ajuda" vale até a equipe seguir em frente (Tata 23/12): encerra quando este está finalizado E algum atendimento
 * depois dele na lista já foi iniciado (ou finalizado direto). Cancelado não conta; o último do dia não encerra.
 */
export function ajudaEncerrada(a: AtendimentoVan, lista: AtendimentoVan[]): boolean {
  if (!finalizou(a)) return false
  const depois = lista.slice(lista.findIndex((x) => x.id === a.id) + 1)
  return depois.some((x) => x.situacao !== 'cancelado' && (!!x.hora_iniciado || finalizou(x)))
}

/** U119: "Chamar o cliente" (ou motivo antigo) que o Carlos ainda não respondeu. */
export function avisoEmAberto(a: AtendimentoVan): { motivo: string; hora: string } | null {
  if (!a.alerta_em || a.alerta_respondido_em || a.situacao === 'cancelado') return null
  return { motivo: a.alerta_motivo ?? 'Aviso', hora: a.alerta_em }
}

/** Resposta do Carlos, enquanto a van não pedir de novo depois dela. */
export function respostaAtual(a: AtendimentoVan): { texto: string; hora: string | null } | null {
  if (!a.resposta_suporte) return null
  const em = a.resposta_suporte_em ?? null
  if (em && avisoEmAberto(a) && new Date(a.alerta_em!).getTime() > new Date(em).getTime()) return null
  return { texto: a.resposta_suporte, hora: em }
}

/** Ação ainda guardada no celular, como a tela precisa dela. */
export type Pendente = { funcao: string; args: Record<string, unknown> }

/**
 * Mostra na lista o que a equipe já tocou e ainda não chegou ao banco (sem sinal): as horas do celular
 * entram onde o banco ainda não tem hora; "No local" vale para a parada; finalizar marca como finalizado.
 * Devolve também quais atendimentos têm algo a enviar.
 */
export function aplicarPendentes(lista: AtendimentoVan[], pendentes: Pendente[]): { atendimentos: AtendimentoVan[]; aEnviar: Set<string> } {
  const porId = new Map(lista.map((a) => [a.id, { ...a }]))
  const nParada = paradas(lista)
  const aEnviar = new Set<string>()
  for (const p of pendentes) {
    const id = String(p.args.p_atendimento ?? '')
    const a = porId.get(id)
    if (!a) continue
    aEnviar.add(id)
    const hora = String(p.args.p_hora_celular ?? '')
    if (p.funcao === 'anotar_pet') {
      // U49: a anotação a enviar já aparece no card
      const pet = String(p.args.p_pet ?? '')
      a.itens = a.itens.map((i) => i.pet_id === pet ? { ...i, pet: { ...i.pet, nota_equipe: String(p.args.p_texto ?? '') } } : i)
      continue
    }
    if (p.funcao === 'finalizar_atendimento') {
      a.hora_finalizado ??= hora
      if (a.situacao !== 'cancelado') a.situacao = 'finalizado'
      continue
    }
    if (p.funcao !== 'registrar_evento') continue
    const tipo = p.args.p_tipo
    if (tipo === 'avisar_carlos') {
      // o banco também só fica com o último pedido, que reabre o aviso
      if (!a.alerta_em || new Date(hora).getTime() > new Date(a.alerta_em).getTime()) {
        a.alerta_em = hora
        a.alerta_respondido_em = null
        a.alerta_motivo = String((p.args.p_dados as { motivo?: string } | undefined)?.motivo ?? 'Aviso')
      }
      continue
    }
    const alvos = tipo === 'no_local' && nParada.has(id)
      ? [...porId.values()].filter((x) => nParada.get(x.id) === nParada.get(id) && x.situacao !== 'cancelado')
      : [a]
    for (const x of alvos) {
      if (tipo === 'no_local') x.hora_no_local ??= hora
      if (tipo === 'iniciado') x.hora_iniciado ??= hora
      if (tipo === 'entregue') x.hora_entregue ??= hora
      if (tipo !== 'mandar_descer' && x.situacao === 'agendado') x.situacao = 'em_andamento'
    }
  }
  return { atendimentos: lista.map((a) => porId.get(a.id)!), aEnviar }
}

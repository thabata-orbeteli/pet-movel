import { mensagemErro } from '../lib/erros'
import type { FrequenciaFixa, Quinzena } from '../lib/encaixe'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type PedidoAberto = {
  id: string
  cliente_id: string
  pedido: string
  data_pedido: string
  cliente: {
    nome: string
    torre: string | null
    apto: string | null
    bairro: string | null
    condominio: { nome: string; bairro: string | null } | null
  }
}

/** Pedidos abertos, do mais antigo para o mais novo. */
export async function listarPedidosAbertos(): Promise<PedidoAberto[]> {
  const data = ok(
    await banco()
      .from('pedido_encaixe')
      .select('id, cliente_id, pedido, data_pedido, cliente!pedido_encaixe_cliente_id_fkey(nome, torre, apto, bairro, condominio!cliente_condominio_id_fkey(nome, bairro))')
      .eq('situacao', 'aberto')
      .order('data_pedido')
      .order('created_at'),
  )
  return data as unknown as PedidoAberto[]
}

export async function listarVans(): Promise<{ id: string; nome: string }[]> {
  return ok(await banco().from('van').select('id, nome').eq('ativa', true).order('nome'))
}

export async function criarPedido(clienteId: string, pedido: string): Promise<void> {
  const texto = pedido.trim()
  if (!texto) throw new Error('Escreva o que o cliente pediu.')
  ok(await banco().from('pedido_encaixe').insert({ cliente_id: clienteId, pedido: texto }))
}

export async function cancelarPedido(id: string): Promise<void> {
  ok(await banco().from('pedido_encaixe').update({ situacao: 'cancelado' }).eq('id', id).eq('situacao', 'aberto'))
}

type Itens = { pet_id: string; servico_id: string }[]

export type EncaixeUmaVez = {
  data: string
  van_id: string
  janela_inicio: string | null
  janela_fim: string | null
  itens: Itens
  /** U64: nulos = endereço do cadastro */
  endereco_id?: string | null
  endereco_avulso?: string | null
  observacao_dia?: string | null
}

/** Vira atendimento (origem "encaixe") no fim da lista da van e o pedido fica encaixado. Devolve o id do atendimento. */
export async function encaixarUmaVez(pedido: { id: string; cliente_id: string }, e: EncaixeUmaVez): Promise<string> {
  const { itens, ...dados } = e
  return ok<string>(
    await banco().rpc('encaixar_pedido', { p_pedido: pedido.id, p_tipo: 'unica', p_dados: dados, p_itens: itens }),
  )
}

export type EncaixeFixo = {
  frequencia: FrequenciaFixa
  quinzena: Quinzena | null
  semana_do_mes: number | null
  /** U102: de N em N semanas a partir da semana do primeiro banho */
  intervalo_semanas?: number | null
  data_base?: string | null
  dia_semana: number
  /** U105: a posição não tem van (null); o dia nasce na última van do cliente */
  van_id: string | null
  posicao: number
  janela_inicio: string | null
  janela_fim: string | null
  vigencia_inicio: string
  itens: Itens
}

/** Vira posição fixa a partir de uma data (dias já projetados) e o pedido fica encaixado. Devolve o id da recorrência. */
export async function encaixarFixo(pedido: { id: string; cliente_id: string }, e: EncaixeFixo): Promise<string> {
  const { itens, ...dados } = e
  return ok<string>(
    await banco().rpc('encaixar_pedido', { p_pedido: pedido.id, p_tipo: 'fixo', p_dados: dados, p_itens: itens }),
  )
}

// ---------------------------------------------------------------- mensais sem dia fixo (U63)

type ClienteLocal = PedidoAberto['cliente']

export type MensalNaVez = {
  id: string
  cliente_id: string
  /** Último atendimento não cancelado (null = nenhum). */
  ultimo: string | null
  /** A vez dele: 1 mês depois do último atendimento. */
  vence: string
  atrasado: boolean
  cliente: ClienteLocal
}

/** Mensais que vencem em até 7 dias ou já venceram, do mais atrasado para o mais novo. */
export async function listarMensaisNaVez(): Promise<MensalNaVez[]> {
  const vez = ok<Omit<MensalNaVez, 'cliente'>[]>(await banco().rpc('mensais_a_encaixar'))
  if (vez.length === 0) return []
  const clientes = ok(
    await banco()
      .from('cliente')
      .select('id, nome, torre, apto, bairro, condominio!cliente_condominio_id_fkey(nome, bairro)')
      .in('id', vez.map((v) => v.cliente_id)),
  ) as unknown as (ClienteLocal & { id: string })[]
  const porId = new Map(clientes.map((c) => [c.id, c]))
  return vez.filter((v) => porId.has(v.cliente_id)).map((v) => ({ ...v, cliente: porId.get(v.cliente_id)! }))
}

/** "Pular este mês": sai da lista e volta no mês seguinte. Devolve a nova vez. */
export async function pularMesMensal(id: string): Promise<string> {
  return ok<string>(await banco().rpc('pular_mes_mensal', { p_mensal: id }))
}

/** Encaixa o mensal num dia (atendimento comum, origem "encaixe"). Devolve o id do atendimento. */
export async function encaixarMensal(clienteId: string, e: EncaixeUmaVez): Promise<string> {
  const { itens, ...dados } = e
  return ok<string>(
    await banco().rpc('criar_atendimento', { p_dados: { ...dados, cliente_id: clienteId, origem: 'encaixe' }, p_itens: itens }),
  )
}

/** U105: van em que o cliente foi atendido por último (finalizado; sem finalizado, o último agendado). Para pré-preencher. */
export async function ultimaVanCliente(clienteId: string): Promise<string | null> {
  const finalizado = ok<{ van_id: string }[]>(await banco().from('atendimento').select('van_id')
    .eq('cliente_id', clienteId).eq('situacao', 'finalizado').order('data', { ascending: false }).limit(1))
  if (finalizado[0]) return finalizado[0].van_id
  const agendado = ok<{ van_id: string }[]>(await banco().from('atendimento').select('van_id')
    .eq('cliente_id', clienteId).neq('situacao', 'cancelado').order('data', { ascending: false }).limit(1))
  return agendado[0]?.van_id ?? null
}

import { mensagemErro } from '../lib/erros'
import type { FrequenciaFixa, Quinzena } from '../lib/encaixe'
import { supabase } from '../lib/supabase'
import { criarAvulso } from './planejamento'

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
      .select('id, cliente_id, pedido, data_pedido, cliente(nome, torre, apto, bairro, condominio(nome, bairro))')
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
}

/** Vira atendimento (origem "encaixe") no fim da lista da van. Devolve o id do atendimento. */
export async function encaixarUmaVez(pedido: { id: string; cliente_id: string }, e: EncaixeUmaVez): Promise<string> {
  const b = banco()
  const atendimentoId = await criarAvulso({ ...e, cliente_id: pedido.cliente_id, origem: 'encaixe' })
  const r = await b.from('pedido_encaixe').update({ situacao: 'encaixado', atendimento_id: atendimentoId }).eq('id', pedido.id)
  if (r.error) {
    await b.from('atendimento').delete().eq('id', atendimentoId) // os itens saem junto (cascade)
    throw new Error(mensagemErro(r.error))
  }
  return atendimentoId
}

export type EncaixeFixo = {
  frequencia: FrequenciaFixa
  quinzena: Quinzena | null
  semana_do_mes: number | null
  dia_semana: number
  van_id: string
  posicao: number
  janela_inicio: string | null
  janela_fim: string | null
  vigencia_inicio: string
  itens: Itens
}

/** Vira recorrência a partir de uma data, gera os dias e marca o pedido. Devolve o id da recorrência. */
export async function encaixarFixo(pedido: { id: string; cliente_id: string }, e: EncaixeFixo): Promise<string> {
  const b = banco()
  const { itens, ...campos } = e
  const { id } = ok<{ id: string }>(
    await b.from('recorrencia').insert({ ...campos, cliente_id: pedido.cliente_id }).select('id').single(),
  )
  const desfazer = async () => {
    await b.from('atendimento').delete().eq('recorrencia_id', id)
    await b.from('recorrencia').delete().eq('id', id) // os itens saem junto (cascade)
  }
  try {
    const unicos = [...new Map(itens.map((i) => [`${i.pet_id}|${i.servico_id}`, i])).values()]
    ok(await b.from('recorrencia_item').insert(unicos.map((i) => ({ ...i, recorrencia_id: id }))))
    ok(await b.rpc('projetar_agenda', { p_ate: null, p_recorrencia: id }))
    ok(await b.from('pedido_encaixe').update({ situacao: 'encaixado', recorrencia_id: id }).eq('id', pedido.id))
  } catch (x) {
    await desfazer()
    throw x
  }
  return id
}

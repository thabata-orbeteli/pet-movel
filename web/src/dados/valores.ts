// Valores, ajuste e correção de serviços: só o Carlos (as funções do banco recusam a van).
import { supabase } from '../lib/supabase'
import { mensagemErro } from '../lib/erros'
import { agruparValores, type ValorItem } from '../lib/valores'
import type { ItemDia, Situacao } from '../lib/planejamento'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

/** Valor previsto (antes de finalizar) ou gravado (depois) de cada serviço que conta, por atendimento. */
export async function carregarValores(atendimentos: string[]): Promise<Map<string, ValorItem[]>> {
  if (atendimentos.length === 0) return new Map()
  const linhas: ValorItem[] = []
  for (let i = 0; i < atendimentos.length; i += 500) {
    const r = ok<ValorItem[]>(await banco().rpc('valores_atendimentos', { p_atendimentos: atendimentos.slice(i, i + 500) }))
    for (const l of r ?? []) linhas.push({ ...l, valor: l.valor == null ? null : Number(l.valor), valor_original: l.valor_original == null ? null : Number(l.valor_original) })
  }
  return agruparValores(linhas)
}

/** "Ajustar valor" de um serviço já finalizado (também preenche o "sem preço"). Motivo obrigatório. */
export async function ajustarValor(itemId: string, valor: number, motivo: string): Promise<void> {
  ok(await banco().rpc('ajustar_valor_item', { p_item: itemId, p_valor: valor, p_motivo: motivo }))
}

/** "Corrigir serviços" de um atendimento finalizado (T41): o que foi feito, a mais, G e motivo. */
export async function corrigirServicos(
  atendimentoId: string,
  itensFeitos: string[],
  aMais: { pet_id: string; servico_id: string }[],
  petsG: string[],
  motivo: string,
): Promise<void> {
  ok(await banco().rpc('corrigir_atendimento_finalizado', {
    p_atendimento: atendimentoId, p_itens_feitos: itensFeitos, p_a_mais: aMais, p_pets_g: petsG, p_motivo: motivo,
  }))
}

export type AtendimentoCliente = {
  id: string
  data: string
  situacao: Situacao
  van: { nome: string } | null
  cliente: { id: string }
  itens: ItemDia[]
}

/** Atendimentos do cliente num mês (ficha do cliente), com os serviços. `mes` = AAAA-MM. */
export async function listarAtendimentosCliente(clienteId: string, mes: string): Promise<AtendimentoCliente[]> {
  const [a, m] = mes.split('-').map(Number)
  const fim = new Date(a, m, 0).getDate()
  return listarAtendimentosClientePeriodo(clienteId, `${mes}-01`, `${mes}-${String(fim).padStart(2, '0')}`, 200)
}

/** Atendimentos do cliente de `de` a `ate` (AAAA-MM-DD), com os serviços (relatório por cliente; Thábata 19/12). */
export async function listarAtendimentosClientePeriodo(clienteId: string, de: string, ate: string, limite = 1000): Promise<AtendimentoCliente[]> {
  type Linha = Omit<AtendimentoCliente, 'cliente'> & { cliente_id: string }
  const r = ok(await banco().from('atendimento')
    .select('id, data, situacao, cliente_id, van!atendimento_van_id_fkey(nome), itens:atendimento_item!atendimento_item_atendimento_id_fkey(id, origem, feito, g, pet!atendimento_item_pet_id_fkey(id, nome, porte, raca!pet_raca_id_fkey(porte_padrao)), servico!atendimento_item_servico_id_fkey(id, nome))')
    .eq('cliente_id', clienteId).gte('data', de).lte('data', ate)
    .order('data').order('ordem').limit(limite)) as unknown as Linha[] | null
  return (r ?? []).map(({ cliente_id, ...x }) => ({ ...x, cliente: { id: cliente_id } }))
}

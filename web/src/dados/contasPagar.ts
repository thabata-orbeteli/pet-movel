import type { Acerto } from '../lib/acerto'
import type { FormaPagamento, FornecedorPlanilha } from '../lib/contasPagar'
import { mensagemErro } from '../lib/erros'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type Fornecedor = {
  id: string; nome: string; cnpj: string | null; categoria_id: string | null; ativo: boolean
  /** não emite NF (Uber, Zul): no lugar da NF sai sem_nf_texto (vazio = "Relatório") */
  usa_recibo: boolean; sem_nf_texto: string | null
}
export type FornecedorForm = { nome: string; cnpj: string | null; categoria_id: string | null; usa_recibo?: boolean; sem_nf_texto?: string | null }

export const listarFornecedores = async () =>
  ok<Fornecedor[]>(await banco().from('fornecedor').select('id, nome, cnpj, categoria_id, ativo, usa_recibo, sem_nf_texto').order('nome'))
export async function criarFornecedor(f: FornecedorForm): Promise<string> {
  return ok<{ id: string }>(await banco().from('fornecedor').insert(f).select('id').single()).id
}
export const editarFornecedor = async (id: string, f: Partial<FornecedorForm> & { ativo?: boolean }) =>
  void ok(await banco().from('fornecedor').update(f).eq('id', id))

/** Cria os fornecedores novos e completa CNPJ e categoria vazios dos que já existem (D-159). */
export async function importarFornecedores(linhas: FornecedorPlanilha[]): Promise<{ novos: number; atualizados: number; iguais: number }> {
  return ok(await banco().rpc('importar_fornecedores', { p_linhas: linhas }))
}

export type DivisaoFixa = 'todas' | 'uma' | 'duas'
export type ContaFixa = {
  id: string; descricao: string; fornecedor_id: string | null; categoria_id: string; valor: number; valor_varia: boolean
  dia_vencimento: number; divisao: DivisaoFixa; van1_id: string | null; van2_id: string | null; ativa: boolean
  comeca_em: string | null
  acerto?: Acerto | null; acerto_socio_id?: string | null
}
export type ContaFixaForm = Omit<ContaFixa, 'id' | 'ativa'>

export async function listarContasFixas(): Promise<ContaFixa[]> {
  const l = ok<ContaFixa[]>(await banco().from('conta_fixa')
    .select('id, descricao, fornecedor_id, categoria_id, valor, valor_varia, dia_vencimento, divisao, van1_id, van2_id, ativa, comeca_em, acerto, acerto_socio_id')
    .order('dia_vencimento').order('descricao'))
  return l.map((c) => ({ ...c, valor: Number(c.valor) }))
}
export const criarContaFixa = async (f: ContaFixaForm) => void ok(await banco().from('conta_fixa').insert(f))
export const editarContaFixa = async (id: string, f: Partial<ContaFixaForm> & { ativa?: boolean }) =>
  void ok(await banco().from('conta_fixa').update(f).eq('id', id))

export type ContaPagar = {
  id: string; vencimento: string; valor: number; descricao: string | null; categoria_id: string | null
  fornecedor_id: string | null; conta_fixa_id: string | null; nf: string | null; mes: string
  acerto?: Acerto | null; acerto_socio_id?: string | null
}

/** Cria as contas fixas do mês e os avisos do sino (não duplica). */
export const atualizarContasAPagar = async () => ok<number>(await banco().rpc('atualizar_contas_a_pagar'))

/** Despesas ainda não pagas, com vencimento (sem as compras da fatura do cartão). */
export async function listarContasAPagar(): Promise<ContaPagar[]> {
  const l = ok<ContaPagar[]>(await banco().from('lancamento_financeiro')
    .select('id, vencimento, valor, descricao, categoria_id, fornecedor_id, conta_fixa_id, nf, mes, acerto, acerto_socio_id')
    .eq('tipo', 'despesa').is('apagado_em', null).is('pago_em', null).not('vencimento', 'is', null)
    .is('fatura_cartao_id', null) // compras da fatura do cartão: a conta é a fatura (U24)
    .order('vencimento'))
  return l.map((c) => ({ ...c, valor: Number(c.valor) }))
}

export type ContaDoMes = ContaPagar & { pago_em: string | null; forma_pagamento: string | null }

/**
 * Contas (despesas com vencimento) que contam no mês `mes` (AAAA-MM-01), pagas ou não, sem as compras da fatura do
 * cartão. O mês é o de referência: o do vencimento, ou o do pagamento se foi paga antes (Thábata 18/12).
 */
export async function listarContasDoMes(mes: string): Promise<ContaDoMes[]> {
  const l = ok<ContaDoMes[]>(await banco().from('lancamento_financeiro')
    .select('id, vencimento, valor, descricao, categoria_id, fornecedor_id, conta_fixa_id, nf, mes, pago_em, forma_pagamento, acerto, acerto_socio_id')
    .eq('tipo', 'despesa').is('apagado_em', null).not('vencimento', 'is', null).is('fatura_cartao_id', null)
    .eq('mes', mes).order('vencimento'))
  return l.map((c) => ({ ...c, valor: Number(c.valor) }))
}

export type ContaFixaPrevista = Pick<ContaPagar, 'id' | 'vencimento' | 'valor' | 'descricao' | 'fornecedor_id' | 'acerto' | 'acerto_socio_id'>

/** Contas fixas que ainda não geraram a conta de `mes` (Tata 31/12): só consulta, com o valor do cadastro. */
export async function listarContasFixasPrevistas(mes: string): Promise<ContaFixaPrevista[]> {
  const l = ok<ContaFixaPrevista[]>(await banco().rpc('contas_fixas_previstas', { p_mes: mes }))
  return l.map((c) => ({ ...c, valor: Number(c.valor) }))
}

/** Contas fixas de valor variável (para pedir o valor ao pagar). */
export async function idsValorVaria(): Promise<Set<string>> {
  const l = ok<{ id: string }[]>(await banco().from('conta_fixa').select('id').eq('valor_varia', true))
  return new Set(l.map((x) => x.id))
}

export async function marcarContaPaga(id: string, pagoEm: string, forma: FormaPagamento, nf: string | null, valor: number | null) {
  ok(await banco().rpc('marcar_conta_paga', { p_id: id, p_pago_em: pagoEm, p_forma: forma, p_nf: nf, p_valor: valor }))
}

export type DadosPagamento = {
  vencimento: string | null; pagoEm: string | null; forma: FormaPagamento | null; fornecedor: string | null; nf: string | null
}
export async function definirPagamento(id: string, p: DadosPagamento) {
  ok(await banco().rpc('definir_pagamento_lancamento', {
    p_id: id, p_vencimento: p.vencimento, p_pago_em: p.pagoEm, p_forma: p.forma, p_fornecedor: p.fornecedor, p_nf: p.nf,
  }))
}

/** Inclui, corrige ou tira (vazio) só a NF de uma despesa, sem pagar (Thábata 20/12). Vale também na compra do cartão. */
export async function definirNfDespesa(id: string, nf: string) {
  ok(await banco().rpc('definir_nf_despesa', { p_id: id, p_nf: nf }))
}

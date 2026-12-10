import { mensagemErro } from '../lib/erros'
import type { Historico } from '../lib/faturaCartao'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type FaturaCartao = {
  id: string; mes: string; vencimento: string; total: number; pago_em: string | null; forma_pagamento: string | null
}

/** Faturas importadas (não apagadas), mais recentes primeiro. */
export async function listarFaturasCartao(): Promise<FaturaCartao[]> {
  const l = ok<FaturaCartao[]>(await banco().from('fatura_cartao')
    .select('id, mes, vencimento, total, pago_em, forma_pagamento').is('apagado_em', null)
    .order('mes', { ascending: false }).order('created_at', { ascending: false }))
  return l.map((f) => ({ ...f, total: Number(f.total) }))
}

/** Faturas ainda não pagas (para Contas a pagar). */
export async function listarFaturasAPagar(): Promise<FaturaCartao[]> {
  return (await listarFaturasCartao()).filter((f) => !f.pago_em)
}

/** Despesas já lançadas (mais recentes primeiro), para sugerir fornecedor e categoria. */
export async function historicoDespesas(): Promise<Historico[]> {
  return ok<Historico[]>(await banco().from('lancamento_financeiro')
    .select('descricao, fornecedor_id, categoria_id').eq('tipo', 'despesa').is('apagado_em', null)
    .order('data', { ascending: false }).limit(2000))
}

export type LinhaEnvio = {
  data: string; descricao: string; valor: number; cd: 'C' | 'D'; categoria_id: string | null
  fornecedor_id: string | null; fornecedor_nome: string | null; fornecedor_cnpj: string | null; nf: string | null
  van_id: string | null
}

export async function importarFaturaCartao(mes: string, vencimento: string, linhas: LinhaEnvio[], confirmar: boolean): Promise<string> {
  return ok<string>(await banco().rpc('importar_fatura_cartao', {
    p_mes: mes, p_vencimento: vencimento, p_linhas: linhas, p_confirmar: confirmar,
  }))
}

export async function pagarFaturaCartao(id: string, pagoEm: string, forma: string) {
  ok(await banco().rpc('pagar_fatura_cartao', { p_id: id, p_pago_em: pagoEm, p_forma: forma }))
}

export async function apagarFaturaCartao(id: string, motivo: string) {
  ok(await banco().rpc('apagar_fatura_cartao', { p_id: id, p_motivo: motivo }))
}

export type CompraSalva = {
  data: string; descricao: string | null; valor: number; categoria_id: string; fornecedor_id: string | null
  nf: string | null; divisao: string; rateio: { van_id: string }[]
}

/** Compras de uma fatura (para baixar a planilha do contador). */
export async function comprasDaFatura(id: string): Promise<CompraSalva[]> {
  const l = ok<(Omit<CompraSalva, 'rateio'> & { id: string })[]>(await banco().from('lancamento_financeiro')
    .select('id, data, descricao, valor, categoria_id, fornecedor_id, nf, divisao')
    .eq('fatura_cartao_id', id).is('apagado_em', null).order('data').order('created_at'))
  const rt = l.length
    ? ok<{ lancamento_id: string; van_id: string }[]>(await banco().from('lancamento_rateio')
        .select('lancamento_id, van_id').in('lancamento_id', l.map((x) => x.id)))
    : []
  return l.map((x) => ({ ...x, valor: Number(x.valor), rateio: rt.filter((r) => r.lancamento_id === x.id) }))
}

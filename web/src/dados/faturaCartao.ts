import { mensagemErro } from '../lib/erros'
import { parcelasFuturas, type ParcelaFutura } from '../lib/contasPagar'
import { lerParcela, type Historico, type LinhaHistorico, type ParcelaAnterior } from '../lib/faturaCartao'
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
  cartao_id: string | null
}

export type Cartao = { id: string; nome: string; final: string | null; dia_vencimento: number; ativo: boolean; conta_id?: string | null }

/** Cartões da empresa (vários; cada um com o dia do vencimento). */
export async function listarCartoes(): Promise<Cartao[]> {
  return ok<Cartao[]>(await banco().from('cartao').select('id, nome, final, dia_vencimento, ativo, conta_id').order('nome'))
}

/** Cria (id nulo) ou edita um cartão. */
export async function salvarCartao(c: { id: string | null; nome: string; final: string | null; dia_vencimento: number; ativo: boolean }): Promise<string> {
  return ok<string>(await banco().rpc('salvar_cartao', {
    p_id: c.id, p_nome: c.nome, p_final: c.final, p_dia: c.dia_vencimento, p_ativo: c.ativo,
  }))
}

/** Compras parceladas já importadas (com fornecedor, NF, categoria e van), para a próxima parcela já vir preenchida. */
export async function parcelasAnteriores(): Promise<ParcelaAnterior[]> {
  const l = ok<{ id: string; data: string; descricao: string | null; fornecedor_id: string | null; nf: string | null; categoria_id: string; divisao: string
    valor: number; cnpjs: string | null }[]>(
    await banco().from('lancamento_financeiro').select('id, data, descricao, fornecedor_id, nf, categoria_id, divisao, valor, cnpjs')
      .not('fatura_cartao_id', 'is', null).is('apagado_em', null)
      .order('data', { ascending: false }).limit(3000))
  // a van de cada parcela (só de compras parceladas, as que podem ter uma próxima)
  const parceladas = l.filter((x) => x.divisao !== 'todas' && x.descricao && lerParcela(x.descricao)).map((x) => x.id)
  const rt: { lancamento_id: string; van_id: string; valor: number }[] = []
  for (let i = 0; i < parceladas.length; i += 200) {
    rt.push(...ok<{ lancamento_id: string; van_id: string; valor: number }[]>(await banco().from('lancamento_rateio')
      .select('lancamento_id, van_id, valor').in('lancamento_id', parceladas.slice(i, i + 200))))
  }
  return l.filter((x) => x.descricao).map((x) => ({
    data: x.data, descricao: x.descricao as string, fornecedor_id: x.fornecedor_id, nf: x.nf, categoria_id: x.categoria_id,
    divisao: x.divisao, valor: Math.abs(Number(x.valor)), cnpjs: x.cnpjs,
    rateio: rt.filter((r) => r.lancamento_id === x.id).map((r) => ({ van_id: r.van_id, valor: Number(r.valor) })),
  }))
}

/** Faturas importadas (não apagadas), mais recentes primeiro. */
export async function listarFaturasCartao(): Promise<FaturaCartao[]> {
  const l = ok<FaturaCartao[]>(await banco().from('fatura_cartao')
    .select('id, mes, vencimento, total, pago_em, forma_pagamento, cartao_id').is('apagado_em', null)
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
  /** "O que foi" (opcional) */
  o_que_foi?: string | null
  /** CNPJs da compra com vários vendedores (sem divisão de valor) */
  cnpjs?: string | null
  van_id: string | null
  /** valor por van (divisão por_van) */
  vans?: { van_id: string; valor: number }[]
}

export async function importarFaturaCartao(mes: string, vencimento: string, linhas: LinhaEnvio[], confirmar: boolean,
  cartaoId: string | null): Promise<string> {
  return ok<string>(await banco().rpc('importar_fatura_cartao', {
    p_mes: mes, p_vencimento: vencimento, p_linhas: linhas, p_confirmar: confirmar, p_cartao: cartaoId,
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
  nf: string | null; divisao: string; rateio: { van_id: string; valor: number }[]
  /** CNPJs da compra com vários vendedores (0152) */
  cnpjs?: string | null
}

/** Compras de uma fatura (para baixar a planilha do contador). */
export async function comprasDaFatura(id: string): Promise<CompraSalva[]> {
  const l = ok<(Omit<CompraSalva, 'rateio'> & { id: string })[]>(await banco().from('lancamento_financeiro')
    .select('id, data, descricao, valor, categoria_id, fornecedor_id, nf, divisao, cnpjs')
    .eq('fatura_cartao_id', id).is('apagado_em', null).order('data').order('created_at'))
  const rt = l.length
    ? ok<{ lancamento_id: string; van_id: string; valor: number }[]>(await banco().from('lancamento_rateio')
        .select('lancamento_id, van_id, valor').in('lancamento_id', l.map((x) => x.id)))
    : []
  return l.map((x) => ({ ...x, valor: Number(x.valor),
    rateio: rt.filter((r) => r.lancamento_id === x.id).map((r) => ({ van_id: r.van_id, valor: Number(r.valor) })) }))
}

/** Histórico de parcelas da planilha antiga (só para sugerir NF, CNPJ e categoria). */
export async function listarHistoricoParcelas(): Promise<LinhaHistorico[]> {
  return ok<LinhaHistorico[]>(await banco().from('parcela_historico').select('data, descricao, cnpj, nf, observacao')
    .order('data', { ascending: false }).limit(5000))
}

/** Grava o histórico (mesma data e descrição atualiza); devolve quantas linhas ficaram gravadas. */
export async function importarHistoricoParcelas(linhas: LinhaHistorico[]): Promise<number> {
  return ok<number>(await banco().rpc('importar_historico_parcelas', { p_linhas: linhas }))
}

/** Fatura do cartão pela metade (Thábata 16/12): guardada para continuar depois, por ela ou pelo Carlos. */
export type RascunhoFatura = {
  id: string; cartao_id: string; mes: string; vencimento: string | null
  estado: Record<string, unknown>; linhas: number; faltam: number; updated_at: string
}
export async function listarRascunhosFatura(): Promise<RascunhoFatura[]> {
  return ok<RascunhoFatura[]>(await banco().from('fatura_cartao_rascunho')
    .select('id, cartao_id, mes, vencimento, estado, linhas, faltam, updated_at').order('mes', { ascending: false }))
}
export async function guardarRascunhoFatura(r: Omit<RascunhoFatura, 'id' | 'updated_at'>) {
  const achado = ok<{ id: string }[]>(await banco().from('fatura_cartao_rascunho').select('id')
    .eq('cartao_id', r.cartao_id).eq('mes', r.mes))
  if (achado.length) ok(await banco().from('fatura_cartao_rascunho').update(r).eq('id', achado[0].id))
  else ok(await banco().from('fatura_cartao_rascunho').insert(r))
}
export async function apagarRascunhoFatura(cartaoId: string, mes: string) {
  ok(await banco().from('fatura_cartao_rascunho').delete().eq('cartao_id', cartaoId).eq('mes', mes))
}

/** Parcelas do cartão que ainda vão cair nas próximas faturas (da última fatura importada de cada cartão). */
export async function listarParcelasFuturas(): Promise<ParcelaFutura[]> {
  const faturas = await listarFaturasCartao()
  const ultimas = new Map<string, FaturaCartao>()
  for (const f of faturas) if (!ultimas.has(f.cartao_id ?? '') || f.mes > ultimas.get(f.cartao_id ?? '')!.mes) ultimas.set(f.cartao_id ?? '', f)
  const compras = new Map(await Promise.all([...ultimas.values()].map(async (f) => [f.id, await comprasDaFatura(f.id)] as const)))
  return parcelasFuturas([...ultimas.values()], compras)
}

/** Parte de uma compra do cartão já salva (fornecedor, categoria, NF e, ao dividir, o valor). */
export type ParteCompra = { fornecedor_id: string | null; categoria_id: string | null; nf: string; valor?: number | null }

/**
 * Edita a compra do cartão já salva (Thábata 20/12): uma parte troca fornecedor, categoria e NF; duas ou mais dividem
 * entre vendedores (somam o valor da compra). `van`: null mantém a divisão entre as vans, 'todas' ou o id de uma van.
 */
export async function editarCompraCartao(id: string, partes: ParteCompra[], van: string | null) {
  ok(await banco().rpc('editar_compra_cartao', { p_id: id, p_partes: partes, p_van: van }))
}

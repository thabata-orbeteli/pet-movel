import { mensagemErro } from '../lib/erros'
import { montarAtendimentos, type AtendimentoBruto, type DiaFatura, type PagamentoFatura } from '../lib/fatura'
import type { SituacaoFatura } from '../lib/fechamento'
import { supabase } from '../lib/supabase'
import { carregarValores, listarAtendimentosCliente } from './valores'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type FaturaCliente = {
  id: string
  mes: string
  total: number
  saldo_anterior: number
  situacao: SituacaoFatura
  bloqueada: boolean
  sem_preco: number
  enviada_em: string | null
  total_enviado: number | null
  saldo_anterior_enviado: number | null
  reenviar: boolean
  token: string
  cliente_id: string
  cliente: { nome: string } | null
  pagamento: PagamentoFatura[]
}
export type DadosFatura = {
  fatura: FaturaCliente
  dias: DiaFatura[]
  maisRecente: boolean
  /** em aberto pela dívida acumulada (o banco calcula; R49) */
  emAberto: number
  /** fatura mais recente do cliente, onde a baixa entra, quando não é esta */
  seguinte: { id: string; mes: string } | null
}

export async function carregarFatura(id: string): Promise<DadosFatura> {
  const b = banco()
  const f = ok(await b.from('fatura')
    .select('id, mes, total, saldo_anterior, situacao, bloqueada, sem_preco, enviada_em, total_enviado, saldo_anterior_enviado, reenviar, token, cliente_id, cliente!fatura_cliente_id_fkey(nome), pagamento!pagamento_fatura_id_fkey(id, valor, data, origem, obs, conferido_em, estornado_em, estorno_motivo)')
    .eq('id', id).maybeSingle()) as unknown as FaturaCliente | null
  if (!f) throw new Error('Fatura não encontrada.')
  const fatura: FaturaCliente = {
    ...f, total: Number(f.total), saldo_anterior: Number(f.saldo_anterior),
    pagamento: [...f.pagamento].map((p) => ({ ...p, valor: Number(p.valor) })).sort((a, b) => a.data.localeCompare(b.data)),
  }
  const [atend, mais] = await Promise.all([
    listarAtendimentosCliente(f.cliente_id, f.mes.slice(0, 7)),
    b.from('fatura').select('id, mes').eq('cliente_id', f.cliente_id).gt('mes', f.mes).order('mes', { ascending: false }).limit(1),
  ])
  const aberto = ok(await b.rpc('em_aberto_faturas', { p_faturas: [f.id] })) as Record<string, number>
  const valores = await carregarValores(atend.filter((a) => a.situacao === 'finalizado').map((a) => a.id))
  const seguinte = ((ok(mais) ?? []) as { id: string; mes: string }[])[0] ?? null
  return {
    fatura, dias: montarAtendimentos(atend as unknown as AtendimentoBruto[], valores), maisRecente: !seguinte,
    emAberto: f.id in aberto ? Number(aberto[f.id]) : Number(f.saldo_anterior) + Number(f.total), seguinte,
  }
}

/** "Dar baixa": pagamento do Carlos, já conferido (só na fatura mais recente do cliente). */
export async function darBaixa(faturaId: string, valor: number, data: string, obs: string | null): Promise<void> {
  ok(await banco().rpc('registrar_pagamento', { p_fatura: faturaId, p_valor: valor, p_data: data, p_obs: obs }))
}
export async function confirmarPagamento(id: string): Promise<void> {
  ok(await banco().rpc('confirmar_pagamento', { p_pagamento: id }))
}
export async function estornarPagamento(id: string, motivo: string): Promise<void> {
  ok(await banco().rpc('estornar_pagamento', { p_pagamento: id, p_motivo: motivo }))
}

export type PagamentoAConferir = { id: string; valor: number; data: string; obs: string | null; faturaId: string; cliente: string; mes: string }

/** Recebimentos da van ainda não conferidos (de qualquer dia), para "Caixas do dia". */
export async function listarAConferir(): Promise<PagamentoAConferir[]> {
  type L = { id: string; valor: number; data: string; obs: string | null; fatura: { id: string; mes: string; cliente: { nome: string } | null } | null }
  const r = ok(await banco().from('pagamento')
    .select('id, valor, data, obs, fatura!pagamento_fatura_id_fkey(id, mes, cliente!fatura_cliente_id_fkey(nome))')
    .is('conferido_em', null).is('estornado_em', null).order('data').limit(500)) as unknown as L[]
  return r.map((p) => ({ id: p.id, valor: Number(p.valor), data: p.data, obs: p.obs, faturaId: p.fatura?.id ?? '',
    cliente: p.fatura?.cliente?.nome ?? '', mes: p.fatura?.mes ?? '' }))
}

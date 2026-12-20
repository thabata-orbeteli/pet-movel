import { mensagemErro } from '../lib/erros'
import type { ReciboDistribuicao } from '../lib/reciboDistribuicao'
import type { RetiradaResumo, RetiradaSaldo, TipoRetirada } from '../lib/retirada'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}

export async function carregarRetirada(mes: string): Promise<RetiradaResumo> {
  const { data, error } = await banco().rpc('retirada_mes_resumo', { p_mes: mes })
  if (error) throw new Error(mensagemErro(error))
  return data as RetiradaResumo
}

/** Saldo de cada sócio no mês, com as retiradas lançadas (Tata 20/12). */
export async function carregarSaldoRetirada(mes: string): Promise<RetiradaSaldo> {
  const { data, error } = await banco().rpc('retirada_saldo', { p_mes: mes })
  if (error) throw new Error(mensagemErro(error))
  const r = data as RetiradaSaldo
  const n = (v: unknown) => (v == null ? null : Number(v))
  return {
    ...r,
    socios: r.socios.map((s) => ({
      ...s, retirada_padrao: n(s.retirada_padrao), sugerida: n(s.sugerida), direito: n(s.direito),
      saldo_anterior: Number(s.saldo_anterior), retirado: Number(s.retirado), pro_labore: Number(s.pro_labore),
      distribuicao: Number(s.distribuicao), pode_retirar: n(s.pode_retirar),
      lancamentos: s.lancamentos.map((l) => ({ ...l, valor: Number(l.valor) })),
      no_extrato: (s.no_extrato ?? []).map((l) => ({ ...l, valor: Number(l.valor) })),
    })),
  }
}

/** Lança uma retirada do sócio (pró-labore = o valor que caiu na conta). */
export async function lancarRetirada(socioId: string, data: string, tipo: TipoRetirada, valor: number, observacao: string): Promise<void> {
  const { error } = await banco().rpc('lancar_retirada', {
    p_socio: socioId, p_data: data, p_tipo: tipo, p_valor: valor, p_observacao: observacao || null,
  })
  if (error) throw new Error(mensagemErro(error))
}

/** Lança a retirada a partir de uma linha do extrato (data e valor da linha). */
export async function lancarRetiradaExtrato(linhaId: string, socioId: string, tipo: TipoRetirada): Promise<void> {
  const { error } = await banco().rpc('lancar_retirada_extrato', { p_linha: linhaId, p_socio: socioId, p_tipo: tipo })
  if (error) throw new Error(mensagemErro(error))
}

export async function apagarRetirada(id: string): Promise<void> {
  const { error } = await banco().rpc('apagar_retirada', { p_id: id })
  if (error) throw new Error(mensagemErro(error))
}

/** Recibo de distribuição de lucros do sócio no mês (U34): reusa o número se o valor não mudou. */
export async function gerarReciboDistribuicao(mes: string, socioId: string): Promise<ReciboDistribuicao> {
  const { data, error } = await banco().rpc('gerar_recibo_distribuicao', { p_mes: mes, p_socio: socioId })
  if (error) throw new Error(mensagemErro(error))
  const r = data as ReciboDistribuicao
  return { ...r, valor: Number(r.valor), anterior: r.anterior ? { ...r.anterior, valor: Number(r.anterior.valor) } : null }
}

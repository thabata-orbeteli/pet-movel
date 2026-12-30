import { mensagemErro } from '../lib/erros'
import type { ReciboDistribuicao } from '../lib/reciboDistribuicao'
import type { DinheiroPrestadores, ParteRetirada, RetiradaResumo, RetiradaSaldo, TipoRetirada } from '../lib/retirada'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}

const valores = <T extends { valor: number }>(l: T[] | undefined) => (l ?? []).map((x) => ({ ...x, valor: Number(x.valor) }))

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
    semanas: (r.semanas ?? []).map((w) => ({ ...w, livre: Number(w.livre) })),
    socios: r.socios.map((s) => ({
      ...s, retirada_padrao: n(s.retirada_padrao), sugerida: n(s.sugerida), direito: n(s.direito),
      saldo_anterior: Number(s.saldo_anterior), retirado: Number(s.retirado), pro_labore: Number(s.pro_labore),
      distribuicao: Number(s.distribuicao), pode_retirar: n(s.pode_retirar),
      saldo_inicial: Number(s.saldo_inicial ?? 0), da_empresa: Number(s.da_empresa ?? 0), dele: Number(s.dele ?? s.retirado), de_parceiro: Number(s.de_parceiro ?? 0),
      contas_dele: Number(s.contas_dele ?? 0), extra: Number(s.extra ?? 0), reserva: Number(s.reserva ?? 0),
      a_receber: Number(s.a_receber ?? s.saldo_anterior - s.retirado),
      contas_dele_lista: valores(s.contas_dele_lista), contas_empresa: valores(s.contas_empresa), reserva_usos: valores(s.reserva_usos),
      lancamentos: s.lancamentos.map((l) => ({
        ...l, valor: Number(l.valor), partes: (l.partes ?? []).map((p) => ({ ...p, valor: Number(p.valor) })),
      })),
      no_extrato: (s.no_extrato ?? []).map((l) => ({ ...l, valor: Number(l.valor) })),
    })),
  }
}

/** Lança uma retirada do sócio (pró-labore = o valor que caiu na conta). */
export async function lancarRetirada(socioId: string, data: string, tipo: TipoRetirada, valor: number, observacao: string, partes: ParteRetirada[] = []): Promise<void> {
  const { error } = await banco().rpc('lancar_retirada', {
    p_socio: socioId, p_data: data, p_tipo: tipo, p_valor: valor, p_observacao: observacao || null, p_partes: partes,
  })
  if (error) throw new Error(mensagemErro(error))
}

/** Lança a retirada a partir de uma linha do extrato (data e valor da linha). */
export async function lancarRetiradaExtrato(linhaId: string, socioId: string, tipo: TipoRetirada): Promise<string> {
  const { data, error } = await banco().rpc('lancar_retirada_extrato', { p_linha: linhaId, p_socio: socioId, p_tipo: tipo })
  if (error) throw new Error(mensagemErro(error))
  return data as string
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

async function chamar(funcao: string, parametros: Record<string, unknown>): Promise<void> {
  const { error } = await banco().rpc(funcao, parametros)
  if (error) throw new Error(mensagemErro(error))
}
/** Troca o que, dentro da retirada, é conta da empresa ou reserva (Tata 30/12). */
export const dividirRetirada = (id: string, partes: ParteRetirada[]) => chamar('dividir_retirada', { p_id: id, p_partes: partes })
/** Conta da empresa (ou semana de prestador) paga com a reserva que está com o sócio. */
export const usarReserva = (socio: string, data: string, conta: { lancamento?: string; semana?: string; valor?: number | null }) =>
  chamar('usar_reserva', { p_socio: socio, p_data: data, p_lancamento: conta.lancamento ?? null, p_semana: conta.semana ?? null, p_valor: conta.valor ?? null })
/** Dinheiro retirado para prestadores sem NF no mês: para quem foi, suprimentos das vans e o que sobrou (Tata 30/12). */
export async function carregarDinheiroPrestadores(mes: string): Promise<DinheiroPrestadores> {
  const { data, error } = await banco().rpc('dinheiro_prestadores', { p_mes: mes })
  if (error) throw new Error(mensagemErro(error))
  const d = data as DinheiroPrestadores
  return {
    ...d, saldo_anterior: Number(d.saldo_anterior), retirado: Number(d.retirado), retirado_caixa: Number(d.retirado_caixa ?? 0),
    anterior_prestadores: Number(d.anterior_prestadores ?? 0), sobra_prestadores: Number(d.sobra_prestadores ?? 0),
    anterior_caixa: Number(d.anterior_caixa ?? 0), sobra_caixa: Number(d.sobra_caixa ?? 0), sobra: Number(d.sobra),
    pagamentos: valores(d.pagamentos), suprimentos: valores(d.suprimentos), faltam: d.faltam.map((w) => ({ ...w, livre: Number(w.livre) })),
  }
}
export const desfazerUsoReserva = (id: string) => chamar('desfazer_uso_reserva', { p_id: id })
export const definirRetiradaExtra = (socio: string, mes: string, valor: number) =>
  chamar('definir_retirada_extra', { p_socio: socio, p_mes: mes, p_valor: valor })
export const definirSaldoInicial = (socio: string, desde: string, valor: number) =>
  chamar('definir_saldo_inicial_socio', { p_socio: socio, p_desde: desde, p_valor: valor })

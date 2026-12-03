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

export type VanReserva = { id: string; nome: string }
export type PessoaReserva = { id: string; nome: string; ativo: boolean }
export type MovimentoReserva = {
  id: string
  tipo: 'guardado' | 'usado'
  valor: number
  mes: string
  data: string
  observacao: string | null
}
export type Reserva = {
  id: string
  prestador_id: string
  prestador: string
  saldo_inicial: number
  valor_mensal: number
  mes_inicio: string
  ativa: boolean
  saldo: number
  divisao: { van_id: string; percentual: number }[]
  movimentos: MovimentoReserva[]
}
export type DadosReservas = { reservas: Reserva[]; vans: VanReserva[]; prestadores: PessoaReserva[] }

/** Garante os "guardados" até o mês de hoje (`mes`, dia 1) e lê as reservas com saldo, divisão e movimentos. Só o admin. */
export async function carregarReservas(mes: string): Promise<DadosReservas> {
  const b = banco()
  ok(await b.rpc('garantir_reservas', { p_mes: mes }))
  const [rs, rv, mv, pr, vn] = await Promise.all([
    b.from('reserva').select('id, prestador_id, saldo_inicial, valor_mensal, mes_inicio, ativa'),
    b.from('reserva_van').select('reserva_id, van_id, percentual'),
    b.from('reserva_movimento').select('id, reserva_id, tipo, valor, mes, data, observacao')
      .order('data', { ascending: false }).order('created_at', { ascending: false }),
    b.from('prestador').select('id, nome, ativo').order('nome'),
    b.from('van').select('id, nome').eq('ativa', true).order('nome'),
  ])
  const reservas = ok(rs) as { id: string; prestador_id: string; saldo_inicial: number; valor_mensal: number; mes_inicio: string; ativa: boolean }[]
  const divs = ok(rv) as { reserva_id: string; van_id: string; percentual: number }[]
  const movs = ok(mv) as (MovimentoReserva & { reserva_id: string })[]
  const pessoas = ok(pr) as PessoaReserva[]
  const saldos = await Promise.all(reservas.map(async (r) => Number(ok(await b.rpc('saldo_reserva', { p_reserva: r.id })))))
  return {
    reservas: reservas.map((r, i) => ({
      ...r,
      saldo_inicial: Number(r.saldo_inicial),
      valor_mensal: Number(r.valor_mensal),
      prestador: pessoas.find((p) => p.id === r.prestador_id)?.nome ?? '—',
      saldo: saldos[i],
      divisao: divs.filter((d) => d.reserva_id === r.id).map((d) => ({ van_id: d.van_id, percentual: Number(d.percentual) })),
      movimentos: movs.filter((m) => m.reserva_id === r.id).map((m) => ({ ...m, valor: Number(m.valor) })),
    })).sort((a, c) => a.prestador.localeCompare(c.prestador, 'pt-BR')),
    vans: ok(vn) as VanReserva[],
    prestadores: pessoas,
  }
}

export type FormReserva = {
  id: string | null
  prestador_id: string
  saldo_inicial: number
  valor_mensal: number
  mes_inicio: string
  ativa: boolean
  divisao: { van_id: string; percentual: number }[]
}

/** Cria ou muda a reserva (o banco recusa divisão que não soma 100). */
export async function salvarReserva(f: FormReserva): Promise<string> {
  return ok(await banco().rpc('salvar_reserva', {
    p_id: f.id, p_prestador: f.prestador_id, p_saldo_inicial: f.saldo_inicial, p_valor_mensal: f.valor_mensal,
    p_mes_inicio: f.mes_inicio, p_ativa: f.ativa,
    p_vans: f.divisao.map((d) => d.van_id), p_percentuais: f.divisao.map((d) => d.percentual),
  })) as string
}

/** Tira dinheiro da reserva (o banco recusa valor maior que o saldo). */
export async function usarReserva(reserva: string, valor: number, data: string, obs: string): Promise<string> {
  return ok(await banco().rpc('usar_reserva', { p_reserva: reserva, p_valor: valor, p_data: data, p_obs: obs.trim() || null })) as string
}

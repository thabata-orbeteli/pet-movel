import { mensagemErro } from '../lib/erros'
import type { ResumoSemana } from '../lib/semana'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type DadosSemana = {
  resumo: ResumoSemana
  /** prestador → nome de quem marcou o pago */
  pagoPor: Record<string, string>
}

type LinhaPago = { prestador_id: string; pagador: { nome: string } | null }

/** Semana de pagamento (segunda-feira) com quem pagou cada pessoa. Só o admin. */
export async function carregarSemana(semana: string): Promise<DadosSemana> {
  const b = banco()
  const [r, sp] = await Promise.all([
    b.rpc('resumo_semana', { p_semana: semana }),
    b.from('semana_pagamento').select('prestador_id, pagador:usuario!semana_pagamento_pago_por_fkey(nome)')
      .eq('semana', semana).not('pago_em', 'is', null),
  ])
  const pagoPor: Record<string, string> = {}
  for (const l of ok(sp) as unknown as LinhaPago[]) if (l.pagador) pagoPor[l.prestador_id] = l.pagador.nome
  return { resumo: ok(r) as ResumoSemana, pagoPor }
}

export async function definirExtra(prestador: string, semana: string, valor: number, motivo: string): Promise<void> {
  ok(await banco().rpc('definir_extra', { p_prestador: prestador, p_semana: semana, p_valor: valor, p_motivo: motivo }))
}

/** `total`: o total que a tela mostrou; o banco recusa se mudou. */
export async function marcarPago(prestador: string, semana: string, total: number): Promise<void> {
  ok(await banco().rpc('marcar_pago', { p_prestador: prestador, p_semana: semana, p_total: total }))
}

export type ResultadoTodos = { pagos: number; pulados: { nome: string; motivo: string }[] }

export async function marcarTodosPagos(semana: string): Promise<ResultadoTodos> {
  return ok(await banco().rpc('marcar_todos_pagos', { p_semana: semana })) as ResultadoTodos
}

export async function desmarcarPago(prestador: string, semana: string, motivo: string): Promise<void> {
  ok(await banco().rpc('desmarcar_pago', { p_prestador: prestador, p_semana: semana, p_motivo: motivo }))
}

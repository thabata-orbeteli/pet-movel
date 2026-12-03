import { mensagemErro } from '../lib/erros'
import type { PontoDia } from '../lib/ponto'
import { supabase } from '../lib/supabase'

export type PessoaPonto = { id: string; nome: string; na_escala: boolean }
export type DadosPonto = { pessoas: PessoaPonto[]; hoje: Record<string, PontoDia> }

/** Quem marca ponto nesta van e as marcações de hoje (só horas, nenhum valor). */
export async function carregarPonto(): Promise<DadosPonto> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const [p, h] = await Promise.all([supabase.rpc('prestadores_do_ponto'), supabase.rpc('ponto_de_hoje')])
  if (p.error) throw new Error(mensagemErro(p.error))
  if (h.error) throw new Error(mensagemErro(h.error))
  const hoje: Record<string, PontoDia> = {}
  for (const r of (h.data ?? []) as (PontoDia & { prestador_id: string })[]) {
    hoje[r.prestador_id] = { entrada: r.entrada, saida_almoco: r.saida_almoco, volta_almoco: r.volta_almoco, saida: r.saida }
  }
  return { pessoas: (p.data ?? []) as PessoaPonto[], hoje }
}

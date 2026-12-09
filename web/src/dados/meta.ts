import { mensagemErro } from '../lib/erros'
import type { MetaMes } from '../lib/meta'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}

/** Meta do mês e acompanhamento dia × van (U25). `hoje` só para testes; sem ele vale o dia de hoje no banco. */
export async function carregarMeta(mes: string, hoje?: string): Promise<MetaMes> {
  const { data, error } = await banco().rpc('meta_mes_acompanhamento', { p_mes: mes, ...(hoje ? { p_hoje: hoje } : {}) })
  if (error) throw new Error(mensagemErro(error))
  return data as MetaMes
}

export type ValoresMeta = { custo_dia_util: number | null; retirada_prevista: number | null; meta_digitada: number | null }

/** Grava o que o Carlos digitou para o mês (vazio = usar o sugerido / calculado). */
export async function salvarMeta(mes: string, v: ValoresMeta): Promise<void> {
  const { error } = await banco().from('meta_mes').upsert({ mes, ...v }, { onConflict: 'empresa_id,mes' })
  if (error) throw new Error(mensagemErro(error))
}

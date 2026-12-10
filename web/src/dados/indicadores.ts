import { mensagemErro } from '../lib/erros'
import type { PrevisaoIndicadores } from '../lib/indicadores'
import { supabase } from '../lib/supabase'

/** Indicadores, histórico de 12 meses e despesas por categoria (U26). `meses` = tamanho do histórico, terminando no mês (1 a 36). `hoje` só para testes. */
export async function carregarIndicadores(mes: string, meses = 12, hoje?: string): Promise<PrevisaoIndicadores> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const { data, error } = await supabase.rpc('previsao_indicadores', { p_mes: mes, p_meses: meses, ...(hoje ? { p_hoje: hoje } : {}) })
  if (error) throw new Error(mensagemErro(error))
  return data as PrevisaoIndicadores
}

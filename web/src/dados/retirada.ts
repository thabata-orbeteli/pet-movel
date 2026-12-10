import { mensagemErro } from '../lib/erros'
import type { RetiradaResumo } from '../lib/retirada'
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

/** `valor` nulo = "Peguei isso" (a sugestão do sistema). */
export async function confirmarRetirada(mes: string, valor: number | null): Promise<RetiradaResumo> {
  const { data, error } = await banco().rpc('confirmar_retirada', { p_mes: mes, p_valor: valor })
  if (error) throw new Error(mensagemErro(error))
  return data as RetiradaResumo
}

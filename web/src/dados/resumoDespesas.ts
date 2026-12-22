import { mensagemErro } from '../lib/erros'
import type { ResumoDespesasBanco } from '../lib/resumoDespesas'
import { supabase } from '../lib/supabase'

/** U108: todas as saídas do mês (e do mês anterior) por grupo e categoria. `mes` = AAAA-MM-01. */
export async function carregarResumoDespesas(mes: string): Promise<ResumoDespesasBanco> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const { data, error } = await supabase.rpc('resumo_despesas', { p_mes: mes })
  if (error) throw new Error(mensagemErro(error))
  const r = data as ResumoDespesasBanco
  return { ...r, linhas: r.linhas.map((l) => ({ ...l, valor: Number(l.valor), anterior: Number(l.anterior) })) }
}

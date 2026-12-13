import { mensagemErro } from '../lib/erros'
import type { ReciboDistribuicao } from '../lib/reciboDistribuicao'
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

/** Retirada de um sócio no mês (U33). `valor` nulo = "Peguei isso" (a sugestão do sistema para o sócio). */
export async function confirmarRetirada(mes: string, socioId: string, valor: number | null): Promise<RetiradaResumo> {
  const { data, error } = await banco().rpc('confirmar_retirada_socio', { p_mes: mes, p_socio: socioId, p_valor: valor })
  if (error) throw new Error(mensagemErro(error))
  return data as RetiradaResumo
}

/** Recibo de distribuição de lucros do sócio no mês (U34): reusa o número se o valor não mudou. */
export async function gerarReciboDistribuicao(mes: string, socioId: string): Promise<ReciboDistribuicao> {
  const { data, error } = await banco().rpc('gerar_recibo_distribuicao', { p_mes: mes, p_socio: socioId })
  if (error) throw new Error(mensagemErro(error))
  const r = data as ReciboDistribuicao
  return { ...r, valor: Number(r.valor), anterior: r.anterior ? { ...r.anterior, valor: Number(r.anterior.valor) } : null }
}

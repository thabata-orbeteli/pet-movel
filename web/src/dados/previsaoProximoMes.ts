import { mensagemErro } from '../lib/erros'
import { supabase } from '../lib/supabase'

export interface ContaPrevista {
  origem: 'despesa' | 'fatura' | 'conta_fixa'
  vencimento: string
  descricao: string
  categoria: string | null
  fornecedor: string | null
  valor: number
  /** conta fixa que ainda não gerou a conta do mês: valor previsto */
  previsto: boolean
}

export interface PrevisaoProximoMes {
  mes: string
  dias_uteis: number
  meta: number | null
  meta_digitada: number | null
  faturamento: {
    total: number
    atendimentos: number
    atendimentos_projetados: number
    itens: number
    sem_preco: number
    vans: { van_id: string; nome: string; faturamento: number; atendimentos: number }[]
  }
  diferenca_meta: number | null
  contas: ContaPrevista[]
  contas_total: number
  saldo: number
}

/** Previsão do mês (U29): agenda × preço vigente, meta e contas a pagar já conhecidas. */
export async function carregarPrevisaoProximoMes(mes: string): Promise<PrevisaoProximoMes> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const { data, error } = await supabase.rpc('previsao_proximo_mes', { p_mes: mes })
  if (error) throw new Error(mensagemErro(error))
  return data as PrevisaoProximoMes
}

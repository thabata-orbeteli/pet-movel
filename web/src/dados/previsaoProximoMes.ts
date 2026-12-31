import { mensagemErro } from '../lib/erros'
import { inicioMes } from '../lib/fechamento'
import type { ParcelaFutura } from '../lib/contasPagar'
import { supabase } from '../lib/supabase'
import { listarCartoes, listarParcelasFuturas } from './faturaCartao'

export interface ContaPrevista {
  /** parcelas_cartao: soma das parcelas já conhecidas que caem na fatura do mês (uma linha por cartão; Thábata 20/12) */
  origem: 'despesa' | 'fatura' | 'conta_fixa' | 'parcelas_cartao'
  vencimento: string
  descricao: string
  categoria: string | null
  fornecedor: string | null
  valor: number
  /** conta fixa que ainda não gerou a conta do mês: valor previsto */
  previsto: boolean
  /** já paga: continua descontando do faturamento do mês */
  pago?: boolean
  /** parcelas_cartao: as parcelas que formam a soma */
  parcelas?: ParcelaFutura[]
}

export interface PrevisaoProximoMes {
  mes: string
  dias_uteis: number
  meta: number | null
  meta_digitada: number | null
  /** de onde vem a meta (Tata 31/12): custo por dia útil × dias úteis + retirada, ou o valor digitado */
  meta_calculada?: number | null
  custo_dia_util?: number | null
  custo_origem?: 'digitado' | 'media' | 'mes_anterior' | null
  retirada_usada?: number | null
  faturamento: {
    total: number
    atendimentos: number
    atendimentos_projetados: number
    /** os que vêm da agenda fixa, já criados na Agenda ou não */
    atendimentos_fixos?: number
    itens: number
    sem_preco: number
    vans: { van_id: string; nome: string; faturamento: number; atendimentos: number }[]
  }
  diferenca_meta: number | null
  contas: ContaPrevista[]
  contas_total: number
  /** despesas certas que não são conta a pagar, estimadas (Tata 31/12); valor nulo = sem base para estimar */
  estimativas?: { tipo: 'prestadores' | 'das' | 'reservas' | 'caixa_vans'; valor: number | null; percentual?: number | null }[]
  /** faturamento − contas − estimativas (sem a retirada dos sócios) */
  saldo: number
  /** não deu para ler as parcelas do cartão: o total está sem elas */
  sem_cartao?: boolean
}

/** Previsão do mês (U29): agenda × preço vigente, meta e contas a pagar já conhecidas. */
export async function carregarPrevisaoProximoMes(mes: string): Promise<PrevisaoProximoMes> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const { data, error } = await supabase.rpc('previsao_proximo_mes', { p_mes: mes })
  if (error) throw new Error(mensagemErro(error))
  const p = data as PrevisaoProximoMes
  // a fatura do mês ainda não importada: entra a soma das parcelas já conhecidas (se falhar, a tela avisa que faltam)
  try {
    const [parcelas, cartoes] = await Promise.all([listarParcelasFuturas(), listarCartoes()])
    return somarParcelasCartao(p, parcelas, new Map(cartoes.map((c) => [c.id, c.nome])))
  } catch (e) {
    console.error('parcelas do cartão na previsão', e)
    return { ...p, sem_cartao: true }
  }
}

/** Uma linha "Cartão" por cartão com as parcelas que vencem no mês da previsão; total e sobra já com elas. */
export function somarParcelasCartao(p: PrevisaoProximoMes, parcelas: ParcelaFutura[], nomes: Map<string, string>): PrevisaoProximoMes {
  const doMes = parcelas.filter((x) => inicioMes(x.vencimento) === p.mes)
  if (doMes.length === 0) return p
  const porCartao = new Map<string, ParcelaFutura[]>()
  for (const x of doMes) porCartao.set(x.cartao_id ?? '', [...(porCartao.get(x.cartao_id ?? '') ?? []), x])
  const linhas: ContaPrevista[] = [...porCartao.entries()].map(([id, l]) => ({
    origem: 'parcelas_cartao', vencimento: l[0].vencimento, categoria: 'Cartão', fornecedor: null, previsto: true,
    descricao: `Cartão${nomes.get(id) ? ` ${nomes.get(id)}` : ''}: ${l.length === 1 ? '1 parcela' : `${l.length} parcelas`} já conhecida${l.length === 1 ? '' : 's'}`,
    valor: l.reduce((t, x) => t + Math.round(x.valor * 100), 0) / 100, parcelas: l,
  }))
  const extra = linhas.reduce((t, c) => t + Math.round(c.valor * 100), 0) / 100
  const contas = [...p.contas, ...linhas].sort((a, b) => a.vencimento.localeCompare(b.vencimento))
  const total = Math.round((Number(p.contas_total) + extra) * 100) / 100
  return { ...p, contas, contas_total: total, saldo: Math.round((Number(p.saldo) - extra) * 100) / 100 }
}

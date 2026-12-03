/** Pagamento semanal (T59): tipos de `resumo_semana` e contas da tela. */
import { somarDiasData } from './pontoAdmin'

export type DiaSemana = {
  data: string
  diaria: number
  minutos: number
  valor_horas: number
  ponto_pendente: boolean
  comissoes: number
  vales: number
  sem_valor: boolean
  van_avisou_diferenca: boolean
}

export type AjusteSemana = { semana: string; valor: number }

export type LinhaSemana = {
  prestador_id: string
  nome: string
  funcao: 'motorista' | 'banhista' | 'tosador'
  forma_pagamento: 'diaria' | 'hora'
  diarias: number
  valor_diarias: number
  minutos: number
  valor_horas: number
  comissoes: number
  vales: number
  base: number
  extra: number
  motivo_extra: string | null
  ajuste: number
  motivo_ajuste: string | null
  ajuste_auto: number
  ajuste_semanas: AjusteSemana[]
  total: number
  pago_em: string | null
  congelado: boolean
  sem_valor: boolean
  ponto_pendente: boolean
  van_avisou_diferenca: boolean
  trabalhando_hoje: boolean
  dias: DiaSemana[]
}

export type ResumoSemana = {
  semana: string
  de: string
  ate: string
  comissoes_pendentes: number
  pessoas: LinhaSemana[]
}

/** Segunda-feira da semana de pagamento de `data` (domingo conta na semana seguinte), igual a `priv.semana_de`. */
export function segundaDe(data: string): string {
  const dow = new Date(`${data}T12:00:00Z`).getUTCDay() // 0 = domingo
  return somarDiasData(data, dow === 0 ? 1 : 1 - dow)
}

const centavos = (n: number) => Math.round(n * 100)

/** Total da linha somado pelas partes (diárias + horas + comissões − vales + extra + ajustes), em reais. */
export function somarLinha(l: LinhaSemana): number {
  return (centavos(l.valor_diarias) + centavos(l.valor_horas) + centavos(l.comissoes) - centavos(l.vales)
    + centavos(l.extra) + centavos(l.ajuste) + centavos(l.ajuste_auto)) / 100
}

/** Soma dos totais da semana (quanto sai no sábado). */
export function totalSemana(pessoas: LinhaSemana[]): number {
  return pessoas.reduce((t, p) => t + centavos(p.total), 0) / 100
}

/**
 * Por que a pessoa ainda não pode ser marcada como paga (o banco confere de novo); nulo = pode.
 * Mesma ordem e textos de `priv.pagar`.
 */
export function motivoNaoPagar(l: LinhaSemana): string | null {
  if (l.congelado) return null
  if (l.ponto_pendente) return 'tem dia de ponto pendente: corrija o ponto antes de pagar'
  if (l.sem_valor) return 'falta o valor da diária ou da hora no cadastro'
  if (l.trabalhando_hoje) return 'ainda está trabalhando hoje (ponto sem saída)'
  if (l.total < 0) return 'o total ficou negativo (vales maiores que o ganho): o Carlos decide como descontar'
  if (l.dias.length === 0 && l.total === 0 && l.ajuste_semanas.length === 0) return 'nada a pagar nesta semana'
  return null
}

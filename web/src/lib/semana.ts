/** Pagamento semanal (T59): tipos de `resumo_semana` e contas da tela. */
import { somarDiasData } from './pontoAdmin'

export type DiaSemana = {
  data: string
  diaria: number
  minutos: number
  valor_horas: number
  ponto_pendente: boolean
  /** comissões semanais do dia (sem o G) */
  comissoes: number
  /** G pago neste dia (o último sábado do mês do G; R65) */
  comissoes_g?: number
  qtd_g?: number
  vales: number
  sem_valor: boolean
  van_avisou_diferenca: boolean
}

/** G do mês pago na semana do último sábado (R65): mês (dia 1), quantos G com valor e o total */
export type GMes = { mes: string; quantidade: number; valor: number }

/** saldo: semana negativa paga com R$ 0 cujo negativo vem descontado aqui (R58) */
/** ganho: parte de ganho da correção (diárias, horas, comissões, G), que conta na NF e no resultado (S03) */
export type AjusteSemana = { semana: string; valor: number; saldo?: number; ganho?: number }

export type LinhaSemana = {
  prestador_id: string
  nome: string
  funcao: 'motorista' | 'banhista' | 'tosador'
  forma_pagamento: 'diaria' | 'hora'
  diarias: number
  valor_diarias: number
  minutos: number
  valor_horas: number
  /** comissões semanais (sem o G) */
  comissoes: number
  /** G do mês (só na semana do último sábado do mês; R65) */
  comissoes_g?: number
  g?: GMes | null
  vales: number
  base: number
  extra: number
  motivo_extra: string | null
  ajuste: number
  motivo_ajuste: string | null
  ajuste_auto: number
  ajuste_semanas: AjusteSemana[]
  total: number
  /** semana negativa paga com R$ 0: o negativo que foi para a semana seguinte (R58) */
  saldo_seguinte?: number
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

/** Sábado em que o G de um atendimento é pago: o último sábado do mês do sábado da semana (R65), igual a `priv.pagamento_g`. */
export function pagamentoG(data: string): string {
  const sabado = somarDiasData(segundaDe(data), 5)
  const [a, m] = sabado.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)) // último dia do mês
  const volta = (ultimo.getUTCDay() + 1) % 7 // sábado = 6 → 0
  return somarDiasData(ultimo.toISOString().slice(0, 10), -volta)
}

const centavos = (n: number) => Math.round(n * 100)

/** Total da linha somado pelas partes (diárias + horas + comissões − vales + extra + ajustes), em reais. */
export function somarLinha(l: LinhaSemana): number {
  if (l.saldo_seguinte) return 0 // semana negativa paga com R$ 0
  return (centavos(l.valor_diarias) + centavos(l.valor_horas) + centavos(l.comissoes) + centavos(l.comissoes_g ?? 0) - centavos(l.vales)
    + centavos(l.extra) + centavos(l.ajuste) + centavos(l.ajuste_auto)) / 100
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro',
  'novembro', 'dezembro']

/** "G de dezembro: 2 × R$ 10,00 = R$ 20,00" (valores diferentes: "G de dezembro: 3 = R$ 25,00"). */
export function rotuloG(g: GMes, reais: (v: number) => string): string {
  const mes = MESES[Number(g.mes.slice(5, 7)) - 1]
  const unit = g.quantidade > 0 ? Math.round((g.valor * 100) / g.quantidade) / 100 : 0
  const igual = g.quantidade > 0 && Math.round(unit * 100) * g.quantidade === Math.round(g.valor * 100)
  return igual ? `G de ${mes}: ${g.quantidade} × ${reais(unit)} = ${reais(g.valor)}` : `G de ${mes}: ${g.quantidade} = ${reais(g.valor)}`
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
  if (l.total < 0 && l.dias.length === 0) return 'sem dias nesta semana: o saldo negativo continua para a próxima'
  if (l.dias.length === 0 && l.total === 0 && l.ajuste_semanas.length === 0) return 'nada a pagar nesta semana'
  return null
}

/** Rótulo de um desconto/acréscimo vindo de semana paga: saldo negativo levado (R58) ou correção depois do pago. */
export function rotuloAjusteSemana(a: AjusteSemana, dataCurta: string): string {
  if (a.saldo !== undefined && a.saldo !== null) {
    return a.valor === a.saldo ? `Saldo da semana de ${dataCurta}` : `Saldo e correção da semana de ${dataCurta}`
  }
  return `Correção da semana paga de ${dataCurta}`
}

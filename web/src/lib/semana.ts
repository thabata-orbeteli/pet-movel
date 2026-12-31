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

/** Um extra lançado na semana (vários por pessoa; Thábata 18/12/2026) */
export type ExtraSemana = { id: string; valor: number; motivo: string }

/** Dinheiro tirado da reserva de férias num dia da semana (Prestadores › Reservas de férias) */
export type ReservaUsada = { data: string; valor: number }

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
  /** soma dos extras da semana */
  extra: number
  /** motivos dos extras juntos ("; ") */
  motivo_extra: string | null
  /** cada extra (preenchido por carregarSemana); sem a lista, vale extra + motivo_extra */
  extras?: ExtraSemana[]
  /** van onde os extras da semana entram no resultado (preenchida por carregarSemana) */
  van_extra?: string | null
  /** vales da semana anterior que descontam nesta (preenchido por carregarSemana); já somados na segunda-feira de `dias` */
  vales_anteriores?: { data: string; valor: number }[]
  /** vales desta semana que só descontam na próxima (preenchido por carregarSemana); fora de `total` e de `dias`, somados no extrato */
  vales_adiados?: { data: string; valor: number }[]
  /** reserva de férias usada na semana (preenchida por carregarSemana); fica fora de `total` */
  reservas?: ReservaUsada[]
  /** só está na semana por causa da reserva ou de vale passado para a seguinte: não trabalhou nem tem o que receber dela */
  so_reserva?: boolean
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

/**
 * Dia em que o G de um atendimento entra no pagamento, igual a `priv.pagamento_g`: desde a semana de 30/11/2026,
 * o próprio dia do atendimento (pago na mesma semana, Thábata 18/12); antes, o último sábado do mês (R65).
 */
export function pagamentoG(data: string): string {
  const segunda = segundaDe(data)
  const sabado = somarDiasData(segunda, 5)
  if (segunda >= '2026-11-30') return data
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

/** "G: 2 × R$ 10,00 = R$ 20,00" (valores diferentes: "G: 3 = R$ 25,00"). Pago na própria semana (Thábata 18/12). */
export function rotuloG(g: GMes, reais: (v: number) => string): string {
  const unit = g.quantidade > 0 ? Math.round((g.valor * 100) / g.quantidade) / 100 : 0
  const igual = g.quantidade > 0 && Math.round(unit * 100) * g.quantidade === Math.round(g.valor * 100)
  return igual ? `G: ${g.quantidade} × ${reais(unit)} = ${reais(g.valor)}` : `G: ${g.quantidade} = ${reais(g.valor)}`
}

/** Extras para mostrar um por linha: a lista, ou o extra somado com os motivos juntos (dados antigos). */
export function extrasDaLinha(l: LinhaSemana): { valor: number; motivo: string | null }[] {
  if (l.extras && l.extras.length > 0) return l.extras
  return l.extra ? [{ valor: l.extra, motivo: l.motivo_extra }] : []
}

/**
 * Vales que descontam na semana, um por dia; os passados da semana anterior vêm antes, com o dia em que saíram.
 * No banco eles entram na segunda-feira: aqui saem dela. Se não fecharem com a segunda (semana paga e mexida depois),
 * valem os dias como estão.
 */
export function valesDaLinha(l: LinhaSemana): { data: string; valor: number; anterior: boolean }[] {
  const dias = l.dias.filter((d) => d.vales).map((d) => ({ data: d.data, valor: d.vales, anterior: false }))
  const porDia = new Map<string, number>()
  for (const v of l.vales_anteriores ?? []) porDia.set(v.data, (porDia.get(v.data) ?? 0) + centavos(v.valor))
  if (porDia.size === 0) return dias
  const soma = [...porDia.values()].reduce((t, v) => t + v, 0)
  const segunda = dias.find((d) => new Date(`${d.data}T12:00:00Z`).getUTCDay() === 1)
  if (!segunda || centavos(segunda.valor) < soma) return dias
  segunda.valor = (centavos(segunda.valor) - soma) / 100
  return [
    ...[...porDia].sort(([a], [b]) => a.localeCompare(b)).map(([data, v]) => ({ data, valor: v / 100, anterior: true })),
    ...dias.filter((d) => d.valor),
  ]
}

/** Reserva de férias usada na semana. Já contou no resultado quando foi guardada: não entra em `total`. */
export function reservaDaLinha(l: LinhaSemana): number {
  return (l.reservas ?? []).reduce((t, r) => t + centavos(r.valor), 0) / 100
}

/** Quanto a pessoa recebe: o total da semana mais a reserva de férias usada nela. */
export function aReceberDaLinha(l: LinhaSemana): number {
  return (centavos(l.total) + centavos(reservaDaLinha(l))) / 100
}

/** Vales desta semana que só descontam na próxima. */
export function valesAdiadosDaLinha(l: LinhaSemana): number {
  return (l.vales_adiados ?? []).reduce((t, v) => t + centavos(v.valor), 0) / 100
}

/** "A receber" do extrato: o da semana mais os vales que só descontam na próxima (Tata 30/12). O "Pago" não muda. */
export function aReceberNoExtrato(l: LinhaSemana): number {
  return (centavos(aReceberDaLinha(l)) + centavos(valesAdiadosDaLinha(l))) / 100
}

/** Soma dos totais da semana (quanto sai no sábado). */
/** O que a semana custou com a pessoa, antes dos vales (Tata 31/12): a mesma conta de Prestadores nos Relatórios (`priv.ganho_van`). */
export function custoDaLinha(l: LinhaSemana): number {
  const c = (v: number | null | undefined) => centavos(v ?? 0)
  return (c(l.valor_diarias) + c(l.valor_horas) + c(l.comissoes) + c(l.comissoes_g) + c(l.extra) + c(l.ajuste)
    + l.ajuste_semanas.reduce((t, a) => t + c(a.ganho), 0)) / 100
}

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

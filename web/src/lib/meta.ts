/** Meta do mês e acompanhamento (U25): tipos do banco e contas da tela (cartão "Ontem", planilha). */
import { formatarReais } from './formatos'
import type { Aba } from './planilha'

export type CelulaVan = { van_id: string; faturado: number; meta: number | null; diferenca: number }
export type DiaMeta = {
  data: string
  util: boolean
  /** U51: dia de meio expediente (conta 0,5 dia útil e tem metade da meta). */
  meio_expediente?: boolean
  feriado: string | null
  faturado: number
  meta: number | null
  diferenca: number
  vans: CelulaVan[]
}
export type MetaMes = {
  mes: string
  dias_uteis: number
  vans_ativas: number
  custo_sugerido: number | null
  meses_base: number
  custo_digitado: number | null
  custo_dia_util: number | null
  retirada_prevista: number | null
  /** U50: último custo digitado num mês anterior (usado sem mês fechado) */
  custo_anterior?: number | null
  custo_origem?: 'digitado' | 'media' | 'mes_anterior' | null
  /** U50: soma da retirada padrão dos sócios ativos */
  retirada_sugerida?: number | null
  retirada_usada?: number | null
  retirada_origem?: 'digitada' | 'socios' | null
  meta_calculada: number | null
  meta_digitada: number | null
  meta: number | null
  meta_dia: number | null
  meta_van: number | null
  vans: { van_id: string; nome: string }[]
  dias: DiaMeta[]
  acumulado: {
    faturado: number
    dias_uteis_ate_hoje: number
    meta_ate_hoje: number | null
    dias_uteis_passados: number
    projecao: number | null
    diferenca: number | null
  }
}

const real = formatarReais

/** U50: de onde veio o custo por dia útil, para a tela. */
export function textoCusto(m: MetaMes): string {
  if (m.custo_sugerido != null) {
    return `Sugerido: ${real(m.custo_sugerido)} (média de ${m.meses_base} ${m.meses_base === 1 ? 'mês fechado' : 'meses fechados'}). Vazio = usar o sugerido.`
  }
  if (m.custo_anterior != null) return `Sem mês fechado: vazio = ${real(m.custo_anterior)}, o último custo digitado num mês anterior.`
  return 'Sem mês fechado ainda: digite o custo.'
}

/** U50: retirada sugerida pelos sócios, para a tela. */
export function textoRetirada(m: MetaMes): string {
  if (m.retirada_sugerida != null) return `Sugerida: ${real(m.retirada_sugerida)} (sócios). Vazio = usar a sugerida.`
  return 'Sem retirada padrão nos sócios ativos: digite a retirada.'
}

/** U50: a conta da meta por extenso: "custo R$ 100,00 × 26 dias úteis + retirada R$ 2.000,00 = R$ 4.600,00". */
export function contaMeta(m: MetaMes): string | null {
  if (m.custo_dia_util == null || m.meta_calculada == null) return null
  const ret = m.retirada_usada ?? m.retirada_prevista ?? 0
  const dias = m.dias_uteis.toLocaleString('pt-BR')
  return `custo ${real(m.custo_dia_util)} × ${dias} ${m.dias_uteis === 1 ? 'dia útil' : 'dias úteis'} + retirada ${real(ret)} = ${real(m.meta_calculada)}`
}

/**
 * O que falta para a meta, a partir de hoje (Tata 23/12). "Precisa por dia" divide o que faltava no começo de hoje pelos
 * dias úteis que restam, contando hoje; a média é a dos dias úteis já passados (a mesma da projeção). Sem meta = null.
 */
export function ritmoMeta(m: MetaMes, hoje: string): { falta: number; diasRestantes: number; precisaPorDia: number | null; mediaPorDia: number | null } | null {
  if (m.meta == null) return null
  const cent = (v: number) => Math.round(v * 100) / 100
  const diasRestantes = Math.max(0, m.dias_uteis - m.acumulado.dias_uteis_passados)
  const antesDeHoje = m.dias.filter((d) => d.data < hoje).reduce((t, d) => t + d.faturado, 0)
  return {
    falta: cent(Math.max(0, m.meta - m.acumulado.faturado)),
    diasRestantes,
    precisaPorDia: diasRestantes > 0 ? cent(Math.max(0, m.meta - antesDeHoje) / diasRestantes) : null,
    mediaPorDia: m.acumulado.projecao != null && m.dias_uteis > 0 ? cent(m.acumulado.projecao / m.dias_uteis) : null,
  }
}

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
/** "07/12 seg" */
export function rotuloDia(data: string): string {
  const [a, m, d] = data.split('-').map(Number)
  return `${data.slice(8, 10)}/${data.slice(5, 7)} ${SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]}`
}

export type LinhaOntem = { vanId: string; van: string; faturado: number; meta: number | null; diferenca: number }

/** Cartão "faturado × meta" da Agenda (do dia aberto, Thábata 15/12): uma linha por van; dia fora do mês carregado = null. */
export function linhasOntem(m: MetaMes, ontem: string): { util: boolean; linhas: LinhaOntem[] } | null {
  const dia = m.dias.find((d) => d.data === ontem)
  if (!dia) return null
  const nomes = new Map(m.vans.map((v) => [v.van_id, v.nome]))
  return {
    util: dia.util,
    linhas: dia.vans.map((c) => ({ vanId: c.van_id, van: nomes.get(c.van_id) ?? '—', faturado: c.faturado, meta: c.meta, diferenca: c.diferenca })),
  }
}

/** Planilha da meta: resumo e a tabela dia × van (faturado, meta e diferença de cada van e do dia). */
export function abasMeta(m: MetaMes): Aba[] {
  const r = (v: number | null) => (v == null ? null : { reais: v })
  const resumo: Aba = {
    nome: 'Meta',
    colunas: ['Item', 'Valor'],
    linhas: [
      ['Dias úteis', m.dias_uteis],
      ['Vans ativas', m.vans_ativas],
      ['Custo por dia útil sugerido', r(m.custo_sugerido)],
      ['Custo por dia útil usado', r(m.custo_dia_util)],
      ['Retirada prevista', r(m.retirada_usada ?? m.retirada_prevista)],
      ['Meta calculada', r(m.meta_calculada)],
      ['Meta digitada', r(m.meta_digitada)],
      ['Meta do mês', r(m.meta)],
      ['Meta por dia', r(m.meta_dia)],
      ['Meta por van', r(m.meta_van)],
      ['Faturado até hoje', r(m.acumulado.faturado)],
      ['Meta até hoje', r(m.acumulado.meta_ate_hoje)],
      ['Diferença até hoje', r(m.acumulado.diferenca)],
      ['Projeção do fim do mês', r(m.acumulado.projecao)],
    ],
  }
  const colunas = ['Dia', 'Útil']
  for (const v of m.vans) colunas.push(`${v.nome} faturado`, `${v.nome} meta`, `${v.nome} diferença`)
  colunas.push('Total faturado', 'Meta do dia', 'Diferença')
  const dias: Aba = {
    nome: 'Dia a dia',
    colunas,
    linhas: m.dias.map((d) => [
      rotuloDia(d.data),
      d.util ? 'sim' : d.feriado ?? 'não',
      ...d.vans.flatMap((c) => [r(c.faturado), r(c.meta), r(c.diferenca)]),
      r(d.faturado),
      r(d.meta),
      r(d.diferenca),
    ]),
  }
  return [resumo, dias]
}

/**
 * "Quanto cada prestador fez no mês" (Thábata 19/12/2026): diárias, horas, comissões, G e extras feitos dentro do
 * mês do calendário, semana a semana (rpc relatorio_prestadores_mes). Diferente da "NF do mês", que soma as semanas
 * PAGAS com sábado no mês.
 */
import type { Aba, Celula } from './planilha'

export type PartesFeito = {
  diarias: number
  /** diárias de dias escalados que ainda não chegaram */
  previstas: number
  valor_diarias: number
  minutos: number
  valor_horas: number
  /** comissões sem o G */
  comissoes: number
  qtd_g: number
  valor_g: number
  extra: number
  /** só informação: adiantamento, não diminui o feito */
  vales: number
  total: number
}
export type SemanaFeito = PartesFeito & { semana: string; de: string; ate: string; motivo_extra: string | null }
export type PessoaFeito = PartesFeito & { prestador_id: string; nome: string; funcao: string; semanas: SemanaFeito[] }
export type FeitoNoMes = { mes: string; de: string; ate: string; pessoas: PessoaFeito[] }

const CAMPOS: (keyof PartesFeito)[] = ['diarias', 'previstas', 'valor_diarias', 'minutos', 'valor_horas', 'comissoes', 'qtd_g', 'valor_g', 'extra', 'vales', 'total']

/** O jsonb do banco traz numeric como número ou texto; aqui tudo vira número. */
export function normalizarFeito(r: FeitoNoMes): FeitoNoMes {
  const num = <T extends PartesFeito>(x: T): T => {
    const o = { ...x }
    for (const c of CAMPOS) (o as Record<string, unknown>)[c] = Number(x[c] ?? 0)
    return o
  }
  return { ...r, pessoas: (r.pessoas ?? []).map((p) => ({ ...num(p), semanas: (p.semanas ?? []).map(num) })) }
}

/** Soma das pessoas (linha "Total"). */
export function totalFeito(pessoas: PessoaFeito[]): PartesFeito {
  const t = Object.fromEntries(CAMPOS.map((c) => [c, 0])) as PartesFeito
  for (const p of pessoas) for (const c of CAMPOS) t[c] = Math.round((t[c] + p[c]) * 100) / 100
  return t
}

/** "7h30" a partir de minutos. */
export function horasMin(m: number): string {
  if (!m) return '—'
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`
}

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
export const rotuloSemana = (s: { de: string; ate: string }) => `${ddmm(s.de)} a ${ddmm(s.ate)}`

const r$ = (v: number): Celula => ({ reais: v })
const COLUNAS = ['Diárias', 'Valor diárias', 'Horas', 'Valor horas', 'Comissões', 'G (qtd)', 'G (valor)', 'Extra', 'Total feito', 'Vales (adiantados)']
const partes = (x: PartesFeito): Celula[] => [x.diarias, r$(x.valor_diarias), x.minutos ? horasMin(x.minutos) : '', r$(x.valor_horas), r$(x.comissoes),
  x.qtd_g, r$(x.valor_g), r$(x.extra), r$(x.total), r$(x.vales)]

export function abasFeito(f: FeitoNoMes): Aba[] {
  const t = totalFeito(f.pessoas)
  return [
    {
      nome: 'Por prestador',
      colunas: ['Prestador', ...COLUNAS],
      linhas: [...f.pessoas.map((p) => [p.nome, ...partes(p)]), ['Total', ...partes(t)]],
    },
    {
      nome: 'Por semana',
      colunas: ['Prestador', 'Semana', ...COLUNAS, 'Motivo do extra'],
      linhas: f.pessoas.flatMap((p) => p.semanas.map((s) => [p.nome, rotuloSemana(s), ...partes(s), s.motivo_extra ?? ''])),
    },
  ]
}

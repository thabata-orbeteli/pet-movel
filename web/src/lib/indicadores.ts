import type { Aba, Celula } from './planilha'
import { rotuloMes, somarMeses } from './fechamento'

/** Uma linha de indicadores (total do mês ou uma van) — U26. */
export type LinhaIndicadores = {
  faturamento: number
  custo: number
  dias_trabalhados: number | null
  procedimentos: number
  faturamento_dia: number | null
  procedimentos_dia: number | null
  ticket_medio: number | null
  custo_procedimento: number | null
  custo_dia: number | null
  lucro_procedimento: number | null
}
export type IndicadoresVan = LinhaIndicadores & {
  van_id: string; nome: string; ativa: boolean; dias_perdidos: number | null; datas_perdidas: string[]
}
export type MesHistorico = {
  mes: string; faturamento: number; custo: number; resultado: number; retirada: number | null; capital_pet: number | null
  dias_trabalhados: number | null; procedimentos: number; ticket_medio: number | null; lucro_procedimento: number | null
  movimento: boolean; categorias: Record<string, number>
  /** mês que ainda não chegou: aparece na tabela, mas em branco */
  futuro?: boolean
}
export type MediaHistorico = Omit<MesHistorico, 'mes' | 'movimento'> & { meses: number }
export type PrevisaoIndicadores = {
  mes: string
  indicadores: {
    total: LinhaIndicadores & { dias_van: number; vans_ativas: number; dias_perdidos: number; resultado: number }
    vans: IndicadoresVan[]
  }
  dia_semana: { dia_semana: number; nome: string; dias: number; faturamento: number; media: number | null }[]
  historico: { meses: MesHistorico[]; media: MediaHistorico | null }
  categorias: { categoria: string; valor: number; percentual: number | null; media: number | null; variacao: number | null }[]
  fornecedores: { fornecedor: string; valor: number }[]
}

const r = (v: number | null | undefined): Celula => (v == null ? null : { reais: v })

/** Linhas da tabela de indicadores: [rótulo, valor do total, valor de cada van]. */
export function linhasIndicadores(p: PrevisaoIndicadores): { rotulo: string; dinheiro: boolean; total: number | null; vans: (number | null)[] }[] {
  const t = p.indicadores.total
  const vs = p.indicadores.vans
  const campos: [string, keyof LinhaIndicadores, boolean][] = [
    ['Dias trabalhados', 'dias_trabalhados', false],
    ['Procedimentos (pets)', 'procedimentos', false],
    ['Faturamento', 'faturamento', true],
    ['Custo', 'custo', true],
    ['Faturamento por dia trabalhado', 'faturamento_dia', true],
    ['Procedimentos por dia', 'procedimentos_dia', false],
    ['Ticket médio por procedimento', 'ticket_medio', true],
    ['Custo por procedimento', 'custo_procedimento', true],
    ['Custo por dia trabalhado', 'custo_dia', true],
    ['Lucro por procedimento', 'lucro_procedimento', true],
  ]
  const linhas = campos.map(([rotulo, k, dinheiro]) => ({ rotulo, dinheiro, total: t[k], vans: vs.map((v) => v[k]) }))
  linhas.push({ rotulo: 'Dias perdidos (dia útil sem atendimento)', dinheiro: false, total: t.dias_perdidos, vans: vs.map((v) => v.dias_perdidos) })
  return linhas
}

/** O sistema começou em dezembro/2026: antes disso não há o que mostrar (Tata 20/12). */
export const INICIO_HISTORICO = '2026-12-01'

/**
 * Meses do histórico (Tata 20/12): começa em dezembro/2026 e já mostra os meses seguintes, mesmo os que não chegaram;
 * quando o período inteiro já passou, ele anda junto com o mês escolhido (os últimos `n` meses até ele).
 * `consulta` = mês final a pedir ao banco (nunca depois de hoje, nem antes do mês escolhido).
 */
export function janelaHistorico(mes: string, n: number, mesHoje: string): { inicio: string; fim: string; consulta: string } {
  const desde = somarMeses(mes, -(n - 1))
  const inicio = desde < INICIO_HISTORICO ? INICIO_HISTORICO : desde
  const fim = somarMeses(inicio, n - 1)
  const ateHoje = fim < mesHoje ? fim : mesHoje
  return { inicio, fim, consulta: ateHoje > mes ? ateHoje : mes }
}

/** Encaixa os meses que vieram do banco na janela: meses depois de hoje ficam marcados como futuros. */
export function encaixarHistorico(
  h: PrevisaoIndicadores['historico'], janela: { inicio: string; fim: string }, mesHoje: string,
): PrevisaoIndicadores['historico'] {
  const doBanco = new Map(h.meses.map((m) => [m.mes.slice(0, 10), m]))
  const meses: MesHistorico[] = []
  for (let m = janela.inicio; m <= janela.fim; m = somarMeses(m, 1)) {
    const b = doBanco.get(m)
    meses.push(b && m <= mesHoje ? b : {
      mes: m, faturamento: 0, custo: 0, resultado: 0, retirada: null, capital_pet: null, dias_trabalhados: null,
      procedimentos: 0, ticket_medio: null, lucro_procedimento: null, movimento: false, categorias: {}, futuro: true,
    })
  }
  return { meses, media: h.media }
}

/** Mês curto do histórico: '2026-12-01' → 'dez/26' */
export function mesCurto(mes: string): string {
  return `${rotuloMes(mes).slice(0, 3)}/${mes.slice(2, 4)}`
}

/** Categorias que aparecem no histórico, da maior média para a menor. */
export function categoriasHistorico(p: PrevisaoIndicadores): string[] {
  const soma = new Map<string, number>()
  for (const m of p.historico.meses) for (const [c, v] of Object.entries(m.categorias)) soma.set(c, (soma.get(c) ?? 0) + v)
  return [...soma.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c)
}

/** Linhas do histórico de 12 meses: [rótulo, dinheiro?, valores dos meses, média]. */
export function linhasHistorico(p: PrevisaoIndicadores): { rotulo: string; dinheiro: boolean; valores: (number | null)[]; media: number | null }[] {
  const ms = p.historico.meses
  const md = p.historico.media
  const campos: [string, keyof MediaHistorico & keyof MesHistorico, boolean][] = [
    ['Faturamento', 'faturamento', true],
    ['Custo', 'custo', true],
    ['Resultado', 'resultado', true],
    ['Retirada', 'retirada', true],
    ['Capital Pet', 'capital_pet', true],
    ['Dias trabalhados', 'dias_trabalhados', false],
    ['Procedimentos', 'procedimentos', false],
    ['Ticket médio', 'ticket_medio', true],
    ['Lucro por procedimento', 'lucro_procedimento', true],
  ]
  const linhas = campos.map(([rotulo, k, dinheiro]) => ({
    rotulo, dinheiro, valores: ms.map((m) => (m.futuro ? null : m[k] as number | null)), media: md ? (md[k] as number | null) : null,
  }))
  for (const c of categoriasHistorico(p)) {
    linhas.push({ rotulo: `Despesa: ${c}`, dinheiro: true, valores: ms.map((m) => (m.futuro ? null : m.categorias[c] ?? 0)), media: md?.categorias[c] ?? null })
  }
  return linhas
}

/** Planilha: indicadores (total e vans), dias da semana, histórico de 12 meses, categorias e fornecedores. */
export function abasIndicadores(p: PrevisaoIndicadores): Aba[] {
  const cel = (dinheiro: boolean, v: number | null) => (dinheiro ? r(v) : v)
  const vs = p.indicadores.vans
  return [
    {
      nome: 'Indicadores',
      colunas: ['Indicador', 'Total', ...vs.map((v) => v.nome)],
      linhas: linhasIndicadores(p).map((l) => [l.rotulo, cel(l.dinheiro, l.total), ...l.vans.map((v) => cel(l.dinheiro, v))]),
    },
    {
      nome: 'Dias perdidos',
      colunas: ['Van', 'Dia'],
      linhas: vs.flatMap((v) => v.datas_perdidas.map((d) => [v.nome, `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`])),
    },
    {
      nome: 'Dia da semana',
      colunas: ['Dia da semana', 'Dias com atendimento', 'Faturamento', 'Média por dia'],
      linhas: p.dia_semana.map((d) => [d.nome, d.dias, r(d.faturamento), r(d.media)]),
    },
    {
      nome: 'Histórico',
      colunas: ['Item', ...p.historico.meses.map((m) => mesCurto(m.mes)), 'Média'],
      linhas: linhasHistorico(p).map((l) => [l.rotulo, ...l.valores.map((v) => cel(l.dinheiro, v)), cel(l.dinheiro, l.media)]),
    },
    {
      nome: 'Categorias',
      colunas: ['Categoria', 'Valor', '% do total', 'Média 12 meses', 'Variação'],
      linhas: p.categorias.map((c) => [c.categoria, r(c.valor), c.percentual, r(c.media), r(c.variacao)]),
    },
    {
      nome: 'Fornecedores',
      colunas: ['Fornecedor', 'Valor'],
      linhas: p.fornecedores.map((f) => [f.fornecedor, r(f.valor)]),
    },
  ]
}

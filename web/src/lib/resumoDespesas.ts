/** U108 · Resumo das despesas do mês: todas as saídas por grupo e categoria, com o mês anterior (só soma; não copia dados). */
import type { Aba } from './planilha'

export type LinhaSaida = { grupo: string; categoria: string; valor: number; anterior: number }
export type ResumoDespesasBanco = {
  mes: string
  anterior: string
  linhas: LinhaSaida[]
  retirada: number | null
  retirada_anterior: number | null
}

export type GrupoSaida = {
  grupo: string
  /** Tela de origem, para conferir (sem copiar dados). */
  link: { para: string; rotulo: string } | null
  valor: number
  anterior: number
  categorias: LinhaSaida[]
}

/** Ordem da prévia aprovada; grupo desconhecido vai para o fim. */
const ORDEM = ['Prestadores', 'Contas e boletos', 'Cartão', 'Caixa das vans', 'Impostos']
const LINKS: Record<string, { para: string; rotulo: string }> = {
  Prestadores: { para: '/admin/prestadores/pagamento', rotulo: 'Pagamentos' },
  'Contas e boletos': { para: '/admin/despesas', rotulo: 'Despesas' },
  Cartão: { para: '/admin/contabilidade?aba=cartao', rotulo: 'Fatura do cartão' },
  'Caixa das vans': { para: '/admin/caixas', rotulo: 'Caixa das vans' },
  Impostos: { para: '/admin/despesas', rotulo: 'Despesas' },
}

const centavos = (v: number) => Math.round(v * 100) / 100

export function agruparSaidas(linhas: LinhaSaida[]): GrupoSaida[] {
  const mapa = new Map<string, GrupoSaida>()
  for (const l of linhas) {
    const g = mapa.get(l.grupo) ?? { grupo: l.grupo, link: LINKS[l.grupo] ?? null, valor: 0, anterior: 0, categorias: [] }
    g.valor = centavos(g.valor + l.valor)
    g.anterior = centavos(g.anterior + l.anterior)
    g.categorias.push(l)
    mapa.set(l.grupo, g)
  }
  const pos = (g: string) => (ORDEM.indexOf(g) < 0 ? ORDEM.length : ORDEM.indexOf(g))
  return [...mapa.values()]
    .map((g) => ({ ...g, categorias: [...g.categorias].sort((a, b) => b.valor - a.valor || a.categoria.localeCompare(b.categoria)) }))
    .sort((a, b) => pos(a.grupo) - pos(b.grupo) || a.grupo.localeCompare(b.grupo))
}

export type NumerosSaida = { rotulo: string; valor: number; anterior: number }

/** Os 4 números do topo: total, prestadores, contas e cartão, caixa das vans. */
export function numerosSaidas(grupos: GrupoSaida[]): NumerosSaida[] {
  const de = (nomes: string[]) => grupos.filter((g) => nomes.includes(g.grupo))
  const soma = (gs: GrupoSaida[], k: 'valor' | 'anterior') => centavos(gs.reduce((a, g) => a + g[k], 0))
  const n = (rotulo: string, gs: GrupoSaida[]) => ({ rotulo, valor: soma(gs, 'valor'), anterior: soma(gs, 'anterior') })
  return [
    n('Total de saídas', grupos),
    n('Prestadores', de(['Prestadores'])),
    n('Contas e cartão', de(['Contas e boletos', 'Cartão'])),
    n('Caixa das vans', de(['Caixa das vans'])),
  ]
}

/** Percentual do total, com 0 casas (como na prévia). null quando o total é zero. */
export function percentual(valor: number, total: number): number | null {
  return total > 0 ? Math.round((valor / total) * 100) : null
}

export function abasResumoDespesas(grupos: GrupoSaida[], mes: string, anterior: string, retirada: number | null): Aba[] {
  const total = grupos.reduce((a, g) => a + g.valor, 0)
  const linhas: Aba['linhas'] = []
  for (const g of grupos) {
    linhas.push([g.grupo, '', { reais: g.valor }, percentual(g.valor, total), { reais: g.anterior }, { reais: centavos(g.valor - g.anterior) }])
    for (const c of g.categorias) {
      linhas.push([g.grupo, c.categoria, { reais: c.valor }, percentual(c.valor, total), { reais: c.anterior }, { reais: centavos(c.valor - c.anterior) }])
    }
  }
  linhas.push(['Total de saídas', '', { reais: centavos(total) }, 100, { reais: centavos(grupos.reduce((a, g) => a + g.anterior, 0)) }, null])
  if (retirada != null) linhas.push(['Retiradas dos sócios (fora do total)', '', { reais: retirada }, null, null, null])
  return [{ nome: 'Despesas do mês', colunas: ['Grupo', 'Categoria', mes, '% do total', anterior, 'Diferença'], linhas }]
}

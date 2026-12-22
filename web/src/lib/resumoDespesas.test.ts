import { describe, expect, it } from 'vitest'
import { abasResumoDespesas, agruparSaidas, numerosSaidas, percentual } from './resumoDespesas'

const linhas = [
  { grupo: 'Caixa das vans', categoria: 'Vans › Combustível', valor: 30, anterior: 20 },
  { grupo: 'Contas e boletos', categoria: 'Contador', valor: 90, anterior: 90 },
  { grupo: 'Prestadores', categoria: 'Diárias, horas, comissões e extras', valor: 200, anterior: 180 },
  { grupo: 'Cartão', categoria: 'Sistemas e telefone', valor: 50, anterior: 60 },
  { grupo: 'Contas e boletos', categoria: 'Vans › Manutenção', valor: 100.1, anterior: 0 },
  { grupo: 'Impostos', categoria: 'Impostos › DAS', valor: 30, anterior: 30 },
]

describe('resumo das despesas (U108)', () => {
  it('agrupa na ordem da prévia, soma ao centavo e ordena as categorias pelo valor', () => {
    const g = agruparSaidas(linhas)
    expect(g.map((x) => x.grupo)).toEqual(['Prestadores', 'Contas e boletos', 'Cartão', 'Caixa das vans', 'Impostos'])
    expect(g[1]).toMatchObject({ valor: 190.1, anterior: 90, link: { para: '/admin/despesas' } })
    expect(g[1].categorias.map((c) => c.categoria)).toEqual(['Vans › Manutenção', 'Contador'])
    expect(g[2].link?.rotulo).toBe('Fatura do cartão')
  })

  it('os 4 números do topo batem com a soma dos grupos', () => {
    const n = numerosSaidas(agruparSaidas(linhas))
    expect(n).toEqual([
      { rotulo: 'Total de saídas', valor: 500.1, anterior: 380 },
      { rotulo: 'Prestadores', valor: 200, anterior: 180 },
      { rotulo: 'Contas e cartão', valor: 240.1, anterior: 150 },
      { rotulo: 'Caixa das vans', valor: 30, anterior: 20 },
    ])
  })

  it('percentual sem casas e sem dividir por zero', () => {
    expect(percentual(200, 500)).toBe(40)
    expect(percentual(10, 0)).toBeNull()
  })

  it('planilha com grupo, categorias, total e retiradas fora do total', () => {
    const [aba] = abasResumoDespesas(agruparSaidas(linhas), 'dezembro de 2026', 'novembro de 2026', 9000)
    expect(aba.colunas).toEqual(['Grupo', 'Categoria', 'dezembro de 2026', '% do total', 'novembro de 2026', 'Diferença'])
    expect(aba.linhas[0]).toEqual(['Prestadores', '', { reais: 200 }, 40, { reais: 180 }, { reais: 20 }])
    expect(aba.linhas.at(-2)?.[0]).toBe('Total de saídas')
    expect(aba.linhas.at(-1)).toEqual(['Retiradas dos sócios (fora do total)', '', { reais: 9000 }, null, null, null])
  })
})

import { describe, expect, it } from 'vitest'
import { juntarAntes, lerAntes, mesDaAba, nomeAbaMes } from './contadorAntes'

describe('arquivo do ano para o contador (Tata 31/12)', () => {
  it('mês pelo nome da aba', () => {
    expect(['01.26', '1.2026', '12.2026 Caixa', 'Resumo', '13.26'].map(mesDaAba)).toEqual(['2026-01-01', '2026-01-01', '2026-12-01', null, null])
    expect([nomeAbaMes('extrato', '2026-12-01'), nomeAbaMes('cartao', '2026-12-01')]).toEqual(['12.26', '12.2026'])
  })

  it('lê só os meses de antes do app: pula o título e linhas vazias, data e dinheiro certos, o que tem dúvida fica como veio', () => {
    const cab = ['DATA ', 'DESCRIÇÃO', 'VALOR ', 'CNPJ', 'NF']
    const r = lerAntes([
      { nome: '11.2026', grade: [['Fatura vct 15/11/2026'], cab, [46327, 'A', 10.5, 3819227000151, 12], [' ', '', null], ['05/11', 'B', '- 314,85', null, 'x'], ['06/11', 'C', '8.671.45']] },
      { nome: '01.2026', grade: [cab, ['02/01', 'D', '1.234,56']] },
      { nome: '12.2026', grade: [cab, ['02/12', 'E', 1]] },
      { nome: 'Resumo', grade: [['x']] },
    ], '2026-12-01')
    expect(r.map((a) => a.mes)).toEqual(['2026-01-01', '2026-11-01'])
    expect(r.map((a) => a.titulo)).toEqual([undefined, 'Fatura vct 15/11/2026'])
    expect(r[1].colunas[0]).toBe('DATA')
    expect(r[1].linhas).toEqual([
      ['01/11/2026', 'A', { reais: 10.5 }, '03819227000151', 12],
      ['05/11', 'B', { reais: -314.85 }, null, 'x'],
      ['06/11', 'C', '8.671.45'],
    ])
    expect(() => lerAntes([{ nome: 'Resumo', grade: [] }], '2026-12-01')).toThrow(/nenhuma aba/)
  })

  it('junta em ordem; no mês repetido vale a guardada; outro ano não leva as de 2026', () => {
    const antes = [{ mes: '2026-11-01', colunas: ['x'], linhas: [] }, { mes: '2026-01-01', colunas: ['x'], linhas: [] }]
    const app = (mes: string) => ({ mes, nome: nomeAbaMes('extrato', mes), colunas: ['app'], linhas: [] })
    expect(juntarAntes('extrato', 2026, [app('2026-12-01'), app('2026-11-01')], antes).map((a) => [a.nome, a.colunas[0]]))
      .toEqual([['01.26', 'x'], ['11.26', 'x'], ['12.26', 'app']])
    expect(juntarAntes('cartao', 2026, [], antes)[0]).toMatchObject({ nome: '01.2026', modelo: 'cartao' })
    expect(juntarAntes('extrato', 2026, [], antes, '2026-10-01').map((a) => a.nome)).toEqual(['01.26'])
    expect(juntarAntes('extrato', 2027, [app('2027-01-01')], antes).map((a) => a.nome)).toEqual(['01.27'])
  })
})

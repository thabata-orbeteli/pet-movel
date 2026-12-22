import { describe, expect, it } from 'vitest'
import { abasIndicadores, categoriasHistorico, encaixarHistorico, janelaHistorico, linhasHistorico, linhasIndicadores, mesCurto, type PrevisaoIndicadores } from './indicadores'

const linha = {
  faturamento: 240, custo: 1000, dias_trabalhados: 2, procedimentos: 3, faturamento_dia: 120, procedimentos_dia: 1.5,
  ticket_medio: 80, custo_procedimento: 333.33, custo_dia: 500, lucro_procedimento: -253.33,
}
const mes = (m: string, fat: number, cats: Record<string, number>) => ({
  mes: m, faturamento: fat, custo: 0, resultado: fat, retirada: null, capital_pet: null, dias_trabalhados: null,
  procedimentos: 0, ticket_medio: null, lucro_procedimento: null, movimento: fat > 0, categorias: cats,
})
const p: PrevisaoIndicadores = {
  mes: '2026-12-01',
  indicadores: {
    total: { ...linha, dias_trabalhados: 0.7, dias_van: 2, vans_ativas: 3, dias_perdidos: 13, resultado: -760 },
    vans: [{ ...linha, van_id: 'v1', nome: 'Van 1', ativa: true, dias_perdidos: 6, datas_perdidas: ['2026-12-01'] }],
  },
  dia_semana: [{ dia_semana: 1, nome: 'Segunda', dias: 1, faturamento: 160, media: 160 }],
  historico: {
    meses: [mes('2026-11-01', 100, { Contador: 500 }), mes('2026-12-01', 200, { Contador: 100, Combustível: 700 })],
    media: { faturamento: 150, custo: 0, resultado: 150, retirada: null, capital_pet: null, dias_trabalhados: null, procedimentos: 0,
      ticket_medio: null, lucro_procedimento: null, meses: 2, categorias: { Contador: 300, Combustível: 350 } },
  },
  categorias: [{ categoria: 'Contador', valor: 1000, percentual: 100, media: 750, variacao: 250 }],
  fornecedores: [{ fornecedor: 'Contabilidade Silva', valor: 1000 }],
}

describe('indicadores (U26)', () => {
  it('mês curto', () => expect(mesCurto('2026-12-01')).toBe('dez/26'))
  it('linhas de indicadores: total e vans', () => {
    const l = linhasIndicadores(p)
    expect(l[0]).toEqual({ rotulo: 'Dias trabalhados', dinheiro: false, total: 0.7, vans: [2] })
    expect(l.at(-1)).toEqual({ rotulo: 'Dias perdidos (dia útil sem atendimento)', dinheiro: false, total: 13, vans: [6] })
  })
  it('categorias do histórico pela soma, categoria que falta no mês vale 0', () => {
    expect(categoriasHistorico(p)).toEqual(['Combustível', 'Contador'])
    const c = linhasHistorico(p).find((l) => l.rotulo === 'Despesa: Combustível')
    expect(c).toEqual({ rotulo: 'Despesa: Combustível', dinheiro: true, valores: [0, 700], media: 350 })
  })
  it('planilha: dinheiro como R$, contagem como número', () => {
    const abas = abasIndicadores(p)
    expect(abas.map((a) => a.nome)).toEqual(['Indicadores', 'Dias perdidos', 'Histórico', 'Categorias', 'Fornecedores'])
    expect(abas[0].linhas[2]).toEqual(['Faturamento por dia trabalhado', { reais: 120 }, { reais: 120 }])
    expect(abas[0].linhas[0]).toEqual(['Dias trabalhados', 0.7, 2])
    expect(abas[1].linhas).toEqual([['Van 1', '01/12/2026']])
    expect(abas[2].colunas).toEqual(['Item', 'nov/26', 'dez/26', 'Média'])
    expect(abas[3].linhas[0]).toEqual(['Contador', { reais: 1000 }, 100, { reais: 750 }, { reais: 250 }])
  })
})

describe('janela do histórico (Tata 20/12)', () => {
  it('começa em dezembro/2026 e já mostra os meses seguintes', () => {
    expect(janelaHistorico('2026-12-01', 12, '2026-12-01')).toEqual({ inicio: '2026-12-01', fim: '2027-11-01', consulta: '2026-12-01' })
  })
  it('mês passado escolhido: pede ao banco até hoje', () => {
    expect(janelaHistorico('2026-12-01', 12, '2027-03-01')).toEqual({ inicio: '2026-12-01', fim: '2027-11-01', consulta: '2027-03-01' })
  })
  it('depois de 12 meses, anda junto com o mês escolhido', () => {
    expect(janelaHistorico('2028-02-01', 12, '2028-02-01')).toEqual({ inicio: '2027-03-01', fim: '2028-02-01', consulta: '2028-02-01' })
  })
  it('mês antes do sistema: ainda começa em dezembro/2026', () => {
    expect(janelaHistorico('2026-10-01', 3, '2026-12-01')).toEqual({ inicio: '2026-12-01', fim: '2027-02-01', consulta: '2026-12-01' })
  })
  it('meses que não chegaram ficam em branco', () => {
    const mes = (m: string) => ({ mes: m, faturamento: 10, custo: 4, resultado: 6, retirada: null, capital_pet: null, dias_trabalhados: 1,
      procedimentos: 2, ticket_medio: 5, lucro_procedimento: 3, movimento: true, categorias: { Vans: 4 } })
    const h = encaixarHistorico({ meses: [mes('2026-11-01'), mes('2026-12-01')], media: null },
      { inicio: '2026-12-01', fim: '2027-02-01' }, '2026-12-01')
    expect(h.meses.map((m) => [m.mes, !!m.futuro])).toEqual([['2026-12-01', false], ['2027-01-01', true], ['2027-02-01', true]])
    const p = { historico: h } as unknown as PrevisaoIndicadores
    const fat = linhasHistorico(p).find((l) => l.rotulo === 'Faturamento')
    expect(fat?.valores).toEqual([10, null, null])
    expect(linhasHistorico(p).find((l) => l.rotulo === 'Despesa: Vans')?.valores).toEqual([4, null, null])
  })
})

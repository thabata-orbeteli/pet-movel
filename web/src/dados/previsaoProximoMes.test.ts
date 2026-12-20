import { describe, expect, it } from 'vitest'
import { somarParcelasCartao, type PrevisaoProximoMes } from './previsaoProximoMes'

const base: PrevisaoProximoMes = {
  mes: '2027-01-01', dias_uteis: 25, meta: null, meta_digitada: null, diferenca_meta: null,
  faturamento: { total: 1000, atendimentos: 1, atendimentos_projetados: 0, itens: 1, sem_preco: 0, vans: [] },
  contas: [{ origem: 'conta_fixa', vencimento: '2027-01-10', descricao: 'Aluguel', categoria: 'X', fornecedor: null, valor: 200, previsto: true }],
  contas_total: 200, saldo: 800,
}
const parcela = (vencimento: string, valor: number, cartao_id = 'c1') => ({
  mes: `${vencimento.slice(0, 7)}-01`, vencimento, descricao: 'PTD 03 DE 05', parcela: '4/5', valor, fornecedor_id: null, cartao_id,
})

describe('parcelas do cartão na previsão (Thábata 20/12)', () => {
  it('uma linha por cartão com a soma das parcelas do mês; total e sobra acompanham', () => {
    const r = somarParcelasCartao(base, [parcela('2027-01-15', 100.1), parcela('2027-01-15', 50.2), parcela('2027-02-15', 999),
      parcela('2027-01-05', 30, 'c2')], new Map([['c1', 'Caixa'], ['c2', 'Nubank']]))
    expect(r.contas.map((c) => [c.vencimento, c.descricao, c.valor])).toEqual([
      ['2027-01-05', 'Cartão Nubank: 1 parcela já conhecida', 30],
      ['2027-01-10', 'Aluguel', 200],
      ['2027-01-15', 'Cartão Caixa: 2 parcelas já conhecidas', 150.3],
    ])
    expect(r.contas_total).toBe(380.3)
    expect(r.saldo).toBe(619.7)
  })
  it('sem parcela no mês, nada muda', () => {
    expect(somarParcelasCartao(base, [parcela('2027-02-15', 10)], new Map())).toBe(base)
  })
})

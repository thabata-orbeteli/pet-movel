import { describe, expect, it } from 'vitest'
import { mesDaDespesa, parcelaDoLancamento } from './despesas'

describe('mesDaDespesa (Thábata 18/12)', () => {
  it('a pagar: mês do vencimento', () => {
    expect(mesDaDespesa('2026-12-18', '2027-01-07', null)).toBe('2027-01-01')
  })
  it('paga antes do vencimento: mês do pagamento', () => {
    expect(mesDaDespesa('2026-12-18', '2027-01-07', '2026-12-20')).toBe('2026-12-01')
  })
  it('paga depois do vencimento: continua no mês do vencimento', () => {
    expect(mesDaDespesa('2026-12-18', '2026-12-21', '2027-01-05')).toBe('2026-12-01')
  })
  it('sem vencimento: mês do "paga em", ou da data', () => {
    expect(mesDaDespesa('2026-11-28', null, '2026-12-02')).toBe('2026-12-01')
    expect(mesDaDespesa('2026-11-28', null, null)).toBe('2026-11-01')
  })
})

describe('parcelaDoLancamento', () => {
  const base = { parcela_numero: null, parcela_total: null, fatura_cartao_id: null, descricao: null }
  it('usa a parcela do próprio lançamento', () => {
    expect(parcelaDoLancamento({ ...base, parcela_numero: 2, parcela_total: 4, descricao: 'Pneu' })).toBe('2/4')
  })
  it('na compra do cartão, lê a parcela da descrição da fatura', () => {
    expect(parcelaDoLancamento({ ...base, fatura_cartao_id: 'f1', descricao: 'SBC DISTRIBUIDORA E COMER 10 DE 10' })).toBe('10/10')
    expect(parcelaDoLancamento({ ...base, fatura_cartao_id: 'f1', descricao: 'MERCADOCAR SANTO ANDRE 09 DE 10' })).toBe('9/10')
    expect(parcelaDoLancamento({ ...base, fatura_cartao_id: 'f1', descricao: 'POSTO SHELL' })).toBe('')
  })
  it('fora do cartão, não adivinha pela descrição', () => {
    expect(parcelaDoLancamento({ ...base, descricao: 'Kit 2/4 escovas' })).toBe('')
  })
})

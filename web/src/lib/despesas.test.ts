import { describe, expect, it } from 'vitest'
import { mesDaDespesa } from './despesas'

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

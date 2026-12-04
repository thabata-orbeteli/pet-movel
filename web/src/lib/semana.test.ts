import { describe, expect, it } from 'vitest'
import { formatarReais } from './formatos'
import { pagamentoG, rotuloG, somarLinha } from './semana'
import { linhaExtrato } from '../test/semana'

describe('G do mês (R65)', () => {
  it('mesmo valor: N × R$ X', () => {
    expect(rotuloG({ mes: '2027-01-01', quantidade: 3, valor: 30 }, formatarReais)).toBe('G de janeiro: 3 × R$ 10,00 = R$ 30,00')
  })
  it('valores diferentes: só a quantidade e o total', () => {
    expect(rotuloG({ mes: '2026-12-01', quantidade: 3, valor: 25 }, formatarReais)).toBe('G de dezembro: 3 = R$ 25,00')
  })
  it('a soma da linha inclui o G', () => {
    expect(somarLinha(linhaExtrato({ comissoes: 5, comissoes_g: 20, vales: 10 }))).toBe(15)
  })
})

describe('sábado de pagamento do G (R65)', () => {
  it('igual a priv.pagamento_g', () => {
    expect(pagamentoG('2026-11-30')).toBe('2026-12-26')
    expect(pagamentoG('2026-11-29')).toBe('2026-12-26')
    expect(pagamentoG('2026-12-31')).toBe('2027-01-30')
    expect(pagamentoG('2026-12-27')).toBe('2027-01-30')
    expect(pagamentoG('2026-11-28')).toBe('2026-11-28')
  })
})

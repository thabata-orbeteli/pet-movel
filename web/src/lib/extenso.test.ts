import { describe, expect, it } from 'vitest'
import { inteiroPorExtenso, reaisPorExtenso } from './extenso'

describe('valor por extenso (U34)', () => {
  it.each([
    [1, 'um'], [10, 'dez'], [16, 'dezesseis'], [21, 'vinte e um'], [100, 'cem'], [101, 'cento e um'],
    [999, 'novecentos e noventa e nove'], [1000, 'mil'], [1001, 'mil e um'], [1100, 'mil e cem'],
    [1234, 'mil duzentos e trinta e quatro'], [2030, 'dois mil e trinta'], [18373, 'dezoito mil trezentos e setenta e três'],
    [100000, 'cem mil'], [1000000, 'um milhão'], [2500000, 'dois milhões e quinhentos mil'],
    [1000001, 'um milhão e um'],
  ])('%i → %s', (n, t) => expect(inteiroPorExtenso(n)).toBe(t))

  it('reais e centavos', () => {
    expect(reaisPorExtenso(18373.42)).toBe('dezoito mil trezentos e setenta e três reais e quarenta e dois centavos')
    expect(reaisPorExtenso(1)).toBe('um real')
    expect(reaisPorExtenso(4000)).toBe('quatro mil reais')
    expect(reaisPorExtenso(0.5)).toBe('cinquenta centavos')
    expect(reaisPorExtenso(1.01)).toBe('um real e um centavo')
    expect(reaisPorExtenso(2000000)).toBe('dois milhões de reais')
    expect(reaisPorExtenso(0.1 + 0.2)).toBe('trinta centavos')
    expect(reaisPorExtenso(0)).toBe('zero reais')
  })

  it('recusa negativo', () => {
    expect(() => reaisPorExtenso(-1)).toThrow()
  })
})

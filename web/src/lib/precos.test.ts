import { describe, expect, it } from 'vitest'
import { formatarData, montarGrade, precoRacaVigente, reajustar, tabelaVigente, valorProprioNaData, vigenciaNaData, vigenciasFuturas } from './precos'

const tabelas = [
  { id: 'a', vigencia_inicio: '2026-01-01' },
  { id: 'b', vigencia_inicio: '2027-01-01' },
]

describe('tabelaVigente', () => {
  it('pega a mais recente até a data', () => {
    expect(tabelaVigente(tabelas, '2026-12-02')?.id).toBe('a')
    expect(tabelaVigente(tabelas, '2027-01-01')?.id).toBe('b')
    expect(tabelaVigente(tabelas, '2025-12-31')).toBeNull()
  })
})

describe('montarGrade', () => {
  it('separa por serviço e porte, só da espécie pedida', () => {
    const g = montarGrade(
      [
        { servico_id: 'banho', especie_id: 'cao', porte: 'P', valor: 85 },
        { servico_id: 'banho', especie_id: 'cao', porte: 'G', valor: 130 },
        { servico_id: 'banho', especie_id: 'gato', porte: 'P', valor: 90 },
      ],
      'cao',
    )
    expect(g).toEqual({ banho: { P: 85, G: 130 } })
  })
})

describe('reajustar', () => {
  it('aplica o percentual e arredonda em centavos', () => {
    expect(reajustar(85, 10)).toBe(93.5)
    expect(reajustar(99.99, 7)).toBe(106.99)
    expect(reajustar(100, 0)).toBe(100)
  })
})

describe('precoRacaVigente', () => {
  it('fica com o de vigência mais recente até a data', () => {
    const r = precoRacaVigente(
      [
        { id: '1', raca_id: 'shih', servico_id: 'banho', vigencia_inicio: '2026-06-01' },
        { id: '2', raca_id: 'shih', servico_id: 'banho', vigencia_inicio: '2027-01-01' },
      ],
      '2026-12-02',
    )
    expect(r.map((p) => p.id)).toEqual(['1'])
  })
})

describe('formatarData', () => {
  it('AAAA-MM-DD → DD/MM/AAAA', () => expect(formatarData('2027-01-01')).toBe('01/01/2027'))
})

describe('preço próprio com vigências (U59)', () => {
  const p = {
    valor: 70,
    vigencias: [
      { id: 'v2', valor: 82.78, vigencia_inicio: '2027-02-01' },
      { id: 'v1', valor: 75.25, vigencia_inicio: '2027-01-01' },
    ],
  }
  it('valor na data e próximas datas', () => {
    expect(valorProprioNaData(p, '2026-12-31')).toBe(70)
    expect(valorProprioNaData(p, '2027-01-01')).toBe(75.25)
    expect(valorProprioNaData(p, '2027-03-01')).toBe(82.78)
    expect(valorProprioNaData({ valor: 70 }, '2027-01-01')).toBe(70)
    expect(vigenciaNaData(p, '2027-01-15')?.id).toBe('v1')
    expect(vigenciaNaData(p, '2026-12-13')).toBeNull()
    expect(vigenciasFuturas(p, '2026-12-13').map((v) => v.id)).toEqual(['v1', 'v2'])
    expect(vigenciasFuturas(p, '2027-01-01').map((v) => v.id)).toEqual(['v2'])
  })
})

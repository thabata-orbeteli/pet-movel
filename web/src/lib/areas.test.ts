import { describe, expect, it } from 'vitest'
import { agruparAreas, bairroNovo } from './areas'

const lista = [
  { id: 'c1', bairro: 'Jardim do Mar', cidade: 'São Bernardo do Campo', cep: '09750000' },
  { id: 'c2', bairro: 'jardim do mar ', cidade: 'Sao Bernardo do Campo', cep: '09750-100' },
  { id: 'c3', bairro: 'Centro', cidade: 'Santo André', cep: null },
  { id: 'c4', bairro: null, cidade: 'Santo André', cep: '09000000' },
]

describe('bairros atendidos (U19)', () => {
  it('agrupa por bairro e cidade sem acento nem maiúsculas, com os CEPs', () => {
    expect(agruparAreas(lista)).toEqual([
      { bairro: 'Centro', cidade: 'Santo André', clientes: ['c3'], ceps: [] },
      { bairro: 'Jardim do Mar', cidade: 'São Bernardo do Campo', clientes: ['c1', 'c2'], ceps: ['09750-000', '09750-100'] },
    ])
  })

  it('bairro novo: nenhum outro cliente lá (o próprio não conta); sem bairro não avisa', () => {
    const areas = agruparAreas(lista)
    expect(bairroNovo(areas, 'Rudge Ramos', 'São Bernardo do Campo')).toBe(true)
    expect(bairroNovo(areas, 'JARDIM DO MAR', 'São Bernardo do Campo')).toBe(false)
    expect(bairroNovo(areas, 'Centro', 'Santo André', 'c3')).toBe(true)
    expect(bairroNovo(areas, 'Centro', 'Santo André', 'outro')).toBe(false)
    expect(bairroNovo(areas, '', 'Santo André')).toBe(false)
  })
})

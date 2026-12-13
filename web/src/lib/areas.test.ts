import { describe, expect, it } from 'vitest'
import { agruparAreas, bairroNovo, descreverOrigem } from './areas'

const lista = [
  { id: 'c1', bairro: 'Jardim do Mar', cidade: 'São Bernardo do Campo', cep: '09750000' },
  { id: 'c2', bairro: 'jardim do mar ', cidade: 'Sao Bernardo do Campo', cep: '09750-100' },
  { id: 'c3', bairro: 'Centro', cidade: 'Santo André', cep: null },
  { id: 'c4', bairro: null, cidade: 'Santo André', cep: '09000000' },
]

describe('bairros atendidos (U19)', () => {
  it('agrupa por bairro e cidade sem acento nem maiúsculas, com os CEPs', () => {
    expect(agruparAreas(lista)).toEqual([
      { bairro: 'Centro', cidade: 'Santo André', clientes: ['c3'], condominios: [], manual: null, ceps: [] },
      { bairro: 'Jardim do Mar', cidade: 'São Bernardo do Campo', clientes: ['c1', 'c2'], condominios: [], manual: null,
        ceps: ['09750-000', '09750-100'] },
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

describe('bairros atendidos com condomínios e cadastro manual (U53)', () => {
  const condominios = [
    { id: 'cd1', bairro: 'Vila Assunção', cidade: 'Santo André', cep: '09030000' },
    { id: 'cd2', bairro: 'vila assuncao', cidade: 'SANTO ANDRE', cep: null },
    { id: 'cd3', bairro: 'Centro', cidade: 'Santo André', cep: null },
  ]
  const manuais = [
    { id: 'm1', bairro: 'Rudge Ramos', cidade: 'São Bernardo do Campo', cep: null },
    { id: 'm2', bairro: 'centro', cidade: 'santo andré', cep: null },
  ]

  it('bairro só de condomínio e só manual entram; repetido com acento/maiúscula diferente não duplica', () => {
    const areas = agruparAreas(lista, condominios, manuais)
    expect(areas.map((a) => `${a.bairro}: ${descreverOrigem(a)}`)).toEqual([
      'Centro: 1 cliente · 1 condomínio · cadastrado à mão',
      'Vila Assunção: 2 condomínios',
      'Jardim do Mar: 2 clientes',
      'Rudge Ramos: cadastrado à mão',
    ])
    expect(areas.find((a) => a.bairro === 'Rudge Ramos')?.manual).toBe('m1')
  })

  it('bairro só de condomínio ou só manual tira o aviso; o condomínio do próprio cliente não conta', () => {
    const areas = agruparAreas([], condominios, manuais)
    expect(bairroNovo(areas, 'Vila Assunção', 'Santo André')).toBe(false)
    expect(bairroNovo(areas, 'Rudge Ramos', 'São Bernardo do Campo')).toBe(false)
    expect(bairroNovo(areas, 'Vila Assunção', 'Santo André', 'novo', 'cd1')).toBe(false) // cd2 está lá
    expect(bairroNovo(agruparAreas([], [condominios[0]]), 'Vila Assunção', 'Santo André', 'novo', 'cd1')).toBe(true)
  })
})

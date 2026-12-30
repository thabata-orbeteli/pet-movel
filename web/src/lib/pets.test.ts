import { describe, expect, it } from 'vitest'
import { ehIdoso, idadeEmAnos, mostraG, motivoParaGravar, textoInativo, nomeAoTrocarRaca, nomeCurtoRaca, nomeGenerico, porteAoTrocarRaca, porteSugerido, racaAoTrocarEspecie, racasDaEspecie, validarPet } from './pets'

const racas = [
  { id: 'r1', especie_id: 'cao', nome: 'Poodle', porte_padrao: 'P' as const },
  { id: 'r2', especie_id: 'cao', nome: 'Vira-lata', porte_padrao: null },
  { id: 'r3', especie_id: 'gato', nome: 'Siamês', porte_padrao: 'P' as const },
]

describe('mostraG (Tata 30/12)', () => {
  it('raça porte P não tem G; as outras, sem raça e lista antiga têm', () => {
    expect(mostraG({ porte_padrao: 'P' })).toBe(false)
    for (const porte_padrao of ['M', 'G', 'GG', null] as const) expect(mostraG({ porte_padrao })).toBe(true)
    expect(mostraG(null)).toBe(true)
    expect(mostraG({})).toBe(true)
  })
  it('G já marcado continua visível para poder desmarcar', () => expect(mostraG({ porte_padrao: 'P' }, true)).toBe(true))
})

describe('porteSugerido', () => {
  it('usa o porte-padrão da raça', () => expect(porteSugerido(racas[0])).toBe('P'))
  it('é null sem porte-padrão ou sem raça', () => {
    expect(porteSugerido(racas[1])).toBeNull()
    expect(porteSugerido(null)).toBeNull()
  })
})

describe('porteAoTrocarRaca', () => {
  it('sugere o porte da nova raça', () => {
    expect(porteAoTrocarRaca(racas[0], 'G')).toEqual({ porte: 'P', sugerido: true })
  })
  it('mantém o porte atual quando a raça não tem porte-padrão', () => {
    expect(porteAoTrocarRaca(racas[1], 'G')).toEqual({ porte: 'G', sugerido: false })
  })
  it('mantém o porte atual ao limpar a raça', () => {
    expect(porteAoTrocarRaca(null, 'M')).toEqual({ porte: 'M', sugerido: false })
  })
})

describe('raças e espécie', () => {
  it('filtra as raças pela espécie', () => {
    expect(racasDaEspecie(racas, 'cao').map((r) => r.id)).toEqual(['r1', 'r2'])
    expect(racasDaEspecie(racas, null)).toEqual([])
  })
  it('trocar a espécie limpa a raça de outra espécie', () => {
    expect(racaAoTrocarEspecie(racas, 'r1', 'gato')).toBeNull()
    expect(racaAoTrocarEspecie(racas, 'r1', 'cao')).toBe('r1')
    expect(racaAoTrocarEspecie(racas, null, 'cao')).toBeNull()
  })
})

describe('validarPet', () => {
  const agora = new Date(2026, 11, 3)
  const ok = { nome: 'Thor', especie_id: 'cao', porte: 'M' as const, nascimento: null }
  it('aceita pet completo', () => expect(validarPet(ok, agora)).toEqual([]))
  it('exige nome, espécie e porte', () => {
    expect(validarPet({ nome: '  ', especie_id: null, porte: null, nascimento: null }, agora)).toEqual([
      'Informe o nome do pet.', 'Escolha a espécie do pet.', 'Escolha o porte do pet (P, M ou G).',
    ])
  })
  it('recusa nascimento no futuro, aceita hoje', () => {
    expect(validarPet({ ...ok, nascimento: '2026-12-04' }, agora)).toEqual(['A data de nascimento não pode ser no futuro.'])
    expect(validarPet({ ...ok, nascimento: '2026-12-03' }, agora)).toEqual([])
  })
})

describe('U66: pet idoso', () => {
  const hoje = new Date(2026, 11, 15)
  it('calcula a idade em anos completos', () => {
    expect(idadeEmAnos('2018-12-15', hoje)).toBe(8)
    expect(idadeEmAnos('2018-12-16', hoje)).toBe(7)
    expect(idadeEmAnos(null, hoje)).toBeNull()
  })
  it('é idoso se marcado ou a partir de 8 anos pelo nascimento', () => {
    expect(ehIdoso({ idoso: true, nascimento: null }, hoje)).toBe(true)
    expect(ehIdoso({ idoso: false, nascimento: '2018-12-15' }, hoje)).toBe(true)
    expect(ehIdoso({ idoso: false, nascimento: '2020-01-01' }, hoje)).toBe(false)
    expect(ehIdoso({ idoso: false, nascimento: null }, hoje)).toBe(false)
  })
})

describe('U94: nome do pet pela raça', () => {
  const racas = [{ nome: 'Poodle Toy (Micro)' }, { nome: 'Dachshund (Teckel, Salsicha)' }, { nome: 'Jack Russell Terrier' }, { nome: 'SRD (vira-lata)' }]
  it('nome curto tira o parêntese', () => {
    expect(nomeCurtoRaca('Poodle Toy (Micro)')).toBe('Poodle Toy')
    expect(nomeCurtoRaca('Pug')).toBe('Pug')
  })
  it('genéricos: vazio, Pet N, Srd, Cão, nomes do Pet Control e de raças (ignora acento e caixa)', () => {
    for (const n of ['', 'Pet', 'pet 2', 'SRD', 'Cão', 'cachorro', 'Spitz Alemão', 'Schinauzer', 'Pomsky', 'poodle toy', 'salsicha', 'micro', 'Jack Russell Terrier'])
      expect(nomeGenerico(n, racas), n).toBe(true)
  })
  it('nome de verdade não é genérico, nem a 1ª palavra de uma raça', () => {
    for (const n of ['Jack', 'Thor', 'Dachs', 'Mel']) expect(nomeGenerico(n, racas), n).toBe(false)
  })
  it('ao trocar a raça', () => {
    expect(nomeAoTrocarRaca('Pet 1', racas[0], racas)).toBe('Poodle Toy')
    expect(nomeAoTrocarRaca('Thor', racas[0], racas)).toBe('Thor')
    expect(nomeAoTrocarRaca('Srd', racas[3], racas)).toBe('Srd')
    expect(nomeAoTrocarRaca('Pet 1', null, racas)).toBe('Pet 1')
  })
})

describe('U98: pet inativo', () => {
  it('texto na ficha', () => {
    expect(textoInativo({ ativo: true })).toBeNull()
    expect(textoInativo({ ativo: false, inativo_motivo: 'Faleceu', inativo_em: '2026-12-22' })).toBe('Faleceu em 22/12/2026')
    expect(textoInativo({ ativo: false, inativo_motivo: 'Não atende mais', inativo_em: '2026-12-22' })).toBe('Inativo desde 22/12/2026')
    expect(textoInativo({ ativo: false })).toBe('Inativo')
  })
  it('motivo gravado', () => {
    expect(motivoParaGravar('Outro', ' mudou ')).toBe('Outro: mudou')
    expect(motivoParaGravar('Outro', '')).toBe('Outro')
    expect(motivoParaGravar('Faleceu', 'x')).toBe('Faleceu')
  })
})

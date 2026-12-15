import { describe, expect, it } from 'vitest'
import { agruparPredios, chavesEndereco, normalizarRua, type ClienteSemCondominio } from './predios'

let n = 0
const cli = (rua: string | null, numero: string | null, cep: string | null = null, nome = `Cliente ${++n}`): ClienteSemCondominio =>
  ({ id: `id${++n}`, nome, rua, numero, cep, bairro: 'Centro', cidade: 'Santo André' })

describe('normalizarRua', () => {
  it('ignora acento, maiúsculas, pontuação, abreviações e "de/da/do"', () => {
    expect(normalizarRua('R. Dr. José de Alencar')).toBe('rua doutor jose alencar')
    expect(normalizarRua('RUA DOUTOR JOSÉ ALENCAR')).toBe('rua doutor jose alencar')
    expect(normalizarRua('Av.  São João')).toBe(normalizarRua('Avenida S. Joao'))
  })
})

describe('chavesEndereco', () => {
  it('rua e número, e CEP e número', () => {
    expect(chavesEndereco({ rua: 'Rua A', numero: '100', cep: '09750730' })).toEqual(['rua:rua a|100', 'cep:09750730|100'])
  })
  it('número junto da rua, "nº", letra e zero à esquerda', () => {
    expect(chavesEndereco({ rua: 'Rua A, 100', numero: null, cep: null })).toEqual(['rua:rua a|100'])
    expect(chavesEndereco({ rua: 'Rua A', numero: 'nº 0100-A', cep: null })).toEqual(['rua:rua a|100'])
  })
  it('sem número não tem chave; CEP geral (…000) não conta', () => {
    expect(chavesEndereco({ rua: 'Rua A', numero: 's/n', cep: '09750730' })).toEqual([])
    expect(chavesEndereco({ rua: 'Rua A', numero: '1', cep: '09750000' })).toEqual(['rua:rua a|1'])
  })
})

describe('agruparPredios', () => {
  it('3 ou mais no mesmo endereço, escrito de jeitos diferentes', () => {
    const lista = [cli('Rua das Flores', '100'), cli('R. das flores', '100'), cli('RUA FLORES', '100'), cli('Rua das Flores', '101')]
    const g = agruparPredios(lista, [])
    expect(g).toHaveLength(1)
    expect(g[0].clientes).toHaveLength(3)
    expect(g[0].rua).toBe('Rua das Flores')
    expect(g[0].numero).toBe('100')
  })

  it('junta pelo CEP quando a rua está escrita diferente', () => {
    const lista = [cli('Rua Um', '5', '09750730'), cli('Rua 1', '5', '09750730'), cli('Rua Um', '5')]
    expect(agruparPredios(lista, [])[0].clientes).toHaveLength(3)
  })

  it('2 clientes não avisam; endereço ignorado não volta', () => {
    expect(agruparPredios([cli('Rua A', '1'), cli('Rua A', '1')], [])).toEqual([])
    const tres = [cli('Rua A', '1', '09750730'), cli('Rua A', '1'), cli('Rua A', '1')]
    expect(agruparPredios(tres, ['cep:09750730|1'])).toEqual([])
  })

  it('sugere o condomínio que já tem esse endereço', () => {
    const tres = [cli('Rua A', '1'), cli('Rua A', '1'), cli('Rua A', '1')]
    expect(agruparPredios(tres, [], [{ id: 'co1', rua: 'R. A', numero: '1', cep: '09750730' }])[0].condominioId).toBe('co1')
  })
})

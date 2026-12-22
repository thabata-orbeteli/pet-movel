import { describe, expect, it } from 'vitest'
import { descreverLocal } from './clientes'

describe('U99: descreverLocal (lista e busca de Clientes)', () => {
  it('condomínio de casas mostra Quadra/Casa', () => {
    expect(descreverLocal({ torre: '3', apto: '12', bairro: null, condominio: { nome: 'Cond. Casas', bairro: 'Centro', tipo: 'casas' } }))
      .toBe('Cond. Casas · Quadra 3, casa 12 · Centro')
  })
  it('prédio continua Torre/apto', () => {
    expect(descreverLocal({ torre: '1', apto: '12', bairro: null, condominio: { nome: 'Cond. Bosque', bairro: 'Centro', tipo: 'predios' } }))
      .toBe('Cond. Bosque · Torre 1, apto 12 · Centro')
  })
})

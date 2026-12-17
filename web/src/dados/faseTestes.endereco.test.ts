import { describe, expect, it, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: null }))
const { textoEnderecoCliente } = await import('./faseTestes')

const vazio = { torre: null, apto: null, rua: null, numero: null, bairro: null, condominio: null }

describe('textoEnderecoCliente', () => {
  it('condomínio de casas: Quadra e Casa', () => {
    expect(textoEnderecoCliente({ ...vazio, apto: '441', condominio: { nome: 'Swiss Park', tipo: 'casas' } }))
      .toBe('Swiss Park · Casa 441')
  })
  it('condomínio de prédios: Torre e Apto', () => {
    expect(textoEnderecoCliente({ ...vazio, torre: '4', apto: '101', condominio: { nome: 'Domo Home', tipo: 'predios' } }))
      .toBe('Domo Home · Torre 4 · Apto 101')
  })
  it('casa: rua, número, apto e bairro', () => {
    expect(textoEnderecoCliente({ ...vazio, rua: 'Rua X', numero: '12', apto: '4', bairro: 'Centro' }))
      .toBe('Rua X, 12 · apto 4 · Centro')
  })
  it('sem endereço: vazio', () => {
    expect(textoEnderecoCliente(vazio)).toBe('')
  })
})

import { describe, expect, it } from 'vitest'
import { mensagemLogin } from './sessao'

describe('mensagem do login', () => {
  it('senha errada', () => {
    expect(mensagemLogin({ code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' })).toBe('Nome ou senha não conferem.')
  })
  it('sem conexão (endereço do banco errado ou sem internet)', () => {
    expect(mensagemLogin({ message: 'Failed to fetch' })).toBe('Sem conexão com o sistema. Confira a internet e tente de novo.')
  })
  it('chave errada: mostra o motivo', () => {
    expect(mensagemLogin({ status: 401, message: 'Invalid API key' })).toBe('Não foi possível entrar (erro 401: Invalid API key). Avise a Thábata.')
  })
})

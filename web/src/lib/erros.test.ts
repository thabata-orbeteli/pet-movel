import { describe, expect, it } from 'vitest'
import { mensagemErro } from './erros'

describe('mensagemErro', () => {
  it('traduz os códigos conhecidos', () => {
    expect(mensagemErro({ code: '23505' })).toBe('Já existe um cadastro com esses dados.')
    expect(mensagemErro({ code: '23505', message: 'duplicate key value violates unique constraint "x"' }))
      .toBe('Já existe um cadastro com esses dados.')
    expect(mensagemErro({ code: '23505', message: 'Esta van já tem motorista neste dia' }))
      .toBe('Esta van já tem motorista neste dia')
    expect(mensagemErro({ code: '23503' })).toMatch(/ligado a outro cadastro/)
    expect(mensagemErro({ code: '42501' })).toBe('Você não tem permissão para isso.')
  })

  it('23514 só fala de CEP no contexto de endereço', () => {
    expect(mensagemErro({ code: '23514' })).toBe('Algum campo ficou vazio ou num formato inválido.')
    expect(mensagemErro({ code: '23514' }, 'endereco')).toBe('Algum campo ficou vazio ou num formato inválido. Confira o CEP.')
  })

  it('usa a mensagem em português vinda das funções do banco', () => {
    expect(mensagemErro({ code: 'P0001', message: 'Mês fechado' })).toBe('Mês fechado')
    expect(mensagemErro({ code: '22023', message: 'Percentual inválido' })).toBe('Percentual inválido')
  })

  it('reconhece erro de rede', () => {
    expect(mensagemErro(new TypeError('Failed to fetch'))).toBe('Sem conexão com a internet. Tente de novo.')
    expect(mensagemErro({ message: 'TypeError: NetworkError when attempting to fetch resource.' })).toMatch(/Sem conexão/)
  })

  it('banco demorou (57014): não fala em salvar', () => {
    expect(mensagemErro({ code: '57014', message: 'canceling statement due to statement timeout' }))
      .toBe('O sistema está demorando para responder. Tente de novo em instantes.')
  })

  it('nunca devolve texto cru em inglês', () => {
    expect(mensagemErro({ code: 'XX000', message: 'internal error' })).toBe('Não foi possível salvar (erro XX000). Tente de novo.')
    expect(mensagemErro({ code: 'P0002', message: 'Cliente não encontrado' })).toBe('Cliente não encontrado')
    expect(mensagemErro(null)).toBe('Não foi possível salvar. Tente de novo.')
  })
})

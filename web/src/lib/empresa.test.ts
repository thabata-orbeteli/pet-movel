import { afterEach, describe, expect, it } from 'vitest'
import { aoResponsavel, definirEmpresa, doResponsavel, nomeResponsavel, OResponsavel, oResponsavel, peloResponsavel } from './empresa'
import { textoPadrao } from './lembretes'
import { textoDaResposta } from './respostasVan'

describe('nome do responsável (U41)', () => {
  afterEach(() => definirEmpresa(null))

  it('sem ler o banco vale o padrão (Carlos)', () => {
    expect(nomeResponsavel()).toBe('Carlos')
    expect(oResponsavel()).toBe('o Carlos')
  })

  it('nome vazio vira "o administrador"', () => {
    expect(oResponsavel(null)).toBe('o administrador')
    expect(oResponsavel('  ')).toBe('o administrador')
    expect(doResponsavel('')).toBe('do administrador')
    expect(aoResponsavel(null)).toBe('ao administrador')
    expect(peloResponsavel(null)).toBe('pelo administrador')
    expect(OResponsavel(null)).toBe('O administrador')
  })

  it('usa o nome guardado da empresa nos textos da tela', () => {
    definirEmpresa({ nome: 'Pet Exemplo', razao_social: null, nome_responsavel: 'João' })
    expect(oResponsavel()).toBe('o João')
    expect(textoDaResposta({ funcao: 'registrar_recebimento', args: {} }, { resultado: 'conferir' }))
      .toBe('Recebimento guardado. O João vai conferir o valor.')
    expect(textoPadrao()).toMatch(/PET EXEMPLO - João$/)
  })

  it('empresa sem responsável: "o administrador" e lembrete sem assinatura', () => {
    definirEmpresa({ nome: 'Pet Exemplo', razao_social: null, nome_responsavel: null })
    expect(nomeResponsavel()).toBeNull()
    expect(OResponsavel()).toBe('O administrador')
    expect(textoPadrao()).toMatch(/PET EXEMPLO$/)
  })
})

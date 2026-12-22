import { describe, expect, it } from 'vitest'
import { linkCadastro, rotuloVoltar, voltarSeguro } from './voltar'

describe('abrir o cadastro de qualquer tela e voltar (Thábata 16/12)', () => {
  it('só aceita voltar para telas do admin', () => {
    expect(voltarSeguro('/admin/fechamento?mes=2026-12')).toBe('/admin/fechamento?mes=2026-12')
    for (const v of ['https://mal.example', '//mal.example', '/entrar', '/admin\\x', null]) expect(voltarSeguro(v)).toBeNull()
  })
  it('o botão diz para onde volta', () => {
    expect(rotuloVoltar('/admin?dia=2026-12-03')).toBe('Voltar para a Agenda')
    expect(rotuloVoltar('/admin')).toBe('Voltar para a Agenda')
    expect(rotuloVoltar('/admin/faturas/f1')).toBe('Voltar para a fatura')
    expect(rotuloVoltar('/admin/encaixar')).toBe('Voltar para Pendências')
    expect(rotuloVoltar('/admin/fechamento?mes=2026-12')).toBe('Voltar para Cobrar clientes')
    expect(rotuloVoltar('/admin/outra')).toBe('Voltar')
  })
  it('o link leva a tela de agora e o pet', () => {
    expect(linkCadastro('c1', '/admin/faturas/f1', 'p1')).toBe('/admin/clientes/c1?voltar=%2Fadmin%2Ffaturas%2Ff1&pet=p1')
  })
})

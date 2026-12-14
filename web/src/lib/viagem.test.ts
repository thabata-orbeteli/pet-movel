import { describe, expect, it } from 'vitest'
import { textoCancelados, validarViagem, viagensAtuais } from './viagem'

describe('viagem do cliente', () => {
  it('valida ida e volta', () => {
    expect(validarViagem('', '2026-12-20', '2026-12-14')).toMatch(/ida e a volta/)
    expect(validarViagem('2026-12-20', '2026-12-19', '2026-12-14')).toMatch(/depois da ida/)
    expect(validarViagem('2026-12-20', '2026-12-20', '2026-12-14')).toMatch(/depois da ida/)
    expect(validarViagem('2026-12-01', '2026-12-10', '2026-12-14')).toMatch(/já terminou/)
    expect(validarViagem('2026-12-10', '2026-12-14', '2026-12-14')).toMatch(/já terminou/) // volta hoje: hoje já tem banho
    expect(validarViagem('2026-12-10', '2026-12-15', '2026-12-14')).toBeNull() // começou antes, volta amanhã
    expect(validarViagem('2026-12-20', '2026-12-21', '2026-12-14')).toBeNull() // um dia só sem banho
  })
  it('mostra só as que não terminaram, em ordem', () => {
    const l = [
      { id: '1', ida: '2027-01-10', volta: '2027-01-20', observacao: null },
      { id: '2', ida: '2026-11-01', volta: '2026-11-05', observacao: null },
      { id: '3', ida: '2026-12-20', volta: '2026-12-27', observacao: null },
    ]
    expect(viagensAtuais(l, '2026-12-14').map((v) => v.id)).toEqual(['3', '1'])
  })
  it('texto dos cancelados', () => {
    expect(textoCancelados(0)).toMatch(/Nenhum/)
    expect(textoCancelados(1)).toMatch(/^1 atendimento/)
    expect(textoCancelados(3)).toMatch(/^3 atendimentos/)
  })
})

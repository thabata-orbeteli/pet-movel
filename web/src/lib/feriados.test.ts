import { describe, expect, it } from 'vitest'
import {
  agruparPorMes, diaDaSemana, feriadoParaGravar, feriadosSemResposta, rotuloAbrangencia, trocarAbrangencia, validarFeriado, validarSenha, type Abrangencia, type Feriado,
} from './feriados'

const base = { data: '2026-12-25', nome: 'Natal', abrangencia: 'nacional' as const, cidade: null, meio_expediente: false }

describe('validarFeriado', () => {
  it('aceita feriado nacional completo', () => expect(validarFeriado(base)).toBeNull())
  it('exige data válida e nome', () => {
    expect(validarFeriado({ ...base, data: '' })).toMatch(/data/)
    expect(validarFeriado({ ...base, data: '2026-02-30' })).toMatch(/data/)
    expect(validarFeriado({ ...base, nome: '  ' })).toMatch(/nome/)
  })
  it('exige cidade só quando municipal', () => {
    expect(validarFeriado({ ...base, abrangencia: 'municipal' })).toMatch(/cidade/)
    expect(validarFeriado({ ...base, abrangencia: 'municipal', cidade: 'Santo André' })).toBeNull()
  })
})

describe('abrangência', () => {
  it('limpa a cidade ao sair de municipal', () => {
    const m = { ...base, abrangencia: 'municipal' as const, cidade: 'Santo André' }
    expect(trocarAbrangencia(m, 'estadual').cidade).toBeNull()
    expect(trocarAbrangencia(m, 'municipal').cidade).toBe('Santo André')
  })
  it('só grava cidade quando municipal', () => {
    expect(feriadoParaGravar({ ...base, nome: ' Natal ', cidade: 'Santo André' })).toEqual(base)
  })
  it('meio expediente só no dia da empresa (U51)', () => {
    const e = { ...base, abrangencia: 'empresa' as const, meio_expediente: true }
    expect(feriadoParaGravar(e).meio_expediente).toBe(true)
    expect(trocarAbrangencia(e, 'nacional').meio_expediente).toBe(false)
    expect(feriadoParaGravar({ ...base, meio_expediente: true }).meio_expediente).toBe(false)
    expect(rotuloAbrangencia(e)).toBe('Empresa · meio expediente')
    expect(rotuloAbrangencia({ ...e, meio_expediente: false })).toBe('Empresa · sem expediente')
  })
})

describe('agrupamento', () => {
  it('ordena por data e agrupa por mês', () => {
    const f = (id: string, data: string): Feriado => ({ ...base, id, data, nome: id })
    const g = agruparPorMes([f('c', '2026-12-25'), f('a', '2026-01-01'), f('b', '2026-12-08')])
    expect(g.map((x) => x.nome)).toEqual(['janeiro', 'dezembro'])
    expect(g[1].feriados.map((x) => x.id)).toEqual(['b', 'c'])
  })
  it('dia da semana', () => {
    expect(diaDaSemana('2026-12-25')).toBe('sexta-feira')
    expect(diaDaSemana('2026-11-15')).toBe('domingo')
  })
})

describe('validarSenha', () => {
  it('mínimo de 6 e duas iguais', () => {
    expect(validarSenha('12345', '12345')).toMatch(/6/)
    expect(validarSenha('123456', '123457')).toMatch(/iguais/)
    expect(validarSenha('123456', '123456')).toBeNull()
  })
})

it('feriados sem resposta: um por dia; fora os respondidos, municipais e dias em que não se abre (Thábata 23/12)', () => {
  const f = (data: string, nome: string, abrangencia: Abrangencia, trabalha: boolean | null = null) => ({ data, nome, abrangencia, meio_expediente: false, trabalha })
  expect(feriadosSemResposta([
    f('2026-12-25', 'Natal', 'nacional'), f('2026-12-25', 'Data estadual', 'estadual'), f('2027-01-01', 'Ano Novo', 'nacional', false),
    f('2026-12-28', 'Cidade', 'municipal'), f('2026-12-27', 'Domingo', 'nacional'), f('2026-12-30', 'Recesso', 'empresa'), f('2026-12-30', 'Feriado', 'nacional'),
  ])).toEqual([{ data: '2026-12-25', nome: 'Natal e Data estadual' }])
})

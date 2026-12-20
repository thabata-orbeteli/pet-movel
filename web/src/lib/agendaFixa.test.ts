import { describe, expect, it } from 'vitest'
import {
  descreverItens, descreverPeriodo, descreverPosicao, itensMudaram, mudancas, primeiraData, situacaoPosicao, validarAPartir,
  type Posicao,
} from './agendaFixa'

const base: Posicao = {
  id: 'r1', frequencia: 'quinzenal', quinzena: 'AC', semana_do_mes: null, dia_semana: 2, van_id: 'v1', posicao: 3,
  janela_inicio: '09:00:00', janela_fim: '11:00:00', vigencia_inicio: '2026-12-07', vigencia_fim: null,
  endereco_id: null, endereco_avulso: null, endereco: null,
  van: { nome: 'Van 1' },
  itens: [
    { pet_id: 'p1', servico_id: 's1', pet: { nome: 'Thor' }, servico: { nome: 'Banho' } },
    { pet_id: 'p1', servico_id: 's2', pet: { nome: 'Thor' }, servico: { nome: 'Tosa' } },
    { pet_id: 'p2', servico_id: 's1', pet: { nome: 'Mel' }, servico: { nome: 'Banho' } },
  ],
}

describe('agenda fixa', () => {
  it('situação pela vigência (fim exclusivo)', () => {
    expect(situacaoPosicao(base, '2026-12-10')).toBe('vigente')
    expect(situacaoPosicao(base, '2026-12-01')).toBe('futura')
    expect(situacaoPosicao({ ...base, vigencia_fim: '2026-12-10' }, '2026-12-10')).toBe('encerrada')
    expect(situacaoPosicao({ ...base, vigencia_fim: '2026-12-11' }, '2026-12-10')).toBe('vigente')
    // não chegou a valer (início = fim no futuro): sai da lista de ativas, senão o "Mudar" sempre dá erro de período
    expect(situacaoPosicao({ ...base, vigencia_inicio: '2026-12-23', vigencia_fim: '2026-12-23' }, '2026-12-20')).toBe('encerrada')
  })

  it('descreve a posição', () => {
    expect(descreverPosicao(base)).toBe('Quinzenal · semanas A e C · terça · Van 1 sugerida · 3º da lista · 9h–11h')
    expect(descreverPosicao({ ...base, frequencia: 'semanal', quinzena: null, posicao: 99, janela_inicio: null, janela_fim: null }))
      .toBe('Semanal · terça · Van 1 sugerida · no fim da lista')
    expect(descreverPosicao({ ...base, frequencia: 'mensal', quinzena: null, semana_do_mes: -1 }))
      .toMatch(/^Mensal · última semana do mês · terça/)
  })

  it('descreve o período e os itens', () => {
    expect(descreverPeriodo(base, '2026-12-10')).toBe('desde 07/12/2026')
    expect(descreverPeriodo(base, '2026-12-01')).toBe('a partir de 07/12/2026')
    expect(descreverPeriodo({ ...base, vigencia_fim: '2026-12-21' }, '2026-12-30')).toBe('de 07/12/2026 a 20/12/2026')
    expect(descreverPeriodo({ ...base, vigencia_fim: '2026-12-07' }, '2026-12-30')).toBe('não chegou a valer (07/12/2026)')
    expect(descreverItens(base.itens)).toBe('Thor: Banho, Tosa; Mel: Banho')
  })

  it('valida a data de "a partir de"', () => {
    expect(validarAPartir('', '2026-12-10')).toBe('Escolha a data.')
    expect(validarAPartir('2026-12-09', '2026-12-10')).toBe('A data não pode ser no passado.')
    expect(validarAPartir('2026-12-10', '2026-12-10', base)).toBeNull()
    expect(validarAPartir('2026-12-05', '2026-12-01', base)).toBe('A data precisa estar dentro do período desta posição.')
    expect(validarAPartir('2026-12-21', '2026-12-10', { ...base, vigencia_fim: '2026-12-21' }))
      .toBe('A data precisa estar dentro do período desta posição.')
    expect(primeiraData(base, '2026-12-01')).toBe('2026-12-07')
    expect(primeiraData(base, '2026-12-10')).toBe('2026-12-10')
  })

  it('manda só o que mudou (hora do banco e do formulário iguais)', () => {
    const campos = {
      frequencia: 'quinzenal' as const, quinzena: 'AC' as const, semana_do_mes: null, dia_semana: 2, van_id: 'v1',
      posicao: 3, janela_inicio: '09:00', janela_fim: '11:00', endereco_id: null, endereco_avulso: null as string | null,
    }
    expect(mudancas(base, campos)).toEqual({})
    expect(mudancas(base, { ...campos, van_id: 'v2', posicao: 99, janela_inicio: null, janela_fim: null }))
      .toEqual({ van_id: 'v2', posicao: 99, janela_inicio: null, janela_fim: null })
  })

  it('endereço: vai em par quando muda e aparece no texto da posição', () => {
    const campos = {
      frequencia: 'quinzenal' as const, quinzena: 'AC' as const, semana_do_mes: null, dia_semana: 2, van_id: 'v1',
      posicao: 3, janela_inicio: '09:00', janela_fim: '11:00', endereco_id: null, endereco_avulso: '  ' as string | null,
    }
    expect(mudancas(base, campos)).toEqual({})
    expect(mudancas(base, { ...campos, endereco_id: 'e1', endereco_avulso: null })).toEqual({ endereco_id: 'e1', endereco_avulso: null })
    expect(mudancas({ ...base, endereco_id: 'e1' }, { ...campos, endereco_avulso: ' Rua X, 10 ' }))
      .toEqual({ endereco_id: null, endereco_avulso: 'Rua X, 10' })
    expect(descreverPosicao(base)).not.toContain(' em ')
    expect(descreverPosicao({ ...base, endereco_id: 'e1', endereco: { nome: 'Escritório' } })).toMatch(/· em Escritório$/)
    expect(descreverPosicao({ ...base, endereco_avulso: 'Rua X, 10' })).toMatch(/· em Rua X, 10$/)
  })

  it('itens mudaram sem ligar para ordem e repetidos', () => {
    const iguais = [{ pet_id: 'p2', servico_id: 's1' }, { pet_id: 'p1', servico_id: 's2' }, { pet_id: 'p1', servico_id: 's1' },
      { pet_id: 'p1', servico_id: 's1' }]
    expect(itensMudaram(base.itens, iguais)).toBe(false)
    expect(itensMudaram(base.itens, iguais.slice(1))).toBe(true)
  })
})

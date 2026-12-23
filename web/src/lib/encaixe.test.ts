import { describe, expect, it } from 'vitest'
import { contarMensaisDoMes, diasEsperando, mensalDoMesQueVem, primeiroDiaParaPlanejar, proximoDiaDaSemana, rotuloEspera, validarEncaixe, type EntradaEncaixe } from './encaixe'

const HOJE = '2026-12-03'
const base: EntradaEncaixe = {
  tipo: 'unica', data: '2026-12-10', vanId: 'v1', itens: [{ pet: 'p1', servico: 's1' }],
  janelaInicio: null, janelaFim: null, frequencia: null, quinzena: null, semanaDoMes: null, diaSemana: null, posicao: null,
}
const fixo: EntradaEncaixe = { ...base, tipo: 'fixo', frequencia: 'semanal', diaSemana: 5 }

describe('validarEncaixe', () => {
  it('aceita só uma vez completo e hoje', () => {
    expect(validarEncaixe(base, HOJE)).toBeNull()
    expect(validarEncaixe({ ...base, data: HOJE }, HOJE)).toBeNull()
  })
  it('recusa data vazia, passada, sem van e sem itens', () => {
    expect(validarEncaixe({ ...base, data: '' }, HOJE)).toMatch(/dia/)
    expect(validarEncaixe({ ...base, data: '2026-12-02' }, HOJE)).toMatch(/passado/)
    expect(validarEncaixe({ ...base, vanId: null }, HOJE)).toMatch(/van/)
    expect(validarEncaixe({ ...base, itens: [{ pet: null, servico: null }] }, HOJE)).toMatch(/pelo menos um/)
    expect(validarEncaixe({ ...base, itens: [{ pet: 'p1', servico: null }] }, HOJE)).toMatch(/cada linha/)
  })
  it('valida a janela', () => {
    expect(validarEncaixe({ ...base, janelaInicio: '09:00' }, HOJE)).toMatch(/janela/i)
    expect(validarEncaixe({ ...base, janelaInicio: '10:00', janelaFim: '09:00' }, HOJE)).toMatch(/depois/)
    expect(validarEncaixe({ ...base, janelaInicio: '09:00', janelaFim: '10:00' }, HOJE)).toBeNull()
  })
  it('fixo: semanal só precisa de dia da semana', () => {
    expect(validarEncaixe(fixo, HOJE)).toBeNull()
    expect(validarEncaixe({ ...fixo, frequencia: null }, HOJE)).toMatch(/frequência/)
    expect(validarEncaixe({ ...fixo, diaSemana: null }, HOJE)).toMatch(/segunda a sábado/)
    expect(validarEncaixe({ ...fixo, diaSemana: 7 }, HOJE)).toMatch(/segunda a sábado/)
    expect(validarEncaixe({ ...fixo, data: '2026-12-01' }, HOJE)).toMatch(/início/)
  })
  it('fixo: quinzenal não pede mais letra (U102) e mensal exige a semana do mês', () => {
    expect(validarEncaixe({ ...fixo, frequencia: 'quinzenal' }, HOJE)).toBeNull()
    expect(validarEncaixe({ ...fixo, frequencia: 'mensal' }, HOJE)).toMatch(/semana do mês/)
    expect(validarEncaixe({ ...fixo, frequencia: 'mensal', semanaDoMes: -1 }, HOJE)).toBeNull()
  })
  it('fixo: posição inválida', () => {
    expect(validarEncaixe({ ...fixo, posicao: 0 }, HOJE)).toMatch(/posição/)
    expect(validarEncaixe({ ...fixo, posicao: 2 }, HOJE)).toBeNull()
  })
})

describe('espera do pedido', () => {
  it('conta os dias', () => {
    expect(diasEsperando('2026-11-27', HOJE)).toBe(6)
    expect(diasEsperando(HOJE, HOJE)).toBe(0)
    expect(diasEsperando('2026-12-10', HOJE)).toBe(0)
  })
  it('escreve em português', () => {
    expect(rotuloEspera(HOJE, HOJE)).toBe('anotado hoje')
    expect(rotuloEspera('2026-12-02', HOJE)).toBe('esperando há 1 dia')
    expect(rotuloEspera('2026-11-27', HOJE)).toBe('esperando há 6 dias')
  })
})

describe('proximoDiaDaSemana', () => {
  it('acha a próxima sexta a partir de quinta 03/12', () => {
    expect(proximoDiaDaSemana('2026-12-03', 5)).toBe('2026-12-04')
    expect(proximoDiaDaSemana('2026-12-03', 4)).toBe('2026-12-03')
    expect(proximoDiaDaSemana('2026-12-03', 1)).toBe('2026-12-07')
  })
})

describe('mensais sem dia fixo do mês que vem (Tata 23/12)', () => {
  it('separa o mês que vem do que falta agora, também na virada do ano', () => {
    expect(mensalDoMesQueVem({ vence: '2027-01-01' }, '2026-12-23')).toBe(true)
    expect(mensalDoMesQueVem({ vence: '2027-01-01' }, '2027-01-02')).toBe(false)
    expect(contarMensaisDoMes([{ vence: '2026-11-01' }, { vence: '2026-12-01' }, { vence: '2027-01-01' }], '2026-12-23')).toBe(2)
    expect(contarMensaisDoMes(null, '2026-12-23')).toBe(0)
  })
  it('o encaixe abre no primeiro dia de trabalho provável do mês', () => {
    expect(primeiroDiaParaPlanejar('2027-01-01')).toBe('2027-01-02')
    expect(primeiroDiaParaPlanejar('2027-08-01')).toBe('2027-08-02')
    expect(primeiroDiaParaPlanejar('2027-02-01')).toBe('2027-02-01')
  })
})

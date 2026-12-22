import { describe, expect, it } from 'vitest'
import { caiNaRegra, nomeFrequencia, opcaoDaPosicao, proximasDatas, regraPelaData, segundaDaSemana, textoRegra } from './frequencia'
import { semanaCiclo } from './planejamento'

describe('U102 frequência a cada N semanas', () => {
  it('segunda da semana e as próximas datas', () => {
    expect(segundaDaSemana('2026-12-24')).toBe('2026-12-21')
    expect(proximasDatas(regraPelaData(2, '2026-12-22'), '2026-12-22', 5)).toEqual(['2026-12-22', '2027-01-05', '2027-01-19', '2027-02-02', '2027-02-16'])
    expect(proximasDatas(regraPelaData(3, '2026-12-22'), '2026-12-22', 3)).toEqual(['2026-12-22', '2027-01-12', '2027-02-02'])
    expect(textoRegra(2, 2)).toBe('Terça, de 2 em 2 semanas')
  })
  it('quinzenal convertida (base numa semana A) = semanas A e C, como o banco', () => {
    const r = { frequencia: 'quinzenal' as const, intervalo_semanas: 2, data_base: '2026-12-07', dia_semana: 2, semana_do_mes: null }
    for (let i = 0; i < 40; i++) {
      const d = new Date(Date.UTC(2026, 11, 1 + i * 7)).toISOString().slice(0, 10)
      const terca = proximasDatas({ ...r, frequencia: 'semanal', intervalo_semanas: 1 }, d, 1)[0]
      expect(caiNaRegra(r, terca)).toBe(['A', 'C'].includes(semanaCiclo(terca)))
    }
  })
  it('nomes sem letras e opção da lista', () => {
    expect(nomeFrequencia({ frequencia: 'semanas', intervalo_semanas: 4, semana_do_mes: null })).toBe('A cada 4 semanas')
    expect(nomeFrequencia({ frequencia: 'quinzenal', intervalo_semanas: 2, semana_do_mes: null })).toBe('Quinzenal')
    expect(opcaoDaPosicao({ frequencia: 'semanas', intervalo_semanas: 3, semana_do_mes: null })).toBe('semanas3')
    expect(caiNaRegra({ frequencia: 'mensal', semana_do_mes: 2, dia_semana: 2 }, '2026-12-08')).toBe(true)
  })
})

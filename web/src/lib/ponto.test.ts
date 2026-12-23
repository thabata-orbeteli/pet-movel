import { describe, expect, it } from 'vitest'
import { formatarDuracao, juntarPendentes, minutosTrabalhados, proximaMarcacao, type PontoDia } from './ponto'

const t = (hhmm: string) => `2026-12-01T${hhmm}:00-03:00`
const ms = (hhmm: string) => new Date(t(hhmm)).getTime()
const vazio: PontoDia = { entrada: null, saida_almoco: null, volta_almoco: null, saida: null }

describe('ponto na van', () => {
  it('trabalhado hoje até agora, menos o almoço marcado', () => {
    const p = { entrada: t('08:02'), saida_almoco: t('12:10'), volta_almoco: t('12:50'), saida: null }
    expect(minutosTrabalhados(p, ms('15:40'))).toEqual({ minutos: 418, almoco: 40, ateAgora: true })
    expect(formatarDuracao(418)).toBe('6h 58min')
  })

  it('dia encerrado sem almoço marcado desconta 30 min; até 19/12/2026, 1 hora (igual ao banco)', () => {
    const dia = (d: string) => minutosTrabalhados({ ...vazio, entrada: `${d}T08:00:00-03:00`, saida: `${d}T17:00:00-03:00` }, 0).minutos
    expect([dia('2026-12-19'), dia('2026-12-20')]).toEqual([480, 510])
    expect(minutosTrabalhados({ ...vazio, entrada: t('08:00'), saida: t('17:00') }, ms('18:00')).minutos).toBe(480)
  })

  it('meio expediente: sem almoço marcado não desconta; marcado pela metade desconta 30; marcado vale (Thábata 23/12)', () => {
    const h = (x: string) => `2026-12-24T${x}:00-03:00`
    const d = { ...vazio, entrada: h('08:00'), saida: h('13:00'), meio: true }
    expect(minutosTrabalhados(d, 0).minutos).toBe(300)
    expect(minutosTrabalhados({ ...d, meio: false }, 0).minutos).toBe(270)
    expect(minutosTrabalhados({ ...d, saida_almoco: h('12:00') }, 0).minutos).toBe(270)
    expect(minutosTrabalhados({ ...d, saida_almoco: h('12:00'), volta_almoco: h('12:10') }, 0).minutos).toBe(290)
  })

  it('no almoço: conta só até a saída para o almoço', () => {
    expect(minutosTrabalhados({ ...vazio, entrada: t('08:00'), saida_almoco: t('12:00') }, ms('12:30')).minutos).toBe(240)
  })

  it('o que está na fila aparece; hora do banco não é trocada; próxima marcação', () => {
    const p = juntarPendentes({ ...vazio, entrada: t('08:00') }, [
      { args: { p_prestador: 'b', p_tipo: 'entrada', p_hora_celular: t('09:00') } },
      { args: { p_prestador: 'b', p_tipo: 'saida_almoco', p_hora_celular: t('12:00') } },
      { args: { p_prestador: 'outro', p_tipo: 'saida', p_hora_celular: t('13:00') } },
    ], 'b')
    expect(p).toEqual({ entrada: t('08:00'), saida_almoco: t('12:00'), volta_almoco: null, saida: null })
    expect(proximaMarcacao(p)).toBe('volta_almoco')
    expect(proximaMarcacao(vazio)).toBe('entrada')
  })
})

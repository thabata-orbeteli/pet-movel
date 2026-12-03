import { describe, expect, it } from 'vitest'
import { agruparValores, resumirValores, type ValorItem } from './valores'

const v = (x: Partial<ValorItem>): ValorItem => ({
  atendimento_id: 'a', atendimento_item_id: 'i', valor: 50, gravado: false, ajustado: false, motivo: null, valor_original: null, ...x,
})

describe('resumirValores', () => {
  it('sem serviços não mostra nada', () => {
    expect(resumirValores([])).toBeNull()
    expect(resumirValores(undefined)).toBeNull()
  })
  it('antes de finalizar é "Previsto"', () => {
    expect(resumirValores([v({}), v({ valor: 20 })])).toMatchObject({ total: 70, gravado: false, texto: 'Previsto R$ 70,00' })
  })
  it('depois de finalizar mostra o gravado, conta sem preço e marca ajustado', () => {
    const r = resumirValores([v({ gravado: true, valor: 45, ajustado: true }), v({ gravado: true, valor: null })])
    expect(r).toEqual({ total: 45, semPreco: 1, gravado: true, ajustado: true, texto: 'R$ 45,00' })
  })
})

describe('agruparValores', () => {
  it('agrupa por atendimento', () => {
    const m = agruparValores([v({ atendimento_id: 'a' }), v({ atendimento_id: 'b' }), v({ atendimento_id: 'a' })])
    expect(m.get('a')).toHaveLength(2)
    expect(m.get('b')).toHaveLength(1)
  })
})

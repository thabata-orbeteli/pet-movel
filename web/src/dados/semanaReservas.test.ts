import { describe, expect, it } from 'vitest'
import { linhaExtrato } from '../test/semana'
import { juntarReservas } from './semana'

const cadastro = [
  { id: 'a', nome: 'Angélica', funcao: 'banhista' as const, forma_pagamento: 'diaria' as const },
  { id: 'j', nome: 'José Bispo', funcao: 'tosador' as const, forma_pagamento: 'hora' as const },
]
const uso = { prestador_id: 'j', data: '2026-12-02', valor: 500 }

describe('reserva de férias usada na semana', () => {
  it('entra na linha da pessoa, sem mudar o total do banco', () => {
    const r = juntarReservas([linhaExtrato({ prestador_id: 'a' }), linhaExtrato({ prestador_id: 'j', total: 19.38 })], [uso], cadastro)
    expect(r.map((p) => p.reservas)).toEqual([[], [{ data: '2026-12-02', valor: 500 }]])
    expect(r[1].total).toBe(19.38)
    expect(r[1].so_reserva).toBeUndefined()
  })

  it('de férias a semana toda: aparece mesmo sem ter trabalhado', () => {
    const r = juntarReservas([linhaExtrato({ prestador_id: 'a' })], [uso], cadastro)
    expect(r).toHaveLength(2)
    expect(r[1]).toMatchObject({ nome: 'José Bispo', total: 0, so_reserva: true, reservas: [{ data: '2026-12-02', valor: 500 }] })
  })
})

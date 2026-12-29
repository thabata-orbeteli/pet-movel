import { describe, expect, it } from 'vitest'
import type { Local, VanNoDia } from './capacidade'
import { melhoresDias, posicaoNaRota, vansDaQuinzena } from './mudarQuinzena'

const local = (condominioId: string | null, bairro = condominioId): Local => ({ condominioId, bairro, complexo: null, cep: null })
const van = (data: string, vanId: string, carga: number, locais: Local[]): VanNoDia => ({ data, vanId, vanNome: `Van ${vanId}`, carga, locais, limite: null })
const eu = local('acacias')

describe('mudar a quinzena pela rota', () => {
  const opcoes = [
    van('2027-01-06', '1', 1, [local('lago')]),
    ...['2027-01-12', '2027-01-26', '2027-02-09'].flatMap((d) => [van(d, '1', 0, []), van(d, '2', 4, [local('acacias')])]),
  ]
  it('sugere só o dia em que a van já passa perto, com a van dela', () => {
    const l = melhoresDias(opcoes, eu, 1, 10, ['2027-01-06', '2027-01-12'])
    expect(l.map((o) => [o.data, o.vanId, o.perto])).toEqual([['2027-01-12', '2', 3]])
  })
  it('van cheia no dia perde para a que tem vaga', () => {
    const cheia = opcoes.map((o) => (o.vanId === '2' ? { ...o, carga: 10 } : o))
    expect(vansDaQuinzena(cheia, eu, 1, 10, '2027-01-12')[0].vanId).toBe('1')
  })
  it('entra logo depois do vizinho mais próximo; sem vizinho, no fim', () => {
    expect(posicaoNaRota([local('lago'), local('acacias'), local('acacias'), local('lago')], eu)).toBe(4)
    expect(posicaoNaRota([local('lago')], eu)).toBe(2)
    expect(posicaoNaRota([], eu)).toBe(1)
  })
})

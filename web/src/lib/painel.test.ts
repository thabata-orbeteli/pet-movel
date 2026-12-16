import { describe, expect, it } from 'vitest'
import type { Painel } from '../dados/painel'
import { destaques, resumoContas, variacaoPct } from './painel'

const conta = (vencimento: string, valor: number) => ({ id: vencimento + valor, vencimento, valor, descricao: null, categoria_id: null, fornecedor_id: null, conta_fixa_id: null, nf: null, mes: '2026-12-01' })

describe('Painel do negócio: contas', () => {
  it('separa vencidas e as dos próximos 7 dias', () => {
    const r = resumoContas([conta('2026-12-10', 100), conta('2026-12-16', 50), conta('2026-12-23', 20), conta('2026-12-24', 5)], '2026-12-16')
    expect(r).toEqual({ vencidas: 1, valorVencidas: 100, semana: 2, valorSemana: 70 })
  })
  it('variação sem mês anterior é nula', () => {
    expect(variacaoPct(10, 0)).toBeNull()
    expect(variacaoPct(150, 100)).toBe(50)
  })
})

describe('Painel do negócio: destaques', () => {
  const base: Painel = { mes: '2026-12-01', painel: null, relatorios: null, meta: null, previsao: null, contas: null, erros: [] }
  it('sem dados, nenhuma frase', () => expect(destaques(base, '2026-12-16')).toEqual([]))
  it('conta vencida vem primeiro; bairro ignora "Sem bairro"; dia mais cheio pelos pets', () => {
    const f = destaques({
      ...base,
      contas: [conta('2026-12-01', 80)],
      painel: {
        mes: '2026-12-01',
        hoje: { data: '2026-12-16', agendados: 0, em_andamento: 0, finalizados: 0, cancelados: 0, vans: [] },
        regioes: [{ bairro: 'Sem bairro', atendimentos: 9, pets: 9 }, { bairro: 'Jardim', atendimentos: 4, pets: 6 }],
        semana: [{ dia_semana: 1, atendimentos: 3, pets: 3 }, { dia_semana: 2, atendimentos: 2, pets: 7 }],
      },
    }, '2026-12-16')
    expect(f[0]).toMatch(/^1 conta vencida/)
    expect(f).toContain('Bairro mais atendido: Jardim (4 atendimentos).')
    expect(f).toContain('Dia mais cheio: terça (7 pets no mês).')
  })
})

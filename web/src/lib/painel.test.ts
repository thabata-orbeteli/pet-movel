import { describe, expect, it } from 'vitest'
import type { Painel } from '../dados/painel'
import { destaques, resumoContas, variacaoPct, dataCurta, textoDiaPassado, larguraBarra } from './painel'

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
  const base: Painel = { mes: '2026-12-01', painel: null, relatorios: null, meta: null, previsao: null, contas: null, pendencias: null, avisos: null, erros: [] }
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

describe('Painel do negócio: pendências', () => {
  it('dia que passou: sem finalizar e sem preço', () => {
    expect(textoDiaPassado({ sem_finalizar: 2, sem_preco: 1 })).toBe('2 sem finalizar · 1 serviço sem preço')
    expect(textoDiaPassado({ sem_finalizar: 0, sem_preco: 3 })).toBe('3 serviços sem preço')
    expect(dataCurta('2026-12-08')).toBe('08/12')
  })
})

describe('larguraBarra', () => {
  it('progresso da van usa o total dela, não o maior da lista', () => {
    expect(larguraBarra(4, 4, 5)).toBe(80)
    expect(larguraBarra(0, 4, 6)).toBe(0)
    expect(larguraBarra(5, 5, 5)).toBe(100)
    expect(larguraBarra(0, 1, 0)).toBe(0)
  })
  it('ranking continua proporcional ao maior, com mínimo visível', () => {
    expect(larguraBarra(50, 100)).toBe(50)
    expect(larguraBarra(1, 100)).toBe(4)
  })
})

describe('U113 Pago do Painel', () => {
  it('é o mesmo "Total de saídas" de Despesas do mês', async () => {
    const { pagoNoMes } = await import('./painel')
    const { agruparSaidas, numerosSaidas } = await import('./resumoDespesas')
    const linhas = [
      { grupo: 'Impostos', categoria: 'DAS', valor: 410.1, anterior: 380 },
      { grupo: 'Contas e boletos', categoria: 'Aluguel', valor: 1500, anterior: 1500 },
      { grupo: 'Prestadores', categoria: 'Tosa', valor: 2200.45, anterior: 2000 },
    ]
    const r = { mes: '2026-12-01', anterior: '2026-11-01', retirada: null, retirada_anterior: null, linhas }
    expect(pagoNoMes(r)).toEqual({ valor: numerosSaidas(agruparSaidas(linhas))[0].valor, anterior: 3880 })
    expect(pagoNoMes(r)?.valor).toBe(4110.55)
    expect(pagoNoMes(null)).toBeNull()
  })
})

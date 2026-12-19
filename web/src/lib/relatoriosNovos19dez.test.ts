import { describe, expect, it } from 'vitest'
import { abasFeito, horasMin, normalizarFeito, totalFeito, type FeitoNoMes } from './feitoNoMes'
import { agruparPorMes } from './relatorioCliente'
import { classificarPorDia, ordenarPrestadores, textoPorDia } from './relatorios'
import type { AtendimentoCliente } from '../dados/valores'
import type { LinhaPrestador } from '../dados/relatorios'

describe('Quanto cada prestador fez (Thábata 19/12)', () => {
  const bruto = {
    mes: '2026-12-01', de: '2026-12-01', ate: '2026-12-31',
    pessoas: [{
      prestador_id: 'p1', nome: 'Ana', funcao: 'banhista', diarias: 2, previstas: 1, valor_diarias: '300.00', minutos: 0, valor_horas: 0,
      comissoes: '7', qtd_g: 1, valor_g: 10, extra: 30, vales: 50, total: '347',
      semanas: [{ semana: '2026-11-30', de: '2026-12-01', ate: '2026-12-05', diarias: 2, previstas: 1, valor_diarias: 300, minutos: 0,
        valor_horas: 0, comissoes: 7, qtd_g: 1, valor_g: 10, extra: 30, vales: 50, total: 347, motivo_extra: 'Diária de 30/11' }],
    }],
  } as unknown as FeitoNoMes
  it('números do banco viram número e o total soma as pessoas', () => {
    const f = normalizarFeito(bruto)
    expect(f.pessoas[0].valor_diarias).toBe(300)
    expect(totalFeito(f.pessoas).total).toBe(347)
  })
  it('planilha com uma aba por prestador e outra por semana', () => {
    const abas = abasFeito(normalizarFeito(bruto))
    expect(abas.map((a) => a.nome)).toEqual(['Por prestador', 'Por semana'])
    expect(abas[1].linhas[0][1]).toBe('01/12 a 05/12')
    expect(abas[0].linhas.at(-1)?.[0]).toBe('Total')
  })
  it('horas', () => {
    expect(horasMin(450)).toBe('7h30')
    expect(horasMin(0)).toBe('—')
  })
})

describe('Atendimentos por cliente (Thábata 19/12)', () => {
  const at = (id: string, data: string, situacao: AtendimentoCliente['situacao']): AtendimentoCliente =>
    ({ id, data, situacao, van: { nome: 'Van 1' }, cliente: { id: 'c' }, itens: [] })
  const v = (atendimento_id: string, valor: number, gravado = true) =>
    [{ atendimento_id, atendimento_item_id: `${atendimento_id}i`, valor, gravado, ajustado: false, motivo: null, valor_original: null }]
  it('separa por mês, do mais recente, e cancelado não soma', () => {
    const meses = agruparPorMes(
      [at('1', '2026-11-10', 'finalizado'), at('2', '2026-12-03', 'finalizado'), at('3', '2026-12-08', 'cancelado'), at('4', '2026-12-20', 'agendado')],
      new Map([['1', v('1', 80)], ['2', v('2', 90)], ['4', v('4', 95, false)]]),
    )
    expect(meses.map((m) => m.mes)).toEqual(['2026-12', '2026-11'])
    expect(meses[0].atendimentos).toBe(2)
    expect(meses[0].finalizados).toBe(1)
    expect(meses[0].total).toBe(185)
    expect(meses[0].linhas.find((l) => l.id === '3')?.valor).toBeNull()
    expect(meses[0].linhas.find((l) => l.id === '4')?.previsto).toBe(true)
  })
})

describe('Classificação por pets por dia (Thábata 19/12)', () => {
  const p = (nome: string, dias: number, pets_por_dia: number | null) => ({ nome, dias, pets_por_dia }) as LinhaPrestador
  const linhas = [p('Ana', 2, 9), p('Bia', 5, 6), p('Caio', 4, 7)]
  it('maior pets por dia primeiro; poucos dias no fim', () => {
    expect(classificarPorDia(linhas).map((l) => l.nome)).toEqual(['Caio', 'Bia', 'Ana'])
    expect(ordenarPrestadores(linhas, 'pets_por_dia', false).map((l) => l.nome)).toEqual(['Caio', 'Bia', 'Ana'])
    expect(ordenarPrestadores(linhas, 'pets_por_dia', true).map((l) => l.nome)).toEqual(['Bia', 'Caio', 'Ana'])
  })
  it('texto com os dias', () => {
    expect(textoPorDia(p('Bia', 5, 6))).toBe('6,0 por dia em 5 dias')
    expect(textoPorDia(p('Ana', 2, 9))).toBe('9,0 por dia em 2 dias · poucos dias')
  })
})

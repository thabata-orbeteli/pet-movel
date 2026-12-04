import { describe, expect, it } from 'vitest'
import { filaExtratos, textoExtrato } from './extrato'
import type { LinhaSemana } from './semana'
import { linhaExtrato } from '../test/semana'

const dia = (data: string, p: Partial<LinhaSemana['dias'][number]>) => ({
  data, diaria: 0, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 0, vales: 0, sem_valor: false,
  van_avisou_diferenca: false, ...p,
})

describe('texto do extrato (T61)', () => {
  it('diarista com comissão, extra, correção de semana paga e vale', () => {
    const l = linhaExtrato({
      nome: 'Angélica Souza', diarias: 2, valor_diarias: 300, comissoes: 40, extra: 20, motivo_extra: 'ficou até mais tarde',
      vales: 50, ajuste_auto: 10, ajuste_semanas: [{ semana: '2026-11-23', valor: 10 }], total: 320,
      dias: [dia('2026-11-30', { diaria: 150, comissoes: 40 }), dia('2026-12-01', { diaria: 150, vales: 50 })],
    })
    expect(textoExtrato(l, '2026-11-29', '2026-12-05')).toBe([
      'Olá, Angélica! Extrato da semana de 29/11 a 05/12:',
      'Diárias: 2 = R$ 300,00\nComissões: R$ 40,00\nExtra: R$ 20,00 (ficou até mais tarde)\nCorreção da semana de 22/11: + R$ 10,00\nVales: − R$ 50,00',
      'Dia a dia:\nseg 30/11: diária R$ 150,00 · comissões R$ 40,00\nter 01/12: diária R$ 150,00 · vale − R$ 50,00',
      'Total: R$ 320,00',
      'STUDIO PET MÓVEL - Carlos',
    ].join('\n\n'))
  })

  it('por hora, com dia em conferência, pago e ajuste negativo', () => {
    const l = linhaExtrato({
      nome: 'José Bispo', funcao: 'tosador', forma_pagamento: 'hora', minutos: 480, valor_horas: 155.04,
      ajuste: -5, motivo_ajuste: 'acerto', total: 150.04, congelado: true, pago_em: '2026-12-05T18:00:00Z',
      dias: [dia('2026-11-30', { minutos: 480, valor_horas: 155.04 }), dia('2026-12-01', { ponto_pendente: true })],
    })
    const t = textoExtrato(l, '2026-11-29', '2026-12-05')
    expect(t).toContain('Horas: 8h 00min = R$ 155,04\nAjuste: − R$ 5,00 (acerto)')
    expect(t).toContain('seg 30/11: 8h 00min R$ 155,04\nter 01/12: ponto em conferência')
    expect(t).toContain('Total: R$ 150,04 (pago)')
    expect(t).not.toContain('Diárias')
    expect(t).not.toContain('Vales')
  })

  it('semana negativa paga com R$ 0 e o saldo descontado na seguinte', () => {
    const neg = textoExtrato(linhaExtrato({
      nome: 'Angélica', total: 0, saldo_seguinte: -100, congelado: true, pago_em: '2026-12-05T18:00:00Z',
    }), '2026-11-29', '2026-12-05')
    expect(neg).toContain('Total: R$ 0,00 (pago)\n\nFicou − R$ 100,00 (vales maiores que o ganho): desconto na próxima semana.')
    const seg = textoExtrato(linhaExtrato({
      nome: 'Angélica', total: 50, ajuste_auto: -100,
      ajuste_semanas: [{ semana: '2026-11-30', valor: -100, saldo: -100 }, { semana: '2026-11-23', valor: 5 }],
    }), '2026-12-06', '2026-12-12')
    expect(seg).toContain('Saldo da semana de 29/11: − R$ 100,00\nCorreção da semana de 22/11: + R$ 5,00')
  })

  it('G do mês na semana do último sábado (R65)', () => {
    const t = textoExtrato(linhaExtrato({
      nome: 'Angélica', comissoes: 5, comissoes_g: 20, g: { mes: '2026-12-01', quantidade: 2, valor: 20 }, total: 25,
      dias: [dia('2026-12-21', { comissoes: 5 }), dia('2026-12-26', { comissoes_g: 20, qtd_g: 2 })],
    }), '2026-12-20', '2026-12-26')
    expect(t).toContain('Comissões: R$ 5,00\nG de dezembro: 2 × R$ 10,00 = R$ 20,00')
    expect(t).toContain('sáb 26/12: G do mês R$ 20,00')
  })

  it('sem nada na semana: sem linhas vazias', () => {
    const t = textoExtrato(linhaExtrato({ nome: 'Rubens' }), '2026-11-29', '2026-12-05')
    expect(t).toBe('Olá, Rubens! Extrato da semana de 29/11 a 05/12:\n\nTotal: R$ 0,00\n\nSTUDIO PET MÓVEL - Carlos')
  })
})

describe('fila de extratos (T61)', () => {
  it('sem WhatsApp vai para pendências', () => {
    const a = linhaExtrato({ prestador_id: 'a', nome: 'Angélica' })
    const b = linhaExtrato({ prestador_id: 'b', nome: 'Bernardo' })
    const c = linhaExtrato({ prestador_id: 'c', nome: 'Carla' })
    const { fila, pendencias } = filaExtratos([a, b, c], { a: '5511999990000', b: null, c: '' })
    expect(fila.map((l) => [l.nome, l.whatsapp])).toEqual([['Angélica', '5511999990000']])
    expect(pendencias).toEqual([
      { prestador_id: 'b', nome: 'Bernardo', motivo: 'sem WhatsApp no cadastro' },
      { prestador_id: 'c', nome: 'Carla', motivo: 'sem WhatsApp no cadastro' },
    ])
  })
})

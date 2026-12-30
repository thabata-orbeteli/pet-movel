import { describe, expect, it } from 'vitest'
import { filaExtratos, textoExtrato } from './extrato'
import type { LinhaSemana } from './semana'
import { linhaExtrato } from '../test/semana'

const dia = (data: string, p: Partial<LinhaSemana['dias'][number]>) => ({
  data, diaria: 0, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 0, vales: 0, sem_valor: false,
  van_avisou_diferenca: false, ...p,
})

describe('texto do extrato (R66)', () => {
  it('vale passado da semana anterior sai com o dia dele, separado do vale da segunda (Thábata 29/12)', () => {
    const t = textoExtrato(linhaExtrato({
      vales: 200, total: 100, vales_anteriores: [{ data: '2026-11-27', valor: 150 }],
      dias: [dia('2026-11-30', { diaria: 300, vales: 200 })],
    }), '2026-11-29', '2026-12-05')
    expect(t).toContain('Vales:\n27/11 (semana anterior): − R$ 150,00\n30/11: − R$ 50,00')
  })

  it('vale desta semana que desconta na próxima aparece, sem mudar o total (Tata 30/12)', () => {
    const t = textoExtrato(linhaExtrato({
      valor_diarias: 300, total: 300, vales_adiados: [{ data: '2026-12-30', valor: 150 }],
      dias: [dia('2026-12-28', { diaria: 150 }), dia('2026-12-30', { diaria: 150 })],
    }), '2026-12-27', '2027-01-02')
    expect(t).toContain('Vale de 30/12: R$ 150,00 (desconta na próxima semana)')
    expect(t).toContain('Total: R$ 300,00')
  })

  it('exemplo da Angélica: diárias com os dias, comissões, acerto, extra e vales um por dia', () => {
    const l = linhaExtrato({
      nome: 'Angélica Souza', diarias: 3, valor_diarias: 450, comissoes: 40, extra: 20, motivo_extra: 'ficou até mais tarde',
      vales: 80, ajuste_auto: 10, ajuste_semanas: [{ semana: '2026-11-23', valor: 10 }], total: 440,
      dias: [dia('2026-11-30', { diaria: 150, comissoes: 40 }), dia('2026-12-01', { diaria: 150, vales: 50 }),
        dia('2026-12-02', { vales: 30 }), dia('2026-12-03', { diaria: 150 })],
    })
    expect(textoExtrato(l, '2026-11-29', '2026-12-05')).toBe([
      'Olá, Angélica!\n*Pagamento da prestação de serviço* · semana de 30/11 a 05/12',
      [
        'Diárias: 30/11, 01/12, 03/12 = 3 × R$ 150,00 = R$ 450,00',
        'Comissões: R$ 40,00',
        'Acerto da semana de 22/11: + R$ 10,00',
        'Extra: R$ 20,00 (ficou até mais tarde)',
        'Vales:',
        '01/12: − R$ 50,00',
        '02/12: − R$ 30,00',
      ].join('\n'),
      'Total: R$ 440,00',
      '*Studio Pet Móvel*',
    ].join('\n\n'))
  })

  it('vários extras: um por linha, com o motivo de cada um', () => {
    const t = textoExtrato(linhaExtrato({
      nome: 'Angélica', extra: 170, motivo_extra: 'Diária de 30/11; Frete', total: 170,
      extras: [{ id: 'e1', valor: 150, motivo: 'Diária de 30/11' }, { id: 'e2', valor: 20, motivo: 'Frete' }],
    }), '2026-11-29', '2026-12-05')
    expect(t).toContain('Extra: R$ 150,00 (Diária de 30/11)\nExtra: R$ 20,00 (Frete)')
  })

  it('reserva de férias usada na semana: linha própria e somada no total', () => {
    const l = linhaExtrato({ nome: 'José Bispo', minutos: 60, valor_horas: 19.38, total: 19.38, reservas: [{ data: '2026-12-02', valor: 500 }] })
    const t = textoExtrato(l, '2026-11-29', '2026-12-05')
    expect(t).toContain('Reserva de férias usada em 02/12: R$ 500,00')
    expect(t).toContain('Total: R$ 519,38')
    expect(textoExtrato({ ...l, reservas: [] }, '2026-11-29', '2026-12-05')).not.toContain('Reserva')
  })

  it('G numa linha própria, sem o bloco dia a dia', () => {
    const t = textoExtrato(linhaExtrato({
      nome: 'Angélica', comissoes: 5, comissoes_g: 20, g: { mes: '2026-12-01', quantidade: 2, valor: 20 }, total: 25,
      dias: [dia('2026-12-21', { comissoes: 5 }), dia('2026-12-26', { comissoes_g: 20, qtd_g: 2 })],
    }), '2026-12-20', '2026-12-26')
    expect(t).toContain('Comissões: R$ 5,00\nG: 2 × R$ 10,00 = R$ 20,00')
    expect(t).not.toContain('Dia a dia')
    expect(t).not.toContain('sáb')
  })

  it('diárias de valores diferentes: só os dias e o total', () => {
    const t = textoExtrato(linhaExtrato({
      nome: 'Larissa', diarias: 2, valor_diarias: 290, total: 290,
      dias: [dia('2026-11-30', { diaria: 140 }), dia('2026-12-01', { diaria: 150 })],
    }), '2026-11-29', '2026-12-05')
    expect(t).toContain('Diárias: 30/11, 01/12 = R$ 290,00')
  })

  it('por hora (provisório até a planilha do José Bispo): horas e ajuste manual', () => {
    const t = textoExtrato(linhaExtrato({
      nome: 'José Bispo', funcao: 'tosador', forma_pagamento: 'hora', minutos: 480, valor_horas: 155.04,
      ajuste: -5, motivo_ajuste: 'acerto', total: 150.04, congelado: true, pago_em: '2026-12-05T18:00:00Z',
      dias: [dia('2026-11-30', { minutos: 480, valor_horas: 155.04 }), dia('2026-12-01', { ponto_pendente: true })],
    }), '2026-11-29', '2026-12-05')
    expect(t).toContain('Horas: 8h 00min = R$ 155,04\nAjuste: − R$ 5,00 (acerto)')
    expect(t).toContain('Total: R$ 150,04')
    expect(t).not.toContain('Diárias')
    expect(t).not.toContain('Vales')
  })

  it('semana negativa paga com R$ 0 e o saldo descontado na seguinte', () => {
    const neg = textoExtrato(linhaExtrato({
      nome: 'Angélica', total: 0, saldo_seguinte: -100, congelado: true, pago_em: '2026-12-05T18:00:00Z',
    }), '2026-11-29', '2026-12-05')
    expect(neg).toContain('Total: R$ 0,00\n\nFicou − R$ 100,00 (descontos maiores que o ganho): desconto na próxima semana.')
    const seg = textoExtrato(linhaExtrato({
      nome: 'Angélica', total: 50, ajuste_auto: -100,
      ajuste_semanas: [{ semana: '2026-11-30', valor: -100, saldo: -100 }, { semana: '2026-11-23', valor: 5 }],
    }), '2026-12-06', '2026-12-12')
    expect(seg).toContain('Saldo da semana de 29/11: − R$ 100,00\nAcerto da semana de 22/11: + R$ 5,00')
  })

  it('domingo só entra nas datas quando houve trabalho nele, como na imagem (U125)', () => {
    const domingo = linhaExtrato({ nome: 'Rubens', dias: [dia('2026-11-29', { diaria: 150 })] })
    expect(textoExtrato(domingo, '2026-11-29', '2026-12-05')).toContain('semana de 29/11 a 05/12')
    const soVale = linhaExtrato({ nome: 'Rubens', dias: [dia('2026-11-29', { vales: 50 })] })
    expect(textoExtrato(soVale, '2026-11-29', '2026-12-05')).toContain('semana de 30/11 a 05/12')
  })

  it('sem nada na semana: sem linhas vazias', () => {
    const t = textoExtrato(linhaExtrato({ nome: 'Rubens' }), '2026-11-29', '2026-12-05')
    expect(t).toBe('Olá, Rubens!\n*Pagamento da prestação de serviço* · semana de 30/11 a 05/12\n\nTotal: R$ 0,00\n\n*Studio Pet Móvel*')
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

  it('correção que se anula (diária a mais e vale do mesmo valor) não aparece no texto (S03)', () => {
    const t = textoExtrato(linhaExtrato({
      nome: 'Angélica', diarias: 1, valor_diarias: 150, total: 150,
      ajuste_semanas: [{ semana: '2026-11-23', valor: 0, ganho: 100 }],
      dias: [dia('2026-11-30', { diaria: 150 })],
    }), '2026-11-29', '2026-12-05')
    expect(t).not.toContain('Acerto')
  })
})

import { describe, expect, it } from 'vitest'
import { desenharExtrato, horaBrasilia, montarModeloExtrato, nomeArquivoExtrato, type ComissaoExtrato, type Pincel } from './extratoImagem'
import type { LinhaSemana } from './semana'
import { linhaExtrato } from '../test/semana'

const dia = (data: string, p: Partial<LinhaSemana['dias'][number]>) => ({
  data, diaria: 0, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 0, vales: 0, sem_valor: false,
  van_avisou_diferenca: false, ...p,
})
// R$ 19,38 por hora pela semana, como no banco (D-119): o dia é a diferença dos acumulados
const acumulado = (min: number) => Math.round((min * 1938) / 60)
const iso = (data: string, hhmm: string) => new Date(`${data}T${hhmm}:00-03:00`).toISOString()

/** Exemplo da planilha da Thábata (aba NOVEMBRO e NOVEMBRO - TOSAS): José Bispo, semana de 02/11 a 07/11/2026. */
function exemploBispo() {
  const ponto = [
    ['2026-11-02', '08:00', '16:45', 465], ['2026-11-03', '08:00', '17:15', 495], ['2026-11-04', '08:00', '16:25', 445],
    ['2026-11-05', '09:45', '17:05', 380], ['2026-11-06', '08:00', '17:15', 495], ['2026-11-07', '08:00', '15:00', 360],
  ] as const
  const tosas: Record<string, number> = { '2026-11-02': 1, '2026-11-03': 4, '2026-11-04': 4, '2026-11-05': 2, '2026-11-06': 4, '2026-11-07': 5 }
  const trimming = ['2026-11-02', '2026-11-05']
  const vales: Record<string, number> = { '2026-11-02': 100, '2026-11-03': 50, '2026-11-04': 250, '2026-11-06': 50, '2026-11-07': 110 }
  const comissoes: ComissaoExtrato[] = []
  for (const [d, n] of Object.entries(tosas)) for (let i = 0; i < n; i++) comissoes.push({ prestador_id: 'bispo', data: d, tipo: 'Tosa', valor: 25, pendente: false, g: false })
  for (const d of trimming) comissoes.push({ prestador_id: 'bispo', data: d, tipo: 'Trimming/Stripping', valor: 30, pendente: false, g: false })
  // de outra pessoa, pendente, G e sem comissão (0): ficam fora
  comissoes.push({ prestador_id: 'outra', data: '2026-11-02', tipo: 'Tosa', valor: 25, pendente: false, g: false })
  comissoes.push({ prestador_id: null, data: '2026-11-03', tipo: 'Tosa', valor: 25, pendente: true, g: false })
  comissoes.push({ prestador_id: 'bispo', data: '2026-11-03', tipo: 'G', valor: 10, pendente: false, g: true })
  comissoes.push({ prestador_id: 'bispo', data: '2026-11-04', tipo: 'Hidratação', valor: 0, pendente: false, g: false })

  let antes = 0
  const dias = ponto.map(([d, , , min]) => {
    const com = (tosas[d] ?? 0) * 25 + (trimming.includes(d) ? 30 : 0)
    const valor = (acumulado(antes + min) - acumulado(antes)) / 100
    antes += min
    return dia(d, { minutos: min, valor_horas: valor, comissoes: com, vales: vales[d] ?? 0 })
  })
  const valorHoras = dias.reduce((s, d) => s + Math.round(d.valor_horas * 100), 0) / 100
  const l = linhaExtrato({
    prestador_id: 'bispo', nome: 'José Bispo', funcao: 'tosador', forma_pagamento: 'hora', minutos: 2640,
    valor_horas: valorHoras, comissoes: 560, vales: 560, total: valorHoras, dias,
  })
  return { l, comissoes, ponto: ponto.map(([d, e, s]) => ({ data: d, entrada: iso(d, e), saida: iso(d, s) })) }
}

describe('extrato em imagem de quem recebe por hora (R69)', () => {
  it('exemplo do José Bispo de 02/11 a 07/11: horas, tosas, vales e a receber', () => {
    const { l, comissoes, ponto } = exemploBispo()
    const m = montarModeloExtrato(l, comissoes, ponto, '2026-11-01', '2026-11-07')
    expect(m.nome).toBe('José Bispo')
    expect(m.periodo).toBe('Semana de 02/11 a 07/11/2026')
    expect(m.horas?.linhas).toEqual([
      { dia: 'Seg 02/11', entrada: '08:00', saida: '16:45', horas: '7h45' },
      { dia: 'Ter 03/11', entrada: '08:00', saida: '17:15', horas: '8h15' },
      { dia: 'Qua 04/11', entrada: '08:00', saida: '16:25', horas: '7h25' },
      { dia: 'Qui 05/11', entrada: '09:45', saida: '17:05', horas: '6h20' },
      { dia: 'Sex 06/11', entrada: '08:00', saida: '17:15', horas: '8h15' },
      { dia: 'Sáb 07/11', entrada: '08:00', saida: '15:00', horas: '6h00' },
    ])
    expect(m.horas?.total).toBe('Total · 44h00 × R$ 19,38')
    // pela semana, como a planilha (D-119): 44h × R$ 19,38 = R$ 852,72
    expect(m.horas?.valor).toBe(852.72)
    expect(m.horas?.nota).toBe('Horas já sem o almoço.')

    expect(m.comissoes?.tipos).toEqual(['Tosa', 'Trimming'])
    expect(m.comissoes?.linhas.map((x) => [x.dia, ...x.qtd, x.valor])).toEqual([
      ['Seg 02/11', 1, 1, 55], ['Ter 03/11', 4, null, 100], ['Qua 04/11', 4, null, 100],
      ['Qui 05/11', 2, 1, 80], ['Sex 06/11', 4, null, 100], ['Sáb 07/11', 5, null, 125],
    ])
    expect(m.comissoes?.totais).toEqual([20, 2])
    expect(m.comissoes?.valor).toBe(560)
    expect(m.comissoes?.nota).toBe('Tosa R$ 25,00 · Trimming/Stripping R$ 30,00')

    expect(m.vales?.linhas).toEqual([
      { rotulo: '02/11', valor: -100 }, { rotulo: '03/11', valor: -50 }, { rotulo: '04/11', valor: -250 },
      { rotulo: '06/11', valor: -50 }, { rotulo: '07/11', valor: -110 },
    ])
    expect(m.vales?.total).toBe(-560)
    expect(m.resumo).toEqual([{ rotulo: 'Semana', valor: 852.72 }, { rotulo: 'Comissões', valor: 560 }, { rotulo: 'Vales', valor: -560 }])
    expect(m.aReceber).toBe(852.72)
    expect(m.outros).toEqual([])
    expect(m.aviso).toBeNull()
  })

  it('um dia só (44h00 × R$ 19,38 = R$ 852,72)', () => {
    const l = linhaExtrato({
      nome: 'José Bispo', forma_pagamento: 'hora', minutos: 2640, valor_horas: 852.72, total: 852.72,
      dias: [dia('2026-11-02', { minutos: 2640, valor_horas: 852.72 })],
    })
    const m = montarModeloExtrato(l, [], [], '2026-11-01', '2026-11-07')
    expect(m.horas?.total).toBe('Total · 44h00 × R$ 19,38')
    expect(m.horas?.nota).toBe('Horas já sem o almoço.')
    expect(m.aReceber).toBe(852.72)
    expect(m.comissoes).toBeNull()
    expect(m.vales).toBeNull()
  })

  it('G, acerto, extra e comissões com o G no resumo; dia pendente marcado', () => {
    const l = linhaExtrato({
      prestador_id: 'bispo', nome: 'José Bispo', forma_pagamento: 'hora', minutos: 480, valor_horas: 155.04, comissoes: 25,
      comissoes_g: 90, g: { mes: '2026-11-01', quantidade: 9, valor: 90 }, ajuste_semanas: [{ semana: '2026-11-16', valor: -5 }],
      ajuste_auto: -5, extra: 20, motivo_extra: 'feriado', total: 285.04,
      dias: [dia('2026-11-23', { minutos: 480, valor_horas: 155.04, comissoes: 25 }), dia('2026-11-24', { ponto_pendente: true })],
    })
    const m = montarModeloExtrato(l, [{ prestador_id: 'bispo', data: '2026-11-23', tipo: 'Tosa', valor: 25, pendente: false, g: false }],
      [{ data: '2026-11-23', entrada: iso('2026-11-23', '08:00'), saida: iso('2026-11-23', '17:00') }, { data: '2026-11-24', entrada: iso('2026-11-24', '08:00'), saida: null }],
      '2026-11-22', '2026-11-28')
    expect(m.horas?.linhas[1]).toEqual({ dia: 'Ter 24/11', entrada: '08:00', saida: '–', horas: 'pendente' })
    expect(m.horas?.nota).toContain('Dia pendente')
    expect(m.outros).toEqual([
      { rotulo: 'G: 9 × R$ 10,00', valor: 90 },
      { rotulo: 'Acerto da semana de 15/11', valor: -5 },
      { rotulo: 'Extra (feriado)', valor: 20 },
    ])
    expect(m.resumo).toEqual([
      { rotulo: 'Semana', valor: 155.04 }, { rotulo: 'Comissões', valor: 115 },
      { rotulo: 'Acerto da semana de 15/11', valor: -5 }, { rotulo: 'Extra (feriado)', valor: 20 }, { rotulo: 'Vales', valor: 0 },
    ])
    expect(m.aReceber).toBe(285.04)
  })

  it('desde 30/11/2026: o G entra nas comissões, no dia em que foi feito, sem linha própria', () => {
    const l = linhaExtrato({
      prestador_id: 'ang', nome: 'Angélica', forma_pagamento: 'hora', comissoes: 25, comissoes_g: 20,
      g: { mes: '2026-12-01', quantidade: 2, valor: 20 }, total: 45,
      dias: [dia('2026-12-01', { comissoes: 25, comissoes_g: 10 }), dia('2026-12-03', { comissoes_g: 10 })],
    })
    const c = (data: string, tipo: string, valor: number, g = false): ComissaoExtrato =>
      ({ prestador_id: 'ang', data, tipo, valor, pendente: false, g })
    const m = montarModeloExtrato(l, [c('2026-12-01', 'Tosa', 25), c('2026-12-01', 'G', 10, true), c('2026-12-03', 'G', 10, true)],
      [], '2026-11-29', '2026-12-05')
    expect(m.comissoes?.linhas.map((x) => [x.dia, x.valor])).toEqual([['Ter 01/12', 35], ['Qui 03/12', 10]])
    expect(m.comissoes?.valor).toBe(45)
    expect(m.outros).toEqual([])
    expect(m.resumo).toContainEqual({ rotulo: 'Comissões', valor: 45 })
  })

  it('vale desta semana que desconta na próxima tem quadro próprio e soma no "A receber" (Tata 30/12)', () => {
    const m = montarModeloExtrato(linhaExtrato({ valor_diarias: 300, total: 300, vales_adiados: [{ data: '2026-12-30', valor: 150 }] }),
      [], [], '2026-12-27', '2027-01-02')
    expect(m.valesAdiados).toEqual([{ rotulo: 'Qua 30/12', valor: 150 }])
    expect(m.vales).toBeNull()
    expect(m.resumo).toEqual([{ rotulo: 'Semana', valor: 300 }, { rotulo: 'Comissões', valor: 0 }, { rotulo: 'Vale para a próxima semana', valor: 150 }])
    expect(m.aReceber).toBe(450)
    expect(desenharExtrato(m, null)).toBeGreaterThan(desenharExtrato({ ...m, valesAdiados: [] }, null))
  })

  it('domingo trabalhado entra no período; semana negativa avisa o desconto na próxima', () => {
    const l = linhaExtrato({
      nome: 'José Bispo', forma_pagamento: 'hora', minutos: 60, valor_horas: 19.38, vales: 100, total: 0, saldo_seguinte: -80.62,
      dias: [dia('2026-11-29', { minutos: 60, valor_horas: 19.38, vales: 100 })],
    })
    const m = montarModeloExtrato(l, [], [], '2026-11-29', '2026-12-05')
    expect(m.periodo).toBe('Semana de 29/11 a 05/12/2026')
    expect(m.aviso).toBe('Ficou − R$ 80,62 (descontos maiores que o ganho): desconto na próxima semana.')
    expect(m.aReceber).toBe(0)
  })

  it('o desenho escreve os textos do modelo, a receber no destaque, e mede a mesma altura que desenha', () => {
    const { l, comissoes, ponto } = exemploBispo()
    const m = montarModeloExtrato(l, comissoes, ponto, '2026-11-01', '2026-11-07')
    const textos: string[] = []
    const pincel: Pincel = {
      font: '', fillStyle: '', textAlign: 'left', textBaseline: 'alphabetic',
      fillText: (t) => { textos.push(t) }, fillRect: () => {},
    }
    const altura = desenharExtrato(m, pincel)
    expect(altura).toBe(desenharExtrato(m, null))
    expect(altura).toBeGreaterThan(1500)
    for (const t of ['PAGAMENTO DA PRESTAÇÃO DE SERVIÇO', 'José Bispo', 'Semana de 02/11 a 07/11/2026', 'HORAS', 'TOSAS',
      'VALES', 'Seg 02/11', '16:45', '7h45', 'Total · 44h00 × R$ 19,38', 'R$ 852,72', 'TRIMMING', 'R$ 55,00',
      '− R$ 250,00', '− R$ 560,00', 'Semana', 'Comissões', 'A RECEBER', 'STUDIO PET MÓVEL']) {
      expect(textos).toContain(t)
    }
    // sem valor por dia nas horas (Thábata 04/12)
    expect(textos).not.toContain('R$ 150,20')
    expect(textos).not.toContain('R$ 150,19')
  })

  it('reserva de férias usada: seção própria, linha no resumo e somada no "A receber"', () => {
    const { l, comissoes, ponto } = exemploBispo()
    const sem = montarModeloExtrato(l, comissoes, ponto, '2026-11-01', '2026-11-07')
    expect(sem.reserva).toBeNull()
    expect(sem.resumo.map((r) => r.rotulo)).not.toContain('Reserva de férias')
    const m = montarModeloExtrato({ ...l, reservas: [{ data: '2026-11-04', valor: 300 }, { data: '2026-11-06', valor: 200.5 }] },
      comissoes, ponto, '2026-11-01', '2026-11-07')
    expect(m.reserva).toEqual({ linhas: [{ rotulo: 'Qua 04/11', valor: 300 }, { rotulo: 'Sex 06/11', valor: 200.5 }], total: 500.5 })
    expect(m.resumo).toContainEqual({ rotulo: 'Reserva de férias', valor: 500.5 })
    expect(m.aReceber).toBe(1353.22) // 852,72 da semana + 500,50
    const textos: string[] = []
    const p: Pincel = { font: '', fillStyle: '', textAlign: 'left', textBaseline: 'alphabetic', fillText: (t) => { textos.push(t) }, fillRect: () => {} }
    expect(desenharExtrato(m, p)).toBe(desenharExtrato(m, null))
    for (const t of ['RESERVA DE FÉRIAS', 'Qua 04/11', 'R$ 300,00', 'R$ 500,50', 'R$ 1.353,22']) expect(textos).toContain(t)
  })

  it('diárias: uma linha por dia no desenho e o total do banco', () => {
    const l = linhaExtrato({
      nome: 'Angélica', diarias: 2, valor_diarias: 290, total: 290,
      dias: [dia('2026-12-01', { diaria: 150 }), dia('2026-12-02', { diaria: 140 })],
    })
    const m = montarModeloExtrato(l, [], [], '2026-11-29', '2026-12-05')
    const textos: string[] = []
    desenharExtrato(m, { font: '', fillStyle: '', textAlign: 'left', textBaseline: 'alphabetic', fillText: (t) => { textos.push(t) }, fillRect: () => {} })
    for (const t of ['DIÁRIAS', 'Ter 01/12', 'R$ 150,00', 'Qua 02/12', 'R$ 140,00', 'Total · 2 diárias', 'R$ 290,00']) expect(textos).toContain(t)
    expect(textos).not.toContain('HORAS')
  })

  it('hora de Brasília e nome do arquivo', () => {
    expect(horaBrasilia('2026-11-02T11:00:00Z')).toBe('08:00')
    expect(horaBrasilia(null)).toBe('–')
    expect(nomeArquivoExtrato('José Bispo', '2026-11-07')).toBe('extrato-jose-bispo-2026-11-07.png')
  })
})

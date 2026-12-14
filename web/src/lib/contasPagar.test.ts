import { describe, expect, it } from 'vitest'
import { agruparContas, formatarDocumento, lerDocumento, opcoesComecaEm, rotuloMesAno, somarDias, lerFornecedores, totalDoMes } from './contasPagar'

describe('contas a pagar', () => {
  const c = (id: string, vencimento: string, valor = 10) => ({ id, vencimento, valor })

  it('agrupa em vencidas, desta semana e próximas', () => {
    const g = agruparContas([c('p', '2026-12-20'), c('v', '2026-12-08'), c('s2', '2026-12-15'), c('s1', '2026-12-09')], '2026-12-09')
    expect(g.vencidas.map((x) => x.id)).toEqual(['v'])
    expect(g.semana.map((x) => x.id)).toEqual(['s1', 's2'])
    expect(g.proximas.map((x) => x.id)).toEqual(['p'])
  })

  it('total do mês inclui vencidas e deixa o mês seguinte de fora', () => {
    expect(totalDoMes([c('a', '2026-11-30', 0.1), c('b', '2026-12-31', 0.2), c('x', '2027-01-01', 99)], '2026-12-09')).toBe(0.3)
  })

  it('soma dias virando o mês', () => {
    expect(somarDias('2026-12-28', 6)).toBe('2027-01-03')
  })

  it('lê CNPJ e CPF', () => {
    expect(lerDocumento('12.345.678/0001-99')).toEqual({ valor: '12345678000199' })
    expect(lerDocumento('')).toEqual({ valor: null })
    expect(lerDocumento('123')).toHaveProperty('erro')
    expect(formatarDocumento('12345678000199')).toBe('12.345.678/0001-99')
    expect(formatarDocumento('12345678901')).toBe('123.456.789-01')
  })
})

describe('fornecedores por planilha (D-159)', () => {
  it('lê Nome, CNPJ, Categoria e Recibo; pula vazio e repetido', () => {
    const grade = [
      ['Fornecedores para revisar', null, null],
      ['Nome', 'CNPJ', 'Categoria', 'Recibo', 'Conferir'],
      ['Oficina  Exemplo', '12.345.678/0001-99', 'Mecânica', null, 'ok'],
      [null, '1', null],
      ['Zul Exemplo', null, 'Estacionamento', 'sim'],
      ['oficina exemplo', '1', null],
    ]
    expect(lerFornecedores(grade)).toEqual([
      { nome: 'Oficina Exemplo', cnpj: '12.345.678/0001-99', categoria: 'Mecânica', recibo: false },
      { nome: 'Zul Exemplo', cnpj: null, categoria: 'Estacionamento', recibo: true },
    ])
  })
  it('sem cabeçalho Nome avisa', () => {
    expect(() => lerFornecedores([['Data', 'Valor']])).toThrow('Não achei o cabeçalho Nome')
  })
})

describe('começa em da conta fixa (U55)', () => {
  it('rótulo curto do mês', () => {
    expect(rotuloMesAno('2027-01-01')).toBe('jan/27')
    expect(rotuloMesAno('2026-12-01')).toBe('dez/26')
  })
  it('próximos 12 meses, virando o ano', () => {
    const o = opcoesComecaEm('2026-12-13')
    expect(o).toHaveLength(12)
    expect(o[0]).toEqual({ valor: '2026-12-01', rotulo: 'dez/26' })
    expect(o[1].valor).toBe('2027-01-01')
    expect(o[11].valor).toBe('2027-11-01')
  })
  it('mantém o valor gravado fora da lista', () => {
    expect(opcoesComecaEm('2026-12-13', '2026-10-01')[0].valor).toBe('2026-10-01')
    expect(opcoesComecaEm('2026-12-13', '2027-01-01')).toHaveLength(12)
  })
})

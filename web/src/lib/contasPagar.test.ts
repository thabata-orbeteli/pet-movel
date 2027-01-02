import { describe, expect, it } from 'vitest'
import { agruparContas, parcelasFuturas, somarMesesData, formatarDocumento, lerDocumento, opcoesComecaEm, rotuloMesAno, somarDias, lerFornecedores, textoSemNf, totalDoMes } from './contasPagar'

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

describe('parcelas futuras do cartão (Thábata 20/12)', () => {
  it('mesmo dia nos meses seguintes; 31 em mês curto = último dia', () => {
    expect(somarMesesData('2026-12-15', 1)).toBe('2027-01-15')
    expect(somarMesesData('2027-01-31', 1)).toBe('2027-02-28')
  })
  it('da última fatura de cada cartão, as parcelas que faltam', () => {
    const faturas = [
      { id: 'nov', mes: '2026-11-01', vencimento: '2026-11-15', cartao_id: 'c1' },
      { id: 'dez', mes: '2026-12-01', vencimento: '2026-12-15', cartao_id: 'c1' },
    ]
    const compras = new Map([
      ['nov', [{ descricao: 'LOJA 01 DE 05', valor: 50, fornecedor_id: null }]],
      ['dez', [
        { descricao: 'PTD AUTO PECAS 03 DE 05', valor: 100, fornecedor_id: 'f1' },
        { descricao: 'SBC 10 DE 10', valor: 20, fornecedor_id: null },
        { descricao: 'POSTO SHELL', valor: 200, fornecedor_id: null },
        { descricao: 'ESTORNO 01 DE 03', valor: -30, fornecedor_id: null },
      ]],
    ])
    const r = parcelasFuturas(faturas, compras)
    expect(r.map((p) => [p.mes, p.vencimento, p.parcela, p.valor])).toEqual([
      ['2027-01-01', '2027-01-15', '4/5', 100],
      ['2027-02-01', '2027-02-15', '5/5', 100],
    ])
    expect(r[0].fornecedor_id).toBe('f1')
    expect(r.map((p) => p.compra?.descricao)).toEqual(['PTD AUTO PECAS 04 DE 05', 'PTD AUTO PECAS 05 DE 05'])
  })
})

describe('textoSemNf', () => {
  it('imposto não tem NF, mesmo sem fornecedor; o texto do fornecedor vem antes (Tata 02/01)', () => {
    expect(textoSemNf(null, 'Impostos › DAS')).toBe('Imposto')
    expect(textoSemNf(undefined, 'Administrativo › Contador')).toBe('')
    expect(textoSemNf({ usa_recibo: true, sem_nf_texto: 'Recibo' }, 'Impostos › INSS')).toBe('Recibo')
  })
})

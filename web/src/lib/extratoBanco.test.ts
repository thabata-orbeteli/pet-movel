import { describe, expect, it } from 'vitest'
import { abaExtrato, diferenca, lerExtrato, lerExtratoAbas, textoNf, tipoDoTexto, type LinhaExtrato } from './extratoBanco'

// formato do arquivo da Caixa (tudo texto; débito com "- "); dados sintéticos
const CAIXA = [
  ['Extrato de 01/11/2026 à 30/11/2026'],
  ['Data Lancamento', 'Data Movimento', 'Histórico', 'Documento', 'Valor Lançamento', 'Saldo', 'CPF/CNPJ', 'Nome/Razão Social'],
  ['03/11/2026', '31/10/2026', 'CRED PIX CHAVE', '301000', '90,00', '1.000,00', '***.111.111-**', 'CLIENTE  UM '],
  ['03/11/2026', '31/10/2026', 'DEB PIX CHAVE', '301001', '- 750,00', '250,00', '12345678000190', '12.345.678 PRESTADOR'],
  ['03/11/2026', '03/11/2026', 'SALDO DIA', '000000', '0,00', '250,00', null, null],
  ['04/11/2026', '04/11/2026', 'PAGAMENTO DE BOLETO', '041000', '- 450,30', '- 200,30', '98765432000110', 'FORNECEDOR'],
]

describe('lerExtrato', () => {
  it('lê o arquivo da Caixa, pula o título e o SALDO DIA', () => {
    const l = lerExtrato(CAIXA)
    expect(l).toHaveLength(3)
    expect(l[0]).toEqual({ data_lancamento: '2026-11-03', data_movimento: '2026-10-31', historico: 'CRED PIX CHAVE',
      documento: '301000', valor: 90, saldo: 1000, cpf_cnpj: '***.111.111-**', nome: 'CLIENTE UM' })
    expect(l[1].valor).toBe(-750)
    expect(l[2]).toMatchObject({ valor: -450.3, saldo: -200.3 })
  })

  it('planilha antiga com a coluna NF: o texto vira o tipo', () => {
    const g = [
      ['Data Lancamento', 'Data Movimento', 'Histórico', 'Documento', 'Valor Lançamento', 'Saldo', 'CPF/CNPJ', 'Nome/Razão Social', 'NF'],
      ['02/10/2026', '02/10/2026', 'DEB PIX CHAVE', '051001', -1000, '2.000,00', '***.333.333-**', 'SOCIO', 'Pró-Labore'],
      ['02/10/2026', '02/10/2026', 'DEB PIX CHAVE', '051002', -500, '1,00', '***.333.333-**', 'SOCIO', 'Retirada Sócio'],
      ['19/10/2026', '19/10/2026', 'PAGAMENTO DE BOLETO', '121000', -120.5, '1,00', 55666777000188, 'LOJA', 777],
    ]
    const l = lerExtrato(g)
    expect(l.map((x) => x.tipo)).toEqual(['pro_labore', 'retirada_socio', undefined])
    expect(l[2]).toMatchObject({ nf: '777', cpf_cnpj: '55666777000188' })
  })

  it('aba no formato antigo (débito positivo) fica de fora', () => {
    const antiga = [
      ['Data Lançamento', 'Data Movimento', 'Histórico', 'Documento', 'Valor Lançamento', 'Saldo', 'CPF/CNPJ', 'Nome/Razão Social'],
      [46000.5, 46000.5, 'DEB PIX CHAVE            ', '151000', 60, 500, '00012345678909', 'FULANO'],
    ]
    const r = lerExtratoAbas([{ nome: '01.26', grade: antiga }, { nome: '11.26', grade: CAIXA }])
    expect(r.lidas).toEqual(['11.26'])
    expect(r.ignoradas[0].aba).toBe('01.26')
    expect(r.linhas).toHaveLength(3)
  })

  it('sem cabeçalho dá erro claro', () => {
    expect(() => lerExtrato([['Data', 'Descrição', 'Valor']])).toThrow(/cabeçalho/)
  })

  it('texto da NF que diz o tipo', () => {
    expect(tipoDoTexto('Empréstimo ', 100)).toBe('socio_aporte')
    expect(tipoDoTexto('Estorno referente a 21/9', 155)).toBe('socio_estorno')
    expect(tipoDoTexto('Planilha Cartões', -10)).toBe('cartao')
    expect(tipoDoTexto('055383 B', -10)).toBeUndefined()
  })
})

const linha = (x: Partial<LinhaExtrato>): LinhaExtrato => ({
  id: '1', data_lancamento: '2026-11-03', data_movimento: '2026-10-31', historico: 'DEB PIX CHAVE', documento: '1',
  valor: -300, saldo: 10, cpf_cnpj: null, nome: 'X', tipo: 'prestador', nf: null, nf_efetiva: null, justificativa: null,
  rotulo: null, pendente: true, vinculos: [], ...x,
})

describe('planilha do contador', () => {
  it('aba MM.AA no formato da Caixa com a NF (ou justificativa, ou o tipo)', () => {
    const a = abaExtrato('2026-10-01', [linha({ nf_efetiva: '14' }), linha({ justificativa: 'Uber: recibo' }), linha({ rotulo: 'Pró-Labore' })])
    expect(a.nome).toBe('10.26')
    expect(a.colunas.at(-1)).toBe('NF')
    expect(a.linhas.map((l) => l[8])).toEqual(['14', 'Uber: recibo', 'Pró-Labore'])
    expect(a.linhas[0].slice(0, 5)).toEqual(['03/11/2026', '31/10/2026', 'DEB PIX CHAVE', '1', { reais: -300 }])
  })

  it('Pix do sócio: a coluna NF diz o que é dele e o que é conta da empresa (Tata 30/12)', () => {
    const retirada = { id: 'r1', data: '2026-10-30', valor: 300, dele: 200, partes: [{ tipo: 'conta' as const, descricao: 'Financiamento', valor: 100 }] }
    expect(textoNf(linha({ rotulo: 'Retirada Sócio', retirada })).replace(/\s/g, ' ')).toBe('Retirada Sócio: do sócio R$ 200,00 + Financiamento R$ 100,00')
    expect(textoNf(linha({ rotulo: 'Retirada Sócio', retirada: { ...retirada, dele: 300, partes: [] } }))).toBe('Retirada Sócio')
  })

  it('diferença entre o banco e o que está ligado', () => {
    const v = (valor: number) => ({ tipo: 'lancamento' as const, id: 'a', data: '2026-11-01', valor, descricao: null, pessoa: null, nf: null })
    expect(diferenca(linha({ vinculos: [v(250), v(50)] }))).toBe(0)
    expect(diferenca(linha({ vinculos: [v(250)] }))).toBe(50)
    expect(diferenca(linha({}))).toBe(0)
    // saque (U37): destinos somam com as ligações; saque sem nada = o valor todo na conferência
    expect(diferenca(linha({ saque: true, destinos: [{ tipo: 'caixa_van', valor: 200 }, { tipo: 'outro', valor: 50, texto: 'x' }], vinculos: [v(50)] }))).toBe(0)
    expect(diferenca(linha({ saque: true }))).toBe(300)
    expect(textoNf(linha({}))).toBe('')
  })
})

import { amostraFatura } from '../test/amostraFatura'
import { describe, expect, it } from 'vitest'
import { abaContador, baseDescricao, lerData, lerFatura, lerParcela, lerValor, lerXlsx, sugerir, totalFatura,
  acharParcelaAnterior, lerHistorico, vencimentoSugerido } from './faturaCartao'

const amostra = amostraFatura

describe('fatura do cartão (U24)', () => {
  it('lê a amostra (.xlsx do Excel): datas, C/D, resumo do fim fica fora e D − C bate com o total', () => {
    const compras = lerFatura(lerXlsx(amostra()), '2026-11-01')
    expect(compras).toHaveLength(7)
    expect(compras[0]).toEqual({ data: '2026-11-03', descricao: 'POSTO BOA VIAGEM', valor: 250, cd: 'D' })
    expect(compras.filter((c) => c.cd === 'C')).toHaveLength(1)
    expect(totalFatura(compras.filter((c) => c.cd === 'D'))).toBe(1024.7)
    expect(totalFatura(compras)).toBe(964.8)
  })

  it('lê grade com cabeçalho na 2ª linha, data "DD/MM" e valor em texto; sem C/D, negativo = C', () => {
    // (grade direta: no jsdom o zipSync do fflate não reconhece o Uint8Array; a leitura do .xlsx usa a amostra)
    const compras = lerFatura([['Fatura do cartão'], ['Data', 'Descrição', 'Valor'],
      ['05/01', 'LOJA X', '1.234,56'], ['28/12', 'ESTORNO', -10], ['', 'Total', 1224.56], ['06/01', 'ANUIDADE', 0]], '2027-01-01')
    expect(compras).toEqual([
      { data: '2027-01-05', descricao: 'LOJA X', valor: 1234.56, cd: 'D' },
      { data: '2026-12-28', descricao: 'ESTORNO', valor: 10, cd: 'C' },
    ])
  })

  it('sem cabeçalho ou arquivo que não é .xlsx: mensagem clara', () => {
    expect(() => lerFatura([['a', 'b']], '2026-11-01')).toThrow(/cabeçalho/)
    expect(() => lerXlsx(new Uint8Array([1, 2, 3]))).toThrow(/planilha .xlsx/)
  })

  it('datas, valores e parcelas', () => {
    expect(lerData(46329, '2026-11-01')).toBe('2026-11-03')
    expect(lerData('31/02/2026', '2026-11-01')).toBeNull()
    expect(lerData('03/11/26', '2026-11-01')).toBe('2026-11-03')
    expect(lerValor('R$ 10,50')).toBe(10.5)
    expect(lerValor('abc')).toBeNull()
    expect(lerParcela('AUTO PECAS 02 DE 04')).toEqual({ numero: 2, total: 4 })
    expect(lerParcela('LOJA PARC 1/3')).toEqual({ numero: 1, total: 3 })
    expect(lerParcela('COMPRA 12/11/2026')).toBeNull()
    expect(lerParcela('LOJA 5/3')).toBeNull()
    expect(baseDescricao('Auto Peças 02 DE 04')).toBe('auto pecas')
  })

  it('sugere fornecedor e categoria: compra igual, nome do fornecedor, palavras-chave', () => {
    const cats = [{ id: 'mec', nome: 'Mecânica' }, { id: 'comb', nome: 'Combustível' }, { id: 'prod', nome: 'Produtos' }]
    const forn = [
      { id: 'f1', nome: 'Boa Viagem', categoria_id: 'comb', ativo: true },
      { id: 'f2', nome: 'Inativo', categoria_id: null, ativo: false },
    ]
    const hist = [{ descricao: 'LOJA DO TOSADOR 01 DE 03', fornecedor_id: null, categoria_id: 'prod' }]
    expect(sugerir('LOJA DO TOSADOR PARC 2/3', hist, forn, cats)).toEqual({ fornecedor_id: null, categoria_id: 'prod' })
    expect(sugerir('POSTO BOA VIAGEM', hist, forn, cats)).toEqual({ fornecedor_id: 'f1', categoria_id: 'comb' })
    expect(sugerir('AUTO PECAS CENTRAL', hist, forn, cats)).toEqual({ fornecedor_id: null, categoria_id: 'mec' })
    expect(sugerir('INATIVO LTDA', hist, forn, cats)).toEqual({ fornecedor_id: null, categoria_id: null })
  })

  it('planilha do contador: colunas pedidas e total D − C no fim', () => {
    const aba = abaContador([
      { data: '2026-11-03', descricao: 'A', fornecedor: 'F', cnpj: '1', nf: '9', categoria: 'C', van: 'Todas', valor: 100, cd: 'D' },
      { data: '2026-11-04', descricao: 'B', fornecedor: '', cnpj: '', nf: '', categoria: 'C', van: 'Van 1', valor: 30, cd: 'C' },
    ])
    expect(aba.colunas).toEqual(['Data', 'Descrição', 'Fornecedor', 'CNPJ', 'NF', 'Categoria', 'Van', 'Valor', 'C/D'])
    expect(aba.linhas[0][0]).toBe('03/11/2026')
    expect(aba.linhas.at(-1)?.[7]).toEqual({ reais: 70 })
  })
})

describe('parcela anterior da mesma compra (Thábata 10/12)', () => {
  const a = (descricao: string, data: string, nf: string) => ({ data, descricao, fornecedor_id: 'f1', nf, categoria_id: 'c1', van_id: null })
  it('mesma data e descrição, parcela anterior; a mais recente ganha', () => {
    const ant = [a('LOJA EXEMPLO CENTRO 07 DE 10', '2026-02-16', 'n7'), a('LOJA EXEMPLO CENTRO 08 DE 10', '2026-02-16', 'n8'),
      a('LOJA EXEMPLO CENTRO 08 DE 10', '2026-03-14', 'outra compra')]
    expect(acharParcelaAnterior({ data: '2026-02-16', descricao: 'LOJA EXEMPLO CENTRO 09 DE 10' }, ant)?.nf).toBe('n8')
    expect(acharParcelaAnterior({ data: '2026-04-22', descricao: 'LOJA EXEMPLO CENTRO 09 DE 10' }, ant)).toBeNull()
    expect(acharParcelaAnterior({ data: '2026-02-16', descricao: 'LOJA EXEMPLO CENTRO 01 DE 10' }, ant)).toBeNull()
    expect(acharParcelaAnterior({ data: '2026-02-16', descricao: 'LOJA EXEMPLO CENTRO 09 DE 12' }, ant)).toBeNull()
  })
  it('vencimento sugerido no mês curto', () => {
    expect(vencimentoSugerido('2027-02-01', 31)).toBe('2027-02-28')
    expect(vencimentoSugerido('2026-12-01', 15)).toBe('2026-12-15')
  })
})

describe('colunas opcionais da planilha (Thábata 10/12)', () => {
  it('lê Fornecedor, CNPJ, NF e Categoria quando existem; vazio fica de fora', () => {
    const l = lerFatura([
      ['Data', 'Descrição', 'Valor', 'C/D', 'Fornecedor', 'CNPJ', 'NF', 'Categoria'],
      ['05/11/2026', 'LOJA X 01 DE 03', 100, 'D', 'Loja X', '12.345.678/0001-99', '4521', 'Mecânica'],
      ['06/11/2026', 'POSTO', 50, 'D', '', null, '', null],
    ], '2026-11-01')
    expect(l[0]).toMatchObject({ fornecedor: 'Loja X', cnpj: '12.345.678/0001-99', nf: '4521', categoria: 'Mecânica' })
    expect(l[1]).toEqual({ data: '2026-11-06', descricao: 'POSTO', valor: 50, cd: 'D' })
  })
})

describe('planilha antiga do cartão (Thábata 10/12)', () => {
  it('lê as abas por mês e acha a parcela anterior mesmo com a cidade no fim e a forma colada', () => {
    const h = lerHistorico([
      { nome: '09.2026', grade: [['Fatura vct 15/09/2026'], [], ['DATA ', 'DESCRIÇÃO', 'VALOR ', 'TIPO', 'CNPJ', 'NF', 'OBSERVAÇÃO '],
        ['09/08', 'LOJA EXEMPLO PECAS 01 DE 04 CIDADE', 10, 'D', '12.345.678/0001-99', '4521', 'Mecânica'],
        ['10/08', 'POSTO SEM PARCELA', 10, 'D', null, '1', null],
        ['11/08', 'OUTRA 01 DE 02', 10, 'D', ' ', ' ', ' ']] },
      { nome: '04.2026', grade: [['DATA', 'DESCRIÇÃO', 'VALOR', 'TIPO', 'NF'], ['19/03', 'PTDAUTOPECAS1DE5GUARULHOS', 5, 'D', '24064']] },
    ])
    expect(h).toEqual([
      { data: '2026-08-09', descricao: 'LOJA EXEMPLO PECAS 01 DE 04 CIDADE', cnpj: '12345678000199', nf: '4521', observacao: 'Mecânica' },
      { data: '2026-03-19', descricao: 'PTDAUTOPECAS1DE5GUARULHOS', cnpj: null, nf: '24064', observacao: null },
    ])
    expect(acharParcelaAnterior({ data: '2026-08-09', descricao: 'LOJA EXEMPLO PECAS 03 DE 04' }, h)?.nf).toBe('4521')
    expect(acharParcelaAnterior({ data: '2026-03-19', descricao: 'PTD AUTO PECAS 02 DE 05 GUARULHOS' }, h)?.nf).toBe('24064')
    expect(acharParcelaAnterior({ data: '2026-08-09', descricao: 'LOJA 03 DE 04' }, h)).toBeNull()
  })
})

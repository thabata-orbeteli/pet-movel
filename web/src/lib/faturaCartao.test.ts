import { amostraFatura } from '../test/amostraFatura'
import { describe, expect, it } from 'vitest'
import { abaContador, baseDescricao, lerData, lerFatura, lerParcela, lerValor, lerXlsx, sugerir, lojaVariavel, partesDaAnterior, problemaPartes, totalFatura,
  acharParcelaAnterior, lerHistorico, vencimentoSugerido, lerVan, problemaVan, repartir, textoVan, vanDaAnterior, vanParaEnvio,
  VAN_POR_VALOR, VAN_TODAS } from './faturaCartao'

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
    const cats = [{ id: 'mec', nome: 'Vans › Peças e equipamentos' }, { id: 'comb', nome: 'Vans › Combustível' }, { id: 'prod', nome: 'Insumos › Produtos' }]
    const forn = [
      { id: 'f1', nome: 'Boa Viagem', categoria_id: 'comb', ativo: true },
      { id: 'f2', nome: 'Inativo', categoria_id: null, ativo: false },
    ]
    const hist = [{ descricao: 'LOJA DO TOSADOR 01 DE 03', fornecedor_id: null, categoria_id: 'prod' }]
    expect(sugerir('LOJA DO TOSADOR PARC 2/3', hist, forn, cats)).toEqual({ fornecedor_id: null, categoria_id: 'prod' })
    expect(sugerir('POSTO BOA VIAGEM', hist, forn, cats)).toEqual({ fornecedor_id: 'f1', categoria_id: null })
    expect(sugerir('AUTO PECAS CENTRAL', hist, forn, cats)).toEqual({ fornecedor_id: null, categoria_id: 'mec' })
    expect(sugerir('INATIVO LTDA', hist, forn, cats)).toEqual({ fornecedor_id: null, categoria_id: null })
  })

  it('loja que vende de tudo (Mercado Livre, Leroy) fica sem categoria, mesmo com compra igual ou fornecedor com categoria', () => {
    const cats = [{ id: 'lacos', nome: 'Insumos › Laços, bandanas, gravatas e adesivos' }, { id: 'div', nome: 'Outros › Diversos' }]
    const forn = [{ id: 'lm', nome: 'Leroy Merlin', categoria_id: 'div', ativo: true }]
    const hist = [{ descricao: 'MERCADOLIVRE*MERCADOLIVRE', fornecedor_id: null, categoria_id: 'lacos' }]
    expect(sugerir('MERCADOLIVRE*MERCADOLIVRE', hist, forn, cats)).toEqual({ fornecedor_id: null, categoria_id: null })
    // vendedor nomeado segue a compra igual anterior (Thábata 12/12)
    const histVend = [{ descricao: 'MERCADOLIVRE*LOJAEXEMPLO', fornecedor_id: null, categoria_id: 'lacos' }]
    expect(sugerir('MERCADOLIVRE*LOJAEXEMPLO', histVend, forn, cats)).toEqual({ fornecedor_id: null, categoria_id: 'lacos' })
    expect(sugerir('MERCADOLIVRE*LOJAEXEMPLO 02 DE 03', histVend, forn, cats)).toEqual({ fornecedor_id: null, categoria_id: 'lacos' })
    expect(lojaVariavel('MERCADOLIVRE*MERCADOLI')).toBe(true)
    expect(sugerir('LEROY MERLIN', hist, forn, cats)).toEqual({ fornecedor_id: 'lm', categoria_id: null })
    expect(lojaVariavel('Mercado Pago*John')).toBe(false)
    expect(lojaVariavel('MERCADO PAGO')).toBe(true)
    expect(lojaVariavel('MERCADOCAR SANTO ANDRE')).toBe(false)
  })

  it('planilha do contador no padrão da Tata (31/12): título com o vencimento, colunas dela, CNPJ com pontos, sem total', () => {
    const aba = abaContador([
      { data: '2026-11-03', descricao: 'A', cnpj: '12345678000190, 98765432000110', nf: '9', categoria: 'Estacionamento', valor: 100, cd: 'D' },
      { data: '2026-11-04', descricao: 'B', cnpj: '', nf: '', categoria: 'C', valor: 30, cd: 'C' },
    ], '12.2026', '2026-12-15')
    expect([aba.nome, aba.titulo]).toEqual(['12.2026', 'Fatura cartão vct 15/12/2026'])
    expect(aba.colunas).toEqual(['DATA', 'DESCRIÇÃO', 'VALOR', 'TIPO', 'CNPJ', 'NF', 'OBSERVAÇÃO'])
    expect(aba.linhas).toEqual([
      ['03/11/2026', 'A', { reais: 100 }, 'D', '12.345.678/0001-90, 98.765.432/0001-10', '9', 'Estacionamento'],
      ['04/11/2026', 'B', { reais: 30 }, 'C', '', '', 'C'],
    ])
    // subida de volta, a planilha é lida igual
    const grade = [[aba.titulo!], aba.colunas, ...aba.linhas.map((l) => l.map((c) => (typeof c === 'object' && c ? c.reais : c ?? null)))]
    expect(lerFatura(grade, '2026-12-01')).toMatchObject([{ data: '2026-11-03', valor: 100, cd: 'D', nf: '9' }, { data: '2026-11-04', valor: 30, cd: 'C' }])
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

describe('van da linha (D-158)', () => {
  const vans = [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }, { id: 'v3', nome: 'Van 3' }]
  it('lê a coluna Van: todas, uma, igual entre duas, valor por van', () => {
    expect(lerVan('Todas', vans, 10)).toEqual({ van: VAN_TODAS, porVan: {} })
    expect(lerVan('Van 2', vans, 10)).toEqual({ van: 'v2', porVan: {} })
    expect(lerVan('V3', vans, 10)).toEqual({ van: 'v3', porVan: {} })
    expect(lerVan('Van 2 e Van 3', vans, 10.01)).toEqual({ van: VAN_POR_VALOR, porVan: { v2: 5.01, v3: 5 } })
    expect(lerVan('Van 2 R$ 338,00 + Van 3 R$ 127,50', vans, 465.5)).toEqual({ van: VAN_POR_VALOR, porVan: { v2: 338, v3: 127.5 } })
    expect(lerVan('Van 1, Van 2', vans, 2)).toEqual({ van: VAN_POR_VALOR, porVan: { v1: 1, v2: 1 } })
  })
  it('o que não dá para entender fica para escolher', () => {
    expect(lerVan('', vans, 10)).toBeNull()
    expect(lerVan('Van 9', vans, 10)).toBeNull()
    expect(lerVan('Van 2 R$ 300,00 + Van 3 R$ 127,50', vans, 465.5)).toBeNull()
    expect(lerVan('Van 2 + Van 2', vans, 10)).toBeNull()
  })
  it('texto para o contador volta igual na leitura', () => {
    const e = { van: VAN_POR_VALOR, porVan: { v2: 338, v3: 127.5 } }
    expect(textoVan(e, vans)).toBe('Van 2 R$ 338,00 + Van 3 R$ 127,50')
    expect(lerVan(textoVan(e, vans), vans, 465.5)).toEqual(e)
  })
  it('parcela seguinte: a van da anterior, no valor desta parcela', () => {
    const ativas = new Set(['v1', 'v2', 'v3'])
    expect(vanDaAnterior({ divisao: 'todas', rateio: [] }, 10, ativas).van).toBe(VAN_TODAS)
    expect(vanDaAnterior({ divisao: 'uma', rateio: [{ van_id: 'v2', valor: 10 }] }, 10, ativas).van).toBe('v2')
    expect(vanDaAnterior({ divisao: 'por_van', rateio: [{ van_id: 'v2', valor: 338 }, { van_id: 'v3', valor: 127.5 }] }, 465.5, ativas))
      .toEqual({ van: VAN_POR_VALOR, porVan: { v2: 338, v3: 127.5 } })
    // última parcela com centavos diferentes: reparte na mesma proporção
    const r = vanDaAnterior({ divisao: 'por_van', rateio: [{ van_id: 'v1', valor: -50 }, { van_id: 'v2', valor: -50 }] }, 100.01, ativas)
    expect(r.porVan).toEqual({ v1: 50.01, v2: 50 })
    // van desativada: fica para escolher
    expect(vanDaAnterior({ divisao: 'uma', rateio: [{ van_id: 'v9', valor: 10 }] }, 10, ativas).van).toBeNull()
  })
  it('confere a soma e monta o envio', () => {
    expect(problemaVan({ van: null, porVan: {} }, 10)).toBe('Escolha a van')
    expect(problemaVan({ van: VAN_POR_VALOR, porVan: { v1: 4 } }, 10)).toBe('Os valores por van precisam somar R$ 10,00 (faltam R$ 6,00)')
    expect(problemaVan({ van: VAN_POR_VALOR, porVan: { v1: 4, v2: 6 } }, 10)).toBeNull()
    expect(vanParaEnvio({ van: VAN_POR_VALOR, porVan: { v1: 4, v2: 6, v3: null } })).toEqual({ van_id: null, vans: [{ van_id: 'v1', valor: 4 }, { van_id: 'v2', valor: 6 }] })
    expect(vanParaEnvio({ van: VAN_TODAS, porVan: {} })).toEqual({ van_id: null })
    expect(vanParaEnvio({ van: 'v2', porVan: {} })).toEqual({ van_id: 'v2' })
    expect(repartir(1, { a: 1, b: 1, c: 1 })).toEqual({ a: 0.34, b: 0.33, c: 0.33 })
  })

  it('compra dividida entre fornecedores: as partes somam o total e a parcela seguinte vem dividida igual (Thábata 12/12)', () => {
    const p = (fornecedor: string | null, valor: number | null) => ({ fornecedor, nf: '', valor, categoria: null })
    expect(problemaPartes(undefined, 10, null)).toBeNull()
    expect(problemaPartes([p('a', 6), p(null, 4)], 10, null)).toBe('Escolha o fornecedor de cada parte')
    expect(problemaPartes([p('a', 6), p('b', null)], 10, null)).toBe('Diga o valor de cada parte')
    expect(problemaPartes([p('a', 6), p('b', 3)], 10, null)).toBe('As partes precisam somar R$ 10,00 (faltam R$ 1,00)')
    expect(problemaPartes([p('a', 6), p('b', 5)], 10, null)).toBe('As partes precisam somar R$ 10,00 (passou R$ 1,00)')
    expect(problemaPartes([p('a', 6), p('b', 4)], 10, 'por_van')).toBe('Com vários fornecedores, escolha uma van ou todas')
    expect(problemaPartes([p('a', 6.1), p('b', 3.9)], 10, null)).toBeNull()
    const ant = [
      { data: '2026-09-25', descricao: 'MERCADOLIVRE*MERCADOLIVRE 01 DE 05', fornecedor_id: 'v1', nf: '1', categoria_id: 'c1', divisao: 'todas', rateio: [], valor: 40 },
      { data: '2026-09-25', descricao: 'MERCADOLIVRE*MERCADOLIVRE 01 DE 05', fornecedor_id: 'v2', nf: '2', categoria_id: 'c2', divisao: 'todas', rateio: [], valor: 20.93 },
    ]
    expect(partesDaAnterior({ data: '2026-09-25', descricao: 'MERCADOLIVRE*MERCADOLIVRE 02 DE 05', valor: 60.93 }, ant)).toEqual([
      { fornecedor: 'v1', nf: '1', valor: 40, categoria: 'c1' }, { fornecedor: 'v2', nf: '2', valor: 20.93, categoria: 'c2' }])
    expect(partesDaAnterior({ data: '2026-09-25', descricao: 'MERCADOLIVRE*MERCADOLIVRE 02 DE 05', valor: 60.93 }, ant.slice(0, 1))).toBeNull()
  })
})

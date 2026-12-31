// @vitest-environment node
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { gerarXlsx, letraColuna, nomeArquivo } from './planilha'

const abrir = (bytes: Uint8Array) => {
  const z = unzipSync(bytes)
  return Object.fromEntries(Object.entries(z).map(([k, v]) => [k, strFromU8(v)]))
}

describe('planilha .xlsx (T78)', () => {
  it('arquivo com as partes do formato e uma aba por tabela', () => {
    const z = abrir(gerarXlsx([{ nome: 'Números', colunas: ['A'], linhas: [] }, { nome: 'Por van', colunas: ['B'], linhas: [] }]))
    expect(Object.keys(z).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml',
      'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml'])
    expect(z['xl/workbook.xml']).toContain('<sheet name="Números" sheetId="1" r:id="rId1"/><sheet name="Por van" sheetId="2" r:id="rId2"/>')
  })

  it('acentos, ponto e vírgula, aspas, < & > e quebras de linha no texto', () => {
    const z = abrir(gerarXlsx([{ nome: 'x', colunas: ['Descrição'], linhas: [['Laços; "bandanas" & <toalhas>\nsegunda linha']] }]))
    const f = z['xl/worksheets/sheet1.xml']
    expect(f).toContain('<c r="A1" t="inlineStr" s="2"><is><t xml:space="preserve">Descrição</t></is></c>')
    expect(f).toContain('<t xml:space="preserve">Laços; &quot;bandanas&quot; &amp; &lt;toalhas&gt;\nsegunda linha</t>')
  })

  it('dinheiro como número com formato de reais (vírgula no Excel); número simples; vazio some', () => {
    const z = abrir(gerarXlsx([{ nome: 'x', colunas: ['a', 'b', 'c'], linhas: [[{ reais: 1234.5 }, 3, null]] }]))
    expect(z['xl/worksheets/sheet1.xml']).toContain('<row r="2"><c r="A2" s="1"><v>1234.5</v></c><c r="B2"><v>3</v></c></row>')
    expect(z['xl/styles.xml']).toContain('formatCode="&quot;R$&quot; #,##0.00"')
  })

  it('modelo do contador (Tata 31/12): título em cima, cabeçalho amarelo com borda, dinheiro sem R$ e célula vazia com borda', () => {
    const z = abrir(gerarXlsx([{ nome: 'x', titulo: 'T', modelo: 'cartao', colunas: ['a', 'b'], linhas: [[{ reais: 2 }, null]] }]))
    const f = z['xl/worksheets/sheet1.xml']
    expect(f).toContain('<c r="A1" t="inlineStr" s="2">')
    expect(f).toContain('<c r="B2" t="inlineStr" s="3">')
    expect(f).toContain('<row r="3"><c r="A3" s="5"><v>2</v></c><c r="B3" s="4"/></row>')
    expect(z['xl/styles.xml'].match(/<xf /g)).toHaveLength(9)
  })

  it('colunas depois do Z e nomes de aba e arquivo seguros', () => {
    expect([0, 25, 26, 27, 701, 702].map(letraColuna)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA'])
    const z = abrir(gerarXlsx([{ nome: 'Despesas/Receitas: [dez]', colunas: [], linhas: [] }, { nome: 'despesas receitas   dez', colunas: [], linhas: [] }]))
    expect(z['xl/workbook.xml']).toMatch(/name="Despesas Receitas   dez"/)
    expect(z['xl/workbook.xml']).toMatch(/name="despesas receitas   dez 2"/)
    expect(nomeArquivo('Relatórios - clientes', 'dezembro de 2026')).toBe('Relatórios - clientes dezembro de 2026.xlsx')
    expect(nomeArquivo('Resultado & DAS', '12/2026')).toBe('Resultado DAS 12 2026.xlsx')
  })
})

import { describe, expect, it } from 'vitest'
import { arquivoRecibo, dataPorExtenso, numeroRecibo, pdfRecibo, textoRecibo, type ReciboDistribuicao } from './reciboDistribuicao'

const r: ReciboDistribuicao = {
  numero: 12, valor: 18373.42, mes: '2026-11-01',
  socio: { nome: 'Sócia Exemplo', cpf: '52998224725' },
  empresa: { nome: 'Empresa', razao_social: 'Empresa Exemplo Ltda', cnpj: '11222333000181',
    endereco: 'Rua Exemplo, 100\nCidade Exemplo, SP', cidade: 'Cidade Exemplo' },
  anterior: null,
}

describe('recibo de distribuição (U34)', () => {
  it('número com 3 dígitos e data no último dia do mês', () => {
    expect(numeroRecibo(12)).toBe('012')
    expect(numeroRecibo(1234)).toBe('1234')
    expect(dataPorExtenso('2026-11-01')).toBe('30 de novembro de 2026')
    expect(dataPorExtenso('2028-02-01')).toBe('29 de fevereiro de 2028')
  })

  it('texto no modelo', () => {
    const t = textoRecibo(r)
    expect(t.cabecalho).toEqual(['EMPRESA EXEMPLO LTDA', 'CNPJ: 11.222.333/0001-81', 'Rua Exemplo, 100', 'Cidade Exemplo, SP'])
    expect(t.numero).toBe('Recibo No. 012')
    expect(t.cpf).toBe('CPF. No. 529.982.247-25')
    expect(t.quantia).toBe('Recebi a quantia de R$ 18.373,42, (dezoito mil trezentos e setenta e três reais e quarenta e dois centavos.)')
    expect(t.competencia).toBe('Referente à Competência do mês 11/2026.')
    expect(t.localData).toBe('Cidade Exemplo, 30 de novembro de 2026')
  })

  it('PDF válido com o texto em WinAnsi', () => {
    const b = pdfRecibo(r)
    const s = String.fromCharCode(...b)
    expect(s.startsWith('%PDF-1.4')).toBe(true)
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(s).toContain('(Recibo No. 012) Tj')
    expect(s).toContain('(Distribui\xe7\xe3o de Lucro) Tj')
    // a tabela xref aponta para o começo de cada objeto
    const xref = Number(s.match(/startxref\n(\d+)/)![1])
    expect(s.slice(xref, xref + 4)).toBe('xref')
    const pos = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]))
    pos.forEach((p, i) => expect(s.startsWith(`${i + 1} 0 obj\n`, p)).toBe(true))
  })

  it('nome do arquivo', () => {
    expect(arquivoRecibo(r)).toBe('recibo-012-2026-11-socia-exemplo.pdf')
  })
})
